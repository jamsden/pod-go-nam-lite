// The Levels page (POD Go): a small mixer with a fader for each snapshot's Output level and one for the whole preset, and matching.
// Evening out snapshots and presets by the pedal's own level. The app plays a short riff into the pedal over USB (or you play), visits
// the snapshots, reads how loud each one comes out, and works out a new Output level for each. Nothing is changed until Apply, and
// Apply changes the open preset only: Save to device keeps it. live.js does the talking (hooks.matchRun).
(function (root) {
  'use strict';
  var DB = function (p) { return 10 * Math.log10(p); }, POW = function (d) { return Math.pow(10, d / 10); };
  var RIFF_S = 4, GAIN_MIN = -120, GAIN_MAX = 20;
  // The riff: plucked strings (Karplus-Strong), chords then single notes, the same every time. Made here, not a recording. Peak 0.35.
  function riff(rate) {
    var n = Math.round(RIFF_S * rate), out = new Float32Array(n), seed = 7;
    var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
    var hz = function (m) { return 440 * Math.pow(2, (m - 69) / 12); };
    function pluck(at, midi, len, vel) {
      var N = rate / hz(midi), L = Math.floor(N), fr = N - L, buf = new Float32Array(L + 2), i, lp = 0, start = Math.round(at * rate), m = Math.min(Math.round(len * rate), n - start), p = 0;
      for (i = 0; i < buf.length; i++) { lp += 0.45 * (rnd() - lp); buf[i] = lp; }
      var size = buf.length, prev = 0;
      for (i = 0; i < m; i++) {
        var a = buf[p], b = buf[(p + 1) % size], y = a * (1 - fr) + b * fr;
        buf[p] = 0.9965 * 0.5 * (y + prev); prev = y; p = (p + 1) % size;
        out[start + i] += y * vel * Math.min(1, (m - i) / (0.02 * rate));
      }
    }
    var chord = function (at, notes, len, vel) { notes.forEach(function (x, k) { pluck(at + k * 0.012, x, len, vel); }); };
    chord(0, [40, 47, 52, 56, 59, 64], 0.95, 0.5); chord(1, [45, 52, 57, 61, 64], 0.48, 0.55); chord(1.5, [45, 52, 57, 61, 64], 0.48, 0.45);
    [52, 55, 57, 59, 62, 64, 67, 64].forEach(function (x, k) { pluck(2 + k * 0.25, x, 0.32, 0.9); });
    var top = 0, i; for (i = 0; i < n; i++) top = Math.max(top, Math.abs(out[i]));
    for (i = 0; i < n; i++) out[i] *= 0.35 / top;
    return out;
  }
  // the average of readings [[left, right] in dB]; by hand, the pauses are left out (more than 12 dB under the loud half)
  function average(list, byHand) {
    var p = list.map(function (x) { return (POW(x[0]) + POW(x[1])) / 2; }); if (!p.length) return -Infinity;
    if (byHand) { var s = p.slice().sort(function (a, b) { return b - a; }), loud = s[Math.floor(s.length / 4)]; p = p.filter(function (x) { return x > loud / 16; }); }
    return DB(p.reduce(function (a, b) { return a + b; }, 0) / p.length);
  }
  // rows [{level, gain}] -> what each needs to reach the target, in 0.1 dB, within the Output block's range
  function plan(rows, target) {
    return rows.map(function (r) {
      if (!isFinite(r.level) || r.level < -60) return { change: null };
      var want = r.gain + target - r.level, gain = Math.round(Math.max(GAIN_MIN, Math.min(GAIN_MAX, want)) * 10) / 10;
      return { change: Math.round((gain - r.gain) * 10) / 10, gain: gain, short: want > GAIN_MAX + 0.05 ? Math.round((want - GAIN_MAX) * 10) / 10 : 0 };
    });
  }
  // A fader's travel, 0 (bottom) to 1 (top), as on a mixing desk: fine around 0 dB, coarse far down
  var LAW = [[-120, 0], [-60, 0.05], [-40, 0.15], [-20, 0.35], [-10, 0.53], [0, 0.72], [10, 0.87], [20, 1]];
  function walk(v, a, b) { for (var i = 1; i < LAW.length - 1 && v > LAW[i][a]; i++); var p = LAW[i - 1], q = LAW[i]; return p[b] + (Math.max(LAW[0][a], Math.min(LAW[LAW.length - 1][a], v)) - p[a]) / (q[a] - p[a]) * (q[b] - p[b]); }
  function travel(db) { return walk(db, 0, 1); }
  function gainAt(x) { return walk(x, 1, 0); }
  // the whole preset up or down: as far as the snapshot nearest its limit can go, so that the differences stay
  function together(gains, change) { return Math.max(GAIN_MIN - Math.min.apply(null, gains), Math.min(GAIN_MAX - Math.max.apply(null, gains), change)); }
  var api = { riff: riff, average: average, plan: plan, travel: travel, gainAt: gainAt, together: together, RIFF_S: RIFF_S };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---- the riff out of the computer and into the pedal's USB 3/4, whatever the computer's own sound output is
  async function player() {
    if (A.hooks.demo && A.hooks.demo()) return function () {};   // the demo plays nothing, least of all into a real pedal
    var list = await navigator.mediaDevices.enumerateDevices();
    var dev = list.find(function (d) { return d.kind === 'audiooutput' && /POD ?Go/i.test(d.label) && d.deviceId !== 'default'; });
    if (!dev) throw new Error('This computer doesn\'t show the POD Go as a sound device, so the riff can\'t be played. Choose "I\'ll play" instead.');
    var ctx = new AudioContext({ sampleRate: 48000, sinkId: dev.deviceId }), out = ctx.destination;
    try {
      if (out.maxChannelCount < 4) throw new Error('The POD Go\'s USB 3/4 can\'t be reached from here (' + out.maxChannelCount + ' channels). Choose "I\'ll play" instead.');
      out.channelCount = 4; out.channelCountMode = 'explicit'; out.channelInterpretation = 'discrete';
      var r = riff(48000), b = ctx.createBuffer(4, r.length, 48000); b.copyToChannel(r, 2); b.copyToChannel(r, 3);
      var src = ctx.createBufferSource(); src.buffer = b; src.loop = true; src.connect(out);
      await ctx.resume(); src.start();
    } catch (e) { ctx.close(); throw e; }
    return function () { try { src.stop(); } catch (e) {} ctx.close(); };
  }

  var A = root.CompanionApp, $ = function (id) { return document.getElementById(id); }, M = { rows: null, run: 0, key: '' };
  var keep = function (k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } };
  var num = function (v) { return isFinite(v) ? (v < 0 ? '−' : '') + Math.abs(v).toFixed(1) : '—'; }, sign = function (v) { return v > 0 ? '+' + v.toFixed(1) : v < 0 ? '−' + (-v).toFixed(1) : '0.0'; };
  function say(t, bad) { $('mtNote').textContent = t; $('mtNote').classList.toggle('bad', !!bad); }
  function el(p, tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; p.appendChild(e); return e; }
  function key() { var u = A.S.unit; return A.S.preset ? (u ? u.setlist + '/' + u.slot : 'file') + '/' + A.S.name : ''; }
  // Is there an Output level to set? Why not, in words, when a pedal or switch has it
  function usable() { return !!A.S.preset && !A.S.preset.helix; }
  function taken() { var c = A.S.preset.controllers()['11:1']; return c && !c.snap ? 'The Output level is on ' + (c.ctrl < 3 ? 'EXP ' + c.ctrl : 'a footswitch') + ' in this preset, so the faders can\'t set it.' : ''; }
  function metered() { return !!(A.hooks.metered && A.hooks.metered()); }
  // one row for each snapshot. raw: how loud it came out when measured, less its Output level then, so moving a fader needs no new measuring
  function fresh() {
    var pr = A.S.preset, old = M.key === key() && M.rows ? M.rows : []; M.key = key();
    M.rows = pr.snapshots().map(function (s, i) {
      var was = old.find(function (r) { return r.i === i; });
      return { i: i, name: s.name || 'Snapshot ' + (i + 1), colour: s.colour || 0, missing: !!s.missing, mute: i >= 4 && !!A.S.unit && !(A.hooks.canPlay56 && A.hooks.canPlay56()), raw: was ? was.raw : NaN, pick: was ? was.pick : true };
    }).filter(function (r) { return !r.missing; });
  }
  function gain(r) { return A.S.preset.paramIn(11, 1, r.i); }
  function level(r) { return r.raw + gain(r); }
  function target() {
    var got = M.rows.filter(function (r) { return isFinite(r.raw); }), v = $('mtTo').value, ref = keep('mtRef');
    if (v === 'ref') return ref ? ref.level : NaN;
    if (v === 'avg') return got.length ? DB(got.reduce(function (a, r) { return a + POW(level(r)); }, 0) / got.length) : NaN;
    var r = M.rows.find(function (x) { return x.i === +v; }); return r ? level(r) : NaN;
  }

  // ---- the mixer: one strip for each snapshot, and the whole preset
  var strips = [], drawn = '', LEVELS = -60, TICKS = [20, 10, 0, -10, -20, -40];
  function place(d) { return isFinite(d) ? Math.max(0, Math.min(100, (1 - d / LEVELS) * 100)) : 0; }
  function strip(box, r) {
    var s = { r: r }, e = s.el = el(box, 'div', 'strip' + (r ? '' : ' all')), nm = s.name = el(e, r ? 'button' : 'div', 'stname');
    if (r) { nm.type = 'button'; nm.style.setProperty('--snapc', A.colour(r.colour)); el(nm, 'small', '', String(r.i + 1)); nm.title = 'Play and edit this snapshot'; nm.onclick = function () { if (!M.run) A.pickSnap(r.i); }; }
    el(nm, 'span', '', r ? r.name : 'Whole preset');
    var mid = el(e, 'div', 'stmid'), sc = el(mid, 'div', 'stscale'); sc.setAttribute('aria-hidden', 'true');
    TICKS.forEach(function (d) { var t = el(sc, 'span', d ? '' : 'zero', d > 0 ? '+' + d : d < 0 ? '−' + -d : '0'); t.style.bottom = travel(d) * 100 + '%'; });
    var f = s.fader = el(mid, 'div', 'stfader'); f.tabIndex = 0; f.setAttribute('role', 'slider'); f.setAttribute('aria-orientation', 'vertical'); f.setAttribute('aria-valuemin', GAIN_MIN); f.setAttribute('aria-valuemax', GAIN_MAX);
    f.setAttribute('aria-label', 'Output level, ' + (r ? r.name : 'whole preset')); f.title = 'Drag up or down (Shift: fine). Double-click: 0 dB';
    s.ghost = el(f, 'u', 'stghost'); s.ghost.hidden = true; s.cap = el(f, 'i', 'stcap');
    var m = s.meter = el(mid, 'div', 'stmeter'); m.setAttribute('aria-hidden', 'true'); s.bars = [el(m, 'b'), el(m, 'b')]; s.held = el(m, 'u'); s.held.hidden = true;
    var v = s.val = el(e, 'input', 'stval'); v.type = 'text'; v.spellcheck = false; v.setAttribute('aria-label', 'Output level in dB, ' + (r ? r.name : 'whole preset')); v.title = 'Output level in dB. Type a number and press Enter';
    // (a click drops the selection the focus made)
    v.onfocus = function () { v.select(); }; v.onclick = function () { if (v.selectionStart === v.selectionEnd) v.select(); }; v.onkeydown = function (x) { x.stopPropagation(); if (x.key === 'Enter') { typed(); v.select(); } if (x.key === 'Escape') { v.value = num(s.now); v.blur(); } };
    var typed = v.onblur = function () { var x = v.value.trim() ? Number(v.value.replace('−', '-').replace(',', '.').replace(/dB/i, '')) : NaN; if (isFinite(x) && Math.abs(x - s.now) > 0.049) { begin(); move(s, x); end(); } sync(); v.value = num(s.now); };
    s.foot = el(e, 'div', 'stfoot');
    if (r) { var lab = el(s.foot, 'label'), cb = s.pick = el(lab, 'input'); cb.type = 'checkbox'; lab.title = 'Take part in matching'; cb.onchange = function () { r.pick = cb.checked; sync(); }; s.lev = el(lab, 'span', 'stlev'); s.chg = el(s.foot, 'span', 'stchg'); }
    else s.lev = el(s.foot, 'span', 'stlev', 'moves them all');
    // the hand on it: always from where the fader is, never a jump to where you clicked
    f.onpointerdown = function (x) {
      if (x.button !== 0 || !begin()) return; x.preventDefault(); f.focus(); f.setPointerCapture(x.pointerId);
      var y = x.clientY, at = travel(s.now), h = f.getBoundingClientRect().height || 1; e.classList.add('held');
      f.onpointermove = function (n) { at = Math.max(0, Math.min(1, at + (y - n.clientY) / h * (n.shiftKey ? 0.2 : 1))); y = n.clientY; var d = gainAt(at); move(s, Math.abs(d) < 0.25 && !n.shiftKey ? 0 : d); };
      f.onpointerup = f.onpointercancel = f.onlostpointercapture = function () { f.onpointermove = f.onpointerup = f.onpointercancel = f.onlostpointercapture = null; e.classList.remove('held'); end(); };
    };
    var nudge = function (d) { if (!begin()) return; move(s, s.now + d); clearTimeout(s.t); s.t = setTimeout(end, 300); };
    f.onwheel = function (x) { x.preventDefault(); if (x.deltaY) nudge(-Math.sign(x.deltaY) * (x.shiftKey ? 0.1 : 0.5)); };
    f.onkeydown = function (x) { var d = { ArrowUp: 0.5, ArrowRight: 0.5, ArrowDown: -0.5, ArrowLeft: -0.5, PageUp: 3, PageDown: -3 }[x.key]; if (d) { x.preventDefault(); nudge(x.shiftKey ? d / 5 : d); } };
    f.ondblclick = function () { if (begin()) { move(s, 0); end(); } };
    return s;
  }
  // One change, from taking hold to letting go: one step of undo. What the pedal is playing follows at once; the rest goes when you let go.
  var hand = null;
  function begin() {
    if (hand) return true; if (!usable() || M.run) return false;
    var why = taken(); if (why) { A.status(why, true); return false; }
    A.hist.before(); hand = { whole: false }; return true;
  }
  function move(s, want) {
    if (!hand) return; var pr = A.S.preset, ctl = pr.controllers()['11:1'], d;
    want = Math.round(Math.max(GAIN_MIN, Math.min(GAIN_MAX, want)) * 10) / 10;
    try {
      if (!s.r) {                                     // all of them, keeping their differences
        var g = M.rows.map(gain); d = together(g, want - Math.max.apply(null, g)); if (Math.abs(d) < 0.01) return;
        if (!ctl) pr.setParam(11, 1, g[0] + d, A.S.snap); else { M.rows.forEach(function (r, k) { pr.setParam(11, 1, g[k] + d, r.i); }); hand.whole = true; }
      } else {
        if (Math.abs(want - gain(s.r)) < 0.01) return;
        if (!ctl && M.rows.length > 1) { pr.setSnapControl(11, 1, true, GAIN_MIN, GAIN_MAX); hand.whole = true; }
        pr.setParam(11, 1, want, s.r.i); if (s.r.i !== A.S.snap) hand.whole = true;
      }
    } catch (e) { A.status(e.message, true); sync(); return; }
    if ((!s.r || s.r.i === A.S.snap) && A.hooks.param) A.hooks.param(11, 1, pr.paramIn(11, 1, A.S.snap), 'float');
    A.dirty(true); sync();
  }
  function end() { var h = hand; hand = null; if (h && h.whole && A.hooks.edited) A.hooks.edited(); }

  function options() {
    var ref = keep('mtRef'), to = $('mtTo'), was = to.value || '0'; to.textContent = '';
    M.rows.forEach(function (r) { el(to, 'option', '', r.name).value = r.i; });
    el(to, 'option', '', 'Their average').value = 'avg';
    if (ref) el(to, 'option', '', 'Reference: ' + ref.name + ' (' + num(ref.level) + ' dB)').value = 'ref';
    to.value = was; if (to.selectedIndex < 0) to.selectedIndex = 0;
  }
  // the page as things are now; the strips are made again only when the snapshots are others
  function draw() {
    if (!M.open) return;
    if (!usable()) { page(false); return; }
    var other = M.key !== key(); if (other && M.run) return;
    fresh(); if (other) say(HELP);
    var sig = JSON.stringify([M.key, M.rows.map(function (r) { return [r.i, r.name, r.colour, r.mute]; })]);
    if (sig !== drawn && !hand) { drawn = sig; var box = $('mixer'); box.textContent = ''; strips = M.rows.map(function (r) { return strip(box, r); }); strips.push(strip(box, null)); strips[strips.length - 1].el.classList.add('last'); }
    strips.forEach(function (s) { if (s.r) s.r = M.rows.find(function (r) { return r.i === s.r.i; }) || s.r; });
    options(); sync();
  }
  function sync() {
    if (!M.open || !usable()) return;
    var on = metered(), why = taken(), t = target(), plans = isFinite(t) ? plan(M.rows.map(function (r) { return { level: level(r), gain: gain(r) }; }), t) : [], any = false, cur = playing();
    M.rows.forEach(function (r, k) { var p = plans[k]; r.plan = r.pick && p && p.change ? p : null; if (r.plan) any = true; });
    strips.forEach(function (s) {
      var r = s.r, g = s.now = r ? gain(r) : Math.max.apply(null, M.rows.map(gain)), y = travel(g) * 100;
      s.cap.style.bottom = y + '%'; s.fader.setAttribute('aria-valuenow', g.toFixed(1)); s.fader.setAttribute('aria-valuetext', num(g) + ' dB'); if (document.activeElement !== s.val) s.val.value = num(g);
      s.el.classList.toggle('off', !!why || !!M.run); s.fader.setAttribute('aria-disabled', String(!!why || !!M.run)); s.val.disabled = !!why || !!M.run; s.meter.hidden = !on;
      if (!r) return;
      s.el.classList.toggle('now', r.i === cur); s.name.setAttribute('aria-pressed', String(r.i === cur));
      var l = level(r), p = r.plan; s.pick.checked = r.pick; s.pick.disabled = !!M.run || r.mute; s.foot.hidden = !on;
      s.lev.textContent = M.at === r.i ? 'listening' : r.quiet ? 'silent' : isFinite(l) ? num(l) + ' dB' : 'not measured'; s.held.hidden = !isFinite(l); s.held.style.bottom = place(l) + '%';
      s.chg.textContent = p ? sign(p.change) : ''; s.chg.classList.toggle('short', !!(p && p.short)); s.chg.title = p && p.short ? 'The Output block stops at +20 dB: still ' + p.short + ' dB short. Turn something in the chain up.' : p ? 'What Match will change' : '';
      s.ghost.hidden = !p; if (p) s.ghost.style.bottom = travel(p.gain) * 100 + '%';
    });
    $('mtBox').hidden = !on; $('mxWhy').textContent = why; $('mxWhy').hidden = !why;
    $('mtGo').textContent = M.run ? 'Stop' : 'Measure'; $('mtGo').disabled = !M.run && !M.rows.some(function (r) { return r.pick && !r.mute; }); $('mtApply').disabled = !any || !!M.run || !!why; $('mtRef').disabled = !!M.run || !isFinite(liveLevel()); $('mtTo').disabled = $('mtHow').disabled = !!M.run;
  }
  function playing() { return M.at !== null && M.at !== undefined ? M.at : A.S.snap; }
  // the pedal's level as it comes (level.js): on the strip that is playing, and on the whole preset's
  function live(l, r) {
    if (!M.open) return; var cur = playing();
    strips.forEach(function (s) { var on = !s.r || s.r.i === cur; s.bars[0].style.setProperty('--w', (on ? place(l) : 0).toFixed(1) + '%'); s.bars[1].style.setProperty('--w', (on ? place(r) : 0).toFixed(1) + '%'); });
  }
  function liveLevel() { var r = M.rows && M.rows.find(function (x) { return x.i === A.S.snap; }); return r ? level(r) : NaN; }
  async function measure() {
    if (M.run) { M.run = 0; say('Stopping…'); return; }
    if (M.key !== key()) fresh(); M.rows.forEach(function (r) { if (r.pick) { r.raw = NaN; r.quiet = false; } });
    var me = M.run = Date.now(), byHand = $('mtHow').value === 'hand', stop = null, picks = M.rows.filter(function (r) { return r.pick && !r.mute; });
    keep('mtHow', $('mtHow').value); draw();
    try {
      if (!byHand) { say('Playing the riff into the pedal…'); stop = await player(); }
      await A.hooks.matchRun({ snaps: picks.map(function (r) { return r.i; }), usb: !byHand, seconds: byHand ? 6 : RIFF_S, go: function () { return M.run === me; },
        again: async function () { stop(); stop = null; stop = await player(); },
        at: function (i, waiting) { M.at = i; var r = M.rows.find(function (x) { return x.i === i; }); say(byHand ? (waiting ? r.name + ': start playing…' : r.name + ': keep playing the same thing…') : 'Listening to ' + r.name + '…'); draw(); },
        got: function (i, list, was) { var r = M.rows.find(function (x) { return x.i === i; }), l = average(list, byHand); r.quiet = l <= -60; r.raw = r.quiet ? NaN : l - was; draw(); } });
      var quiet = picks.filter(function (r) { return r.quiet; });
      if (M.run === me && quiet.length) say((quiet.length === 1 ? quiet[0].name + ' was' : quiet.length + ' snapshots were') + ' silent, so left alone. Is the volume pedal up, and is a block turned right down? Then measure again.', true);
      else say(M.run === me ? 'Measured. The small marks show where each fader would go: press Match to move them there. Trust your ears for the last dB.' : 'Stopped. The preset is as it was.');
    } catch (e) { say(e.message, true); }
    finally { if (stop) stop(); M.run = 0; M.at = null; draw(); }
  }
  function apply() {
    var todo = M.rows.filter(function (r) { return r.plan; }), pr = A.S.preset; if (!todo.length || M.run || !begin()) return;
    var all = {}, failed = null; M.rows.forEach(function (r) { all[r.i] = gain(r); }); todo.forEach(function (r) { all[r.i] = r.plan.gain; }); hand = null;
    var one = M.rows.every(function (r) { return Math.abs(all[r.i] - all[M.rows[0].i]) < 0.05; });
    A.edit(function () {
      try {
        var ctl = pr.controllers()['11:1'];
        if (!ctl && !one) { pr.setSnapControl(11, 1, true, GAIN_MIN, GAIN_MAX); ctl = true; }
        if (!ctl) pr.setParam(11, 1, all[M.rows[0].i], A.S.snap); else M.rows.forEach(function (r) { pr.setParam(11, 1, all[r.i], r.i); });
      } catch (e) { failed = e; throw e; }
    });
    if (failed) { say(failed.message, true); return; }
    say('Matched, in the open preset. Undo takes it back; Save to device keeps it.');
  }

  // ---- the page: Edit or Levels
  var HELP = 'Measure plays or listens to each ticked snapshot and shows how loud it comes out. Nothing changes until you press Match.';
  function page(on) {
    on = !!on && usable(); if (on === !!M.open) { tabs(); return; }
    M.open = on; document.body.classList.toggle('mixpage', on); $('levelsPage').hidden = !on; tabs();
    if (on) { drawn = ''; var how = keep('mtHow'); if (how) $('mtHow').value = how; say(HELP); draw(); if (root.PGLevel) root.PGLevel.show(true); }
    else { M.run = 0; if (root.PGLevel) root.PGLevel.show(false); A.render(); }
  }
  function tabs() {
    var can = usable(); $('pageTabs').hidden = !can;
    [['pageEdit', !M.open], ['pageLevels', !!M.open]].forEach(function (b) { $(b[0]).setAttribute('aria-selected', String(b[1])); });
  }
  $('pageEdit').onclick = function () { page(false); }; $('pageLevels').onclick = function () { page(true); };
  $('mtGo').onclick = measure; $('mtApply').onclick = apply; $('mtTo').onchange = sync;
  $('mtRef').onclick = function () { var l = liveLevel(); if (isFinite(l)) { keep('mtRef', { level: l, name: (A.S.name || 'Preset') + ', ' + (A.S.preset.snapshot(A.S.snap).name || 'snapshot ' + (A.S.snap + 1)) }); options(); $('mtTo').value = 'ref'; sync(); say('Kept. Open another preset, measure it, and match it to this reference.'); } };
  api.close = function () { M.run = 0; }; api.draw = function () { tabs(); draw(); }; api.page = page; api.live = live; api.state = M; api.player = player; root.PGMatch = api;
})(typeof self !== 'undefined' ? self : this);
