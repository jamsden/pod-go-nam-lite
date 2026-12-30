// POD Go Edit's own preset files (.pgp, JSON): read into a preset this app can edit, and written from one.
// The format was read off POD Go Edit's exports and the same presets read back from a pedal (2026-12-25). What this app can't
// carry over is said in notes, never dropped quietly. The author, song and band in a file are not kept.
(function (root) {
  'use strict';
  var C = root.PGCodec || (typeof require === 'function' && require('./codec.js')), P = root.PGPreset || (typeof require === 'function' && require('./preset.js'));
  var FS_OK = [0, 1, 2, 3, 4, 5, 6, 7, 8], get = C.get, plain = C.plain;
  function put(map, key, v) { var old = get(map, key); C.set(map, key, typeof v === 'boolean' || typeof v !== 'number' ? v : old && old.t === 'f32' ? { t: 'f32', v: Math.fround(v) } : { t: 'int', v: Math.round(v), f: old && old.f !== undefined ? old.f : null }); }
  function isFile(bytes) { for (var i = 0; i < bytes.length && i < 64; i++) { var c = bytes[i]; if (c === 0xef || c === 0xbb || c === 0xbf || c <= 32) continue; return c === 123; } return false; }
  // files passed around online sometimes have a comma too many, which POD Go Edit reads: so does this
  function parse(bytes) {
    var t = new TextDecoder('utf-8').decode(bytes).replace(/^\ufeff/, ''), o;
    try { o = JSON.parse(t); } catch (e) { try { o = JSON.parse(t.replace(/("(?:[^"\\]|\\.)*")|,(?=\s*[}\]])/g, function (m, s) { return s || ''; })); } catch (e2) { throw new Error('This isn\'t a preset file POD Go Edit wrote, or it\'s damaged.'); } }
    if (!o || o.schema !== 'L6Preset' || !o.data || !o.data.tone || !o.data.tone.dsp0) throw new Error('This isn\'t a POD Go Edit preset file.');
    if (o.data.device !== undefined && (o.data.device < 2162695 || o.data.device > 2162696)) throw new Error('This preset is for another Line 6 device, not a POD Go.');
    return o;
  }
  // the names a block's settings have in the file, in the order the preset stores them. A cab's mic is @mic, Trails @trails
  function names(L6, def) {
    var by = {}, m = L6.models[def.symbol], e = L6.sym[def.model]; (m && m.params || []).forEach(function (p) { by[p.symbolicID] = p; });
    var n = (e ? e.parameters : []).filter(function (x) { return x !== '@bypassvolume' && (by[x] || !/^HD2_Looper/.test(def.symbol)); }); n = n.length > def.values.length ? n.slice(0, def.values.length) : n.slice();
    if (def.trails && n.length === def.values.length - 1) n.push('@trails'); if (def.kind === 15 && n.length === def.values.length - 1) n.push('@mic'); return n;
  }
  function has(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }

  // bytes: the file. base: a four-snapshot preset's bytes to build on. cat: blocks.js build(). -> {name, blob, notes}
  function read(bytes, base, L6, cat) {
    var file = parse(bytes), tone = file.data.tone, d = tone.dsp0, pr = P.open(base), notes = [], by = {}, at = {}; pr.asStored = true;   // the file says which snapshots have been used
    var note = function (t) { if (notes.indexOf(t) < 0) notes.push(t); }; cat.forEach(function (x) { by[x.symbol] = x; });
    if (tone.dsp1 && Object.keys(tone.dsp1).some(function (k) { return has(tone.dsp1[k], '@model'); })) note('a second signal path');
    pr.blocks().forEach(function (b) { if (!b.empty) pr.clearBlock(b.grid); });
    if (pr.hasSix()) pr.removeSnapshots56();
    var sec = pr.snapSec(), cur = Math.max(0, Math.min(3, (tone.global || {})['@current_snapshot'] || 0)); put(sec, 6, cur);
    Object.keys(d).forEach(function (key) {
      var b = d[key], m = /^block(\d+)$/.exec(key); if (!m || !b || !b['@model']) return;
      var grid = +m[1] + 1, sym = b['@model'], def = by[sym] || by[sym + (b['@stereo'] ? 'Stereo' : 'Mono')] || by[sym.replace(/(Mono|Stereo)$/, '')];
      if (!def && /^HD2_EQ/.test(sym)) def = by[sym.replace('HD2_EQ', 'HD2_EQ_STATIC_')];      // the same EQ, offered once
      if (!def) { note('the block ' + sym.replace(/^HD2_|(Mono|Stereo)$/g, '') + ' (not in your POD Go Edit\'s models)'); return; }
      if (!(grid >= 1 && grid <= 10)) { note('a block past the tenth place'); return; }
      var ns = names(L6, def), vals = def.values.slice();
      ns.forEach(function (n, i) { if (!has(b, n)) return; var v = b[n]; if (def.types[i] === 'bool') vals[i] = !!v; else if (isFinite(+v)) vals[i] = def.types[i] === 'int' ? Math.round(+v) : +v; });
      if (def.ir && !/^[0-9a-f]{32}$/.test(b['@uuid'] || '')) { note('the IR block (the file doesn\'t say which IR)'); return; }
      pr.setBlock(grid, Object.assign({}, def, { values: vals }, def.ir ? { uuid: b['@uuid'] } : {}));
      at[key] = { grid: grid, names: ns, types: def.types, name: L6.models[def.symbol] && L6.models[def.symbol].name || def.name };
      if (def.ir) note('IR'); C.set(get(pr.entry(grid), 20), 10, b['@enabled'] !== false);
    });
    var irs = notes.indexOf('IR'); if (irs >= 0) notes.splice(irs, 1);
    var io = function (which, grid, keys) { var x = d[which]; if (!x) return; keys.forEach(function (k, i) { if (has(x, k)) pr.setParam(grid, i, typeof x[k] === 'boolean' ? x[k] : +x[k], cur); }); at[which] = { grid: grid, names: keys, types: which === 'input' ? ['bool', 'float', 'float'] : ['float', 'float'], name: which === 'input' ? 'Input' : 'Output' }; };
    io('input', 0, ['noiseGate', 'threshold', 'decay']); io('output', 11, ['pan', 'gain']);
    if (d.input && P.SOURCES[d.input['@input']]) pr.setSource(d.input['@input']);

    // snapshots: names, colours, tempo and which blocks are on
    for (var s = 0; s < 4; s++) {
      var x = tone['snapshot' + s], msg = pr.msgSnap(s); if (!x) continue;
      put(msg, 0, x['@valid'] !== false); pr.setSnapshotName(s, x['@name'] || 'SNAPSHOT ' + (s + 1)); if (x['@ledcolor'] !== undefined) pr.setSnapshotColour(s, x['@ledcolor']);
      if (x['@tempo']) put(msg, 5, +x['@tempo']); if (x['@pedalstate']) put(msg, 11, x['@pedalstate']);
      var on = x.blocks && x.blocks.dsp0 || {}; Object.keys(at).forEach(function (k) { if (/^block/.test(k) && has(on, k)) get(msg, 3).a[at[k].grid].a[1] = on[k] !== false; });
    }
    var g5 = get(pr.sec, 5), tg = tone.global || {}; if (g5 && tg['@tempo']) put(g5, 16, +tg['@tempo']);
    if (tg['@pedalstate'] && get(get(pr.sec, 3), 7) !== undefined) put(get(pr.sec, 3), 7, tg['@pedalstate']);
    // in the current snapshot a block's own switch and its snapshot's must agree: the snapshot decides
    Object.keys(at).forEach(function (k) { if (/^block/.test(k)) pr.setBlockEnabled(at[k].grid, pr.snapshot(cur).blocks[at[k].grid], cur); });

    // settings on a pedal, a switch or the snapshots
    var ctl = tone.controller && tone.controller.dsp0 || {}, jobs = [];
    Object.keys(ctl).forEach(function (k) {
      var a = at[k]; if (!a) return;
      Object.keys(ctl[k] || {}).forEach(function (n) {
        var c = ctl[k][n], i = a.names.indexOf(n), id = c['@controller'], what = a.name + '\'s ' + n.replace(/^@/, ''); if (i < 0) { note(what + ' control'); return; }
        if (!(id >= 1 && id <= 11)) { note(what + ' on controller ' + id); return; }
        var here = pr.paramIn(a.grid, i, cur), vals = [], ons = [], sw = id >= 3 ? id !== 11 : false;
        for (var v = 0; v < 4; v++) { var q = ((((tone['snapshot' + v] || {}).controllers || {}).dsp0 || {})[k] || {})[n] || {}; vals.push(q['@value'] === undefined ? here : q['@value']); ons.push(!!q['@fs_enabled']); }
        jobs.push({ first: !sw || c['@fs_primary'] === true, what: what, go: function () {
          pr.addControl(a.grid, i, id, c['@min'], c['@max'], vals, ons, sw ? { name: c['@fs_label'] || n.replace(/^@/, ''), custom: c['@fs_customlabel'], led: c['@fs_ledcolor'], momentary: c['@fs_momentary'] } : null);
        } });
      });
    });
    var fs = tone.footswitch && tone.footswitch.dsp0 || {};
    Object.keys(fs).forEach(function (k) {
      var a = at[k], f = fs[k], n = f['@fs_index'] - 1; if (!a || !f['@fs_index']) return;
      if (FS_OK.indexOf(n) < 0) { note(a.name + ' on ' + 'footswitch ' + (n + 1)); return; }
      jobs.push({ first: f['@fs_primary'] === true, what: a.name + '\'s footswitch', go: function () {
        pr.setFootswitch(a.grid, n, { name: f['@fs_label'] || a.name, custom: f['@fs_customlabel'] || '', led: f['@fs_ledcolor'] || 0, momentary: !!f['@fs_momentary'] });
        if (f['@fs_customcolor'] !== undefined) get(get(pr.sec, 3), 8).a[n].a.forEach(function (e) { put(e, 15, true); put(e, 16, f['@fs_customcolor']); });
      } });
    });
    // what a switch shares goes on in the file's order: its first (primary) one first
    jobs.filter(function (j) { return j.first; }).concat(jobs.filter(function (j) { return !j.first; })).forEach(function (j) { try { j.go(); } catch (e) { note(j.what + ' (' + e.message + ')'); } });
    var name = String((file.data.meta || {}).name || '').replace(/[^\x20-\x7e]/g, '').slice(0, 32); pr = P.open(pr.save());   // opens again, so it's sound
    return { name: name || null, blob: pr.save(), notes: notes };
  }

  // the @type POD Go Edit gives a block: 6 the fixed EQ, 1 an amp, 2 a cab or IR, 4 the looper, 5 what has Trails or is a modulation, 0 the rest
  function typeOf(def) { return /_STATIC_/.test(def.symbol) ? 6 : /^(amp|preamp)/.test(def.group) ? 1 : /^cab/.test(def.group) || def.ir ? 2 : /Looper/.test(def.symbol) ? 4 : def.trails ? 5 : 0; }
  // blob: the preset. -> {text, notes}
  function write(blob, name, L6, cat, now) {
    var pr = P.open(blob), by = {}, notes = [], note = function (t) { if (notes.indexOf(t) < 0) notes.push(t); }; cat.forEach(function (x) { by[x.model] = x; });
    if (pr.helix) throw new Error('only a POD Go preset can be saved for POD Go Edit');
    var tone = { global: {}, dsp0: {}, dsp1: {}, controller: { dsp0: {} }, footswitch: { dsp0: {} } }, D = tone.dsp0, key = {}, io = pr.io(), cur = pr.current(), snaps = pr.snapshots().slice(0, 4);
    if (pr.hasSix()) { note('snapshots 5 and 6'); if (cur > 3) { cur = 0; } }
    D.input = { '@input': io.source, '@model': 'P34_AppDSPFlowInput', noiseGate: io.input[0], threshold: io.input[1], decay: io.input[2] };
    D.output = { '@model': 'P34_AppDSPFlowOutput', '@output': io.dest, pan: io.output[0], gain: io.output[1] };
    key[0] = { k: 'input', names: ['noiseGate', 'threshold', 'decay'] }; key[11] = { k: 'output', names: ['pan', 'gain'] };
    pr.blocks().forEach(function (b) {
      var k = 'block' + (b.grid - 1), def = b.empty ? null : by[b.model], ns; D[k] = { '@position': b.grid - 1 }; if (b.empty) return;
      if (!def || def.values.length !== b.values.length) { note('block ' + b.grid + ' (POD Go Edit doesn\'t have it)'); return; }
      ns = names(L6, def); var o = D[k]; o['@model'] = def.symbol; o['@enabled'] = b.enabled; o['@no_snapshot_bypass'] = false; o['@type'] = typeOf(def); if (def.ir) o['@uuid'] = b.uuid; if (o['@type'] === 1) o['@bypassvolume'] = 1;
      ns.forEach(function (n, i) { o[n] = pr.paramIn(b.grid, i, cur); }); key[b.grid] = { k: k, names: ns };
    });
    var C9 = pr.controllers(), snapped = []; Object.keys(C9).forEach(function (x) {
      var a = x.split(':'), q = key[a[0]], c = C9[x], n = q && q.names[+a[1]]; if (!n) return;
      (tone.controller.dsp0[q.k] = tone.controller.dsp0[q.k] || {})[n] = { '@min': c.min, '@max': c.max, '@controller': c.ctrl }; snapped.push([+a[0], +a[1], q.k, n, c.slot]);
      var f = c.ctrl > 2 && !c.snap && pr.footswitches().find(function (y) { return y.type === 'param' && y.grid === +a[0] && y.param === +a[1]; }), o = tone.controller.dsp0[q.k][n];
      if (f) { o['@fs_label'] = f.name; o['@fs_enabled'] = f.on; o['@fs_ledcolor'] = f.led; o['@fs_momentary'] = f.momentary; if (f.order === 0) o['@fs_primary'] = true; if (f.custom) o['@fs_customlabel'] = f.custom; if (f.colourSet) o['@fs_customcolor'] = f.colour; }
    });
    pr.footswitches().forEach(function (f) {
      var q = key[f.grid]; if (f.type !== 'block' || !q) return;
      var o = tone.footswitch.dsp0[q.k] = { '@fs_label': f.name, '@fs_enabled': f.on, '@fs_index': f.fs + 1, '@fs_ledcolor': f.led, '@fs_momentary': f.momentary }; if (f.order === 0 && f.fs !== 8) o['@fs_primary'] = true; if (f.custom) o['@fs_customlabel'] = f.custom; if (f.colourSet) o['@fs_customcolor'] = f.colour;
    });
    var tempo = plain(get(get(pr.sec, 5), 16)) || 120, stomp = plain(get(get(pr.sec, 3), 7)) || 2;
    tone.global = { '@model': '@global_params', '@cursor_group': 'block0', '@pedalstate': stomp, '@current_snapshot': cur, '@tempo': tempo };
    for (var s = 0; s < 4; s++) {
      var m = snaps[s].raw ? null : pr.msgSnap(s), sn = snaps[s], on = {}, cv = {}; for (var g = 1; g <= 10; g++) on['block' + (g - 1)] = sn.blocks[g] !== false;
      snapped.forEach(function (x) { var r = snaps[s].raw ? null : pr.controlOn(x[4], s); (cv[x[2]] = cv[x[2]] || {})[x[3]] = { '@fs_enabled': !!(r && r.on), '@value': r ? r.value : pr.paramIn(x[0], x[1], s) }; });
      tone['snapshot' + s] = { '@name': sn.name, '@tempo': m && plain(get(m, 5)) || tempo, '@valid': sn.valid, '@pedalstate': m && plain(get(m, 11)) || stomp, '@ledcolor': sn.colour, blocks: { dsp0: on }, controllers: { dsp0: cv } };
    }
    var fw = plain(get(get(pr.sec, 7), 35)); fw = fw > 0 ? fw : 38797312;
    return { notes: notes, text: JSON.stringify({ data: { meta: { name: name || 'Preset', application: 'POD Go Edit', build_sha: 'v2.01-19-g6e98447', modifieddate: Math.round((now || Date.now()) / 1000), appversion: 38797312 },
      device: io.source === 2 || io.source === 3 ? 2162696 : 2162695, tone: tone, device_version: fw }, meta: { original: 0, pbn: 0, premium: 0 }, schema: 'L6Preset', version: 6 }, null, 1) };
  }
  var api = { isFile: isFile, parse: parse, read: read, write: write };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGPgp = api;
})(typeof self !== 'undefined' ? self : this);
