// The In, Out and EQ panels (mockups/e-eq-io.html). app.js hands over a "source" for the settings (read one, set one,
// a gesture ended, the SNAP / EXP label) and gets back an element to show, on the page or in the popped-out window.
(function () {
  'use strict';
  var Q = window.PGEq, NS = 'http://www.w3.org/2000/svg';
  var COL = ['var(--eq1)', 'var(--eq2)', 'var(--eq3)', 'var(--eq4)', 'var(--eq5)'];
  function svg(t, a, p) { var e = document.createElementNS(NS, t); for (var k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; }
  function text(p, x, y, s, a) { var e = svg('text', Object.assign({ x: x, y: y, 'text-anchor': 'middle' }, a || {}), p); e.textContent = s; return e; }
  function el(t, cls, s) { var e = document.createElement(t); if (cls) e.className = cls; if (s !== undefined) e.textContent = s; return e; }
  function clamp(v, a, z) { return Math.max(a, Math.min(z, v)); }
  function hz(f) { return f >= 1000 ? +(f / 1000).toFixed(f >= 9995 ? 1 : 2) + ' kHz' : (f < 100 ? +f.toFixed(1) : Math.round(f)) + ' Hz'; }
  function db(g) { g = Math.round(g * 10) / 10 || 0; return (g > 0 ? '+' : '') + g.toFixed(1) + ' dB'; }
  function lean(v) { var t = Math.round((v - 0.5) * 200); return t ? (t < 0 ? 'Dark ' : 'Bright ') + Math.abs(t) : 'Flat'; }
  // drag on e: fn(x, y, event) in the picture's own units from the first press; done() when it ends
  function drag(e, s, fn, done, start) {
    e.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      ev.preventDefault(); ev.stopPropagation(); if (e.focus) e.focus({ preventScroll: true });
      var pt = function (v) { var r = s.getBoundingClientRect(), b = s.viewBox.baseVal; return [(v.clientX - r.left) * b.width / r.width, (v.clientY - r.top) * b.height / r.height, v]; };
      var p0 = pt(ev), moved = false;
      if (start) start(p0);
      e.setPointerCapture(ev.pointerId);                 // on the dot itself: captured on the picture, a double-click never reached it
      s.onpointermove = function (v) { var p = pt(v); if (!moved && Math.abs(p[0] - p0[0]) + Math.abs(p[1] - p0[1]) < 3) return; moved = true; fn.apply(null, p); };
      s.onpointerup = s.onpointercancel = function () { s.onpointermove = s.onpointerup = s.onpointercancel = null; done(); };
    });
  }
  function button(label, title, fn, cls) { var b = el('button', 'ghost small' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.title = title; b.onclick = fn; return b; }
  // a number box: Enter or leaving it sets the value
  function numBox(src, i, name, step, dec, after) {
    var p = src.params[i], n = el('input'); n.type = 'number'; n.min = p.min; n.max = p.max; n.step = step; n.disabled = !!src.off;
    n.setAttribute('aria-label', name);
    n.title = name + ': ' + p.min + ' to ' + p.max;
    n.show = function (force) { if (force || n.ownerDocument.activeElement !== n) n.value = +src.get(i).toFixed(dec(src.get(i))); };
    n.onchange = function () { if (n.value !== '' && isFinite(+n.value)) { src.set(i, clamp(+n.value, p.min, p.max)); src.done(); } n.show(true); after(); };
    n.onkeydown = function (e) { e.stopPropagation(); if (e.key === 'Enter') n.blur(); };
    return n;
  }

  // opts: {width, height, draw (draw-a-curve on), buttons: [elements], below (the buttons go under the picture)}
  function eq(src, opts) {
    var lay = src.layout, box = el('div', 'eqp' + (src.on === false ? ' eqoff' : '') + (lay.graphic ? ' geq' : ' peq'));
    var bar = el('div', 'eqbar'), draw = lay.graphic && src.state.draw, refresh;
    if (src.off) bar.appendChild(el('span', 'hint', src.off));
    else {
      if (lay.graphic) {
        var bd = button('Draw a curve', 'Drag across the faders to draw the shape in one go', function () { src.state.draw = !draw; src.redraw(); }, draw ? 'on' : '');
        bd.setAttribute('aria-pressed', String(!!draw)); bar.appendChild(bd);
      }
      bar.appendChild(button('Reset to flat', lay.graphic ? 'All faders and the level to 0' : 'Every band back where it started: gains and level to 0, cuts off, frequencies and Q at their defaults', function () {
        Q.flat(lay, src.params).forEach(function (x) { src.set(x[0], x[1]); }); src.done(); src.redraw();
      }));
    }
    (opts.buttons || []).forEach(function (b) { bar.appendChild(b); });
    if (!opts.below) box.appendChild(bar);
    refresh = lay.graphic ? graphic(box, src, lay, opts, draw) : curve(box, src, lay, opts);
    if (opts.below) { bar.classList.add('below'); box.appendChild(bar); }
    refresh();
    return box;
  }

  // ---- parametric, simple, shelf, cut and tilt: the response, with a dot per band
  function curve(box, src, lay, o) {
    var W = o.width, H = o.height, L = 38, R = W - 14, T = 14, B = H - 24, RNG = 15, get = src.get, sel = src.state.pick;
    if (!(sel >= 0 && sel < lay.bands.length)) sel = lay.bands.length > 3 ? 2 : 0;
    var X = function (f) { return L + Math.log(f / 20) / Math.log(1000) * (R - L); }, FX = function (x) { return 20 * Math.pow(1000, (x - L) / (R - L)); };
    var mid = (T + B) / 2, Y = function (g) { return mid - g / RNG * (B - T) / 2; }, GY = function (y) { return (mid - y) / ((B - T) / 2) * RNG; };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'group', 'aria-label': 'EQ curve (approximate), with a handle for each band' }, box);
    [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].forEach(function (f) {
      svg('line', { x1: X(f), x2: X(f), y1: T, y2: B, 'class': 'grid' }, s); text(s, X(f), H - 7, f >= 1000 ? f / 1000 + 'k' : f); });
    [-12, -6, 0, 6, 12].forEach(function (g) {
      svg('line', { x1: L, x2: R, y1: Y(g), y2: Y(g), 'class': g ? 'grid' : 'grid zero' }, s); text(s, L - 5, Y(g) + 4, (g > 0 ? '+' : '') + g, { 'text-anchor': 'end' }); });
    text(s, R - 4, T + 13, 'Curve is approximate', { 'text-anchor': 'end', 'class': 'approx' });
    var g = svg('g', { 'class': 'live' }, s), fills = lay.bands.map(function (_, i) { return svg('path', { fill: COL[colour(i)], 'class': 'fill' }, g); });
    var sum = svg('path', { 'class': 'sum' }, g);
    function colour(i) { var t = lay.bands[i].t; return lay.bands.length === 5 ? i : t === 'lc' ? 0 : t === 'hc' ? 4 : lay.bands.length === 1 ? 3 : t === 'hs' ? 3 : i + 1; }
    function setF(b, v) { if (b.fi !== undefined) src.set(b.fi, clamp(v, src.params[b.fi].min, src.params[b.fi].max)); }
    function setG(b, v) { if (b.gi !== undefined) src.set(b.gi, clamp(v, src.params[b.gi].min, src.params[b.gi].max)); }
    var gStep = function (b) { return b.t === 'tilt' ? 0.05 : 0.5; };
    function setQ(b, k) { if (b.qi !== undefined) src.set(b.qi, clamp(get(b.qi) * k, src.params[b.qi].min, src.params[b.qi].max)); }
    var wheelT = null, nodes = lay.bands.map(function (b, i) {
      var n = svg('g', { 'class': 'node', tabindex: src.off ? -1 : 0, role: 'button' }, s);
      n.c = svg('circle', { r: 13, fill: COL[colour(i)], stroke: COL[colour(i)] }, n); text(n, 0, 4.5, i + 1);
      n.addEventListener('focus', function () { pick(i); });
      if (src.off) return n;
      var gx = 0, gy = 0;
      drag(n, s, function (x, y, ev) {                        // the dot keeps the distance it was picked up at
        var f = FX(clamp(x + gx, L, R)); setF(b, b.fi === undefined ? f : Q.atEnd(b.t, f, src.params[b.fi]));
        if (b.gi !== undefined && b.t !== 'tilt' && !ev.shiftKey) { var v = GY(y + gy); setG(b, Math.abs(v) < 0.25 ? 0 : v); }
        upd();
      }, src.done, function (p) { pick(i); gx = n.at[0] - p[0]; gy = n.at[1] - p[1]; });
      n.addEventListener('dblclick', function () {
        Q.home(b, src.params).forEach(function (x) { src.set(x[0], x[1]); }); src.done(); upd(); });
      n.addEventListener('wheel', function (e) {
        if (b.qi === undefined) return;
        e.preventDefault(); setQ(b, Math.exp(-e.deltaY / 400)); pick(i);
        clearTimeout(wheelT); wheelT = setTimeout(function () { wheelT = null; src.done(); }, 300);
      }, { passive: false });
      n.addEventListener('keydown', function (e) {
        var f = e.shiftKey ? 0.2 : 1, k = e.key;
        if (!/^(Arrow(Up|Down|Left|Right)|Page(Up|Down))$/.test(k)) return;
        e.preventDefault();
        if (b.fi !== undefined && k === 'ArrowRight') setF(b, get(b.fi) * Math.pow(1.03, f));
        if (b.fi !== undefined && k === 'ArrowLeft') setF(b, get(b.fi) / Math.pow(1.03, f));
        if (b.gi !== undefined && k === 'ArrowUp') setG(b, get(b.gi) + gStep(b) * f);
        if (b.gi !== undefined && k === 'ArrowDown') setG(b, get(b.gi) - gStep(b) * f);
        if (k === 'PageUp') setQ(b, 1.1); if (k === 'PageDown') setQ(b, 1 / 1.1);
        src.done(); upd();
      });
      return n;
    });
    // the tilt: a seesaw. The dot is the pivot (sideways for frequency); either end of the line tips it
    var tb = lay.bands[0].t === 'tilt' ? lay.bands[0] : null, ends = !tb ? [] : [30, 14000].map(function (f, k) {
      var n = svg('g', { 'class': 'node tip', tabindex: src.off ? -1 : 0, role: 'slider', 'aria-label': (k ? 'Right' : 'Left') + ' end of the tilt line', 'aria-orientation': 'vertical', 'aria-valuemin': 0, 'aria-valuemax': 1 }, s), oy = 0;
      n.f = f; svg('circle', { r: 16, fill: 'transparent', stroke: 'none' }, n); svg('rect', { x: -9, y: -6, width: 18, height: 12, rx: 6 }, n);
      drag(n, s, function (_x, y) { tipTo(f, GY(y + oy), k ? 1 : -1); upd(); }, src.done, function (p) { oy = n.at[1] - p[1]; });
      n.addEventListener('dblclick', function () { setG(tb, 0.5); src.done(); upd(); });
      n.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault(); setG(tb, get(tb.gi) + (e.key === 'ArrowUp' ? 1 : -1) * (k ? 1 : -1) * (e.shiftKey ? 0.01 : 0.05)); src.done(); upd();
      });
      return n;
    });
    // the tilt that puts the line at g dB at frequency f (the line's end follows the pointer)
    function tipTo(f, g, side) {
      var at = function (t) { return Q.mag({ t: 'tilt', f: get(tb.fi), g: (t - 0.5) * 2 * Q.TILT_DB }, f) * side; }, lo = 0, hi = 1;
      for (var i = 0; i < 24; i++) { var m = (lo + hi) / 2; if (at(m) < g * side) lo = m; else hi = m; }
      var t = (lo + hi) / 2; setG(tb, Math.abs(t - 0.5) < 0.012 ? 0.5 : t);
    }
    var tip = text(s, 0, 0, '', { 'class': 'tip' });
    var cards = el('div', 'eqcards'); box.appendChild(cards);
    var hosts = lay.bands.map(function (b, i) {
      var c = el('div', 'eqband'); c.style.setProperty('--c', COL[colour(i)]);
      c.appendChild(el('h3', '', (i + 1) + '  ' + b.n)); c.boxes = [];
      c.addEventListener('focusin', function () { pick(i); });
      var add = function (lab, ix, step, dec) {
        var r = el('div', 'eqf'), l = el('span', 'l', lab); r.appendChild(l);
        if (ix === undefined) { r.appendChild(el('span', 'fixed', 'fixed')); c.appendChild(r); return; }
        var chip = src.chip && src.chip(ix); if (chip) l.appendChild(chip);
        var n = numBox(src, ix, src.params[ix].name, step, dec, upd); c.boxes.push(n); r.appendChild(n); c.appendChild(r);
      };
      add('Freq (Hz)', b.fi, 1, function (v) { return v < 100 ? 1 : 0; });
      if (b.t === 'tilt') { add('Tilt (0–1)', b.gi, 0.01, function () { return 2; }); }
      else if (b.gi !== undefined) add('Gain (dB)', b.gi, 0.1, function () { return 1; });
      if (b.qi !== undefined) add('Q (width)', b.qi, 0.1, function () { return 2; });
      if (b.t === 'lc' || b.t === 'hc' || b.t === 'tilt') { c.st = el('div', 'hint'); c.appendChild(c.st); }
      cards.appendChild(c); return c;
    });
    if (lay.level !== null) box.appendChild(src.row(lay.level));
    src.extras.forEach(function (x) { box.appendChild(x); });
    var gains = lay.bands.some(function (b) { return b.gi !== undefined; });
    if (!src.off) box.appendChild(el('p', 'hint eqhelp', tb
      ? 'Tip the line by either end for tilt. Drag the dot sideways to move the pivot. Double-click levels it. The curve is approximate: how far it leans in dB is a guess.'
      : 'Drag a dot' + (gains ? ': left and right for frequency, up and down for gain. ' + (lay.bands.some(function (b) { return b.t === 'lc'; }) ? 'Drag a cut all the way out to turn it off. ' : '') : ' left or right for its frequency; all the way out turns it off. ') +
        (lay.bands.some(function (b) { return b.qi !== undefined; }) ? 'Scroll over it for width (Q). ' : '') + 'Double-click to ' + (gains ? 'put it back where it started' : 'turn it off') + '. Or type exact values. The curve is approximate' +
        (lay.bands.some(function (b) { return b.fi === undefined; }) ? ', and where Low and High sit is a guess.' : ': worked out here, not measured on the device.')));
    function pick(i) { sel = src.state.pick = i; upd(); }
    function upd() {
      var z = lay.bands.map(function (b) { return Q.band(b, get); }), x, y0 = Y(0), d = '';
      var inside = function (v) { return clamp(Y(v), T, B).toFixed(1); };
      z.forEach(function (k, i) { var p = 'M' + L + ' ' + y0; for (x = L; x <= R; x += 3) p += 'L' + x + ' ' + inside(Q.mag(k, FX(x))); fills[i].setAttribute('d', p + 'L' + x + ' ' + y0 + 'Z'); });
      for (x = L; x <= R; x += 2) { var f = FX(x), t = 0; z.forEach(function (k) { t += Q.mag(k, f); }); d += (d ? 'L' : 'M') + x + ' ' + inside(t); }
      sum.setAttribute('d', d);
      z.forEach(function (k, i) {
        var b = lay.bands[i], n = nodes[i], c = hosts[i], cut = k.t === 'lc' || k.t === 'hc', off = Q.isOff(k);
        var nx = clamp(X(k.f), L, R), ny = Y(b.t === 'tilt' ? 0 : cut ? (off ? 0 : -3) : k.g);
        n.at = [nx, ny]; n.setAttribute('transform', 'translate(' + nx + ' ' + ny + ')'); n.classList.toggle('sel', i === sel); c.classList.toggle('sel', i === sel);
        c.boxes.forEach(function (e) { e.show(); });
        var say = off ? b.n + ' off' : hz(k.f) + (b.t === 'tilt' ? '  ' + lean(get(b.gi)) : cut ? '' : '  ' + db(k.g)) + (b.qi !== undefined ? '  Q ' + k.q.toFixed(1) : '');
        n.setAttribute('aria-label', b.n + ' band: ' + say);
        if (c.st) c.st.textContent = b.t === 'tilt' ? lean(get(b.gi)) : off ? 'Off' : 'Cutting ' + (k.t === 'lc' ? 'below ' : 'above ') + hz(k.f);
        if (b.t === 'tilt') ends.forEach(function (e) { e.at = [X(e.f), Y(Q.mag(k, e.f))]; e.setAttribute('transform', 'translate(' + e.at + ')'); e.setAttribute('aria-valuenow', get(b.gi).toFixed(2)); });
        // the label goes on the side away from the curve
        if (i === sel) { tip.setAttribute('x', clamp(nx, L + 80, R - 80)); tip.setAttribute('y', ny < 50 || (!cut && ny > y0 + 2 && ny + 36 < B) ? ny + 30 : ny - 20); tip.textContent = say; }
      });
    }
    return upd;
  }

  // ---- graphic EQs: a fader per band and one for the level
  function graphic(box, src, lay, o, draw) {
    var W = o.width, H = o.height, n = lay.bands.length, get = src.get, ix = lay.bands.map(function (b) { return b.gi; }).concat([lay.level]);
    var L = 44, T = 16, B = H - 26, colw = (W - L - 8) / (n + 1), C = function (i) { return L + colw * (i + 0.5) + (i === n ? 4 : 0); };
    var p = src.params, RNG = Math.max.apply(null, ix.map(function (i) { return Math.max(p[i].max, -p[i].min); }));
    var mid = (T + B) / 2, Y = function (g) { return mid - g / RNG * (B - T) / 2; }, GY = function (y) { return (mid - y) / ((B - T) / 2) * RNG; };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'group', 'aria-label': 'Graphic EQ faders' }, box), xl = C(n - 1) + colw / 2;
    [RNG, RNG / 2, 0, -RNG / 2, -RNG].forEach(function (g) {
      svg('line', { x1: L, x2: xl, y1: Y(g), y2: Y(g), 'class': g ? 'grid' : 'grid zero' }, s); text(s, L - 5, Y(g) + 4, (g > 0 ? '+' : '') + +g.toFixed(1), { 'text-anchor': 'end' }); });
    svg('line', { x1: xl + 3, x2: xl + 3, y1: T, y2: B, 'class': 'grid zero' }, s);
    var g = svg('g', { 'class': 'live' }, s), area = svg('path', { 'class': 'area' }, g), line = svg('path', { 'class': 'gline' }, g);
    var row = el('div', 'geqrow'); row.style.width = W + 'px';
    function set(i, v) { var q = p[ix[i]]; v = clamp(v, q.min, q.max); if (Math.abs(v) < 0.25) v = 0; src.set(ix[i], v); }
    var caps = ix.map(function (k, i) {
      var x = C(i), q = p[k], name = i === n ? 'Level' : lay.bands[i].n;
      svg('line', { x1: x, x2: x, y1: Y(q.max), y2: Y(q.min), 'class': 'slot' }, s);
      var f = svg('line', { x1: x, x2: x, y1: mid, 'class': 'lift live' + (i === n ? ' lev' : '') }, s);
      var c = svg('g', { 'class': 'cap' + (i === n ? ' lev' : ''), tabindex: 0, role: 'slider', 'aria-label': name, 'aria-orientation': 'vertical', 'aria-valuemin': q.min, 'aria-valuemax': q.max }, s);
      svg('rect', { x: -colw / 2 + 2, y: -14, width: colw - 4, height: 28, fill: 'transparent' }, c);
      svg('rect', { x: -15, y: -9, width: 30, height: 18, rx: 4, 'class': 'knobcap' }, c); svg('line', { x1: -11, x2: 11, y1: 0, y2: 0, 'class': 'mark' }, c);
      text(s, x, H - 7, i === n ? 'Level' : lay.bands[i].f >= 1000 ? +(lay.bands[i].f / 1000).toFixed(1) + 'k' : +lay.bands[i].f.toFixed(1));
      if (!draw || i === n) { var gy = 0; drag(c, s, function (_x, y, ev) { set(i, ev.shiftKey ? get(k) + (GY(y + gy) - get(k)) * 0.2 : GY(y + gy)); upd(); }, src.done, function (pt) { gy = Y(get(k)) - pt[1]; }); }
      c.addEventListener('dblclick', function () { set(i, 0); src.done(); upd(); });
      c.addEventListener('wheel', function (e) { e.preventDefault(); set(i, get(k) - Math.sign(e.deltaY) * 0.5); src.done(); upd(); }, { passive: false });
      c.addEventListener('keydown', function (e) {
        var d = { ArrowUp: 0.5, ArrowDown: -0.5, PageUp: 3, PageDown: -3 }[e.key];
        if (!d && e.key !== 'Home') return;
        e.preventDefault();
        var v = d ? get(k) + d * (e.shiftKey ? 0.2 : 1) : 0; src.set(k, clamp(v, q.min, q.max)); src.done(); upd();
      });
      var cell = el('div', 'geqcell'); cell.style.left = (x - colw / 2 + 2) + 'px'; cell.style.width = (colw - 4) + 'px';
      var nb = numBox(src, k, name + ' (dB)', 0.1, function () { return 1; }, upd); cell.appendChild(nb);
      var chip = src.chip && src.chip(k); if (chip) cell.appendChild(chip);
      row.appendChild(cell);
      return { c: c, f: f, x: x, k: k, nb: nb };
    });
    if (draw) {
      var pad = svg('rect', { x: L, y: T - 8, width: xl - L, height: B - T + 16, fill: 'transparent', 'class': 'drawpad' }, s), last = null;
      var stroke = function (x, y) {                         // every fader the pointer passed, also on a fast sweep
        var i = clamp(Math.round((x - C(0)) / colw), 0, n - 1), v = GY(y);
        if (last && Math.abs(i - last[0]) > 1) for (var j = Math.min(i, last[0]) + 1; j < Math.max(i, last[0]); j++) set(j, last[1] + (v - last[1]) * (j - last[0]) / (i - last[0]));
        set(i, v); last = [i, v]; upd();
      };
      drag(pad, s, stroke, function () { last = null; src.done(); }, function (pt) { stroke(pt[0], pt[1]); });
    }
    box.appendChild(row);
    src.extras.forEach(function (x) { box.appendChild(x); });
    box.appendChild(el('p', 'hint eqhelp', draw ? 'Drag across the faders to draw the shape you want in one go.'
      : 'Drag a fader, or double-click it for 0. The line shows roughly what you will hear: it is worked out here, not measured on the device.'));
    function upd() {
      caps.forEach(function (c) { var v = get(c.k), y = Y(v); c.c.setAttribute('transform', 'translate(' + c.x + ' ' + y + ')'); c.c.setAttribute('aria-valuenow', v.toFixed(1)); c.f.setAttribute('y2', y); c.nb.show(); });
      var z = lay.bands.map(function (b) { return Q.band(b, get); }), f0 = z[0].f, lg = Math.log(z[n - 1].f / f0), d = '', x;
      for (x = L; x <= xl; x += 4) { var f = f0 * Math.exp((x - C(0)) / (C(n - 1) - C(0)) * lg), t = 0; z.forEach(function (k) { t += Q.mag(k, f); }); d += (d ? 'L' : 'M') + x + ' ' + clamp(Y(t), T, B).toFixed(1); }
      line.setAttribute('d', d); area.setAttribute('d', d + 'L' + xl + ' ' + mid + 'L' + L + ' ' + mid + 'Z');
    }
    return upd;
  }

  // ---- the noise gate, drawn over an example note. src as above (0 gate, 1 threshold, 2 decay); onDrag(v) keeps its slider in step
  function gate(src, width, onDrag) {
    var W = Math.max(260, width), H = 190, L = 40, T = 10, B = H - 24, s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, 'class': 'gatepic', role: 'img', 'aria-label': 'The gate\'s threshold over an example note fading out' });
    var Y = function (d) { return T - d / 96 * (B - T); };
    [0, -24, -48, -72, -96].forEach(function (d) { svg('line', { x1: L, x2: W - 8, y1: Y(d), y2: Y(d), 'class': 'grid' }, s); text(s, L - 5, Y(d) + 4, d, { 'text-anchor': 'end' }); });
    var gone = svg('path', { 'class': 'gone' }, s), keep = svg('path', { 'class': 'keep' }, s), li = svg('line', { x1: L, x2: W - 8, 'class': 'thr' }, s);
    var hit = svg('rect', { x: L, width: W - 8 - L, height: 26, fill: 'transparent', 'class': 'thrhit' }, s), lab = text(s, W - 14, 0, '', { 'text-anchor': 'end', 'class': 'thrlab' });
    text(s, (L + W) / 2, H - 6, 'Example note fading out, not a live meter');
    s.upd = function () {
      var on = src.get(0), th = src.get(1), dec = src.get(2), a = 'M' + (L + 16) + ' ' + B, b = a, c = null, x;
      for (x = L + 16; x <= W - 8; x += 2) {
        var e = -10 - (x - L - 16) / (W - L - 24) * 80; a += 'L' + x + ' ' + Y(e);
        if (on && e < th) { if (c === null) c = x; e -= (x - c) / (6 + dec * 120) * 40; }
        b += 'L' + x + ' ' + Y(Math.max(e, -96));
      }
      gone.setAttribute('d', a + 'L' + (W - 8) + ' ' + B + 'Z'); keep.setAttribute('d', b + 'L' + (W - 8) + ' ' + B + 'Z');
      var y = Y(th); li.setAttribute('y1', y); li.setAttribute('y2', y); hit.setAttribute('y', y - 13); lab.setAttribute('y', y < 28 ? y + 16 : y - 6); lab.textContent = 'Threshold ' + db(th);
      s.classList.toggle('gateoff', !on);
    };
    drag(hit, s, function (_x, y) { var v = clamp(Math.round((T - y) / (B - T) * 96 * 2) / 2, -96, 0); src.set(1, v); onDrag(v); s.upd(); }, src.done);
    s.upd();
    return s;
  }
  window.CompanionPanels = { eq: eq, gate: gate };
})();
