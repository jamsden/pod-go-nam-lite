// The cabs as pictures: which settings each cab has, the size of its speakers and the shape of its microphone. No drawing here (cabpanel.js).
(function (root) {
  'use strict';
  var D = root.PGDelay || (typeof require === 'function' ? require('./delay.js') : null);
  // the cab's settings by place, or null when they aren't the ones expected. pos and angle: the newer cabs only
  function layout(symbol, name, params, cap) {   // cap: where the dust cap ends, 0 to 1 (Line 6's capEdge; the older cabs have none)
    if (!/^HD2_Cab(MicIr_)?/.test(symbol)) return null;
    var at = {}; params.forEach(function (p, i) { at[p.symbolicID.replace(' ', '')] = i; });
    var newer = /^HD2_CabMicIr_/.test(symbol), mic = at.Mic === undefined ? at['@mic'] : at.Mic;
    if (at.Distance === undefined || (newer && (at.Position === undefined || at.Angle === undefined || mic === undefined))) return null;
    var used = [mic, at.Angle], rest = params.map(function (_, i) { return i; }).filter(function (i) { return used.indexOf(i) < 0; });
    return { mic: mic, pos: at.Position, dist: at.Distance, angle: at.Angle, dials: rest, inch: inches(symbol, name), cap: cap || 0.26, known: !!cap, step: newer ? 0.25 : 0.5 };
  }
  // the speaker across, in inches ("4x12 Brit V30": 12); the oval 6x9 is drawn as a round 8
  function inches(symbol, name) { var m = /\d+x(\d+)(x\d+)?/i.exec(name) || /\d+x(\d+)(x\d+)?/i.exec(symbol); return !m || m[2] ? 8 : +m[1]; }
  // the kind of body a microphone has, from the name in Line 6's list. Side: it takes the sound from its side, so it stands upright
  var SHAPE = { '57 Dynamic': 'stick', '409 Dynamic': 'box', '906 Dynamic': 'box', '421 Dynamic': 'slot', '7 Dynamic': 'tube', '20 Dynamic': 'tube', '30 Dynamic': 'tube', '40 Dynamic': 'tube', '88 Dynamic': 'ball',
    '52 Dynamic': 'egg', '112 Dynamic': 'egg', '12 Dynamic': 'egg', 'D6 Dynamic': 'egg', '121 Ribbon': 'slim', '160 Ribbon': 'ball', '4038 Ribbon': 'paddle', '84 Ribbon': 'tall', '84 Cond': 'pencil', '414 Cond': 'large', '47 Cond FET': 'large', '47 Cond': 'large', '67 Cond': 'large', '87 Cond': 'large' };
  function shape(mic) { return SHAPE[mic] || 'stick'; }
  function side(sh) { return /^(box|slim|paddle|tall|large)$/.test(sh); }
  function place(v) { return v * 10 < 0.09 ? 'Center' : v * 10 >= 9.995 ? 'Edge' : (v * 10).toFixed(1); }
  // what a dial says; '' leaves it to Line 6's own format
  function say(p, v) {
    if (p.symbolicID === 'Position') return place(v);
    if (p.symbolicID === 'Distance') return v.toFixed(2) + '"';
    if (/_(low|high)_cut$/.test(p.displayType || '')) return D.say({ displayType: p.displayType.replace(/^[a-z]+_/, 'eq_') }, v);
    return '';
  }
  var api = { layout: layout, shape: shape, side: side, say: say, place: place, SHAPE: SHAPE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGCab = api;
})(typeof window !== 'undefined' ? window : globalThis);
