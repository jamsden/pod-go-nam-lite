// podgo-usb.js - talk to a running POD Go over WebUSB the way POD Go Edit does (the companion page).
// A port of tools/hx_ctl.py and tools/hx_dfu_reboot.py's Stream: keep the three in step.
//
//   var pg = await PODGOUSB.connect(navigator.usb, { log })   // asks the browser for the POD Go
//   await pg.current()          -> { setlist, preset, name }
//   await pg.presetList(setlist)-> [{ index, name }]
//   await pg.select(preset)     (loads it on the unit: unsaved edits there are lost)
//   await pg.readPreset(true)   -> Uint8Array l6-helix blob; true asks for snapshots 5 and 6 (key 14) too
//   await pg.writeEditBuffer(blob)   (the unit's edit buffer only: nothing saved)
//   await pg.restore(slot, blob, name, setlist)   writes blob into that slot and saves it (overwrites the slot)
//   await pg.slotInfo(pos)      -> null or { pos, model, on, values, types } for grid position 0..11 (read only, 0x2d)
//   await pg.setParam(pos, index, value, asInt)   one parameter of the edit buffer (0x1e; nothing saved)
//   pg.onNotify(fn)             every notify message (a Map); a knob change, the pad's or the unit's, is 0x1e
//   await pg.irList()           -> [{ slot (0-based), name, md5 }] the user IRs (NAM captures) on the unit; read only
//   await pg.irUpload(slot, name, blob8192, overwrite)   writes a user IR (a converted capture) to flash; checked
//   await pg.close()
//
// Wire format (hx_dfu_reboot.py's notes): one message per OUT transfer, padded to 4 bytes; transport header
// w0 = type<<28 | 2<<26 | len, w1 = src | dst<<16 (type 2 = SYN with an extra word mtu<<16); stream header
// w0 = flags<<24 | seq<<8, w1 = the receive-window edge (0x1000 + bytes consumed). Streams: editor 0x1000 <->
// 0x3ED (service 6), librarian 0x1001 <-> 0x3EF (2), notify 0x1002 <-> 0x3F0 (4). Each selects its service with
// {u16 1, u16 svc, u32 1, u8 svc}; requests are {u16 1, u16 svc, u32 len} + MessagePack {0x66 seq, 0x64 cmd,
// 0x65 params}, replies {u16 0, u16 svc, u32 len} + {0x66 seq, 0x67 status, 0x68 result}.
(function (root) {
  "use strict";

  var DEVICE = { vendorId: 0x0E41, productId: 0x424B };
  // Units that speak the same editor protocol (MORF-X passes these; the companion stays POD Go only).
  // slots: grid positions that hold blocks. Helix: 20 per DSP (1..8 path A, 11..18 path B), checked on a
  // Helix Floor 2026-11-16. HX Stomp: one DSP laid out the same way (not yet tried from the browser).
  var DEVICES = [
    { vendorId: 0x0E41, productId: 0x424B, name: "POD Go", image: "devices/podgo.webp", family: "podgo", slots: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },   // POD Go Wireless
    // the wired POD Go (fretwire PID_POD_GO; Line 6's INF): same firmware and protocol, its own USB product id
    { vendorId: 0x0E41, productId: 0x4247, name: "POD Go", image: "devices/podgo.webp", family: "podgo", slots: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
    { vendorId: 0x0E41, productId: 0x4248, name: "Helix", image: "devices/helixfloor.webp", family: "helix", bStart: 11,
      slots: [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 26, 27, 28, 31, 32, 33, 34, 35, 36, 37, 38] },
    // HX Effects (2026-11-16, on the unit): 1..8 path A, 9 looper, 10 split, 11 merge, path B from 12, 21 output;
    // reading blocks, setting a knob and saving (0x46) checked.
    { vendorId: 0x0E41, productId: 0x4245, name: "HX Effects", image: "devices/hxfx.webp", family: "helix", bStart: 12,
      slots: [1, 2, 3, 4, 5, 6, 7, 8, 12, 13, 14, 15, 16, 17, 18, 19, 20] },
    { vendorId: 0x0E41, productId: 0x4246, name: "HX Stomp", image: "devices/stomp.webp", family: "helix", bStart: 11, untested: true, perBank: 3, lookOnly: true,
      slots: [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18] },
    { vendorId: 0x0E41, productId: 0x4253, name: "HX Stomp XL", image: "devices/stompxl.webp", family: "helix", bStart: 11, untested: true, perBank: 4, lookOnly: true,
      slots: [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18] }
  ];
  var RX_BUF = 0x1000, HB_MS = 1000, OUT_MS = 10000, QUIET_MS = 3500;
  var F_SYN = 0x01, F_FIN = 0x02, F_DATA = 0x04, F_WIN = 0x08, F_HB = 0x10, F_HBREQ = 0x20;
  var EDITOR = { local: 0x1000, remote: 0x03ED, svc: 6 },
      LIBRARIAN = { local: 0x1001, remote: 0x03EF, svc: 2 },
      NOTIFY = { local: 0x1002, remote: 0x03F0, svc: 4 };
  var K = { SEQ: 0x66, CMD: 0x64, PARAMS: 0x65, STATUS: 0x67, RESULT: 0x68, ERR: 0x6F,
            SETLIST: 0x6B, PRESET: 0x6C, NAME: 0x6D, PBLOB: 0x6E };
  // SAVE_AS 0x46: save the edit buffer to {0x6b setlist, 0x6c slot, 0x6d name} (0x45 keeps the slot's name);
  // the unit's own save path, so snapshots 5 and 6 in the buffer are written too (docs/research/COMPANION_APP.md).
  var CMD = { LOAD: 0x14, SET_EDITBUF: 0x15, GET_EDITBUF: 0x16, CURRENT: 0x17, SAVE_AS: 0x46, LIB_LIST: 0x01,
              SET_PARAM: 0x1e, SET_ON: 0x29, OBJECT_INFO: 0x2d };
  // SET_PARAM {0x62 grid position, 0x1d true (a model parameter), 0x1a 0, 0x1c parameter index, 0x77 float32}:
  // POD Go Edit's setObjectParam; the unit echoes each change on the notify stream as {0x69: 0x1e, 0x6a: {...,
  // 0x6a: the same params}}. OBJECT_INFO {0x62 pos} -> {13 pos, 24 {19 kind (6 = a block), 20 {9 category,
  // 10 on, 25 model (the place in POD Go Edit's model list), 11 {4 values in index order}}}} (2026-11-15).
  var APP = { 0x7a: 1 };   // the six-snapshot firmware's marker: the read carries key 14 (snapshots 5 and 6)

  function F32(v) { this.v = v; }
  function Str16(b) { this.b = b; }  // bytes sent as a MessagePack str16 whatever the length (POD Go Edit's IR name and samples)    // a number sent as float32 even when whole (0 and 1 knob values)
  var PENDING = { pending: true };   // a request the unit accepted and completes later (status 1)
  function fail(text, code) { var e = new Error(text); e.code = code || "usb"; return e; }
  var CALM_SHORT = 120, CALM_LONG = 300, CALM_MAX = 2500;   // ms: see PodGo.calm
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function concat(parts) {
    var n = 0; parts.forEach(function (p) { n += p.length; });
    var out = new Uint8Array(n), o = 0;
    parts.forEach(function (p) { out.set(p, o); o += p.length; });
    return out;
  }
  function u32s(list) {
    var b = new Uint8Array(4 * list.length), v = new DataView(b.buffer);
    list.forEach(function (w, i) { v.setUint32(4 * i, w >>> 0, true); });
    return b;
  }
  function pad4(b) { return b.length % 4 ? concat([b, new Uint8Array(4 - b.length % 4)]) : b; }
  function text(b) { var s = ""; for (var i = 0; i < b.length && b[i]; i++) s += String.fromCharCode(b[i]); return s; }

  // ---- MessagePack (what the unit sends and accepts; strings and buffers decode as Uint8Array)
  var MP = {
    encode: function (v) { var out = []; enc(v, out); return concat(out); },
    // typed: floats come back as F32 objects, so a float 0.0 stays distinguishable from an integer 0
    decode: function (b, typed) { typedFloats = !!typed; try { return dec(b, 0)[0]; } finally { typedFloats = false; } },
    decodeAt: dec
  };
  function enc(v, out) {
    if (v === null || v === undefined) { out.push(Uint8Array.of(0xc0)); return; }
    if (v === true || v === false) { out.push(Uint8Array.of(v ? 0xc3 : 0xc2)); return; }
    if (v instanceof F32) { var g = new Uint8Array(5); g[0] = 0xca; new DataView(g.buffer).setFloat32(1, v.v); out.push(g); return; }
    if (typeof v === "number") {
      if (Number.isInteger(v)) {
        if (v >= 0 && v < 128) out.push(Uint8Array.of(v));
        else if (v < 0 && v >= -32) out.push(Uint8Array.of(v & 0xff));
        else if (v >= 0 && v < 256) out.push(Uint8Array.of(0xcc, v));
        else if (v >= 0 && v < 65536) out.push(Uint8Array.of(0xcd, v >> 8, v & 0xff));
        else if (v >= 0 && v < 4294967296) { var b = new Uint8Array(5); b[0] = 0xce; new DataView(b.buffer).setUint32(1, v); out.push(b); }
        else if (v >= -128 && v < 0) out.push(Uint8Array.of(0xd0, v & 0xff));
        else if (v >= -32768 && v < 0) { var c = new Uint8Array(3); c[0] = 0xd1; new DataView(c.buffer).setInt16(1, v); out.push(c); }
        else { var d = new Uint8Array(5); d[0] = 0xd2; new DataView(d.buffer).setInt32(1, v); out.push(d); }
      } else { var f = new Uint8Array(5); f[0] = 0xca; new DataView(f.buffer).setFloat32(1, v); out.push(f); }
      return;
    }
    if (v instanceof Str16) { out.push(Uint8Array.of(0xda, v.b.length >> 8, v.b.length & 0xff)); out.push(v.b); return; }
    if (v instanceof Uint8Array) {      // as POD Go Edit packs buffers: MessagePack str
      var n = v.length;
      if (n < 32) out.push(Uint8Array.of(0xa0 | n));
      else if (n < 256) out.push(Uint8Array.of(0xd9, n));
      else if (n < 65536) out.push(Uint8Array.of(0xda, n >> 8, n & 0xff));
      else { var h = new Uint8Array(5); h[0] = 0xdb; new DataView(h.buffer).setUint32(1, n); out.push(h); }
      out.push(v); return;
    }
    if (typeof v === "string") { enc(new TextEncoder().encode(v), out); return; }
    if (Array.isArray(v)) {
      var m = v.length;
      out.push(m < 16 ? Uint8Array.of(0x90 | m) : Uint8Array.of(0xdc, m >> 8, m & 0xff));
      v.forEach(function (x) { enc(x, out); }); return;
    }
    if (v instanceof Map) {
      out.push(v.size < 16 ? Uint8Array.of(0x80 | v.size) : Uint8Array.of(0xde, v.size >> 8, v.size & 0xff));
      v.forEach(function (x, k) { enc(k, out); enc(x, out); }); return;
    }
    var keys = Object.keys(v);
    out.push(keys.length < 16 ? Uint8Array.of(0x80 | keys.length) : Uint8Array.of(0xde, keys.length >> 8, keys.length & 0xff));
    keys.forEach(function (k) { enc(/^-?\d+$/.test(k) ? Number(k) : k, out); enc(v[k], out); });
  }
  var typedFloats = false;            // only ever set for the length of one synchronous decode
  function dec(b, p) {
    var t = b[p], dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (t === undefined) throw fail("MessagePack: truncated");
    if (t < 0x80) return [t, p + 1];
    if (t >= 0xe0) return [t - 256, p + 1];
    if ((t & 0xf0) === 0x80) return map(t & 15, p + 1);
    if ((t & 0xf0) === 0x90) return arr(t & 15, p + 1);
    if ((t & 0xe0) === 0xa0) return raw(t & 31, p + 1);
    switch (t) {
      case 0xc0: return [null, p + 1];
      case 0xc2: return [false, p + 1];
      case 0xc3: return [true, p + 1];
      case 0xc4: case 0xd9: return raw(b[p + 1], p + 2);
      case 0xc5: case 0xda: return raw(dv.getUint16(p + 1), p + 3);
      case 0xc6: case 0xdb: return raw(dv.getUint32(p + 1), p + 5);
      case 0xca: var f4 = dv.getFloat32(p + 1); return [typedFloats ? new F32(f4) : f4, p + 5];
      case 0xcb: var f8 = dv.getFloat64(p + 1); return [typedFloats ? new F32(f8) : f8, p + 9];
      case 0xcc: return [b[p + 1], p + 2];
      case 0xcd: return [dv.getUint16(p + 1), p + 3];
      case 0xce: return [dv.getUint32(p + 1), p + 5];
      case 0xcf: return [Number(dv.getBigUint64(p + 1)), p + 9];
      case 0xd0: return [dv.getInt8(p + 1), p + 2];
      case 0xd1: return [dv.getInt16(p + 1), p + 3];
      case 0xd2: return [dv.getInt32(p + 1), p + 5];
      case 0xd3: return [Number(dv.getBigInt64(p + 1)), p + 9];
      case 0xdc: return arr(dv.getUint16(p + 1), p + 3);
      case 0xdd: return arr(dv.getUint32(p + 1), p + 5);
      case 0xde: return map(dv.getUint16(p + 1), p + 3);
      case 0xdf: return map(dv.getUint32(p + 1), p + 5);
    }
    throw fail("MessagePack: type 0x" + t.toString(16) + " at " + p);
    function raw(n, q) { if (q + n > b.length) throw fail("MessagePack: truncated"); return [b.slice(q, q + n), q + n]; }
    function arr(n, q) { var a = []; for (var i = 0; i < n; i++) { var r = dec(b, q); a.push(r[0]); q = r[1]; } return [a, q]; }
    function map(n, q) {      // string keys (the backup file's) come back as JavaScript strings; values stay bytes
      var m = new Map();
      for (var i = 0; i < n; i++) {
        var k = dec(b, q), v = dec(b, k[1]);
        m.set(k[0] instanceof Uint8Array ? new TextDecoder().decode(k[0]) : k[0], v[0]);
        q = v[1];
      }
      return [m, q];
    }
  }

  // ---- the USB link: one IN reader, messages routed to their stream
  function Link(dev, epOut, epIn, mtu, log) {
    this.dev = dev; this.epOut = epOut; this.epIn = epIn; this.mtu = mtu; this.log = log || function () {};
    this.streams = []; this.closed = false; this.error = null;
  }
  Link.prototype.start = function () {
    var self = this;
    this.lastIn = Date.now(); this.reads = 0; this.stalls = 0;
    this.read();
    this.hb = setInterval(function () {
      var now = Date.now();
      self.streams.forEach(function (s) {
        if (s.rxSeq !== null && now - s.lastTx >= HB_MS) s.send(F_HB).catch(function () {});
      });
      // Every unit says it's there once a second. On Windows (2026-12-29) that stopped arriving while our own messages still went out,
      // as if the waiting read had been lost: ask with another read beside it, and put it in the log.
      if (now - self.lastIn > QUIET_MS && self.reads < 3 && self.streams.some(function (s) { return s.rxSeq !== null; })) {
        self.note('nothing from the unit for ' + (now - self.lastIn) + ' ms with ' + self.reads + ' read waiting: asking again'); self.lastIn = now; self.read();
      }
    }, 250);
  };
  // One read, and the next when it's done. WebUSB gives a halted endpoint as status "stall", not as an error: without clearHalt every
  // later read stalls too and nothing more arrives.
  Link.prototype.read = function () {
    var self = this;
    if (self.closed) return;
    self.reads++;
    self.dev.transferIn(self.epIn, self.mtu).then(function (r) {
      self.reads--;
      var bad = r.status && r.status !== "ok";
      if (bad) self.note('read ended with "' + r.status + '", ' + (r.data ? r.data.byteLength : 0) + ' bytes');
      if (r.data && r.data.byteLength) {
        self.lastIn = Date.now(); self.stalls = 0;
        try { self.route(new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength).slice()); }
        catch (e) { self.note("a message couldn't be handled: " + (e && e.message)); }
      }
      if (r.status !== "stall") { self.read(); return; }
      if (++self.stalls > 5) { self.error = fail("The " + (self.unit || "unit") + " stopped answering (the connection keeps stalling)."); self.wake(); return; }
      return self.dev.clearHalt("in", self.epIn).then(function () { self.note("stall cleared"); self.read(); });
    }).catch(function (e) { if (!self.closed && !self.error) { self.note("read failed: " + (e && e.message)); self.error = fail("The " + (self.unit || "unit") + " stopped answering (" + (e && e.message) + ")."); self.wake(); } });
  };
  // Something odd on the link: in the trace, and in the app's log at once (the first 40 of a connection)
  Link.prototype.note = function (t) {
    (this.trace = this.trace || []).push([Date.now() % 100000, "note", t]);
    if (this.trace.length > 200) this.trace.shift();
    this.notes = (this.notes || 0) + 1;
    if (this.notes <= 40) try { console.error("[usb note] " + t); } catch (x) { /* */ }
  };
  Link.prototype.route = function (buf) {
    var off = 0, v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    while (off + 8 <= buf.length) {
      var w0 = v.getUint32(off, true), w1 = v.getUint32(off + 4, true), type = w0 >>> 28, len = w0 & 0xFFFF;
      if (off + 8 + len > buf.length) { try { console.error('[usb] truncated message from the unit: ' + (buf.length - off) + ' of ' + (8 + len) + ' bytes'); } catch (x) {} this.log("truncated message from the unit"); return; }
      var m = { type: type, src: w1 & 0xFFFF, dst: w1 >>> 16, flags: null }, p = off + 8;
      if (type === 2) { m.mtu = v.getUint32(p, true) >>> 16; p += 4; }
      if (off + 8 + len - p >= 8) {
        var s0 = v.getUint32(p, true);
        m.flags = s0 >>> 24; m.seq = (s0 >>> 8) & 0xFF; m.window = v.getUint32(p + 4, true);
        m.data = buf.slice(p + 8, off + 8 + len);
      }
      (this.trace = this.trace || []).push([Date.now() % 100000, 'in', m.src & 0xFFFF, m.dst, m.flags, m.seq, m.window, m.data ? m.data.length : -1]);
      if (this.trace.length > 200) this.trace.shift();
      for (var i = 0; i < this.streams.length; i++) {
        var s = this.streams[i];
        if (m.flags !== null && (m.src & 0xFF) === (s.remote & 0xFF) && m.dst === s.local) { s.handle(m); break; }
      }
      off += (8 + len + 3) & ~3;
    }
    this.wake();
  };
  Link.prototype.wake = function () { this.streams.forEach(function (s) { if (s.waiter) { var w = s.waiter; s.waiter = null; w(); } }); };
  Link.prototype.write = function (b) {
    var v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    (this.trace = this.trace || []).push([Date.now() % 100000, 'out', v.getUint32(4, true) & 0xFFFF, v.getUint32(4, true) >>> 16, b.length >= 16 ? v.getUint32(8, true) >>> 24 : null, b.length]);
    if (this.trace.length > 200) this.trace.shift();
    // A unit that has stopped taking messages leaves the transfer waiting for ever, with no error (HX Effects 2026-12-26: a new
    // connection's first 20 bytes never went out either, so only turning the unit off and on helps).
    var self = this, t;
    if (this.error) return Promise.reject(this.error);
    var t0 = Date.now(), sent = this.dev.transferOut(this.epOut, b).then(function (r) {
      var ms = Date.now() - t0;
      if (ms > 500 || (r && r.status && r.status !== "ok")) self.note("sending " + b.length + " bytes took " + ms + " ms, " + ((r && r.status) || "ok"));
      return r;
    });
    return Promise.race([sent, new Promise(function (_, no) {
      t = setTimeout(function () {
        if (!self.error) self.error = fail("The " + (self.unit || "unit") + " has stopped taking messages. Turn it off and on, then press Connect.", "stuck");
        self.wake(); no(self.error);
      }, self.outMs || OUT_MS);
    })]).finally(function () { clearTimeout(t); });
  };
  Link.prototype.close = async function () {
    clearInterval(this.hb);
    this.closed = true;
    try { await this.dev.releaseInterface(0); } catch (e) { /* gone */ }
    try { await this.dev.close(); } catch (e) { /* gone */ }
  };

  // ---- a stream (hx_dfu_reboot.Stream)
  function Stream(link, local, remote) {
    this.link = link; this.local = local; this.remote = remote;
    this.txSeq = 1; this.rxSeq = null; this.consumed = 0; this.sent = 0; this.peerWindow = 0; this.peerMtu = 0;
    this.rx = new Uint8Array(0); this.waiter = null; this.lastTx = Date.now(); this.error = null;
    link.streams.push(this);
  }
  Stream.prototype.handle = function (m) {
    var f = m.flags;
    if (f & F_SYN) {
      if (this.rxSeq !== null) { this.error = fail("unexpected SYN from the unit"); return; }
      this.rxSeq = m.seq; this.peerMtu = m.mtu || 0; this.peerWindow = m.window; return;
    }
    if (this.rxSeq === null) { this.error = fail("the unit sent data before connecting"); return; }
    if (((m.seq - this.rxSeq) & 0xFF) !== 1) { this.error = fail("sequence gap from the unit"); return; }
    this.rxSeq = m.seq;
    if (f & (F_DATA | F_WIN)) {
      this.peerWindow = m.window;
      if (f & F_DATA && m.data.length) this.rx = concat([this.rx, m.data]);
    }
    if (f & F_FIN) this.error = fail("the unit closed the connection");
  };
  Stream.prototype.send = function (flags, data) {
    data = data || new Uint8Array(0);
    var sh = u32s([(flags << 24) | (this.txSeq << 8), RX_BUF + this.consumed]), body, type;
    if (flags & F_SYN) { body = concat([u32s([(this.link.mtu & 0xFFFF) << 16]), sh, data]); type = 2; }
    else { body = concat([sh, data]); type = 1; }
    var msg = pad4(concat([u32s([(type << 28) | (2 << 26) | body.length, this.local | ((this.remote & 0x3FF) << 16)]), body]));
    this.txSeq = (this.txSeq + 1) & 0xFF;
    this.sent += data.length;
    this.lastTx = Date.now();
    return this.link.write(msg);
  };
  Stream.prototype.wait = function (ms) {
    var self = this;
    return new Promise(function (resolve) {
      var t = setTimeout(function () { self.waiter = null; resolve(); }, ms);
      self.waiter = function () { clearTimeout(t); resolve(); };
    });
  };
  Stream.prototype.check = function () {
    if (this.error) throw this.error;
    if (this.link.error) throw this.link.error;
  };
  Stream.prototype.connect = async function (ms) {
    await this.send(F_SYN | F_HBREQ);
    var end = Date.now() + ms;
    while (this.rxSeq === null) {
      this.check();
      if (Date.now() > end) throw fail("The POD Go didn't answer. Quit POD Go Edit and try again.", "busy");
      await this.wait(100);
    }
  };
  Stream.prototype.write = async function (data, ms) {
    var end = Date.now() + ms;
    while (this.sent + data.length > this.peerWindow) {
      this.check();
      if (Date.now() > end) throw fail("the unit's receive window stayed closed");
      await this.wait(100);
    }
    await this.send(F_DATA, data);
  };
  Stream.prototype.read = async function (n, ms) {
    var end = Date.now() + ms;
    while (this.rx.length < n) {
      this.check();
      if (Date.now() > end) throw fail("timed out waiting for the unit");
      await this.wait(100);
    }
    var out = this.rx.slice(0, n);
    this.rx = this.rx.slice(n);
    this.consumed += n;
    return out;
  };
  Stream.prototype.windowUpdate = function () { return this.send(F_WIN); };
  Stream.prototype.fin = function () { return this.send(F_FIN).catch(function () {}); };

  // ---- a service channel (hx_ctl.Channel)
  function Channel(link, cfg) { this.st = new Stream(link, cfg.local, cfg.remote); this.svc = cfg.svc; this.seq = 0; }
  Channel.prototype.open = async function (ms) {
    await this.st.connect(ms);
    await this.writeMsg(Uint8Array.of(1, 0, this.svc, 0, 1, 0, 0, 0, this.svc), ms);
    var r = await this.readMsg(ms);
    if (r.body.length !== 1 || r.body[0] !== this.svc) throw fail("service " + this.svc + ": unexpected reply");
  };
  // Look-only units (DEVICES lookOnly: the HX Stomp and Stomp XL, 2026-12-22): every message to the unit leaves through
  // writeMsg, so this is the one place that decides. Only these get out: which preset is playing, read the edit buffer,
  // load a preset and switch snapshot (as a footswitch does), the preset names and a stored preset. Anything else never reaches USB.
  // HXtra's 0x65 reads and selects, but also renames and recolours snapshots: it is let out only with no parameters or with exactly a snapshot, 0-5.
  var LOOK = { 6: [0x17, 0x16, 0x14, 0x58, 0x65], 2: [0x01, 0x04], 4: [] };
  // edit: the unit answered HXtra's 0x65 and the app asked for it (allowEdits). Then these three as well, each in its one form and on a place
  // the Stomp has: one setting (0x1e), one block on or off (0x29), and what one block is set to (0x2d, which changes nothing).
  function whole(v, top) { return Number.isInteger(v) && v >= 0 && v <= top; }
  function editOk(svc, cmd, p) {
    if (svc !== 6 || !(p instanceof Map)) return false;
    var nm = p.get(K.NAME), text = nm instanceof Uint8Array;
    if (cmd === 0x65) return whole(p.get(0x5c), 5) && p.size === 2 && (p.has(K.NAME) ? text && nm.length >= 1 && nm.length <= 10 : whole(p.get(0x5d), 11));     // one snapshot's name, or its colour
    if (cmd === CMD.SAVE_AS) return p.size === 3 && whole(p.get(K.SETLIST), 7) && whole(p.get(K.PRESET), 125) && text && nm.length >= 2 && nm.length <= 17;        // the pedal saves what it is playing
    if (!whole(p.get(0x62), 19)) return false;
    if (cmd === CMD.OBJECT_INFO) return p.size === 1;
    if (cmd === CMD.SET_ON) return p.size === 2 && typeof p.get(0x3b) === "boolean";
    if (cmd !== CMD.SET_PARAM) return false;
    var v = p.get(0x77); if (v instanceof F32) v = v.v;
    return p.size === 5 && typeof p.get(0x1d) === "boolean" && whole(p.get(0x1a), 1) && whole(p.get(0x1c), 63) && (typeof v === "boolean" || Number.isFinite(v));
  }
  // whole: the one preset that may go to the edit buffer now (writeOnly), byte for byte
  function lookOk(svc, cmd, params, edit, whole) {
    if (edit === true && editOk(svc, cmd, params)) return true;
    if (edit === true && whole instanceof Uint8Array && svc === 6 && cmd === CMD.SET_EDITBUF && params instanceof Map && params.size === 1) {
      var b = params.get(K.PBLOB); return b instanceof Uint8Array && b.length === whole.length && b.every(function (x, i) { return x === whole[i]; });
    }
    if ((LOOK[svc] || []).indexOf(cmd) < 0) return false;
    if (svc !== 6 || cmd !== 0x65 || params === null || params === undefined) return true;
    var n = params instanceof Map && params.size === 1 ? params.get(0x5c) : null;
    return Number.isInteger(n) && n >= 0 && n <= 5;
  }
  Channel.prototype.writeMsg = async function (data, ms) {
    if (this.lookOnly) {
      var hello = data.length === 9 && data[0] === 1 && data[2] === this.svc && data[8] === this.svc;   // opening the service
      var req = null;
      if (!hello) { try { req = MP.decode(data.slice(8)); } catch (e) { /* not a request: refused */ } }
      if (!hello && !(req instanceof Map && lookOk(this.svc, req.get(K.CMD), req.get(K.PARAMS), this.edit, this.whole))) {
        var no = fail(this.edit ? "only knobs, block on/off, snapshot names and a save can be sent to the " + (this.unit || "device") + " for now: nothing was sent" : "this version only looks at the " + (this.unit || "device") + ": nothing was sent"); no.keep = true; throw no;
      }
    }
    var mx = (this.st.peerMtu || 512) - 16;
    for (var i = 0; i < data.length; i += mx) await this.st.write(data.slice(i, i + mx), ms);
  };
  Channel.prototype.readMsg = async function (ms) {
    var h = await this.st.read(8, ms), v = new DataView(h.buffer);
    var len = v.getUint32(4, true), body = new Uint8Array(0);
    while (body.length < len) {
      body = concat([body, await this.st.read(Math.min(len - body.length, 0x400), ms)]);
      await this.st.windowUpdate();
    }
    if (!len) await this.st.windowUpdate();
    return { a: v.getUint16(0, true), svc: v.getUint16(2, true), body: body };
  };
  Channel.prototype.request = async function (cmd, params, ms, typed) {
    ms = ms || 5000;
    this.seq = (this.seq + 1) & 0xFFFF;
    var req = new Map([[K.SEQ, this.seq], [K.CMD, cmd], [K.PARAMS, params === undefined ? null : params]]);
    var body = MP.encode(req), hdr = new Uint8Array(8), v = new DataView(hdr.buffer);
    v.setUint16(0, 1, true); v.setUint16(2, this.svc, true); v.setUint32(4, body.length, true);
    await this.writeMsg(concat([hdr, body]), ms);
    var rep;
    for (var skip = 0; ; skip++) {                 // a reply to another request (a late completion): not ours
      rep = MP.decode((await this.readMsg(ms)).body, typed);
      if (!(rep instanceof Map) || rep.get(K.SEQ) === undefined || rep.get(K.SEQ) === this.seq || skip >= 4) break;
    }
    if (rep.get(K.STATUS) === 1) return PENDING;   // accepted, completes later (announced on the notify stream)
    if (rep.get(K.STATUS) !== 0) {
      var res = rep.get(K.RESULT), err = res instanceof Map ? res.get(K.ERR) : null;
      throw fail("command 0x" + cmd.toString(16) + " refused (status " + rep.get(K.STATUS) + ", error " + err + ")");
    }
    return rep.get(K.RESULT);
  };
  // the notify stream: read all the time (unread, its messages pile up and the unit hangs), each message
  // handed to the listeners. A preset load ends with event 4 ({0x69: 4, ...}), about 0.3-0.4 s after the request.
  Channel.prototype.pump = function (onMsg) {
    var self = this;
    (async function () {
      while (!self.st.link.closed && !self.st.error) {
        if (self.st.rx.length < 8) { await self.st.wait(100); continue; }
        try {
          var m = await self.readMsg(5000), v = null;
          try { v = MP.decode(m.body); } catch (e) { /* not MessagePack */ }
          onMsg(v);
        } catch (e) { try { console.error('[notify pump stopped] ' + (e && e.message)); } catch (x) {} return; }
      }
    })();
  };

  // ---- the POD Go session
  function PodGo(link) { this.link = link; }
  PodGo.prototype.open = async function () {
    var dev = this.device || {}, chan = function (link, cfg) { var c = new Channel(link, cfg); c.lookOnly = !!dev.lookOnly; c.unit = dev.name; return c; };
    this.ed = chan(this.link, EDITOR); await this.ed.open(4000);
    // POD Go Edit keeps the notify stream open and read: unread, its messages pile up and the unit hangs
    // after some 30 preset loads (hx_ctl.py, 2026-11-01).
    this.nf = chan(this.link, NOTIFY); await this.nf.open(4000);
    var self = this;
    this.waiters = []; this.listeners = [];
    this.nf.pump(function (m) {
      self.heard = Date.now();
      var ev = m instanceof Map ? m.get(0x69) : null;
      if (ev !== 22) self.spoke = self.heard;            // 22: a global setting, which an HX Stomp can tell ten times a second with nobody touching it (2027-01-01)
      self.listeners.forEach(function (fn) { try { fn(m); } catch (e) { /* a listener's own problem */ } });
      self.waiters = self.waiters.filter(function (w) { if (w.ev === ev) { w.done(); return false; } return true; });
    });
    this.lib = chan(this.link, LIBRARIAN); await this.lib.open(4000);
  };
  PodGo.prototype.event = function (ev, ms) {       // resolves on that notify event, or after ms
    var self = this, w = { ev: ev };
    var p = new Promise(function (resolve) {
      var t = setTimeout(function () { self.waiters = self.waiters.filter(function (x) { return x !== w; }); resolve(false); }, ms);
      w.done = function () { clearTimeout(t); resolve(true); };
    });
    this.waiters.push(w);
    return p;
  };
  PodGo.prototype.settle = function (ms) { return sleep(ms); };
  // A snapshot change or a preset load makes the unit send a burst of messages, and they share a small memory with what we send it
  // (POD Go 2.50: 32 pieces of 512 bytes, 31 of them taken after a few quick snapshot changes, free again 1-2 s later). A whole preset
  // sent into that burst came back empty now and then, and once crashed the pedal (2026-12-28). So the next snapshot change, load or
  // whole preset waits until the unit has been quiet for a moment. Only right after such a change: anything else goes at once.
  PodGo.prototype.calm = async function (quiet) {
    if (!this.stirred) return;
    var end = Date.now() + CALM_MAX;
    while (Date.now() < end) {
      var left = quiet - (Date.now() - Math.max(this.stirred, (this.device && this.device.lookOnly ? this.spoke : this.heard) || 0));     // (spoke: without the HX Stomp's settings chatter)
      if (left <= 0) break;
      await sleep(Math.min(left, end - Date.now()));
    }
    this.stirred = 0;
  };
  // Wait until nothing was asked to change, and the unit has said nothing about its preset, for ms; 8 s at most, then an error that keeps the link.
  PodGo.prototype.quiet = async function (ms) {
    var end = Date.now() + 8000;
    for (;;) {
      var left = ms - (Date.now() - Math.max(this.stirred || 0, this.movedAt || 0, this.spoke || 0));
      if (left <= 0) return;
      if (Date.now() + left > end) { var e = fail("The device is busy, so its saved preset wasn't read. Click the preset again in a moment."); e.keep = true; throw e; }
      await sleep(left);
    }
  };
  PodGo.prototype.current = async function () {
    var r = await this.ed.request(CMD.CURRENT);
    return { setlist: r.get(K.SETLIST), preset: r.get(K.PRESET), name: text(r.get(K.NAME) || new Uint8Array(0)),
             dsp: Array.isArray(r.get(0x53)) && typeof r.get(0x53)[0] === 'number' ? r.get(0x53)[0] : null,   // 0x53: DSP in use, x100 (POD Go: with 1,000 for itself)
             edited: r.get(0x75) === true,     // 0x75: unsaved changes in the edit buffer
             snapshot: typeof r.get(0x5c) === "number" ? r.get(0x5c) : null };   // 0x5c: the snapshot playing now (the preset's own is the stored one)
  };
  // The Global EQ in one read, as POD Go Edit's window asks for it (read on a POD Go 2026-12-25): {0x3f on, 0x37 the values of
  // settings 190-200 in order, then two a POD Go doesn't use: a Helix's Level (201) and Apply (202: 1 the 1/4" outputs, 2 XLR,
  // 3 both)}. HX Edit reads and writes a Helix Floor (firmware 2.80 on) with the same commands and numbers, 203 on = true too.
  // Read only. 0x4d is next to it and RESETS the EQ: never send it.
  PodGo.prototype.hasGlobalEq = function () { return !!this.device && (this.device.family === "podgo" || this.device.productId === 0x4248); };
  PodGo.prototype.globalEq = async function () {
    if (!this.hasGlobalEq()) throw fail("only a POD Go's or Helix's Global EQ can be read");
    var n = this.device.family === "podgo" ? 11 : 13, r = await this.ed.request(0x4c, new Map()), v = r instanceof Map ? r.get(0x37) : null;
    if (!Array.isArray(v) || v.length < n || typeof r.get(0x3f) !== "boolean" || !v.slice(0, n).every(function (x) { return typeof x === "number" && isFinite(x); })) throw fail("the Global EQ came back in a form this app doesn't know");
    return { on: r.get(0x3f), vals: v.slice(0, n) };
  };
  // The POD Go's own output level, in dB: {state (0 = running), n (counts the values), l, r}. Only firmware with the level patch answers;
  // any other refuses the request. Read only. Tried on a POD Go 2026-12-25 (notes/level-meter-firmware). The HX Effects VU build gives four
  // more values, path B's own output (-300 while it has none), and the louder of the two is l and r. Its second build adds the followed block's five.
  PodGo.prototype.level = async function () {
    var fx = !!this.device && this.device.productId === 0x4245;
    if (!this.device || (this.device.family !== "podgo" && !fx)) throw fail("only a POD Go's or an HX Effects' level can be read");
    var r = await this.ed.request(0x13); if (fx && (!Array.isArray(r) || (r.length !== 11 && r.length !== 16) || !r.every(function (x) { return typeof x === "number" && isFinite(x); }))) throw fail("the level came back in a form this app doesn't know");
    if (!Array.isArray(r) || r.length < 7 || !r.slice(0, 7).every(function (x) { return typeof x === "number" && isFinite(x); })) throw fail("the level came back in a form this app doesn't know");
    var o = { state: r[0], n: r[1], l: r[3], r: r[4], hl: r[5], hr: r[6] };   // hl, hr: the highest since the last time it was asked
    if (fx) { o.l = Math.max(r[3], r[7]); o.r = Math.max(r[4], r[8]); o.hl = Math.max(r[5], r[9]); o.hr = Math.max(r[6], r[10]); }
    var g = fx ? 11 : 7; if (r.length >= g + 5) { o.gn = r[g]; o.gain = r.slice(g + 1, g + 4); o.grid = r[g + 4] & 255; }   // the followed block's gain reduction: a count, then dB, 0 or less
    return o;
  };
  // Follow one block's gain reduction (0: none), for level() to give. Answers how many meters the block has (0-3). Changes nothing in the
  // preset. Newer builds of the level patch only: any other refuses. Tried on a POD Go 2026-12-25. On an HX Effects a block's place is 1-9
  // on path A, 12-20 on path B.
  PodGo.prototype.followGain = async function (grid) {
    var fx = !!this.device && this.device.productId === 0x4245;
    if (!this.device || (this.device.family !== "podgo" && !fx)) throw fail("only a POD Go's or an HX Effects' gain reduction can be read");
    if (!(fx ? grid >= 0 && grid <= 20 && grid !== 10 && grid !== 11 : grid >= 0 && grid <= 10)) throw fail("no such block");
    return this.ed.request(0x1d, new Map([[0x62, grid]]));
  };
  // Change one Global EQ setting: i 0-10 as in globalEq().vals (settings 190-200, a number, sent as float32), or "on" (203, true or
  // false). 0x19 can write every global setting of the pedal, so only these get past here (201 and 202 on a Helix only). Tried on a POD Go 2026-12-25 (195 and back).
  var GEQ_RANGE = [[20, 20000], [0.1, 10], [-12, 12], [20, 20000], [0.1, 10], [-12, 12], [20, 20000], [0.1, 10], [-12, 12], [19.9, 20000], [20, 20100], [-60, 12]];
  PodGo.prototype.setGlobalEq = async function (i, v) {
    if (!this.hasGlobalEq()) throw fail("only a POD Go's or Helix's Global EQ can be changed");
    var id, val, pod = this.device.family === "podgo";
    if (i === "on" && typeof v === "boolean") { id = 203; val = v; }
    else if (!pod && i === 12 && (v === 1 || v === 2 || v === 3)) { id = 202; val = v; }
    else if (Number.isInteger(i) && GEQ_RANGE[i] && !(pod && i > 10) && typeof v === "number" && isFinite(v)) { id = 190 + i; val = new F32(Math.max(GEQ_RANGE[i][0], Math.min(GEQ_RANGE[i][1], v))); }
    else throw fail("not a Global EQ setting");
    return this.ed.request(0x19, new Map([[0x76, id], [0x77, val]]));
  };
  // Helix Floor: its set lists' own names, [{ id, name }]: librarian request 0, which HX Edit opens with
  // (read 2026-12-26: [{0: "FACTORY 1"}, ... {7: "TEMPLATES"}], names ending in a zero byte)
  PodGo.prototype.setlistNames = async function () {
    var r = await this.lib.request(0, null, 5000);
    if (!Array.isArray(r)) return [];
    return r.filter(function (m) { return m instanceof Map && m.size === 1; }).map(function (m) { var id = m.keys().next().value, v = m.get(id); return { id: Number(id), name: v instanceof Uint8Array ? text(v).trim() : '' }; });
  };
  PodGo.prototype.presetList = async function (setlist) {
    var r = await this.lib.request(CMD.LIB_LIST, new Map([[K.SETLIST, setlist]]), 8000);
    // POD Go: [{slot: {0x6d: name}}]. Helix family: [{number: name}], the number counted across all setlists
    // (setlist 5 starts at 640), so the slot is the number less the list's first one (2026-11-16, Helix Floor).
    var base = null;
    return r.map(function (m) {
      var idx = m.keys().next().value, info = m.get(idx);
      if (info instanceof Map) return { index: idx, number: idx, name: text(info.get(K.NAME) || new Uint8Array(0)) };
      if (base === null) base = idx;
      return { index: idx - base, number: idx, name: info instanceof Uint8Array ? text(info) : String(info == null ? "" : info) };
    });
  };
  PodGo.prototype.select = async function (preset, setlist) {
    if (setlist === undefined) setlist = (await this.current()).setlist;
    await this.calm(CALM_LONG);
    var loaded = this.event(4, 4000);                // "preset loaded"
    await this.ed.request(CMD.LOAD, new Map([[K.SETLIST, setlist], [K.PRESET, preset]]), 5000);
    if (!(await loaded)) await this.settle(500);     // no event seen: give it a moment anyway
    this.stirred = this.movedAt = Date.now();
  };
  // Switch the active snapshot in the edit buffer (0-based), as a snapshot footswitch does: op 88 {0x5c (92) index}.
  // fretwire docs: edit.rs switch_snapshot (byte-identical to HX Edit's). Nothing is stored. A refusal keeps the link.
  PodGo.prototype.selectSnapshot = async function (index) {
    await this.calm(CALM_SHORT);
    this.stirred = Date.now();
    try { await this.ed.request(0x58, new Map([[0x5c, index]]), 3000); }
    catch (e) { if (e.code === "usb" && /refused/.test(e.message)) { e.message = "The device didn't switch to snapshot " + (index + 1) + " (" + e.message + ")."; e.keep = true; } throw e; }
  };
  // HXtra's own command (HX Stomp, builds with six snapshots that have it): -> {made: the preset has snapshots 4-6, live: 1 while one of
  // them plays, current: 0-5}, or null from any other firmware, which refuses it. index: select that one first, which makes 4-6 if
  // there are none, so ask only for one that is there. The pedal's usual answers count 0-2 within the three that are live.
  PodGo.prototype.snapBanks = async function (index) {
    var r;
    if (index !== undefined) { await this.calm(CALM_SHORT); this.stirred = Date.now(); }
    try { r = await this.ed.request(0x65, index === undefined ? null : new Map([[0x5c, index]]), 3000); }
    catch (e) {
      if (!/refused/.test(e.message)) throw e;
      if (index === undefined) return null;
      e.message = "The device didn't switch to snapshot " + (index + 1) + " (" + e.message + ")."; e.keep = true; throw e;
    }
    var ok = r instanceof Map && typeof r.get(0) === "boolean" && (r.get(1) === 0 || r.get(1) === 1) && Number.isInteger(r.get(2)) && r.get(2) >= 0 && r.get(2) <= 5;
    if (!ok) return null;
    var out = { made: r.get(0), live: r.get(1), current: r.get(2) }, n = r.get(3), c = r.get(4);
    if (Array.isArray(n) && n.length === 6) out.names = n.map(function (x) { return typeof x === "string" ? x : text(x && x.b || x || []); });
    if (Array.isArray(c) && c.length === 6 && c.every(function (x) { return whole(x, 11); })) out.colours = c;
    return out;
  };
  // One snapshot's name (1-10 characters) or colour (0-11) in what the pedal is playing, whichever plays. Not for 4-6 before they are made.
  PodGo.prototype.labelSnapshot = async function (index, name, colour) {
    await this.ed.request(0x65, new Map([[0x5c, index], name !== null ? [K.NAME, new TextEncoder().encode(String(name).slice(0, 10))] : [0x5d, colour]]), 3000);
  };
  // Single edits to a unit that is otherwise only looked at (editOk). Only an answer to 0x65 on this connection opens the gate. -> did it
  PodGo.prototype.allowEdits = async function () {
    var ok = !!(this.device && this.device.lookOnly && await this.snapBanks());
    this.ed.edit = ok; return ok;
  };
  PodGo.prototype.readPreset = async function (withSnap56) {
    var r = await this.ed.request(CMD.GET_EDITBUF, withSnap56 ? new Map([[0x7a, 1]]) : null, 8000);
    if (!(r instanceof Uint8Array)) throw fail("the unit didn't send a preset");
    return r;
  };
  // A stored preset straight from its slot, without loading it: what plays, and unsaved changes, stay as they are. Librarian op 4
  // {0x6b setlist, 0x6c slot, 0x65: 2}, the request POD Go Edit's own backup sends (PodGoLibrarianService::getPreset, 2.50).
  // -> the l6-helix blob, or null: nothing was ever saved there. Tried on a POD Go 2026-12-28: 128 slots in 0.5 s, snapshots 5 and 6
  // included, the same presets as loading each; only the firmware's version stamp and the order of the controllers differ. See asLoaded.
  // Not within a second of a save: a slot read milliseconds after it was saved came back damaged, and stayed damaged (POD Go, 2026-12-29;
  // that the read did it is likely, not proven). Loading a slot right after saving it is what the app has always done, without trouble.
  PodGo.prototype.readStored = async function (setlist, slot) {
    var left = (this.savedAt || 0) + 1000 - Date.now(); if (left > 0) await sleep(left);
    var r = await this.lib.request(0x04, new Map([[K.SETLIST, setlist], [K.PRESET, slot], [0x65, 2]]), 8000);
    if (r === null || r === undefined) return null;
    if (!(r instanceof Uint8Array)) throw fail("the unit didn't send the preset in slot " + (slot + 1));
    return r;
  };
  // Is a stored preset already in the form the pedal gives when it's loaded? One written by another editor and never saved on the pedal
  // isn't: it has a section 12 (128 names), and block kinds and missing settings the pedal puts right only on loading (2026-12-28).
  function asLoaded(blob) {
    try {
      var p = MP.decodeAt(blob, 0)[1]; p = MP.decodeAt(blob, p)[1];
      var sec = MP.decodeAt(blob, p)[0]; return sec instanceof Map && Array.from(sec.keys()).every(function (k) { return k <= 7 || k === 10 || k === 0x64 || k === 0x65; });   // 0x64, 0x65: HXtra's own (hxtra.js)
    } catch (e) { return false; }
  }
  // What the unit says about its firmware, from the edit buffer's section 7 {35: version, 36: code, 37: build}:
  // version 0x03800020 is 3.80.0 (major, then minor and patch as hex digits). On the POD Go the read also asks
  // for snapshots 5 and 6: only the six-snapshot firmware answers, with key 14.
  PodGo.prototype.firmware = async function () {
    var pod = !this.device || this.device.family !== "helix";
    var b = await this.readPreset(pod), p = MP.decodeAt(b, 0)[1];
    p = MP.decodeAt(b, p)[1];
    var sec = MP.decodeAt(b, p)[0], s7 = sec instanceof Map ? sec.get(7) : null;
    if (!(s7 instanceof Map)) return null;
    var v = s7.get(35), str = function (x) { return x instanceof Uint8Array ? text(x) : x == null ? "" : String(x); };
    return {
      version: typeof v === "number" ? (v >>> 24) + "." + (v >>> 16 & 255).toString(16) + "." + (v >>> 8 & 255).toString(16) : "",
      raw: v, code: str(s7.get(36)), build: str(s7.get(37)),
      // true: the read carried snapshots 5/6 (key 14). null: can't tell: for a preset without them the
      // six-snapshot firmware's read is the same as stock's, so the app finds out later (live.js sixSure)
      sixSnap: pod && snapshots56(b) ? true : pod ? null : false
    };
  };
  PodGo.prototype.writeEditBuffer = async function (blob) {
    if (text(blob.slice(1, 9)) !== "l6-helix") throw fail("that isn't a POD Go preset");
    await this.calm(CALM_LONG);
    var done = this.event(20, 4000);                 // the request's completion, if it completes later
    if (await this.ed.request(CMD.SET_EDITBUF, new Map([[K.PBLOB, blob]]), 10000) === PENDING) await done;
    await this.settle(150);
    this.stirred = Date.now();
  };
  // the same to a unit that is otherwise only looked at: the gate lets this one preset through, and nothing like it before or after
  PodGo.prototype.writeOnly = async function (blob) {
    this.ed.whole = blob; try { await PodGo.prototype.writeEditBuffer.call(this, blob); } finally { this.ed.whole = null; }      // (live.js shuts writeEditBuffer itself on such a unit)
  };
  PodGo.prototype.saveAs = async function (slot, name, setlist) {
    if (setlist === undefined) setlist = (await this.current()).setlist;
    var nm = new TextEncoder().encode(String(name).slice(0, 16));
    var done = this.event(20, 6000);
    if (await this.ed.request(CMD.SAVE_AS, new Map([[K.SETLIST, setlist], [K.PRESET, slot], [K.NAME, concat([nm, Uint8Array.of(0)])]]), 15000) === PENDING) await done;
    this.savedAt = Date.now();
    await this.settle(150);
  };
  PodGo.prototype.restore = async function (slot, blob, name, setlist) {
    if (setlist === undefined) setlist = (await this.current()).setlist;
    await this.select(slot, setlist);                // the slot being restored is the current preset
    await this.writeEditBuffer(blob);
    await this.saveAs(slot, name, setlist);
  };
  // The user IR store's directory (read only): op 254 opens the browse side, op 13 {101: 2} lists the slots
  // that hold an IR as [{112 slot (0-based), 109 name, 104 MD5, 114/115 length}] (fretwire docs/protocol.md
  // "The user IR store", read on POD Go units 2026-10-14). -> [{slot (0-based), name, md5}]
  // opts.noBrowse: skip op 254 (HX units: the list alone was read on the HX Effects 2026-12-20; 254 untried there)
  PodGo.prototype.irList = async function (opts) {
    if (!(opts && opts.noBrowse)) try { await this.lib.request(254, new Map(), 5000); } catch (e) { /* not needed on every unit */ }
    var r = await this.lib.request(13, new Map([[0x65, 2]]), 15000);
    if (!Array.isArray(r)) return [];
    return r.filter(function (m) { return m instanceof Map && typeof m.get(112) === "number"; }).map(function (m) {
      var nm = m.get(109), md = m.get(104);
      var str = function (x) { return x instanceof Uint8Array ? text(x) : String(x || "").split("\0")[0]; };
      return { slot: m.get(112), name: str(nm).trim(), md5: str(md) };
    });
  };
  // op 9's target, key for key as HX Edit sends it (fretwire's test against import_ir.pcapng): the 32-byte
  // NUL-padded name and the samples as str16, 113 the samples' little-endian word sum.
  function irUploadParams(slot, name, blob) {
    var dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength), sum = 0;
    for (var i = 0; i < blob.length; i += 4) sum = (sum + dv.getUint32(i, true)) >>> 0;
    var nm = new Uint8Array(32), src = String(name).replace(/[^\x20-\x7e]/g, "").slice(0, 31);
    for (var k = 0; k < src.length; k++) nm[k] = src.charCodeAt(k);
    return new Map([[112, slot], [113, sum], [109, new Str16(nm)], [114, 1], [115, 3],
      [123, false], [124, false], [125, 0], [110, new Str16(blob)]]);
  }
  // One user IR slot's record (op 12, inside an op 255 session): null, or {slot, name, used, checksum}.
  PodGo.prototype.irSelect = async function (slot) {
    var r = await this.lib.request(12, new Map([[112, slot]]), 5000);
    if (!(r instanceof Map)) return null;
    var nm = r.get(109);
    return { slot: slot, name: nm instanceof Uint8Array ? text(nm) : String(nm || "").split("\0")[0],
             used: (r.get(114) || 0) > 0, checksum: r.get(113) >>> 0 };
  };
  // Write a user IR (a converted NAM capture: 2,048 float samples, 8,192 bytes) into slot (0-based), as POD Go
  // Edit's import does (fretwire docs/protocol.md "The user IR store": op 255 session, op 9 upload, op 13
  // commit, op 254 end). Writes the unit's flash; refuses a slot that holds an IR unless overwrite. The length
  // fields are fixed at 2,048 samples (114 1, 115 3): a declared length shorter than the data wedges the unit.
  // -> the slot's record as the unit reads it back (checksum checked).
  PodGo.prototype.irUpload = async function (slot, name, blob, overwrite) {
    if (!(blob instanceof Uint8Array) || blob.length !== 8192) throw fail("an IR here is 2,048 samples (8,192 bytes)");
    if (!(slot >= 0 && slot < 128)) throw fail("IR slots are 1 to 128");
    var params = irUploadParams(slot, name, blob), sum = params.get(113), self = this;
    await this.lib.request(255, new Map(), 5000);
    try {
      var before = await this.irSelect(slot);
      if (before && before.used && !overwrite) throw fail("IR slot " + (slot + 1) + " already holds \"" + before.name + "\"");
      var r = await this.lib.request(9, params, 30000);
      if (r === PENDING) await sleep(1200);           // accepted; the flash write finishes after the reply
      await this.lib.request(13, new Map([[0x65, 2]]), 15000);
      var got = null;
      for (var t = 0; t < 6; t++) {
        got = await self.irSelect(slot);
        if (got && got.used && got.checksum === sum) break;
        await sleep(700);
      }
      if (!got || !got.used || got.checksum !== sum) throw fail("the " + ((self.device && self.device.name) || "unit") + " didn't store the IR in slot " + (slot + 1) + " (it reads back different)");
      return got;
    } finally {
      try { await this.lib.request(254, new Map(), 5000); } catch (e) { /* the session ends with the connection anyway */ }
    }
  };
  // ---- managing the user IR store (fretwire docs/protocol.md "The user IR store": op 10 rename, op 15 delete,
  // op 11 stream a slot's samples; each inside an op 255 session, op 13 commits, op 254 ends). Mapped on an HX Stomp
  // (2026-08-22); on the POD Go upload is proven, rename/delete/read are checked here by reading the slot back.
  function irName32(name) {
    var nm = new Uint8Array(32), src = String(name).replace(/[^\x20-\x7e]/g, "").slice(0, 31);
    for (var k = 0; k < src.length; k++) nm[k] = src.charCodeAt(k);
    return new Str16(nm);
  }
  PodGo.prototype.irSession = async function (fn) {
    await this.lib.request(255, new Map(), 5000);
    try { return await fn(); }
    finally { try { await this.lib.request(254, new Map(), 5000); } catch (e) { /* ends with the connection anyway */ } }
  };
  PodGo.prototype.irCommit = async function () { await this.lib.request(13, new Map([[0x65, 2]]), 15000); };
  // poll a slot's record until ok(record) (the flash write finishes after the reply)
  PodGo.prototype.irWait = async function (slot, ok, what) {
    var got = null;
    for (var t = 0; t < 8; t++) { got = await this.irSelect(slot); if (ok(got)) return got; await sleep(500); }
    throw fail("the " + ((this.device && this.device.name) || "unit") + " didn't " + what + " (IR slot " + (slot + 1) + " reads back unchanged)");
  };
  PodGo.prototype.irRename = async function (slot, name) {
    var self = this, want = String(name).replace(/[^\x20-\x7e]/g, "").slice(0, 31).trim();
    if (!want) throw fail("an IR needs a name");
    return this.irSession(async function () {
      var before = await self.irSelect(slot);
      if (!before || !before.used) throw fail("IR slot " + (slot + 1) + " is empty");
      var r = await self.lib.request(10, new Map([[112, slot], [109, irName32(want)]]), 15000);
      if (r === PENDING) await sleep(600);
      await self.irCommit();
      return self.irWait(slot, function (g) { return g && g.used && g.name.trim() === want; }, "rename the IR");
    });
  };
  PodGo.prototype.irDelete = async function (slot) {
    var self = this;
    return this.irSession(async function () {
      var before = await self.irSelect(slot);
      if (!before || !before.used) return null;
      var r = await self.lib.request(15, new Map([[112, slot]]), 15000);
      if (r === PENDING) await sleep(800);
      await self.irCommit();
      await self.irWait(slot, function (g) { return !g || !g.used; }, "delete the IR");
      return before;
    });
  };
  // A slot's samples (8,192 bytes), checked against the word sum the unit holds for it -> {slot, name, blob}
  PodGo.prototype.irRead = async function (slot) {
    var self = this;
    return this.irSession(async function () {
      var info = await self.irSelect(slot);
      if (!info || !info.used) throw fail("IR slot " + (slot + 1) + " is empty");
      var r = await self.lib.request(11, new Map([[112, slot], [0x65, 2]]), 20000), blob = null;
      var pick = function (v, depth) {
        if (blob || depth > 4) return;
        if (v instanceof Str16) v = v.bytes || v.b || v.v;
        if (v instanceof Uint8Array && v.length === 8192) { blob = v; return; }
        if (v instanceof Map) v.forEach(function (x) { pick(x, depth + 1); });
        else if (Array.isArray(v)) v.forEach(function (x) { pick(x, depth + 1); });
      };
      pick(r, 0);
      if (!blob) throw fail("the unit didn't send IR slot " + (slot + 1) + "'s samples");
      var dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength), sum = 0;
      for (var i = 0; i < blob.length; i += 4) sum = (sum + dv.getUint32(i, true)) >>> 0;
      if (sum !== info.checksum) throw fail("IR slot " + (slot + 1) + " read back damaged (checksum differs): nothing moved");
      return { slot: slot, name: info.name.trim(), blob: blob.slice() };
    });
  };
  PodGo.prototype.onNotify = function (fn) { this.listeners.push(fn); };
  PodGo.prototype.slotInfo = async function (pos) {
    var r = await this.ed.request(CMD.OBJECT_INFO, new Map([[0x62, pos]]), 5000, true);
    if (!(r instanceof Map) || !(r.get(24) instanceof Map) || !(r.get(24).get(20) instanceof Map)) return null;
    var o = r.get(24), b = o.get(20), ids = b.get(24), vals = b.get(11);
    var raw = vals instanceof Map && Array.isArray(vals.get(4)) ? vals.get(4) : [], two = b.get(12) instanceof Map && Array.isArray(b.get(12).get(4)) ? b.get(12).get(4) : [];
    // types[k]: "float" (knobs, dB, Hz), "int" (selectors), "bool" (switches), as the unit holds them
    return { pos: pos, kind: o.get(19), category: b.get(9), on: b.get(10),
             model: ids instanceof Map ? ids.get(25) : null,
             values: raw.map(function (v) { return v instanceof F32 ? v.v : v; }),
             second: two.map(function (v) { return v instanceof F32 ? v.v : v; }),           // a dual cab's second cab
             types: raw.map(function (v) { return v instanceof F32 ? "float" : typeof v === "boolean" ? "bool" : typeof v === "number" ? "int" : "other"; }) };
  };
  // One block on or off in the snapshot playing: 0x29 {0x62 position, 0x3b on}. Found in the HX Stomp's 3.80 firmware (the handler at
  // 0x28e1b53c gives the block's bypass the opposite of 0x3b), and works on one (2027-01-01). Nothing is saved.
  PodGo.prototype.setBlockOn = function (pos, on) {
    return this.ed.request(CMD.SET_ON, new Map([[0x62, pos], [0x3b, !!on]]));
  };
  // value: a number goes as float32 (knobs, dB, Hz), unless asInt (selectors: an integer); a boolean as a boolean
  PodGo.prototype.setParam = function (pos, index, value, asInt) {
    var v = typeof value === "boolean" ? value : asInt ? Math.round(value) : new F32(value);
    return this.ed.request(CMD.SET_PARAM, new Map([[0x62, pos], [0x1d, true], [0x1a, 0], [0x1c, index], [0x77, v]]));
  };
  // Several knob changes in one go: write every request, then read the replies in order. In a browser each USB
  // transfer costs a millisecond or two, so not waiting between requests saves most of the time. Checked on a
  // Helix Floor (2026-11-16): up to 8 outstanding, every reply in order and status 0. items: [[pos, index, value, asInt]].
  PodGo.prototype.setParams = async function (items) {
    var ch = this.ed, ms = 5000;
    for (var i = 0; i < items.length; i++) {
      var it = items[i], value = it[2];
      var v = typeof value === "boolean" ? value : it[3] ? Math.round(value) : new F32(value);
      ch.seq = (ch.seq + 1) & 0xFFFF;
      var req = new Map([[K.SEQ, ch.seq], [K.CMD, CMD.SET_PARAM],
        // it[4]: the index among the block's extra values (Trails), which take 0x1d false and their own index
        // (fretwire docs/protocol.md "Target key 29"); sent as a knob index the unit refuses them with -3
        [K.PARAMS, new Map([[0x62, it[0]], [0x1d, it[4] === undefined], [0x1a, it[5] ? 1 : 0], [0x1c, it[4] === undefined ? it[1] : it[4]], [0x77, v]])]]);
      var body = MP.encode(req), hdr = new Uint8Array(8), dv = new DataView(hdr.buffer);
      dv.setUint16(0, 1, true); dv.setUint16(2, ch.svc, true); dv.setUint32(4, body.length, true);
      await ch.writeMsg(concat([hdr, body]), ms);
    }
    var refused = null;                                 // read every reply first, so the channel stays in step
    for (var j = 0; j < items.length; j++) {
      var rep = MP.decode((await ch.readMsg(ms)).body);
      var st = rep.get(K.STATUS);
      if (st !== 0 && st !== 1 && !refused) refused = st;
    }
    if (refused !== null) {                             // the unit said no to a value: still connected
      var e = fail("The " + (this.device && this.device.name || "POD Go") + " didn't take that change (status " + refused + ").");
      e.keep = true; throw e;
    }
  };
  PodGo.prototype.close = async function () {
    for (var c of [this.lib, this.nf, this.ed]) if (c) await c.st.fin();
    await sleep(200);
    await this.link.close();
  };

  // key 14 in a preset read with the marker: { holder, mask, records: [{ snapshot, name, colour }] } or null
  var RECSZ = 0x28c, NAME = 0x27e, COLOR = 0x27c;
  function snapshots56(blob) {
    for (var k = 0; k + 3 < blob.length; k++) {
      if (blob[k] === 0x87 && blob[k + 1] === 0x0e && blob[k + 2] === 0xc5) {
        var holder = blob[k + 5], mask = blob[k + 6], recs = [], j = 0;
        for (var i = 0; i < 3; i++) if (mask >> i & 1) {
          var r = blob.subarray(k + 9 + j * RECSZ, k + 9 + (j + 1) * RECSZ); j++;
          recs.push({ snapshot: i + 4, name: text(r.subarray(NAME, NAME + 11)), colour: r[COLOR] });
        }
        return { at: k, holder: holder + 1, mask: mask, records: recs };
      }
    }
    return null;
  }

  // ---- snapshot names and LED colours (1 to 6), edited in place in a preset blob
  // Stock section (key 10 of the preset): {..., 10: [4 x {4: name str, 12: colour, ...}]}; entries 0-2 are
  // snapshots 1-3, entry 3 is whichever of 4-6 the unit holds in its fourth slot (key 14's holder, else 4).
  // Key 14 (six-snapshot firmware, read with the app marker) holds the records of the other two: name at
  // +0x27e (11 bytes, NUL-padded), colour at +0x27c. Only bytes inside section 10 change; the offset table's
  // end entries follow a length change, so the unit's own bytes stay as they were everywhere else.
  var COLOURS = ["Auto", "White", "Red", "Dark Orange", "Light Orange", "Yellow", "Green", "Turquoise", "Blue", "Violet", "Pink", "Off"];
  var NAME_MAX = 10;
  function mapEntries(b, p) {       // [{k, ks, vs, ve}] of the map at p, and where it ends
    var t = b[p], n, q, dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if ((t & 0xf0) === 0x80) { n = t & 15; q = p + 1; }
    else if (t === 0xde) { n = dv.getUint16(p + 1); q = p + 3; }
    else throw fail("preset: a map was expected");
    var out = [];
    for (var i = 0; i < n; i++) { var k = dec(b, q), v = dec(b, k[1]); out.push({ k: k[0], ks: q, vs: k[1], ve: v[1] }); q = v[1]; }
    return { entries: out, end: q };
  }
  function arrayItems(b, p) {
    var t = b[p], n, q, dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if ((t & 0xf0) === 0x90) { n = t & 15; q = p + 1; }
    else if (t === 0xdc) { n = dv.getUint16(p + 1); q = p + 3; }
    else throw fail("preset: an array was expected");
    var out = [];
    for (var i = 0; i < n; i++) { var e = dec(b, q)[1]; out.push({ s: q, e: e }); q = e; }
    return out;
  }
  function layout(blob) {           // where everything editable is
    if (text(blob.slice(1, 9)) !== "l6-helix") throw fail("that isn't a POD Go preset");
    var p = dec(blob, 0)[1], tableAt = p, root = dec(blob, p)[1];
    var top = mapEntries(blob, root), s10 = top.entries.find(function (e) { return e.k === 10; });
    if (!s10) throw fail("preset: no snapshot section");
    var sec = mapEntries(blob, s10.vs), list = sec.entries.find(function (e) { return e.k === 10; });
    var stock = arrayItems(blob, list.vs).map(function (it) {
      var m = mapEntries(blob, it.s), nm = m.entries.find(function (e) { return e.k === 4; }), col = m.entries.find(function (e) { return e.k === 12; });
      return { name: nm, colour: col };
    });
    var s56 = snapshots56(blob), recs = [];
    if (s56) {
      var j = 0;
      for (var i = 0; i < 3; i++) if (s56.mask >> i & 1) { recs.push({ snapshot: i + 4, at: s56.at + 9 + j * RECSZ }); j++; }
    }
    return { tableAt: tableAt, stock: stock, holder: s56 ? s56.holder : 4, recs: recs, has56: !!s56 };
  }
  function snapshotList(blob) {     // [{ snapshot, name, colour, where }] for 1-6 (5 and 6 only when the preset carries them)
    var L = layout(blob), out = [];
    L.stock.forEach(function (st, i) {
      var nm = dec(blob, st.name.vs)[0], col = st.colour ? dec(blob, st.colour.vs)[0] : 0;
      out.push({ snapshot: i < 3 ? i + 1 : L.holder, name: text(nm), colour: col, where: { stock: i } });
    });
    L.recs.forEach(function (r) {
      out.push({ snapshot: r.snapshot, name: text(blob.subarray(r.at + NAME, r.at + NAME + 11)), colour: blob[r.at + COLOR], where: { rec: r.snapshot } });
    });
    out.sort(function (a, b) { return a.snapshot - b.snapshot; });
    return { snapshots: out, has56: L.has56 };
  }
  function cleanName(name) {
    var s = String(name).replace(/[^\x20-\x7e]/g, "").slice(0, NAME_MAX);
    return new TextEncoder().encode(s);
  }
  function setSnapshot(blob, snapshot, name, colour) {   // a new blob with that snapshot's name and/or colour changed
    var L = layout(blob), b = blob.slice();
    var rec = L.recs.find(function (r) { return r.snapshot === snapshot; });
    var si = snapshot <= 3 ? snapshot - 1 : (snapshot === L.holder ? 3 : -1);
    if (rec) {
      if (name !== null && name !== undefined) { var n = cleanName(name), f = new Uint8Array(11); f.set(n); b.set(f, rec.at + NAME); }
      if (colour !== null && colour !== undefined) b[rec.at + COLOR] = colour;
      return b;
    }
    if (si < 0) throw fail("snapshot " + snapshot + " isn't in this preset");
    var st = L.stock[si];
    if (colour !== null && colour !== undefined) {
      if (!st.colour) throw fail("preset: snapshot " + snapshot + " has no colour entry");
      if (st.colour.ve - st.colour.vs !== 1 || b[st.colour.vs] > 0x7f) throw fail("preset: unexpected colour encoding");
      b[st.colour.vs] = colour;
    }
    if (name !== null && name !== undefined) {
      var nb = concat([cleanName(name), Uint8Array.of(0)]);         // as the unit writes it: text and a NUL
      var enc = concat([nb.length < 32 ? Uint8Array.of(0xa0 | nb.length) : Uint8Array.of(0xd9, nb.length), nb]);
      var delta = enc.length - (st.name.ve - st.name.vs);
      b = concat([b.subarray(0, st.name.vs), enc, b.subarray(st.name.ve)]);
      if (delta) {                                  // section 10 is the last: only the table's end entries move
        var tv = new DataView(b.buffer, b.byteOffset + L.tableAt + 3, 48);
        for (var w = 10; w < 12; w++) tv.setUint32(4 * w, tv.getUint32(4 * w, true) + delta, true);
      }
    }
    return b;
  }

  async function connect(usb, opts) {
    opts = opts || {};
    if (!usb) throw fail("This browser has no WebUSB: use Chrome or Edge on a computer.", "nousb");
    var kinds = opts.devices || DEVICES.filter(function (d) { return d.family === "podgo"; });   // POD Go Wireless and wired
    var match = function (d) { return kinds.find(function (k) { return d.vendorId === k.vendorId && d.productId === k.productId; }); };
    var dev = (await usb.getDevices()).find(match);
    // opts.others: Line 6 units this app can't use yet, asked for too so that the app can say which one it found
    // (opts.otherName, from the main process; it never hands one of them over)
    if (!dev) {
      try { dev = await usb.requestDevice({ filters: kinds.concat(opts.others || []).map(function (k) { return { vendorId: k.vendorId, productId: k.productId }; }) }); }
      catch (e) {
        var other = opts.otherName ? await opts.otherName() : null;
        if (!other) throw e;
        throw Object.assign(fail(other + " found, but HX-Companion doesn't work with it yet." + (/Stomp/.test(other) ? " A look-only HX Stomp test version is on the project's GitHub Releases page: testers welcome." : "")), { keep: true });
      }
      if (!match(dev)) throw fail("that device isn't one this app can use");
    }
    var kind = match(dev) || DEVICES[0];
    // Windows is slower to open, and a device left half-open by an earlier try says "an operation that changes
    // interface state is in progress": wait for it and try once more; a device already open is used as it is.
    if (!dev.opened) {
      try { await dev.open(); }
      catch (e) {
        if (!/in progress/i.test(e.message || "")) throw e;
        await sleep(1000);
        if (!dev.opened) await dev.open();
      }
    }
    if (dev.configuration === null) await dev.selectConfiguration(1);
    try { await dev.claimInterface(0); }
    catch (e) {
      try { await dev.close(); } catch (x) { /* */ }
      throw fail("Another program has the " + kind.name + ": quit POD Go Edit, HX Edit, Line 6 Central and any other copy of HX-Companion, then try again." +
        (/win/i.test(navigator.platform || "") ? " On Windows the Line 6 driver may be holding it (" + e.message + ")." : ""), "busy");
    }
    var alt = dev.configuration.interfaces[0].alternate, epIn = null, epOut = null, mtu = 512;
    alt.endpoints.forEach(function (e) {
      if (e.type !== "bulk") return;
      if (e.direction === "in") { epIn = e.endpointNumber; mtu = e.packetSize; } else epOut = e.endpointNumber;
    });
    if (epIn === null || epOut === null) throw fail("the POD Go's USB interface isn't the one expected");
    var link = new Link(dev, epOut, epIn, mtu, opts.log); link.unit = kind.name;
    link.start();
    await sleep(500);                                   // stale inbound data goes to no stream
    var pg = new PodGo(link);
    pg.device = kind;
    try { await pg.open(); } catch (e) { await link.close(); throw e; }
    return pg;
  }

  // Line 6 units the app can't use yet, by USB id (named by main.js when one of them is all there is)
  var OTHERS = [0x4246, 0x4253, 0x424A, 0x4249].map(function (id) { return { vendorId: 0x0E41, productId: id }; });
  root.PODGOUSB = { F32: F32, connect: connect, DEVICES: DEVICES, OTHERS: OTHERS, MP: MP, snapshots56: snapshots56, asLoaded: asLoaded, snapshotList: snapshotList, setSnapshot: setSnapshot,
                    COLOURS: COLOURS, NAME_MAX: NAME_MAX, text: text, CMD: CMD, K: K, APP: APP, irUploadParams: irUploadParams,
                    PodGo: PodGo, Channel: Channel, Link: Link, LOOK: LOOK, lookOk: lookOk };   // for the tests
})(typeof self !== "undefined" ? self : this);
