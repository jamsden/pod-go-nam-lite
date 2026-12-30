// The other effects' faces: drives and the like as a pedal, modulation as a moving wave, reverbs as a tail, gates as a level line,
// wahs as a treadle. Which settings a model has, and what its picture can show, is worked out from the settings' own names and
// units. No page code here (panels: kitpanel.js). A knob with no unit (0 to 10) gets a picture that is only a guide, and says so.
(function (root) {
  'use strict';
  var D = root.PGDelay || (typeof require === 'function' ? require('./delay.js') : null);
  var GROUPS = { distortion: 'box', modulation: 'mod', reverb: 'reverb', gate: 'gate', wah: 'wah', filter: 'mod', 'pitch-synth': 'box' };
  function layout(group, symbol, name, params) {
    var kind = GROUPS[group]; if (!kind || !params.length) return null;
    var at = {}, said = {}; if (params.some(function (p) { return !p || !p.symbolicID; })) return null;
    params.forEach(function (p, i) { at[p.symbolicID] = i; });
    function first(names) { for (var i = 0; i < names.length; i++) if (at[names[i]] !== undefined) return at[names[i]]; }
    function is(i, t) { return i !== undefined && params[i].valueType === t; }
    var lay = { kit: true, kind: kind, face: 'box', tint: kind, dials: [], sw: [], syncs: [] }, lead = [], n = (symbol || '') + ' ' + (name || '');
    [['TempoSync1', 'SyncSelect1'], ['TempoSync2', 'SyncSelect2']].forEach(function (s) { if (at[s[0]] !== undefined && at[s[1]] !== undefined) { lay.syncs.push({ sync: at[s[0]], note: at[s[1]] }); said[at[s[0]]] = said[at[s[1]]] = true; } });
    if (kind === 'mod') {
      var steps = at.Step1 !== undefined, r = first(['Speed', 'Rate', 'LFORate']);
      if (/Rotary/.test(n) && is(r, 2)) { lay.kind = 'rotary'; lay.fast = r; lay.slow = at.SlowSpeed; lay.quick = at.FastSpeed; if (lay.slow === undefined || lay.quick === undefined) lay.kind = 'box'; }
      else if (steps || !is(r, 1) || /FreqShift|Envelope/.test(n) || params[r].max > 20 || (group === 'filter' && params[r].max <= 1)) lay.kind = 'box';
      else {
        lay.rate = r; lay.hz = params[r].max > 1; lay.depth = first(['Depth', 'Intensity', 'Width', 'Range', 'ChorusIntensity']); if (!is(lay.depth, 1)) lay.depth = undefined;
        if (at.LFO !== undefined && at.LFORate === r) lay.depth = undefined;
        lay.shape = first(['WaveShape', 'LFOShape', 'Wave', 'Shape']); if (lay.shape !== undefined && params[lay.shape].valueType === 1) lay.shape = undefined;
        lay.duty = is(at.DutyCycle, 1) ? at.DutyCycle : undefined; lay.sync = lay.syncs[0]; lead = [r, lay.depth];
      }
      if (group === 'filter') lay.tint = 'filter';
    } else if (kind === 'reverb') {
      lay.decay = first(['Decay', 'Dwell']); lay.pre = first(['Predelay', 'PreDelay']); lay.mix = at.Mix; if (!is(lay.mix, 1)) return null;
      if (!is(lay.decay, 1)) lay.decay = undefined; if (!is(lay.pre, 1)) lay.pre = undefined;
      lay.secs = lay.decay !== undefined && /^time_sec/.test(params[lay.decay].displayType || ''); lay.size = at.RoomSize; lay.rise = at.RiseTime; if (lay.decay === undefined && lay.size === undefined) return null;
      lay.face = /Spring/i.test(n) ? 'spring' : /Plate/i.test(n) ? 'plate' : /Room|Hall|Chamber|Cave|Tile|Ambience|Echo|Duck/i.test(n) ? 'room' : 'tank'; lead = [lay.pre, lay.decay, lay.mix];
    } else if (kind === 'gate') {
      lay.open = first(['OpenThreshold', 'Threshold']); lay.close = at.CloseThreshold; lay.hold = at.HoldTime; lay.fall = at.Decay; if (!is(lay.open, 1) || !is(lay.fall, 1) || params[lay.open].min > -40) return null;
      lead = [lay.open, lay.close, lay.hold, lay.fall];
    } else if (kind === 'wah') {
      lay.pedal = at.Pedal; if (!is(lay.pedal, 1)) return null; lay.lo = at.FcLow; lay.hi = at.FcHigh; if (lay.lo === undefined || lay.hi === undefined) lay.lo = lay.hi = undefined; lead = [lay.pedal, lay.lo, lay.hi];
    }
    if (lay.kind === 'box') { lay.name = true; lay.face = /Arbitrator|FacialFuzz|FuzzFace/i.test(n) ? 'round' : 'box'; }
    lead.forEach(function (i) { if (i !== undefined && !said[i]) { said[i] = true; lay.dials.push(i); } });
    params.forEach(function (p, i) { if (!said[i]) (p.valueType === 1 ? lay.dials : lay.sw).push(i); });
    return lay.kind === 'box' && params.length > 16 ? null : lay;        // a whole synth reads better as its list
  }
  // one turn of the wave, 0 to 1, for a shape by its name on the pedal; t is how far round (0 to 1)
  function wave(name, t, duty) {
    t = t - Math.floor(t); var s = String(name || 'Sine');
    if (/Saw(tooth)? Up|Ramp Up/.test(s)) return t; if (/Saw(tooth)? Down|Ramp Down/.test(s)) return 1 - t;
    if (/^Triangle/.test(s)) return t < 0.5 ? 2 * t : 2 - 2 * t; if (/^Square/.test(s)) return t < (duty === undefined ? 0.5 : Math.max(0.02, Math.min(0.98, duty))) ? 1 : 0;
    if (/Exp Sine/.test(s)) return Math.pow((1 - Math.cos(2 * Math.PI * t)) / 2, 2.4);
    var v = (1 - Math.cos(2 * Math.PI * t)) / 2; return /Inverse/.test(s) ? 1 - v : v;
  }
  // seconds for one turn: from the note when Tempo Sync is on, from the rate in Hz, or null when the knob has no unit
  function period(lay, get, bpm) { return lay.sync && get(lay.sync.sync) ? D.noteTime(get(lay.sync.note), bpm) : lay.hz ? (get(lay.rate) > 0.001 ? 1 / get(lay.rate) : Infinity) : null; }
  function span(lay, get, bpm) {
    var T = period(lay, get, bpm); if (T === null) return 1; if (T === Infinity) return 10;
    return [0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 40].filter(function (x) { return x >= T * 2.6; })[0] || 60;
  }
  // turns shown for a knob with no unit: more as it goes up. A guide only.
  function guide(p, v) { return 1.2 + 6.8 * (v - p.min) / ((p.max - p.min) || 1); }
  function guideTo(p, n) { return p.min + (n - 1.2) / 6.8 * (p.max - p.min); }
  // how loud a gated note is let through (dB, or null when shut) t seconds after it is struck. The note itself falls in a straight line of dB.
  function gate(lay, get, len, top, bot) {
    var fallRate = (top - bot) / len, open = get(lay.open), close = lay.close === undefined ? open : Math.min(open, get(lay.close)), hold = lay.hold === undefined ? 0 : get(lay.hold), fall = Math.max(0.001, get(lay.fall));
    var ever = top >= open, shut = ever ? (top - close) / fallRate + hold : 0;
    return { ever: ever, shut: shut, end: ever ? shut + fall : 0, at: function (t) { var v = top - fallRate * t; return !ever ? null : t <= shut ? v : t < shut + fall ? v - 60 * (t - shut) / fall : null; }, close: close };
  }
  // the wah's peak for where the pedal is: evenly in octaves from Fc Low to Fc High. The guides give the two ends only.
  function peak(lo, hi, at) { return lo * Math.pow(hi / lo, Math.max(0, Math.min(1, at))); }
  function say(p, v) {
    var dt = p.displayType || ''; if (typeof v !== 'number') return '';
    if (/^time_sec/.test(dt)) return v.toFixed(1) + ' s'; if (/_Rate$/.test(dt)) return v.toFixed(1) + ' Hz';
    if (/^comp_(decay|hold)/.test(dt)) return D.secs(v);
    return D.say(p, v) || '';
  }
  var api = { layout: layout, wave: wave, period: period, span: span, guide: guide, guideTo: guideTo, gate: gate, peak: peak, say: say };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGKit = api;
})(typeof self !== 'undefined' ? self : this);
