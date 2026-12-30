// The delays: which settings a model has, what its face looks like, and when each repeat comes. No page code here (panels:
// delaypanel.js). Times follow Line 6's guide: on a stereo delay, Scale is the right side's time as a share of the left's.
// Levels are the settings' own (Mix, then Feedback for each round), not measured on a pedal.
(function (root) {
  'use strict';
  // [the model's symbol, face, colour, how its times work]. Left on the plain settings, because how they space their repeats isn't
  // written down anywhere: Multi-Head, Cosmos Echo, Multi Pass, Euclidean, Glitch, Crisscross, Tesselator, Ratchet, ADT, Double Take.
  var FACES = [
    [/DelayTransistorTape|DL4TapeEcho|DL4TubeEcho/, 'tape', 'amber'], [/DL4EchoPlatter/, 'platter', 'amber'],
    [/DelayBucketBrigade|DelayElephantMan|DelayAdriaticDelay|DelaySwellAdriatic|DL4AnalogDelay/, 'analog', 'ok'],
    [/DelayPingPong|DL4PingPong/, 'digital', 'accent', 'pingpong'], [/DelayMultitap[46]|DelayHarmonyDelay/, 'digital', 'accent', 'taps'],
    [/DelayReverseDelay|DL4Reverse/, 'digital', 'accent', 'reverse'],
    [/DelaySimpleDelay|DelayDualDelay|DL4StereoDelay|DelayVintageDigital|DelaySwellVintageDigital|DelayDuckedDelay|DL4DynamicDelay|DL4DigDelay|DL4LowResDelay|DelayModChorusEcho|DelaySweepEcho|DL4SweepEcho|DelayPitch(Mono|Stereo)|DL4AutoVol|L6BubbleEcho|L6PhazeEko|DelayHeliosphere/, 'digital', 'accent']];
  // the view for a model, with each setting's place in the block; null when it isn't one of these or its settings aren't the ones expected
  function layout(symbol, params) {
    var f = FACES.filter(function (x) { return x[0].test(symbol || ''); })[0]; if (!f) return null;
    var at = {}, used = {}, ok = true; params.forEach(function (p, i) { if (p && p.symbolicID) at[p.symbolicID] = i; });
    function ix(n) { if (at[n] !== undefined) used[at[n]] = true; return at[n]; }
    function need(n) { var i = ix(n); if (i === undefined) ok = false; return i; }
    var kind = f[3] || 'plain', two = at['Left Time'] !== undefined || at.LTime !== undefined, lay = { delay: true, face: f[1], tint: f[2], kind: kind, lanes: [], taps: [], mix: undefined };
    if (two) {
      var dual = at['Left Time'] !== undefined;
      lay.lanes = [{ side: 'L', time: need(dual ? 'Left Time' : 'LTime'), fb: need(dual ? 'LeftFeedback' : 'LFeedback'), sync: need('TempoSync1'), note: need('SyncSelect1') },
        { side: 'R', time: need(dual ? 'Right Time' : 'RTime'), fb: need(dual ? 'RightFeedback' : 'RFeedback'), sync: need('TempoSync2'), note: need('SyncSelect2') }];
      if (dual) { lay.lanes[0].mix = need('MixL'); lay.lanes[1].mix = need('MixR'); } else lay.lanes[0].mix = lay.lanes[1].mix = need('Mix');
    } else {
      var one = { time: need('Time'), fb: need('Feedback'), sync: need('TempoSync1'), note: need('SyncSelect1'), mix: need('Mix') }; lay.lanes = [one];
      if (kind === 'taps') {
        for (var n = 1; at['Tap' + n + 'Delay'] !== undefined; n++) lay.taps.push({ n: 'Tap ' + n, mark: n, scale: ix('Tap' + n + 'Delay'), pan: need('Tap' + n + 'Pan'), level: need('Tap' + n + 'Level') });
        if (at.LevelRootVoice !== undefined) {
          lay.taps.push({ n: 'Root', mark: 'Rt', pan: need('PanRootVoice'), level: need('LevelRootVoice') });
          for (n = 1; n <= 2; n++) lay.taps.push({ n: 'Voice ' + n, mark: n, scale: need('DelayVoice' + n), pan: need('PanVoice' + n), level: need('LevelVoice' + n), shift: need('IntervalVoice' + n) });
        }
        if (!lay.taps.length) ok = false;
      } else {
        // On the Harmony Delay "Scale" is a musical scale; there it stays with the choices. Here it is the right side's time.
        var sc = kind === 'pingpong' ? (at.Scale !== undefined ? need('Scale') : need('Offset')) : /Mono$/.test(symbol) ? undefined : at.Scale;
        if (sc !== undefined) { used[sc] = true; one.side = 'L'; lay.lanes.push({ side: 'R', scale: sc, of: 0, fb: one.fb, sync: one.sync, note: one.note, mix: one.mix }); }
        if (kind === 'pingpong') lay.spread = ix('Spread');
      }
    }
    if (!ok) return null;
    lay.swell = at.Swell !== undefined || (at.Attack !== undefined && at.Threshold !== undefined);
    lay.dials = []; lay.sw = []; var said = {};
    lay.taps.forEach(function (t) { ['scale', 'pan', 'level', 'shift'].forEach(function (k) { if (t[k] !== undefined) said[t[k]] = true; }); });
    lay.lanes.forEach(function (l) { said[l.sync] = said[l.note] = true; [l.time, l.scale, l.fb, l.mix].forEach(function (i) { if (i !== undefined && !said[i]) { said[i] = true; lay.dials.push(i); } }); });
    params.forEach(function (p, i) { if (!said[i]) (p.valueType === 1 ? lay.dials : lay.sw).push(i); });
    return lay;
  }
  var NOTE = ['1/1', '1/2 Dotted', '1/2', '1/2 Triplet', '1/4 Dotted', '1/4', '1/4 Triplet', '1/8 Dotted', '1/8', '1/8 Triplet', '1/16 Dotted', '1/16', '1/16 Triplet', '1/32 Dotted', '1/32', '1/32 Triplet', '1/64 Dotted', '1/64', '1/64 Triplet'];
  // a note's length in quarter notes
  function beats(v) { var m = /^1\/(\d+)( \w+)?/.exec(NOTE[v - 1] || NOTE[5]); return 4 / +m[1] * (m[2] === ' Dotted' ? 1.5 : m[2] === ' Triplet' ? 2 / 3 : 1); }
  function noteTime(v, bpm) { return beats(v) * 60 / (bpm > 0 ? bpm : 120); }
  function noteFor(t, bpm) { var b = 1, d = Infinity; NOTE.forEach(function (_, i) { var e = Math.abs(Math.log(noteTime(i + 1, bpm) / Math.max(t, 0.001))); if (e < d) { d = e; b = i + 1; } }); return b; }
  // seconds from the note to a lane's first repeat, before Scale
  function base(lane, get, bpm) { return get(lane.sync) ? noteTime(get(lane.note), bpm) : get(lane.time); }
  function sides(pan) { return [Math.min(1, 2 * (1 - pan)), Math.min(1, 2 * pan)]; }
  // every repeat up to `until` seconds: {t, l, r, lane or tap, n (the round, from 1)}; l and r are 0 to 1. Mono models have l = r.
  function repeats(lay, get, bpm, until, most) {
    var out = [], max = most || 24;
    function round(first, step, fb, fn) { for (var n = 1, g = 1; n <= max; n++, g *= fb) { var t = first + step * (n - 1); if (t > until || g < 0.01) break; fn(t, g, n); if (step < 0.001) break; } }
    if (lay.taps.length) {
      var L = lay.lanes[0], T = base(L, get, bpm), mix = get(L.mix);
      lay.taps.forEach(function (p, k) { var s = sides(get(p.pan)), v = mix * get(p.level); round(T * (p.scale === undefined ? 1 : get(p.scale)), T, get(L.fb), function (t, g, n) { out.push({ t: t, l: v * g * s[0], r: v * g * s[1], tap: k, n: n }); }); });
      return out;
    }
    var two = lay.lanes.length > 1, w = lay.spread === undefined ? 1 : get(lay.spread);
    lay.lanes.forEach(function (l, k) {
      var T = base(l.of === undefined ? l : lay.lanes[l.of], get, bpm), first = l.scale === undefined ? T : T * get(l.scale), s = !two ? [1, 1] : k ? [1 - w, 1] : [1, 1 - w];
      round(first, lay.kind === 'pingpong' ? T : first, get(l.fb), function (t, g, n) { var v = get(l.mix) * g; out.push({ t: t, l: v * s[0], r: v * s[1], lane: k, n: n }); });
    });
    return out;
  }
  // how many seconds to show: the first repeats and the tail down to a tenth, on a round number
  function span(lay, get, bpm) {
    var T = Math.max.apply(null, lay.lanes.map(function (l) { return base(l.of === undefined ? l : lay.lanes[l.of], get, bpm); })), fb = Math.max.apply(null, lay.lanes.map(function (l) { return get(l.fb); }));
    var n = fb <= 0.05 ? 2 : Math.min(7, Math.max(3, Math.ceil(Math.log(0.1) / Math.log(Math.min(0.97, fb))))), want = T * (n + 0.35);
    return [0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 30, 40].filter(function (x) { return x >= want; })[0] || 60;
  }
  function secs(t) { return t < 0.01 ? (t * 1000).toFixed(1) + ' ms' : t < 1 ? Math.round(t * 1000) + ' ms' : t.toFixed(2) + ' s'; }
  // the cut filters say Off at their open end, as on the pedal
  function hz(p, v) { return (/low_cut/.test(p.displayType) ? v <= 19.95 : v > 20000.1) ? 'Off' : v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : Math.round(v) + ' Hz'; }
  function say(p, v) { return p.displayType === 'frequency' && v < 20 ? v.toFixed(1) + ' Hz' : /_(low|high)_cut$/.test(p.displayType || '') ? hz(p, v) : /^time_ms/.test(p.displayType || '') ? secs(v) : /^integer_slider_signed/.test(p.displayType || '') ? (v > 0 ? '+' : '') + Math.round(v) : null; }
  var api = { layout: layout, repeats: repeats, span: span, base: base, noteTime: noteTime, noteFor: noteFor, NOTE: NOTE, secs: secs, say: say };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGDelay = api;
})(typeof self !== 'undefined' ? self : this);
