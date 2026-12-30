// The gear, as data. Add a pedal by adding an entry: slabs (what it is made of), parts, controls, printing and how it wears.
// x and y are from the top left corner of the enclosure. Names are the app's own model names.
(function (root) {
  'use strict';
  function row(xs, ids, c) { return ids.map(function (id, i) { return Object.assign({ id: id, x: xs[i] }, c, c.vs ? { v: c.vs[i] } : {}); }); }
  function even(n, w, pad) { var a = []; for (var i = 0; i < n; i++) a.push(pad + (w - 2 * pad) * (i + 0.5) / n); return a; }   // equal columns
  function screws(xs, ys, z, r) { var a = []; xs.forEach(function (x, i) { ys.forEach(function (y, j) { a.push({ kind: 'screw', x: x, y: y, r: r || 1.9, z: z, a: 0.4 + i * 1.1 + j * 0.7 }); }); }); return a; }
  function rr(x, y, w, h, r) { return 'M' + (x + r) + ' ' + y + 'H' + (x + w - r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'V' + (y + h - r) + 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + r + 'H' + (x + r) + 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + -r + 'V' + (y + r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + -r + 'Z'; }
  var G = {};

  G.scream808 = { look: 'worn', name: 'Scream 808', model: 'HD2_DistScream808', w: 78, h: 128, top: 17, seed: 3,
    slabs: [{ box: [0, 0, 78, 128], r: 6, z: 17, edge: 3.2, col: '#15794a', gloss: 0.86, step: [50, 3.6, 2.6], print: true }],
    labels: { color: '#f3efdf', size: 4.3, gap: 1.5, col: 23.5, values: true },
    controls: row(even(3, 78, 2), ['Gain', 'Tone', 'Level'], { y: 22, r: 9, z: 13.4, knob: 'scallop', vs: [0.62, 0.45, 0.7] }),
    print: [{ d: rr(6.5, 57.5, 65, 63.5, 4), line: '#f3efdf', w: 0.7 }, { d: 'M6.5 81.5H71.5', line: '#f3efdf', w: 0.7 }, { t: 'Scream', x: 12, y: 69.5, size: 7.6, weight: 1.4, wide: 0.86, slant: 0.16, align: 'left', max: 32.5, color: '#f3efdf' }, { t: '808', x: 66, y: 69.5, size: 7.6, weight: 1.4, wide: 0.86, slant: 0.16, align: 'right', color: '#ffd23f' }],
    parts: [{ kind: 'led', x: 39, y: 5.6, r: 2.3, z: 13.2 }, { kind: 'button', x: 39, y: 101, r: 11.5, z: 17, sz: [1.32, 1.0] }, { kind: 'sidejack', x: 77, y: 66, r: 5, z: 6, sz: [1, 1] }, { kind: 'sidejack', x: 1, y: 66, r: 5, z: 6, a: 0, sz: [-1, 1] }],
    wear: { chips: 0.75, scratches: 0.6, grime: 0.45, fade: 0.55, metal: 0.55, under: '#9b9d9e', names: [{ ids: ['Gain', 'Tone', 'Level'], room: 23, fin: 'masking', col: '#cbb67c', turn: -0.7 }] } };

  G.bighorn = { look: 'worn', name: 'Bighorn Fuzz', model: 'HD2_DistRamsHead', w: 118, h: 158, top: 16, seed: 11,
    slabs: [{ box: [0, 0, 118, 158], r: 1.6, z: 16, edge: 1.2, fin: 'brushed', col: '#c9c6bd', print: true }],
    labels: { color: '#17130f', size: 5.4, gap: 1.42, col: 34, values: true, weight: 1.35 },
    controls: row(even(3, 118, 6), ['Sustain', 'Tone', 'Level'], { y: 27, r: 12.5, knob: 'wing', vs: [0.72, 0.4, 0.6] }),
    art: function (c) {                                 // our own mark: two curled horns of stripes
      [[59, 1], [59, -1]].forEach(function (m) { ['#7d1f1c', '#c2512a', '#e0a03a'].forEach(function (col, k) { c.save(); c.translate(m[0], 88); c.scale(m[1], 1); c.beginPath(); for (var t = 0; t <= 1.0001; t += 0.01) { var a = -1.5708 + t * 7.6, r = (21 - k * 3.1) * Math.pow(1 - t * 0.86, 0.9), x = 26 + r * Math.cos(a), y = 2 + r * Math.sin(a); if (t === 0) c.moveTo(0, y); c.lineTo(x, y); } c.strokeStyle = col; c.lineWidth = 2.2; c.lineCap = 'round'; c.stroke(); c.restore(); }); }); },
    print: [{ t: 'Bighorn Fuzz', x: 59, y: 122, size: 8.6, weight: 1.6, wide: 1.02, join: 'miter', color: '#7d1f1c', max: 100 }],
    parts: [{ kind: 'foot', x: 59, y: 140, r: 8.2 }].concat(screws([5.5, 112.5], [68, 150], 16, 2)),
    wear: { chips: 0, scratches: 0.9, grime: 0.55, rust: 0.95, fade: 0.5, metal: 0.95, names: [{ ids: ['Sustain', 'Tone', 'Level'], room: 34, fin: 'masking', col: '#d8d0b4', turn: 0.6, ink: '#1a2350' }] } };

  G.arbitrator = { name: 'Arbitrator Fuzz', model: 'HD2_DistArbitratorFuzz', w: 150, h: 150, top: 17, seed: 23, margin: [6, 10, 11, 18],
    slabs: [{ box: [0, 0, 150, 150], shape: 'disc', z: 13, edge: 7, dome: 4, fin: 'hammered', col: '#96110e', gloss: 0.86, print: true }, { box: [45.5, 45.5, 59, 59], shape: 'disc', z: 19, edge: 1.4, fin: 'satin', col: '#c6c3ba', wear: { chips: 0, rust: 0.5 } }, { box: [48.5, 48.5, 53, 53], shape: 'disc', z: 21, edge: 1.4, fin: 'ribbed', col: '#2a2a2b', seed: 4, wear: { chips: 0, scratches: 0, fade: 0, grime: 0.8 } }],
    labels: { color: '#f4ecd6', size: 5.2, gap: 1.42, col: 27, values: true, weight: 1.25 },
    controls: row([29, 121], ['Fuzz', 'Level'], { y: 37, r: 10.5, z: 14.6, knob: 'numbered', vs: [0.8, 0.5] }),
    print: [{ t: 'Arbitrator', x: 75, y: 123, size: 6.8, weight: 1.45, wide: 1.12, color: '#f4ecd6' }, { t: 'Fuzz', x: 75, y: 134.5, size: 4.6, weight: 1.15, wide: 1.1, space: 4, color: '#f4ecd6' }],
    parts: [{ kind: 'foot', x: 75, y: 75, r: 10.5, z: 22.2 }, { kind: 'led', x: 75, y: 21, r: 2.8, z: 14.8 }],
    wear: { chips: 1, scratches: 0.7, grime: 0.5, fade: 0.75, metal: 0.7, under: '#a3a39f', names: [{ ids: ['Fuzz', 'Level'], each: true, room: 26, up: 1.6, fin: 'masking', col: '#d2bd84', turns: [-4, 3] }] } };

  G.vermin = { name: 'Vermin Dist', model: 'HD2_DistVerminDist', w: 108, h: 120, top: 16, seed: 31,
    slabs: [{ box: [0, 0, 108, 120], r: 1.6, z: 16, edge: 1, fin: 'crinkle', col: '#1c1c1e', rail: 3.6, print: true }],
    labels: { color: '#efe9d8', size: 5, gap: 1.62, col: 30.5, values: true },
    controls: row(even(3, 108, 7), ['Gain', 'Filter', 'Level'], { y: 25, r: 10.5, knob: 'ribbed', ticks: [1.18, 1.32, 1.42, 0.55], vs: [0.66, 0.35, 0.6] }),
    print: [{ d: 'M14 60.5H94M14 83.5H94', line: '#c3cc35', w: 0.9, cap: 'square' }, { t: 'Vermin', x: 54, y: 72, size: 12, weight: 1.9, wide: 1.3, join: 'miter', space: 2.1, color: '#c3cc35', max: 80 }],
    parts: [{ kind: 'foot', x: 54, y: 101, r: 8.4 }, { kind: 'led', x: 86, y: 101, r: 2.5 }].concat(screws([9.5, 98.5], [114], 16, 1.7)),
    wear: { chips: 0.5, scratches: 0.8, grime: 0.4, fade: 0.4, metal: 0.6, under: '#8d8a84' } };

  G.scriptphase = { look: 'worn', name: 'Script Mod Phase', model: 'HD2_PhaserScriptModPhase', w: 74, h: 134, top: 18, seed: 47,
    slabs: [{ box: [0, 0, 74, 134], r: 5, z: 18, edge: 2.6, col: '#d2590e', gloss: 0.72, print: true }],
    labels: { color: '#2a1408', size: 4.2, gap: 1.5, col: 22, values: true, weight: 1.3 },
    controls: [{ id: 'Rate', x: 37, y: 24, r: 16, knob: 'lobed', v: 0.38, ly: 47 }].concat(row(even(3, 74, 3), ['Spread', 'Mix', 'Level'], { y: 65.5, r: 6.6, knob: 'scallopPlain', vs: [0.5, 0.5, 0.75] })),
    art: function (c) { for (var k = 0; k < 4; k++) { c.beginPath(); for (var x = 5; x <= 69; x += 0.5) { var y = 91.5 + k * 2.2 + 3.4 * Math.sin((x - 5) / 64 * Math.PI * 4 + k * 0.42) * Math.sin((x - 5) / 64 * Math.PI); c[x === 5 ? 'moveTo' : 'lineTo'](x, y); } c.strokeStyle = '#2a1408'; c.lineWidth = 1.05 - k * 0.2; c.stroke(); } },
    print: [{ t: 'Script Mod Phase', x: 37, y: 126, size: 4.4, weight: 1.15, slant: 0.2, color: '#2a1408', max: 60 }],
    parts: [{ kind: 'foot', x: 37, y: 110, r: 8 }, { kind: 'led', x: 60, y: 110, r: 2.2 }, { kind: 'sidejack', x: 73, y: 57, r: 5, z: 6, sz: [1, 1] }, { kind: 'sidejack', x: 1, y: 57, r: 5, z: 6, sz: [-1, 1] }],
    wear: { chips: 0.9, scratches: 0.5, grime: 0.5, fade: 0.45, sun: 0.35, metal: 0.75, under: '#98958d', tape: [{ box: [-1.4, 97, 17, 7.6], z: 18.4, edge: 0.2, fin: 'gaffer', col: '#1c1c1d' }], names: [{ ids: ['Rate'], each: true, room: 22, fin: 'dymo', col: '#8f1717', turns: [-2] }, { ids: ['Spread', 'Mix', 'Level'], each: true, room: 21.4, fin: 'dymo', col: '#8f1717', turns: [1.5, -1, 0.8] }] } };

  G.tape = { name: 'Transistor Tape', model: 'HD2_DelayTransistorTape', w: 236, h: 158, top: 14, tilt: 0.2, high: 30, seed: 53, margin: [6, 8, 11, 18],
    slabs: [{ box: [0, 0, 236, 158], r: 7, z: 20, edge: 3, fin: 'tolex', col: '#2b2c30', hole: [9, 9, 218, 140, 2] }, { box: [7, 7, 222, 144], r: 1, z: 9, edge: 0.6, fin: 'crinkle', col: '#1d1f22' }, { box: [9, 9, 218, 78], r: 2, z: 11, edge: 0.8, fin: 'satin', col: '#8b8d8c', print: true, wear: { chips: 0, rust: 0.45, scratches: 0.7 } }, { box: [9, 90, 218, 59], r: 2, z: 14, edge: 0.8, fin: 'swirl', col: '#4d5358', print: true, under: '#a9aaa8', wear: { chips: 0.45 } },
      { box: [92, 60, 52, 18], r: 2, z: 14.6, edge: 0.9, fin: 'gloss', col: '#141517', wear: { chips: 0, scratches: 0.3 } }, { box: [98, 53.5, 9, 13], r: 1.2, z: 16.4, edge: 0.9, fin: 'satin', col: '#d2cfc6', wear: { chips: 0, scratches: 0.2, rust: 0.3 } }, { box: [113.5, 53.5, 9, 13], r: 1.2, z: 16.4, edge: 0.9, fin: 'satin', col: '#d2cfc6', wear: { chips: 0, scratches: 0.2, rust: 0.3 } }, { box: [129, 53.5, 9, 13], r: 1.2, z: 16.4, edge: 0.9, fin: 'satin', col: '#b98a4a', wear: { chips: 0, scratches: 0.2, rust: 0.3 } }],
    labels: { color: '#f0ece0', size: 4.6, gap: 1.45, col: 31.5, values: true },
    controls: [{ id: 'Time', x: 52, y: 113, r: 7, len: 5.1, knob: 'slider', v: 0.42, col: '#1a1a1b', line: '#f0ece0', ly: 128.5 }].concat(row([112, 145.5, 179, 212.5], ['Feedback', 'WowFlutter', 'Mix', 'Level'], { y: 113, r: 9, knob: 'bar', vs: [0.55, 0.3, 0.5, 0.7], ly: 128.5, ticks: [1.18, 1.3, 1.38, 0.45] })),
    art: function (c) { c.strokeStyle = '#2b1a12'; c.lineWidth = 1.5; c.lineJoin = 'round'; c.beginPath(); c.moveTo(28, 64); c.lineTo(84, 57); c.lineTo(152, 57); c.lineTo(208, 64); c.stroke(); c.strokeStyle = '#f0ece0'; for (var i = 0; i <= 20; i++) { var x = 52 - 35.7 + 71.4 * i / 20; c.lineWidth = i % 5 ? 0.35 : 0.6; c.beginPath(); c.moveTo(x, i % 5 ? 103 : 101.5); c.lineTo(x, 104.8); c.stroke(); } },
    print: [{ t: 'Transistor Tape', x: 118, y: 24, size: 7.4, weight: 1.3, wide: 1.1, color: '#1a1b1c', max: 78 }, { d: 'M79 32H157', line: '#1a1b1c', w: 0.6 }, { t: 'Record', x: 102.5, y: 71.5, size: 1.9, color: '#d9d5c8' }, { t: 'Play', x: 133.5, y: 71.5, size: 1.9, color: '#d9d5c8' }],
    parts: [{ kind: 'reel', x: 47, y: 46, r: 29, z: 11, full: 0.95 }, { kind: 'reel', x: 189, y: 46, r: 29, z: 11, full: 0.35, a: 0.8 }, { kind: 'post', x: 84, y: 57, r: 3.4, z: 11, tall: 2 }, { kind: 'post', x: 152, y: 57, r: 3.4, z: 11, tall: 2 }, { kind: 'jewel', x: 118, y: 41.5, r: 4, z: 11 }].concat(screws([13.5, 222.5], [94.5, 144.5], 14, 1.6)),
    wear: { chips: 0.6, scratches: 0.5, grime: 0.6, fade: 0.4, metal: 0.6, under: '#a98455' } };

  G.tape.controls[2].label = 'Wow/Flutter';

  // ---- second batch
  var CREAM = '#f3e9cf', NAVY = '#101626';
  G.minotaur = { name: 'Minotaur', model: 'HD2_DistMinotaur', w: 134, h: 108, top: 17, seed: 83,
    slabs: [{ box: [0, 0, 134, 108], r: 5, z: 17, edge: 2.4, fin: 'satin', col: '#c99a45', print: true }],
    labels: { color: '#35130c', size: 5.6, gap: 1.42, col: 38, values: true, weight: 1.4 },
    controls: row(even(3, 134, 6), ['Gain', 'Tone', 'Level'], { y: 23, r: 11, knob: 'scallopPlain', col: '#4a100c', line: CREAM, vs: [0.55, 0.45, 0.65] }),
    art: function (c) {                                 // our own mark: a round maze
      c.strokeStyle = '#35130c'; c.lineWidth = 1.25; c.lineCap = 'round'; [[17, 0.12, 6.05], [13.4, 3.35, 9.3], [9.8, 1.2, 7.2], [6.2, 4.4, 10.3]].forEach(function (r) { c.beginPath(); c.arc(26, 80, r[0], r[1], r[2]); c.stroke(); });
      [[17, 13.4, 1.9], [13.4, 9.8, 4.9], [9.8, 6.2, 2.7], [17, 13.4, 4.2], [13.4, 9.8, 0.5]].forEach(function (r) { c.beginPath(); c.moveTo(26 + r[0] * Math.cos(r[2]), 80 + r[0] * Math.sin(r[2])); c.lineTo(26 + r[1] * Math.cos(r[2]), 80 + r[1] * Math.sin(r[2])); c.stroke(); }); c.fillStyle = '#35130c'; c.beginPath(); c.arc(26, 80, 2, 0, 7); c.fill(); },
    print: [{ t: 'Minotaur', x: 71, y: 80, size: 7, weight: 1.5, wide: 0.95, color: '#35130c', max: 46 }],
    parts: [{ kind: 'foot', x: 113, y: 80, r: 8.4 }, { kind: 'led', x: 113, y: 63, r: 2.4 }],
    wear: { chips: 0, scratches: 0.9, grime: 0.6, rust: 0.55, fade: 0.45, metal: 0.7 } };

  G.redsqueeze = { look: 'worn', name: 'Red Squeeze', model: 'HD2_CompressorRedSqueeze', w: 76, h: 134, top: 18, seed: 97,
    slabs: [{ box: [0, 0, 76, 134], r: 5, z: 18, edge: 2.6, col: '#5e0a16', gloss: 0.8, print: true }],
    labels: { color: CREAM, size: 4.6, gap: 1.45, col: 33, values: true, weight: 1.3 },
    controls: [{ id: 'Sensitivity', x: 38, y: 17, r: 10.5, knob: 'wing', col: '#d9cba4', line: '#5e0a16', v: 0.6, room: 60 }].concat(row([20.5, 55.5], ['Mix', 'Level'], { y: 56, r: 9, knob: 'wing', col: '#d9cba4', line: '#5e0a16', vs: [0.8, 0.5] })),
    art: function (c) { for (var i = 0; i < 13; i++) { var x = 9 + i * 58 / 12, h = 1.2 + 4.6 * Math.pow(Math.abs(i - 6) / 6, 1.3); c.strokeStyle = CREAM; c.lineWidth = 1.7; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, 90 - h); c.lineTo(x, 90 + h); c.stroke(); } },
    print: [{ t: 'Red Squeeze', x: 38, y: 102.5, size: 6, weight: 1.45, color: CREAM, max: 58 }],
    parts: [{ kind: 'foot', x: 38, y: 118.5, r: 8 }, { kind: 'led', x: 62, y: 118.5, r: 2.2 }, { kind: 'sidejack', x: 75, y: 57, r: 5, z: 6, sz: [1, 1] }, { kind: 'sidejack', x: 1, y: 57, r: 5, z: 6, sz: [-1, 1] }],
    wear: { chips: 0.95, scratches: 0.7, grime: 0.5, fade: 0.3, metal: 0.7, under: '#9a9790', names: [{ ids: ['Sensitivity'], each: true, room: 52, fin: 'masking', col: '#d8d0b4', turns: [1.2], ink: '#7a1010' }, { ids: ['Mix', 'Level'], each: true, room: 29, fin: 'masking', col: '#d8d0b4', turns: [-1.6, 1.4], ink: '#7a1010' }] } };

  G.chorus70 = { look: 'worn', name: '70s Chorus', model: 'HD2_Chorus70sChorus', w: 204, h: 122, top: 18, seed: 101, margin: [7, 8, 11, 18],
    slabs: [{ box: [0, 0, 204, 122], r: 4, z: 18, edge: 2.2, fin: 'hammered', col: '#5f7d8c', gloss: 0.8, print: true }],
    labels: { color: NAVY, size: 5.2, gap: 1.45, col: 37, values: true, weight: 1.35 },
    controls: [{ id: 'Mode', x: 22, y: 27, r: 6.5, knob: 'toggle', v: 1, ly: 45.6 }].concat(row([62, 102, 142, 182], ['ChorusIntensity', 'VibratoRate', 'VibratoDepth', 'Level'], { y: 27, r: 11, knob: 'ribbed', ly: 45.6, vs: [0.6, 0.35, 0.5, 0.7] })),
    art: function (c) { ['#6e2a16', '#c2541d', '#e39a2d', '#efd9a0'].forEach(function (col, k) { c.strokeStyle = col; c.lineWidth = 3.2; c.lineCap = 'butt'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(0, 64 + k * 3.2); c.lineTo(66 - k * 1.4, 64 + k * 3.2); c.arcTo(78 - k * 1.4, 64 + k * 3.2, 82 - k * 1.4, 76 + k * 3.2, 10); c.lineTo(88 - k * 1.4, 98 + k * 3.2); c.arcTo(91 - k * 1.4, 106 + k * 3.2, 102 - k * 1.4, 106 + k * 3.2, 9); c.lineTo(204, 106 + k * 3.2); c.stroke(); }); },
    print: [{ t: '70s Chorus', x: 124, y: 83, size: 9, weight: 1.6, slant: 0.14, color: NAVY, max: 56 }],
    parts: [{ kind: 'foot', x: 36, y: 97, r: 9.5 }, { kind: 'foot', x: 178, y: 84, r: 9.5 }, { kind: 'led', x: 60, y: 97, r: 2.6 }],
    wear: { chips: 0.85, scratches: 0.7, grime: 0.6, fade: 0.35, metal: 0.7, under: '#a3a29b', names: [{ ids: ['Mode', 'ChorusIntensity', 'VibratoRate', 'VibratoDepth', 'Level'], room: 38, fin: 'masking', col: '#cbb67c', turn: -0.3 }] } };
  ['Mode', 'Chorus Rate', 'Vib Rate', 'Vib Depth', 'Level'].forEach(function (n, i) { G.chorus70.controls[i].label = n; });

  G.opticaltrem = { look: 'worn', name: 'Optical Trem', model: 'HD2_TremoloOpticalTrem', w: 104, h: 124, top: 16, seed: 109,
    slabs: [{ box: [0, 0, 104, 124], r: 4, z: 16, edge: 2, fin: 'hammered', col: '#0c6a6c', gloss: 0.84, print: true }],
    labels: { color: CREAM, size: 5, gap: 1.45, col: 32, values: true, weight: 1.3 },
    controls: row(even(3, 104, 4), ['Speed', 'Intensity', 'Level'], { y: 23, r: 10.5, knob: 'dish', line: CREAM, ticks: [1.14, 1.26, 1.34, 0.5], ly: 42, vs: [0.4, 0.65, 0.6] }),
    art: function (c) { for (var i = 0; i < 24; i++) { var a = i * Math.PI / 12, r = i % 2 ? 18 : 23; c.fillStyle = i % 2 ? '#e8a23a' : CREAM; c.beginPath(); c.moveTo(52 + 12 * Math.cos(a - 0.09), 82 + 12 * Math.sin(a - 0.09)); c.lineTo(52 + r * Math.cos(a), 82 + r * Math.sin(a)); c.lineTo(52 + 12 * Math.cos(a + 0.09), 82 + 12 * Math.sin(a + 0.09)); c.fill(); } },
    print: [{ t: 'Optical Trem', x: 52, y: 114, size: 6.6, weight: 1.45, color: CREAM, max: 74 }],
    parts: [{ kind: 'foot', x: 52, y: 82, r: 8.6 }, { kind: 'led', x: 90, y: 82, r: 2.5 }].concat(screws([6.5, 97.5], [62, 117], 16, 1.7)),
    wear: { chips: 0.9, scratches: 0.5, grime: 0.5, fade: 0.6, metal: 0.7, under: '#a5a49e' } };

  G.bucket = { press: [6.5, 91, 65, 50, 23], name: 'Bucket Brigade', model: 'HD2_DelayBucketBrigade', w: 78, h: 149, top: 17, seed: 113,
    slabs: [{ box: [0, 0, 78, 149], r: 5, z: 17, edge: 2.6, col: '#4b1d5c', gloss: 0.78, print: true }, { box: [6.5, 91, 65, 50], r: 3.5, z: 21, edge: 1.8, fin: 'satin', col: '#55565a', wear: { chips: 0, rust: 0.3 } }, { box: [9.5, 94, 59, 44], r: 2, z: 23, edge: 1.5, fin: 'ribbed', col: '#262628', wear: { chips: 0, scratches: 0, fade: 0, grime: 0.8 } }],
    labels: { color: '#f3dfe9', size: 4.8, gap: 1.45, col: 33, values: true, weight: 1.3 },
    controls: row([20.5, 57.5], ['Time', 'Feedback'], { y: 14, r: 8.6, knob: 'scallop', vs: [0.45, 0.4] }).concat(row([20.5, 57.5], ['Mix', 'Level'], { y: 53.5, r: 8.6, knob: 'scallop', vs: [0.35, 0.65] })),
    print: [{ t: 'Bucket Brigade', x: 39, y: 85.2, size: 5.6, weight: 1.5, color: '#f0a6c8', max: 64 }],
    parts: [{ kind: 'led', x: 39, y: 8, r: 2.3 }, { kind: 'sidejack', x: 77, y: 54, r: 5, z: 6, sz: [1, 1] }, { kind: 'sidejack', x: 1, y: 54, r: 5, z: 6, sz: [-1, 1] }],
    wear: { chips: 0.8, scratches: 0.6, grime: 0.5, fade: 0.4, metal: 0.6, under: '#9c9a98' } };

  G.graphic10 = { name: '10 Band Graphic', model: 'HD2_EQGraphic10Band', w: 222, h: 134, top: 16, seed: 137, margin: [7, 8, 11, 18],
    slabs: [{ box: [0, 0, 222, 134], r: 4, z: 16, edge: 2, col: '#1a2f6b', gloss: 0.8, print: true }, { box: [6, 6, 210, 70], r: 2.5, z: 16.6, edge: 0.5, fin: 'satin', col: '#26272b', print: true, wear: { chips: 0, rust: 0.2 } }],
    labels: { color: '#f2f0e8', size: 4.8, gap: 1, col: 17.6, values: true, weight: 1.35 },
    controls: row(even(11, 222, 9), ['31p25Hz', '62p5Hz', '125Hz', '250Hz', '500Hz', '1kHz', '2kHz', '4kHz', '8kHz', '16kHz', 'Level'], { y: 41, r: 5.6, z: 16.8, len: 4.2, up: true, knob: 'slider', col: '#d9d6cc', line: '#b3261e', ly: 84, vs: [0.5, 0.58, 0.66, 0.6, 0.48, 0.42, 0.5, 0.62, 0.68, 0.55, 0.6] }),
    art: function (c) { c.strokeStyle = 'rgba(242,240,232,.42)'; c.lineWidth = 0.4; for (var i = 0; i <= 6; i++) { var y = 41 - 23.5 + i * 47 / 6; c.lineWidth = i === 3 ? 0.8 : 0.35; c.beginPath(); c.moveTo(10, y); c.lineTo(212, y); c.stroke(); } },
    print: [{ t: '10 Band Graphic', x: 13, y: 113, size: 9, weight: 1.5, align: 'left', color: '#f2f0e8', max: 112 }, { d: 'M13 122H125', line: '#b3261e', w: 1.4 }],
    parts: [{ kind: 'foot', x: 190, y: 113, r: 9 }, { kind: 'led', x: 164, y: 113, r: 2.6 }],
    wear: { chips: 0.8, scratches: 0.7, grime: 0.4, fade: 0.3, metal: 0.6, under: '#9b9d9e' } };
  ['31', '62', '125', '250', '500', '1K', '2K', '4K', '8K', '16K', 'Level'].forEach(function (n, i) { G.graphic10.controls[i].label = n; });

  // ---- third batch

  G.grayflanger = { look: 'worn', name: 'Gray Flanger', model: 'HD2_FlangerGrayFlanger', w: 122, h: 156, top: 17, seed: 163,
    slabs: [{ box: [0, 0, 122, 156], r: 5, z: 17, edge: 2.6, col: '#7e858a', gloss: 0.76, print: true }],
    labels: { color: '#15181b', size: 5.2, gap: 1.45, col: 36, values: true, weight: 1.35 },
    controls: row(even(3, 122, 5), ['Rate', 'Width', 'Manual'], { y: 20, r: 10, knob: 'lobed', vs: [0.3, 0.65, 0.5] }).concat(row(even(3, 122, 5), ['Regen', 'Mix', 'Level'], { y: 63, r: 10, knob: 'lobed', vs: [0.7, 0.5, 0.6] })),
    art: function (c) { for (var i = 0; i < 9; i++) { c.strokeStyle = i % 3 === 0 ? '#f2c230' : '#f3f1e8'; c.lineWidth = 0.5 + i * 0.17; c.lineCap = 'round'; c.beginPath(); c.moveTo(9, 105); c.bezierCurveTo(42, 105, 74, 105 - (i - 4) * 0.8, 113, 105 + (i - 4) * 2.3); c.stroke(); } },
    print: [{ t: 'Gray Flanger', x: 61, y: 124, size: 7, weight: 1.55, slant: 0.14, color: '#15181b', max: 88 }],
    parts: [{ kind: 'foot', x: 61, y: 141, r: 8.6 }, { kind: 'led', x: 98.3, y: 141, r: 2.5 }],
    wear: { chips: 0.85, scratches: 0.8, grime: 0.6, fade: 0.3, metal: 0.7, under: '#b3b1aa', names: [{ ids: ['Rate', 'Width', 'Manual'], each: true, room: 34, fin: 'dymo', col: '#15356e', turns: [-1.4, 0.8, 1.6] }, { ids: ['Regen', 'Mix', 'Level'], each: true, room: 34, fin: 'dymo', col: '#15356e', turns: [1.2, -1.5, 0.6] }] } };

  G.lastudio = { meter: { kind: 'gr', x: 165, y: 84, r0: 20, r1: 61, a: 0.72, z: 13, clip: [115, 14, 100, 50] }, look: 'worn', name: 'LA Studio Comp', model: 'HD2_CompressorLAStudioComp', w: 330, h: 104, top: 12, mirror: true, seed: 173, margin: [7, 8, 11, 16],
    slabs: [{ box: [0, 0, 330, 104], r: 2, z: 12, edge: 1, col: '#93a3a6', gloss: 0.72, print: true }, { box: [110, 9, 110, 64], r: 4, z: 17, edge: 2, fin: 'gloss', col: '#121315', wear: { chips: 0, scratches: 0.4 }, hole: [115, 14, 100, 50, 2] }, { box: [113, 12, 104, 54], r: 1, z: 13, edge: 0.4, fin: 'paint', gloss: 0.6, col: '#f0d797', print: true, wear: { chips: 0, scratches: 0, grime: 0.4, fade: 0, sun: 0 } }],
    labels: { color: '#14191b', size: 5.2, gap: 1.4, col: 34, values: true, weight: 1.35 },
    controls: [{ id: 'Gain', x: 40, y: 38, r: 18, knob: 'ribbed', h: 17, v: 0.45, ly: 74, room: 54 }, { id: 'Mix', x: 88, y: 38, r: 10, knob: 'ribbed', v: 0.9, ly: 74 }, { id: 'Level', x: 242, y: 38, r: 10, knob: 'ribbed', v: 0.6, ly: 74 }, { id: 'PeakReduction', label: 'Peak Reduction', x: 290, y: 38, r: 18, knob: 'ribbed', h: 17, v: 0.55, ly: 74, room: 54 }],
    art: function (c, T) {                              // the meter: our own scale. The needle is drawn where the level is
      var X = 165, Y = 84, a0 = -0.72, a1 = 0.72, R = 56; c.lineCap = 'butt'; c.strokeStyle = '#1b1712'; c.lineWidth = 0.7; c.beginPath(); c.arc(X, Y, R, a0 - Math.PI / 2, 0.34 - Math.PI / 2); c.stroke(); c.strokeStyle = '#b3261e'; c.lineWidth = 2; c.beginPath(); c.arc(X, Y, R + 0.6, 0.34 - Math.PI / 2, a1 - Math.PI / 2); c.stroke();
      for (var i = 0; i <= 20; i++) { var a = a0 + (a1 - a0) * i / 20, l = i % 5 ? 2.6 : 5; c.strokeStyle = a > 0.33 ? '#b3261e' : '#1b1712'; c.lineWidth = i % 5 ? 0.45 : 0.8; c.beginPath(); c.moveTo(X + R * Math.sin(a), Y - R * Math.cos(a)); c.lineTo(X + (R + l) * Math.sin(a), Y - (R + l) * Math.cos(a)); c.stroke(); }
      ['20', '10', '5', '0', '3'].forEach(function (n, i) { var a = a0 + (a1 - a0) * i / 4; T.draw(c, n, { x: X + (R - 6) * Math.sin(a), y: Y - (R - 6) * Math.cos(a), size: 4, weight: 1.2, color: a > 0.33 ? '#b3261e' : '#1b1712' }); });
      },
    print: [{ t: 'LA Studio Comp', x: 111, y: 87, size: 6.6, weight: 1.45, align: 'left', color: '#14191b', max: 84 }],
    parts: [{ kind: 'jewel', x: 212, y: 87, r: 5 }].concat(screws([7, 323], [16, 88], 12, 2.6)),
    wear: { chips: 0.7, scratches: 0.8, grime: 0.6, fade: 0.25, metal: 0.7, under: '#a9aaa6', notes: [{ text: 'Vocals', x: 64, y: 95, room: 36, size: 4.6, z: 12.4, turn: -1.6, fin: 'masking', col: '#d8d0b4' }] } };

  // ---- only the part with the controls: amps as heads, rockers as small boxes with the rocker as a slider
  // A head is a covered frame with a strip on top (name and lamp) and the panel under it. o.panel and o.strip are slabs without a box.
  var HW = 270, HH = 86, SEVEN = ['Drive', 'Bass', 'Mid', 'Treble', 'Presence', 'ChVol', 'Master'];
  function head(o) {
    var ids = o.ids || SEVEN, L = Object.assign({ size: 5.7, gap: 1.4, col: (HW - 24) / ids.length - 1, values: true, weight: 1.35, wide: 0.95 }, o.labels), r = Math.min(10.4, L.col * 0.33), pw = o.plateW || 92;
    var c = row(even(ids.length, HW, 12), ids, Object.assign({ y: 45, r: r, ly: 61.5 }, o.knob, { vs: o.vs })); c.forEach(function (q) { if (o.names && o.names[q.id]) q.label = o.names[q.id]; if (q.id === 'ChVol') q.label = 'Ch Vol'; if (o.toggles && o.toggles.indexOf(q.id) >= 0) { q.knob = 'toggle'; q.r = 5.4; delete q.ticks; } });
    var slabs = [Object.assign({ box: [0, 0, HW, HH], r: 6, z: 22, edge: 3.4, hole: [8, 8, HW - 16, HH - 16, 2] }, o.shell), Object.assign({ box: [6, 6, HW - 12, 25], r: 1, z: 10, edge: 0.6, print: true }, o.strip)].concat(o.extra || [], [Object.assign({ box: [8.5, 30, HW - 17, HH - 38.5], r: 1.4, z: 13, edge: 0.8, print: true }, o.panel)]);
    if (o.plate) slabs.push(Object.assign({ box: [18, 11, pw, 15.4], r: 2.4, z: 12.4, edge: 0.9, print: true }, o.plate));
    var t = Object.assign({ x: 18 + pw / 2, y: 18.7, size: 7.4, weight: 1.45, max: pw - 14 }, o.title), pr = (o.print || []).concat([t]);
    if (o.frame) pr.push({ d: rr(19.8, 12.8, pw - 3.6, 11.8, 1.4), line: o.frame, w: 0.6 });
    return Object.assign({ w: HW, h: HH, top: 13, tilt: -0.14, high: 32, margin: [7, 9, 10, 14], slabs: slabs, labels: L, controls: c, print: pr, parts: [Object.assign({ kind: 'jewel', x: HW - 24, y: 19, r: 5.4, z: 10 }, o.lamp)].concat(o.parts || []),
      less: function (gone) {                           // the same head without some of its knobs (a preamp has no Presence), spaced out again
        var keep = function (id) { return gone.indexOf(id) < 0; }, w = o.more.wear || {};
        return head(Object.assign({}, o, { ids: ids.filter(keep), vs: o.vs.filter(function (_, i) { return keep(ids[i]); }), more: Object.assign({}, o.more, { wear: Object.assign({}, w, w.names ? { names: w.names.map(function (n) { return Object.assign({}, n, { ids: n.ids.filter(keep) }); }) } : {}) }) }));
      } }, o.more);
  }
  function tapeNames(ids, room, col, turn, ink) { return [Object.assign({ ids: ids, room: room, fin: 'masking', col: col, turn: turn }, ink ? { ink: ink } : {})]; }
  var ROOM = 34;

  G.plexi = head({ shell: { fin: 'tolex', col: '#1f2024' }, strip: { fin: 'tolex', col: '#1f2024', seed: 5 }, panel: { fin: 'satin', col: '#c9a357', wear: { chips: 0, rust: 0.45 } }, plate: { fin: 'gloss', col: '#0c0c0d', wear: { chips: 0.2 } }, frame: '#d9b86c', title: { t: 'Brit Plexi', color: '#ecd08a', wide: 1.15 },
    labels: { color: '#17110a' }, knob: { knob: 'dish', cap: '#d9b86c', line: '#f4ead0', ticks: [1.14, 1.26, 1.32, 0.5] }, vs: [0.7, 0.4, 0.6, 0.65, 0.5, 0.7, 0.8],
    more: { name: 'Brit Plexi Brt', model: 'HD2_AmpBritPlexiBrt', seed: 61, wear: { chips: 0.9, scratches: 0.4, grime: 0.5, fade: 0.4, metal: 0.6, under: '#b58a55' } } });

  G.usdeluxe = head({ shell: { fin: 'tolex', col: '#232428' }, strip: { fin: 'cloth', col: '#5a554b', col2: '#c4c1b8', gloss: 1.1, wear: { chips: 0, scratches: 0 } }, panel: { fin: 'gloss', col: '#0d0d0f', wear: { chips: 0.15, scratches: 0.6 } }, plate: { fin: 'gloss', col: '#0d0d0f', wear: { chips: 0.2 } }, frame: '#d5d3cc', title: { t: 'US Deluxe', color: '#f1eee4', slant: 0.18 },
    labels: { color: '#f1eee4' }, knob: { knob: 'numbered' }, vs: [0.55, 0.4, 0.5, 0.6, 0.5, 0.7, 0.8],
    more: { look: 'worn', name: 'US Deluxe Vib', model: 'HD2_AmpUSDeluxeVib', seed: 71, wear: { chips: 0.85, scratches: 0.5, grime: 0.8, fade: 0.2, metal: 0.6, under: '#a37c4b', names: tapeNames(SEVEN, ROOM, '#d8d0b4', 0.15) } } });

  G.essexa30 = head({ ids: ['Drive', 'Bass', 'Cut', 'Treble', 'Presence', 'ChVol', 'Master'], shell: { fin: 'tolex', col: '#1f4634' }, strip: { fin: 'cloth', col: '#4a2a16', col2: '#a9803f', gloss: 1.5, wear: { chips: 0, scratches: 0 } }, panel: { fin: 'satin', col: '#b5673f', wear: { chips: 0, rust: 0.45, scratches: 0.6 } }, plate: { fin: 'gloss', col: '#1a0f0a', wear: { chips: 0.2 } }, frame: '#d9b86c', title: { t: 'Essex A30', color: '#efd9a0', wide: 1.1 },
    labels: { color: '#1d0d06' }, knob: { knob: 'wing' }, vs: [0.6, 0.45, 0.4, 0.6, 0.5, 0.7, 0.75],
    more: { look: 'worn', name: 'Essex A30', model: 'HD2_AmpEssexA30', seed: 139, wear: { chips: 0.95, scratches: 0.5, grime: 0.7, fade: 0.2, metal: 0.6, under: '#b08a56', names: tapeNames(['Drive', 'Bass', 'Cut', 'Treble', 'Presence', 'ChVol', 'Master'], ROOM, '#d8d0b4', -0.15, '#1a2350') } } });

  G.rectifire = head({ shell: { fin: 'tolex', col: '#1b1b1e' }, strip: { fin: 'brushed', col: '#b4b6b8', wear: { chips: 0, rust: 0.4 } }, panel: { fin: 'gloss', col: '#0c0c0e', wear: { chips: 0.25, scratches: 0.5 } }, plate: { fin: 'gloss', col: '#0b0b0c', wear: { chips: 0.2 } }, plateW: 108, frame: '#c9cacb', title: { t: 'Cali Rectifire', color: '#f1f1ee', wide: 1.05, weight: 1.6, join: 'miter' },
    extra: [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) { return { box: [146 + i * 10.4, 11.4, 4.6, 14.6], r: 2.3, z: 11.6, edge: 1.2, fin: 'satin', col: '#d5d6d6', turn: 28, wear: { chips: 0, rust: 0.3 } }; }), lamp: { col: '#ff5a12' },
    labels: { color: '#f1f1ee' }, knob: { knob: 'ribbed' }, vs: [0.75, 0.55, 0.35, 0.65, 0.5, 0.6, 0.7],
    more: { name: 'Cali Rectifire', model: 'HD2_AmpCaliRectifire', seed: 149, wear: { chips: 0.9, scratches: 0.5, grime: 0.5, fade: 0.3, metal: 0.6, under: '#8f7a5a' } } });

  G.tweedblues = head({ shell: { fin: 'cloth', col: '#97764a', col2: '#d9c193', gloss: 0.9, wear: { chips: 0, scratches: 0, grime: 0.9 } }, strip: { fin: 'cloth', col: '#2c1a10', col2: '#7d5a38', gloss: 1.25, wear: { chips: 0, scratches: 0 } }, panel: { fin: 'satin', col: '#c9cbcb', wear: { chips: 0, rust: 0.5, scratches: 0.8 } }, plate: { fin: 'satin', col: '#c9cbcb', wear: { chips: 0, rust: 0.6 } }, title: { t: 'Tweed Blues', color: '#2c1a10', slant: 0.18 },
    labels: { color: '#15100c' }, knob: { knob: 'wing' }, vs: [0.65, 0.4, 0.5, 0.7, 0.45, 0.6, 0.8],
    more: { look: 'worn', name: 'Tweed Blues Brt', model: 'HD2_AmpTweedBluesBrt', seed: 151, wear: { chips: 0, scratches: 0.7, grime: 0.9, fade: 0.2, metal: 0.7, names: tapeNames(SEVEN, ROOM, '#cbb67c', 0.15) } } });

  G.jazzrivet = head({ ids: ['Bright'].concat(SEVEN), shell: { fin: 'tolex', col: '#202126' }, strip: { fin: 'cloth', col: '#6d7176', col2: '#c9cdd0', gloss: 1.1, wear: { chips: 0, scratches: 0 } }, panel: { fin: 'satin', col: '#3a3d42', wear: { chips: 0, rust: 0.2, scratches: 0.6 } }, plate: { fin: 'brushed', col: '#c4c8ca', wear: { chips: 0, rust: 0.4 } }, title: { t: 'Jazz Rivet 120', color: '#17181a', max: 80 },
    print: [{ d: 'M9 32.2H261', line: '#4f9fd6', w: 1.1, cap: 'butt' }], labels: { color: '#eef1f2' }, knob: { knob: 'dish', line: '#17181a' }, vs: [0.3, 0.35, 0.5, 0.5, 0.65, 0.5, 0.7, 0.8],
    parts: (function () { var a = [], i; for (i = 0; i <= 8; i++) { a.push([4.1 + i * 32.725, 4.1], [4.1 + i * 32.725, 81.9]); } for (i = 1; i < 3; i++) a.push([4.1, 4.1 + i * 25.93], [265.9, 4.1 + i * 25.93]); return a.map(function (p) { return { kind: 'post', x: p[0], y: p[1], r: 1.8, z: 21.6, tall: 0.6 }; }); })(),
    more: { name: 'Jazz Rivet 120', model: 'HD2_AmpJazzRivet120', seed: 157, wear: { chips: 0.9, scratches: 0.5, grime: 0.6, fade: 0.2, metal: 0.6, under: '#9a7a4e' } } });

  G.spring63 = head({ ids: ['Decay', 'Predelay', 'LowCut', 'HighCut', 'Mix', 'Level'], names: { LowCut: 'Low Cut', HighCut: 'High Cut' }, shell: { fin: 'tolex', col: '#b9a678' }, strip: { fin: 'cloth', col: '#3f1512', col2: '#b08a52', gloss: 1.25, wear: { chips: 0, scratches: 0 } }, panel: { fin: 'gloss', col: '#2f170d', wear: { chips: 0.15, scratches: 0.6 } }, plate: { fin: 'gloss', col: '#2f170d', wear: { chips: 0.2 } }, frame: '#d8c28a', title: { t: "'63 Spring", color: '#efd9a0', slant: 0.14 },
    extra: [{ box: [160, 11, 62, 15.4], r: 2.4, z: 12.4, edge: 0.9, fin: 'gloss', col: '#2f170d', print: true, wear: { chips: 0.2 } }], labels: { color: '#f1e2bd', size: 5.1 }, knob: { knob: 'wing', col: '#e3d6b0', line: '#2f170d' }, vs: [0.6, 0.2, 0.3, 0.7, 0.4, 0.6],
    more: { name: "'63 Spring", model: 'HD2_Reverb63Spring', seed: 131, wear: { chips: 0.9, scratches: 0.5, grime: 0.8, fade: 0.2, metal: 0.6, under: '#8a6238' },
      art: function (c) { c.strokeStyle = '#d8c28a'; c.lineWidth = 0.8; c.lineCap = 'round'; c.beginPath(); for (var t = 0; t <= 1; t += 0.001) { var a = t * 2 * Math.PI * 16, x = 168 + 46 * t + 1.8 * Math.cos(a), y = 18.7 + 4.6 * Math.sin(a); c[t ? 'lineTo' : 'moveTo'](x, y); } c.stroke(); } } });

  G.rotary122 = head({ ids: ['Speed', 'Drive', 'Blend', 'Mix', 'Level'], toggles: ['Speed'], shell: { fin: 'wood', col: '#7a3f1c', col2: '#3c1a0a' }, strip: { z: 6, fin: 'paint', col: '#0d0907', wear: { chips: 0, scratches: 0 } }, panel: { fin: 'satin', col: '#c9a357', wear: { chips: 0, rust: 0.5 } }, plate: { fin: 'satin', col: '#c9a357', wear: { chips: 0, rust: 0.5 } }, plateW: 86, title: { t: '122 Rotary', color: '#2a1208', slant: 0.14 }, lamp: { z: 13 },
    extra: [0, 1, 2].map(function (i) { return { box: [5, 9.4 + i * 7, HW - 10, 4.2], r: 1.2, z: 11.5, edge: 1.5, fin: 'wood', col: '#6d3718', col2: '#371808', seed: i + 1, wear: { chips: 0.2 } }; }).concat([{ box: [HW - 33, 11, 18, 15.4], r: 2.4, z: 12.4, edge: 0.9, fin: 'satin', col: '#c9a357', wear: { chips: 0, rust: 0.5 } }]),
    labels: { color: '#2a1208', size: 6 }, knob: { knob: 'scallopPlain', col: '#2a1208' }, vs: [1, 0.4, 0.5, 0.9, 0.6],
    more: { name: '122 Rotary', model: 'HD2_Rotary122Rotary', seed: 179, wear: { chips: 0.6, scratches: 0.7, grime: 0.7, fade: 0.25, metal: 0.6, under: '#b58a55' } } });

  // a small box: name and lamp on top, one row of controls. The foot pedal is a slider on a strip of ribbed rubber
  function rocker(o) {
    var n = o.ids.length, w = o.w, xs = even(n, w, 5), L = Object.assign({ size: 5.6, gap: 1.4, col: (w - 10) / n - 1, values: true, weight: 1.35 }, o.labels), c = row(xs, o.ids, { y: 41, r: 10.4, ly: 58.5, knob: o.knob, vs: o.vs }), hw = L.col / 2 - 2;
    c.forEach(function (q) { if (o.names && o.names[q.id]) q.label = o.names[q.id]; if (o.toggles && o.toggles.indexOf(q.id) >= 0) { q.knob = 'toggle'; q.r = 6.4; } if (q.id === 'Pedal') Object.assign(q, { knob: 'slider', r: 5.6, len: (hw - 5) / 5.6, z: 18, col: o.cap, line: o.capLine }); });
    return Object.assign({ w: w, h: 80, top: 16, margin: [7, 8, 11, 17], slabs: [Object.assign({ box: [0, 0, w, 80], r: 5, z: 16, edge: 2.4, print: true }, o.box), { box: [xs[0] - hw, 30, 2 * hw, 22], r: 2.4, z: 18, edge: 1.1, fin: 'ribbed', col: '#2b2b2e', wear: { chips: 0, scratches: 0, fade: 0, grime: 0.8 } }],
      labels: L, controls: c, print: [Object.assign({ x: xs[0] - hw, y: 15.5, size: 8, weight: 1.55, align: 'left', color: L.color, max: w - 50 }, o.title)].concat(o.print || []), parts: [{ kind: 'led', x: xs[n - 1], y: 15.5, r: 2.8 }] }, o.more);
  }
  G.teardrop = rocker({ w: 144, ids: ['Pedal', 'Mix', 'Level'], knob: 'ribbed', cap: '#c9c6bd', capLine: '#8e1d18', vs: [0.7, 0.9, 0.6], box: { fin: 'crinkle', col: '#1b1b1e' }, labels: { color: CREAM }, title: { t: 'Teardrop 310', x: 17 }, print: [{ d: 'M10.4 8.6C12.6 12.4 14.4 14.6 14.4 17.2A4 4 0 0 1 6.4 17.2C6.4 14.6 8.2 12.4 10.4 8.6Z', fill: '#b3261e' }],
    more: { look: 'worn', name: 'Teardrop 310', model: 'HD2_WahTeardrop310', seed: 127, wear: { chips: 0.7, scratches: 0.7, grime: 0.6, fade: 0.15, metal: 0.7, under: '#8d8a84' } } });
  G.pitchwham = rocker({ w: 220, ids: ['Pedal', 'Heel', 'Toe', 'Mix', 'Level'], knob: 'scallop', cap: '#d9d6cc', capLine: '#1a1a1c', vs: [0.7, 0.5, 1, 1, 0.6], box: { col: '#a3121a', gloss: 0.8 }, labels: { color: '#f6f1e6' }, title: { t: 'Pitch Wham' },
    more: { name: 'Pitch Wham', model: 'HD2_PitchPitchWham', seed: 167, art: function (c) { c.fillStyle = '#f6f1e6'; for (var i = 0; i < 7; i++) c.fillRect(92 + i * 5.4, 19.5 - 2 - i * 1.3, 3.8, 2 + i * 1.3); }, wear: { chips: 0.85, scratches: 0.7, grime: 0.6, fade: 0.3, metal: 0.7, under: '#9a9790' } } });
  G.volume = rocker({ w: 118, ids: ['Pedal', 'VolumeTaper'], names: { VolumeTaper: 'Curve' }, toggles: ['VolumeTaper'], cap: '#d9d6cc', capLine: '#b3261e', vs: [0.75, 0], box: { fin: 'satin', col: '#9ea3a6' }, labels: { color: '#15181b' }, title: { t: 'Volume Pedal' },
    more: { name: 'Volume Pedal', model: 'HD2_VolPanVol', seed: 181, wear: { chips: 0, scratches: 0.9, grime: 0.6, rust: 0.6, fade: 0.3, metal: 0.8, names: [{ ids: ['Pedal', 'VolumeTaper'], each: true, room: 46, fin: 'masking', col: '#d8d0b4', turns: [-1.2, 1.4] }] } } });

  root.PAGear = G; if (root.PedalArt) root.PedalArt.gear = G;
})(typeof self !== 'undefined' ? self : this);
