// The delay panels: the kind of machine it is (tape, echo disc, analog pedal, digital rack) beside a time line of its repeats to
// drag. delay.js says when each repeat comes; the dials and buttons are the compressors' (comppanel.js).
(function () {
  'use strict';
  var D = window.PGDelay, U = window.CompanionPanels.parts, svg = U.svg, text = U.text, el = U.el, clamp = U.clamp, uid = 0;
  var COL = ['var(--eq4)', 'var(--eq2)', 'var(--eq3)', 'var(--eq5)', 'var(--eq1)', 'var(--ink2)'];
  function grad(d, kind, id, at, stops) { var g = svg(kind, Object.assign({ id: id }, at), d); stops.forEach(function (x) { svg('stop', { offset: x[0], 'stop-color': x[1] }, g); }); return 'url(#' + id + ')'; }

  // ---- the machines. Each is 220 x 200 with .show({t: seconds to the first repeat, fb, on, say: [line, line]})
  function frame(s, tint) { svg('rect', { x: 1, y: 1, width: 218, height: 198, rx: 11, 'class': 'dbox' }, s); svg('rect', { x: 1, y: 1, width: 218, height: 5, rx: 2.5, fill: tint, 'class': 'dstripe' }, s); [[11, 14], [209, 14], [11, 189], [209, 189]].forEach(function (p) { svg('circle', { cx: p[0], cy: p[1], r: 3, 'class': 'dscrew' }, s); svg('line', { x1: p[0] - 2, x2: p[0] + 2, y1: p[1] - 1, y2: p[1] + 1, 'class': 'dslot' }, s); }); }
  function lamp(s, x, y) { svg('circle', { cx: x, cy: y, r: 6.5, 'class': 'dbezel' }, s); return svg('circle', { cx: x, cy: y, r: 4.2, 'class': 'dlamp' }, s); }
  function beat(e, t, on) { e.style.animation = on && t >= 0.03 ? 'dblink ' + Math.max(0.12, t).toFixed(3) + 's linear infinite' : 'none'; e.classList.toggle('lit', on); }
  function lcd(s, x, y, w, h) { svg('rect', { x: x, y: y, width: w, height: h, rx: 5, 'class': 'dlcd' }, s); return [text(s, x + w / 2, y + h * 0.56, '', { 'class': 'dbig' }), text(s, x + w / 2, y + h * 0.86, '', { 'class': 'dsmall' })]; }
  var FACE = {
    tape: function (s, id) {
      var d = svg('defs', {}, s), metal = grad(d, 'radialGradient', id + 'm', { cx: '35%', cy: '30%', r: '85%' }, [['0%', '#f2f3f5'], ['55%', '#9aa0a8'], ['100%', '#565c65']]), wood = grad(d, 'radialGradient', id + 't', { cx: '50%', cy: '50%', r: '50%' }, [['0%', '#4a2f1d'], ['70%', '#3a2416'], ['100%', '#24150c']]);
      frame(s, 'var(--tint)'); svg('path', { d: 'M22 60 L22 118 L198 118 L198 60', 'class': 'dtape' }, s);
      var reels = [58, 162].map(function (x) {
        svg('circle', { cx: x, cy: 60, r: 37, fill: wood }, s); [31, 25].forEach(function (r) { svg('circle', { cx: x, cy: 60, r: r, 'class': 'dwind' }, s); });
        var g = svg('g', { 'class': 'dreel' }, s); g.style.transformOrigin = x + 'px 60px'; svg('circle', { cx: x, cy: 60, r: 19, fill: metal }, g);
        for (var k = 0; k < 3; k++) { var a = k * 2 * Math.PI / 3; svg('circle', { cx: x + 11 * Math.sin(a), cy: 60 - 11 * Math.cos(a), r: 4.6, 'class': 'dhole' }, g); } svg('circle', { cx: x, cy: 60, r: 3.5, 'class': 'dhole' }, g); return g;
      });
      function head(x, t, c) { var g = svg('g', {}, s); svg('rect', { x: -9, y: 113, width: 18, height: 24, rx: 3, fill: metal, 'class': 'dhead' }, g); svg('rect', { x: -1.2, y: 113, width: 2.4, height: 12, 'class': 'dgap' }, g); text(g, 0, 150, t, { 'class': 'dsmall ' + c }); g.setAttribute('transform', 'translate(' + x + ' 0)'); return g; }
      head(38, 'REC', ''); var play = head(110, 'PLAY', 'dhot'), out = text(s, 110, 180, '', { 'class': 'dbig' }), led = lamp(s, 193, 175);
      return function (v) { play.setAttribute('transform', 'translate(' + (62 + 120 * clamp(v.t / v.max, 0, 1)) + ' 0)'); out.textContent = v.say[0]; beat(led, v.t, v.on); reels.forEach(function (r) { r.style.animation = v.on ? 'dspin 3.2s linear infinite' : 'none'; }); };
    },
    platter: function (s, id) {
      var d = svg('defs', {}, s), disc = grad(d, 'radialGradient', id + 'd', { cx: '38%', cy: '32%', r: '80%' }, [['0%', '#c9ced6'], ['45%', '#7f868f'], ['100%', '#3b4048']]); frame(s, 'var(--tint)');
      svg('circle', { cx: 110, cy: 86, r: 58, 'class': 'dhole' }, s); var g = svg('g', { 'class': 'dreel' }, s); g.style.transformOrigin = '110px 86px'; svg('circle', { cx: 110, cy: 86, r: 52, fill: disc }, g); [44, 36, 28].forEach(function (r) { svg('circle', { cx: 110, cy: 86, r: r, 'class': 'dwind' }, g); }); svg('path', { d: 'M110 40 A46 46 0 0 1 150 63', 'class': 'dshine' }, g); svg('circle', { cx: 110, cy: 86, r: 9, 'class': 'dhole' }, g); svg('circle', { cx: 110, cy: 52, r: 2.5, 'class': 'dhole' }, g);
      function head(c) { var h = svg('g', {}, s); svg('rect', { x: 104, y: 20, width: 12, height: 17, rx: 2.5, 'class': 'dpick ' + c }, h); return h; }
      var rec = head(''), play = head('dhot'); rec.setAttribute('transform', 'rotate(-120 110 86)'); text(s, 32, 142, 'REC', { 'class': 'dsmall' }); var out = text(s, 110, 180, '', { 'class': 'dbig' }), led = lamp(s, 193, 175);
      return function (v) { play.setAttribute('transform', 'rotate(' + (-95 + 215 * clamp(v.t / v.max, 0, 1)) + ' 110 86)'); out.textContent = v.say[0]; beat(led, v.t, v.on); g.style.animation = v.on ? 'dspin 2.4s linear infinite' : 'none'; };
    },
    analog: function (s) {                             // a pedal's top: the rate lamp, and the row of buckets the sound is passed along
      frame(s, 'var(--tint)'); var led = lamp(s, 110, 26), l = lcd(s, 40, 42, 140, 52), cup = [];
      for (var k = 0; k < 8; k++) { var x = 25 + k * 22; svg('path', { d: 'M' + x + ' 116 l2.5 30 h11 l2.5 -30', 'class': 'dcup' }, s); cup.push(svg('rect', { x: x + 2.6, width: 10.8, y: 118, height: 27, rx: 1.5, 'class': 'dfill' }, s)); if (k < 7) svg('path', { d: 'M' + (x + 12) + ' 111 q6 -7 12 0', 'class': 'dhop' }, s); }
      text(s, 110, 172, 'BUCKET BRIGADE', { 'class': 'dsmall' });
      return function (v) { l[0].textContent = v.say[0]; l[1].textContent = v.say[1]; beat(led, v.t, v.on); cup.forEach(function (c, k) { var h = 27 * Math.max(0.05, Math.pow(0.35 + 0.65 * v.fb, k * 0.55)); c.setAttribute('y', 145 - h); c.setAttribute('height', h); c.style.opacity = v.on ? 0.9 : 0.35; }); };
    },
    digital: function (s) {                            // a rack unit: a lit window, and a row of lamps for the repeats dying away
      frame(s, 'var(--tint)'); var l = lcd(s, 22, 28, 176, 78), leds = [], led = lamp(s, 193, 175); for (var k = 0; k < 10; k++) leds.push(svg('rect', { x: 26 + k * 17, y: 124, width: 13, height: 18, rx: 2.5, 'class': 'dseg' }, s)); text(s, 110, 160, 'REPEATS', { 'class': 'dsmall' });
      return function (v) { l[0].textContent = v.say[0]; l[1].textContent = v.say[1]; beat(led, v.t, v.on); leds.forEach(function (e, k) { e.style.opacity = v.on ? 0.12 + 0.88 * Math.pow(v.fb, k) : 0.12; }); };
    }
  };

  // ---- the time line: the note you play at 0, then each repeat. Left side above the line, right side below (one side only: all above)
  function line(src, lay, W, H, after) {
    var L = 30, R = W - 14, T = 30, B = H - 26, get = src.get, two = lay.lanes.length > 1 || lay.taps.length > 0, mid = two ? (T + B) / 2 : B, tall = (two ? (B - T) / 2 : B - T) - 6, bpm = src.bpm, max = 1, hold = false, pix = lay.taps.length ? lay.taps : lay.lanes;
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, 'class': 'dline', role: 'group', 'aria-label': 'The repeats, worked out from the settings' }), grid = svg('g', {}, s), hits = svg('g', { 'class': 'live' }, s);
    svg('line', { x1: L, x2: R, y1: mid, y2: mid, 'class': 'daxis' }, s); if (two) { text(s, 14, (T + mid) / 2 + 4, 'L', { 'class': 'tip' }); text(s, 14, (B + mid) / 2 + 4, 'R', { 'class': 'tip' }); }
    var tip = text(s, L + 2, 18, '', { 'class': 'tip', 'text-anchor': 'start' });
    var X = function (t) { return L + 10 + t / max * (R - L - 10); }, TX = function (x) { return Math.max(0, (x - L - 10) / (R - L - 10) * max); };
    // one hit: struck then dying away; backwards for a reversed one, a slow rise and fall for a swell
    function hit(x, w, up, dn, c, o) {
      var side = function (h, k) { if (h < 0.004) return ''; var y = function (v) { return (mid - k * v * h * tall).toFixed(1); }; return lay.swell ? 'M' + x + ' ' + mid + 'C' + (x + w * .3) + ' ' + mid + ' ' + (x + w * .25) + ' ' + y(1) + ' ' + (x + w * .5) + ' ' + y(1) + 'S' + (x + w * .7) + ' ' + mid + ' ' + (x + w) + ' ' + mid + 'Z' : lay.kind === 'reverse' && c !== 'dry' ? 'M' + (x - w) + ' ' + mid + 'Q' + (x - w * .2) + ' ' + y(.12) + ' ' + x + ' ' + y(1) + 'L' + x + ' ' + mid + 'Z' : 'M' + x + ' ' + mid + 'L' + x + ' ' + y(1) + 'Q' + (x + w * .2) + ' ' + y(.12) + ' ' + (x + w) + ' ' + mid + 'Z'; };
      svg('path', { d: side(up, 1) + (two ? side(dn, -1) : ''), 'class': c === 'dry' ? 'dry' : 'wet', style: c === 'dry' ? '' : 'fill:' + c + ';stroke:' + c, opacity: o }, hits);
    }
    function colour(h) { return h.tap !== undefined ? COL[h.tap % COL.length] : COL[h.lane || 0]; }

    // what can be dragged. 1: a first repeat (sideways its time, up and down its level). FB: the second repeat (up and down the feedback)
    var nodes = [];
    function node(label, name, col, go, keys, back) {
      var g = svg('g', { 'class': 'node', tabindex: src.off ? -1 : 0, role: 'slider', 'aria-label': name }, s), ox = 0, oy = 0; svg('circle', { r: label.length > 1 ? 12 : 10.5, fill: col, stroke: col }, g); text(g, 0, 4, label, label.length > 1 ? { 'class': 'two' } : {}); g.appendChild(svg('title', {})); nodes.push(g); if (src.off) return g;
      U.drag(g, s, function (x, y, _e, x0, y0) { go(TX(x + ox), y + oy, Math.abs(x - x0) > 4, Math.abs(y - y0) > 4); after(); }, function () { hold = false; src.done(); after(); }, function (p) { hold = true; ox = g.x - p[0]; oy = g.y - p[1]; });
      g.addEventListener('pointerup', function () { hold = false; }); g.addEventListener('pointercancel', function () { hold = false; });
      g.addEventListener('dblclick', function () { back(); src.done(); after(); });
      g.addEventListener('keydown', function (e) { var k = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!k) return; e.preventDefault(); keys(k[0], k[1], e.shiftKey ? 0.2 : 1); src.done(); after(); });
      return g;
    }
    function put(i, v) { var p = src.params[i]; src.set(i, clamp(v, p.min, p.max)); }
    function start(is) { is.forEach(function (i) { var p = i === undefined ? null : src.params[i]; if (p && p.default !== undefined) src.set(i, p.default); }); }
    function setTime(l, t) { if (get(l.sync)) src.set(l.note, D.noteFor(t, bpm)); else put(l.time, t); }
    function stepTime(l, k, f) { if (get(l.sync)) put(l.note, get(l.note) - k); else put(l.time, get(l.time) + k * 0.01 * f); }
    function tall1(y, dir) { return clamp((mid - y) * dir / tall, 0, 1); }
    if (lay.taps.length) {
      lay.taps.forEach(function (p, k) {
        var l = lay.lanes[0], g = node(String(p.mark), p.n, COL[k % COL.length], function (t, y, mx, my) { if (mx) { if (p.scale === undefined) setTime(l, t); else put(p.scale, t / Math.max(0.001, D.base(l, get, bpm))); } if (my) put(p.level, tall1(y, g.dir) / Math.max(0.05, get(l.mix) * g.k)); },
          function (x, y, f) { if (x) { if (p.scale === undefined) stepTime(l, x, f); else put(p.scale, get(p.scale) + x * 0.01 * f); } if (y) put(p.level, get(p.level) + y * 0.02 * f); }, function () { start([p.scale === undefined ? l.time : p.scale, p.level]); });
      });
    } else {
      var fbSeen = {}, mixSeen = {};
      lay.lanes.forEach(function (l, k) {
        var of = l.of === undefined ? l : lay.lanes[l.of], own = !mixSeen[l.mix], nm = l.side ? (k ? 'Right' : 'Left') + ' repeat' : 'First repeat'; mixSeen[l.mix] = true;
        node(l.side || '1', nm, COL[k], function (t, y, mx, my) { if (mx) { if (l.scale === undefined) setTime(l, t); else put(l.scale, t / Math.max(0.001, D.base(of, get, bpm))); } if (my && own) put(l.mix, tall1(y, k ? -1 : 1)); },
          function (x, y, f) { if (x) { if (l.scale === undefined) stepTime(l, x, f); else put(l.scale, get(l.scale) + x * 0.01 * f); } if (y && own) put(l.mix, get(l.mix) + (k ? -y : y) * 0.02 * f); }, function () { start([l.scale === undefined ? l.time : l.scale].concat(own ? [l.mix] : [])); });
        if (fbSeen[l.fb]) return; fbSeen[l.fb] = true;
        var f = node('FB', (lay.lanes.length > 1 && l.of === undefined && lay.lanes[1].of === undefined ? (k ? 'Right ' : 'Left ') : '') + 'Feedback', COL[k], function (_t, y, _mx, my) { if (my) put(l.fb, tall1(y, k ? -1 : 1) / Math.max(0.03, get(l.mix))); }, function (x, y, q) { put(l.fb, get(l.fb) + (x || y) * 0.02 * q); }, function () { start([l.fb]); }); f.fb = k;
      });
    }
    function place(g, x, y, say) { g.x = x; g.y = y; g.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')'); g.setAttribute('aria-valuetext', say); g.querySelector('title').textContent = g.getAttribute('aria-label') + ': ' + say; }
    s.show = function () {
      if (!hold) max = D.span(lay, get, bpm); grid.textContent = ''; hits.textContent = '';
      var l0 = lay.lanes[0], synced = get(l0.sync), step = synced ? 60 / bpm : [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10].filter(function (x) { return max / x <= W / 55; })[0] || 10; if (synced) while (max / step > W / 45) step *= 2;
      for (var n = 0; n * step <= max * 1.0001; n++) { var x = X(n * step), beatNo = Math.round(n * step * bpm / 60); svg('line', { x1: x, x2: x, y1: T, y2: B, 'class': 'grid' + (synced && beatNo % 4 === 0 ? ' bar' : '') }, grid); text(grid, x, H - 8, synced ? beatNo : max < 1 ? Math.round(n * step * 1000) : +(n * step).toFixed(2)); }
      text(grid, R, 18, synced ? 'beats' : max < 1 ? 'ms' : 'seconds', { 'text-anchor': 'end' });
      var all = D.repeats(lay, get, bpm, max, 40), dry = 1 - Math.min.apply(null, lay.lanes.map(function (l) { return get(l.mix); })), T0 = Math.max(0.001, D.base(l0, get, bpm)), w = clamp((X(T0) - X(0)) * (lay.taps.length ? 0.4 / Math.sqrt(lay.taps.length) : 0.62), 7, 46);
      if (dry > 0.004) hit(X(0), w, dry, dry, 'dry', 1); all.slice().reverse().forEach(function (h) { hit(X(h.t), w, h.l, h.r, colour(h), 1); });
      tip.textContent = lay.lanes.filter(function (l) { return l.of === undefined; }).map(function (l, k, a) { return (a.length > 1 ? (k ? 'R ' : 'L ') : '') + (get(l.sync) ? src.noteName(get(l.note)) + ' = ' : '') + D.secs(D.base(l, get, bpm)); }).join(' · ') + (synced ? ' · ' + (Math.round(bpm * 10) / 10) + ' BPM' : '');
      if (lay.taps.length) lay.taps.forEach(function (p, k) { var pan = get(p.pan), up = pan <= 0.5, t = T0 * (p.scale === undefined ? 1 : get(p.scale)), g = nodes[k]; g.dir = up ? 1 : -1; g.k = 1; place(g, clamp(X(t), L, R), clamp(mid - g.dir * get(l0.mix) * get(p.level) * tall, T, B), src.fmt(p.scale === undefined ? l0.time : p.scale, get(p.scale === undefined ? l0.time : p.scale)) + ', level ' + src.fmt(p.level, get(p.level))); });
      else {
        var at = 0; lay.lanes.forEach(function (l, k) {
          var T1 = D.base(l.of === undefined ? l : lay.lanes[l.of], get, bpm), first = l.scale === undefined ? T1 : T1 * get(l.scale), v = get(l.mix), dir = k ? -1 : 1, per = lay.kind === 'pingpong' ? T1 : first;
          place(nodes[at++], clamp(X(first), L, R), clamp(mid - dir * v * tall, T, B), D.secs(first) + ', mix ' + Math.round(v * 100) + '%');
          if (nodes[at] && nodes[at].fb === k) { var gx = clamp(X(first + per), L, R), gy = mid - dir * v * get(l.fb) * tall; if (gx - nodes[at - 1].x < 25 && Math.abs(gy - nodes[at - 1].y) < 25) gx = Math.min(R, nodes[at - 1].x + 25); place(nodes[at++], gx, clamp(gy, T, B), Math.round(get(l.fb) * 100) + '%'); }
        });
      }
    };
    return s;
  }

  // Tempo Sync and its note, for each side that has its own
  function syncs(src, lay, after) {
    var row = el('div', 'dsync'), all = [];
    lay.lanes.forEach(function (l, k) {
      if (l.of !== undefined) return;
      var c = el('div', 'dsy'), many = lay.lanes.length > 1 && lay.lanes[1].of === undefined, a = U.choice(src, l.sync, function () { after(); }), b = pick(src, l.note, after); if (many) c.appendChild(el('b', '', k ? 'Right' : 'Left')); c.appendChild(a); c.appendChild(b); row.appendChild(c);
      all.push(function () { a.show(); b.show(); b.sel.disabled = !!src.off || !src.get(l.sync); b.classList.toggle('rest', !src.get(l.sync)); });
    });
    row.show = function () { all.forEach(function (f) { f(); }); }; return row;
  }
  // a list to pick from, or a dial that stops at whole numbers
  function pick(src, i, after) {
    var p = src.params[i], c = el('div', 'cchoice'), lab = el('div', 'clab'), sel = el('select'), lo = p.min || 0; lab.appendChild(el('span', '', p.name)); var chip = src.chip && src.chip(i); if (chip) lab.appendChild(chip);
    src.choices(i).forEach(function (t, n) { var o = el('option', '', t); o.value = n + lo; sel.appendChild(o); }); sel.disabled = !!src.off; sel.setAttribute('aria-label', p.name); sel.onchange = function () { src.done(); src.set(i, +sel.value); src.done(); after(); };
    c.appendChild(lab); c.appendChild(sel); c.sel = sel; c.show = function () { sel.value = src.get(i); }; return c;
  }
  function other(src, i, size, after) { var ch = src.choices(i); return !ch ? U.dial(src, i, size, after) : ch.length > 4 || ch.join('').length > 20 ? pick(src, i, after) : U.choice(src, i, after); }
  // the taps and voices: a card each
  function cards(src, lay, after) {
    var box = el('div', 'eqcards dtaps' + (lay.taps.length > 4 ? ' many' : '')), nums = []; box.show = function () { nums.forEach(function (n) { n.show(); }); };
    lay.taps.forEach(function (t, k) {
      var c = el('div', 'eqband'); c.style.setProperty('--c', COL[k % COL.length]); c.appendChild(el('h3', '', t.n));
      [['Time (%)', t.scale, 100], ['Level', t.level, 10, 1], ['Pan', t.pan, 200, 0, 1], ['Shift', t.shift, 1]].forEach(function (x) {
        if (x[1] === undefined) return; var i = x[1], p = src.params[i], r = el('div', 'eqf'), l = el('span', 'l', x[0]), n = el('input'), off = x[4] ? 0.5 : 0, chip = src.chip && src.chip(i); if (chip) l.appendChild(chip); r.appendChild(l);
        n.type = 'number'; n.min = (p.min - off) * x[2]; n.max = (p.max - off) * x[2]; n.step = x[3] ? 0.1 : 1; n.disabled = !!src.off; n.setAttribute('aria-label', t.n + ' ' + x[0]); n.title = x[4] ? '-100 is left, 100 is right' : n.min + ' to ' + n.max;
        n.show = function (force) { if (force || n.ownerDocument.activeElement !== n) n.value = +((src.get(i) - off) * x[2]).toFixed(x[3] || 0); };
        n.onchange = function () { if (n.value !== '' && isFinite(+n.value)) { src.done(); src.set(i, clamp(+n.value / x[2] + off, p.min, p.max)); src.done(); } n.show(true); after(); }; n.onkeydown = function (e) { e.stopPropagation(); if (e.key === 'Enter') n.blur(); };
        nums.push(n); r.appendChild(n); c.appendChild(r);
      });
      box.appendChild(c);
    });
    return box;
  }

  // opts: {width, height, buttons}. src.bpm: this snapshot's tempo; src.noteName(v)
  function delay(src, o) {
    var lay = src.layout, box = el('div', 'eqp cmp dly ' + lay.face + (src.on === false ? ' eqoff' : '')), top = el('div', 'dtop'), parts = [], W = o.width, fw = Math.round(clamp(Math.min(W * 0.32, o.height * 1.1), 160, 420)), H = Math.round(fw * 200 / 220), l0 = lay.lanes[0], set = src.set; box.style.setProperty('--tint', 'var(--' + lay.tint + ')');
    src.pedalKnobs = true; src.set = function (i, v) { set(i, src.isInt(i) ? Math.round(v) : v); };
    var after = function () { parts.forEach(function (x) { x.show(); }); }, add = function (p, x) { parts.push(x); p.appendChild(x); return x; };
    var f = svg('svg', { viewBox: '0 0 220 200', width: fw, height: H, 'class': 'dface', role: 'img', 'aria-label': 'Drawing of the delay' }), move = FACE[lay.face](f, 'dl' + ++uid), pt = src.params[l0.time], tmax = pt.max;
    f.show = function () { var t = D.base(l0, src.get, src.bpm), sync = src.get(l0.sync); move({ t: t, max: tmax, fb: src.get(l0.fb), on: src.on !== false, say: sync ? [src.noteName(src.get(l0.note)), D.secs(t)] : [D.secs(t), t >= 0.03 ? '= ' + Math.round(60 / t) + ' BPM' : ''] }); };
    add(top, f); add(top, line(src, lay, W - fw - 12, H, after)); box.appendChild(top);
    var row = el('div', 'cdials'); add(row, syncs(src, lay, after)); lay.dials.forEach(function (i) { add(row, U.dial(src, i, 54, after)); }); lay.sw.forEach(function (i) { add(row, other(src, i, 54, after)); });
    if (lay.taps.length) add(box, cards(src, lay, after)); box.appendChild(row);
    src.extras.forEach(function (x) { box.appendChild(x); });
    var bar = el('div', 'eqbar below'); (o.buttons || []).forEach(function (b) { bar.appendChild(b); });
    box.appendChild(el('p', 'hint cnote', 'Drag a repeat sideways for its time' + (lay.taps.length ? ' and up or down for its level.' : ' and up or down for the mix; FB is the feedback.') + ' Drawn from the settings, not measured.')); box.appendChild(bar);
    after(); return box;
  }
  window.CompanionPanels.delay = delay; U.pick = pick; Object.assign(U, { frame: frame, lamp: lamp, beat: beat, lcd: lcd, other: other, grad: grad });   // for the cabs and the other effects (cabpanel.js, kitpanel.js)
})();
