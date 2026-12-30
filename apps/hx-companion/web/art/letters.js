// Our own panel lettering, drawn as pen strokes: no font files, and the same on Mac and Windows.
// Each letter is [width, path] on a grid 7 high. Weight, width, slant and corners are set when it is drawn.
(function (root) {
  'use strict';
  var G = {
    A: [5, 'M0 7L2.5 0L5 7M.95 4.5H4.05'], B: [4.6, 'M0 3.4H2.7M0 0H2.6A1.7 1.7 0 0 1 2.6 3.4H2.8A1.8 1.8 0 0 1 2.8 7H0Z'], C: [4.8, 'M4.8 1.5A2.4 2.4 0 0 0 0 2.4V4.6A2.4 2.4 0 0 0 4.8 5.5'],
    D: [4.8, 'M0 0H2.2A2.6 2.6 0 0 1 4.8 2.6V4.4A2.6 2.6 0 0 1 2.2 7H0Z'], E: [4, 'M4 0H0V7H4M0 3.4H3.4'], F: [3.9, 'M3.9 0H0V7M0 3.4H3.3'], G: [4.9, 'M4.8 1.5A2.4 2.4 0 0 0 0 2.4V4.6A2.4 2.4 0 0 0 4.8 4.6V3.8H2.8'],
    H: [4.7, 'M0 0V7M4.7 0V7M0 3.4H4.7'], I: [0, 'M0 0V7'], J: [3.4, 'M3.4 0V5.2A1.75 1.75 0 0 1 0 5.2'], K: [4.6, 'M0 0V7M4.4 0L0 4.1M1.5 2.8L4.6 7'], L: [3.7, 'M0 0V7H3.7'],
    M: [5.8, 'M0 7V0L2.9 4.6L5.8 0V7'], N: [4.8, 'M0 7V0L4.8 7V0'], O: [5, 'M0 2.5A2.5 2.5 0 0 1 5 2.5V4.5A2.5 2.5 0 0 1 0 4.5Z'], P: [4.5, 'M0 7V0H2.6A1.9 1.9 0 0 1 2.6 3.8H0'],
    Q: [5, 'M0 2.5A2.5 2.5 0 0 1 5 2.5V4.5A2.5 2.5 0 0 1 0 4.5ZM3 4.9L5.1 7.2'], R: [4.6, 'M0 7V0H2.6A1.9 1.9 0 0 1 2.6 3.8H0M2.6 3.8L4.6 7'], S: [4.5, 'M4.3 1.4C4 .4 3.2 0 2.2 0C.9 0 .1 .7 .1 1.8C.1 4.1 4.5 2.8 4.5 5.2C4.5 6.3 3.6 7 2.3 7C1.1 7 .3 6.5 0 5.5'],
    T: [4.8, 'M0 0H4.8M2.4 0V7'], U: [4.7, 'M0 0V4.6A2.35 2.35 0 0 0 4.7 4.6V0'], V: [5, 'M0 0L2.5 7L5 0'], W: [7, 'M0 0L1.8 7L3.5 1.2L5.2 7L7 0'], X: [4.8, 'M0 0L4.8 7M4.8 0L0 7'], Y: [4.8, 'M0 0L2.4 3.6L4.8 0M2.4 3.6V7'], Z: [4.5, 'M0 0H4.5L0 7H4.5'],
    0: [4.4, 'M0 2.2A2.2 2.2 0 0 1 4.4 2.2V4.8A2.2 2.2 0 0 1 0 4.8Z'], 1: [1.6, 'M0 1.4L1.6 0V7'], 2: [4.2, 'M0 1.9A2.1 2 0 0 1 4.2 2C4.2 3.8 0 5.2 0 7H4.3'], 3: [4.2, 'M.1 1.3A2 1.75 0 1 1 1.9 3.3A2.1 1.85 0 1 1 0 5.6'],
    4: [4.6, 'M3.4 7V0L0 4.9H4.6'], 5: [4.2, 'M3.9 0H.6L.2 3.1C2.2 2 4.2 2.9 4.2 4.8C4.2 7.4 .8 7.6 0 5.6'], 6: [4.4, 'M3.7 .3C1.6 -.4 0 1.6 0 4.6A2.2 2.3 0 1 0 .3 3.7'], 7: [4.2, 'M0 0H4.2L1.4 7'],
    8: [4.4, 'M2.2 3.25C.9 3.25 .4 2.5 .4 1.65C.4 .7 1.1 0 2.2 0C3.3 0 4 .7 4 1.65C4 2.5 3.5 3.25 2.2 3.25C.8 3.25 0 4.1 0 5.1C0 6.3 .9 7 2.2 7C3.5 7 4.4 6.3 4.4 5.1C4.4 4.1 3.6 3.25 2.2 3.25Z'], 9: [4.4, 'M.7 6.7C2.8 7.4 4.4 5.4 4.4 2.4A2.2 2.3 0 1 0 4.1 3.3'], '.': [0, 'M0 6.9V7'], '-': [2.4, 'M0 3.7H2.4'], '+': [3.2, 'M0 3.7H3.2M1.6 2.1V5.3'],
    '/': [2.8, 'M0 7.4L2.8 -.4'], '%': [5.6, 'M.6 7L5 0M0 1.5A1.25 1.5 0 0 1 2.5 1.5A1.25 1.5 0 0 1 0 1.5ZM3.1 5.5A1.25 1.5 0 0 1 5.6 5.5A1.25 1.5 0 0 1 3.1 5.5Z'], '\u2013': [2.4, 'M0 3.7H2.4'], '&': [5, 'M5 7L1.1 2.6A1.5 1.5 0 1 1 3.4 2.3L.8 4.2A1.75 1.75 0 0 0 3.2 6.7Q4.4 6 4.8 4'], ' ': [2, ''],
    "'": [0.8, 'M.6 0L.2 1.9'], '!': [0, 'M0 0V4.6M0 6.9V7'], '(': [1.6, 'M1.6 -.4Q-1.4 3.5 1.6 7.4'], ')': [1.6, 'M0 -.4Q3 3.5 0 7.4'], ':': [0, 'M0 2.3V2.4M0 5.7V5.8'], '#': [4.2, 'M1.3 .6L.7 6.4M3.5 .6L2.9 6.4M.2 2.3H4.2M0 4.7H4'], '=': [3.2, 'M0 2.7H3.2M0 4.7H3.2'], '*': [2.6, 'M1.3 .4V3.4M0 1.1L2.6 2.7M2.6 1.1L0 2.7'], '<': [3, 'M3 1.4L0 3.7L3 6'], '>': [3, 'M0 1.4L3 3.7L0 6'], ',': [0.6, 'M.6 6.6L0 8.2'], '\u00b0': [1.6, 'M0 1A.8 .8 0 0 1 1.6 1A.8 .8 0 0 1 0 1Z'], '|': [0, 'M0 -.4V7.4'], '_': [3.4, 'M0 7H3.4'], '?': [3.8, 'M0 1.7A1.9 1.7 0 0 1 3.8 1.8C3.8 3.3 1.9 3.3 1.9 5M1.9 6.9V7'], '\u2212': [2.4, 'M0 3.7H2.4'], '\u00d7': [2.8, 'M0 2.3L2.8 5.1M2.8 2.3L0 5.1'],
    d: [3.6, 'M3.6 0V7M3.6 4.7A1.8 2.3 0 0 0 0 4.7A1.8 2.3 0 0 0 3.6 4.7'], m: [5.6, 'M0 2.5V7M0 4.2A1.4 1.6 0 0 1 2.8 4.2V7M2.8 4.2A1.4 1.6 0 0 1 5.6 4.2V7'], s: [3, 'M2.8 3.2C2.4 2.6 .2 2.2 .2 3.6C.2 5 3 4.4 3 5.8C3 7.4 .4 7.2 0 6.2'], z: [2.9, 'M0 2.5H2.9L0 7H2.9'], k: [3, 'M0 0V7M2.8 2.5L0 5.1M1.1 4.2L3 7']
  }, P = {};
  // capitals, except a unit after a number: 6.0 dB, 500 ms, 2.5 Hz
  function caps(t) { t = String(t); var u = /\d\s?(dB|ms|s|Hz|kHz)$/.exec(t); return u ? t.slice(0, -u[1].length).toUpperCase() + u[1] : t.toUpperCase(); }
  function track(o) { return (o.space === undefined ? 1.7 : o.space) + (o.weight || 0.8) * 0.45; }
  // the same letters as if by hand with a felt pen: each one a little different, fixed by the seed
  var pts = {};
  function points(id) {
    if (pts[id]) return pts[id]; var out = []; (G[id] || G[' '])[1].split(/(?=M)/).forEach(function (d) { if (!d) return; var e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('d', d); var L = e.getTotalLength(), n = Math.max(2, Math.ceil(L / 0.3)), a = []; for (var i = 0; i <= n; i++) { var q = e.getPointAtLength(L * i / n); a.push([q.x, q.y]); } out.push(a); }); return pts[id] = out;
  }
  function handWidth(t, size) { var s = caps(t), w = 0; for (var j = 0; j < s.length; j++) w += (G[s[j]] || G[' '])[0] * 0.95 + (j ? 2 : 0); return w * size / 7; }
  function hand(c, t, o) {
    var s = caps(t), k = o.size / 7, r = o.hand * 7919 % 2147483647, x = 0, wt = o.weight || 1.05; function rnd() { r = r * 48271 % 2147483647; return r / 2147483647 - 0.5; } for (var z = 0; z < 5; z++) rnd();
    var w = 0; for (var j = 0; j < s.length; j++) w += (G[s[j]] || G[' '])[0] * 0.95 + (j ? 2 : 0); var fit = o.max && w * k > o.max ? o.max / (w * k) : 1;
    c.save(); c.translate(o.x, o.y); c.rotate((o.turn || 0) * Math.PI / 180); c.scale(k * fit, k * fit); c.translate(-w / 2, -3.5); c.strokeStyle = o.color; c.lineCap = c.lineJoin = 'round';
    for (var i = 0; i < s.length; i++) {
      var g = G[s[i]] || G[' '], rot = rnd() * 0.16, sy = 1 + rnd() * 0.16, sx = 0.95 + rnd() * 0.12, dy = rnd() * 0.7, lean = 0.06 + rnd() * 0.1, f1 = 1 + rnd(), f2 = rnd() * 6;
      points(s[i]).forEach(function (a) { var ov = rnd() * 0.5, P0 = null; a.forEach(function (q, n) { var u = n / (a.length - 1), px = q[0] * sx + 0.16 * Math.sin(q[1] * f1 + f2), py = q[1] * sy + 0.16 * Math.sin(q[0] * 1.3 + f2), X = x + px * Math.cos(rot) - (py - 3.5) * Math.sin(rot) - lean * (py - 3.5), Y = 3.5 + dy + px * Math.sin(rot) + (py - 3.5) * Math.cos(rot); if (P0) { c.lineWidth = wt * (0.86 + 0.30 * Math.sin(u * 3.1 + f2) * 0.5 + (u > 0.9 ? -0.12 : 0.08)); c.beginPath(); c.moveTo(P0[0], P0[1]); c.lineTo(X, Y); c.stroke(); } P0 = [X, Y]; }); });
      x += g[0] * 0.95 + 2;
    } c.restore();
  }
  function width(t, o) { var s = caps(t), w = 0; for (var i = 0; i < s.length; i++) w += (G[s[i]] || G[' '])[0] * (o.wide || 1) + (i ? track(o) : 0); return (w + (o.weight || 0.8)) * o.size / 7; }
  // o: x, y (middle of the capitals), size (capital height), align, weight, wide, slant, space, max (squeeze to fit), color, join
  function draw(c, t, o) {
    var s = caps(t), k = o.size / 7, w = width(s, o), fit = o.max && w > o.max ? o.max / w : 1, wt = o.weight || 0.8, wd = o.wide || 1, x = 0;
    c.save(); c.translate(o.x, o.y); if (o.turn) c.rotate(o.turn * Math.PI / 180); c.scale(fit, fit);
    c.translate(o.align === 'left' ? 0 : o.align === 'right' ? -w : -w / 2, 0); c.transform(1, 0, -(o.slant || 0), 1, 0, 0); c.scale(k, k); c.translate(wt / 2, -3.5);
    c.lineCap = o.join === 'miter' ? 'square' : 'round'; c.lineJoin = o.join || 'round'; c.miterLimit = 3; c.lineWidth = wt; c.strokeStyle = o.color || '#fff';
    var all = new Path2D(); for (var i = 0; i < s.length; i++) { var g = G[s[i]] || G[' '], id = s[i]; if (!P[id]) P[id] = new Path2D(g[1]); all.addPath(P[id], new DOMMatrix([wd, 0, 0, 1, x, 0])); x += g[0] * wd + track(o); }
    if (o.edge) { c.lineWidth = wt + o.edge[1]; c.strokeStyle = o.edge[0]; c.stroke(all); c.lineWidth = wt; c.strokeStyle = o.color; }
    c.stroke(all); if (o.inline) { c.lineWidth = wt * o.inline[1]; c.strokeStyle = o.inline[0]; c.stroke(all); }
    c.restore(); return w * fit;
  }
  root.PALetters = { glyphs: G, draw: draw, hand: hand, handWidth: handWidth, width: width };
})(typeof self !== 'undefined' ? self : this);
