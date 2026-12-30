// The compressors: which settings a model has and what its panel looks like, the shape its settings make, and how far a
// needle or a dial turns. No page code here (panels: comppanel.js).
(function (root) {
  'use strict';
  var FACES = [   // [the model's symbol, the face, its big dials, the rest in order, the meter's range in dB, colour]
    [/CompressorLAStudioComp/, 'studio', ['PeakReduction', 'Gain'], ['Emphasis', 'Mix', 'Level'], 20, 'accent'],
    [/CompressorDeluxeComp/, 'curve', [], ['Attack', 'Release', 'Knee', 'Mix', 'Level'], 30, 'accent'],
    [/CompressorRochesterComp/, 'curve', [], ['Gain', 'Attack', 'Release', 'Knee', 'Mix', 'Level'], 40, 'accent'],
    [/Compressor3BandComp/, 'bands', [], ['Attack', 'Release', 'Level'], 40, 'accent'],
    [/CompressorRedSqueeze/, 'pedal', [], ['Sensitivity', 'Mix', 'Level'], 40, 'bad'],
    [/CompressorKinkyComp/, 'pedal', [], ['Sensitivity', 'Attack', 'Release', 'Mix', 'Level'], 40, 'ok'],
    [/CompressorOptoComp/, 'pedal', [], ['Compression', 'Release', 'Blend', 'Level'], 40, 'accent'],
    [/DM4RedComp/, 'pedal', [], ['Sustain', 'Level'], 30, 'bad'], [/DM4BlueComp/, 'pedal', [], ['Sustain', 'Level'], 30, 'accent'],
    [/DM4TubeComp/, 'pedal', [], ['Thresh', 'Level'], 30, 'amber'], [/DM4VettaComp/, 'pedal', [], ['Sens', 'Level'], 30, 'ok'],
    [/DM4VettaJuice/, 'pedal', [], ['Amount', 'Level'], 30, 'ok'], [/DM4BoostComp/, 'pedal', [], ['Drive', 'Bass', 'Comp', 'Treble', 'Output', 'Level'], 40, 'amber']];
  // the panel for a model, with each setting's place in the block; null when it isn't one of these or its settings aren't the ones expected
  function layout(symbol, params) {
    var f = FACES.filter(function (x) { return x[0].test(symbol || ''); })[0]; if (!f) return null;
    var at = {}, used = {}; params.forEach(function (p, i) { if (p && p.symbolicID) at[p.symbolicID] = i; });
    function ix(n) { if (at[n] === undefined) return undefined; used[at[n]] = true; return at[n]; }
    var big = f[2].map(ix), small = f[3].map(ix), lay = { comp: true, face: f[1], big: big, small: small, sw: [], max: f[4], tint: f[5], meters: 1 };
    if (lay.face === 'curve') { lay.thr = ix('Threshold'); lay.ratio = ix('Ratio'); lay.knee = at.Knee; big = big.concat(lay.thr, lay.ratio); }
    if (lay.face === 'bands') {
      lay.ratio = ix('Ratio'); lay.x = [ix('Lo X Freq'), ix('Hi X Freq')]; lay.meters = 3;
      lay.bands = ['Lo', 'Mid', 'Hi'].map(function (b) { return { n: { Lo: 'Low', Mid: 'Mid', Hi: 'High' }[b], thr: ix(b + ' Thresh'), gain: ix(b + ' Gain') }; });
      big = big.concat(lay.ratio, lay.x); lay.bands.forEach(function (b) { big.push(b.thr, b.gain); });
    }
    if (big.concat(small).some(function (i) { return i === undefined; })) return null;
    params.forEach(function (p, i) { if (!used[i]) lay.sw.push(i); });   // Compress / Limit, Separate / Link
    return lay.sw.length > 1 ? null : lay;
  }
  // level out for a level in, both in dB: threshold t, ratio r (to 1), knee k dB wide
  function out(x, t, r, k) {
    var s = 1 / r - 1, d = x - t;
    if (k > 0 && Math.abs(d) <= k / 2) return x + s * (d + k / 2) * (d + k / 2) / (2 * k);
    return d <= 0 ? x : t + d / r;
  }
  // the level in that is turned down by g dB, or null when these settings never turn it down that far below top
  function inFor(g, t, r, k, top) {
    if (!(g > 0)) return null;
    var lo = t - k / 2, hi = top; if (hi - out(hi, t, r, k) < g) return null;
    for (var i = 0; i < 30; i++) { var m = (lo + hi) / 2; if (m - out(m, t, r, k) < g) lo = m; else hi = m; }
    return hi;
  }
  var STEPS = { comp_ratio: [2, 3, 4, 6, 10, 20], comp_ratio_3band: [2, 3, 4, 6, 8, 12, 20] };
  function ratio(p, v) { var s = STEPS[p.displayType]; return s ? s[Math.max(0, Math.min(s.length - 1, Math.round(v)))] : v >= 40 ? Infinity : Math.max(1, v); }
  function ratioTo(p, r) {                               // the setting nearest to a ratio
    var s = STEPS[p.displayType]; if (!s) return r >= 38 ? 40 : Math.max(1, r);
    var b = 0; s.forEach(function (x, i) { if (Math.abs(1 / x - 1 / r) < Math.abs(1 / s[b] - 1 / r)) b = i; }); return b;
  }
  // how far a dial is turned, 0 to 1. Times and frequencies turn evenly by ear; a level has 0 dB at 70 % of the way
  function bend(p) { return p.min > 0 && p.max / p.min >= 15 ? 'log' : p.min <= -60 && p.max > 0 ? Math.log(0.7) / Math.log(-p.min / (p.max - p.min)) : 1; }
  function turn(p, v) { var b = bend(p); v = Math.max(p.min, Math.min(p.max, v)); return b === 'log' ? Math.log(v / p.min) / Math.log(p.max / p.min) : Math.pow((v - p.min) / (p.max - p.min), b); }
  function value(p, t) { var b = bend(p); t = Math.max(0, Math.min(1, t)); return t === 0 ? p.min : t === 1 ? p.max : b === 'log' ? p.min * Math.pow(p.max / p.min, t) : p.min + (p.max - p.min) * Math.pow(t, 1 / b); }
  // the needle's place for g dB turned down (0 or less, as the pedal gives it): 1 at rest on the right, 0 at the end of the scale
  function needle(g, max) { var a = Math.min(max, Math.max(0, -g || 0)); return 1 - Math.pow(a / max, 0.72); }
  function say(p, v) {                                   // the few settings the app's own wording is too coarse for; else null
    if (p.displayType === 'time_ms') return v < 0.01 ? (v * 1000).toFixed(1) + ' ms' : v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s';
    if (/ratio/.test(p.displayType || '')) { var r = ratio(p, v); return r === Infinity ? '∞:1' : (r < 7 && r % 1 ? r.toFixed(1) : Math.round(r)) + ':1'; }
    return null;
  }
  var api = { layout: layout, out: out, inFor: inFor, ratio: ratio, ratioTo: ratioTo, turn: turn, value: value, needle: needle, say: say };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGComp = api;
})(typeof self !== 'undefined' ? self : this);
