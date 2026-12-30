// The other effects drawn as kit (kit.js says which): a pedal's top with its knobs, a moving wave with a lamp, a reverb's tail, a
// gate's level line, a wah's treadle over its peak. The dials, lamps and lists are the compressors' and delays'.
(function () {
  'use strict';
  var K = window.PGKit, D = window.PGDelay, U = window.CompanionPanels.parts, svg = U.svg, text = U.text, el = U.el, clamp = U.clamp, uid = 0;
  // a dot to drag, or to move with the arrow keys; go(x, y, moved sideways, moved up or down)
  function node(s, src, label, name, col, go, keys, back, after, held) {
    var g = svg('g', { 'class': 'node', tabindex: src.off ? -1 : 0, role: 'slider', 'aria-label': name }, s), ox = 0, oy = 0; g.x = g.y = 0;
    svg('circle', { r: label.length > 1 ? 12 : 10.5, fill: col, stroke: col }, g); text(g, 0, 4, label, label.length > 1 ? { 'class': 'two' } : {}); var tt = svg('title', {}, g);
    g.at = function (x, y, say) { g.x = x; g.y = y; g.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')'); g.setAttribute('aria-valuetext', say); tt.textContent = name + ': ' + say; };
    if (src.off) return g;
    U.drag(g, s, function (x, y, _e, x0, y0) { go(x + ox, y + oy, Math.abs(x - x0) > 4, Math.abs(y - y0) > 4); after(); }, function () { held(false); src.done(); after(); }, function (p) { held(true); ox = g.x - p[0]; oy = g.y - p[1]; });
    g.addEventListener('pointerup', function () { held(false); }); g.addEventListener('pointercancel', function () { held(false); });
    g.addEventListener('dblclick', function () { back(); src.done(); after(); });
    g.addEventListener('keydown', function (e) { var k = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!k) return; e.preventDefault(); keys(k[0], k[1], e.shiftKey ? 0.2 : 1); src.done(); after(); });
    return g;
  }
  function putter(src) { return function (i, v) { if (i === undefined) return; var p = src.params[i]; src.set(i, clamp(v, p.min, p.max)); }; }
  function start(src, is) { is.forEach(function (i) { if (i !== undefined && src.params[i].default !== undefined) src.set(i, src.params[i].default); }); }
  function pic(W, H, name) { return svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, 'class': 'dline', role: 'group', 'aria-label': name }); }
  function sayOf(src, i) { var p = src.params[i], v = src.get(i); return src.say(p, v) || src.fmt(i, v); }

  // ---- left: a lamp that beats at the rate, and what the rate is
  function rateFace(src, lay) {
    var s = svg('svg', { viewBox: '0 0 220 200', 'class': 'dface', role: 'img', 'aria-label': 'Drawing of the effect' }); U.frame(s, 'var(--tint)');
    var led = U.lamp(s, 110, 30), l = U.lcd(s, 30, 50, 160, 66), dots = []; for (var k = 0; k < 9; k++) dots.push(svg('circle', { cx: 38 + k * 18, cy: 150, r: 5.4, 'class': 'kdot' }, s));
    text(s, 110, 182, 'ONE TURN', { 'class': 'dsmall' });
    s.show = function () {
      var T = K.period(lay, src.get, src.bpm), on = src.on !== false, sync = lay.sync && src.get(lay.sync.sync), sh = shapeName(src, lay), dep = lay.depth === undefined ? 1 : frac(src, lay.depth);
      l[0].textContent = sync ? src.noteName(src.get(lay.sync.note)) : sayOf(src, lay.rate); l[1].textContent = T === null ? 'no unit on this knob' : T === Infinity ? 'stopped' : D.secs(T) + ' a turn';
      U.beat(led, T === null ? 1 / K.guide(src.params[lay.rate], src.get(lay.rate)) * 2 : T === Infinity ? 0 : T, on);
      dots.forEach(function (d, k) { var v = K.wave(sh, k / 8.001, lay.duty === undefined ? undefined : src.get(lay.duty)); d.setAttribute('cy', 150 - (v - 0.5) * 24 * dep); d.style.opacity = on ? 0.35 + 0.65 * v : 0.25; });
    };
    return s;
  }
  function frac(src, i) { var p = src.params[i]; return clamp((src.get(i) - p.min) / ((p.max - p.min) || 1), 0, 1); }
  function shapeName(src, lay) { if (lay.shape === undefined) return 'Sine'; var v = src.get(lay.shape), c = src.choices(lay.shape) || []; return c[typeof v === 'boolean' ? +v : v - (src.params[lay.shape].min || 0)] || 'Sine'; }

  // ---- right: the wave against time. The dot is the end of the first turn: sideways its speed, up and down its depth
  function wavePic(src, lay, W, H, after) {
    var L = 16, R = W - 16, T = 34, B = H - 28, mid = (T + B) / 2, tall = (B - T) / 2 - 4, max = 1, hold = false, put = putter(src), pr = src.params[lay.rate], s = pic(W, H, 'The wave, drawn from the settings'), grid = svg('g', {}, s);
    svg('line', { x1: L, x2: R, y1: mid, y2: mid, 'class': 'daxis' }, s); var fill = svg('path', { 'class': 'kfill' }, s), line = svg('path', { 'class': 'kwave' }, s), tip = text(s, L, 20, '', { 'class': 'tip', 'text-anchor': 'start' });
    var X = function (t) { return L + t / max * (R - L); }, TX = function (x) { return clamp((x - L) / (R - L), 0.0005, 1) * max; }, synced = function () { return lay.sync && src.get(lay.sync.sync); };
    function rate(t) { if (synced()) src.set(lay.sync.note, D.noteFor(t, src.bpm)); else if (lay.hz) put(lay.rate, 1 / t); else put(lay.rate, K.guideTo(pr, 1 / t)); }
    function depth(y) { if (lay.depth === undefined) return; var p = src.params[lay.depth]; put(lay.depth, p.min + clamp((mid - y) / tall, 0, 1) * (p.max - p.min)); }
    var n = node(s, src, '1', lay.depth === undefined ? 'Speed' : 'Speed and ' + src.params[lay.depth].name.toLowerCase(), 'var(--eq4)', function (x, y, mx, my) { if (mx) rate(TX(x)); if (my) depth(y); },
      function (x, y, f) { if (x) { if (synced()) put(lay.sync.note, src.get(lay.sync.note) + x); else put(lay.rate, src.get(lay.rate) + x * (pr.max - pr.min) * (lay.hz ? 0.0067 : 0.02) * f); } if (y && lay.depth !== undefined) { var p = src.params[lay.depth]; put(lay.depth, src.get(lay.depth) + y * 0.02 * f * (p.max - p.min)); } },
      function () { start(src, [lay.rate, lay.depth]); }, after, function (h) { hold = h; });
    s.show = function () {
      var P = K.period(lay, src.get, src.bpm), real = P !== null, one = real ? P : 1 / K.guide(pr, src.get(lay.rate)), dep = lay.depth === undefined ? 0.8 : frac(src, lay.depth), sh = shapeName(src, lay), duty = lay.duty === undefined ? undefined : src.get(lay.duty);
      if (!hold) max = real ? K.span(lay, src.get, src.bpm) : 1; grid.textContent = '';
      if (real) { var sy = synced(), step = sy ? 60 / src.bpm : [0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10].filter(function (x) { return max / x <= W / 60; })[0] || 10; while (sy && max / step > W / 50) step *= 2;
        for (var k = 0; k * step <= max * 1.0001; k++) { var x = X(k * step); svg('line', { x1: x, x2: x, y1: T, y2: B, 'class': 'grid' }, grid); if (x < R - 34) text(grid, x, H - 10, sy ? Math.round(k * step * src.bpm / 60) : max < 1 ? Math.round(k * step * 1000) : +(k * step).toFixed(2)); }
        text(grid, R, H - 10, sy ? 'beats' : max < 1 ? 'ms' : 's', { 'text-anchor': 'end' }); }
      var a = [], turns = one === Infinity ? 0 : max / one, N = clamp(Math.round(turns * 48), 240, 2400); for (var i = 0; i <= N; i++) { var t = i / N * max, v = one === Infinity ? 0 : K.wave(sh, t / one + (/^(Sine|Triangle|Exp Sine)/.test(sh) ? 0.5 : 0), duty) * 2 - 1; a.push(X(t).toFixed(1) + ' ' + (mid - v * dep * tall).toFixed(1)); }
      line.setAttribute('d', 'M' + a.join('L')); fill.setAttribute('d', 'M' + L + ' ' + mid + 'L' + a.join('L') + 'L' + R + ' ' + mid + 'Z');
      n.at(clamp(X(one === Infinity ? max : one), L, R), clamp(mid - dep * tall, T, B), sayOf(src, lay.rate) + (lay.depth === undefined ? '' : ', ' + sayOf(src, lay.depth)));
      tip.textContent = (synced() ? src.noteName(src.get(lay.sync.note)) + ' = ' + D.secs(P) + ' at ' + (Math.round(src.bpm * 10) / 10) + ' BPM' : pr.name + ' ' + sayOf(src, lay.rate)) + (lay.depth === undefined ? '' : ' · ' + src.params[lay.depth].name + ' ' + sayOf(src, lay.depth)) + (lay.shape === undefined ? '' : ' · ' + sh) + (real ? '' : ' (not to scale)');
    };
    return s;
  }

  // ---- a rotary cabinet from above: the horn and the drum turn, faster or slower with the switch
  function rotary(src, lay, W, H) {
    var s = svg('svg', { viewBox: '0 0 420 200', width: W, height: H, 'class': 'dface', role: 'img', 'aria-label': 'Drawing of a rotary speaker' }), id = 'kr' + ++uid, d = svg('defs', {}, s), wood = U.grad(d, 'linearGradient', id + 'w', { x1: 0, y1: 0, x2: 0, y2: 1 }, [['0%', '#5b3720'], ['100%', '#2e1a0e']]), metal = U.grad(d, 'radialGradient', id + 'm', { cx: '35%', cy: '30%', r: '85%' }, [['0%', '#eceef1'], ['55%', '#8d949d'], ['100%', '#4a5058']]);
    svg('rect', { x: 1, y: 1, width: 418, height: 198, rx: 11, fill: wood, 'class': 'kwood' }, s);
    var spin = [[112, 'HORN'], [308, 'DRUM']].map(function (c, k) {
      svg('circle', { cx: c[0], cy: 90, r: 72, 'class': 'dhole' }, s); var g = svg('g', { 'class': 'dreel' }, s); g.style.transformOrigin = c[0] + 'px 90px';
      if (!k) [-1, 1].forEach(function (m) { svg('path', { d: 'M' + c[0] + ' 84 L' + (c[0] + m * 44) + ' 66 Q' + (c[0] + m * 60) + ' 90 ' + (c[0] + m * 44) + ' 114 L' + c[0] + ' 96 Z', fill: metal, opacity: m < 0 ? 0.6 : 1 }, g); });
      else { svg('circle', { cx: c[0], cy: 90, r: 60, fill: metal, opacity: 0.55 }, g); svg('path', { d: 'M' + c[0] + ' 90 L' + (c[0] + 60) + ' 90 A60 60 0 0 1 ' + (c[0] - 30) + ' 142 Z', 'class': 'dhole' }, g); }
      svg('circle', { cx: c[0], cy: 90, r: 9, fill: metal }, g); text(s, c[0], 188, c[1], { 'class': 'dsmall ktan' }); return g;
    }), led = U.lamp(s, 210, 176), say = text(s, 210, 30, '', { 'class': 'dbig ktan' });
    s.show = function () {
      var sl = src.get(lay.fast), slow = /slow/i.test((src.choices(lay.fast) || ['Slow', 'Fast'])[+sl]), i = slow ? lay.slow : lay.quick, p = src.params[i], hz = p.max > 1 ? src.get(i) : slow ? 0.4 + 0.9 * src.get(i) : 3 + 5 * src.get(i), on = src.on !== false;
      say.textContent = slow ? 'SLOW' : 'FAST'; U.beat(led, 1 / hz, on); spin.forEach(function (g, k) { g.style.animation = on ? 'dspin ' + (1 / (k ? hz * 0.85 : hz)).toFixed(2) + 's linear infinite' + (k ? ' reverse' : '') : 'none'; });
    };
    return s;
  }

  // ---- reverbs: what makes the sound, and the tail it leaves
  function roomFace(src, lay) {
    var s = svg('svg', { viewBox: '0 0 220 200', 'class': 'dface', role: 'img', 'aria-label': 'Drawing of the reverb' }), id = 'kv' + ++uid, d = svg('defs', {}, s), metal = U.grad(d, 'linearGradient', id, { x1: 0, y1: 0, x2: 1, y2: 1 }, [['0%', '#e6e9ed'], ['45%', '#99a1aa'], ['60%', '#c3c9d0'], ['100%', '#6a727b']]), move = function () {};
    U.frame(s, 'var(--tint)'); var led = U.lamp(s, 193, 175), out = text(s, 110, 180, '', { 'class': 'dbig' });
    if (lay.face === 'spring') {
      svg('rect', { x: 22, y: 26, width: 176, height: 122, rx: 6, 'class': 'dhole' }, s); var sp = [52, 87, 122].map(function (y) { [[26, y], [186, y]].forEach(function (p) { svg('rect', { x: p[0], y: p[1] - 7, width: 8, height: 14, rx: 2, fill: metal }, s); }); return svg('path', { 'class': 'kspring', 'data-y': y }, s); });
      move = function (v) { sp.forEach(function (e, k) { var y = +e.getAttribute('data-y'), a = [], n = 26, h = 5 + 6 * v; for (var i = 0; i <= n * 4; i++) { var t = i / (n * 4); a.push((34 + 152 * t).toFixed(1) + ' ' + (y + h * Math.sin(t * n * 2 * Math.PI) + 5 * v * Math.sin(Math.PI * t) * Math.sin(3 * Math.PI * t + k)).toFixed(1)); } e.setAttribute('d', 'M' + a.join('L')); }); };
    } else if (lay.face === 'plate') {
      svg('rect', { x: 24, y: 24, width: 172, height: 126, rx: 4, 'class': 'kframe' }, s); [[40, 40], [180, 40], [40, 134], [180, 134]].forEach(function (p, k) { svg('line', { x1: p[0], y1: p[1], x2: k % 2 ? 192 : 28, y2: k < 2 ? 28 : 146, 'class': 'kwire' }, s); }); svg('rect', { x: 40, y: 40, width: 140, height: 94, fill: metal }, s);
      var rip = [12, 24, 36, 48].map(function (r) { return svg('ellipse', { cx: 96, cy: 86, rx: r * 1.25, ry: r * 0.88, 'class': 'kripple' }, s); }); svg('circle', { cx: 96, cy: 86, r: 4.5, 'class': 'dhole' }, s); move = function (v) { rip.forEach(function (e, k) { e.style.opacity = clamp(v * 1.5 - k * 0.22, 0.06, 0.8); }); };
    } else if (lay.face === 'room') {
      var walls = svg('path', { 'class': 'kroom' }, s), back = svg('rect', { 'class': 'kback' }, s), ray = svg('path', { 'class': 'kray' }, s); svg('circle', { cx: 60, cy: 124, r: 5, 'class': 'ksrc' }, s);
      move = function (v) { var w = 128 - 84 * v, h = 92 - 60 * v, x = 110 - w / 2, y = 82 - h / 2; back.setAttribute('x', x); back.setAttribute('y', y); back.setAttribute('width', w); back.setAttribute('height', h); walls.setAttribute('d', 'M22 24 L' + x + ' ' + y + 'M198 24 L' + (x + w) + ' ' + y + 'M22 148 L' + x + ' ' + (y + h) + 'M198 148 L' + (x + w) + ' ' + (y + h) + 'M22 24 H198 V148 H22 Z'); ray.setAttribute('d', 'M60 124 L' + (x + w * 0.4) + ' ' + (y + h * 0.4) + ' L188 70 L' + (x + w * 0.7) + ' ' + (y + h * 0.75) + ' L34 60'); };
    } else {
      var l = U.lcd(s, 22, 28, 176, 78), bars = []; l[0].textContent = ''; for (var k = 0; k < 10; k++) bars.push(svg('rect', { x: 26 + k * 17, y: 124, width: 13, height: 18, rx: 2.5, 'class': 'dseg' }, s));
      for (var c = 0; c < 26; c++) svg('circle', { cx: 32 + (c * 97) % 156, cy: 36 + (c * 23) % 62, r: 0.8 + (c % 3) * 0.5, 'class': 'kstar' }, s); move = function (v) { bars.forEach(function (e, k) { e.style.opacity = src.on === false ? 0.12 : 0.12 + 0.88 * Math.pow(0.35 + 0.64 * v, k); }); };
    }
    s.show = function () { move(lay.decay === undefined ? 0.5 : lay.secs ? secTurn(src, lay) : frac(src, lay.decay)); out.textContent = lay.decay === undefined ? '' : sayOf(src, lay.decay); led.classList.toggle('lit', src.on !== false); };
    return s;
  }
  function secTurn(src, lay) { var p = src.params[lay.decay]; return clamp(Math.log(src.get(lay.decay) / p.min) / Math.log(p.max / p.min), 0, 1); }
  // The note, the gap before the reverb, then its tail. The gap is to scale; the tail is longer for a longer Decay, in seconds where the knob is.
  function tailPic(src, lay, W, H, after) {
    var L = 26, R = W - 16, T = 34, B = H - 28, gap = (R - L) * 0.26, X0 = L + 14, put = putter(src), s = pic(W, H, 'The reverb, drawn from the settings'), pp = lay.pre === undefined ? null : src.params[lay.pre], pd = lay.decay === undefined ? null : src.params[lay.decay];
    svg('line', { x1: L, x2: R, y1: B, y2: B, 'class': 'daxis' }, s); if (pp) [0, 0.5, 1].forEach(function (k) { var x = X0 + gap * k; svg('line', { x1: x, x2: x, y1: T, y2: B, 'class': 'grid' }, s); text(s, x, H - 10, Math.round(pp.max * k * 1000) + (k === 1 ? ' ms' : '')); });
    var tail = svg('path', { 'class': 'kfill' }, s), edge = svg('path', { 'class': 'kwave' }, s), dry = svg('path', { 'class': 'dry' }, s), tip = text(s, L, 20, '', { 'class': 'tip', 'text-anchor': 'start' }), far = R - 14;
    var turn = function () { return !pd ? 0.4 : lay.secs ? secTurn(src, lay) : frac(src, lay.decay); }, setTurn = function (t) { t = clamp(t, 0, 1); put(lay.decay, lay.secs ? pd.min * Math.pow(pd.max / pd.min, t) : pd.min + t * (pd.max - pd.min)); };
    var x1 = function () { return X0 + 6 + (pp ? gap * src.get(lay.pre) / pp.max : 0); }, len = function () { return far - (X0 + 6 + (pp ? gap : 0)) - 40; }, no = function () {};
    var a = node(s, src, '1', pp ? 'Predelay and mix' : 'Mix', 'var(--eq2)', function (x, y, mx, my) { if (mx && pp) put(lay.pre, (x - X0 - 6) / gap * pp.max); if (my) put(lay.mix, clamp((B - y) / (B - T), 0, 1)); }, function (x, y, f) { if (x && pp) put(lay.pre, src.get(lay.pre) + x * 0.002 * f); if (y) put(lay.mix, src.get(lay.mix) + y * 0.02 * f); }, function () { start(src, [lay.pre, lay.mix]); }, after, no);
    var b = pd ? node(s, src, '2', 'Decay', 'var(--eq4)', function (x, _y, mx) { if (mx) setTurn((x - x1() - 40) / len()); }, function (x, y, f) { setTurn(turn() + (x || y) * 0.02 * f); }, function () { start(src, [lay.decay]); }, after, no) : null;
    s.show = function () {
      var mix = src.get(lay.mix), p = x1(), e = 40 + turn() * len(), top = B - mix * (B - T), up = [], i, slow = lay.rise === undefined ? 0 : 0.06 + 0.1 * src.get(lay.rise);
      for (i = 0; i <= 90; i++) { var t = i / 90, h = Math.pow(10, -2.2 * t) * (1 - t) * (slow ? Math.min(1, t / slow) : 1); up.push((p + t * e).toFixed(1) + ' ' + (B - (B - top) * h).toFixed(1)); }
      edge.setAttribute('d', 'M' + p + ' ' + B + 'L' + up.join('L')); tail.setAttribute('d', 'M' + p + ' ' + B + 'L' + up.join('L') + 'Z'); var dh = (1 - mix) * (B - T); dry.setAttribute('d', dh < 1 ? '' : 'M' + (X0 - 5) + ' ' + B + 'L' + (X0 - 3) + ' ' + (B - dh) + 'L' + (X0 + 5) + ' ' + B + 'Z');
      a.at(p, clamp(top, T, B), (pp ? sayOf(src, lay.pre) + ', ' : '') + 'mix ' + Math.round(mix * 100) + '%'); if (b) b.at(p + e, B - 12, sayOf(src, lay.decay));
      tip.textContent = (pp ? 'Predelay ' + sayOf(src, lay.pre) + ' · ' : '') + (pd ? pd.name + ' ' + sayOf(src, lay.decay) : '') + (lay.secs || !pd ? '' : ' (tail not to scale)');
    };
    return s;
  }

  // ---- the gate: a note dying away, and the line where it is shut off. Level and time are to scale; the note is only an example
  function gatePic(src, lay, W, H, after) {
    var L = 40, R = W - 16, T = 14, B = H - 28, top = 0, bot = -96, len = 4, put = putter(src), s = pic(W, H, 'The gate, drawn from the settings'), X = function (t) { return L + t / 5 * (R - L); }, Y = function (d) { return T + (top - clamp(d, bot, top)) / (top - bot) * (B - T); }, DY = function (y) { return top - (y - T) / (B - T) * (top - bot); };
    for (var d = 0; d >= bot; d -= 24) { svg('line', { x1: L, x2: R, y1: Y(d), y2: Y(d), 'class': 'grid' }, s); text(s, L - 6, Y(d) + 4, d, { 'text-anchor': 'end' }); } for (var k = 0; k <= 5; k++) { svg('line', { x1: X(k), x2: X(k), y1: T, y2: B, 'class': 'grid' }, s); text(s, X(k), H - 10, k + (k === 5 ? ' s' : ''), k === 5 ? { 'text-anchor': 'end' } : {}); }
    var ghost = svg('path', { 'class': 'kghost', d: 'M' + X(0) + ' ' + B + 'L' + X(0) + ' ' + Y(-6) + 'L' + X(len) + ' ' + B + 'Z' }, s), fill = svg('path', { 'class': 'kfill' }, s), edge = svg('path', { 'class': 'kwave' }, s), lo = svg('line', { x1: L, x2: R, 'class': 'kline' }, s), lc = lay.close === undefined ? null : svg('line', { x1: L, x2: R, 'class': 'kline shut' }, s), tip = text(s, R, T + 16, '', { 'class': 'tip', 'text-anchor': 'end' }), no = function () {};
    var mk = function (n, i, col) { return node(s, src, n, src.params[i].name, col, function (_x, y, _mx, my) { if (my) put(i, DY(y)); }, function (x, y, f) { put(i, src.get(i) + (x || y) * f); }, function () { start(src, [i]); }, after, no); }, a = mk('1', lay.open, 'var(--eq3)'), b = lc ? mk('2', lay.close, 'var(--eq1)') : null;
    s.show = function () {
      var g = K.gate(lay, src.get, len, -6, bot), pts = []; for (var i = 0; i <= 200; i++) { var t = i / 200 * 5, v = g.at(t); if (v !== null) pts.push(X(t).toFixed(1) + ' ' + Y(v).toFixed(1)); }
      var e = X(Math.min(5, g.end)); edge.setAttribute('d', pts.length ? 'M' + pts.join('L') + 'L' + e + ' ' + B : ''); fill.setAttribute('d', pts.length ? 'M' + X(0) + ' ' + B + 'L' + pts.join('L') + 'L' + e + ' ' + B + 'Z' : '');
      var yo = Y(src.get(lay.open)); lo.setAttribute('y1', yo); lo.setAttribute('y2', yo); a.at(R - 60, yo, sayOf(src, lay.open)); if (lc) { var yc = Y(src.get(lay.close)); lc.setAttribute('y1', yc); lc.setAttribute('y2', yc); b.at(R - 24, yc, sayOf(src, lay.close)); }
      tip.textContent = !g.ever ? 'Shut: this note never reaches the line' : g.shut >= len ? 'Open for the whole note' : 'Shut ' + D.secs(g.end) + ' after the note';
    };
    return s;
  }

  // ---- the wah: a treadle that tips, and where its peak is
  function treadle(src, lay) {
    var s = svg('svg', { viewBox: '0 0 220 200', 'class': 'dface', role: 'img', 'aria-label': 'Drawing of the pedal' }); U.frame(s, 'var(--tint)'); svg('path', { d: 'M28 150 L36 122 H184 L192 150 Z', 'class': 'kbase' }, s); svg('circle', { cx: 110, cy: 116, r: 7, 'class': 'dhole' }, s);
    var g = svg('g', {}, s); svg('rect', { x: 30, y: 92, width: 160, height: 17, rx: 5, 'class': 'ktread' }, g); for (var k = 0; k < 13; k++) svg('line', { x1: 42 + k * 11.5, x2: 42 + k * 11.5, y1: 88, y2: 94, 'class': 'kgrip' }, g); text(s, 40, 172, 'HEEL', { 'class': 'dsmall' }); text(s, 180, 172, 'TOE', { 'class': 'dsmall' }); var out = text(s, 110, 180, '', { 'class': 'dbig' });
    s.show = function () { g.setAttribute('transform', 'rotate(' + (-13 + 26 * frac(src, lay.pedal)) + ' 110 112)'); out.textContent = Math.round(frac(src, lay.pedal) * 100) + '%'; };
    U.drag(s, s, function (x) { putter(src)(lay.pedal, clamp((x - 30) / 160, 0, 1)); s.after(); }, src.done, function () {}); return s;
  }
  function peakPic(src, lay, W, H, after) {
    var L = 16, R = W - 16, T = 34, B = H - 28, put = putter(src), s = pic(W, H, 'Where the wah\'s peak is'), lg = Math.log(20000 / 20), X = function (f) { return L + Math.log(clamp(f, 20, 20000) / 20) / lg * (R - L); }, FX = function (x) { return 20 * Math.exp((x - L) / (R - L) * lg); };
    [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach(function (f) { svg('line', { x1: X(f), x2: X(f), y1: T, y2: B, 'class': 'grid' }, s); text(s, X(f), H - 10, f >= 1000 ? f / 1000 + 'k' : f); }); svg('line', { x1: L, x2: R, y1: B, y2: B, 'class': 'daxis' }, s);
    var sweep = svg('rect', { y: T, height: B - T, 'class': 'ksweep' }, s), fill = svg('path', { 'class': 'kfill' }, s), line = svg('path', { 'class': 'kwave' }, s), tip = text(s, L, 20, '', { 'class': 'tip', 'text-anchor': 'start' }), no = function () {};
    var lo = function () { return src.get(lay.lo); }, hi = function () { return src.get(lay.hi); }, end = function (n, i, col) { return node(s, src, n, src.params[i].name, col, function (x) { put(i, FX(x)); }, function (x, y, f) { put(i, src.get(i) * Math.pow(1.02, (x || y) * f)); }, function () { start(src, [i]); }, after, no); };
    var a = end('L', lay.lo, 'var(--eq2)'), b = end('H', lay.hi, 'var(--eq5)'), c = node(s, src, 'P', 'Pedal', 'var(--eq4)', function (x) { put(lay.pedal, clamp(Math.log(FX(x) / lo()) / Math.log(hi() / lo()), 0, 1)); }, function (x, y, f) { put(lay.pedal, src.get(lay.pedal) + (x || y) * 0.02 * f); }, function () { start(src, [lay.pedal]); }, after, no);
    s.show = function () {
      var f0 = K.peak(lo(), hi(), src.get(lay.pedal)), pts = []; for (var i = 0; i <= 160; i++) { var x = L + (R - L) * i / 160, q = Math.log(FX(x) / f0) / Math.LN2; pts.push(x.toFixed(1) + ' ' + (B - 4 - (B - T - 26) / (1 + 5 * q * q)).toFixed(1)); }
      line.setAttribute('d', 'M' + pts.join('L')); fill.setAttribute('d', 'M' + L + ' ' + B + 'L' + pts.join('L') + 'L' + R + ' ' + B + 'Z'); sweep.setAttribute('x', X(lo())); sweep.setAttribute('width', Math.max(0, X(hi()) - X(lo())));
      a.at(X(lo()), B - 12, sayOf(src, lay.lo)); b.at(X(hi()), B - 12, sayOf(src, lay.hi)); c.at(X(f0), T + 12, Math.round(src.get(lay.pedal) * 100) + '%'); tip.textContent = 'Sweeps ' + sayOf(src, lay.lo) + ' to ' + sayOf(src, lay.hi) + ' · the width is only a guide';
    };
    return s;
  }

  // ---- a pedal's top: its knobs on it, a lamp, and its name
  function pedal(src, lay, W, after, parts) {
    var box = el('div', 'kbox ' + lay.face), head = el('div', 'khead'), led = el('span', 'kled' + (src.on === false ? '' : ' lit')), knobs = el('div', 'kknobs'); head.appendChild(el('b', '', src.title)); head.appendChild(led); box.appendChild(head); box.appendChild(knobs);
    var n = lay.dials.length, per = lay.face === 'round' ? n : n <= 5 ? n : n <= 8 ? Math.ceil(n / 2) : Math.min(6, Math.max(4, Math.floor(W / 118))); knobs.style.setProperty('--n', Math.max(1, per)); box.style.width = Math.min(W, Math.max(lay.face === 'round' ? 270 : 230, per * 108 + 44)) + 'px';
    lay.dials.forEach(function (i) { var d = U.dial(src, i, n <= 3 ? 80 : 64, after); parts.push(d); knobs.appendChild(d); });
    if (lay.sw.length) { var sw = el('div', 'ksw'); lay.sw.forEach(function (i) { var c = U.other(src, i, 54, after); parts.push(c); sw.appendChild(c); }); box.appendChild(sw); }
    var foot = el('button', 'kfoot'); foot.type = 'button'; foot.title = 'Turn it ' + (src.on === false ? 'on' : 'off') + ' in this snapshot'; foot.setAttribute('aria-label', src.title + ' on'); foot.setAttribute('aria-pressed', String(src.on !== false)); foot.disabled = !!src.off || !src.flip; foot.onclick = function () { src.flip(); }; box.appendChild(foot); return box;
  }
  function syncRow(src, lay, after, parts) {
    var row = el('div', 'dsync'); lay.syncs.forEach(function (l) { var c = el('div', 'dsy'), a = U.choice(src, l.sync, after), b = U.pick(src, l.note, after); c.appendChild(a); c.appendChild(b); row.appendChild(c); parts.push({ show: function () { a.show(); b.show(); b.sel.disabled = !!src.off || !src.get(l.sync); b.classList.toggle('rest', !src.get(l.sync)); } }); }); return row;
  }
  var NOTE = { mod: 'Drag the dot sideways for the speed and up or down for the depth.', reverb: 'Drag 1 for the gap and the mix, and 2 for the decay.', gate: 'Drag the line up or down. The note is an example.', wah: 'Drag the pedal, or the ends of its sweep.', rotary: '' };
  // opts: {width, height, buttons}
  function kit(src, o) {
    var lay = src.layout, box = el('div', 'eqp cmp dly kit k-' + lay.kind + (src.on === false ? ' eqoff' : '')), parts = [], W = o.width, set = src.set, fw = Math.round(clamp(Math.min(W * 0.32, o.height * 1.1), 160, 420)), H = Math.round(fw * 200 / 220); box.style.setProperty('--tint', 'var(--k-' + lay.tint + ')');
    src.pedalKnobs = true; src.set = function (i, v) { set(i, src.isInt(i) ? Math.round(v) : v); };
    var after = function () { parts.forEach(function (x) { x.show(); }); }, add = function (p, x) { parts.push(x); p.appendChild(x); return x; }, size = function (f) { f.setAttribute('width', fw); f.setAttribute('height', H); return f; };
    if (lay.kind === 'box') { box.appendChild(pedal(src, lay, W - 4, after, parts)); if (lay.syncs.length) { var only = el('div', 'cdials'); only.appendChild(syncRow(src, lay, after, parts)); box.appendChild(only); } }
    else {
      var top = el('div', 'dtop'), rw = W - fw - 12;
      if (lay.kind === 'rotary') { var w = Math.min(W, Math.round(H * 2.1)); top.classList.add('kmid'); add(top, rotary(src, lay, w, H)); }
      else if (lay.kind === 'mod') { add(top, size(rateFace(src, lay))); add(top, wavePic(src, lay, rw, H, after)); }
      else if (lay.kind === 'reverb') { add(top, size(roomFace(src, lay))); add(top, tailPic(src, lay, rw, H, after)); }
      else if (lay.kind === 'gate') add(top, gatePic(src, lay, W, H, after));
      else { var t = add(top, size(treadle(src, lay))); t.after = after; if (lay.lo !== undefined) add(top, peakPic(src, lay, rw, H, after)); else top.classList.add('kmid'); }
      box.appendChild(top); var row = el('div', 'cdials'); if (lay.syncs.length) row.appendChild(syncRow(src, lay, after, parts)); lay.dials.forEach(function (i) { add(row, U.dial(src, i, 54, after)); }); lay.sw.forEach(function (i) { add(row, U.other(src, i, 54, after)); }); box.appendChild(row);
    }
    src.extras.forEach(function (x) { box.appendChild(x); });
    var said = lay.kind === 'wah' && lay.lo === undefined ? 'Drag the pedal. This model doesn\'t say how far it sweeps.' : NOTE[lay.kind]; if (said) box.appendChild(el('p', 'hint cnote', said + (lay.kind === 'gate' ? '' : ' Drawn from the settings, not measured.')));
    var bar = el('div', 'eqbar below'); (o.buttons || []).forEach(function (b) { bar.appendChild(b); }); box.appendChild(bar); after(); return box;
  }
  window.CompanionPanels.kit = kit; U.syncRow = syncRow;   // for the drawn pedals (artpanel.js)
})();
