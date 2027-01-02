// A POD Go preset opened for editing: blocks, parameters, controllers and snapshots 1-6.
// Works on the native blob through codec.js, so anything not edited is written back exactly as the unit wrote it.
// Layout: ../format-research/PRESET_FORMAT.md.
(function (root) {
  'use strict';
  var C = (typeof require === 'function' && typeof module !== 'undefined') ? require('./codec.js') : root.PGCodec;
  var X = (typeof require === 'function' && typeof module !== 'undefined') ? require('./hxtra.js') : root.PGHxtra;
  var get = C.get, set = C.set, plain = C.plain;

  var SNAP_CTRL = 11;               // POD Go: controller 11 = snapshots. Each unit's snapshot controller is the last one
                                    // in its table (snapCtrl below): checked in Line 6's own presets, 2026-12-22
  var NAME_MAX = 10;                // snapshot names: 10 characters + NUL
  var REC = 0x28c;                  // one raw snapshot record (the six-snapshot store, key 10.14)
  var R_BYPASS = 0x00, R_CTRL = 0x0c, R_LIST = 0x1cc, R_VALID = 0x277, R_TEMPO = 0x278, R_COLOUR = 0x27c, R_PEDAL = 0x27d, R_NAME = 0x27e;
  // a raw controller row (7 bytes): [slot (0x40 = unused), type (3 = float), value f32 LE, footswitch flag]
  // (checked 2026-12-09 against preset 46: slots in the same order as the MessagePack rows)

  function f32node(v) { return { t: 'f32', v: Math.fround(v) }; }
  // a dual cab's second cab: its settings count from here up, in setParam, paramIn, controllers and setSnapControl
  var PAIR = 1000;
  function ctlParam(d) { var t = get(d, 6); return plain(get(t, 29)) + (plain(get(t, 28)) === 1 ? PAIR : 0); }
  function typeOf(v) { return v === true || v === false ? 'bool' : v && v.t === 'int' ? 'int' : 'float'; }
  function valuesOf(d) { return M([[2, I(d.values.length)], [3, I(d.values.length - (d.tail || 0))], [4, A(d.values.map(function (v, i) { return valueNode(v, d.types[i]); }))]]); }
  function like(old, v) {           // a new value node in the old one's type
    if (old === true || old === false) return !!v;
    if (old && old.t === 'int') return { t: 'int', v: Math.round(v), f: old.f };
    if (old && old.t === 'f64') return { t: 'f64', v: v };
    return f32node(v);
  }
  function copyNode(x) {
    return x === null || typeof x !== 'object' ? x : x.t === 'arr' ? { t: 'arr', a: x.a.map(copyNode), f: x.f }
      : x.t === 'map' ? { t: 'map', e: x.e.map(function (kv) { return [copyNode(kv[0]), copyNode(kv[1])]; }), f: x.f } : Object.assign({}, x);
  }
  function asStr(old, s) { return { t: 'str', v: s + '\0', f: old ? old.f : 0xda }; }

  function Preset(blob) {
    this.p = C.split(blob);
    this.sec = this.p.sections;
    // Helix family (Helix Floor/LT/Rack): section 1 is DSP 2's grid, the same shape as section 0. Grid numbers
    // across the preset (footswitches, controllers, snapshot on/off rows) are dsp * 20 + position.
    // HX Effects: one DSP, its grid 22 long: 0 input, 1-9 path A, 10 output, 11 split, 12-20 path B, 21 merge
    // (read from the unit 2026-12-19, notes/companion-hx-probe/hxfx-*.bin; its snapshot table 10.13 is 22 long).
    var s1 = get(this.sec, 1), g0 = get(get(this.sec, 0), 22);
    var two = !!(s1 && s1.t === 'map' && get(s1, 22) && get(s1, 22).t === 'arr');
    var fx = !two && g0 && g0.t === 'arr' && g0.a.length === 22;
    // HX Stomp: one DSP, 20 positions as on the Helix's DSP 1 (the paths share 8 columns), 3 snapshots and 5 switches
    // (FS1-3 and the two external ones): all 122 presets in Line 6's own 3.80 file have this shape (test/stomp.test.js).
    // The XL is taken to be the same with more snapshots and switches, whose numbers come from the preset. A POD Go's grid is 12.
    var stomp = !two && !fx && g0 && g0.t === 'arr' && g0.a.length === 20;
    this.helix = !!(two || fx || stomp);
    this.family = this.helix ? 'helix' : 'podgo';
    // per-DSP layout: n positions a DSP (grid = dsp * n + position), cols blocks a path, out/split/merge positions
    this.lay = two ? { n: 20, dsps: 2, cols: 8, out: 9, split: 10, merge: 19, device: 'helix' }
      : fx ? { n: 22, dsps: 1, cols: 9, out: 10, split: 11, merge: 21, device: 'hxfx' }
      : stomp ? { n: 20, dsps: 1, cols: 8, out: 9, split: 10, merge: 19, device: 'stomp' } : null;
    this.snapCtrl = fx ? 10 : stomp ? 9 : two ? 19 : SNAP_CTRL;
    if (fx) { this.fixSnapTable(); this.unfoldSix(); }
    if (stomp) this.unfoldBank();
  }
  // HX-Companion up to 1.0.8 put the HX Effects' per-snapshot knobs under controller 11, which that unit doesn't have
  // (its table ends at 10), so they never followed the snapshots. A file saved like that is put right as it opens.
  Preset.prototype.fixSnapTable = function () {
    var lists = get(this.sec, 4), n = this.snapCtrl;
    if (!lists || lists.t !== 'arr' || lists.a.length <= n + 1) return;
    var bad = lists.a[n + 1], own = lists.a[n];
    if (bad && bad.t === 'arr' && bad.a.length) {
      bad.a.forEach(function (e) { C.set(get(e, 1), 0, I(n)); if (get(get(e, 1), 13) === undefined) C.set(get(e, 1), 13, false); });
      lists.a[n] = A(own && own.t === 'arr' ? bad.a.concat(own.a) : bad.a);
    }
    lists.a.length = n + 1;
    if (lists.f === 0xdc && lists.a.length <= 15) lists.f = null;
  };
  // per DSP: path A 1..cols, path B split+1..split+cols
  function hxSlots(L) { var r = []; for (var c = 1; c <= L.cols; c++) r.push(c); for (c = 1; c <= L.cols; c++) r.push(L.split + c); return r; }
  // the grid entry at preset-wide position g, and putting one there
  Preset.prototype.entry = function (g) {
    if (!this.helix) return this.grid()[g];
    return get(get(this.sec, Math.floor(g / this.lay.n)), 22).a[g % this.lay.n];
  };
  Preset.prototype.putEntry = function (g, node) {
    if (!this.helix) { this.grid()[g] = node; return; }
    get(get(this.sec, Math.floor(g / this.lay.n)), 22).a[g % this.lay.n] = node;
  };
  // the positions that can hold blocks
  Preset.prototype.slots = function () {
    if (!this.helix) return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    var L = this.lay, one = hxSlots(L), all = [];
    for (var d = 0; d < L.dsps; d++) all = all.concat(one.map(function (g) { return g + d * L.n; }));
    return all;
  };
  // the firmware the preset was saved by, as 0xMMmm (0x0380 = 3.80), from section 7 key 35; 0 if not there
  Preset.prototype.firmware = function () { var v = plain(get(get(this.sec, 7), 35)); return typeof v === 'number' ? v >>> 16 : 0; };
  // the firmware's build tag (section 7 key 37, stock HX Effects 3.80 "d972399"). Our modded HX Effects builds set
  // "d972f" + 2 hex digits of feature bits (builds.json tags.hxfx; notes/hx-effects-amps/retag.py): 1 NAM, 2 amps,
  // 4 classic cabs, 8 preamps, 16 extras (hidden effects), 32 six snapshots
  Preset.prototype.buildTag = function () { var v = plain(get(get(this.sec, 7), 37)); return typeof v === 'string' ? v.replace(/\0+$/, '') : ''; };
  Preset.prototype.fxMods = function () { var m = /^d972f([0-9a-f]{2})$/.exec(this.buildTag()); return m ? parseInt(m[1], 16) : 0; };
  Preset.prototype.isSlot = function (g) { return this.slots().indexOf(g) >= 0; };
  // how many snapshots the preset has: POD Go 4 (6 with the six-snapshot store), Helix 8
  Preset.prototype.snapCount = function () {
    if (this.helix) { var l = get(this.snapSec(), 10); return l && l.t === 'arr' ? l.a.length : 0; }
    return this.hasSix() ? 6 : 4;
  };
  Preset.prototype.save = function () {
    var orphans = this.orphanSlots();
    if (orphans.length) this.freeRows(orphans);
    this.packSlots();
    return this.raw();
  };
  // the preset exactly as it is now, nothing tidied (undo's copies)
  Preset.prototype.raw = function () { return this.folded(function (p) { return C.build(p); }); };

  // ---- snapshots 5 and 6 on the HX Effects (six-snapshot test firmware 2; notes/hx-effects-snapshots6). The unit keeps them in front of
  // its snapshot section as key 14: [3, mask, 0, play] + a raw record for each of 5 (mask bit 1) and 6 (bit 2) + 0a 86. play is 4 or 5 when
  // one of them was playing (10.6 then says 3), else 0. While a preset is open here they are the fifth and sixth of the snapshot list, in
  // the same form as the other four, so every edit covers them; saving puts them back. One that isn't there is null.
  // Record (0x26c bytes): 22 on/off bytes (1 = off), 64 value rows of 7 at 0x2c [slot, type 1 bool 2 int 3 float, value LE, flag], 12 footswitch rows
  // of 9 at 0x1ec [id, 7 bytes, flag], used 0x258, named 0x259, tempo 0x25c, colour 0x260, name 0x261 (11). Checked against the firmware's own
  // writer and reader run in an emulator (test/six-hx.test.js).
  var HR = { size: 0x26c, rows: 0x2c, fs: 0x1ec, used: 0x258, named: 0x259, tempo: 0x25c, colour: 0x260, name: 0x261, nfs: 12, grid: 22 };
  Preset.prototype.unfoldSix = function () {
    var sec = this.snapSec(), b = get(sec, 14), list = get(sec, 10), u = b && b.v; if (!u || !list || list.t !== 'arr' || list.a.length !== 4) return;
    var mask = u[1], cnt = (mask >> 1 & 1) + (mask >> 2 & 1); if (u[0] !== 3 || u[2] || !cnt || mask & ~6 || u.length !== 6 + cnt * HR.size) return;   // as the firmware's reader checks it
    var n = plain(get(sec, 8)) || 0, off = 4, self = this;
    [2, 4].forEach(function (bit) { if (mask & bit) { list.a.push(self.fromRaw(u.subarray(off, off + HR.size), list.a[3], n)); off += HR.size; } else list.a.push(null); });
    if (plain(get(sec, 6)) === 3 && (u[3] === 4 || u[3] === 5) && list.a[u[3]]) C.set(sec, 6, like(get(sec, 6), u[3]));
    sec.e = sec.e.filter(function (kv) { return kv[0].v !== 14; });
  };
  // ---- snapshots 4 to 6 on an HX Stomp with HXtra (hxtra.js): a section of their own, 0x64. Here they are the fourth to sixth of the
  // snapshot list, as on the HX Effects, and saving puts them back: only what was changed is written over the bytes that were read.
  // What can't be read (another version, an XL's) stays in the preset untouched and isn't shown.
  Preset.prototype.unfoldBank = function () {
    var sec = this.snapSec(), node = get(this.sec, X.KEY_SNAPS), list = get(sec, 10), b = node && node.t === 'bin' && X.parseBank(node.v);
    if (!b || !list || list.t !== 'arr' || list.a.length !== X.SNAPS || get(list.a[2], 1).a.length < X.REC.nfs) return;
    var n = plain(get(sec, 8)) || 0, self = this, as = list.a[2], cur = plain(get(sec, 6));
    this.bank = { node: node, orig: node.v, as: copyNode(as), n: n, recs: b.recs };
    b.recs.forEach(function (r) { list.a.push(self.fromRaw(r, as, n, X.REC)); });
    if (b.live && cur >= 0 && cur < X.SNAPS) set(sec, 6, like(get(sec, 6), cur + X.SNAPS));
  };
  // HXtra's 4-6 just made by the pedal: each one never used gets the sound 1-3 have now, and keeps it from then on (hxtra.js withDefaults)
  Preset.prototype.ownBank = function () {
    for (var i = 0; this.bank && i < X.SNAPS; i++) {
      var from = this.msgSnap(i), to = this.msgSnap(i + X.SNAPS); if (get(to, 0) !== false) continue;
      [1, 2, 3, 5].forEach(function (k) { var x = get(from, k); if (x !== undefined && get(to, k) !== undefined) C.set(to, k, copyNode(x)); }); C.set(to, 0, true);
    }
    return this;
  };
  Preset.prototype.foldBank = function (fn) {
    var sec = this.snapSec(), list = get(sec, 10), all = list.a, cur = plain(get(sec, 6)), b = this.bank, self = this;
    var recs = b.recs.map(function (r, i) {
      var was = self.toRaw(self.fromRaw(r, b.as, b.n, X.REC), X.REC), now = self.toRaw(all[X.SNAPS + i], X.REC), out = r.slice(), H = X.REC;
      // field by field, each written whole: a row that was free holds leftovers that a new value must not keep
      var put = function (at, size) { for (var k = at; k < at + size; k++) if (now[k] !== was[k]) { out.set(now.subarray(at, at + size), at); return true; } return false; };
      for (var g = 0; g < H.grid; g++) put(g, 1);
      for (var j = 0; j < SNAP_ROWS; j++) put(H.rows + 7 * j, 7);
      for (var f = 0; f < H.nfs; f++) put(H.fs + 9 * f, 9);
      put(H.used, 1); put(H.named, 1); put(H.tempo, 4); put(H.colour, 1);
      if (put(H.name, 11)) out[H.named] = 1;         // else the pedal goes on showing its number
      return out;
    });
    try {
      list.a = all.slice(0, X.SNAPS); if (cur >= X.SNAPS) set(sec, 6, like(get(sec, 6), cur - X.SNAPS));
      b.node.v = X.buildBank(b.orig, cur >= X.SNAPS, recs);
      return fn(this.p);
    } finally { list.a = all; b.node.v = b.orig; if (cur >= X.SNAPS) set(sec, 6, like(get(sec, 6), cur)); }
  };
  // what shows that HXtra saved this preset, or null. rows: 'serial' or 'tail' when More Blocks runs path B after path A, in all or in part
  Preset.prototype.hxtra = function () {
    if (!this.lay || this.lay.device !== 'stomp') return null;
    var s = get(this.sec, X.KEY_SNAPS), c = get(this.sec, X.KEY_COLOUR), io = this.io().output, di = io && io.length > 3 && typeof io[3] === 'number' ? io[3] : null;
    var own = this.blocks().some(function (b) { return !b.empty && !!X.block(b.model, b.values.length); }), rows = this.rowsInLine();
    if (!s && !c && !own && !rows && di === null) return null;
    return { snaps: !!this.bank, unread: !!s && !this.bank, colour: c && c.t === 'bin' ? X.parseColour(c.v) : null, rows: rows, diBlend: di };
  };
  Preset.prototype.rowsInLine = function () {
    var r = this.lay && this.lay.device === 'stomp' ? plain(get(get(this.sec, 0), 21)) : 0;
    return r & 0x10 ? 'serial' : r & 0x20 ? 'tail' : null;
  };
  Preset.prototype.noRowsInLine = function () {
    if (this.rowsInLine()) throw new Error('this preset runs its two rows one after the other (HXtra\'s More Blocks), which can\'t be rearranged here yet');
  };
  // the preset as the unit has it, for as long as fn runs
  Preset.prototype.folded = function (fn) {
    if (this.bank) return this.foldBank(fn);
    var sec = this.snapSec(), list = get(sec, 10);
    if (!this.lay || this.lay.device !== 'hxfx' || !list || list.t !== 'arr' || list.a.length <= 4) return fn(this.p);
    var all = list.a, e = sec.e, cur = plain(get(sec, 6)), extra = all.slice(4), recs = extra.filter(Boolean).map(function (m) { return Preset.prototype.toRaw(m); }), mask = (extra[0] ? 2 : 0) | (extra[1] ? 4 : 0);
    if (recs.length && (e.length !== 6 || sec.f !== null)) throw new Error('this preset\'s snapshot section isn\'t one that can carry snapshots 5 and 6');
    try {
      list.a = all.slice(0, 4); if (cur > 3) C.set(sec, 6, like(get(sec, 6), 3));
      if (recs.length) {
        var bin = new Uint8Array(6 + recs.length * HR.size); bin.set([3, mask, 0, cur > 3 ? cur : 0]);
        recs.forEach(function (r, i) { bin.set(r, 4 + i * HR.size); }); bin.set([0x0a, 0x86], bin.length - 2);
        sec.e = [[{ t: 'int', v: 14, f: null }, { t: 'bin', v: bin, f: 0xc5 }]].concat(e);
      }
      return fn(this.p);
    } finally { list.a = all; sec.e = e; if (cur > 3) C.set(sec, 6, like(get(sec, 6), cur)); }
  };
  // a record as a snapshot of the list, shaped like `as` (snapshot 4). Rows past the preset's n controllers are free, whatever they hold.
  Preset.prototype.fromRaw = function (r, as, n, H) {
    H = H || HR;
    var m = copyNode(as), dv = new DataView(r.buffer, r.byteOffset, r.byteLength), name = '';
    get(m, 3).a.forEach(function (x, g) { x.a[1] = r[g] === 0; });
    get(m, 2).a.forEach(function (row, j) {
      var q = H.rows + 7 * j, t = r[q + 1], used = j < n && r[q] < 64;
      row.a[0] = used && r[q + 6] === 1; row.a[1] = like(row.a[1], used ? r[q] : 64);
      row.a[2] = !used ? null : t === 1 ? r[q + 2] !== 0 : t === 2 ? { t: 'int', v: dv.getInt32(q + 2, true), f: null } : t === 3 ? f32node(dv.getFloat32(q + 2, true)) : null;
    });
    get(m, 1).a.forEach(function (x, i) {
      if (i >= H.nfs) return;
      var q = H.fs + 9 * i; x.a[0] = like(x.a[0], r[q]); x.a[1] = r[q + 8] === 1;
      x.a[2].a = x.a[2].a.map(function (old, k) { return { t: 'int', v: r[q + 1 + k], f: r[q + 1 + k] > 127 ? 0xcc : null }; });
    });
    for (var c = 0; c < 10 && r[H.name + c]; c++) name += String.fromCharCode(r[H.name + c]);
    C.set(m, 0, r[H.used] === 1); C.set(m, 4, asStr(get(m, 4), name)); C.set(m, 5, f32node(dv.getFloat32(H.tempo, true)));
    C.set(m, 12, { t: 'int', v: r[H.colour], f: null }); C.set(m, 14, r[H.named] === 1);
    return m;
  };
  Preset.prototype.toRaw = function (m, H) {
    H = H || HR;
    var r = new Uint8Array(H.size), dv = new DataView(r.buffer), name = C.cstr(plain(get(m, 4)) || '');
    get(m, 3).a.forEach(function (x, g) { r[g] = x.a[1] ? 0 : 1; });
    var rows = get(m, 2).a, fs = get(m, 1).a; if (rows.length !== 64 || (H === HR ? fs.length !== H.nfs : fs.length < H.nfs) || get(m, 3).a.length !== H.grid) throw new Error('a snapshot of this preset isn\'t laid out as expected');
    rows.forEach(function (row, j) {
      var q = H.rows + 7 * j, slot = plain(row.a[1]), v = row.a[2]; r[q] = slot; if (slot === 64 || v === null || v === undefined) return;
      if (v === true || v === false) { r[q + 1] = 1; r[q + 2] = v ? 1 : 0; }
      else if (v.t === 'int') { r[q + 1] = 2; dv.setInt32(q + 2, v.v, true); }
      else { r[q + 1] = 3; dv.setFloat32(q + 2, v.v, true); }
      r[q + 6] = row.a[0] ? 1 : 0;
    });
    fs.slice(0, H.nfs).forEach(function (x, i) { var q = H.fs + 9 * i; r[q] = plain(x.a[0]); x.a[2].a.forEach(function (y, k) { r[q + 1 + k] = plain(y); }); r[q + 8] = x.a[1] ? 1 : 0; });
    r[H.used] = plain(get(m, 0)) ? 1 : 0; r[H.named] = plain(get(m, 14)) ? 1 : 0; dv.setFloat32(H.tempo, plain(get(m, 5)) || 120, true); r[H.colour] = plain(get(m, 12)) || 0;
    for (var c = 0; c < Math.min(10, name.length); c++) r[H.name + c] = name.charCodeAt(c);
    return r;
  };
  // The unit keeps its controller assignments (EXP pedals, snapshot knobs...) numbered 0..n-1, in every snapshot's
  // value rows at those same row numbers, and n in the snapshot section's key 8. A preset where they disagree
  // (a gap at 0, or n too big) loads, but the first snapshot change stops snapshot switching from the footswitches,
  // in every preset, until a restart (stock 2.50 too; found on the owner's unit 2026-12-13 after Companion 0.9.2
  // took a wah off EXP 1). Renumber them as the unit would; a preset the unit wrote comes out byte for byte the same.
  // The unit keeps a count of its controller assignments (EXP pedals, snapshot knobs...) in the snapshot section's
  // key 8, and in every snapshot the first that-many value rows are those assignments (any slot numbers; the free
  // rows come after: Line 6's Max Clean has slots 0 1 14 10 in rows 0-3). Out of step (a free row among the first n,
  // or n too big), the preset loads, but the first snapshot change stops snapshot switching from the footswitches,
  // in every preset, until a restart (stock 2.50 too; found on the owner's unit 2026-12-13 after Companion 0.9.2 took
  // a wah off EXP 1). packSlots puts it back in step as the unit keeps it; a preset already in step is left as it is.
  Preset.prototype.ctlSlots = function () {
    var lists = get(this.sec, 4), out = [];
    if (lists && lists.t === 'arr') lists.a.forEach(function (list) {
      if (list && list.t === 'arr') list.a.forEach(function (e) { var s = plain(get(e, 0)); if (out.indexOf(s) < 0) out.push(s); });
    });
    return out;
  };
  // An EXP pedal that switches a block on (its assignment names no knob: kind 2) is counted, but has no value, so its row stays
  // free: 11 presets as an HX Effects gave them, 2026-12-20. So as many free rows as there are of those may stand among the first n.
  Preset.prototype.ctlValued = function () {
    var lists = get(this.sec, 4), out = [];
    if (lists && lists.t === 'arr') lists.a.forEach(function (list) {
      if (list && list.t === 'arr') list.a.forEach(function (e) { var s = plain(get(e, 0)); if (plain(get(get(e, 1), 4)) !== 2 && out.indexOf(s) < 0) out.push(s); });
    });
    return out;
  };
  Preset.prototype.slotsOutOfStep = function () {
    var n = this.ctlSlots().length, used = this.ctlValued(), cnt = get(this.snapSec(), 8), bad = false;
    function off(slot) {                       // (row -> its slot number): are the used rows all among the first n, and only those?
      var got = 0;
      for (var j = 0; j < SNAP_ROWS; j++) { var s = slot(j); if (s === undefined) break; if (used.indexOf(s) >= 0) { if (j >= n) return true; got++; } }
      return got !== used.length;
    }
    // Line 6's own HX Effects presets leave an EXP pedal that only switches a block on out of the count (20 of the 99 on the owner's unit, 2026-12-29)
    if (this.helix && cnt !== undefined && cnt !== null && plain(cnt) === used.length) n = used.length;
    if (this.lay && this.lay.device === 'stomp') n = used.length;       // nor does an HX Stomp (20 of an owner's presets, 2027-01-01)
    if (cnt !== undefined && cnt !== null && plain(cnt) !== n) return true;
    for (var v = 0, ns = this.bank ? X.SNAPS : this.snapCount(); v < ns && !bad; v++) {   // HXtra's 4 to 6 may lag behind: it puts them in step itself
      var w = this.where(v);
      if (!w) continue;
      if (w.msg !== undefined) {
        var rows = get(this.msgSnap(w.msg), 2).a;
        bad = off(function (j) { return j < rows.length ? plain(rows[j].a[1]) : undefined; });
      } else bad = off(function (j) { return w.st.node.v[w.raw + R_CTRL + 7 * j]; });
    }
    return bad;
  };
  Preset.prototype.packSlots = function () {
    var lists = get(this.sec, 4), sec10 = this.snapSec();
    if (!lists || lists.t !== 'arr') return;
    lists.a.forEach(function (list, i) { if (list && list.t === 'arr' && !list.a.length) lists.a[i] = null; });   // as the unit writes a controller with none
    if (!this.slotsOutOfStep()) return;
    var used = this.ctlValued(), n = this.lay && this.lay.device === 'stomp' ? used.length : this.ctlSlots().length;
    for (var v = 0, ns = this.snapCount(); v < ns; v++) {
      var w = this.where(v), j;
      if (!w) continue;
      if (w.msg !== undefined) {           // used rows first, in their order, then the free ones
        var rows = get(this.msgSnap(w.msg), 2).a;
        var front = rows.filter(function (r) { return used.indexOf(plain(r.a[1])) >= 0; });
        var back = rows.filter(function (r) { return used.indexOf(plain(r.a[1])) < 0; });
        rows.splice.apply(rows, [0, rows.length].concat(front, back));
      } else {
        var b = w.st.node.v, base = w.raw + R_CTRL, old = b.slice(base, base + 7 * SNAP_ROWS), q = 0;
        [true, false].forEach(function (wantUsed) {
          for (j = 0; j < SNAP_ROWS; j++) if ((used.indexOf(old[7 * j]) >= 0) === wantUsed) { b.set(old.subarray(7 * j, 7 * j + 7), base + 7 * q); q++; }
        });
      }
    }
    var cnt = get(sec10, 8);
    if (cnt !== undefined && cnt !== null && plain(cnt) !== n) C.set(sec10, 8, like(cnt, n));
  };
  Preset.prototype.grid = function () { return get(get(this.sec, 0), 22).a; };
  Preset.prototype.snapSec = function () { return get(this.sec, 10); };
  // snapshots 5 and 6: a store that keeps a snapshot (or lends slot 4). A store with only a hybrid layout isn't six.
  Preset.prototype.hasSix = function () { if (this.helix) return this.lay.device === 'hxfx' && this.snapCount() > 4; var st = this.store(); return !!(st && (st.mask || st.holder !== 3)); };

  // ---- blocks: grid 0 input, 1..10 blocks (.pgp block0..9), 11 output
  Preset.prototype.blocks = function () {
    return this.slots().map(this.block, this);
  };
  Preset.prototype.block = function (i) {
    var e = this.entry(i), type = plain(get(e, 19)), body = get(e, 20);
    // a looper: entry type 7, its model under 8 and its four settings under 7 (the same in 60 of the owner's HX Effects presets, 2026-12-29;
    // tried on a POD Go 2026-12-25: written as an ordinary block the unit refuses it)
    if (type === 7 && body) {
      var lv = get(get(body, 7), 4).a;
      return { grid: i, empty: false, model: plain(get(body, 8)), cab: -1, kind: plain(get(body, 9)), enabled: get(body, 10) === true, uuid: null, looper: true,
        values: lv.map(plain), types: lv.map(function (v) { return v === true || v === false ? 'bool' : v && v.t === 'int' ? 'int' : 'float'; }) };
    }
    if (type !== 6 || !body) return { grid: i, empty: true };
    var id = get(body, 24), vals = get(get(body, 11), 4).a;
    return {
      grid: i, empty: false, model: plain(get(id, 25)), cab: plain(get(id, 26)), kind: plain(get(body, 9)),
      enabled: get(body, 10) === true, uuid: get(body, 27) ? C.cstr(get(body, 27).v) : null,
      own: plain(get(get(body, 11), 3)),             // how many of them are the model's own (knobs(), below)
      values: vals.map(plain),
      types: vals.map(function (v) { return v === true || v === false ? 'bool' : v && v.t === 'int' ? 'int' : 'float'; })
    };
  };
  // the second model of a block that holds two (a Helix dual cab, an amp + cab): under key 12, the same shape as the first's under 11
  Preset.prototype.second = function (i) {
    var b = this.block(i); if (b.empty || b.looper || !(b.cab > 0)) return null;
    var body = get(this.entry(i), 20), t = get(body, 12), v = t && get(t, 4); if (!v || !v.a || !v.a.length) return null;
    return { model: b.cab, values: v.a.map(plain), types: v.a.map(typeOf) };
  };
  // how many of the values are the model's own: a legacy cab's microphone and Trails come after them
  Preset.prototype.knobs = function (grid, half) { return plain(get(get(get(this.entry(grid), 20), half ? 12 : 11), 3)); };
  // one cab of a dual one (half 0 or 1) changed to another of the same kind, with its default settings. The other keeps its own
  Preset.prototype.setHalf = function (grid, half, d) {
    if (!this.second(grid)) throw new Error('not a dual cab');
    this.dropControllers(grid, function (ctrl, param) { return (param >= PAIR) !== !!half; });
    var body = get(this.entry(grid), 20);
    set(get(body, 24), 25 + half, I(d.model)); set(body, 11 + half, valuesOf(d));
  };
  Preset.prototype.io = function () {
    if (this.helix) {
      var hin = get(this.entry(0), 20), hout = get(this.entry(this.lay.out), 20);
      return { input: plain(get(get(hin, 7), 4)), source: plain(get(hin, 5)), output: plain(get(get(hout, 7), 4)), dest: plain(get(hout, 6)) };
    }
    var g = this.grid(), inp = get(g[0], 20), out = get(g[11], 20);
    return { input: plain(get(get(inp, 7), 4)), source: plain(get(inp, 5)), output: plain(get(get(out, 7), 4)), dest: plain(get(out, 6)) };
  };

  // ---- the input and output (POD Go: grid 0 and 11). Their settings sit under key 7, a block's under key 11; snapshots
  // and controllers point at them by grid and number as at a block's (seen in the owner's backup: gate, threshold and
  // level under snapshots, level on a footswitch), so setParam, paramIn and setSnapControl take them too.
  // Input: [noiseGate, threshold, decay], source in key 5. Output: [pan, level], destination in key 6.
  // Helix and HX Effects: each DSP's path A input (its position 0) and output (lay.out), the same shape and the same keys. An input
  // set to None has no gate settings, and neither has an HX Effects' input. A path B with an input or output of its own has
  // it in the split's (key 14) or merge's (key 16) place, the same shape again: those are ends too, while they are in use.
  Preset.prototype.isIo = function (grid) { if (!this.helix) return grid === 0 || grid === 11;
    var L = this.lay, at = grid % L.n;
    if (!(grid >= 0 && grid < L.n * L.dsps)) return false;
    return at === 0 || at === L.out || (at === L.split && this.splitInfo(Math.floor(grid / L.n)).ownIn) || (at === L.merge && this.outputB(Math.floor(grid / L.n)) !== null);
  };
  Preset.prototype.ioBody = function (grid) {
    var body = get(this.entry(grid), 20), at = this.helix ? grid % this.lay.n : 0;
    return this.helix && at === this.lay.split ? get(body, 14) : this.helix && at === this.lay.merge ? get(body, 16) : body;
  };
  Preset.prototype.isOut = function (grid) { return this.isIo(grid) && (this.helix ? grid % this.lay.n === this.lay.out || grid % this.lay.n === this.lay.merge : grid === 11); };
  // one input or output: {source or dest, values}
  Preset.prototype.ioAt = function (grid) {
    if (!this.isIo(grid)) throw new Error('no input or output at ' + grid);
    var body = this.ioBody(grid);
    return { at: plain(get(body, this.isOut(grid) ? 6 : 5)), values: get(get(body, 7), 4).a.map(plain) };
  };
  // Helix Floor: where a path's input comes from (0 none, 1 Multi, ... 16) or its output goes (0-12): HX Edit's input_type and
  // output_type, by number. The gate settings come and go with the source, as on the unit.
  Preset.prototype.setIoAt = function (grid, v) {
    if (!this.helix || this.lay.device !== 'helix') throw new Error('that can only be changed on a Helix preset');
    this.ioAt(grid); var out = this.isOut(grid), body = this.ioBody(grid);
    if (!(v === Math.round(v) && v >= 0 && v <= (out ? 12 : 16))) throw new Error('no such ' + (out ? 'output' : 'input') + ' ' + v);
    if (out && grid >= this.lay.n && v >= 2 && v <= 4) throw new Error('path 2 can\'t go into itself');
    C.set(body, out ? 6 : 5, like(get(body, out ? 6 : 5), v));
    if (out) return;
    var vals = get(get(body, 7), 4).a;
    if (!v !== !vals.length) { var now = v ? [false, f32node(-48), f32node(0.5)] : []; C.set(body, 7, M([[2, I(now.length)], [3, I(now.length)], [4, A(now)]])); if (!v) this.dropControllers(grid); }
  };
  // half 1: the second cab of a dual one (key 12), whose settings are numbered from PAIR up wherever a setting has a number
  Preset.prototype.valNodes = function (grid, half) {
    if (half) return (get(get(get(this.entry(grid), 20), 12), 4) || { a: [] }).a;
    if (this.isIo(grid)) return get(get(this.ioBody(grid), 7), 4).a;
    var rt = this.routeAt(grid); if (rt) return (get(get(this.routeNode(rt.dsp, rt.which), 7), 4) || { a: [] }).a;
    var body = get(this.entry(grid), 20);
    return get(get(body, plain(get(this.entry(grid), 19)) === 7 ? 7 : 11), 4).a;
  };
  // what POD Go Edit's own menus store: a POD Go offers 1 and 4, a POD Go Wireless all four
  Preset.SOURCES = { 1: 'Guitar', 2: 'Wireless', 3: 'Guitar + Wireless', 4: 'USB 3/4' };
  Preset.prototype.setSource = function (v) {
    if (this.helix) throw new Error('the input source can only be changed on a POD Go preset');
    if (!Preset.SOURCES[v]) throw new Error('no input source ' + v);
    var body = get(this.entry(0), 20);
    C.set(body, 5, like(get(body, 5), v));
  };

  // ---- controllers: {"grid:param": {ctrl, snap, slot, min, max}}; snap: this is the unit's snapshot controller
  Preset.prototype.controllers = function () {
    var lists = get(this.sec, 4), out = {}, sc = this.snapCtrl;
    if (!lists || lists.t !== 'arr') return out;
    lists.a.forEach(function (list, ctrl) {
      if (!list || list.t !== 'arr') return;
      list.a.forEach(function (e) {
        var d = get(e, 1), grid = plain(get(d, 5)), param = ctlParam(d);
        out[grid + ':' + param] = { ctrl: ctrl, snap: ctrl === sc, slot: plain(get(e, 0)), min: plain(get(d, 2)), max: plain(get(d, 3)) };
        if (ctrl === 8) out[grid + ':' + param].cc = plain(get(d, 1));
      });
    });
    return out;
  };

  // What an HX device's MIDI CCs work in this preset: controller list 8, entry key 1 the CC, key 4 2 for a block's on/off, else a knob that
  // goes from min to max (read from an owner's 126 presets, 2027-01-01). HXtra's hold footswitches are CC 20 to 24.
  // -> [{cc, type: 'block'|'param', grid, param, min, max}], in the order of the CCs, then of the blocks
  Preset.prototype.midiSwitches = function () {
    var lists = get(this.sec, 4), list = this.helix && lists && lists.a && lists.a[8], out = [];
    (list && list.a || []).forEach(function (e) {
      var d = get(e, 1), cc = plain(get(d, 1)), grid = plain(get(d, 5)), block = plain(get(d, 4)) === 2;
      if (typeof cc !== 'number' || typeof grid !== 'number' || (!block && !get(d, 6))) return;
      out.push({ cc: cc, type: block ? 'block' : 'param', grid: grid, param: block ? null : ctlParam(d), min: block ? null : plain(get(d, 2)), max: block ? null : plain(get(d, 3)) });
    });
    return out.sort(function (a, b) { return a.cc - b.cc || a.grid - b.grid || a.param - b.param; });
  };

  // Put block grid's on/off on a CC, or take it off (null). A block has one at most, as on the pedal. It is numbered among the controllers, but
  // has no value, so no row in the snapshots, and isn't counted.
  Preset.prototype.midiList = function () {
    var lists = get(this.sec, 4); if (!this.lay || this.lay.device !== 'stomp' || !lists || lists.t !== 'arr') throw new Error('only for an HX Stomp preset');
    while (lists.a.length <= 8) lists.a.push(null);
    return lists;
  };
  function dropFrom(lists, ctrl, test) { var l = lists.a[ctrl]; if (!l || l.t !== 'arr') return; l.a = l.a.filter(function (e) { return !test(get(e, 1)); }); if (l.f === 0xdc && l.a.length <= 15) l.f = null; if (!l.a.length) lists.a[ctrl] = null; }
  function addTo(lists, ctrl, entry) { var l = lists.a[ctrl]; if (!l || l.t !== 'arr') lists.a[ctrl] = A([entry]); else { l.a.push(entry); if (l.f === null && l.a.length > 15) l.f = 0xdc; } }
  Preset.prototype.freeSlot = function () {
    var used = this.usedSlots(); for (var s = 0; s < SNAP_ROWS; s++) if (!used[s]) return s;
    throw new Error('the preset already has 64 controlled settings');
  };
  Preset.prototype.setMidiBlock = function (grid, cc) {
    var lists = this.midiList(), b = this.block(grid); if (b.empty || this.isIo(grid)) throw new Error('block ' + grid + ' is empty');
    dropFrom(lists, 8, function (d) { return plain(get(d, 5)) === grid && plain(get(d, 4)) === 2; }); if (cc === null) return;
    addTo(lists, 8, M([[0, I(this.freeSlot())], [1, M([[0, I(8)], [1, I(cc)], [2, null], [3, null], [4, I(2)], [5, I(grid)], [9, I(5)], [10, I(300)], [11, b.enabled], [12, I(0)]])]]));
  };
  // Put a setting on a CC, going between min and max, or take it off (null): then it keeps the value it has now. It starts at its own value
  // in each snapshot.
  Preset.prototype.setMidiParam = function (grid, param, cc, min, max) {
    var lists = this.midiList(), c = this.controllers()[grid + ':' + param], half = param >= PAIR ? 1 : 0, vals = this.valNodes(grid, half), node = vals[param % PAIR], self = this, v, w;
    if (node === undefined) throw new Error('no such setting');
    if (c && c.ctrl !== 8) throw new Error('that setting is already on ' + (c.snap ? 'the snapshots' : c.ctrl < 3 ? 'EXP ' + c.ctrl : 'a footswitch') + ': take it off there first');
    var as = function (x) { return node === true || node === false ? !!x : node.t === 'int' ? I(Math.round(+x)) : f32node(+x); };
    if (c && cc !== null) { lists.a[8].a.forEach(function (e) { var d = get(e, 1); if (plain(get(d, 4)) !== 2 && plain(get(d, 5)) === grid && ctlParam(d) === param) { C.set(d, 1, I(cc)); C.set(d, 2, as(min)); C.set(d, 3, as(max)); } }); return; }
    if (c) {
      var keep = this.paramIn(grid, param, this.current()); dropFrom(lists, 8, function (d) { return plain(get(d, 4)) !== 2 && plain(get(d, 5)) === grid && ctlParam(d) === param; });
      this.freeRows([c.slot]); vals[param % PAIR] = like(node, keep); this.packSlots(); return;
    }
    if (cc === null) return;
    var slot = this.freeSlot(), spots = [];
    for (v = 0; v < this.snapCount(); v++) {
      w = this.where(v); if (!w) continue;
      var row = get(this.msgSnap(w.msg), 2).a.find(function (r) { return plain(r.a[1]) === 64; }); if (!row) throw new Error('snapshot ' + (v + 1) + ' has no free value row');
      spots.push([row, self.paramIn(grid, param, v)]);
    }
    spots.forEach(function (x) { x[0].a[0] = false; x[0].a[1] = like(x[0].a[1], slot); x[0].a[2] = as(x[1]); });
    addTo(lists, 8, M([[0, I(slot)], [1, M([[0, I(8)], [1, I(cc)], [2, as(min)], [3, as(max)], [4, I(0)], [5, I(grid)], [6, M([[28, I(half)], [29, I(param % PAIR)], [41, false]])], [7, I(half)], [13, false]])]]));
    this.packSlots();
  };

  // ---- footswitches (section 3, key 8: nine switches, each a list of assignments; format notes "Footswitches")
  // -> [{fs, order, type: 'block'|'param', grid, param, label, led (0xRRGGBB), on, momentary}]
  Preset.prototype.footswitches = function () {
    var s3 = get(this.sec, 3), list = s3 && get(s3, 8), out = [];
    if (!list || list.t !== 'arr') return out;
    list.a.forEach(function (sw, fs) {
      if (!sw || sw.t !== 'arr') return;
      sw.a.forEach(function (e) {
        var d = plain(get(e, 11)) || {};
        var own = plain(get(e, 13)) === true ? C.cstr(plain(get(e, 14)) || '') : '';   // 14 counts only with 13 set
        out.push({ fs: fs, order: plain(get(e, 10)), type: d[0] === 2 ? 'param' : d[0] === 3 ? 'other' : 'block', grid: d[8],
                   param: d[9] ? d[9][29] : null, name: C.cstr(d[5] || ''), custom: own,
                   label: own || C.cstr(d[5] || ''), led: d[6] || 0, on: d[7] === true,
                   momentary: plain(get(e, 12)) === true, colourSet: plain(get(e, 15)) === true, colour: plain(get(e, 16)) || 0 });
      });
    });
    return out;
  };

  // ---- snapshots
  // The snapshot the preset is on: key 10.6 (seen on the unit 2026-12-13: 0..3 as snapshots are switched; 10.7
  // stays 0). Blocks' own on/off and knob values are that snapshot's, and the POD Go copies them back into it when
  // it saves, so edits must keep them in step. With six snapshots the fourth message slot holds whichever of
  // 4, 5, 6 the store's holder says.
  Preset.prototype.current = function () {
    var k = get(this.snapSec(), 6);
    var v = typeof plain(k) === 'number' ? plain(k) : (plain(get(this.snapSec(), 7)) || 0);
    if (v === 3) { var st = this.store(); if (st && st.holder >= 3 && st.holder <= 5) v = st.holder; }
    return v;
  };
  Preset.prototype.store = function () {    // the POD Go's six-snapshot store: {holder, mask, recs: [{v, off}]}, or null
    if (this.helix) return null;
    var b = get(this.snapSec(), 14);
    if (!b) return null;
    var u = b.v, holder = u[0], mask = u[1], recs = [], off = 4;
    for (var k = 0; k < 3; k++) if (mask & (1 << k)) { recs.push({ v: 3 + k, off: off }); off += REC; }
    var layout = u[2] & 1 ? Array.prototype.slice.call(u, off, off + 6) : null;
    return { node: b, holder: holder, mask: mask, recs: recs, layout: layout };
  };
  // (Re)write key 10.14: [holder, mask, flags, 0] + records + [layout] + 0a 86, as the firmware writes it
  // (flags bit 0: a 6-byte hybrid layout follows the records). Nothing to keep: no key 14 at all.
  Preset.prototype.writeStore = function (holder, mask, recs, layout) {
    var sec = this.snapSec(), i;
    for (i = 0; i < sec.e.length; i++) if (sec.e[i][0].v === 14) break;
    if (!mask && holder === 3 && !layout) {
      if (i < sec.e.length) sec.e.splice(i, 1);
      if (sec.f === 0xde && sec.e.length <= 15) sec.f = null;
      return;
    }
    var n = recs.length, bin = new Uint8Array(4 + n * REC + (layout ? 6 : 0) + 2), off = 4;
    bin.set([holder, mask, layout ? 1 : 0, 0], 0);
    recs.forEach(function (r) { bin.set(r, off); off += REC; });
    if (layout) { bin.set(layout, off); off += 6; }
    bin.set([0x0a, 0x86], off);
    var node = { t: 'bin', v: bin, f: 0xc5 };
    if (i < sec.e.length) sec.e[i][1] = node;
    else { sec.e.unshift([{ t: 'int', v: 14, f: null }, node]); if (sec.f === null && sec.e.length > 15) sec.f = 0xde; }
  };
  // Hybrid mode's layout (six-snapshot firmware): per switch 0..5 (▲ C D, ▼ A B) 0 = stomp, 1..6 = snapshot.
  // {layout, custom}: without one the firmware uses ▼ A B = snapshots 1 2 3.
  var HYB_DEFAULT = [0, 0, 0, 1, 2, 3];
  Preset.prototype.hybridLayout = function () {
    var st = this.store();
    return st && st.layout ? { layout: st.layout.slice(), custom: true } : { layout: HYB_DEFAULT.slice(), custom: false };
  };
  Preset.prototype.setHybridLayout = function (layout) {     // null or the default: back to no layout
    if (this.helix) throw new Error('hybrid mode is a POD Go firmware feature');
    if (layout && layout.join() === HYB_DEFAULT.join()) layout = null;
    if (layout && (layout.length !== 6 || layout.some(function (v) { return !(v >= 0 && v <= 6); }))) throw new Error('a layout is 6 values 0..6');
    var st = this.store(), recs = [];
    if (st) st.recs.forEach(function (r) { recs.push(st.node.v.slice(r.off, r.off + REC)); });
    this.writeStore(st ? st.holder : 3, st ? st.mask : 0, recs, layout);
  };
  // Where virtual snapshot v (0..5) lives: {msg: index into the four} or {raw: byte offset in the store} or null.
  Preset.prototype.where = function (v) {
    if (this.helix) return v >= 0 && v < this.snapCount() && this.msgSnap(v) ? { msg: v } : null;
    if (v < 3) return { msg: v };
    var st = this.store();
    if (!st) return v === 3 ? { msg: 3 } : null;
    var holder = st.holder >= 3 && st.holder <= 5 ? st.holder : 3;
    if (v === holder) return { msg: 3 };
    for (var i = 0; i < st.recs.length; i++) if (st.recs[i].v === v) return { raw: st.recs[i].off, st: st };
    return null;
  };
  // the tempo kept in a snapshot, in beats a minute
  Preset.prototype.tempo = function (v) {
    var w = this.where(v), t = null; if (w && w.msg !== undefined) t = plain(get(this.msgSnap(w.msg), 5));
    else if (w) { var b = w.st.node.v; t = new DataView(b.buffer, b.byteOffset, b.length).getFloat32(w.raw + R_TEMPO, true); }
    return typeof t === 'number' && t >= 20 && t <= 400 ? t : 120;
  };
  Preset.prototype.msgSnap = function (i) { return get(this.snapSec(), 10).a[i]; };
  Preset.prototype.snapshots = function () {
    var out = [], n = this.snapCount();
    for (var v = 0; v < n; v++) out.push(this.snapshot(v));
    return out;
  };
  Preset.prototype.snapshot = function (v) {
    var w = this.where(v);
    if (!w) return { index: v, missing: true, name: 'SNAPSHOT ' + (v + 1) };
    if (w.msg !== undefined) {
      var s = this.msgSnap(w.msg), vals = {};
      (get(s, 2).a || []).forEach(function (e) { var p = plain(e); if (p[1] !== 64) vals[p[1]] = p[2]; });
      return { index: v, raw: false, valid: get(s, 0) === true, name: C.cstr(plain(get(s, 4)) || ''),
               colour: plain(get(s, 12)) || 0, blocks: get(s, 3).a.map(function (e) { return plain(e)[1]; }), values: vals };
    }
    var b = w.st.node.v, o = w.raw, dv = new DataView(b.buffer, b.byteOffset, b.byteLength), blocks = [], rv = {}, name = '';
    for (var i = 0; i < 12; i++) blocks.push(b[o + R_BYPASS + i] === 0);
    for (var j = 0; j < 64; j++) {
      var q = o + R_CTRL + 7 * j, slot = b[q];
      if (slot !== 0x40 && b[q + 1] === 3) rv[slot] = dv.getFloat32(q + 2, true);
    }
    for (var c = 0; c < 11 && b[o + R_NAME + c]; c++) name += String.fromCharCode(b[o + R_NAME + c]);
    return { index: v, raw: true, valid: true, name: name, colour: b[o + R_COLOUR], blocks: blocks, values: rv };
  };

  function cleanName(s) { return String(s).replace(/[^\x20-\x7e]/g, '').slice(0, NAME_MAX); }
  Preset.prototype.setSnapshotName = function (v, name) {
    var w = this.where(v); name = cleanName(name);
    if (!w) throw new Error('snapshot ' + (v + 1) + ' has no data in this preset');
    if (w.msg !== undefined) { var s = this.msgSnap(w.msg); C.set(s, 4, asStr(get(s, 4), name)); if (this.lay && this.lay.device === 'stomp' && get(s, 14) !== undefined) C.set(s, 14, true); return; }
    var b = w.st.node.v;
    for (var c = 0; c < 11; c++) b[w.raw + R_NAME + c] = c < name.length ? name.charCodeAt(c) : 0;
  };
  Preset.prototype.setSnapshotColour = function (v, colour) {
    var w = this.where(v);
    if (!w) throw new Error('snapshot ' + (v + 1) + ' has no data in this preset');
    if (w.msg !== undefined) { var s = this.msgSnap(w.msg); C.set(s, 12, like(get(s, 12), colour)); return; }
    w.st.node.v[w.raw + R_COLOUR] = colour;
  };

  // Key 0 of a snapshot says it has been used. The unit takes the sound playing for one that hasn't, over whatever is
  // stored there (seen on the Helix Floor 3.80 and the POD Go 2.50, 2026-12-26), so before a per-snapshot edit each unused one gets what the unit would
  // give it, the current snapshot's switches, values and tempo, and is marked used. Its name and colour stay.
  Preset.prototype.useSnaps = function () {
    if (this.asStored) return false;                 // a file being read in: it says itself which are used
    var self = this, curV = this.current(), cw = this.where(curV); if (!cw || cw.msg === undefined) return false;
    var cur = this.msgSnap(cw.msg), n = this.snapCount(), did = false, copy = copyNode;
    var live = this.slots().map(function (g) { return [g, self.block(g)]; }).filter(function (x) { return !x[1].empty; });
    for (var v = 0; v < n; v++) {
      var w = this.where(v); if (!w) continue;
      if (w.msg === undefined) {                      // snapshots 5 and 6 of a POD Go: a raw record
        var b = w.st.node.v, o = w.raw; if (b[o + R_VALID] !== 0) continue;
        var r; try { r = this.rawFrom(cw.msg, this.snapshot(v).name); } catch (e) { continue; }   // a switch setting under snapshots: a raw record can't hold it
        r[R_COLOUR] = b[o + R_COLOUR]; r[R_VALID] = 1;
        live.forEach(function (x) { r[R_BYPASS + x[0]] = x[1].enabled ? 0 : 1; });
        b.set(r, o); did = true; continue;
      }
      var s = this.msgSnap(w.msg); if (get(s, 0) !== false) continue;
      if (s !== cur) [1, 2, 3, 5].forEach(function (k) { var x = get(cur, k); if (x !== undefined && get(s, k) !== undefined) C.set(s, k, copy(x)); });
      live.forEach(function (x) { get(s, 3).a[x[0]].a[1] = !!x[1].enabled; });
      C.set(s, 0, true); did = true;
    }
    return did;
  };

  // Block on/off: in snapshot v (null = the current one). The block's own flag follows the current snapshot.
  Preset.prototype.setBlockEnabled = function (grid, on, v) {
    var cur = this.current(); if (v === null || v === undefined) v = cur;
    // an HX Stomp is sent the one change, not the preset: its other unused snapshots stay unused, and go on taking the sound playing
    if (v !== cur || !this.lay || this.lay.device !== 'stomp') this.useSnaps(); else this.usedNow(v);
    var w = this.where(v);
    if (w && w.msg !== undefined) {
      var row = get(this.msgSnap(w.msg), 3).a[grid];
      row.a[1] = !!on;
    } else if (w) {
      w.st.node.v[w.raw + R_BYPASS + grid] = on ? 0 : 1;
    }
    if (v === cur) C.set(get(this.entry(grid), 20), 10, !!on);
  };

  // A parameter: the block's own value, and, when the parameter is under snapshot control, snapshot v's value
  // (v null = the current snapshot). The block's value follows the current snapshot.
  Preset.prototype.setParam = function (grid, index, value, v) {
    var cur = this.current(), ctl = this.controllers()[grid + ':' + index];
    if (v === null || v === undefined) v = cur;
    var half = index >= PAIR ? 1 : 0, k = index - half * PAIR, vals = this.valNodes(grid, half);
    if (half && !(k < vals.length)) throw new Error('no setting ' + index);
    if (this.isIo(grid) && !(index >= 0 && index < vals.length)) throw new Error('no setting ' + index);
    if (ctl && ctl.snap && v !== cur) this.useSnaps();
    if (!ctl || !ctl.snap || v === cur) vals[k] = like(vals[k], value);
    if (ctl && ctl.snap) { if (v === cur && this.lay && this.lay.device === 'stomp') this.usedNow(v); this.setSnapValue(v, ctl.slot, value); }
  };
  // changed while it plays, so it is used from now on, as the pedal has it
  Preset.prototype.usedNow = function (v) { var w = this.where(v), s = w && w.msg !== undefined && this.msgSnap(w.msg); if (s && !this.asStored && get(s, 0) === false) C.set(s, 0, true); };
  Preset.prototype.setSnapValue = function (v, slot, value) {
    var w = this.where(v);
    if (!w) return;
    if (w.msg !== undefined) {
      var rows = get(this.msgSnap(w.msg), 2).a;
      for (var i = 0; i < rows.length; i++) {
        if (plain(rows[i].a[1]) === slot) { rows[i].a[2] = like(rows[i].a[2], value); return; }
      }
      return;
    }
    var b = w.st.node.v, dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (var j = 0; j < 64; j++) {
      var q = w.raw + R_CTRL + 7 * j;
      if (b[q] === slot && b[q + 1] === 3) { dv.setFloat32(q + 2, value, true); return; }
    }
  };
  // The value a parameter has in snapshot v: the snapshot's own value if it's under snapshot control (also for the
  // active snapshot: the block's stored value can lag behind it, and the unit plays the snapshot's value).
  Preset.prototype.paramIn = function (grid, index, v) {
    var ctl = this.controllers()[grid + ':' + index];
    if (ctl && ctl.snap) {
      var s = this.snapshot(v);
      if (!s.missing && s.values[ctl.slot] !== undefined) return s.values[ctl.slot];
    }
    return plain(this.valNodes(grid, index >= PAIR)[index % PAIR]);
  };

  // ---- expression pedal range: what a parameter on EXP 1 or EXP 2 is at heel (min) and toe (max), in the parameter's
  // own values (min above max sweeps it backwards). Only the two numbers in its controller entry change
  // (sec4[1|2] -> {0 slot, 1 {2 min, 3 max}}, kept in their own type); no value rows are touched.
  Preset.prototype.setExpRange = function (grid, index, min, max) {
    var lists = get(this.sec, 4), hit = null;
    if (lists && lists.t === 'arr') [1, 2].forEach(function (ctrl) {
      var list = lists.a[ctrl];
      if (list && list.t === 'arr') list.a.forEach(function (e) {
        var d = get(e, 1);
        if (plain(get(d, 5)) === grid && ctlParam(d) === index) hit = d;
      });
    });
    if (!hit) throw new Error('that setting isn\'t on an expression pedal');
    var lo = get(hit, 2), hi = get(hit, 3);
    if (lo === true || lo === false) throw new Error('an on/off setting has no pedal range to set');
    if (!isFinite(min) || !isFinite(max)) throw new Error('heel and toe need numbers');
    C.set(hit, 2, like(lo, min)); C.set(hit, 3, like(hi, max));
    return true;
  };

  // ---- per-snapshot knobs: put a float parameter under snapshot control (snapCtrl), or take it off.
  // The entry and value rows are written as the unit writes them (264 snapshot knobs in the owner's 15 Nov backup:
  // {0 slot, 1 {0 11, 1 4, 2 min, 3 max, 4 0, 5 grid, 6 {28 0, 29 param, 41 false}, 7 0}}, newest first in the list;
  // each snapshot gets a row [false, slot, f32 value], the raw store [slot, 3, f32 LE, 0]). Every snapshot starts
  // with the value the knob has now. Taking it off keeps the current snapshot's value on the block.
  var SNAP_ROWS = 64;
  Preset.prototype.usedSlots = function () {
    var used = {}, lists = get(this.sec, 4);
    if (lists && lists.t === 'arr') lists.a.forEach(function (list) {
      if (list && list.t === 'arr') list.a.forEach(function (e) { used[plain(get(e, 0))] = true; });
    });
    this.orphanSlots().forEach(function (s) { used[s] = true; });
    return used;
  };
  Preset.prototype.snapControlFree = function () {
    var used = this.usedSlots(), n = 0;
    for (var s = 0; s < SNAP_ROWS; s++) if (!used[s]) n++;
    return n;
  };
  Preset.prototype.setSnapControl = function (grid, index, on, min, max) {
    var key = grid + ':' + index, ctl = this.controllers()[key], self = this;
    var half = index >= PAIR ? 1 : 0, vals = this.valNodes(grid, half), node = vals[index % PAIR];
    if (!node || node.t !== 'f32') throw new Error('only knobs (number settings) can follow snapshots here');
    if (on) {
      if (ctl && ctl.snap) return false;
      if (ctl) throw new Error('this knob is on ' + (ctl.ctrl === 1 ? 'EXP 1' : ctl.ctrl === 2 ? 'EXP 2' : 'controller ' + ctl.ctrl) + '; take that off first');
      var used = this.usedSlots(), slot = -1;
      for (var s = 0; s < SNAP_ROWS; s++) if (!used[s]) { slot = s; break; }
      if (slot < 0) throw new Error('the preset already has 64 controlled settings, the POD Go\'s limit');
      this.useSnaps();
      var value = this.paramIn(grid, index, this.current()), n = this.snapCount(), v, w;
      // a free row in every snapshot first, so nothing changes if one is full
      var spots = [];
      for (v = 0; v < n; v++) {
        w = this.where(v);
        if (!w) continue;
        if (w.msg !== undefined) {
          var rows = get(this.msgSnap(w.msg), 2).a, at = -1;
          if (rows[slot] && plain(rows[slot].a[1]) === 64) at = slot;
          else for (var r = 0; r < rows.length; r++) if (plain(rows[r].a[1]) === 64) { at = r; break; }
          if (at < 0) throw new Error('snapshot ' + (v + 1) + ' has no free value row');
          spots.push({ rows: rows, at: at });
        } else {
          var b = w.st.node.v, q = -1, j;
          if (b[w.raw + R_CTRL + 7 * slot] === 0x40) q = w.raw + R_CTRL + 7 * slot;
          else for (j = 0; j < SNAP_ROWS; j++) if (b[w.raw + R_CTRL + 7 * j] === 0x40) { q = w.raw + R_CTRL + 7 * j; break; }
          if (q < 0) throw new Error('snapshot ' + (v + 1) + ' has no free value row');
          spots.push({ b: b, q: q });
        }
      }
      spots.forEach(function (sp) {
        if (sp.rows) { var row = sp.rows[sp.at]; row.a[0] = false; row.a[1] = like(row.a[1], slot); row.a[2] = f32node(value); }
        else {
          sp.b.fill(0, sp.q, sp.q + 7); sp.b[sp.q] = slot; sp.b[sp.q + 1] = 3;
          new DataView(sp.b.buffer, sp.b.byteOffset, sp.b.byteLength).setFloat32(sp.q + 2, value, true);
        }
      });
      var SC = this.snapCtrl, body = [[0, I(SC)], [1, I(4)], [2, f32node(min)], [3, f32node(max)], [4, I(0)],
        [5, I(grid)], [6, M([[28, I(half)], [29, I(index % PAIR)], [41, false]])], [7, I(half)]];   // both 1 for a second cab (Line 6's own Stomp presets)
      if (this.helix) body.push([13, false]);        // as the Helix family writes its entries
      var entry = M([[0, I(slot)], [1, M(body)]]);
      var lists = get(this.sec, 4);
      if (!lists || lists.t !== 'arr') throw new Error('this preset has no controller table');
      while (lists.a.length <= SC) lists.a.push(null);
      var list = lists.a[SC];
      if (!list || list.t !== 'arr') lists.a[SC] = A([entry]);
      else { list.a.unshift(entry); if (list.f === null && list.a.length > 15) list.f = 0xdc; }
      vals[index % PAIR] = like(node, value);
      return true;
    }
    if (!ctl || !ctl.snap) return false;
    var keep = this.paramIn(grid, index, this.current()), L11 = get(this.sec, 4).a[this.snapCtrl];
    L11.a = L11.a.filter(function (e) { var d = get(e, 1); return !(plain(get(d, 5)) === grid && ctlParam(d) === index); });
    if (L11.f === 0xdc && L11.a.length <= 15) L11.f = null;
    if (!L11.a.length) get(this.sec, 4).a[this.snapCtrl] = null;     // as the unit writes a controller with none
    this.freeRows([ctl.slot]);
    vals[index % PAIR] = like(node, keep);
    self.dirtyCtl = true;
    return true;
  };

  // Put grid's setting `param` on pedal ctrl (1 = EXP 1, 2 = EXP 2), heel 0 and toe 1, as the unit writes it
  // (factory 01A: {0 slot, 1 {0 ctrl, 1 4, 2 0, 3 1, 4 0, 5 grid, 6 {28 0, 29 param, 41 false}, 7 0}}, and a value row
  // in every snapshot).
  Preset.prototype.addPedal = function (grid, ctrl, param) {
    var vals = this.valNodes(grid), node = vals[param];
    if (!node || node.t !== 'f32') throw new Error('only a knob can go on a pedal');
    if (this.controllers()[grid + ':' + param]) return false;
    var used = this.usedSlots(), slot = -1, n = this.snapCount(), spots = [], v, w;
    for (var s = 0; s < SNAP_ROWS; s++) if (!used[s]) { slot = s; break; }
    if (slot < 0) throw new Error('the preset already has 64 controlled settings');
    for (v = 0; v < n; v++) {
      w = this.where(v);
      if (!w) continue;
      var value = this.paramIn(grid, param, v);
      if (w.msg !== undefined) {
        var rows = get(this.msgSnap(w.msg), 2).a, at = -1;
        if (rows[slot] && plain(rows[slot].a[1]) === 64) at = slot;
        else for (var r = 0; r < rows.length; r++) if (plain(rows[r].a[1]) === 64) { at = r; break; }
        if (at < 0) throw new Error('snapshot ' + (v + 1) + ' has no free value row');
        spots.push({ rows: rows, at: at, value: value });
      } else {
        var b = w.st.node.v, q = -1;
        for (var j = 0; j < SNAP_ROWS; j++) if (b[w.raw + R_CTRL + 7 * j] === 0x40) { q = w.raw + R_CTRL + 7 * j; break; }
        if (q < 0) throw new Error('snapshot ' + (v + 1) + ' has no free value row');
        spots.push({ b: b, q: q, value: value });
      }
    }
    spots.forEach(function (sp) {
      if (sp.rows) { var row = sp.rows[sp.at]; row.a[0] = false; row.a[1] = like(row.a[1], slot); row.a[2] = f32node(sp.value); }
      else {
        sp.b.fill(0, sp.q, sp.q + 7); sp.b[sp.q] = slot; sp.b[sp.q + 1] = 3;
        new DataView(sp.b.buffer, sp.b.byteOffset, sp.b.byteLength).setFloat32(sp.q + 2, sp.value, true);
      }
    });
    var body = [[0, I(ctrl)], [1, I(4)], [2, f32node(0)], [3, f32node(1)], [4, I(0)], [5, I(grid)], [6, M([[28, I(0)], [29, I(param)], [41, false]])], [7, I(0)]];
    if (this.helix) body.push([13, false]);          // as the Helix family writes its entries
    var entry = M([[0, I(slot)], [1, M(body)]]);
    var lists = get(this.sec, 4);
    if (!lists || lists.t !== 'arr') throw new Error('this preset has no controller table');
    while (lists.a.length <= ctrl) lists.a.push(null);
    var list = lists.a[ctrl];
    if (!list || list.t !== 'arr') lists.a[ctrl] = A([entry]);
    else { list.a.push(entry); if (list.f === null && list.a.length > 15) list.f = 0xdc; }
    return true;
  };

  // A setting of any type under a controller, as POD Go Edit's files have them: 1/2 the pedals, 3-10 footswitches (ctrl
  // = switch + 3), 11 the snapshots. values[v]: the setting in message snapshot v; on[v]: a switch's state there. sw: the switch's
  // {name, custom, led, momentary}. Layout as 9 such settings read from a pedal (2026-12-25). With snapshots 5 and 6, knobs only: their
  // stored rows are known for numbers alone (rawFrom).
  Preset.prototype.addControl = function (grid, param, ctrl, min, max, values, on, sw) {
    if (this.helix) throw new Error('only for a POD Go preset');
    var node = this.valNodes(grid)[param], self = this, six = this.hasSix(), n = this.snapCount(), used = this.usedSlots(), slot = -1, s;
    if (node === undefined || this.controllers()[grid + ':' + param]) throw new Error('already on a controller');
    for (s = 0; s < SNAP_ROWS; s++) if (!used[s]) { slot = s; break; }
    if (slot < 0) throw new Error('the preset already has 64 controlled settings');
    if (six && node.t !== 'f32') throw new Error('in a preset with snapshots 5 and 6, only knobs can go on a footswitch');
    var as = function (v) { return node === true || node === false ? !!v : node.t === 'int' ? I(Math.round(+v)) : f32node(+v); };
    var full = function (v) { return new Error('snapshot ' + (v + 1) + ' has no free value row'); }, rows = [];
    for (var v = 0; v < n; v++) {
      var w = this.where(v), j; if (!w) continue;
      if (w.raw !== undefined) {
        for (j = 0; j < SNAP_ROWS && w.st.node.v[w.raw + R_CTRL + 7 * j] !== 0x40; j++) { /* the first free row */ }
        if (j === SNAP_ROWS) throw full(v); rows.push({ v: v, b: w.st.node.v, q: w.raw + R_CTRL + 7 * j }); continue;
      }
      var r = get(self.msgSnap(w.msg), 2).a, at = r[slot] && plain(r[slot].a[1]) === 64 ? slot : r.findIndex(function (x) { return plain(x.a[1]) === 64; });
      if (at < 0) throw full(v);
      rows.push({ v: v, row: r[at] });
    }
    rows.forEach(function (x) {
      var row = x.row, is = !!(on && on[x.v]);
      if (row) { row.a[0] = is; row.a[1] = like(row.a[1], slot); row.a[2] = as(values[x.v]); return; }
      x.b.fill(0, x.q, x.q + 7); x.b[x.q] = slot; x.b[x.q + 1] = 3; x.b[x.q + 6] = is ? 1 : 0;
      new DataView(x.b.buffer, x.b.byteOffset, x.b.byteLength).setFloat32(x.q + 2, +values[x.v], true);
    });
    var lists = get(this.sec, 4); if (!lists || lists.t !== 'arr') throw new Error('this preset has no controller table');
    while (lists.a.length <= ctrl) lists.a.push(null);
    var where = function () { return M([[28, I(0)], [29, I(param)], [41, false]]); }, list = lists.a[ctrl];
    var entry = M([[0, I(slot)], [1, M([[0, I(ctrl)], [1, I(4)], [2, as(min)], [3, as(max)], [4, I(0)], [5, I(grid)], [6, where()], [7, I(0)]])]]);
    if (!list || list.t !== 'arr') lists.a[ctrl] = A([entry]);
    else { if (ctrl === this.snapCtrl) list.a.unshift(entry); else list.a.push(entry); if (list.f === null && list.a.length > 15) list.f = 0xdc; }
    if (ctrl > 2) this.valNodes(grid)[param] = as(values[Math.min(n - 1, this.current())]);        // a pedal's own value stays where the pedal was
    if (!sw) return;
    var fl = get(get(this.sec, 3), 8), have = fl.a[ctrl - 3], str = function (x) { return { t: 'str', v: String(x || '').replace(/[^\x20-\x7e]/g, '').slice(0, FS_LABEL_MAX) + '\0', f: 0xa0 }; };
    if (!have) have = fl.a[ctrl - 3] = A([]);
    var f0 = have.a[0], mom = f0 ? plain(get(f0, 12)) === true : !!sw.momentary, cus = f0 ? (plain(get(f0, 13)) === true ? C.cstr(plain(get(f0, 14)) || '') : '') : sw.custom || '';
    have.a.push(M([[10, I(have.a.length)], [11, M([[0, I(2)], [5, str(sw.name)], [6, I(sw.led || 0)], [7, !!(on && on[Math.min(n - 1, this.current())])], [8, I(grid)], [2, I(0)], [9, where()]])],
      [12, mom], [14, str(cus)], [13, cus !== ''], [16, I(0)], [15, false]]));
  };
  // Take a setting off its footswitch. It keeps the value it has now.
  Preset.prototype.dropControl = function (grid, param) {
    var c = this.controllers()[grid + ':' + param]; if (!c || c.ctrl < 3 || c.snap || this.helix) return false;
    var list = get(this.sec, 4).a[c.ctrl], fl = get(get(this.sec, 3), 8), at = function (d, g, p) { return plain(get(d, g)) === grid && plain(get(get(d, p), 29)) === param; };
    list.a = list.a.filter(function (e) { return !at(get(e, 1), 5, 6); }); if (list.f === 0xdc && list.a.length <= 15) list.f = null;
    if (!list.a.length) get(this.sec, 4).a[c.ctrl] = null;
    fl.a = fl.a.map(function (sw) {
      if (!sw || sw.t !== 'arr') return sw;
      sw.a = sw.a.filter(function (e) { var d = get(e, 11); return !(plain(get(d, 0)) === 2 && at(d, 8, 9)); }); sw.a.forEach(function (e, i) { var o = get(e, 10); if (o && o.v < 7) o.v = i; });
      return sw.a.length ? sw : null;
    });
    this.freeRows([c.slot]); return true;
  };
  // a switch's state in snapshot v, for a setting on a footswitch
  Preset.prototype.controlOn = function (slot, v) {
    var w = this.where(v); if (!w) return null;
    if (w.raw !== undefined) {
      var b = w.st.node.v; for (var j = 0, q = w.raw + R_CTRL; j < SNAP_ROWS; j++, q += 7) if (b[q] === slot) return { on: b[q + 6] === 1, value: new DataView(b.buffer, b.byteOffset, b.byteLength).getFloat32(q + 2, true) };
      return null;
    }
    var r = get(this.msgSnap(w.msg), 2).a.find(function (x) { return plain(x.a[1]) === slot; }); return r ? { on: r.a[0] === true, value: plain(r.a[2]) } : null;
  };

  // ---- changing what a block is
  function I(v) { return { t: 'int', v: v, f: null }; }
  function M(pairs) { return { t: 'map', e: pairs.map(function (kv) { return [I(kv[0]), kv[1]]; }), f: null }; }
  function A(list, f) { return { t: 'arr', a: list, f: f === undefined ? (list.length > 15 ? 0xdc : null) : f }; }
  function valueNode(v, t) { return t === 'bool' ? !!v : t === 'int' ? I(Math.round(v)) : f32node(v); }

  // Take away everything that points at grid's parameters: controllers (snapshot, EXP, footswitch...) and the
  // snapshot values they held. Used when a block's model changes or the block goes.
  // keep(ctrl, param), when given, says which of grid's controllers stay (setBlock keeps the pedals).
  Preset.prototype.dropControllers = function (grid, keep) {
    var lists = get(this.sec, 4), self = this, freed = [];
    if (!lists || lists.t !== 'arr') return;
    lists.a.forEach(function (list, ctrl) {
      if (!list || list.t !== 'arr') return;
      list.a = list.a.filter(function (e) {
        var d = get(e, 1), mine = plain(get(d, 5)) === grid;
        if (mine && keep && keep(ctrl, ctlParam(d))) return true;
        if (mine) freed.push(plain(get(e, 0)));     // every controller's slot (EXP too), not only snapshots'
        return !mine;
      });
      if (list.f === 0xdc && list.a.length <= 15) list.f = null;
    });
    if (!freed.length) return;
    this.freeRows(freed);
    self.dirtyCtl = true;
  };
  // Mark controller value rows unused (slot 64, as the unit writes them) in every snapshot.
  Preset.prototype.freeRows = function (freed) {
    var n = this.snapCount();
    for (var v = 0; v < n; v++) {
      var w = this.where(v);
      if (!w) continue;
      if (w.msg !== undefined) {
        get(this.msgSnap(w.msg), 2).a.forEach(function (row) {
          if (freed.indexOf(plain(row.a[1])) >= 0) { row.a[0] = false; row.a[1] = like(row.a[1], 64); row.a[2] = null; }
        });
      } else {
        var b = w.st.node.v, j, q;
        for (j = 0; j < 64; j++) {
          q = w.raw + R_CTRL + 7 * j;
          if (freed.indexOf(b[q]) >= 0) { b.fill(0, q, q + 7); b[q] = 0x40; }
        }
      }
    }
  };
  // Value rows whose slot no controller uses any more. The unit keeps such a row but writes it without its value
  // ([flag, slot] in a 3-item list), and from then on the preset can't be read back (US Deluxe Copy, 10 Dec 2026).
  Preset.prototype.orphanSlots = function () {
    var used = {}, lists = get(this.sec, 4), out = [];
    if (lists && lists.t === 'arr') lists.a.forEach(function (list) {
      if (list && list.t === 'arr') list.a.forEach(function (e) { used[plain(get(e, 0))] = true; });
    });
    var n = this.bank ? X.SNAPS : this.snapCount();
    for (var v = 0; v < n; v++) {
      var w = this.where(v);
      if (!w) continue;
      if (w.msg !== undefined) get(this.msgSnap(w.msg), 2).a.forEach(function (row) {
        var s = plain(row.a[1]); if (s !== 64 && !used[s] && out.indexOf(s) < 0) out.push(s);
      });
      else for (var j = 0; j < 64; j++) {
        var s2 = w.st.node.v[w.raw + R_CTRL + 7 * j]; if (s2 !== 0x40 && !used[s2] && out.indexOf(s2) < 0) out.push(s2);
      }
    }
    return out;
  };
  // Move the block at grid position `from` to `to` (1..10); the blocks between shift along one place, as on the
  // unit. Everything that names a position follows: the grid, footswitches (11.8), controllers (5), the selected
  // block (6.98), each snapshot's on/off rows (10.10.n.3, and the raw store's bypass bytes) and 10.13.
  Preset.prototype.moveBlock = function (from, to) {
    if (this.helix) return this.moveHx(from, to);
    if (from < 1 || from > 10 || to < 1 || to > 10) throw new Error('blocks are 1 to 10');
    if (from === to) return false;
    var order = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    order.splice(order.indexOf(from), 1);
    order.splice(to - 1, 0, from);
    var pos = {}; order.forEach(function (old, i) { pos[old] = i + 1; });   // old position -> new
    var np = function (g) { return g >= 1 && g <= 10 ? pos[g] : g; };
    var perm = function (arr) {                      // a 12-long per-position list or byte run, in place
      var copy = Array.prototype.slice.call(arr, 1, 11);
      for (var g = 1; g <= 10; g++) arr[pos[g]] = copy[g - 1];
    };
    perm(this.grid());
    var s10 = this.snapSec(), t13 = get(s10, 13);
    if (t13 && t13.t === 'arr') perm(t13.a);
    get(s10, 10).a.forEach(function (snap) { var r = get(snap, 3); if (r && r.t === 'arr') perm(r.a); });
    var st = this.store();
    if (st) st.recs.forEach(function (r) { perm(st.node.v.subarray(r.off + R_BYPASS, r.off + R_BYPASS + 12)); });
    var re = function (node, key) {                  // node[key] is a position: renumber it
      var cur = get(node, key);
      if (cur && cur.t === 'int') set(node, key, like(cur, np(cur.v)));
    };
    var s3 = get(this.sec, 3), fsl = s3 && get(s3, 8);
    if (fsl && fsl.t === 'arr') fsl.a.forEach(function (sw) {
      if (sw && sw.t === 'arr') sw.a.forEach(function (e) { var d = get(e, 11); if (d) re(d, 8); });
    });
    var lists = get(this.sec, 4);
    if (lists && lists.t === 'arr') lists.a.forEach(function (list) {
      if (list && list.t === 'arr') list.a.forEach(function (e) { var d = get(e, 1); if (d) re(d, 5); });
    });
    var s6 = get(this.sec, 6); if (s6) re(s6, 98);
    return pos;
  };
  // Helix: positions are preset-wide, dsp*20 + 1..8 (path A) or 11..18 (path B). Within one path the blocks between
  // shift along one place, as on the POD Go. To another path or DSP: only onto an empty position. Path B exists only
  // when that DSP's split is in use (split 20.18), and its blocks sit in the columns split..merge-1 (split 15.13,
  // merge 17.13; seen in every preset read from the Helix Floor, 2026-12-19). Everything naming a position follows:
  // the grid, each snapshot's on/off pairs (10.10.n.3), 10.13, footswitches (11.8), controllers (1.5), 6.98.
  // the column (1..cols) of position g within its path, and the grid position of DSP dsp's path B column c
  Preset.prototype.col = function (g) { var L = this.lay, i = g % L.n; return i > L.split ? i - L.split : i; };
  Preset.prototype.bPos = function (dsp, c) { return dsp * this.lay.n + this.lay.split + c; };
  Preset.prototype.row = function (dsp) { return get(get(this.sec, dsp), 22).a; };
  Preset.prototype.pathRange = function (g) {      // {dsp, b, cols: [first, last]} of the path g is on
    var L = this.lay, dsp = Math.floor(g / L.n), i = g % L.n, b = i > L.split;
    if (!b) return { dsp: dsp, b: false, cols: [1, L.cols] };
    var row = this.row(dsp), split = plain(row[L.split]), merge = plain(row[L.merge]);
    var used = split && split[20] && (split[20][18] === true || this.splitInfo(dsp).ownIn);
    if (!used) return { dsp: dsp, b: true, cols: null };
    var s0 = split[20][15][13], m0 = merge[20][18] === true ? merge[20][17][13] : L.cols + 1;   // own output: to the end
    return { dsp: dsp, b: true, cols: [Math.max(1, s0), Math.min(L.cols, m0 - 1)] };
  };
  Preset.prototype.inPath = function (g) {          // can position g hold a block (path B: between split and merge)
    if (!this.helix) return this.isSlot(g);
    var r = this.pathRange(g), c = this.col(g);
    return this.isSlot(g) && !!r.cols && c >= r.cols[0] && c <= r.cols[1];
  };
  // HX Effects: paths A and B share the nine positions, so a column holds a block on one path or the other, never both
  // (nine blocks in all, per HX Edit's guide; so in all 26 presets read from the unit, 2026-12-26). facing(g) = the
  // position across from g on the other path (null on the other units); taken(g) = g is empty but can't be filled.
  Preset.prototype.facing = function (g) {
    var L = this.lay; if (!this.helix || !L || L.device !== 'hxfx' || !this.isSlot(g)) return null;
    return g % L.n > L.split ? g - L.split : g + L.split;
  };
  Preset.prototype.taken = function (g) { var o = this.facing(g); return o !== null && this.block(g).empty && !this.block(o).empty; };
  // where each position between goes when a block moves along its own path: {old: new}
  Preset.prototype.shiftHx = function (from, to) {
    var L = this.lay, a = this.col(from), z = this.col(to), base = from - a, lo = Math.min(a, z), hi = Math.max(a, z), order = [], pos = {};
    for (var c = lo; c <= hi; c++) order.push(base + c);
    order.splice(a - lo, 1); order.splice(z - lo, 0, from);
    order.forEach(function (old, k) { pos[old] = base + lo + k; });
    return pos;
  };
  // why the block at `from` can't go to `to` because of the block across from it, or null
  Preset.prototype.shareWhy = function (from, to) {
    if (this.facing(to) === null || from === to) return null;
    var self = this, rf = this.pathRange(from), rt = this.pathRange(to), pos = {}, hit = 0;
    if (rf.b === rt.b) pos = this.shiftHx(from, to); else pos[from] = to;
    Object.keys(pos).forEach(function (old) {
      var o = self.facing(pos[old]);
      if (!hit && !self.block(+old).empty && o !== from && !self.block(o).empty) hit = self.col(o);
    });
    return hit ? 'position ' + hit + ' is in use on the other path, and on the HX Effects paths A and B share the nine positions' : null;
  };
  // Split and merge of a DSP: {used, split, merge, splitModel, mergeModel}. split = the first column path B runs
  // beside (the split sits just before it), merge = the column the paths join before (9 = after the last); 1 <= split
  // < merge <= 9. Read from the Helix Floor's presets (2026-12-19): path B's blocks are always in split..merge-1.
  // ownIn: path B has an input of its own and no split (split 0, so it runs from the first column). The DSP's key 21 says
  // which of the four shapes it is: 1 split and merge, 2 split and own output, 3 own input and merge, 4 both its own.
  Preset.prototype.splitInfo = function (dsp) {
    var row = this.row(dsp), sp = get(row[this.lay.split], 20), mg = get(row[this.lay.merge], 20);
    var on = plain(get(sp, 18)) === true, ownIn = !on && (plain(get(get(this.sec, dsp), 21)) & 15) > 2;   // & 15: HXtra's flags are above
    return { used: on || ownIn, ownIn: ownIn, merged: plain(get(mg, 18)) === true, split: plain(get(get(sp, 15), 13)), merge: plain(get(get(mg, 17), 13)),
             splitModel: plain(get(get(sp, 15), 8)), mergeModel: plain(get(get(mg, 17), 8)) };
  };
  // Move the split and/or merge of a DSP whose path B is in use. Path B's blocks must stay between them.
  Preset.prototype.setSplit = function (dsp, split, merge) {
    if (!this.helix) throw new Error('only Helix presets have a split');
    this.noRowsInLine();
    var info = this.splitInfo(dsp);
    if (!info.used) throw new Error('DSP ' + (dsp + 1) + ' has no path B in use');
    var L = this.lay, end = L.cols + 1;
    if (info.ownIn) split = 0;                       // path B has its own input: no split to place
    if (!info.merged) merge = end;                   // path B has its own output: no merge to place
    if (!((split >= 1 || info.ownIn) && merge >= 2 && merge <= end && split < merge && split % 1 === 0 && merge % 1 === 0)) throw new Error('the split goes in columns 1 to ' + L.cols + ', before the merge (2 to ' + end + ')');
    for (var c = 1; c <= L.cols; c++) if (!this.block(this.bPos(dsp, c)).empty && (c < split || c >= merge))
      throw new Error('path B has a block in column ' + c + ': it must stay between the split and the merge');
    var row = this.row(dsp), sp = get(get(row[L.split], 20), 15), mg = get(get(row[L.merge], 20), 17);
    if (!info.ownIn) set(sp, 13, like(get(sp, 13), split)); if (info.merged) set(mg, 13, like(get(mg, 13), merge));
    return true;
  };
  // Start or end a DSP's path B, as the Helix does when a block moves down onto path B or the last one moves back up
  // (read on the Helix Floor 2026-12-19, notes/companion-hx-probe/pathb-*.bin): the split and merge go in use (18),
  // the split at `split`, the merge at 9 (the end), and the DSP's key 21 goes to 1; ending reverses it, columns back
  // to 0. The split keeps its type either way. Ending needs path B empty.
  Preset.prototype.setPathB = function (dsp, on, split) {
    if (!this.helix) throw new Error('only Helix presets have a path B');
    this.noRowsInLine();
    var L = this.lay, info = this.splitInfo(dsp), sec = get(this.sec, dsp), row = get(sec, 22).a;
    if (!!on === info.used) return false;
    if (on && !(split >= 1 && split <= L.cols)) throw new Error('the split goes in columns 1 to ' + L.cols);
    if (!on && !info.merged) this.setOwnOutput(dsp, false);
    if (!on && info.ownIn) this.setOwnInput(dsp, false, 1);
    if (!on) for (var c = 1; c <= L.cols; c++) if (!this.block(this.bPos(dsp, c)).empty) throw new Error('path B still has blocks');
    if (!on) { this.dropControllers(dsp * L.n + L.split); this.dropControllers(dsp * L.n + L.merge); }   // nothing may point at a split or merge out of use
    var sp = get(row[L.split], 20), mg = get(row[L.merge], 20);
    set(sp, 18, !!on); set(mg, 18, !!on);
    set(get(sp, 15), 13, like(get(get(sp, 15), 13), on ? split : 0));
    set(get(mg, 17), 13, like(get(get(mg, 17), 13), on ? L.cols + 1 : 0));
    set(sec, 21, like(get(sec, 21), on ? 1 : 0));
    if (on) this.setSplitType(dsp, 257, [0.5, 0.5, false]);   // seen 2026-12-19: a new path B gets a Y split at its defaults
    return true;
  };
  // Path B to its own output (on) or merged back into path A (off), as the Helix does when the merge is dragged past
  // the output and back (read 2026-12-19, pbout-*.bin): the merge goes out of use (18) with column 0, path B's output
  // (the merge's key 16) gets {6 destination, 7 {pan 0.5, level 0}} and the DSP's key 21 goes 1 -> 2; merging back
  // empties key 16, puts the merge at the end (9) and key 21 back to 1.
  Preset.prototype.setOwnOutput = function (dsp, on, dest) {
    this.noRowsInLine();
    var info = this.splitInfo(dsp), sec = get(this.sec, dsp), mg = get(this.row(dsp)[this.lay.merge], 20);
    if (!info.used) throw new Error('DSP ' + (dsp + 1) + ' has no path B');
    if (!on === info.merged) return false;
    this.dropControllers(dsp * this.lay.n + this.lay.merge);   // the merge's settings and the output's aren't the same ones
    set(mg, 18, !on);
    set(get(mg, 17), 13, like(get(get(mg, 17), 13), on ? 0 : this.lay.cols + 1));
    set(mg, 16, on ? M([[6, I(dest || 1)], [7, M([[2, I(2)], [3, I(2)], [4, A([f32node(0.5), f32node(0)])]])]])
                   : M([[6, I(0)], [7, M([[2, I(0)], [3, I(0)], [4, A([])]])]]));
    set(sec, 21, like(get(sec, 21), (on ? 2 : 1) + (info.ownIn ? 2 : 0)));
    return true;
  };
  // Path B with its own input (on) or split off path A again (off, the split before column `split`): the mirror of
  // setOwnOutput. The split goes out of use (18) with column 0 and its key 14 gets the input {5 source, 7 the gate}. src:
  // HX Edit's input_type; a new one on DSP 2 is None, as the unit makes it (fretwire protocol.md, op 46), on DSP 1 Multi.
  Preset.prototype.setOwnInput = function (dsp, on, split, src) {
    if (!this.helix || this.lay.device !== 'helix') throw new Error('that can only be changed on a Helix preset');
    var L = this.lay, info = this.splitInfo(dsp), sec = get(this.sec, dsp), sp = get(this.row(dsp)[L.split], 20);
    if (!info.used) throw new Error('DSP ' + (dsp + 1) + ' has no path B');
    if (!!on === info.ownIn) return false;
    if (!on) {
      if (!(split >= 1 && split <= L.cols && split === Math.round(split) && (!info.merged || split < info.merge))) throw new Error('the split goes before the merge');
      for (var c = 1; c < split; c++) if (!this.block(this.bPos(dsp, c)).empty) throw new Error('path B has a block in column ' + c + ': it must stay after the split');
    }
    if (src === undefined) src = dsp ? 0 : 1;
    this.dropControllers(dsp * L.n + L.split);       // the split's settings and the input's aren't the same ones
    var vals = on && src ? [false, f32node(-48), f32node(0.5)] : [];
    set(sp, 18, !on);
    set(get(sp, 15), 13, like(get(get(sp, 15), 13), on ? 0 : split));
    set(sp, 14, M([[5, I(on ? src : 0)], [7, M([[2, I(vals.length)], [3, I(vals.length)], [4, A(vals)]])]]));
    set(sec, 21, like(get(sec, 21), (info.merged ? 1 : 2) + (on ? 2 : 0)));
    return true;
  };
  // where path B goes when it has its own output (HX Edit's output_type list: 1 Multi, 5 1/4", 6 XLR, 7 Send 1/2, ...)
  Preset.prototype.outputB = function (dsp) { var i = this.splitInfo(dsp); return i.merged || !i.used ? null : plain(get(get(get(this.row(dsp)[this.lay.merge], 20), 16), 6)); };
  Preset.prototype.setOutputB = function (dsp, dest) {
    if (this.splitInfo(dsp).merged || !this.splitInfo(dsp).used) throw new Error('path B has no output of its own');
    var o = get(get(this.row(dsp)[this.lay.merge], 20), 16);
    set(o, 6, like(get(o, 6), dest));
  };
  // The split's type: model (256 A/B, 257 Y, 258 crossover, 563 dynamic) and its values in Helix.sym's order, numbers
  // as float32 and switches as booleans; the count includes bypass (as the Helix writes it).
  Preset.prototype.setSplitType = function (dsp, model, values) {
    if (!this.helix) throw new Error('only Helix presets have a split');
    var sp = get(get(this.row(dsp)[this.lay.split], 20), 15);
    var vals = values.map(function (v) { return typeof v === 'boolean' ? v : f32node(v); });
    set(sp, 7, M([[2, I(vals.length)], [3, I(vals.length)], [4, A(vals)]]));
    set(sp, 8, like(get(sp, 8), model));
    return true;
  };
  // The split's or merge's settings: {model, values} (values in Helix.sym's order; the split's last one is bypass).
  // which: 'split' (row 10, key 15) or 'merge' (row 19, key 17). Also each DSP's path A output (row 9, 20.6).
  // Their settings go by grid position like a block's (split position, merge position), so pedals and snapshots can hold them too:
  // a Line 6 Helix factory preset (3.80, 050) has the merge's B Level on EXP 2 as {.. 5: 19, 6: {28: 0, 29: 2}}. When path B has an
  // input or output of its own, that position means the input or output instead (isIo).
  Preset.prototype.routeAt = function (grid) {
    if (!this.helix || this.isIo(grid)) return null;
    var L = this.lay, i = grid % L.n; return i === L.split || i === L.merge ? { dsp: Math.floor(grid / L.n), which: i === L.split ? 'split' : 'merge' } : null;
  };
  Preset.prototype.routeNode = function (dsp, which) {
    var row = this.row(dsp); return which === 'split' ? get(get(row[this.lay.split], 20), 15) : get(get(row[this.lay.merge], 20), 17);
  };
  Preset.prototype.routing = function (dsp, which) {
    var node = this.routeNode(dsp, which);
    return { model: plain(get(node, 8)), values: (get(get(node, 7), 4) || { a: [] }).a.map(plain) };
  };
  Preset.prototype.setRouting = function (dsp, which, i, v) {
    var node = this.routeNode(dsp, which);
    var arr = get(get(node, 7), 4).a;
    if (!(i >= 0 && i < arr.length)) throw new Error('no setting ' + i);
    arr[i] = typeof arr[i] === 'boolean' ? !!v : like(arr[i], v);
  };
  Preset.prototype.outputA = function (dsp) { return plain(get(get(this.row(dsp)[this.lay.out], 20), 6)); };
  Preset.prototype.moveHx = function (from, to) {
    this.noRowsInLine();
    if (!this.isSlot(from) || !this.isSlot(to)) throw new Error('no block position ' + (this.isSlot(from) ? to : from));
    if (from === to) return false;
    if (this.block(from).empty) throw new Error('nothing to move at ' + from);
    var share = this.shareWhy(from, to); if (share) throw new Error(share);
    var self = this, L = this.lay, rf = this.pathRange(from), rt = this.pathRange(to), col = function (g) { return self.col(g); };
    if (rt.b && !rt.cols && !(rf.dsp === rt.dsp && rf.b)) {   // onto a path B not in use: start it at that column, as the Helix does
      if (!this.block(to).empty) throw new Error('nothing can be there');
      this.setPathB(rt.dsp, true, col(to)); rt = this.pathRange(to);
    }
    var inRange = function (r, g) { return r.cols && col(g) >= r.cols[0] && col(g) <= r.cols[1]; };
    if (!inRange(rt, to)) throw new Error(rt.cols ? 'path B blocks go between the split and the merge (columns ' + rt.cols[0] + ' to ' + rt.cols[1] + ')' : 'that path B isn\'t in use (no split)');
    var pos = {};
    if (rf.dsp === rt.dsp && rf.b === rt.b) {        // same path: shift the ones between
      pos = this.shiftHx(from, to);
    } else {
      if (!this.block(to).empty) throw new Error('to another path or DSP, a block goes only onto an empty position');
      pos[from] = to; pos[to] = from;
    }
    var olds = Object.keys(pos).map(Number), rows = L.n * L.dsps;
    var entries = {}; olds.forEach(function (g) { entries[g] = self.entry(g); });
    olds.forEach(function (g) { self.putEntry(pos[g], entries[g]); });
    var np = function (g) { return pos[g] !== undefined ? pos[g] : g; };
    var perm = function (arr) {
      var copy = arr.slice();
      olds.forEach(function (g) { arr[pos[g]] = copy[g]; });
    };
    var s10 = this.snapSec(), t13 = get(s10, 13);
    if (t13 && t13.t === 'arr' && t13.a.length === rows) perm(t13.a);
    get(s10, 10).a.forEach(function (snap) { var r = get(snap, 3); if (r && r.t === 'arr' && r.a.length === rows) perm(r.a); });
    var re = function (node, key) {
      var cur = get(node, key);
      if (cur && cur.t === 'int') set(node, key, like(cur, np(cur.v)));
    };
    var s3 = get(this.sec, 3), fsl = s3 && get(s3, 8);
    if (fsl && fsl.t === 'arr') fsl.a.forEach(function (sw) {
      if (sw && sw.t === 'arr') sw.a.forEach(function (e) { var d = get(e, 11); if (d) re(d, 8); });
    });
    var lists = get(this.sec, 4);
    if (lists && lists.t === 'arr') lists.a.forEach(function (list) {
      if (list && list.t === 'arr') list.a.forEach(function (e) { var d = get(e, 1); if (d) re(d, 5); });
    });
    var s6 = get(this.sec, 6); if (s6) re(s6, 98);
    if (rf.b && !(rf.dsp === rt.dsp && rt.b)) {         // the last block left path B: it ends, as on the Helix
      var left = false; for (var c2 = 1; c2 <= L.cols; c2++) if (!this.block(this.bPos(rf.dsp, c2)).empty) left = true;
      if (!left) this.setPathB(rf.dsp, false);
    }
    return pos;
  };
  // Take grid off every footswitch; a switch left with nothing becomes null, as in the unit's own presets.
  // blockOnly: leave the block's parameter switches (11.0 = 2) alone, for moving its own on/off to another switch.
  Preset.prototype.dropFootswitches = function (grid, blockOnly) {
    var s3 = get(this.sec, 3), list = s3 && get(s3, 8);
    if (!list || list.t !== 'arr') return;
    list.a = list.a.map(function (sw) {
      if (!sw || sw.t !== 'arr') return sw;
      sw.a = sw.a.filter(function (e) { var d = get(e, 11); return plain(get(d, 8)) !== grid || (blockOnly && plain(get(d, 0)) !== 1); });
      sw.a.forEach(function (e, i) { var o = get(e, 10); if (o && o.t === 'int' && o.v !== i && o.v < 7) o.v = i; });
      return sw.a.length ? sw : null;
    });
  };
  // Put block grid on footswitch fs (0-5 = the six switches, 8 = the pedal's toe switch), or take it off (fs null).
  // A block is on one switch at a time. opts: {label, led (0xRRGGBB), momentary}. Entry layout and key order as
  // the unit writes it: {10 order, 11 {0 1, 5 block name, 6 LED, 7 on, 8 grid}, 12 momentary, 14 custom label
  // ("" = the block names), 13 has a custom label, 16, 15}. Momentary and the custom label are per switch: the unit copies them to
  // every block on it (checked on the unit 2026-12-09).
  var FS_LABEL_MAX = 16;
  // The switches a block can go on. POD Go: 0-5 and 8 (the pedal's toe switch). Helix Floor: 13 entries, 0-11 =
  // FS1-FS12 and 12 = the pedal's toe switch; FS6 and FS12 (5, 11) are MODE and TAP and never hold anything, and FS1
  // and FS7 (0, 6) work as stomps only when the Helix is set to 10 stomp switches (all as read from the unit 2026-12-19).
  // HX Effects: six entries, FS1-FS6 (read from the unit 2026-12-19; which is which not yet checked on the unit).
  Preset.prototype.fsList = function () {
    if (this.lay && this.lay.device === 'hxfx') return [0, 1, 2, 3, 4, 5];
    if (this.lay && this.lay.device === 'stomp') { for (var r = [], i = 0; i < this.fsCount(); i++) r.push(i); return r; }
    return this.helix ? [0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 12] : [0, 1, 2, 3, 4, 5, 6, 7, 8];            // POD Go: 6 and 7 are FS7 and FS8, on the jack at the back
  };
  Preset.prototype.fsCount = function () {
    if (this.lay && this.lay.device === 'stomp') { var l = get(get(this.sec, 3), 8); return l && l.t === 'arr' ? l.a.length : 5; }
    return this.lay && this.lay.device === 'hxfx' ? 6 : this.helix ? 13 : 9;
  };
  Preset.prototype.setFootswitch = function (grid, fs, opts) {
    opts = opts || {};
    var s3 = get(this.sec, 3), list = s3 && get(s3, 8);
    if (!list || list.t !== 'arr' || list.a.length !== this.fsCount()) throw new Error('this preset has no footswitch table');
    if (fs !== null && this.fsList().indexOf(fs) < 0) throw new Error('footswitches are ' + this.fsList().join(', '));
    var b = this.block(grid);
    if (b.empty) throw new Error('block ' + grid + ' is empty');
    var old = this.footswitches().filter(function (x) { return x.grid === grid && x.type === 'block'; })[0];
    // 15/16: the switch's own LED colour (15 set, 16 the colour; seen on the Helix, 2026-12-19): it goes with the block
    var colour = old ? [old.colourSet, old.colour] : [false, 0];
    this.dropFootswitches(grid, true);
    if (fs === null) return;
    var clean = function (x) { return String(x).replace(/[^\x20-\x7e]/g, '').slice(0, FS_LABEL_MAX); };
    var name = clean(opts.name !== undefined ? opts.name : old ? old.name : 'Block ' + grid);
    var custom = clean(opts.custom !== undefined ? opts.custom : old ? old.custom : '');
    var sw = list.a[fs];
    if (!sw) sw = list.a[fs] = A([]);
    // momentary and the custom label belong to the switch (the unit sets them on every block on it): join it as it is
    var mom = sw.a.length ? plain(get(sw.a[0], 12)) === true : !!(opts.momentary !== undefined ? opts.momentary : old && old.momentary);
    if (sw.a.length) custom = plain(get(sw.a[0], 13)) === true ? C.cstr(plain(get(sw.a[0], 14)) || '') : '';
    if (sw.a.length) colour = [plain(get(sw.a[0], 15)) === true, plain(get(sw.a[0], 16)) || 0];
    var order = old && old.order >= 7 && !sw.a.length ? old.order : sw.a.length;   // 7: seen on lone entries, meaning unknown
    if (opts.order !== undefined) order = opts.order;
    var entry = M([[10, I(order)],
      [11, M([[0, I(1)], [5, { t: 'str', v: name + '\0', f: 0xa0 }], [6, I(opts.led !== undefined ? opts.led : old ? old.led : 0)],
              [7, b.enabled], [8, I(grid)]])],
      [12, mom], [14, { t: 'str', v: custom + '\0', f: 0xa0 }],
      [13, custom !== ''], [16, I(colour[1] || 0)], [15, colour[0] === true]]);
    sw.a.push(entry);
  };
  // Change one field of grid's footswitch entry in place: label (custom), name, momentary (whole switch), led.
  Preset.prototype.setFootswitchField = function (grid, field, value) {
    var s3 = get(this.sec, 3), list = s3 && get(s3, 8), done = false;
    if (!list || list.t !== 'arr') return false;
    var str = function (x) { return { t: 'str', v: String(x).replace(/[^\x20-\x7e]/g, '').slice(0, FS_LABEL_MAX) + '\0', f: 0xa0 }; };
    list.a.forEach(function (sw) {
      var es = sw && sw.a || [];
      es.forEach(function (e) {
        var d = get(e, 11);
        if (plain(get(d, 8)) !== grid || plain(get(d, 0)) !== 1) return;
        if (field === 'label') es.forEach(function (x) { C.set(x, 14, str(value)); C.set(x, 13, C.cstr(str(value).v) !== ''); });   // the switch's custom label ('' = block names); 13 = has one
        if (field === 'name') C.set(d, 5, str(value));            // the block's name, as the unit fills it in
        if (field === 'momentary') es.forEach(function (x) { C.set(x, 12, !!value); });
        if (field === 'led') C.set(d, 6, I(value));
        done = true;
      });
    });
    return done;
  };
  // The custom label of switch fs (every entry on it; '' = the unit shows the block names). false if it has none.
  Preset.prototype.setSwitchLabel = function (fs, label) {
    var s3 = get(this.sec, 3), list = s3 && get(s3, 8), sw = list && list.t === 'arr' ? list.a[fs] : null;
    if (!sw || !sw.a || !sw.a.length) return false;
    var v = String(label).replace(/[^\x20-\x7e]/g, '').slice(0, FS_LABEL_MAX);
    // 13 says the switch has a custom label: without it the unit keeps the name but shows the block names
    sw.a.forEach(function (x) { C.set(x, 14, { t: 'str', v: v + '\0', f: 0xa0 }); C.set(x, 13, v !== ''); });
    return true;
  };
  // Block on or off in every snapshot (a new block starts on everywhere; an empty position is "on" in presets).
  Preset.prototype.setEnabledAll = function (grid, on) {
    var n = this.snapCount();
    for (var v = 0; v < n; v++) {
      var w = this.where(v);
      if (w && w.msg !== undefined) get(this.msgSnap(w.msg), 3).a[grid].a[1] = !!on;
      else if (w) w.st.node.v[w.raw + R_BYPASS + grid] = on ? 0 : 1;
    }
  };
  // Put model def ({model, kind, values, types, trails} from blocks.js) at grid 1..10, with its default settings.
  // A block that was there keeps its on/off states; an empty position gets a block that is on in every snapshot.
  Preset.prototype.setBlock = function (grid, def) {
    if (!this.isSlot(grid)) throw new Error('no block position ' + grid);
    if (this.helix && !(def.tail >= 0)) throw new Error('that model\'s layout isn\'t known for the Helix');
    if (this.helix && !this.inPath(grid)) throw new Error(this.pathRange(grid).cols ? 'path B blocks go between the split and the merge' : 'that path B isn\'t in use (no split)');
    if (this.taken(grid)) throw new Error('that position is in use on the other path');
    var old = this.block(grid);
    // EXP 1 and 2 stay on the setting they work, as on the unit (changing a wah's model keeps it on its pedal)
    if (!old.empty) this.dropControllers(grid, function (ctrl, param) {
      return (ctrl === 1 || ctrl === 2) && param >= 0 && param < def.values.length && def.types[param] === 'float';
    });
    var vals = def.values.map(function (v, i) { return valueNode(v, def.types[i]); }), two = def.pair;
    var on = old.empty ? true : old.enabled;
    var pairs = [[24, M([[23, !!two], [25, I(def.model)], [26, I(two ? two.model : -1)]])], [9, I(def.kind)], [10, on],
                  [11, M([[2, I(vals.length)], [3, I(vals.length - (def.tail >= 0 ? def.tail : def.trails ? 1 : 0))], [4, A(vals)]])], [12, two ? valuesOf(two) : M([[2, I(0)], [3, I(0)], [4, A([])]])]];
    if (def.ir || def.kind === 19 || def.kind === 20) {   // an IR block: no key 12, and the IR's MD5 from the unit's IR list in key 27 (hxfx-ir-1.bin; POD Go: kind 15)
      var uuid = def.uuid || old.uuid;
      if (!/^[0-9a-f]{32}$/.test(uuid || '')) throw new Error('an IR block needs an IR from the unit\'s IR list');
      pairs = pairs.slice(0, 4).concat([[27, { t: 'str', v: uuid + '\0', f: 0xda }]]);
    }
    var body = M(pairs), loop = def.kind === 22;
    if (loop) body = M([[8, I(def.model)], [9, I(22)], [10, on], [7, M([[2, I(vals.length)], [3, I(vals.length)], [4, A(vals)]])]]);
    this.putEntry(grid, M([[19, I(loop ? 7 : 6)], [20, body]]));
    if (old.empty) this.setEnabledAll(grid, true);
  };
  // An IR block's IR: slot (0-based, from the unit's IR list) and its MD5 (key 27). The Index value is set to slot + 1;
  // the unit's own block (hxfx-ir-1.bin) had Index 1 with the third IR's MD5, so the MD5 is what picks the IR there.
  Preset.prototype.setIr = function (grid, slot, md5) {
    var b = this.block(grid);
    if (b.empty || (b.kind !== 19 && b.kind !== 20 && !b.uuid)) throw new Error('not an IR block');
    if (!/^[0-9a-f]{32}$/.test(md5 || '')) throw new Error('no IR checksum for that slot');
    var body = get(this.entry(grid), 20);
    var vals = get(get(body, 11), 4);
    vals.a[0] = valueNode(slot + 1, 'int');
    set(body, 27, { t: 'str', v: md5 + '\0', f: 0xda });
  };
  Preset.prototype.clearBlock = function (grid) {
    if (!this.isSlot(grid)) throw new Error('no block position ' + grid);
    if (this.block(grid).empty) return;
    this.dropControllers(grid);
    this.dropFootswitches(grid);
    this.putEntry(grid, M([[19, I(8)], [20, null]]));
    this.setEnabledAll(grid, true);
    // the last block taken off path B ends it, as moveBlock does (the unit refuses a preset whose path B is in use but
    // empty, and the app then puts the block back: owner's report on the HX Effects 23A, 2026-12-20)
    if (this.helix) {
      var L = this.lay, dsp = Math.floor(grid / L.n);
      if (grid % L.n > L.split && this.splitInfo(dsp).used) {
        var left = false; for (var c = 1; c <= L.cols; c++) if (!this.block(this.bPos(dsp, c)).empty) left = true;
        if (!left) this.setPathB(dsp, false);
      }
    }
  };

  // ---- snapshots 5 and 6 for a four-snapshot preset (the six-snapshot firmware's store, key 10.14)
  // Store: [holder, mask, 0, 0] + one raw record per mask bit (bit i = snapshot 4+i) + 0a 86 (podgo/snap6/snap6.s).
  // Snapshot 4 stays in the fourth MessagePack slot (holder 3); 5 and 6 start as copies of it, named SNAPSHOT 5/6.
  // Only snapshot-controlled knobs (floats) can be copied: switches and selectors under snapshot control are
  // stored with a type code not seen yet, so such a preset is refused rather than guessed at.
  Preset.prototype.rawFrom = function (msgIndex, name) {
    var m = plain(this.msgSnap(msgIndex)), r = new Uint8Array(REC), dv = new DataView(r.buffer);
    (m[3] || []).forEach(function (row, g) { if (g < 12) r[R_BYPASS + g] = row[1] ? 0 : 1; });
    var rows = m[2] || [];
    if (rows.length !== 64) throw new Error('snapshot ' + (msgIndex + 1) + ' has ' + rows.length + ' controller rows, not 64');
    var raw = get(this.msgSnap(msgIndex), 2).a;
    rows.forEach(function (row, j) {
      var q = R_CTRL + 7 * j, slot = row[1];
      if (slot === 64 || slot === undefined) { r[q] = 0x40; return; }
      var node = raw[j].a[2];
      if (!node || node.t !== 'f32') throw new Error('snapshot ' + (msgIndex + 1) + ' has a switch or selector under snapshot control: creating snapshots 5 and 6 for it isn\'t supported yet');
      r[q] = slot; r[q + 1] = 3; dv.setFloat32(q + 2, row[2], true); r[q + 6] = row[0] ? 1 : 0;
    });
    var list = m[1] || [];
    if (list.length !== 19) throw new Error('snapshot ' + (msgIndex + 1) + ': unexpected snapshot list');
    list.forEach(function (e, i) {
      var q = R_LIST + 9 * i; r[q] = e[0] & 255; r[q + 1] = e[1] ? 1 : 0;
      (e[2] || []).forEach(function (x, k) { if (k < 7) r[q + 2 + k] = x & 255; });
    });
    r[R_VALID] = m[0] ? 1 : 0;
    dv.setFloat32(R_TEMPO, typeof m[5] === 'number' ? m[5] : 120, true);
    r[R_COLOUR] = m[12] || 0; r[R_PEDAL] = m[11] || 0;
    name = cleanName(name);
    for (var c = 0; c < name.length; c++) r[R_NAME + c] = name.charCodeAt(c);
    return r;
  };
  // A raw record back into message-format snapshot msgIndex: the inverse of rawFrom, field by field, into the
  // existing message (its list entries keep their lengths). Only float rows exist in a raw record.
  Preset.prototype.rawInto = function (msgIndex, r) {
    var m = this.msgSnap(msgIndex), dv = new DataView(r.buffer, r.byteOffset, r.byteLength), g, j;
    var byp = get(m, 3).a;
    for (g = 0; g < 12 && g < byp.length; g++) if (byp[g] && byp[g].a) byp[g].a[1] = r[R_BYPASS + g] === 0;
    var rows = get(m, 2).a;
    if (rows.length !== 64) throw new Error('snapshot 4 has ' + rows.length + ' controller rows, not 64');
    for (j = 0; j < 64; j++) {
      var q = R_CTRL + 7 * j, row = rows[j];
      if (r[q] === 0x40) { row.a[0] = false; row.a[1] = like(row.a[1], 64); row.a[2] = null; continue; }
      if (r[q + 1] !== 3) throw new Error('snapshot 4 has a switch or selector under snapshot control: removing 5 and 6 from it isn\'t supported yet');
      row.a[0] = r[q + 6] === 1; row.a[1] = like(row.a[1], r[q]); row.a[2] = f32node(dv.getFloat32(q + 2, true));
    }
    var list = get(m, 1);
    if (list && list.a) list.a.forEach(function (e, i) {
      if (i >= 19 || !e || !e.a) return;
      var p = R_LIST + 9 * i;
      e.a[0] = like(e.a[0], r[p]); e.a[1] = r[p + 1] === 1;
      if (e.a[2] && e.a[2].a) e.a[2].a.forEach(function (x, k) { if (k < 7) e.a[2].a[k] = like(x, r[p + 2 + k]); });
    });
    C.set(m, 0, r[R_VALID] === 1);
    C.set(m, 5, like(get(m, 5), dv.getFloat32(R_TEMPO, true)));
    C.set(m, 12, like(get(m, 12), r[R_COLOUR]));
    C.set(m, 11, like(get(m, 11), r[R_PEDAL]));
    var name = '';
    for (var c = 0; c < 11 && r[R_NAME + c]; c++) name += String.fromCharCode(r[R_NAME + c]);
    C.set(m, 4, asStr(get(m, 4), name));
  };
  // Back to four snapshots: snapshot 4 goes back to the fourth message slot (if the firmware had moved it into the
  // store), 5 and 6 go, and a hybrid layout stays (its switches set to snapshot 5 or 6 become stomps).
  // -> the number of hybrid switches changed to stomps
  Preset.prototype.removeSnapshots56 = function () {
    var st = this.store();
    if (!this.hasSix()) throw new Error('this preset has no snapshots 5 and 6');
    if (this.helix) {
      var was = this.current(); get(this.snapSec(), 10).a.length = 4; if (was < 4) return 0;
      C.set(this.snapSec(), 6, like(get(this.snapSec(), 6), 3));         // 5 or 6 was playing: now 4 is, so the blocks take its settings
      var self = this, s4 = this.snapshot(3), ctl = this.controllers();
      this.blocks().forEach(function (b) { if (!b.empty) C.set(get(self.entry(b.grid), 20), 10, !!s4.blocks[b.grid]); });
      Object.keys(ctl).forEach(function (k) { var at = k.split(':').map(Number); if (ctl[k].snap) self.setParam(at[0], at[1], self.paramIn(at[0], at[1], 3), 3); });
      return 0;
    }
    var w4 = this.where(3);
    if (w4 && w4.raw !== undefined) this.rawInto(3, w4.st.node.v.slice(w4.raw, w4.raw + REC));
    var layout = st.layout ? st.layout.slice() : null, moved = 0;
    if (layout) layout = layout.map(function (v) { if (v > 4) { moved++; return 0; } return v; });
    if (layout && layout.join() === HYB_DEFAULT.join()) layout = null;
    this.writeStore(3, 0, [], layout);
    var sec = this.snapSec();
    [6, 7].forEach(function (k) {                    // 10.6: the snapshot the preset opens on (0..3 in four-snapshot presets)
      var cur = get(sec, k);
      if (cur !== undefined && cur !== null && typeof plain(cur) === 'number' && plain(cur) > 3) C.set(sec, k, like(cur, 3));
    });
    return moved;
  };
  // Snapshot v takes over, as when a pedal switches to it (for the demo's pretend pedal): the blocks' own on/off and settings become that
  // snapshot's. On a POD Go snapshots 4 to 6 take turns in the fourth place, and the other two are in the store.
  Preset.prototype.play = function (v) {
    var s = this.snapshot(v), sec = this.snapSec(), self = this; if (!s || s.missing) throw new Error('no snapshot ' + (v + 1));
    var st = this.store(), h = st && st.holder >= 3 && st.holder <= 5 ? st.holder : 3;
    if (!this.helix && v >= 3 && v !== h) {
      var all = {}; all[h] = this.rawFrom(3, this.snapshot(h).name); st.recs.forEach(function (r) { all[r.v] = st.node.v.slice(r.off, r.off + REC); });
      this.rawInto(3, all[v]); delete all[v];
      var left = Object.keys(all).map(Number).sort(); this.writeStore(v, left.reduce(function (m, x) { return m | 1 << (x - 3); }, 0), left.map(function (x) { return all[x]; }), st.layout);
    }
    C.set(sec, 6, like(get(sec, 6), this.helix ? v : Math.min(3, v)));
    var now = this.snapshot(v), ctl = this.controllers();
    this.blocks().forEach(function (b) { if (!b.empty) C.set(get(self.entry(b.grid), 20), 10, !!now.blocks[b.grid]); });
    Object.keys(ctl).forEach(function (k) { var at = k.split(':').map(Number); if (ctl[k].snap) self.setParam(at[0], at[1], self.paramIn(at[0], at[1], v), v); });
  };
  Preset.prototype.addSnapshots56 = function () {
    if (this.helix && this.lay.device !== 'hxfx') throw new Error('snapshots 5 and 6 are for the POD Go and the HX Effects');
    if (this.helix) {                                // the ones that aren't there yet: the pedal makes each on its first use, so there may be one
      this.useSnaps();
      var list = get(this.snapSec(), 10).a, s4 = list[3], made = 0;
      [4, 5].forEach(function (v) { if (list[v]) return; var c = copyNode(s4); C.set(c, 4, asStr(get(c, 4), 'SNAPSHOT ' + (v + 1))); C.set(c, 14, false); list[v] = c; made++; });
      if (!made) throw new Error('this preset already has snapshots 5 and 6');
      return;
    }
    if (this.hasSix()) throw new Error('this preset already has snapshots 5 and 6');
    var a = this.rawFrom(3, 'SNAPSHOT 5'), b = this.rawFrom(3, 'SNAPSHOT 6'), st = this.store();
    this.writeStore(3, 6, [a, b], st && st.layout);   // keeps a hybrid layout the preset already has
  };

  var api = { open: function (blob) { return new Preset(blob); }, NAME_MAX: NAME_MAX, SNAP_CTRL: SNAP_CTRL, PAIR: PAIR, FS_LABEL_MAX: FS_LABEL_MAX, SOURCES: Preset.SOURCES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGPreset = api;
})(this);
