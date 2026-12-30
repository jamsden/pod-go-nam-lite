// EQ blocks as pictures: which setting is which band, and the response curve. No page code here (test/eq.test.js).
// The curve is worked out with the usual textbook filters (peaking, shelf, 12 dB/octave cuts). Nobody has measured
// Line 6's own filters, so it is approximate, and the panel says so.
(function (root) {
  'use strict';
  var FS = 192000, Q0 = Math.SQRT1_2;               // a high rate: no squeeze near 20 kHz
  var LOW_OFF = 19.95, HIGH_OFF = 20050;            // Low Cut 19.9 and High Cut 20100 mean off
  var TILT_DB = 6;                                  // how far Simple Tilt leans at 100%: a guess, not known

  // one band's gain in dB at f. z: {t: 'pk'|'ls'|'hs'|'lc'|'hc'|'tilt', f, g, q}
  function isOff(z) { return (z.t === 'lc' && z.f <= LOW_OFF) || (z.t === 'hc' && z.f >= HIGH_OFF); }
  // The graph runs from 20 Hz to 20 kHz, and a cut's off is just past that. So a cut moved to its end of the graph goes off.
  function atEnd(t, f, p) { return t === 'lc' && f <= 20.2 ? p.min : t === 'hc' && f >= 19800 ? p.max : f; }
  function mag(z, f) {
    if (isOff(z)) return 0;
    if (z.t === 'tilt') return mag({ t: 'ls', f: z.f, g: -z.g, q: 0.4 }, f) + mag({ t: 'hs', f: z.f, g: z.g, q: 0.4 }, f);
    var w = 2 * Math.PI * z.f / FS, c = Math.cos(w), al = Math.sin(w) / 2 / (z.q || Q0), G = Math.pow(10, (z.g || 0) / 40), b, a, r;
    if (z.t === 'pk') { b = [1 + al * G, -2 * c, 1 - al * G]; a = [1 + al / G, -2 * c, 1 - al / G]; }
    else if (z.t === 'lc') { b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]; }
    else if (z.t === 'hc') { b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + al, -2 * c, 1 - al]; }
    else {
      var s = z.t === 'ls' ? 1 : -1; r = 2 * Math.sqrt(G) * al;
      b = [G * (G + 1 - s * (G - 1) * c + r), s * 2 * G * (G - 1 - s * (G + 1) * c), G * (G + 1 - s * (G - 1) * c - r)];
      a = [G + 1 + s * (G - 1) * c + r, -s * 2 * (G - 1 + s * (G + 1) * c), G + 1 + s * (G - 1) * c - r];
    }
    var p = 2 * Math.PI * f / FS, pow = function (k) {
      var re = k[0] + k[1] * Math.cos(p) + k[2] * Math.cos(2 * p), im = k[1] * Math.sin(p) + k[2] * Math.sin(2 * p);
      return re * re + im * im;
    };
    return 10 * Math.log10(Math.max(1e-30, pow(b)) / pow(a));
  }

  // The models, by name without HD2_ / _STATIC / Mono / Stereo. A band's f, g and q are setting names, or a number
  // where the EQ has no knob for it (Simple EQ's low and high: our guess at where they sit).
  var PEQ = [['Low cut', 'lc', 'LowCut'], ['Low', 'pk', 'LowFreq', 'LowGain', 'LowQ'], ['Mid', 'pk', 'MidFreq', 'MidGain', 'MidQ'],
    ['High', 'pk', 'HighFreq', 'HighGain', 'HighQ'], ['High cut', 'hc', 'HighCut']];
  var MODELS = {
    EQParametric: PEQ,
    EQSimple3Band: [['Low', 'ls', 110, 'LowGain'], ['Mid', 'pk', 'MidFreq', 'MidGain'], ['High', 'hs', 5000, 'HighGain']],
    EQLowShelfHighShelf: [['Low shelf', 'ls', 'LowFreq', 'LowGain'], ['High shelf', 'hs', 'HighFreq', 'HighGain']],
    EQLowCutHighCut: [['Low cut', 'lc', 'LowCut'], ['High cut', 'hc', 'HighCut']],
    EQSimpleTilt: [['Tilt', 'tilt', 'CenterFreq', 'Tilt']],
    EQGraphic10Band: [31.25, 62.5, 125, 250, 500, 1000, 2000, 4000, 8000, 16000],
    CaliQ: [80, 240, 750, 2200, 6600]
  };
  var G10 = ['31p25Hz', '62p5Hz', '125Hz', '250Hz', '500Hz', '1kHz', '2kHz', '4kHz', '8kHz', '16kHz'];
  function key(symbol) { return String(symbol || '').replace(/^HD2_/, '').replace(/^EQ_STATIC_(?=CaliQ)/, '').replace(/^EQ_STATIC_/, 'EQ').replace(/(Mono|Stereo)$/, ''); }

  // -> {graphic, bands: [{n, t, f, g, q, fi, gi, qi}], level} with *i the setting's number, or null: not an EQ we know,
  // or its settings aren't the ones expected (then the ordinary knobs are shown).
  function layout(symbol, params) {
    var k = key(symbol), m = Object.prototype.hasOwnProperty.call(MODELS, k) ? MODELS[k] : null, used = {}, ok = true;
    if (!m || !params) return null;
    var at = function (id) {
      for (var i = 0; i < params.length; i++) if (params[i].symbolicID === id) {
        if (typeof params[i].min !== 'number' || typeof params[i].max !== 'number') ok = false;
        used[i] = 1; return i;
      }
      ok = false; return -1;
    };
    var graphic = typeof m[0] === 'number';
    var bands = m.map(function (x, n) {
      if (graphic) return { n: (x >= 1000 ? x / 1000 + ' kHz' : x + ' Hz'), t: 'pk', f: x, q: m.length > 5 ? 1.4 : 0.9, gi: at(m.length > 5 ? G10[n] : x + 'Hz') };
      var b = { n: x[0], t: x[1] };
      if (typeof x[2] === 'number') b.f = x[2]; else b.fi = at(x[2]);
      if (x[3]) b.gi = at(x[3]);
      if (x[4]) b.qi = at(x[4]); else b.q = Q0;
      return b;
    });
    var level = at('Level');
    if (!ok || Object.keys(used).length !== params.length) return null;
    return { graphic: graphic, bands: bands, level: level };
  }
  // band b with its settings' values filled in: what mag() takes
  function band(b, get) {
    var g = b.gi === undefined ? null : get(b.gi);
    return { t: b.t, f: b.fi === undefined ? b.f : get(b.fi), q: b.qi === undefined ? b.q : get(b.qi), g: b.t === 'tilt' ? (g - 0.5) * 2 * TILT_DB : g };
  }
  function total(lay, get, f) { return lay.bands.reduce(function (s, b) { return s + mag(band(b, get), f); }, 0); }
  // what "Reset to flat" sets: gains 0 (tilt to its middle), cuts off, Q and frequencies left as they are, level 0
  // one band back where it started: gain 0 (tilt level, cuts off), and its frequency and Q at the model's defaults
  function home(b, params) {
    var out = [], def = function (i) { var p = params[i]; if (i !== undefined && typeof p.default === 'number' && p.default >= p.min && p.default <= p.max) out.push([i, p.default]); };
    if (b.gi !== undefined) out.push([b.gi, b.t === 'tilt' ? 0.5 : 0]);
    if (b.t === 'lc') out.push([b.fi, params[b.fi].min]);
    else if (b.t === 'hc') out.push([b.fi, params[b.fi].max]);
    else def(b.fi);
    def(b.qi);
    return out;
  }
  function flat(lay, params) {
    var out = [];
    lay.bands.forEach(function (b) { out = out.concat(home(b, params)); });
    if (lay.level !== null && lay.level !== undefined) out.push([lay.level, 0]);   // a POD Go's Global EQ has none
    return out;
  }

  // ---- saved EQs: a list kept on this computer. Kept by the EQ's name and its settings' names, not their positions, so a
  // firmware that reorders them can't mix them up. The mono, stereo and preset-EQ (STATIC) kinds of one EQ are the same EQ.
  // One is {id, name, eq, v: {LowFreq: 180, ...}}.
  function fits(x, symbol) { return !!x && x.eq === key(symbol); }
  function freeName(list, eq, name, id) {
    var base = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 32) || 'My EQ', n = base, k = 2;
    var taken = function (t) { return list.some(function (x) { return x.eq === eq && x.id !== id && x.name.toLowerCase() === t.toLowerCase(); }); };
    while (taken(n)) n = base.slice(0, 28) + ' ' + k++;
    return n;
  }
  // -> a new list each time; the one passed in isn't changed
  function saveEq(list, name, symbol, params, get) {
    if (!layout(symbol, params)) throw new Error('not an EQ this app can save');
    var v = {}, eq = key(symbol), top = list.reduce(function (m, x) { return Math.max(m, +x.id || 0); }, 0);
    params.forEach(function (p, i) { v[p.symbolicID] = get(i); });
    return list.concat([{ id: top + 1, name: freeName(list, eq, name), eq: eq, v: v }]);
  }
  function renameEq(list, id, name) { return list.map(function (x) { return x.id === id ? Object.assign({}, x, { name: freeName(list, x.eq, name || x.name, id) }) : x; }); }
  function removeEq(list, id) { return list.filter(function (x) { return x.id !== id; }); }
  // what to set on a block to load one: [[setting number, value]], inside the ranges this block has; null if it isn't
  // for this EQ or holds nothing usable
  function loadEq(x, symbol, params) {
    if (!fits(x, symbol) || !layout(symbol, params) || !x.v) return null;
    var out = [];
    params.forEach(function (p, i) {
      var v = Object.prototype.hasOwnProperty.call(x.v, p.symbolicID) ? x.v[p.symbolicID] : undefined;
      if (typeof v === 'number' && isFinite(v)) out.push([i, Math.max(p.min, Math.min(p.max, v))]);
    });
    return out.length ? out : null;
  }

  // The unit's Global EQ: setting numbers 190-200, the same on a POD Go and a Helix (notes/GLOBAL-EQ.md).
  // Ranges are the parametric block's, and HX Edit's Global EQ window has the same. A Helix has a Level too (201).
  var GP = function (id, sym, name, min, max, def, dt) { return { id: id, symbolicID: sym, name: name, min: min, max: max, default: def, displayType: dt, valueType: 1 }; };
  var GLOBAL = [GP(190, 'LowFreq', 'Low Freq', 20, 495, 110, 'frequency'), GP(191, 'LowQ', 'Low Q', 0.1, 10, 0.707, 'tenths_no_units'), GP(192, 'LowGain', 'Low Gain', -12, 12, 0, 'volume'),
    GP(193, 'MidFreq', 'Mid Freq', 125, 8000, 2000, 'frequency'), GP(194, 'MidQ', 'Mid Q', 0.1, 10, 0.707, 'tenths_no_units'), GP(195, 'MidGain', 'Mid Gain', -12, 12, 0, 'volume'),
    GP(196, 'HighFreq', 'High Freq', 500, 18000, 8000, 'frequency'), GP(197, 'HighQ', 'High Q', 0.1, 10, 0.707, 'tenths_no_units'), GP(198, 'HighGain', 'High Gain', -12, 12, 0, 'volume'),
    GP(199, 'LowCut', 'Low Cut', 19.9, 1000, 19.9, 'eq_low_cut'), GP(200, 'HighCut', 'High Cut', 1000, 20100, 20100, 'eq_high_cut')];
  var GLOBAL_HX = GLOBAL.concat([GP(201, 'Level', 'Level', -60, 12, 0, 'volume')]);
  function globalLayout(hx) {
    var lay = layout('HD2_EQParametric', GLOBAL_HX);
    if (!hx) lay.level = null;                      // a POD Go's has no level
    return lay;
  }

  var api = { mag: mag, isOff: isOff, atEnd: atEnd, layout: layout, band: band, total: total, flat: flat, home: home, TILT_DB: TILT_DB, fits: fits, saveEq: saveEq, renameEq: renameEq, removeEq: removeEq, loadEq: loadEq, GLOBAL: GLOBAL, GLOBAL_HX: GLOBAL_HX, globalLayout: globalLayout };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGEq = api;
})(typeof self !== 'undefined' ? self : this);
