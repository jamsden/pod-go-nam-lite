// Effects and amps as drawn pedals and heads (art/: our own artwork, made in notes/pedal-art). Which piece a model gets, and the
// piece with its knobs, switches and footswitch to work. What a model has beyond the drawing sits beside or under it.
(function () {
  'use strict';
  var A = window.PedalArt, C = window.PGComp, K = window.PGKit, PN = window.CompanionPanels, U = PN.parts, el = U.el, clamp = U.clamp, live = {}, by = {}, less = {};
  Object.keys(A.gear).forEach(function (k) { by[A.gear[k].model] = k; });
  // the piece for a model and its settings: { art, key, gear, at: {control: setting}, syncs, rest }, or null
  function layout(symbol, params) {
    var s = String(symbol || '').replace(/(Mono|Stereo)$/, '').replace('HD2_EQ_STATIC_', 'HD2_EQ').replace(/^HD2_Preamp/, 'HD2_Amp'), k = by[s]; if (!A.works()) return null;
    var ix = {}; if (params.some(function (p) { return !p || !p.symbolicID; })) return null; params.forEach(function (p, i) { ix[p.symbolicID] = i; });
    if (!k) {                                            // no piece drawn by hand: one built round this model's own settings (art/designs.js)
      var f = A.fit && A.fit(symbol, params); return f ? whole({ key: f.model, gear: f, at: {}, syncs: [], rest: [] }, ix, params) : null;
    }
    var g = A.gear[k], gone = g.controls.map(function (c) { return c.id; }).filter(function (id) { return ix[id] === undefined; });
    if (gone.length) { if (!g.less || gone.length > 2) return null; var n = k + '-' + gone.join('-'); g = less[n] = less[n] || g.less(gone); }
    return whole({ key: k, gear: g, at: {}, syncs: [], rest: [] }, ix, params);
  }
  // every setting is on the drawing or listed with it, once
  function whole(lay, ix, params) {
    var g = lay.gear, said = {};
    g.controls.forEach(function (c) { lay.at[c.id] = ix[c.id]; said[ix[c.id]] = true; });
    ['1', '2'].forEach(function (n) { var a = ix['TempoSync' + n], b = ix['SyncSelect' + n]; if (a !== undefined && b !== undefined) { lay.syncs.push({ sync: a, note: b }); said[a] = said[b] = true; } });
    params.forEach(function (_p, i) { if (!said[i]) lay.rest.push(i); });
    return g.controls.every(function (c) { return (params[ix[c.id]].valueType === 2) === (c.knob === 'toggle'); }) ? lay : null;
  }
  function numeric(v) { return typeof v === 'number'; }
  // opts: {width, height, buttons, worn, onlook(worn), where: which window it is in, ratio: sharpness}
  function panel(src, o) {
    var lay = src.layout, g = lay.gear, box = el('div', 'eqp cmp dly art' + (src.on === false ? ' eqoff' : '')), set = src.set, m = g.margin || [9, 8, 10, 18], full = [g.w + m[0] + m[2], g.h + m[1] + m[3]], parts = [], hands = {};
    box.style.setProperty('--tint', 'var(--accent)'); src.pedalKnobs = true; src.set = function (i, v) { set(i, src.isInt(i) ? Math.round(v) : v); };
    var after = function () { parts.forEach(function (x) { x.show(); }); };
    // as big as there is room for, up to three and a bit times life size
    var k = Math.min(3.3, (o.width - 4) / full[0], Math.max(200, o.height) / full[1]), W = Math.floor(g.w * k), beside = o.width - full[0] * k > 250;
    function say(i, v) { var p = src.params[i], ch = src.choices(i); if (typeof v === 'boolean') return (ch || ['Off', 'On'])[+v]; if (ch) return ch[v - (p.min || 0)] || ''; return (src.say || K.say)(p, v) || src.fmt(i, v); }
    function turn(i) { var v = src.get(i); return numeric(v) ? C.turn(src.params[i], v) : v ? 1 : 0; }
    var vals = {}, text = {}, wide = {}; g.controls.forEach(function (c) {
      var i = lay.at[c.id], p = src.params[i]; vals[c.id] = turn(i); text[c.id] = say(i, src.get(i));
      var all = p.valueType === 2 ? [false, true] : [p.min, p.max, p.min + (p.max - p.min) * 0.499]; wide[c.id] = all.map(function (v) { return say(i, v); }).sort(function (a, b) { return b.length - a.length; })[0];
    });
    // the drawing is kept between redraws: only what changed is drawn again
    var id = o.where || 'main', key = [src.name, Object.keys(vals).join(), o.ratio].join('|'), t = live[id];
    if (t && t.key !== key) { t.art.free(); t = null; }
    if (!t) t = live[id] = { key: key, W: W, art: A.withTime(g, { width: W, ratio: o.ratio, worn: o.worn, on: src.on !== false, values: vals, showValues: true, widest: wide }), on: src.on !== false, text: {} };
    else { if (t.W !== W) { t.W = W; t.art.resize(W); } if (t.on !== (src.on !== false)) { t.on = src.on !== false; t.art.lamp(t.on); } if (o.worn !== undefined) { t.art.onlook = null; t.art.look(o.worn); } }   // the last block's own note of its look stays as it was
    t.art.onlook = o.onlook; Object.keys(vals).forEach(function (c) { put(c, vals[c], text[c]); });
    function put(c, v, s) { if (t.text[c] === undefined ? Math.abs(t.art.get(c) - v) < 1e-6 : t.text[c] === s && Math.abs(t.art.get(c) - v) < 1e-4) { if (t.text[c] !== s) { var x = {}; x[c] = s; t.art.say(x); } } else t.art.set(c, v, s); t.text[c] = s; }

    var stage = el('div', 'artstage'); stage.appendChild(t.art.el); stage.style.width = t.art.art().canvas.style.width; stage.style.height = t.art.art().canvas.style.height;
    g.controls.forEach(function (c) { var h = hand(c); hands[c.id] = h; parts.push(h); stage.appendChild(h); });
    t.art.art().where().forEach(function (w) {           // its footswitch turns the block on and off, as its lamp shows
      var f = spot('button', w, 'artfoot ' + w.kind); f.type = 'button'; f.title = 'Turn it ' + (src.on === false ? 'on' : 'off') + ' in this snapshot'; f.setAttribute('aria-label', src.title + ' on'); f.setAttribute('aria-pressed', String(src.on !== false)); f.disabled = !!src.off || !src.flip; f.onclick = function () { src.flip(); }; stage.appendChild(f);
    });
    function spot(tag, w, cls) { var h = el(tag, 'arthand ' + cls); h.style.left = w.x - w.rx + 'px'; h.style.top = w.y - w.ry + 'px'; h.style.width = 2 * w.rx + 'px'; h.style.height = 2 * w.ry + 'px'; return h; }
    function hand(c) {
      var i = lay.at[c.id], p = src.params[i], w = t.art.art().where(c.id), flick = p.valueType === 2, h = spot(flick ? 'button' : 'div', w, flick ? 'artflick' : w.travel ? w.up ? 'artup' : 'artacross' : 'artknob');
      h.dataset.c = c.id; h.setAttribute('aria-label', p.name);
      h.show = function () { var v = src.get(i), s = say(i, v); put(c.id, turn(i), s); h.setAttribute(flick ? 'aria-pressed' : 'aria-valuenow', String(v)); if (!flick) h.setAttribute('aria-valuetext', s); };
      if (flick) { h.type = 'button'; h.disabled = !!src.off; h.title = p.name + ': click to change'; h.onclick = function () { src.done(); src.set(i, !src.get(i)); src.done(); after(); }; return h; }
      h.tabIndex = src.off ? -1 : 0; h.setAttribute('role', 'slider'); h.setAttribute('aria-valuemin', p.min); h.setAttribute('aria-valuemax', p.max);
      h.title = p.name + ': drag ' + (w.travel && !w.up ? 'left or right' : 'up or down') + ', Shift for fine steps, double-click to go back to the start'; if (src.off) return h;
      function to(x) { src.set(i, C.value(p, clamp(x, 0, 1))); h.show(); after(); }
      var wt = null;
      h.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); h.focus({ preventScroll: true }); h.setPointerCapture(e.pointerId);
        var r = h.getBoundingClientRect(), far = w.travel ? w.travel * (w.up ? r.height / (2 * w.ry) : r.width / (2 * w.rx)) : 180, a = C.turn(p, src.get(i)), x0 = e.clientX, y0 = e.clientY, fine = e.shiftKey, moved = false;
        h.onpointermove = function (v) {
          var d = w.travel && !w.up ? v.clientX - x0 : y0 - v.clientY; if (!moved && Math.abs(d) < 3) return; moved = true;
          if (v.shiftKey !== fine) { fine = v.shiftKey; a = C.turn(p, src.get(i)); x0 = v.clientX; y0 = v.clientY; d = 0; } to(a + d / far / (fine ? 5 : 1));
        };
        h.onpointerup = h.onpointercancel = function () { h.onpointermove = h.onpointerup = h.onpointercancel = null; src.done(); };
      });
      h.addEventListener('dblclick', function () { if (p.default === undefined) return; src.set(i, p.default); src.done(); h.show(); after(); });
      h.addEventListener('wheel', function (e) { e.preventDefault(); var s = src.isInt(i) ? -Math.sign(e.deltaY) / ((p.max - p.min) || 1) : -e.deltaY / (e.shiftKey ? 6000 : 1200); to(C.turn(p, src.get(i)) + s); clearTimeout(wt); wt = setTimeout(src.done, 300); }, { passive: false });
      h.addEventListener('keydown', function (e) {
        var d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation();
        to(C.turn(p, src.get(i)) + d * (src.isInt(i) ? 1 / ((p.max - p.min) || 1) : e.shiftKey ? 0.002 : 0.02)); src.done();
      });
      return h;
    }

    // SNAP, EXP and footswitch marks for the drawn controls. A wide piece, or one with its names near the foot: straight under each
    // control. A tall one: a list beside it, the marks in a column
    var c0 = g.controls[0], one = g.controls.every(function (c) { return Math.abs(A.under(g, c).y - A.under(g, c0).y) < 0.5; }), under = one && (!beside || g.w > 190 || A.under(g, c0).y > g.h * 0.55), marks = el('div', under ? 'artunder' : 'artmarks'), any = false;
    if (under) {
      var xs = g.controls.map(function (c) { return t.art.art().where(c.id).x; }).sort(function (a, b) { return a - b; }), near = xs.slice(1).reduce(function (m, x, i) { return Math.min(m, x - xs[i]); }, 50);
      marks.style.width = stage.style.width; marks.style.setProperty('--mark', Math.floor(near - 4) + 'px');
    } else if (!beside) marks.style.gridTemplateColumns = 'repeat(' + (g.controls.length % 2 ? 1 : 2) + ', 1fr)';
    g.controls.forEach(function (c) {
      var i = lay.at[c.id], chip = src.chip && src.chip(i), r = el('div', 'artmark'); if (chip) { any = true; if (chip.title) chip.title = src.params[i].name + ': ' + chip.title; }
      if (under) { if (!chip) return; r.style.left = t.art.art().where(c.id).x + 'px'; } else r.appendChild(el('span', '', src.params[i].name));
      r.appendChild(chip || el('i', '', '')); marks.appendChild(r);
    });
    var top = el('div', 'arttop' + (beside && !under ? ' beside' : '')); top.appendChild(stage); if (any) top.appendChild(marks); box.appendChild(top);
    if (lay.rest.length || lay.syncs.length) {
      var row = el('div', 'cdials'); if (lay.syncs.length) row.appendChild(U.syncRow(src, lay, after, parts));
      lay.rest.forEach(function (i) { var x = src.params[i].valueType === 1 ? U.dial(src, i, 54, after) : U.other(src, i, 54, after); parts.push(x); row.appendChild(x); }); box.appendChild(row);
    }
    src.extras.forEach(function (x) { box.appendChild(x); });
    var bar = el('div', 'eqbar below'); (o.buttons || []).forEach(function (b) { bar.appendChild(b); }); if (bar.children.length) box.appendChild(bar);
    // the drawn meter: gain reduction falls back from 0, as on the real units; a level meter swings like the app's own VU meters. Drawn only
    // while it moves. The drawing outlives this panel, so the needle carries on from where it stood
    if (g.meter) {
      var note = el('p', 'hint cnote', ''), run = false, nd = t.needle = t.needle || { gr: 0, vu: new window.PGVU.Needle() }, aim = 0; box.appendChild(note); if (!isFinite(nd.gr)) nd.gr = 0;
      var gr = g.meter.kind === 'gr', place = function () { t.art.art().meter(gr ? A.along(nd.gr) : nd.vu.x); };
      var step = function (was) { box.ownerDocument.defaultView.requestAnimationFrame(function (now) {
        if (!box.isConnected) { run = false; return; } var ms = Math.max(0, Math.min(100, now - (was || now - 16))), busy;   // never below 0: a window of its own has its own clock
       
        if (gr) { var d = aim - nd.gr; nd.gr += d * (1 - Math.exp(-ms / (d < 0 ? 45 : 110))); busy = Math.abs(aim - nd.gr) >= 0.03; if (!busy) nd.gr = aim; }
        else { nd.vu.to = aim; nd.vu.step(ms / 1000); busy = Math.abs(nd.vu.x - aim) > 0.002 || Math.abs(nd.vu.v) > 0.01; if (!busy) { nd.vu.x = aim; nd.vu.v = 0; } }
        place(); if (busy) step(now); else run = false; }); };
      // v: [dB, …] as the pedal gives it (gain reduction: 0 or less, the most of its bands; a level: dB against 0 VU), or null to rest
      box.gain = function (v) { v = (v || []).filter(function (x) { return isFinite(x); }); aim = gr ? Math.min.apply(null, [0].concat(v)) : v.length ? A.along(Math.max.apply(null, v)) : 0; box.classList.toggle('glive', !!v.length); if (!run) { run = true; step(0); } };
      box.say = function (s) { note.textContent = s; }; place(); if (nd.gr || nd.vu.x) box.gain(null);
    }
    after(); return box;
  }
  // a window closed: let its drawing go
  function drop(where) { if (live[where]) { live[where].art.free(); delete live[where]; } if (PN.cabDrop) PN.cabDrop(where); }
  A.onlost = function () { live = {}; if (PN.cabLost) PN.cabLost(); if (PN.artLost) setTimeout(PN.artLost, 300); };
  PN.art = panel; PN.artLayout = layout; PN.artDrop = drop;
})();
