// Edits to an HX Stomp with HXtra go out one setting or one block's on/off at a time: never the whole preset, which has snapshots 4-6 to lose (but for
// footswitches, which have no other way: live.js sendSwitches).
// This works out which ones turn the preset the pedal has (held) into the one on screen (now), and proves it: made to a copy of held, they
// must give now byte for byte, but for what the pedal sets by itself (follow). Anything else (a block added, a name, another snapshot's values) has no such form, and isn't sent.
(function (root) {
  'use strict';
  var C = typeof require === 'function' ? require('./codec.js') : root.PGCodec;
  var X = typeof require === 'function' ? require('./hxtra.js') : root.PGHxtra;
  var PAIR = 1000;                                     // a dual cab's second cab: its settings count from here up, as in preset.js
  function bytes(pr) { return pr.raw(); }
  function same(a, b) { a = bytes(a); b = bytes(b); if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
  // What the pedal keeps in step by itself when something is changed (seen on an HX Stomp, 2027-01-01), so it says nothing of an edit made here:
  // a footswitch's light, which follows its block (lit, and then the colour it shows), and the value of a knob on a pedal or switch, which it
  // copies into the snapshot playing too. They are taken from the other preset before the two are compared. A light's colour changed
  // here leaves lit as it was, so that still counts.
  function plain(x) { return x && typeof x === 'object' && 'v' in x ? x.v : x; }
  function follow(pr, other, snap) {
    var a = C.get(C.get(pr.sec, 3), 8), b = C.get(C.get(other.sec, 3), 8);
    (a && a.a || []).forEach(function (sw, fs) {
      var so = b && b.a && b.a[fs]; if (!sw || !so || !sw.a || !so.a || sw.a.length !== so.a.length) return;
      sw.a.forEach(function (e, i) { var x = C.get(e, 11), y = C.get(so.a[i], 11); if (!x || !y || C.get(x, 7) === C.get(y, 7)) return; [6, 7].forEach(function (k) { C.set(x, k, C.get(y, k)); }); });
    });
    var ctl = pr.controllers(), own = {}; Object.keys(ctl).forEach(function (k) { if (!ctl[k].snap) own[ctl[k].slot] = 1; });
    Object.keys(ctl).forEach(function (k) { if (ctl[k].snap) delete own[ctl[k].slot]; });
    pr.snapshots().forEach(function (s) {
      var w = pr.where(s.index), o = other.where(s.index); if (s.missing || !w || !o || w.msg === undefined || o.msg === undefined) return;
      var m = pr.msgSnap(w.msg), n = other.msgSnap(o.msg);
      // one never used here: the pedal plays the sound before it whatever it holds, so what it holds says nothing, nor that it has been used since
      if (s.index === snap || C.get(m, 0) === false) (s.index === snap ? [0] : [0, 1, 2, 3, 5]).forEach(function (k) { var z = C.get(n, k); if (z !== undefined && C.get(m, k) !== undefined) C.set(m, k, z); });
      var x = C.get(m, 2), y = C.get(n, 2); if (!x || !y || x.a.length !== y.a.length) return;
      x.a.forEach(function (row, i) { var r = y.a[i]; if (row.a && r.a && own[plain(row.a[1])] && plain(row.a[1]) === plain(r.a[1])) row.a[2] = r.a[2]; });
    });
    return pr;
  }
  // on and off in the snapshots are true and false in some presets, 1 and 0 in others; and a block's own switch and values can lag behind
  // the snapshot playing, which is what sounds
  function tidy(pr, snap) {
    if (pr.current() === snap && !pr.snapshot(snap).missing) pr.play(snap);
    (((C.get(pr.sec, 4) || {}).a) || []).forEach(function (of) { if (of && of.a) of.a.sort(function (x, y) { return plain(C.get(x, 0)) - plain(C.get(y, 0)); }); });      // the order the controllers come in says nothing
    pr.snapshots().forEach(function (s) { var w = pr.where(s.index), r = !s.missing && w && w.msg !== undefined && C.get(pr.msgSnap(w.msg), 3); (r && r.a || []).forEach(function (x) { if (x.a) x.a[1] = !!plain(x.a[1]); }); });
    return pr;
  }
  // b is a, but for what the pedal sets by itself. snap: the snapshot playing
  function alike(P, a, b, snap) { if (same(a, b)) return true; var x = tidy(P.open(a.raw()), snap); return same(x, follow(tidy(P.open(b.raw()), snap), x, snap)); }
  // snap: the snapshot playing. -> {onoff: [[grid, on]], params: [[grid, index, value, type]], names: [[snapshot, name]], colours: [[snapshot, colour]]}, or null when that isn't all there is to it
  function plan(P, held, now, snap) {
    var out = { onoff: [], params: [], names: [], colours: [] }, a = P.open(held.raw());
    try {
      var sa = a.snapshot(snap), sb = now.snapshot(snap); if (!sa || !sb || sa.missing || sb.missing) return null;
      var each = function (grid, n, types, from) {
        for (var k = 0; k < n; k++) { var v = now.paramIn(grid, from + k, snap); if (v !== a.paramIn(grid, from + k, snap)) out.params.push([grid, from + k, v, types ? types[k] : typeof v === 'boolean' ? 'bool' : 'float']); }
      };
      now.blocks().forEach(function (b) {
        var was = a.block(b.grid); if (b.empty || was.empty || was.model !== b.model || was.values.length !== b.values.length) return;
        if (!!sa.blocks[b.grid] !== !!sb.blocks[b.grid]) out.onoff.push([b.grid, !!sb.blocks[b.grid]]);
        each(b.grid, b.values.length, b.types, 0);
        var two = now.second(b.grid), had = a.second(b.grid); if (two && had && two.values.length === had.values.length) each(b.grid, two.values.length, two.types, PAIR);
      });
      for (var g = 0; g < now.lay.n * now.lay.dsps; g++) if (g % now.lay.n !== now.lay.split && g % now.lay.n !== now.lay.merge && now.isIo(g) && a.isIo(g)) each   // path B's own ends only go with a whole preset
       (g, Math.min(now.ioAt(g).values.length, a.ioAt(g).values.length), null, 0);
      var had = a.snapshots(); now.snapshots().forEach(function (s, i) {
        if (s.missing || !had[i] || had[i].missing) return;
        if (s.name !== had[i].name && s.name) out.names.push([i, s.name]);
        if ((s.colour || 0) !== (had[i].colour || 0)) out.colours.push([i, s.colour || 0]);
      });
      apply(a, out, snap);
      return alike(P, a, now, snap) ? out : null;
    } catch (e) { return null; }
  }
  function apply(pr, p, snap) {
    p.onoff.forEach(function (x) { pr.setBlockEnabled(x[0], x[1], snap); });
    p.params.forEach(function (x) { pr.setParam(x[0], x[1], x[2], snap); });
    (p.names || []).forEach(function (x) { pr.setSnapshotName(x[0], x[1]); });
    (p.colours || []).forEach(function (x) { pr.setSnapshotColour(x[0], x[1]); });
  }
  // The names and colours the pedal says its six have (podgo-usb.js snapBanks), put on a preset: those of 4-6 are only in the saved one otherwise
  function label(pr, b) {
    pr.snapshots().forEach(function (s, i) {
      if (s.missing) return;
      var n = b.names && b.names[i], c = b.colours && b.colours[i], w = pr.where(i), m = w && w.msg !== undefined && pr.msgSnap(w.msg);
      if (n && n !== s.name) pr.setSnapshotName(i, n);
      else if (n === '' && m && plain(C.get(m, 14)) === true) { pr.setSnapshotName(i, 'SNAPSHOT ' + (i + 1)); C.set(m, 14, false); }
      if (typeof c === 'number' && c !== (s.colour || 0)) pr.setSnapshotColour(i, c);
    });
    return pr;
  }
  // what was saved against what it should be: the snapshots (1-6) that differ in a switch, a value, their name or colour. Unused ones hold nothing
  function differs(P, saved, want) {
    var a = P.open(saved.raw()), b = P.open(want.raw()), chain = function (p) { return p.blocks().map(function (x) { return x.empty ? '-' : x.model; }).join(); };
    if (chain(a) !== chain(b)) return [1, 2, 3, 4, 5, 6];
    var out = [];
    b.snapshots().forEach(function (s, v) {
      var t = a.snapshots()[v], w = b.where(v); if (s.missing || (w && w.msg !== undefined && C.get(b.msgSnap(w.msg), 0) === false && s.name === (t && t.name))) return;
      if (!t || t.missing || t.name !== s.name || (t.colour || 0) !== (s.colour || 0)) { out.push(v + 1); return; }
      if (b.blocks().some(function (x) { return !x.empty && (!!s.blocks[x.grid] !== !!t.blocks[x.grid] || x.values.some(function (q, k) { return a.paramIn(x.grid, k, v) !== b.paramIn(x.grid, k, v); })); })) out.push(v + 1);
    });
    return out;
  }
  // ---- what the footswitches do, and their labels. That can't be told to the pedal one by one: the whole preset goes (live.js sendSwitches)
  function bare(P, pr) {                                // a copy without any of it, the value rows in the order of their numbers
    var p = P.open(pr.raw()), l = C.get(C.get(p.sec, 3), 8), c = C.get(p.sec, 4), mine = [];
    if (l && l.a) l.a = l.a.map(function () { return null; });
    if (c && c.a) { (c.a[8] && c.a[8].a || []).forEach(function (e) { mine.push(plain(C.get(e, 0))); }); while (c.a.length <= 8) c.a.push(null); c.a[8] = null; }
    p.freeRows(mine.concat(p.orphanSlots())); C.set(p.snapSec(), 8, { t: 'int', v: 0, f: null });
    p.snapshots().forEach(function (s) { var w = p.where(s.index), r = w && w.msg !== undefined && C.get(p.msgSnap(w.msg), 2); if (!r || !r.a) return; r.a.forEach(function (x) { if (plain(x.a[1]) === 64) { x.a[0] = false; x.a[2] = null; } }); r.a.sort(function (x, y) { return plain(x.a[1]) - plain(y.a[1]); }); });      // (what a free row holds says nothing)
    var out = C.split(p.raw()), b6 = C.get(out.sections, X.KEY_SNAPS);                     // the same in 4-6, as the pedal keeps them
    if (b6 && X.parseBank(b6.v)) for (var k = 0; k < X.SNAPS; k++) for (var j = 0; j < 64; j++) { var q = 8 + k * X.REC.size + X.REC.rows + 7 * j; if (b6.v[q] === 64) b6.v.fill(0, q + 1, q + 7); }
    return P.open(C.build(out));
  }
  // now is held, but for its footswitches, their labels and what is on a MIDI CC
  function onlySwitches(P, held, now, snap) { try { return alike(P, bare(P, held), bare(P, now), snap); } catch (e) { return false; } }
  // what is wrong with the footswitches in it, or null. Two things on one switch with the same place froze an HX Stomp as it loaded them (HXtra's notes)
  function badSwitches(pr) {
    var n = pr.fsCount(), at = {}, bad = null, count = {};
    pr.footswitches().forEach(function (f) {
      var k = f.fs + ':' + f.order; count[f.fs] = (count[f.fs] || 0) + 1;
      if (f.fs >= n || !(f.order >= 0 && f.order <= 7) || at[k] || count[f.fs] > 8) bad = bad || 'FS' + (f.fs + 1) + (count[f.fs] > 8 ? ' has more than eight things on it' : ' has two things in one place'); at[k] = 1;
      if (f.type !== 'other' && !pr.isIo(f.grid) && pr.block(f.grid).empty) bad = bad || 'FS' + (f.fs + 1) + ' has a block that isn\'t there';
    });
    pr.midiSwitches().forEach(function (m) { if (!pr.isIo(m.grid) && pr.block(m.grid).empty) bad = bad || 'CC ' + m.cc + ' has a block that isn\'t there'; });
    return bad || (pr.slotsOutOfStep() ? 'its controllers are out of step' : null);
  }
  // the footswitches (1 up) and CCs on which two presets differ: what is on them, or a label. The order within one says nothing
  function switchesDiffer(a, b) {
    var of = function (p) {
      var o = {}, add = function (k, x) { (o[k] = o[k] || []).push(JSON.stringify(x)); };
      p.footswitches().forEach(function (f) { add('FS' + (f.fs + 1), [f.type, f.type === 'other' ? null : f.grid, f.param, f.custom, f.momentary]); });
      p.midiSwitches().forEach(function (m) { add('CC ' + m.cc, [m.type, m.grid, m.param, m.min, m.max]); }); return o;
    }, x = of(a), y = of(b), s = function (l) { return (l || []).sort().join(); };
    return Object.keys(Object.assign({}, x, y)).filter(function (k) { return s(x[k]) !== s(y[k]); }).sort();
  }
  // A stored preset made to show what the pedal plays now. infos: the pedal's answer for each block (podgo-usb.js slotInfo). Only what
  // was saved can be read of snapshots 4-6, but each block can be asked what it is set to while one of them plays.
  // -> the preset, or null when its blocks aren't the stored ones
  function overlay(P, stored, infos, snap) {
    var pr = P.open(stored), ok = true;
    if (!pr.snapshot(snap) || pr.snapshot(snap).missing) return null;
    if (pr.current() !== snap) pr.play(snap);
    pr.blocks().forEach(function (b) {
      if (b.empty) return;
      var i = infos[b.grid];
      if (!i || i.model !== b.model || i.values.length !== b.values.length || typeof i.on !== 'boolean') { ok = false; return; }
      if (b.enabled !== i.on || !!pr.snapshot(snap).blocks[b.grid] !== i.on) pr.setBlockEnabled(b.grid, i.on, snap);
      i.values.forEach(function (v, k) { if (v !== pr.paramIn(b.grid, k, snap)) pr.setParam(b.grid, k, v, snap); });
      var two = pr.second(b.grid);
      if (two && i.second && i.second.length === two.values.length) i.second.forEach(function (v, k) { if (v !== pr.paramIn(b.grid, PAIR + k, snap)) pr.setParam(b.grid, PAIR + k, v, snap); });
    });
    return ok ? pr : null;
  }
  var api = { label: label, onlySwitches: onlySwitches, badSwitches: badSwitches, switchesDiffer: switchesDiffer, differs: differs, alike: alike, plan: plan, apply: apply, overlay: overlay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGEdits = api;
})(typeof self !== 'undefined' ? self : this);
