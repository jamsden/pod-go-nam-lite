// The compressor panels: a studio rack face, a curve to drag, three bands or a pedal's face (comp.js says which), each with a
// lit needle for the gain reduction. box.gain([dB, …]) moves the needles with what the pedal reports; box.gain(null) rests them.
(function () {
  'use strict';
  var C = window.PGComp, NS = 'http://www.w3.org/2000/svg', uid = 0, COL = ['var(--eq1)', 'var(--eq3)', 'var(--eq4)'];
  function svg(t, a, p) { var e = document.createElementNS(NS, t); for (var k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; }
  function text(p, x, y, s, a) { var e = svg('text', Object.assign({ x: x, y: y, 'text-anchor': 'middle' }, a || {}), p); e.textContent = s; return e; }
  function el(t, cls, s) { var e = document.createElement(t); if (cls) e.className = cls; if (s !== undefined) e.textContent = s; return e; }
  function clamp(v, a, z) { return Math.max(a, Math.min(z, v)); }
  function name(p) { return p.name || p.symbolicID; }
  // press and move on e; fn(x, y, event, x at the press, y at the press) in the picture's units
  function drag(e, s, fn, done, start) {
    e.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      ev.preventDefault(); ev.stopPropagation(); if (e.focus) e.focus({ preventScroll: true });
      var pt = function (v) { var r = s.getBoundingClientRect(), b = s.viewBox.baseVal; return [(v.clientX - r.left) * b.width / r.width, (v.clientY - r.top) * b.height / r.height]; };
      var p0 = pt(ev), moved = false; if (start) start(p0); e.setPointerCapture(ev.pointerId);
      e.onpointermove = function (v) { var p = pt(v); if (!moved && Math.abs(p[0] - p0[0]) + Math.abs(p[1] - p0[1]) < 3) return; moved = true; fn(p[0], p[1], v, p0[0], p0[1]); };
      e.onpointerup = e.onpointercancel = function () { e.onpointermove = e.onpointerup = e.onpointercancel = null; if (moved) done(); };
    });
  }

  // the knob on the effects drawn as pedals: black with scalloped sides, a spun-metal cap and a white line, seen from above. It turns, the
  // light doesn't: the cap's shine and the lit side stay where they are.
  var spun = null, FL = 8;
  function cap() {                                   // the metal, painted once and used by every knob
    if (spun) return spun;
    var c = document.createElement('canvas'), n = 160, x = c.getContext('2d'), g = x.createConicGradient(-0.62, n / 2, n / 2), m = [[0, 238], [0.09, 178], [0.17, 128], [0.26, 160], [0.34, 212], [0.42, 168], [0.5, 232], [0.59, 172], [0.68, 122], [0.77, 158], [0.85, 206], [0.93, 170], [1, 238]]; c.width = c.height = n;
    m.forEach(function (k) { g.addColorStop(k[0], 'rgb(' + k[1] + ',' + k[1] + ',' + (k[1] + 3) + ')'); });
    x.beginPath(); x.arc(n / 2, n / 2, n / 2 - 1, 0, 7); x.fillStyle = g; x.fill(); x.lineWidth = 1;
    for (var r = 3; r < n / 2 - 2; r += 2) { x.beginPath(); x.arc(n / 2, n / 2, r, 0, 7); x.strokeStyle = r % 4 === 3 ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.07)'; x.stroke(); }
    return (spun = c.toDataURL());
  }
  function fluted(s) {
    var id = 'jk' + ++uid, d = svg('defs', {}, s), R = 35.6, LOBE = 9.5, DEEP = 24.6, P = function (a, q) { a = a * Math.PI / 180; return (50 + q * Math.sin(a)).toFixed(2) + ' ' + (50 - q * Math.cos(a)).toFixed(2); }, stop = function (g, l) { l.forEach(function (x) { svg('stop', { offset: x[0], 'stop-color': x[1], 'stop-opacity': x[2] === undefined ? 1 : x[2] }, g); }); };
    var sh = svg('radialGradient', { id: id + 's' }, d); stop(sh, [['70%', '#000', 0.5], ['100%', '#000', 0]]);
    var sk = svg('linearGradient', { id: id + 'k', x1: 0.15, y1: 0, x2: 0.85, y2: 1 }, d); stop(sk, [['0%', '#5b5e64'], ['35%', '#1d1e21'], ['100%', '#070708']]);
    var bd = svg('linearGradient', { id: id + 'b', gradientUnits: 'userSpaceOnUse', x1: 28, y1: 20, x2: 72, y2: 82 }, d); stop(bd, [['0%', '#4a4c51'], ['40%', '#26272a'], ['100%', '#121315']]);
    svg('circle', { cx: 52, cy: 55, r: 41, fill: 'url(#' + id + 's)' }, s);
    svg('circle', { cx: 50, cy: 50, r: R + 0.9, fill: 'url(#' + id + 'k)', stroke: '#050506', 'stroke-width': 0.8 }, s);
    var g = svg('g', {}, s), path = '', cuts = [], step = 360 / FL, k, a, b;
    for (k = 0; k < FL; k++) {                         // round at the top, a hollow, round again
      a = k * step + LOBE; b = (k + 1) * step - LOBE; path += (k ? 'L' : 'M') + P(a - 2 * LOBE, R) + 'A' + R + ' ' + R + ' 0 0 1 ' + P(a, R) + 'Q' + P((a + b) / 2, DEEP) + ' ' + P(b, R);
      cuts.push([(a + b) / 2, svg('path', { d: 'M' + P(a, R) + 'Q' + P((a + b) / 2, DEEP) + ' ' + P(b, R) + 'A' + R + ' ' + R + ' 0 0 0 ' + P(a, R) + 'Z' }, g)]);
    }
    svg('path', { d: path + 'Z', fill: 'url(#' + id + 'b)', stroke: '#0a0b0c', 'stroke-width': 0.7, 'stroke-linejoin': 'round' }, g);
    svg('circle', { cx: 50, cy: 50, r: 19.9, fill: '#060707' }, s); svg('image', { href: cap(), x: 31.2, y: 31.2, width: 37.6, height: 37.6 }, s);
    var line = svg('g', {}, s); svg('path', { d: 'M48.2 30.2 L48.2 ' + (50 - R - 0.5) + ' L51.8 ' + (50 - R - 0.5) + ' L51.8 30.2 Z', 'class': 'jline' }, line);
    return function (deg) {
      var t = 'rotate(' + deg + ' 50 50)'; g.setAttribute('transform', t); line.setAttribute('transform', t); bd.setAttribute('gradientTransform', 'rotate(' + -deg + ' 50 50)');
      cuts.forEach(function (c) { var l = Math.cos((c[0] + deg - 142) * Math.PI / 180), v = Math.round(46 + 74 * Math.pow(Math.max(0, l), 1.4) + 34 * Math.pow(Math.max(0, -l), 2)); c[1].setAttribute('fill', 'rgb(' + v + ',' + (v + 1) + ',' + (v + 4) + ')'); });   // a hollow is lit on the side that faces the light, top left
    };
  }
  // a dial: drag up or down (Shift: finer), wheel, arrow keys, double-click for where it started
  function dial(src, i, size, after) {
    var p = src.params[i], c = el('div', 'cdial' + (size > 80 ? ' big' : '')), k = 100, s = svg('svg', { viewBox: '0 0 100 100', width: size, height: size, tabindex: 0, role: 'slider', 'aria-label': name(p), 'aria-valuemin': p.min, 'aria-valuemax': p.max }, c);
    var A = function (t) { return (-135 + 270 * t) * Math.PI / 180; }, at = function (t, r) { return [50 + r * Math.sin(A(t)), 50 - r * Math.cos(A(t))]; };
    function arc(a, z, r) { var u = at(a, r), v = at(z, r); return 'M' + u + 'A' + r + ' ' + r + ' 0 ' + ((z - a) * 270 > 180 ? 1 : 0) + ' 1 ' + v; }
    svg('path', { d: arc(0, 1, 45), 'class': 'track' }, s); var lit = svg('path', { 'class': 'lit' }, s);
    if (size > 80) for (var n = 0; n <= 10; n++) { var a = at(n / 10, 39), b = at(n / 10, 35.5); svg('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], 'class': 'tick' }, s); }
    var mark = null, point = src.pedalKnobs ? fluted(s) : function (a) { mark.setAttribute('transform', 'rotate(' + a + ' 50 50)'); };
    if (!src.pedalKnobs) {
      svg('circle', { cx: 50, cy: 52, r: 31, 'class': 'under' }, s); svg('circle', { cx: 50, cy: 50, r: 31, 'class': 'cap' }, s); svg('circle', { cx: 50, cy: 50, r: 24, 'class': 'top' }, s);
      mark = svg('line', { x1: 50, x2: 50, y1: 21, y2: 34, 'class': 'mark' }, s);
    }
    var lab = el('div', 'clab'), val = el('div', 'cval');
    lab.appendChild(el('span', '', name(p))); var chip = src.chip && src.chip(i); if (chip) lab.appendChild(chip); c.appendChild(lab); c.appendChild(val);
    c.show = function () {
      var v = src.get(i), t = C.turn(p, v), w = (src.say || C.say)(p, v) || src.fmt(i, v); point(-135 + 270 * t);
      var z = p.min < 0 && p.max > 0 && p.max / -p.min > 0.3 && p.min > -60 ? C.turn(p, 0) : 0;   // round 0 for a setting that goes both ways
      lit.setAttribute('d', Math.abs(t - z) < 0.004 ? '' : arc(Math.min(t, z), Math.max(t, z), 45)); val.textContent = w; s.setAttribute('aria-valuenow', v); s.setAttribute('aria-valuetext', w);
    };
    function to(t) { src.set(i, C.value(p, t)); c.show(); after(); }
    var t0 = 0, wt = null; if (src.off) return c;
    drag(s, s, function (_x, y, ev, _x0, y0) { var g = (y0 - y) * size / k / (ev.shiftKey ? 900 : 180); to(t0 + g); }, src.done, function () { t0 = C.turn(p, src.get(i)); });
    s.addEventListener('dblclick', function () { if (p.default === undefined) return; src.set(i, p.default); src.done(); c.show(); after(); });
    s.addEventListener('wheel', function (e) { e.preventDefault(); to(C.turn(p, src.get(i)) - e.deltaY / (e.shiftKey ? 6000 : 1200)); clearTimeout(wt); wt = setTimeout(src.done, 300); }, { passive: false });
    s.addEventListener('keydown', function (e) {
      var d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key]; if (!d) return;
      e.preventDefault(); to(C.turn(p, src.get(i)) + d * (e.shiftKey ? 0.002 : 0.02)); src.done();
    });
    s.appendChild(svg('title', {})).textContent = name(p) + ': drag up or down, Shift for fine steps, double-click to go back to the start';
    return c;
  }
  // a setting with named choices: one button each
  function choice(src, i, after) {
    var p = src.params[i], c = el('div', 'cchoice'), row = el('div', 'cseg'), list = src.choices(i) || ['Off', 'On'], lo = typeof src.get(i) === 'boolean' ? 0 : p.min || 0;
    var lab = el('div', 'clab'); lab.appendChild(el('span', '', name(p))); var chip = src.chip && src.chip(i); if (chip) lab.appendChild(chip);
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', name(p));
    var bs = list.map(function (t, n) { var b = el('button', '', t); b.type = 'button'; b.disabled = !!src.off; b.onclick = function () { src.done(); src.set(i, typeof src.get(i) === 'boolean' ? n === 1 : lo + n); src.done(); c.show(); after(); }; row.appendChild(b); return b; });
    c.appendChild(lab); c.appendChild(row);
    c.show = function () { var v = src.get(i), n = typeof v === 'boolean' ? +v : v - lo; bs.forEach(function (b, k) { b.classList.toggle('on', k === n); b.setAttribute('aria-pressed', String(k === n)); }); };
    return c;
  }

  // the needle: an amber-lit scale in the theme's own frame; 0 on the right, more gain reduction to the left
  function meter(max, width, label) {
    var W = 260, H = 132, id = 'cm' + ++uid, s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: width, height: width * H / W, 'class': 'cmeter', role: 'img', 'aria-label': 'Gain reduction' }), X = W / 2, Y = 178, R = 132, SW = 38;
    var d = svg('defs', {}, s), g = svg('radialGradient', { id: id, cx: '50%', cy: '78%', r: '85%' }, d);
    [['0%', '#ffe7a4'], ['45%', '#ffc04d'], ['100%', '#c86a12']].forEach(function (x) { svg('stop', { offset: x[0], 'stop-color': x[1] }, g); });
    var sh = svg('linearGradient', { id: id + 's', x1: 0, y1: 0, x2: 0, y2: 1 }, d); [['0%', '#000', 0.42], ['14%', '#000', 0.08], ['100%', '#000', 0]].forEach(function (x) { svg('stop', { offset: x[0], 'stop-color': x[1], 'stop-opacity': x[2] }, sh); });
    var gl = svg('linearGradient', { id: id + 'g', x1: 0, y1: 0, x2: 0.7, y2: 1 }, d); [['0%', 0.34], ['38%', 0.05], ['39%', 0]].forEach(function (x) { svg('stop', { offset: x[0], 'stop-color': '#fff', 'stop-opacity': x[1] }, gl); });
    var cp = svg('clipPath', { id: id + 'c' }, d); svg('rect', { x: 9, y: 9, width: W - 18, height: H - 18, rx: 5 }, cp);
    svg('rect', { x: 1, y: 1, width: W - 2, height: H - 2, rx: 10, 'class': 'frame' }, s);
    var f = svg('g', { 'clip-path': 'url(#' + id + 'c)' }, s); svg('rect', { x: 9, y: 9, width: W - 18, height: H - 18, fill: 'url(#' + id + ')', 'class': 'face' }, f);
    function pos(t, r) { var a = (2 * t - 1) * SW * Math.PI / 180; return [X + r * Math.sin(a), Y - r * Math.cos(a)]; }
    var a = pos(0, R), b = pos(1, R); svg('path', { d: 'M' + a + 'A' + R + ' ' + R + ' 0 0 1 ' + b, 'class': 'ink' }, f);
    (max <= 20 ? [0, 1, 2, 3, 5, 7, 10, 15, 20] : max <= 30 ? [0, 1, 3, 5, 10, 15, 20, 30] : [0, 1, 3, 5, 10, 15, 20, 30, 40]).forEach(function (v) {
      var t = C.needle(-v, max), u = pos(t, R), w = pos(t, R + 8), q = pos(t, R + 18); svg('line', { x1: u[0], y1: u[1], x2: w[0], y2: w[1], 'class': 'ink' }, f); if (v !== 1 || max <= 20) text(f, q[0], q[1] + 3, v, { 'class': 'num' }); });
    text(f, X, 82, label || 'GAIN REDUCTION', { 'class': 'cap2' }); text(f, X, 95, 'dB', { 'class': 'cap2' });
    var shd = svg('line', { x1: X + 2, y1: Y - 40, x2: X + 2, y2: Y - R - 3, 'class': 'nsh' }, f), nd = svg('line', { x1: X, y1: Y - 40, x2: X, y2: Y - R - 5, 'class': 'nd' }, f);
    svg('rect', { x: 9, y: 9, width: W - 18, height: H - 18, fill: 'url(#' + id + 's)' }, f); svg('rect', { x: 9, y: 9, width: W - 18, height: H - 18, fill: 'url(#' + id + 'g)' }, f);
    s.at = function (g2) { var deg = (2 * C.needle(g2, max) - 1) * SW; nd.setAttribute('transform', 'rotate(' + deg + ' ' + X + ' ' + Y + ')'); shd.setAttribute('transform', 'translate(0 2) rotate(' + deg + ' ' + X + ' ' + Y + ')'); };
    s.at(0); return s;
  }

  // the curve: level in along the bottom, level out up the side. 1: the threshold (sideways; wheel: the knee). 2: the ratio (up and down)
  function curve(src, lay, W, H, after) {
    var pt = src.params[lay.thr], top = Math.max(0, Math.ceil(pt.max / 6) * 6), bot = -60, L = 34, R = W - 12, T = 12, B = H - 24, get = src.get;
    var X = function (d) { return L + (d - bot) / (top - bot) * (R - L); }, DX = function (x) { return bot + (x - L) / (R - L) * (top - bot); }, Y = function (d) { return B - (d - bot) / (top - bot) * (B - T); }, DY = function (y) { return bot + (B - y) / (B - T) * (top - bot); };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, 'class': 'ccurve', role: 'group', 'aria-label': 'Compression curve, worked out from the settings' });
    for (var d = bot; d <= top; d += 12) { svg('line', { x1: X(d), x2: X(d), y1: T, y2: B, 'class': 'grid' }, s); svg('line', { x1: L, x2: R, y1: Y(d), y2: Y(d), 'class': 'grid' }, s); if (d < top || top % 12 === 0) { text(s, X(d), H - 8, d); if (d > bot) text(s, L - 5, Y(d) + 4, d, { 'text-anchor': 'end' }); } }
    svg('line', { x1: X(bot), y1: Y(bot), x2: X(top), y2: Y(top), 'class': 'one' }, s);
    var g = svg('g', { 'class': 'live' }, s), area = svg('path', { 'class': 'less' }, g), line = svg('path', { 'class': 'sum' }, g), tl = svg('line', { y1: T, y2: B, 'class': 'thr' }, g), dot = svg('circle', { r: 6, 'class': 'now', visibility: 'hidden' }, g);
    function node(n, label) { var e = svg('g', { 'class': 'node', tabindex: src.off ? -1 : 0, role: 'slider', 'aria-label': label }, s); svg('circle', { r: 13, fill: COL[n === 1 ? 2 : 1], stroke: COL[n === 1 ? 2 : 1] }, e); text(e, 0, 4.5, n); return e; }
    var n1 = node(1, 'Threshold'), n2 = node(2, 'Ratio'), ox = 0, oy = 0, wt = null, pr = src.params[lay.ratio], tip = text(s, L + 8, T + 16, '', { 'class': 'tip', 'text-anchor': 'start' });
    var K = function () { return get(lay.knee); }, RT = function () { return C.ratio(pr, get(lay.ratio)); };
    function setT(v) { src.set(lay.thr, clamp(v, pt.min, pt.max)); }
    if (!src.off) {
      drag(n1, s, function (x) { setT(DX(x + ox)); after(); }, src.done, function (p) { ox = X(Math.max(bot, get(lay.thr))) - p[0]; });
      drag(n2, s, function (_x, y) { var t = get(lay.thr), o = clamp(DY(y + oy), t + 0.001, top); src.set(lay.ratio, C.ratioTo(pr, clamp((top - t) / (o - t), 1, 1000))); after(); }, src.done, function (p) { oy = n2.at - p[1]; });
      n1.addEventListener('wheel', function (e) { e.preventDefault(); var q = src.params[lay.knee]; src.set(lay.knee, clamp(K() - e.deltaY / 60, q.min, q.max)); after(); clearTimeout(wt); wt = setTimeout(src.done, 300); }, { passive: false });
      n1.addEventListener('dblclick', function () { if (pt.default !== undefined) { src.set(lay.thr, pt.default); src.done(); after(); } });
      n2.addEventListener('dblclick', function () { if (pr.default !== undefined) { src.set(lay.ratio, pr.default); src.done(); after(); } });
      n1.addEventListener('keydown', function (e) { var k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!k) return; e.preventDefault(); setT(get(lay.thr) + k * (e.shiftKey ? 0.1 : 1)); src.done(); after(); });
      n2.addEventListener('keydown', function (e) { var k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!k) return; e.preventDefault(); src.set(lay.ratio, clamp(get(lay.ratio) + k * (src.isInt(lay.ratio) ? 1 : e.shiftKey ? 0.1 : 1), pr.min, pr.max)); src.done(); after(); });
    }
    s.show = function () {
      var t = get(lay.thr), r = RT(), k = K(), a = [], up = []; for (var i = 0; i <= 120; i++) { var x = bot + (top - bot) * i / 120, o = Math.max(bot, C.out(x, t, r, k)); a.push(X(x).toFixed(1) + ' ' + Y(o).toFixed(1)); }
      line.setAttribute('d', 'M' + a.join('L')); area.setAttribute('d', 'M' + a.join('L') + 'L' + X(top) + ' ' + Y(top) + 'Z');
      var tx = X(Math.max(bot, t)); tl.setAttribute('x1', tx); tl.setAttribute('x2', tx); n1.setAttribute('transform', 'translate(' + tx + ' ' + Y(Math.max(bot, C.out(Math.max(bot, t), t, r, k))) + ')');
      n2.at = Y(clamp(C.out(top, t, r, k), bot, top)); n2.setAttribute('transform', 'translate(' + (R - 13) + ' ' + n2.at + ')');
      n1.setAttribute('aria-valuetext', t.toFixed(1) + ' dB'); n2.setAttribute('aria-valuetext', C.say(pr, get(lay.ratio))); tip.textContent = 'Threshold ' + t.toFixed(1) + ' dB   Ratio ' + C.say(pr, get(lay.ratio));
    };
    s.gain = function (v) { var x = v < -0.2 ? C.inFor(-v, get(lay.thr), RT(), K(), top) : null; dot.setAttribute('visibility', x === null ? 'hidden' : 'visible'); if (x !== null) { dot.setAttribute('cx', X(x)); dot.setAttribute('cy', Y(C.out(x, get(lay.thr), RT(), K()))); } };
    return s;
  }

  // three bands: drag a crossover sideways, a band's threshold up and down. What the pedal turns down hangs from the top of each band
  function bands(src, lay, W, H, after) {
    var L = 38, R = W - 12, T = 12, B = H - 24, get = src.get, FL = 20, X = function (f) { return L + Math.log(f / FL) / Math.log(1000) * (R - L); }, FX = function (x) { return FL * Math.pow(1000, (x - L) / (R - L)); };
    var Y = function (d) { return T + -d / 80 * (B - T); }, DY = function (y) { return -(y - T) / (B - T) * 80; };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'group', 'aria-label': 'The three bands, their thresholds and crossovers' });
    var g = svg('g', { 'class': 'live' }, s), fills = lay.bands.map(function (_, i) { return svg('rect', { fill: COL[i], 'class': 'fill', y: T }, g); }), hang = lay.bands.map(function (_, i) { return svg('rect', { fill: COL[i], 'class': 'hang', y: T, height: 0 }, g); });
    [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].forEach(function (f) { svg('line', { x1: X(f), x2: X(f), y1: T, y2: B, 'class': 'grid' }, s); text(s, X(f), H - 7, f >= 1000 ? f / 1000 + 'k' : f); });
    [0, -20, -40, -60, -80].forEach(function (d) { svg('line', { x1: L, x2: R, y1: Y(d), y2: Y(d), 'class': 'grid' }, s); text(s, L - 5, Y(d) + 4, d, { 'text-anchor': 'end' }); });
    var names = lay.bands.map(function (b) { return text(s, 0, B - 8, b.n, { 'class': 'tip' }); });
    var xs = lay.x.map(function (ix, n) {
      var e = svg('g', { 'class': 'xover', tabindex: src.off ? -1 : 0, role: 'slider', 'aria-label': name(src.params[ix]) }, s), p = src.params[ix], ox = 0; svg('rect', { x: -9, y: T, width: 18, height: B - T, fill: 'transparent' }, e); svg('line', { x1: 0, x2: 0, y1: T, y2: B }, e); svg('rect', { x: -5, y: T + 4, width: 10, height: 18, rx: 3, 'class': 'grip' }, e);
      if (src.off) return e;
      drag(e, s, function (x) { src.set(ix, clamp(FX(x + ox), p.min, p.max)); after(); }, src.done, function (q) { ox = X(get(ix)) - q[0]; });
      e.addEventListener('dblclick', function () { if (p.default !== undefined) { src.set(ix, p.default); src.done(); after(); } });
      e.addEventListener('keydown', function (k) { var d = { ArrowRight: 1, ArrowLeft: -1 }[k.key]; if (!d) return; k.preventDefault(); src.set(ix, clamp(get(ix) * Math.pow(k.shiftKey ? 1.006 : 1.03, d), p.min, p.max)); src.done(); after(); });
      return e;
    });
    var ths = lay.bands.map(function (b, i) {
      var e = svg('g', { 'class': 'node bthr', tabindex: src.off ? -1 : 0, role: 'slider', 'aria-label': b.n + ' threshold' }, s), p = src.params[b.thr], oy = 0; e.l = svg('line', { y1: 0, y2: 0, stroke: COL[i] }, e); e.h = svg('rect', { y: -9, height: 18, fill: 'transparent' }, e); e.c = svg('circle', { r: 11, fill: COL[i], stroke: COL[i] }, e);
      if (src.off) return e;
      drag(e, s, function (_x, y) { src.set(b.thr, clamp(DY(y + oy), p.min, p.max)); after(); }, src.done, function (q) { oy = Y(get(b.thr)) - q[1]; });
      e.addEventListener('dblclick', function () { if (p.default !== undefined) { src.set(b.thr, p.default); src.done(); after(); } });
      e.addEventListener('keydown', function (k) { var d = { ArrowUp: 1, ArrowDown: -1 }[k.key]; if (!d) return; k.preventDefault(); src.set(b.thr, clamp(get(b.thr) + d * (k.shiftKey ? 0.1 : 1), p.min, p.max)); src.done(); after(); });
      return e;
    });
    xs.forEach(function (e) { s.appendChild(e); });       // on top, so a threshold line never covers a crossover
    s.show = function () {
      var e = [L, X(get(lay.x[0])), X(get(lay.x[1])), R];
      xs.forEach(function (x, n) { x.setAttribute('transform', 'translate(' + e[n + 1] + ' 0)'); x.setAttribute('aria-valuetext', src.fmt(lay.x[n], get(lay.x[n]))); });
      lay.bands.forEach(function (b, i) {
        var y = Y(get(b.thr)), w = Math.max(0, e[i + 1] - e[i]), m = e[i] + w / 2; [fills[i], hang[i]].forEach(function (r) { r.setAttribute('x', e[i]); r.setAttribute('width', w); }); fills[i].setAttribute('y', y); fills[i].setAttribute('height', B - y);
        names[i].setAttribute('x', m); ths[i].setAttribute('transform', 'translate(0 ' + y + ')'); ths[i].l.setAttribute('x1', e[i]); ths[i].l.setAttribute('x2', e[i + 1]); ths[i].h.setAttribute('x', e[i]); ths[i].h.setAttribute('width', w); ths[i].c.setAttribute('cx', m); ths[i].setAttribute('aria-valuetext', get(b.thr).toFixed(1) + ' dB');
      });
    };
    s.gain = function (v, i) { hang[i].setAttribute('height', Math.max(0, Math.min(80, -v || 0)) / 80 * (B - T)); };
    return s;
  }
  function bandCards(src, lay, after) {
    var box = el('div', 'eqcards'); box.show = function () { box.querySelectorAll('input').forEach(function (n) { n.show(); }); };
    lay.bands.forEach(function (b, i) {
      var c = el('div', 'eqband'); c.style.setProperty('--c', COL[i]); c.appendChild(el('h3', '', b.n));
      [['Threshold (dB)', b.thr], ['Gain (dB)', b.gain]].concat(i === 0 ? [['Up to (Hz)', lay.x[0]]] : i === 2 ? [['From (Hz)', lay.x[1]]] : []).forEach(function (x) {
        var p = src.params[x[1]], r = el('div', 'eqf'), l = el('span', 'l', x[0]), n = el('input'), dec = /Hz/.test(x[0]) ? 0 : 1, chip = src.chip && src.chip(x[1]); if (chip) l.appendChild(chip); r.appendChild(l);
        n.type = 'number'; n.min = p.min; n.max = p.max; n.step = dec ? 0.1 : 1; n.disabled = !!src.off; n.setAttribute('aria-label', b.n + ' ' + x[0]); n.title = p.min + ' to ' + p.max;
        n.show = function (force) { if (force || n.ownerDocument.activeElement !== n) n.value = +src.get(x[1]).toFixed(dec); };
        n.onchange = function () { if (n.value !== '' && isFinite(+n.value)) { src.set(x[1], clamp(+n.value, p.min, p.max)); src.done(); } n.show(true); after(); }; n.onkeydown = function (e) { e.stopPropagation(); if (e.key === 'Enter') n.blur(); };
        r.appendChild(n); c.appendChild(r);
      });
      box.appendChild(c);
    });
    return box;
  }

  // opts: {width, height, buttons, note}
  function comp(src, o) {
    src.pedalKnobs = src.layout.face === 'pedal';     // the rack units keep their studio dials
    var lay = src.layout, box = el('div', 'eqp cmp ' + lay.face + (src.on === false ? ' eqoff' : '')), face = el('div', 'cface'), parts = [], pics = [], W = o.width, small = 58; box.style.setProperty('--tint', 'var(--' + lay.tint + ')');
    var after = function () { parts.forEach(function (x) { x.show(); }); }, add = function (p, x) { parts.push(x); p.appendChild(x); return x; };
    var mw = Math.min(300, Math.max(190, Math.round(W * (lay.face === 'studio' ? 0.34 : lay.face === 'curve' && !src.isInt(lay.ratio) ? 0.38 : 0.27)))), needle = lay.meters === 1 && o.needle !== false ? meter(lay.max, mw) : null, row = el('div', 'cdials');
    if (lay.face === 'studio') {
      var bigS = Math.min(150, Math.max(104, Math.round(W * 0.17))), mid = el('div', 'cmid'); add(face, dial(src, lay.big[0], bigS, after)); if (needle) mid.appendChild(needle); lay.sw.forEach(function (i) { add(mid, choice(src, i, after)); }); face.appendChild(mid); add(face, dial(src, lay.big[1], bigS, after)); box.appendChild(face);
    } else if (lay.face === 'curve') {
      var side = el('div', 'cside'), cw = Math.round((W - 14) * 0.5), H = o.height; pics.push(add(face, curve(src, lay, cw, H, after))); if (needle) side.appendChild(needle);
      if (src.isInt(lay.ratio)) add(side, choice(src, lay.ratio, after)); else add(row, dial(src, lay.ratio, small, after)); face.appendChild(side); box.appendChild(face);
    } else if (lay.face === 'bands') { pics.push(add(box, bands(src, lay, W, o.height, after))); add(box, bandCards(src, lay, after)); add(row, choice(src, lay.ratio, after)); lay.sw.forEach(function (i) { add(row, choice(src, i, after)); });
    } else { if (needle) face.appendChild(needle); face.appendChild(row); box.appendChild(face); lay.sw.forEach(function (i) { add(row, choice(src, i, after)); }); small = lay.small.length > 4 ? 62 : 82; }
    lay.small.forEach(function (i) { add(row, dial(src, i, small, after)); }); if (lay.face !== 'pedal') box.appendChild(row);
    src.extras.forEach(function (x) { box.appendChild(x); });
    var note = el('p', 'hint cnote', o.note || ''), bar = el('div', 'eqbar below'); (o.buttons || []).forEach(function (b) { bar.appendChild(b); }); box.appendChild(note); box.appendChild(bar);
    // the needles: quick to move, slower to come back, drawn only while they move
    var now = [0, 0, 0], aim = [0, 0, 0], run = false;
    function step(was) { box.ownerDocument.defaultView.requestAnimationFrame(function (t) {
      var ms = Math.max(0, Math.min(100, t - (was || t - 16))), busy = false; if (!box.isConnected) { run = false; return; }
      now = now.map(function (v, i) { var d = aim[i] - v; v += d * (1 - Math.exp(-ms / (d < 0 ? 45 : 110))); if (Math.abs(aim[i] - v) < 0.03) v = aim[i]; else busy = true; return v; });
      if (needle) needle.at(now[0]); pics.forEach(function (p) { if (lay.meters === 3) now.forEach(function (v, i) { p.gain(v, i); }); else p.gain(now[0]); }); if (busy) step(t); else run = false; }); }
    box.gain = function (v) { aim = [0, 1, 2].map(function (i) { return v && isFinite(v[i]) ? Math.min(0, v[i]) : 0; }); box.classList.toggle('glive', !!v); if (!run) { run = true; step(0); } };
    box.say = function (t) { note.textContent = t; };
    after(); return box;
  }
  window.CompanionPanels.comp = comp;
  window.CompanionPanels.parts = { svg: svg, text: text, el: el, clamp: clamp, drag: drag, dial: dial, choice: choice };   // for the delays (delaypanel.js)
})();
