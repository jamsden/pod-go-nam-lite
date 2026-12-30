// The cab panel: the speaker from the front with a ball for the mic's position, beside a cut-away from the side with the mic itself.
// The side view is to scale, in inches. cab.js says which settings the cab has; the dials and lists are the other panels'.
(function () {
  'use strict';
  var C = window.PGCab, U = window.CompanionPanels.parts, svg = U.svg, text = U.text, el = U.el, clamp = U.clamp, uid = 0;
  function grad(d, kind, id, at, stops) { var g = svg(kind, Object.assign({ id: id }, at), d); stops.forEach(function (x) { svg('stop', { offset: x[0], 'stop-color': x[1] }, g); }); return 'url(#' + id + ')'; }

  // ---- the microphones, each in units of its own, the front of the mic at 0,0. End-on ones lie to the right; side ones stand below.
  // They are drawn small and all about as big as each other, not to the speaker's scale: the picture is about where they are
  var MICSIZE = { stick: [6.2, 1.26], slot: [7, 1.9], tube: [6.7, 2], ball: [6, 1.7], egg: [5, 3.7], pencil: [4.3, 0.84], box: [1.15, 4.6], slim: [1, 6], paddle: [2.2, 6.6], tall: [2.1, 6.7], large: [2.24, 7.2] };
  function micScale(sh, len) { var m = MICSIZE[sh] || MICSIZE.large, big = Math.max(m[0], m[1]); return Math.min(len / big, 0.6 * len / Math.sqrt(m[0] * m[1])); }
  function micArt(g, sh, f) {
    var r = function (x, y, w, h, rx, fill, cls) { return svg('rect', { x: x, y: y, width: w, height: h, rx: rx, fill: fill, 'class': cls || 'mk' }, g); }, p = function (d, fill, cls) { return svg('path', { d: d, fill: fill, 'class': cls || 'mk' }, g); };
    var slots = function (x, y0, y1, n, gap) { for (var i = 0; i < n; i++) svg('line', { x1: x + i * gap, x2: x + i * gap, y1: y0, y2: y1, 'class': 'ms' }, g); }, bars = function (y, x0, x1, n, gap) { for (var i = 0; i < n; i++) svg('line', { x1: x0, x2: x1, y1: y + i * gap, y2: y + i * gap, 'class': 'ms' }, g); };
    if (sh === 'stick') { p('M1.25 -.62 L2.1 -.5 L6 -.42 Q6.2 -.42 6.2 -.2 V.2 Q6.2 .42 6 .42 L2.1 .5 L1.25 .62 Z', f.body); r(0, -.6, 1.3, 1.2, .16, f.dark); slots(.25, -.45, .45, 5, .2); r(1.25, -.63, .16, 1.26, .05, f.steel); }
    else if (sh === 'slot') { p('M0 -.7 Q0 -.95 .3 -.95 H2.6 L6.6 -.8 Q7 -.75 7 -.5 V.5 Q7 .75 6.6 .8 L2.6 .95 H.3 Q0 .95 0 .7 Z', f.body); r(.18, -.8, 2.1, 1.6, .2, f.steel); slots(.45, -.65, .65, 6, .3); }
    else if (sh === 'tube') { r(1.7, -.95, 5, 1.9, .3, f.body); r(0, -1, 2, 2, .55, f.dark); slots(.45, -.75, .75, 4, .32); r(1.9, -1, .16, 2, .05, f.steel); r(5.7, -.95, .14, 1.9, 0, f.dark); }
    else if (sh === 'ball') { p('M1.4 -.55 L6 -.4 V.4 L1.4 .55 Z', f.body); svg('circle', { cx: .85, cy: 0, r: .85, fill: f.steel, 'class': 'mk' }, g); slots(.35, -.55, .55, 4, .32); r(1.45, -.6, .16, 1.2, .05, f.dark); }
    else if (sh === 'egg') { p('M0 0 C0 -1.5 1 -1.85 2.2 -1.7 C3.8 -1.5 4.8 -.9 5 0 C4.8 .9 3.8 1.5 2.2 1.7 C1 1.85 0 1.5 0 0 Z', f.body); p('M0 0 C0 -1.5 .8 -1.75 1.5 -1.75 V1.75 C.8 1.75 0 1.5 0 0 Z', f.steel); slots(.5, -1.1, 1.1, 3, .35); }
    else if (sh === 'pencil') { r(0, -.42, 4.3, .84, .12, f.steel); slots(.18, -.32, .32, 3, .14); slots(.95, -.32, .32, 3, .14); }
    else if (sh === 'box') { r(.15, -.9, 1, 4.6, .3, f.body); r(0, -.8, .75, 1.9, .25, f.dark); bars(-.5, .12, .62, 5, .3); }
    else if (sh === 'slim') { r(0, -1.5, 1, 6, .3, f.steel); r(.14, -1.1, .72, 2.4, .1, f.dark); bars(-.85, .22, .78, 7, .31); r(0, 2, 1, .14, 0, f.dark); }
    else if (sh === 'paddle') { p('M0 -1.5 Q0 -2 .5 -2 H1.7 Q2.2 -2 2.2 -1.5 V1.5 Q2.2 2 1.7 2 H.5 Q0 2 0 1.5 Z', f.dark); bars(-1.6, .2, 2, 11, .32); p('M.6 2 H1.6 L1.4 4.6 H.8 Z', f.body); }
    else if (sh === 'tall') { r(0, -2.1, 2.1, 4.2, .9, f.steel); bars(-1.5, .25, 1.85, 10, .33); r(.15, 2, 1.8, 2.6, .25, f.body); }
    else { p('M.2 1.2 H2 L1.75 5.2 Q1.7 5.5 1.4 5.5 H.8 Q.5 5.5 .45 5.2 Z', f.body); p('M0 1.3 V-1 Q0 -1.7 .7 -1.7 H1.5 Q2.2 -1.7 2.2 -1 V1.3 Z', f.steel); bars(-1.2, .2, 2, 8, .3); r(-.02, 1.2, 2.24, .22, .05, f.dark); }
  }

  function pictures(src, lay, W, H, after) {
    var box = el('div', 'dtop'), get = src.get, both = lay.pos !== undefined, fw = both ? Math.round(H * 0.94) : 0, sw = W - (both ? fw + 12 : 0), pd = src.params[lay.dist], id = 'cb' + ++uid, nodes = [], front, F;
    var put = function (i, v) { var p = src.params[i]; src.set(i, clamp(v, p.min, p.max)); }, snapPos = function (v) { return Math.round(v * 100) / 100; }, snapDist = function (v) { return Math.round(v / lay.step) * lay.step; };
    function defs(s, k) {
      var d = svg('defs', {}, s), q = function (kind, n, at, st) { return grad(d, kind, id + k + n, at, st); }, v = { x1: 0, y1: 0, x2: 0, y2: 1 };
      return { cone: q('radialGradient', 'a', { cx: '46%', cy: '42%', r: '62%' }, [['0%', '#1a1917'], ['45%', '#35322d'], ['82%', '#4c4841'], ['100%', '#2a2825']]), cap: q('radialGradient', 'b', { cx: '36%', cy: '30%', r: '78%' }, [['0%', '#7c776d'], ['40%', '#46423c'], ['100%', '#1b1a18']]), rim: q('linearGradient', 'c', { x1: 0, y1: 0, x2: 1, y2: 1 }, [['0%', '#c9ccd0'], ['35%', '#7b8086'], ['60%', '#a5a9ae'], ['100%', '#44484d']]),
        ball: q('radialGradient', 'd', { cx: '34%', cy: '28%', r: '80%' }, [['0%', '#ffffff'], ['30%', '#d5dade'], ['75%', '#7d858d'], ['100%', '#454b52']]), steel: q('linearGradient', 'e', v, [['0%', '#e3e6e9'], ['30%', '#a9afb6'], ['65%', '#6c737b'], ['100%', '#9ba1a8']]), body: q('linearGradient', 'f', v, [['0%', '#7d828a'], ['22%', '#4e535a'], ['60%', '#2c3036'], ['100%', '#454a51']]), dark: q('linearGradient', 'g', v, [['0%', '#565b62'], ['35%', '#24282d'], ['100%', '#33383e']]),
        paper: q('linearGradient', 'h', v, [['0%', '#57524a'], ['50%', '#2d2a26'], ['100%', '#4a463f']]), magnet: q('linearGradient', 'i', v, [['0%', '#8b9096'], ['25%', '#595e64'], ['100%', '#2c3035']]) };
    }
    // a mark to drag. go(x, y) in the picture's units; keys(right, up, fine)
    function node(s, name, go, keys, back) {
      var g = svg('g', { 'class': 'cmic', tabindex: src.off ? -1 : 0, role: 'slider', 'aria-label': name }, s), ox = 0, oy = 0; g.appendChild(svg('title', {})); nodes.push(g); if (src.off) return g;
      U.drag(g, s, function (x, y) { go(x + ox, y + oy); after(); }, function () { src.done(); after(); }, function (p) { ox = g.x - p[0]; oy = g.y - p[1]; });
      g.addEventListener('dblclick', function () { back(); src.done(); after(); });
      g.addEventListener('keydown', function (e) { var k = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!k) return; e.preventDefault(); keys(k[0], k[1], e.shiftKey ? 1 : 5); src.done(); after(); });
      return g;
    }
    function set(g, x, y, say) { g.x = x; g.y = y; g.setAttribute('aria-valuetext', say); g.querySelector('title').textContent = g.getAttribute('aria-label') + ': ' + say; }
    function first(i) { var p = src.params[i]; if (p.default !== undefined) src.set(i, p.default); }

    if (both) {
      front = svg('svg', { viewBox: '0 0 ' + fw + ' ' + H, width: fw, height: H, 'class': 'cbfront', role: 'group', 'aria-label': 'The speaker from the front' }); F = defs(front, 'f');
      var cx = fw / 2, R = Math.min(fw / 2 - 10, (H - 34) / 2 - 4), cy = R + 8, cr = R * 0.8, edge = cr, ry = H - 20;
      svg('circle', { cx: cx, cy: cy, r: R, fill: F.rim, 'class': 'cbrim' }, front); for (var n = 0; n < 8; n++) { var a = (n + 0.5) * Math.PI / 4; svg('circle', { cx: cx + Math.cos(a) * R * 0.93, cy: cy + Math.sin(a) * R * 0.93, r: R * 0.026, 'class': 'cbscrew' }, front); }
      svg('circle', { cx: cx, cy: cy, r: R * 0.86, 'class': 'cbroll' }, front); [0.835, 0.81].forEach(function (k) { svg('circle', { cx: cx, cy: cy, r: R * k, 'class': 'cbroll2' }, front); });
      svg('circle', { cx: cx, cy: cy, r: cr * 0.98, fill: F.cone }, front); [0.86, 0.74, 0.62].forEach(function (k) { svg('circle', { cx: cx, cy: cy, r: cr * k, 'class': 'cbrib' }, front); }); svg('circle', { cx: cx, cy: cy, r: cr * lay.cap, fill: F.cap, 'class': 'cbcap' }, front);
      svg('line', { x1: cx, x2: cx + edge, y1: cy, y2: cy, 'class': 'cbaxis' }, front); svg('line', { x1: cx, x2: cx + edge, y1: ry, y2: ry, 'class': 'cbrule' }, front);
      for (var m = 0; m <= 10; m++) svg('line', { x1: cx + edge * m / 10, x2: cx + edge * m / 10, y1: ry, y2: ry - (m % 5 ? 4 : 7), 'class': 'cbrule' }, front);
      text(front, cx, H - 5, 'Center'); text(front, cx + edge, H - 5, 'Edge'); text(front, 4, H - 5, 'Position', { 'text-anchor': 'start', 'class': 'tip' });
      if (lay.known) svg('title', {}, svg('line', { x1: cx + edge * lay.cap, x2: cx + edge * lay.cap, y1: ry, y2: ry - 10, 'class': 'cbcapl' }, front)).textContent = 'The edge of the dust cap';
      if (src.other && src.other.pos !== null) { var g2 = svg('g', { 'class': 'cbother', transform: 'translate(' + (cx + edge * src.other.pos).toFixed(1) + ' ' + cy + ')' }, front); svg('circle', { r: 8, 'class': 'cbball' }, g2); text(g2, 0, 4, src.other.n, {}); }
      var drop = svg('line', { y1: cy, y2: ry, 'class': 'cbdrop' }, front), ball = node(front, 'Position', function (x) { put(lay.pos, snapPos((x - cx) / edge)); }, function (x, y, k) { put(lay.pos, get(lay.pos) + (x || y) * k / 100); }, function () { first(lay.pos); });
      svg('circle', { r: 20, fill: 'transparent' }, ball); svg('circle', { cx: 1.5, cy: 2, r: 8.5, 'class': 'cbshade' }, ball); svg('circle', { r: 8, fill: F.ball, 'class': 'cbball' }, ball);
      front.show = function () { var x = cx + edge * get(lay.pos); ball.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + cy + ')'); drop.setAttribute('x1', x); drop.setAttribute('x2', x); set(ball, x, cy, C.place(get(lay.pos))); };
      box.appendChild(front);
    }

    // the side: speaker cut in half on the left, a ruler in inches along the bottom
    var s = svg('svg', { viewBox: '0 0 ' + sw + ' ' + H, width: sw, height: H, 'class': 'cbside', role: 'group', 'aria-label': 'The cab cut through from the side, to scale' }); F = defs(s, 's');
    var ruler = H - 20, micLen = clamp(ruler * 0.24, 38, 58), depth = 5.2, K = Math.min((ruler - 22) / (lay.inch + 1.6), (sw - 24) / (depth + 12 + 6.8)), off = Math.max(0, (sw - 24 - (depth + 18.8) * K) / 2), x0 = 12 + off + depth * K, mid = 14 + (ruler - 22) / 2, hr = lay.inch / 2, coneR = hr * 0.8, X = function (d) { return x0 + d * K; }, top = mid - (hr + 0.7) * K, tall = (hr + 0.7) * 2 * K;
    svg('rect', { x: 6 + off, y: top, width: x0 - 6 - off, height: tall, rx: 6, 'class': 'cbbox' }, s);
    var u = svg('g', { transform: 'translate(' + x0 + ' ' + mid + ') scale(' + K + ')' }, s), P = function (d, fill, cls) { return svg('path', { d: d, fill: fill, 'class': cls }, u); }, vc = coneR * lay.cap;
    P('M-.45 ' + -hr * 0.95 + ' L-3 ' + -hr * 0.42 + ' V' + hr * 0.42 + ' L-.45 ' + hr * 0.95 + ' Z', 'none', 'cbbasket'); svg('rect', { x: -4.7, y: -hr * 0.46, width: 1.7, height: hr * 0.92, rx: 0.18, fill: F.magnet, 'class': 'mk' }, u); svg('rect', { x: -3.2, y: -vc * 0.9, width: 1.1, height: vc * 1.8, fill: F.steel, 'class': 'mk' }, u);
    P('M-2.3 ' + -vc + ' Q-1.2 ' + -coneR * 0.72 + ' -.25 ' + -coneR + ' L0 ' + -coneR + ' V' + coneR + ' L-.25 ' + coneR + ' Q-1.2 ' + coneR * 0.72 + ' -2.3 ' + vc + ' Z', F.paper, 'mk'); P('M-2.1 ' + -vc * 1.02 + ' Q-.9 0 -2.1 ' + vc * 1.02 + ' Z', F.cap, 'mk');
    [-1, 1].forEach(function (k) { P('M-.25 ' + k * coneR + ' Q.25 ' + k * (coneR + hr * 0.07) + ' -.25 ' + k * hr * 0.94, 'none', 'cbsur'); svg('rect', { x: -.42, y: k > 0 ? hr * 0.93 : -hr - 0.7, width: .42, height: 0.7 + hr * 0.07, 'class': 'cbbaffle' }, u); });
    svg('line', { x1: x0, x2: X(12), y1: mid, y2: mid, 'class': 'cbaxis' }, s); svg('line', { x1: x0, x2: X(12), y1: ruler, y2: ruler, 'class': 'cbrule' }, s);
    for (var q = 0; q <= 12; q++) { svg('line', { x1: X(q), x2: X(q), y1: ruler, y2: ruler - (q % 3 ? 4 : 7), 'class': 'cbrule' }, s); if (q % 3 === 0 && q) text(s, X(q), H - 5, q + '"'); } text(s, 6, H - 5, 'Distance', { 'text-anchor': 'start', 'class': 'tip' });
    if (src.other) { var z = src.other, zs = C.shape(z.mic), g3 = svg('g', { 'class': 'cbother', transform: 'translate(' + X(z.dist).toFixed(1) + ' ' + (mid - (z.pos || 0) * coneR * K).toFixed(1) + ') scale(' + micScale(zs, micLen).toFixed(3) + ') rotate(' + (z.angle >= 22.5 ? (C.side(zs) ? -45 : 45) : 0) + ')' }, s); micArt(g3, zs, F); }
    var drop2 = svg('line', { y2: ruler, 'class': 'cbdrop' }, s), mic = node(s, both ? 'Microphone: distance and position' : 'Microphone: distance', function (x, y) { put(lay.dist, snapDist((x - x0) / K)); if (both) put(lay.pos, snapPos((mid - y) / K / coneR)); },
      function (x, y, k) { if (x) put(lay.dist, get(lay.dist) + x * (k > 1 ? lay.step : 0.05)); if (y && both) put(lay.pos, get(lay.pos) + y * k / 100); }, function () { first(lay.dist); if (both) first(lay.pos); }), art = (svg('circle', { r: 20, fill: 'transparent' }, mic), svg('g', {}, mic)), was = null;
    s.show = function () {
      var nm = lay.mic === undefined ? '' : (src.choices(lay.mic) || [])[get(lay.mic) - (src.params[lay.mic].min || 0)] || '', sh = C.shape(nm), d = get(lay.dist), pos = both ? get(lay.pos) : 0, tilt = both && get(lay.angle) >= 22.5, x = X(d), y = mid - pos * coneR * K;
      if (sh !== was) { art.textContent = ''; micArt(art, sh, F); was = sh; }
      art.setAttribute('transform', 'scale(' + micScale(sh, micLen).toFixed(3) + ') rotate(' + (tilt ? (C.side(sh) ? -45 : 45) : 0) + ')'); mic.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')'); drop2.setAttribute('x1', x); drop2.setAttribute('x2', x); drop2.setAttribute('y1', y);
      set(mic, x, y, d.toFixed(2) + '"' + (both ? ', ' + C.place(pos) : ''));
    };
    box.appendChild(s); box.show = function () { if (front) front.show(); s.show(); }; return box;
  }

  // the cab itself, drawn (art/cabs.js), in a column of its own beside the speaker and the mic. Kept between redraws
  var live = {};
  function front(g, o, H) {
    var id = o.where || 'main', m = g.margin, k = Math.min(142 / (g.w + m[0] + m[2]), (H - 16) / (g.h + m[1] + m[3])), W = Math.floor(g.w * k), key = [g.model, W, o.ratio].join('|'), t = live[id];
    if (t && t.key !== key) { t.art.free(); t = null; }
    if (!t) t = live[id] = { key: key, art: window.PedalArt.withTime(g, { width: W, ratio: o.ratio, worn: o.worn }) }; else if (o.worn !== undefined) { t.art.onlook = null; t.art.look(o.worn); }
    t.art.onlook = o.onlook; var p = el('div', 'cabart artstage'); p.style.height = H + 'px'; p.appendChild(t.art.el); return p;
  }

  // opts: {width, height, buttons, worn, onlook(worn), where, ratio}
  function cab(src, o) {
    var lay = src.layout, box = el('div', 'eqp cmp dly cab' + (src.on === false ? ' eqoff' : '')), parts = [], W = o.width, set = src.set; box.style.setProperty('--tint', 'var(--accent)');
    src.set = function (i, v) { set(i, src.isInt(i) ? Math.round(v) : v); };
    var after = function () { parts.forEach(function (x) { x.show(); }); }, add = function (p, x) { parts.push(x); p.appendChild(x); return x; };
    if (src.head) box.appendChild(src.head);
    var pic = src.art && W >= 560 ? front(src.art, o, Math.round(clamp(o.height, 230, (W - 172) * 0.5))) : null, tall = Math.round(clamp(o.height, 230, pic ? (W - 172) * 0.5 : W * 0.46));
    if (pic) { var two = el('div', 'cabrow'); two.appendChild(pic); add(two, pictures(src, lay, W - 172, tall, after)); box.appendChild(two); } else add(box, pictures(src, lay, W, tall, after));
    var row = el('div', 'cdials'), pair = el('div', 'dsync cbpair'); if (lay.mic !== undefined) add(pair, U.pick(src, lay.mic, after));
    if (lay.angle !== undefined) add(pair, U.choice(Object.assign({}, src, { get: function (i) { return src.get(i) >= 22.5 ? 1 : 0; }, set: function (i, v) { src.set(i, v ? 45 : 0); }, choices: function () { return ['0°', '45°']; } }), lay.angle, after));
    if (pair.firstChild) row.appendChild(pair); lay.dials.forEach(function (i) { add(row, U.dial(src, i, 54, after)); }); box.appendChild(row);
    src.extras.forEach(function (x) { box.appendChild(x); });
    if (src.other) box.appendChild(el('p', 'hint cnote', 'Faded: cab ' + src.other.n + '\'s mic, ' + src.other.mic + ' on ' + src.other.name + (src.other.pos === null ? ', ' : ', position ' + C.place(src.other.pos) + ', ') + src.other.dist.toFixed(2) + '". Pick Cab ' + src.other.n + ' above to change it.'));
    var bar = el('div', 'eqbar below'); (o.buttons || []).forEach(function (b) { bar.appendChild(b); });
    box.appendChild(el('p', 'hint cnote', lay.pos === undefined ? 'Drag the mic closer or further away. The older cabs have no position or angle to set.' : 'Drag the ball for the position, or the mic for both position and distance. Double-click puts it back.')); box.appendChild(bar);
    after(); return box;
  }
  window.CompanionPanels.cab = cab;
  window.CompanionPanels.cabDrop = function (where) { if (live[where]) { live[where].art.free(); delete live[where]; } };
  window.CompanionPanels.cabLost = function () { live = {}; };
})();
