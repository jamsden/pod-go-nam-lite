// Undo and redo for the open preset: copies of the whole preset, one per step. No page code here (test/history.test.js).
// Every change in the app ends in dirty(true), which calls touch(); the step is made when the change settles: when the
// mouse button is let go, or a moment after the last one (a burst of scrolling), or at once from edit(). So nothing that
// changes a preset has to know about undo.
(function (root) {
  'use strict';
  var LIMIT = 50, SETTLE = 450;

  // o.take() -> {blob, name, ...}: the preset as it is now, not tidied. o.describe(a, b, from) -> {text, grid} or null
  // (nothing a player would notice). o.changed(): the buttons need drawing.
  function make(o) {
    var un = [], re = [], cur = null, ids = 0, savedId = 0, open = false, from = null, down = false, timer = null, depth = 0, named = null, rev = 0, last = null;
    function stop() { clearTimeout(timer); timer = null; }
    function changed() { if (o.changed) o.changed(); }
    function same(a, b) {
      if (a.name !== b.name || a.blob.length !== b.blob.length) return false;
      for (var i = 0; i < a.blob.length; i++) if (a.blob[i] !== b.blob[i]) return false;
      return true;
    }
    function step(src) {
      var now = o.take(), d;
      if (same(now, cur)) return false;
      d = o.describe(cur, now, src);
      if (!d) { now.id = cur.id; cur = now; return false; }
      now.id = ++ids;
      un.push({ id: now.id, state: cur, text: (named || d.text) + (src ? ' (' + src + ')' : ''), grid: d.grid, snap: now.snap });
      if (un.length > LIMIT) un.shift();
      re = []; cur = now; last = 'edit'; changed();
      return true;
    }
    function commit() {
      stop();
      if (!open || depth || !cur) return false;
      open = false; var f = from; from = null;
      return step(f);
    }
    function sync() { stop(); open = false; from = null; if (!cur) return; var now = o.take(); now.id = cur.id; cur = now; }
    function clear() { stop(); un = []; re = []; last = null; open = false; from = null; rev++; changed(); }
    function go(back) {
      if (down) return null;                          // in the middle of a drag
      commit();
      var a = back ? un : re, b = back ? re : un, e = a.pop();
      if (!e) return null;
      b.push({ id: e.id, state: cur, text: e.text, grid: e.grid, snap: e.snap });
      cur = e.state; last = back ? 'undo' : 'redo'; rev++; changed();
      return { state: cur, text: e.text, grid: e.grid, snap: e.snap };
    }
    return {
      // another preset is open: nothing to go back to
      reset: function () { clear(); cur = o.take(); cur.id = ++ids; savedId = cur.id; },
      clear: function () { commit(); clear(); if (cur) sync(); },
      // something changed. src: who, when it wasn't this app ("on the POD Go")
      touch: function (src) {
        src = src || null;
        if (open && src !== from) commit();
        rev++; open = true; from = src; stop();
        if (!down) timer = setTimeout(commit, SETTLE);
      },
      // about to change something: what the other side (the pedal, or you) has just changed is a step of its own
      before: function (src) { if (open && from !== (src || null)) commit(); },
      flush: commit,
      pointer: function (on) { if (on) { commit(); down = true; } else { down = false; if (open) { stop(); timer = setTimeout(commit, 30); } } },
      lift: function () { if (down) this.pointer(false); },
      // several changes as one step, with a name of its own
      group: function (text, fn) { commit(); depth++; try { fn(); } finally { depth--; named = depth ? named : text; if (!depth) { commit(); named = null; } } },
      undo: function () { return go(true); }, redo: function () { return go(false); },
      // the preset was replaced by the device's own copy of it (read back after a send): same step, new bytes
      sync: sync,
      // the preset was replaced by one changed on the device: a step of its own, so an undo names it. -> true if it was
      unit: function (src) { stop(); open = false; from = null; rev++; return cur ? step(src) : false; },
      // the device refused what was sent (mark() taken before the send) and the old preset is back
      mark: function () { commit(); var m = { kind: last, id: un.length ? un[un.length - 1].id : 0, rev: rev }; last = null; return m; },
      refused: function (m) {
        var e = null, id;
        stop(); open = false;
        if (m.kind === 'edit') while (un.length && m.id && un[un.length - 1].id >= m.id) e = un.pop();
        else if (m.rev === rev && m.kind === 'undo' && re.length) { e = re.pop(); un.push({ id: e.id, state: cur, text: e.text, grid: e.grid, snap: e.snap }); }
        else if (m.rev === rev && m.kind === 'redo' && un.length) { e = un.pop(); re.push({ id: e.id, state: cur, text: e.text, grid: e.grid, snap: e.snap }); }
        else if (m.kind) { un = []; re = []; }
        id = e ? e.state.id : cur.id; cur = o.take(); cur.id = id; last = null; rev++; changed();
      },
      at: function () { commit(); return cur ? cur.id : 0; },
      saved: function (id) { commit(); savedId = id === undefined ? (cur ? cur.id : 0) : id; },
      unsaved: function () { savedId = -1; },           // it opened needing a save
      atSaved: function () { return !!cur && cur.id === savedId && !open; },
      rev: function () { return rev; },
      next: function () { return { undo: un.length ? un[un.length - 1].text : null, redo: re.length ? re[re.length - 1].text : null, undos: un.length, redos: re.length }; }
    };
  }

  // What differs between two opened presets, in words. names: {block(b), param(b, i)}, b as Preset.block() gives it.
  // null: nothing a player would notice (only which snapshot is playing, or how it is stored).
  function describe(a, b, names) {
    var sa = view(a), sb = view(b), d = [], j = function (x) { return JSON.stringify(x); }, i;
    if (j(sa.chain) !== j(sb.chain)) {
      var ka = sa.blocks.filter(Boolean), kb = sb.blocks.filter(Boolean), sort = function (l) { return l.map(function (x) { return x.model; }).sort().join(); };
      var at = null; for (i = 0; i < sb.chain.length; i++) if (sa.chain[i] !== sb.chain[i] && (at === null || sb.blocks[i])) { at = i; if (sb.blocks[i]) break; }
      var bn = sb.blocks[at], was = sa.blocks[at];
      if (sort(ka) === sort(kb)) return { text: 'move block', grid: null };
      if (kb.length > ka.length) return { text: 'add ' + (bn ? names.block(bn) : 'block'), grid: bn ? bn.grid : null };
      if (kb.length < ka.length) return { text: 'remove ' + (was ? names.block(was) : 'block'), grid: null };
      return { text: 'change block' + (bn ? ' to ' + names.block(bn) : ''), grid: bn ? bn.grid : null };
    }
    if (sa.snaps.length !== sb.snaps.length) return { text: (sb.snaps.length > sa.snaps.length ? 'add' : 'remove') + ' snapshots 5 and 6', grid: null };
    for (i = 0; i < sb.blocks.length; i++) {
      var x = sa.blocks[i], y = sb.blocks[i]; if (!y) continue;
      for (var k = 0; k < Math.max(x.vals.length, y.vals.length); k++) if (j(x.vals[k]) !== j(y.vals[k])) d.push({ b: y, i: k, grid: y.grid });
      if (x.uuid !== y.uuid) d.push({ b: y, i: 'ir', grid: y.grid });
    }
    if (d.length) {
      var one = d.every(function (e) { return e.grid === d[0].grid; });
      return { text: d.length === 1 && d[0].i !== 'ir' ? names.param(d[0].b, d[0].i) : one ? names.block(d[0].b) + ' settings' : 'several blocks\' settings', grid: one ? d[0].grid : null };
    }
    for (i = 0; i < 2; i++) {
      var g = i ? 11 : 0, p = [];
      if (sa.io && sb.io) sb.io[i].forEach(function (v, n) { if (j(v) !== j(sa.io[i][n])) p.push(n); });
      if (p.length) return { text: p.length === 1 ? names.param({ grid: g, io: true }, p[0]) : i ? 'output settings' : 'noise gate settings', grid: g };
    }
    if (sa.source !== sb.source) return { text: 'input source', grid: 0 };
    if (sa.ends && sb.ends) for (i = 0; i < sb.ends.length; i++) {      // Helix family: each path's input and output
      var eb = sb.ends[i], ea = sa.ends.find(function (x) { return x.grid === eb.grid; }), q = []; if (!ea) continue;
      if (ea.at !== eb.at) return { text: eb.out ? 'output' : 'input source', grid: eb.grid };
      eb.vals.forEach(function (v, n) { if (j(v) !== j(ea.vals[n])) q.push(n); });
      if (q.length) return { text: q.length === 1 ? names.param({ grid: eb.grid, io: true }, q[0]) : eb.out ? 'output settings' : 'noise gate settings', grid: eb.grid };
    }
    var on = [];
    sb.on.forEach(function (row, n) { if (j(row) !== j(sa.on[n])) on.push(sb.blocks[n]); });
    if (on.length) return { text: on.length === 1 && on[0] ? names.block(on[0]) + ' on/off' : 'blocks on/off', grid: on.length === 1 && on[0] ? on[0].grid : null };
    var cab2 = sb.blocks.filter(function (b, n) { return b && sa.blocks[n] && j(b.pair) !== j(sa.blocks[n].pair); })[0]; if (cab2) return { text: names.block(cab2) + ' cab 2', grid: cab2.grid };
    if (j(sa.snapNames) !== j(sb.snapNames)) return { text: 'snapshot name', grid: null };
    if (j(sa.snapCols) !== j(sb.snapCols)) return { text: 'snapshot colour', grid: null };
    if (j(sa.fs) !== j(sb.fs)) return { text: 'footswitch', grid: null };
    if (j(sa.ctl) !== j(sb.ctl)) return { text: 'SNAP or pedal control', grid: null };
    if (j(sa.hyb) !== j(sb.hyb)) return { text: 'switch layout', grid: null };
    if (j(sa.route) !== j(sb.route)) return { text: 'routing', grid: null };
    return null;
  }
  function view(pr) {
    var ctl = pr.controllers(), snaps = pr.snapshots().filter(function (s) { return !s.missing; }), slots = pr.slots();
    var valueIn = function (grid, vals, from) {
      return vals.map(function (v, i) {
        var c = ctl[grid + ':' + (i + (from || 0))];
        return c && c.snap && snaps.length ? snaps.map(function (s) { return s.values && s.values[c.slot] !== undefined ? s.values[c.slot] : v; }) : v;
      });
    };
    var blocks = slots.map(function (g) {
      var b = pr.block(g); if (b.empty) return null;
      b.vals = valueIn(g, b.values); var two = pr.second && pr.second(g); b.pair = two ? [two.model, two.values.map(function (v, i) { return valueIn(g, [v], 1000 + i)[0]; })] : null; return b;
    });
    var out = { blocks: blocks, chain: blocks.map(function (b) { return b ? b.model + '/' + b.values.length : null; }), snaps: snaps,
      on: blocks.map(function (b, n) { return b ? (snaps.length ? snaps.map(function (s) { return s.blocks ? !!s.blocks[slots[n]] : null; }) : b.enabled) : null; }),
      snapNames: snaps.map(function (s) { return s.name; }), snapCols: snaps.map(function (s) { return s.colour; }), fs: pr.helix && pr.midiSwitches ? [pr.footswitches(), pr.midiSwitches()] : pr.footswitches(), route: null, hyb: null };
    out.ctl = Object.keys(ctl).sort().map(function (k) { var c = ctl[k]; return [k, c.ctrl, c.min, c.max]; });
    var io = pr.io();
    if (!pr.helix) { out.io = [valueIn(0, io.input), valueIn(11, io.output)]; out.source = io.source + '/' + io.dest; out.hyb = pr.hybridLayout().layout; }
    else {
      out.route = [io]; out.ends = [];
      if (pr.lay.device !== 'stomp') for (var u = 0; u < pr.lay.dsps; u++) [0, pr.lay.out, pr.lay.split, pr.lay.merge].forEach(function (pos) {
        var g = u * pr.lay.n + pos; if (!pr.isIo(g)) return;     // path B's own input or output, while it has one
        var e = pr.ioAt(g); out.ends.push({ grid: g, out: pr.isOut(g), at: e.at, vals: valueIn(g, e.values) });
      });
      for (var d = 0; d < pr.lay.dsps; d++) { try { out.route.push(pr.splitInfo(d), pr.outputB(d), pr.outputA(d), pr.routing(d, 'split'), pr.routing(d, 'merge')); } catch (e) { out.route.push('none'); } }
    }
    return out;
  }

  var api = { make: make, describe: describe, LIMIT: LIMIT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGHistory = api;
})(typeof self !== 'undefined' ? self : this);
