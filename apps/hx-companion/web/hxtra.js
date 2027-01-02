// What HXtra (github.com/wisemandenny/hxtra, custom HX Stomp firmware) adds to a preset: two sections after the stock ones, four blocks,
// knobs on some stock blocks, and a second row of blocks that can run in series. Only reading and keeping them; see ../docs/hxtra-design.md.
// The layouts are from HXtra's own source and notes; the knobs were read from a build of its `next` branch, fe9f0a7, next to stock 3.80.
(function (root) {
  'use strict';
  var KEY_SNAPS = 0x64, KEY_COLOUR = 0x65;
  // Section 0x64: "HX6B", version 1, the bank playing when it was saved (1: snapshots 4-6), two spare bytes, then the three snapshots as the
  // pedal has them in memory. 11 footswitch rows, as
  // 3.80 writes in the preset itself; one saved by older firmware, or the sample in demo.js, has 13 there, the last two unused.
  var REC = { size: 0x260, rows: 0x28, fs: 0x1e8, nfs: 11, grid: 20, used: 0x24b, named: 0x24c, tempo: 0x250, colour: 0x254, name: 0x255 };
  var HEAD = 8, SNAPS = 3;
  var COLOURS = ['Red', 'Dark Orange', 'Light Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Violet', 'Pink', 'White'];
  function is(b, s) { for (var i = 0; i < s.length; i++) if (b[i] !== s.charCodeAt(i)) return false; return true; }

  // -> {live: saved while 4-6 played, recs: [three records]}, or null for anything but the one form known here
  function parseBank(b) {
    if (!(b instanceof Uint8Array) || b.length !== HEAD + SNAPS * REC.size || !is(b, 'HX6B') || b[4] !== 1) return null;
    var recs = []; for (var i = 0; i < SNAPS; i++) recs.push(b.slice(HEAD + i * REC.size, HEAD + (i + 1) * REC.size));
    return { live: b[5] === 1, recs: recs };
  }
  // the section again, from the one that was read: bytes nobody here knows stay as they were
  function buildBank(orig, live, recs) {
    var b = orig.slice(); if ((orig[5] === 1) !== !!live) b[5] = live ? 1 : 0;
    recs.forEach(function (r, i) { b.set(r, HEAD + i * REC.size); });
    return b;
  }
  // The preset as it plays, which never comes with snapshots 4-6, and the same preset as stored: -> the first with the second's 4-6, or null
  // when they can't be put together. Their values go by the number each controller has in section 4, so those must be the same in both; the
  // order they come in isn't (an HX Stomp has them the other way round in the preset as it plays).
  function withBank(live, stored, C) {
    var a = C.split(live), b = C.split(stored), who = function (x) { return !x || !x.a ? null : JSON.stringify(x.a.map(function (of) { return (of && of.a || []).map(function (e) { var w = C.get(e, 1), at = C.get(w, 6); return [C.plain(C.get(e, 0)), C.plain(C.get(w, 5))].concat(at && at.e ? [C.plain(C.get(at, 28)), C.plain(C.get(at, 29))] : []).join(':'); }).sort(); })); };
    var n = C.get(b.sections, KEY_SNAPS);
    if (!n || n.t !== 'bin' || !parseBank(n.v) || C.get(a.sections, KEY_SNAPS) || who(C.get(a.sections, 4)) === null || who(C.get(a.sections, 4)) !== who(C.get(b.sections, 4))) return null;
    var v = n.v.slice(); v[5] = 0;                     // 1-3 are live in the first
    a.sections.e.push([{ t: 'int', v: KEY_SNAPS, f: null }, { t: 'bin', v: v, f: n.f }]);
    return C.build(a);
  }
  // The preset with snapshots 4-6 as HXtra will make them when one is first gone to: copies of 1-3, without their names and colours (seen on
  // an HX Stomp, 2027-01-01). Marked unused, as they aren't there yet: Preset.ownBank is for when they are. null: it has some already, or can't
  function withDefaults(blob, P, C) {
    var s = C.split(blob), p = P.open(blob.slice()), list = C.get(p.snapSec(), 10), v = new Uint8Array(HEAD + SNAPS * REC.size); v.set([0x48, 0x58, 0x36, 0x42, 1]);
    if (C.get(s.sections, KEY_SNAPS) || !p.lay || p.lay.device !== 'stomp' || !list || !list.a || list.a.length !== SNAPS) return null;
    for (var i = 0; i < SNAPS; i++) {
      var r = p.toRaw(list.a[i], REC); r[REC.used] = r[REC.named] = r[REC.colour] = 0; r.fill(0, REC.name); ('SNAPSHOT ' + (i + 4)).split('').forEach(function (c, k) { r[REC.name + k] = c.charCodeAt(0); });
      v.set(r, HEAD + i * REC.size);
    }
    s.sections.e.push([{ t: 'int', v: KEY_SNAPS, f: null }, { t: 'bin', v: v, f: 0xc5 }]);
    var out = C.build(s); return P.open(out).bank ? out : null;
  }
  // for a file: without 4-6 when none of them was ever used, named or coloured
  function dropIdle(blob, C) {
    var s = C.split(blob), n = C.get(s.sections, KEY_SNAPS), b = n && n.t === 'bin' && parseBank(n.v);
    if (!b || !b.recs.every(function (r) { return !r[REC.used] && !r[REC.named] && !r[REC.colour]; }) || b.live) return blob;
    s.sections.e = s.sections.e.filter(function (kv) { return kv[0].v !== KEY_SNAPS; }); return C.build(s);
  }
  // the preset's LED colour: its name, or null
  function parseColour(b) { return b instanceof Uint8Array && b.length === 5 && is(b, 'HXPC') && COLOURS[b[4] - 1] || null; }

  // ---- blocks and knobs
  function p(name, min, max, def, more) { return Object.assign({ name: name, symbolicID: 'hxtra:' + name, min: min, max: max, default: def }, more || {}); }
  function onOff(name, def) { return p(name, 0, 1, def, { labels: ['Off', 'On'] }); }
  function upTo(a, b) { var r = []; for (var i = a; i <= b; i++) r.push(String(i)); return r; }
  // valueType 1: a whole number is shown with its unit too
  var DB = { displayType: 'volume', valueType: 1 }, SEC = { displayType: 'time_sec', valueType: 1 }, HZ = { displayType: 'hz', valueType: 1 }, PC = { displayType: 'percent', valueType: 1 };
  var NOTES = ['1/1', '1/2 Dotted', '1/2', '1/2 Triplet', '1/4 Dotted', '1/4', '1/4 Triplet', '1/8 Dotted', '1/8', '1/8 Triplet', '1/16 Dotted', '1/16', '1/16 Triplet',
    '1/32 Dotted', '1/32', '1/32 Triplet', '1/64 Dotted', '1/64', '1/64 Triplet'];
  // by the number a preset stores. HX Edit's own list has other things under these numbers, none of them a block
  var BLOCKS = {
    181: { name: 'Metronome', group: 'volumepan', params: [p('Time', 0, 8, 0.5, SEC), p('Level', -60, 6, -14, DB), p('Accent', 1, 12, 1, { labels: ['Off'].concat(upTo(2, 12)) }), onOff('Thru', true),
      p('Note', 1, 19, 6, { labels: NOTES }), onOff('Tempo Sync', true)] },
    380: { name: 'MIDI', group: 'modulation', params: [p('Chan', 0, 16, 1, { labels: ['All'].concat(upTo(1, 16)) }), p('Type', 0, 1, 0, { labels: ['CC', 'PC'] }), p('Num', 0, 127, 0), p('On', 0, 127, 127), p('Off', 0, 127, 0)] },
    381: { name: 'Phones', group: 'sendreturn', params: [p('Level', -60, 6, 0, DB), p('Dry Thru', -60, 6, 0, DB)] },
    382: { name: 'Hold Sustain', group: 'pitch-synth', params: [p('Attack', 0.01, 4, 0.1, SEC), p('Release', 0.05, 10, 0.5, SEC), p('FX Level', -60, 6, -6, DB), p('Dry Level', -60, 6, 0, DB), onOff('Hold', false)] }
  };
  var METER = [p('Mtr Position', 0, 4, 0, { labels: ['Middle', 'Top', 'Left', 'Bottom', 'Right'] }), p('Mtr Direction', 0, 1, 0, { labels: ['Normal', 'Reverse'] }), p('Mtr Size', 0, 4, 0, { labels: ['Off', 'S', 'M', 'L', 'XL'] })];
  var GATE = [onOff('Gate', false), p('Threshold', -96, 0, -48, DB), p('Decay', 0.01, 1, 0.1, SEC)];
  var SIDE = [onOff('Input Sidechain', false)];
  function dist(symbol) {
    return [p('Frequency', 19.9, 1000, 19.9, HZ), p(symbol === 'HD2_DistPillarsMono' ? 'Crossover' : 'Mode', 0, 1, 0, { labels: ['Full', 'Xover'] }),
      p(/Megaphone|Bitcrusher/.test(symbol) ? 'Blend' : 'Mix', 0, 1, 1, PC)].slice(0, symbol === 'HD2_DistObsidian7000Mono' ? 2 : 3);
  }
  // the knobs HXtra adds to a stock model: they follow the model's own, and come before Trails
  function added(symbol) {
    if (/^HD2_Compressor(DeluxeComp|LAStudioComp|KinkyComp|OptoComp|RochesterComp|RedSqueeze)(Mono|Stereo)$/.test(symbol)) return METER;
    if (/^HD2_(FXLoop|Return)(Mono|Stereo)[1-4]/.test(symbol)) return GATE;
    if (/^HD2_GateNoiseGate(Mono|Stereo)$/.test(symbol)) return SIDE;
    if (/^(HD2_Dist\w+Mono|HD2_DM4\w+|KillerZ|Line6BronzeMaster)$/.test(symbol)) return dist(symbol);
    return null;
  }
  // stock: how many settings the model has on stock firmware; own: how many this block stores, Trails aside
  function knobs(symbol, stock, own) { var a = own > stock ? added(symbol) : null; return a && own === stock + a.length ? a : null; }
  function block(model, n) { var b = BLOCKS[model]; return b && b.params.length === n ? b : null; }

  // What the app may do with the firmware that is connected: the one place that says so, for when HXtra gets more (../docs/hxtra-design.md, F1-F3).
  // bank: its answer to 0x65 (null: not HXtra, or one without it). edits: single edits are open (podgo-usb.js allowEdits)
  function can(bank, edits) {
    var b = !!bank, e = b && !!edits;
    return { snaps: b,                                 // show and switch all six
             knobs: e, onoff: e,                       // one setting, or one block on or off, in the snapshot playing
             blockRead: e,                             // ask each block what it is set to, which is how 4-6 are seen while they play
             names: e,                                 // a snapshot's name and colour
             save: e,                                  // with the pedal's own save (0x46), which writes all six as it has them
             readAll: false,                           // F2: all of 4-6 as they are now, without playing them
             assign: e,                                // footswitches, their labels and the hold footswitches: the whole preset, while 1-3 play
             whole: false };                           // whole presets: docs/hxtra-plan.md, 4d
  }

  // ---- labels for the hold footswitches. The pedal has no place for them, so the app keeps them, by slot and name: {'0:5': {name, labels}}.
  // at: {list, slot, name}. A preset found in another slot than its labels were kept for has them still, if only one of that name has any
  function cleanLabels(l) { var o = []; for (var i = 0; i < 5; i++) o.push(String((Array.isArray(l) && typeof l[i] === 'string' && l[i]) || '').replace(/[^\x20-\x7e]/g, '').slice(0, 16)); return o; }
  function holdFind(store, at) {
    var name = String(at.name).trim(), e = store[at.list + ':' + at.slot]; if (e && e.name === name) return cleanLabels(e.labels);
    var by = name === 'New Preset' ? [] : Object.keys(store).filter(function (k) { return store[k] && store[k].name === name; }); return cleanLabels(by.length === 1 ? store[by[0]].labels : null);
  }
  function holdPut(store, at, labels) { var l = cleanLabels(labels), o = Object.assign({}, store); o[at.list + ':' + at.slot] = { name: String(at.name).trim(), labels: l }; return o; }      // (empty ones too: cleared, not unknown)

  var api = { cleanLabels: cleanLabels, holdFind: holdFind, holdPut: holdPut, withDefaults: withDefaults, dropIdle: dropIdle, can: can, KEY_SNAPS: KEY_SNAPS, KEY_COLOUR: KEY_COLOUR, REC: REC, SNAPS: SNAPS, COLOURS: COLOURS, BLOCKS: BLOCKS,
              parseBank: parseBank, withBank: withBank, buildBank: buildBank, parseColour: parseColour, knobs: knobs, block: block };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGHxtra = api;
})(typeof self !== 'undefined' ? self : this);
