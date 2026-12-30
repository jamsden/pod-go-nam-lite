// The level meter: the POD Go's own reading of its output, asked for over USB (PodGo.prototype.level; firmware with the level patch
// only). In dB, a new value 20 times a second (once a second with the first test firmware), after the Output block's level and before the volume knob (measured on a pedal 2026-12-25).
// Nothing is changed on the pedal, and no sound comes to the computer. Findings: notes/level-meter-firmware/FINDINGS.md.
(function (root) {
  var QUIET = -60, POW = function (d) { return Math.pow(10, d / 10); }, DB = function (p) { return p > 0 ? 10 * Math.log10(p) : -Infinity; };
  // The values since the last start: now, the average while playing (gaps and fading notes left out), and the highest. The average is
  // made from one-second pieces, so that the short gaps between notes count and longer ones don't, however often the values come.
  function Level() { this.reset(); }
  Level.prototype.reset = function () { this.v = []; this.p = null; this.top = -Infinity; this.last = -Infinity; };
  // l, r: the newest value. t: when, in ms (left out: a value for each second). hl, hr: the highest since the value before
  Level.prototype.add = function (l, r, t, hl, hr) {
    var w = (POW(l) + POW(r)) / 2; this.last = DB(w); this.top = Math.max(this.top, l, r, hl === undefined ? l : hl, hr === undefined ? r : hr);
    if (!this.p) this.p = { t: t, w: 0, n: 0 };
    this.p.w += w; this.p.n++;
    if (t === undefined || t - this.p.t >= 1000) { var d = DB(this.p.w / this.p.n); this.p = null; if (d > QUIET) { this.v.push(d); if (this.v.length > 3600) this.v.shift(); } }
  };
  Level.prototype.average = function () {
    if (!this.v.length) { var d = this.p && this.p.n > 4 ? DB(this.p.w / this.p.n) : -Infinity; return d > QUIET ? d : -Infinity; }
    var mean = function (a) { return DB(a.reduce(function (s, d) { return s + POW(d); }, 0) / a.length); }, from = mean(this.v) - 10;
    return mean(this.v.filter(function (d) { return d >= from; }));
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = { Level: Level }; return; }

  var dev = 'POD Go', pop = null, spot = null;   // the window the card is in when it's popped out, and its place in the page
  var $ = function (id) { return (pop && !pop.closed && pop.document.getElementById(id)) || document.getElementById(id); }, M = { on: false, turn: 0, level: new Level() }, HINT = 'Play for about ten seconds. Closer to 0 is louder.';
  var show = function (v) { return isFinite(v) && v > QUIET ? (v < 0 ? '−' : '') + Math.abs(v).toFixed(1) : '—'; };
  function say(t, bad) { $('lvNote').textContent = t; $('lvNote').classList.toggle('bad', !!bad); }
  // The bars go up at once and come down at a steady pace, drawn with the screen; the numbers change four times a second, to be readable
  var bar = [QUIET, QUIET], aim = [QUIET, QUIET], recent = [], drawn = 0, FALL = 45 / 1000;
  function bars() { bar.forEach(function (d, c) { $('lvBar' + c).style.setProperty('--w', Math.max(0, Math.min(100, (1 - d / QUIET) * 100)).toFixed(1) + '%'); }); }
  function nums() {
    $('lvNow').textContent = show(recent.length ? DB(recent.reduce(function (s, x) { return s + x[1]; }, 0) / recent.length) : -Infinity);
    $('lvAvg').textContent = show(M.level.average()); $('lvTop').textContent = show(M.level.top);
  }
  function take(r, t) {
    M.level.add(r.l, r.r, t, r.hl, r.hr); aim = [Math.max(QUIET, r.hl), Math.max(QUIET, r.hr)]; needles[0].to = VU.place(r.l, ref()); needles[1].to = VU.place(r.r, ref());
    recent.push([t, POW(M.level.last)]); while (recent.length > 1 && t - recent[0][0] > 300) recent.shift();
    if (t - drawn >= 250) { drawn = t; nums(); }
  }
  // ---- the VU meters (vu.js), in the popped-out window only: a needle for each side, following the average level, not the peaks
  var VU = root.PGVU, needles = [new VU.Needle(), new VU.Needle()], vu = null;
  function keep(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function ref() { var v = +keep('lvRef'); return v >= -30 && v <= -10 ? v : -18; }
  function wantVu() { return keep('lvStyle') !== 'bars'; }
  function swing(ms) {
    if (!vu) return;
    var x = needles.map(function (n) { return n.step(ms / 1000); });
    vu.draw(x);
  }
  function style() {
    var on = !!pop && wantVu(), box = $('lvVuBox');
    if (vu && !on) { vu.free(); vu = null; box.textContent = ''; }
    if (on && !vu) {
      var c = pop.document.createElement('canvas'); box.hidden = false; box.appendChild(c);
      try { vu = new VU.Meters(c); vu.theme(pop.getComputedStyle(pop.document.body).backgroundColor); } catch (e) { vu = null; box.textContent = ''; on = false; say('The VU meters can\'t be drawn on this computer, so here are the bars.', true); }
    }
    box.hidden = !on; $('levelCard').classList.toggle('vu', on); $('lvRefBox').hidden = !on;
    [['lvBars', !on], ['lvVu', on]].forEach(function (b) { $(b[0]).classList.toggle('on', b[1]); $(b[0]).setAttribute('aria-pressed', String(b[1])); });
  }
  function front() { var on = keep('lvFront') !== '0'; $('lvFront').classList.toggle('on', on); $('lvFront').setAttribute('aria-pressed', String(on)); if (root.companion && root.companion.padOnTop) root.companion.padOnTop(on, 'levelmeter'); }
  function dress() {
    if (!pop || pop.closed) return;
    pop.document.documentElement.dataset.theme = document.documentElement.dataset.theme || 'studio';
    setTimeout(function () { if (vu && pop) vu.theme(pop.getComputedStyle(pop.document.body).backgroundColor); }, 60);
  }
  function popOut() {
    var w = root.open('about:blank', 'levelmeter'); if (!w) { say('The meter window could not open.', true); return; }
    keep('lvStyle', 'vu');                         // the button says VU meters, so that's what opens; Bars is a click away
    var card = $('levelCard'), d = w.document; d.title = 'VU meters'; d.body.className = 'lvpop';
    document.querySelectorAll('link[rel=stylesheet]').forEach(function (l) { var n = d.createElement('link'); n.rel = 'stylesheet'; n.href = l.href; n.onload = dress; d.head.appendChild(n); });
    spot = document.createComment('level meter'); card.parentNode.insertBefore(spot, card); d.body.appendChild(d.adoptNode(card));
    pop = w; dress(); $('lvPop').textContent = 'Dock'; $('lvTools').hidden = false; style(); setTimeout(front, 100); animate();
    w.addEventListener('pagehide', dock);
  }
  function dock() {
    if (!pop) return;
    var w = pop, card = w.document.getElementById('levelCard'); if (vu) { vu.free(); vu = null; }
    pop = null; if (card && spot) spot.parentNode.replaceChild(document.adoptNode(card), spot); spot = null;
    $('lvVuBox').textContent = ''; $('lvPop').textContent = 'VU meters'; $('lvTools').hidden = true; style();
    if (!w.closed) w.close();
    if (M.on && !M.page) stop(); else animate();
  }
  function rest() { needles.forEach(function (n) { n.to = 0; }); }
  function clear() { rest(); bar = [QUIET, QUIET]; aim = bar.slice(); recent = []; drawn = 0; bars(); nums(); }
  var film = 0;
  function animate() {                    // in the window the card is in, for as long as it's open; the needles come to rest by themselves
    var me = ++film, was = 0;
    (function next() {
      (pop || root).requestAnimationFrame(function (t) {
        if (me !== film || $('levelCard').hidden) return;
        var ms = was ? Math.min(250, t - was) : 0; was = t;
        bar = bar.map(function (d, c) { return Math.max(aim[c], d - FALL * Math.min(100, ms)); }); bars(); if (root.PGMatch && root.PGMatch.live) root.PGMatch.live(bar[0], bar[1]); swing(ms); next();
      });
    })();
  }
  function lit(on) { M.on = on; }
  function restart() { M.level.reset(); clear(); }
  function stop() { M.turn++; clearTimeout(M.timer); lit(false); $('levelCard').hidden = true; restart(); }
  function close() { stop(); dock(); if (root.PGMatch) root.PGMatch.close(); }
  // the Levels page opens or closes: the meter runs while it's on show, or in a window of its own
  function page(on) { M.page = on; if (on ? !M.on : !pop) { if (on) root.PGLevel.start(); else stop(); } }
  // read(): the pedal's answer, or null when it's busy with something else. where(): the preset and snapshot playing: a change starts again.
  function open(read, where) {
    stop(); var me = M.turn, n = null, at = where(); lit(true); $('levelCard').hidden = false; say(HINT); animate();
    (async function next() {
      var r; try { r = await read(); } catch (e) { r = { error: e.message }; }
      if (me !== M.turn) return;
      if (r && (r.error || r.state < 0)) { lit(false); M.turn++; rest(); aim = [QUIET, QUIET]; say(r.error ? 'The ' + dev + ' stopped giving its level: ' + r.error : 'The ' + dev + '\'s level meter isn\'t running. Turn the pedal off and on, then connect again.', true); return; }
      var now = where(); if (now !== at) { at = now; n = null; restart(); }
      if (r && r.n !== n) {
        if (n !== null) { take(r, performance.now()); }   // the first value may still hold the sound from before
        n = r.n;
      }
      M.timer = setTimeout(next, 40);
    })();
  }
  $('lvReset').onclick = restart;
  $('lvPop').onclick = function () { if (pop) dock(); else popOut(); };
  $('lvBars').onclick = function () { keep('lvStyle', 'bars'); style(); };
  $('lvVu').onclick = function () { keep('lvStyle', 'vu'); style(); };
  $('lvFront').onclick = function () { keep('lvFront', keep('lvFront') === '0' ? '1' : '0'); front(); };
  for (var db = -10; db >= -30; db -= 2) { var o = document.createElement('option'); o.value = db; o.textContent = '−' + -db + ' dB'; $('lvRef').appendChild(o); }
  $('lvRef').value = String(ref()); $('lvRef').onchange = function () { keep('lvRef', this.value); };
  new MutationObserver(dress).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.addEventListener('pagehide', function () { if (pop && !pop.closed) pop.close(); });
  // straight to the window, for a pedal without a Levels page (the HX Effects): opened again, it comes to the front
  function own(name) { dev = name || dev; if (pop && !pop.closed) { pop.focus(); return; } root.PGLevel.start(); if (M.on) popOut(); }
  // readings taken by someone else (match.js): shown here too
  function feed(r) { if (M.on) take(r, performance.now()); }
  root.PGLevel = { feed: feed, ref: ref, show: page, window: own, open: open, close: close, start: function () {}, state: M, dev: function () { return { pop: pop, vu: !!vu, needles: needles }; } };
})(typeof self !== 'undefined' ? self : this);
