// POD Go preset codec: the unit's "l6-helix" MessagePack, decoded so that every value keeps its wire encoding.
// Re-encoding an unedited preset gives back the same bytes (checked on 128 presets, test/codec.test.js); an edit
// changes only what it touches. See ../format-research/PRESET_FORMAT.md.
//
// Nodes: null, true, false, or {t, ...}:
//   {t:'int', v, f}      f = format byte (0xcc..0xd3) or null for a fixint
//   {t:'f32', v} / {t:'f64', v}
//   {t:'str', v, f}      v = JS string (bytes as Latin-1, so NULs and any byte survive); f = 0xa0 fixstr, 0xd9..0xdb
//   {t:'bin', v, f}      v = Uint8Array
//   {t:'arr', a, f}      f = null fixarray, 0xdc / 0xdd
//   {t:'map', e, f}      e = [[keyNode, valueNode], ...]
(function (root) {
  'use strict';

  var curB = null, curDV = null;
  function dec(b, p) {
    if (b !== curB) { curB = b; curDV = new DataView(b.buffer, b.byteOffset, b.byteLength); }
    var c = b[p], dv = curDV;
    if (c <= 0x7f) return [{ t: 'int', v: c, f: null }, p + 1];
    if (c >= 0xe0) return [{ t: 'int', v: c - 256, f: null }, p + 1];
    if (c >= 0x80 && c <= 0x8f) return coll(b, 'map', c & 15, p + 1, null);
    if (c >= 0x90 && c <= 0x9f) return coll(b, 'arr', c & 15, p + 1, null);
    if (c >= 0xa0 && c <= 0xbf) return str(b, c & 31, p + 1, 0xa0);
    switch (c) {
      case 0xc0: return [null, p + 1];
      case 0xc2: return [false, p + 1];
      case 0xc3: return [true, p + 1];
      case 0xc4: return bin(b, b[p + 1], p + 2, c);
      case 0xc5: return bin(b, dv.getUint16(p + 1), p + 3, c);
      case 0xc6: return bin(b, dv.getUint32(p + 1), p + 5, c);
      case 0xca: return [{ t: 'f32', v: dv.getFloat32(p + 1) }, p + 5];
      case 0xcb: return [{ t: 'f64', v: dv.getFloat64(p + 1) }, p + 9];
      case 0xcc: return [{ t: 'int', v: b[p + 1], f: c }, p + 2];
      case 0xcd: return [{ t: 'int', v: dv.getUint16(p + 1), f: c }, p + 3];
      case 0xce: return [{ t: 'int', v: dv.getUint32(p + 1), f: c }, p + 5];
      case 0xcf: return [{ t: 'int', v: Number(dv.getBigUint64(p + 1)), f: c }, p + 9];
      case 0xd0: return [{ t: 'int', v: dv.getInt8(p + 1), f: c }, p + 2];
      case 0xd1: return [{ t: 'int', v: dv.getInt16(p + 1), f: c }, p + 3];
      case 0xd2: return [{ t: 'int', v: dv.getInt32(p + 1), f: c }, p + 5];
      case 0xd3: return [{ t: 'int', v: Number(dv.getBigInt64(p + 1)), f: c }, p + 9];
      case 0xd9: return str(b, b[p + 1], p + 2, c);
      case 0xda: return str(b, dv.getUint16(p + 1), p + 3, c);
      case 0xdb: return str(b, dv.getUint32(p + 1), p + 5, c);
      case 0xdc: return coll(b, 'arr', dv.getUint16(p + 1), p + 3, c);
      case 0xdd: return coll(b, 'arr', dv.getUint32(p + 1), p + 5, c);
      case 0xde: return coll(b, 'map', dv.getUint16(p + 1), p + 3, c);
      case 0xdf: return coll(b, 'map', dv.getUint32(p + 1), p + 5, c);
    }
    throw new Error('MessagePack: type 0x' + c.toString(16) + ' at ' + p);
  }
  function str(b, n, p, f) {
    if (p + n > b.length) throw new Error('MessagePack: truncated');
    var s = ''; for (var i = 0; i < n; i++) s += String.fromCharCode(b[p + i]);
    return [{ t: 'str', v: s, f: f }, p + n];
  }
  function bin(b, n, p, f) { return [{ t: 'bin', v: b.slice(p, p + n), f: f }, p + n]; }
  function coll(b, kind, n, p, f) {
    var out = [], r, k;
    for (var i = 0; i < n; i++) {
      if (kind === 'map') { k = dec(b, p); r = dec(b, k[1]); out.push([k[0], r[0]]); p = r[1]; }
      else { r = dec(b, p); out.push(r[0]); p = r[1]; }
    }
    return [kind === 'map' ? { t: 'map', e: out, f: f } : { t: 'arr', a: out, f: f }, p];
  }

  // ---- encode
  function Out() { this.parts = []; this.n = 0; }
  Out.prototype.push = function (u8) { this.parts.push(u8); this.n += u8.length; };
  Out.prototype.bytes = function () {
    var o = new Uint8Array(this.n), q = 0;
    this.parts.forEach(function (p) { o.set(p, q); q += p.length; }); return o;
  };
  function be(f, n, fn, v) { var a = new Uint8Array(1 + n), d = new DataView(a.buffer); a[0] = f; d[fn](1, v); return a; }
  function hdr(f, n, fixBase) {
    if (f === null || f === undefined || f === fixBase) return new Uint8Array([fixBase | n]);
    if (f === 0xd9 || f === 0xc4) return new Uint8Array([f, n]);
    if (f === 0xda || f === 0xc5 || f === 0xdc || f === 0xde) return be(f, 2, 'setUint16', n);
    return be(f, 4, 'setUint32', n);
  }
  function enc(o, out) {
    if (o === null || o === undefined) return out.push(new Uint8Array([0xc0]));
    if (o === true) return out.push(new Uint8Array([0xc3]));
    if (o === false) return out.push(new Uint8Array([0xc2]));
    switch (o.t) {
      case 'int': return out.push(encInt(o.v, o.f));
      case 'f32': return out.push(be(0xca, 4, 'setFloat32', o.v));
      case 'f64': return out.push(be(0xcb, 8, 'setFloat64', o.v));
      case 'str': {
        var s = new Uint8Array(o.v.length);
        for (var i = 0; i < o.v.length; i++) s[i] = o.v.charCodeAt(i) & 0xff;
        var f = o.f;
        if (f === 0xa0 && s.length > 31) f = 0xd9;            // an edit grew a fixstr past its limit
        out.push(hdr(f, s.length, 0xa0)); return out.push(s);
      }
      case 'bin': out.push(hdr(o.f || 0xc4, o.v.length, -1)); return out.push(o.v);
      case 'arr': out.push(hdr(o.f, o.a.length, 0x90)); o.a.forEach(function (x) { enc(x, out); }); return;
      case 'map': out.push(hdr(o.f, o.e.length, 0x80)); o.e.forEach(function (kv) { enc(kv[0], out); enc(kv[1], out); }); return;
    }
    throw new Error('cannot encode ' + JSON.stringify(o));
  }
  function encInt(v, f) {
    if (f === null || f === undefined) {
      if (v >= 0 && v <= 0x7f) return new Uint8Array([v]);
      if (v < 0 && v >= -32) return new Uint8Array([v + 256]);
      f = v < 0 ? (v >= -128 ? 0xd0 : v >= -32768 ? 0xd1 : 0xd2) : (v <= 0xff ? 0xcc : v <= 0xffff ? 0xcd : 0xce);
    }
    switch (f) {
      case 0xcc: return new Uint8Array([f, v & 0xff]);
      case 0xcd: return be(f, 2, 'setUint16', v);
      case 0xce: return be(f, 4, 'setUint32', v);
      case 0xd0: return be(f, 1, 'setInt8', v);
      case 0xd1: return be(f, 2, 'setInt16', v);
      case 0xd2: return be(f, 4, 'setInt32', v);
      case 0xcf: return be(f, 8, 'setBigUint64', BigInt(v));
      case 0xd3: return be(f, 8, 'setBigInt64', BigInt(v));
    }
  }
  function encode(o) { var out = new Out(); enc(o, out); return out.bytes(); }

  // ---- the preset: magic, 48-byte offset table, section map
  var ORDER = [0, 1, 3, 4, 2, 5, 6, 7, 10];   // the table's order after the map's own offset
  function split(blob) {
    var a = dec(blob, 0), t = dec(blob, a[1]), s = dec(blob, t[1]);
    if (!a[0] || a[0].t !== 'str' || a[0].v.indexOf('l6-helix') !== 0) throw new Error('not a POD Go preset (no l6-helix header)');
    if (!s[0] || s[0].t !== 'map') throw new Error('not a POD Go preset (no section map)');
    if (s[1] !== blob.length) throw new Error('trailing bytes after the preset');
    return { magic: a[0], table: t[0], sections: s[0] };
  }
  function build(p) {
    var head = encode(p.magic), tblLen = encode(p.table).length, mapOff = head.length + tblLen;
    var out = new Out(), offs = {};
    out.push(hdr(p.sections.f, p.sections.e.length, 0x80));
    p.sections.e.forEach(function (kv) { offs[kv[0].v] = mapOff + out.n; enc(kv[0], out); enc(kv[1], out); });
    // the last words point past section 10: at the names (12), or at the first section a modded firmware added (HXtra's 0x64, 0x65)
    var end = mapOff + out.n, after = p.sections.e.filter(function (kv) { return kv[0].v > 10; })[0], tail = after ? offs[after[0].v] : end;
    var words = [mapOff].concat(ORDER.map(function (k) { return offs[k] !== undefined ? offs[k] : tail; }), [tail, tail]);
    var tb = new Uint8Array(48), dv = new DataView(tb.buffer);
    words.forEach(function (w, i) { dv.setUint32(4 * i, w, true); });
    var s = ''; for (var i = 0; i < 48; i++) s += String.fromCharCode(tb[i]);
    var all = new Out(); all.push(head); enc({ t: 'str', v: s, f: p.table.f }, all); all.push(out.bytes());
    return all.bytes();
  }

  // ---- helpers on nodes
  function get(m, k) {
    if (!m || m.t !== 'map') return undefined;
    for (var i = 0; i < m.e.length; i++) { var kk = m.e[i][0]; if (kk && (kk.v === k)) return m.e[i][1]; }
    return undefined;
  }
  function set(m, k, v) {
    for (var i = 0; i < m.e.length; i++) if (m.e[i][0] && m.e[i][0].v === k) { m.e[i][1] = v; return; }
    m.e.push([{ t: 'int', v: k, f: null }, v]);
  }
  function plain(o) {     // a node as a plain value (for reading)
    if (o === null || o === true || o === false || o === undefined) return o;
    if (o.t === 'arr') return o.a.map(plain);
    if (o.t === 'map') { var r = {}; o.e.forEach(function (kv) { r[plain(kv[0])] = plain(kv[1]); }); return r; }
    return o.v;
  }
  function cstr(s) { var i = s.indexOf('\0'); return i < 0 ? s : s.slice(0, i); }

  // Plain MessagePack for our own wrapper files (string keys, Uint8Array -> bin).
  function packPlain(v) {
    function n(x) {
      if (x === null || x === undefined) return null;
      if (typeof x === 'boolean') return x;
      if (typeof x === 'number') return Number.isInteger(x) ? { t: 'int', v: x, f: null } : { t: 'f64', v: x };
      if (typeof x === 'string') {
        var u = unescape(encodeURIComponent(x));
        return { t: 'str', v: u, f: u.length < 32 ? 0xa0 : u.length < 256 ? 0xd9 : u.length < 65536 ? 0xda : 0xdb };
      }
      if (x instanceof Uint8Array) return { t: 'bin', v: x, f: x.length < 256 ? 0xc4 : x.length < 65536 ? 0xc5 : 0xc6 };
      if (Array.isArray(x)) return { t: 'arr', a: x.map(n), f: x.length < 16 ? null : 0xdc };
      var ks = Object.keys(x);
      return { t: 'map', e: ks.map(function (k) { return [n(k), n(x[k])]; }), f: ks.length < 16 ? null : 0xde };
    }
    return encode(n(v));
  }
  function unpackPlain(b) {
    function p(o) {
      if (o === null || o === true || o === false) return o;
      if (o.t === 'str') { try { return decodeURIComponent(escape(o.v)); } catch (e) { return o.v; } }
      if (o.t === 'arr') return o.a.map(p);
      if (o.t === 'map') {
        var r = {};
        o.e.forEach(function (kv) {
          var k = p(kv[0]), v = kv[1];
          // preset bytes stay raw: never UTF-8-decode them, whatever MessagePack type the writer used
          r[k] = (k === 'blob' && v && (v.t === 'str' || v.t === 'bin')) ? bytesOf(v.v) : p(v);
        });
        return r;
      }
      return o.v;
    }
    return p(dec(b, 0)[0]);
  }

  // Bytes from a backup or wrapper field: a bin (Uint8Array) or a str holding raw bytes.
  function bytesOf(x) {
    if (x instanceof Uint8Array) return x;
    if (typeof x === 'string') { var u = new Uint8Array(x.length); for (var i = 0; i < x.length; i++) u[i] = x.charCodeAt(i) & 0xff; return u; }
    if (x && x.buffer) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
    throw new Error('no preset bytes');
  }

  var api = { bytesOf: bytesOf, dec: dec, encode: encode, split: split, build: build, get: get, set: set, plain: plain, cstr: cstr,
              packPlain: packPlain, unpackPlain: unpackPlain };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGCodec = api;
})(this);
