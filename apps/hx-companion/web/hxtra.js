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
  // when they can't be put together. Their values go by the order of the preset's controllers (section 4), so that must be the same in both.
  function withBank(live, stored, C) {
    var a = C.split(live), b = C.split(stored), same = function (x, y) { x = C.encode(x); y = C.encode(y); return x.length === y.length && x.every(function (v, i) { return v === y[i]; }); };
    var n = C.get(b.sections, KEY_SNAPS);
    if (!n || n.t !== 'bin' || !parseBank(n.v) || C.get(a.sections, KEY_SNAPS) || !same(C.get(a.sections, 4), C.get(b.sections, 4))) return null;
    var v = n.v.slice(); v[5] = 0;                     // 1-3 are live in the first
    a.sections.e.push([{ t: 'int', v: KEY_SNAPS, f: null }, { t: 'bin', v: v, f: n.f }]);
    return C.build(a);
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

  var api = { KEY_SNAPS: KEY_SNAPS, KEY_COLOUR: KEY_COLOUR, REC: REC, SNAPS: SNAPS, COLOURS: COLOURS, BLOCKS: BLOCKS,
              parseBank: parseBank, withBank: withBank, buildBank: buildBank, parseColour: parseColour, knobs: knobs, block: block };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGHxtra = api;
})(typeof self !== 'undefined' ? self : this);
