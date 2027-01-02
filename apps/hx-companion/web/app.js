// POD Go Companion prototype: the editor page. The connected POD Go is live.js's: this file reaches it only through hooks.
(function () {
  'use strict';
  var C = window.PGCodec, P = window.PGPreset, api = window.companion;
  var $ = function (id) { return document.getElementById(id); };

  // ---- constants
  var APP = api.testPilot ? 'HX-Companion Test Pilot' : 'HX-Companion';
  var CSS_FILES = ['app.css', 'neon.css', 'app-after.css', 'layout.css', 'theme-studio.css', 'uiv2.css', 'panels.css', 'art.css'];   // for the popped-out windows
  var NAM_MODEL = 27;
  var NAM = { name: 'NAM A2 Lite', labels: ['Input', 'Bass', 'Mid', 'Treble', 'High Cut', 'Output', 'Model', 'Mid Freq', 'Q', null, 'Polarity'] };
  // Where the NAM block lives on each unit. POD Go: Line 6 Elektrik's id, Model = (slot - 1) / 100 (slots 1-101).
  // Modded HX Effects (tag bit 1): Xenomorph Fuzz Mono's id 555, ten knobs in Xenomorph's order (tools/effects.py
  // PARAMS), Model = the slot number itself (the unit truncates it; 1-128).
  var NAM_POD = { model: NAM_MODEL, labels: NAM.labels, place: 'Line 6 Elektrik', dev: 'POD Go', editor: 'POD Go Edit', maxSlot: 101,
    toSlot: function (v) { return Math.trunc(100 * (+v || 0) + 0.5) + 1; }, toVal: function (s) { return (s - 1) / 100; } };
  var NAM_HX = { model: 555, labels: ['Input', 'Treble', 'Output', 'Polarity', 'Bass', 'Mid', 'Model', 'Mid Freq', 'Q', 'High Cut'],
    place: 'Xenomorph Fuzz Mono', dev: 'HX Effects', editor: 'HX Edit', maxSlot: 128,
    toSlot: function (v) { return Math.trunc(+v || 0); }, toVal: function (s) { return s; } };
  var NAM_STOMP = Object.assign({}, NAM_HX, { dev: 'HX Stomp' });                // the NAM and HXtra firmware: the same block there
  // the order the NAM knobs are shown in on both units: Q (how wide Mid works) right after Mid and Mid Freq
  var NAM_ORDER = ['Input', 'Bass', 'Mid', 'Mid Freq', 'Q', 'Treble', 'High Cut', 'Output', 'Polarity', 'Model'];
  NAM_HX.params = [[0, 1, 0.5], [0, 1, 0.5], [0, 1, 0.5], [0, 1, 0, ['Normal', 'Inverted']], [0, 1, 0.5], [0, 1, 0.5], [0, 1000, 1],
    [150, 3000, 650, null, 'hz'], [0, 2, 0, ['0.7', '1.4', '2.8']], [0, 1, 1]].map(function (q, i) {
    var p = { name: NAM_HX.labels[i], symbolicID: NAM_HX.labels[i], min: q[0], max: q[1], default: q[2] };
    if (q[3]) p.labels = q[3]; if (q[4]) p.displayType = q[4]; return p;
  });
  NAM_STOMP.params = NAM_HX.params;
  var COLOURS = [['Auto', '#7b7598'], ['White', '#f2f0fa'], ['Red', '#ff3b3b'], ['Drk Orng', '#e8592a'], ['Lt Orng', '#ffae3b'],
    ['Yellow', '#ffe14a'], ['Green', '#3ee07a'], ['Turq', '#2bf0ff'], ['Blue', '#3b8cff'], ['Violet', '#a95cff'],
    ['Pink', '#ff5cc8'], ['Off', '#2a2640']];
  var GROUPS = {      // models file -> label and colour on the chain (the colours of the category icons in icons/)
    amp: ['Amp', '#ff3f00'], preamp: ['Preamp', '#ff3f00'], cab: ['Cab', '#f8513d'], cabmicirs: ['Cab', '#f8513d'], cabmicirswithpan: ['Cab', '#f8513d'],
    distortion: ['Drive', '#fcb031'], compressor: ['Dynamics', '#f2e04a'], gate: ['Dynamics', '#f2e04a'],
    modulation: ['Mod', '#00b7ee'], delay: ['Delay', '#51f663'], reverb: ['Reverb', '#ff8624'], eq: ['EQ', '#f2e04a'],
    filter: ['Filter', '#b586c0'], 'pitch-synth': ['Pitch/Synth', '#cc81e8'], wah: ['Wah', '#cc81e8'],
    volumepan: ['Vol/Pan', '#68fbf1'], sendreturn: ['FX Loop', '#83fcff'], fixed: ['IR', '#fb6ab1'], ir: ['IR', '#fb6ab1']
  };
  var NAM_COLOUR = '#b6f75f';            // the NAM block: its own icon's colour
  var KIND_GROUP = { 17: 'amp', 26: 'cab', 15: 'fixed', 9: 'sendreturn', 13: 'sendreturn', 23: 'eq' };
  var PAD_KEYS = ['origin', 'x_min_y_max', 'x_max_y_max', 'x_min_y_min', 'x_max_y_min'];   // centre, TL, TR, BL, BR

  // ---- state
  // model data: L6 is the opened preset's (POD Go Edit's for a POD Go preset, HX Edit's for a Helix one)
  var L6 = null, L6POD = null, L6HX = null, tones = null;
  var S = { preset: null, file: null, name: '', dirty: false, grid: null, io: null, snap: 0, backup: null, backupIndex: null };

  function where(grid) {
    if (!isHx()) return 'block ' + grid;
    var Ly = S.preset.lay, d = Math.floor(grid / Ly.n), i = grid % Ly.n;
    return dspPre(d) + 'path ' + (i > Ly.split ? 'B' : 'A') + ' position ' + S.preset.col(grid);
  }
  function isHx() { return !!(S.preset && S.preset.helix); }
  function isFx() { return !!(S.preset && S.preset.lay && S.preset.lay.device === 'hxfx'); }
  function isStomp() { return !!(S.preset && S.preset.lay && S.preset.lay.device === 'stomp'); }
  function hxName() { return isFx() ? 'HX Effects' : isStomp() ? (hooks.devName && hooks.connected && hooks.connected() ? hooks.devName() : 'HX Stomp') : 'Helix'; }
  // the modded HX Effects firmware's features, from the build tag in the preset the unit sent (0 = stock or unknown)
  // bits (builds.json tags.hxfx): 1 NAM, 2 amps, 4 classic cabs, 8 preamps, 16 extras (hidden effects; not listed yet)
  var FX_NAM = 1, FX_AMPS = 2, FX_CABS = 4, FX_PRE = 8, FX_XTR = 16, FX_SIX = 32, FX_VU = 64;
  function fxMods() { return isFx() && S.preset.fxMods ? S.preset.fxMods() : 0; }
  // 'DSP 2 ' on a two-DSP Helix, nothing on the HX Effects (one DSP)
  function dspPre(d) { return S.preset && S.preset.lay && S.preset.lay.dsps > 1 ? 'DSP ' + (d + 1) + ' ' : ''; }
  function dsps() { var r = [], n = S.preset && S.preset.lay ? S.preset.lay.dsps : 0; for (var d = 0; d < n; d++) r.push(d); return r; }
  function namP() { return isFx() ? (fxMods() & FX_NAM ? NAM_HX : null) : isStomp() ? (stompNam() ? NAM_STOMP : null) : isHx() ? null : NAM_POD; }   // null: no NAM block here
  // An HX Stomp's preset doesn't say which firmware wrote it, but HXtra leaves its marks in most. Names only: nothing is allowed by this
  var STOMP_FW = (window.localStorage && localStorage.getItem('stompFw')) || 'auto';
  function hxtra() { return isStomp() && S.preset.hxtra ? S.preset.hxtra() : null; }
  function hxtraKnobs() {                              // a stock model with HXtra's knobs on it, often the only mark (an owner's presets, 2027-01-01)
    return !!(isStomp() && L6HX && L6HX.sym) && S.preset.blocks().some(function (b) { var e = !b.empty && L6HX.sym[b.model]; return !!e && !!window.PGHxtra.knobs(e.symbol, e.parameters.length, b.own); });
  }
  function stompNam() { return STOMP_FW === 'nam' || STOMP_FW === 'hxtra' || (STOMP_FW === 'auto' && (!!hxtra() || hxtraKnobs())); }
  function isNamM(model) { var n = namP(); return !!n && model === n.model; }
  function credKey(slot) { return (isFx() ? 'hxfx:' : isStomp() ? 'stomp:' : '') + slot; }   // TONE3000 credits: per unit family (slot numbers overlap)
  function setL6() {
    var want = isHx() ? (L6HX || { sym: [], models: {}, family: 'helix' }) : (L6POD || { sym: [], models: {} });
    var dev = (S.preset && S.preset.lay ? S.preset.lay.device : 'podgo') + ':' + fxMods() + (isStomp() && stompNam() ? ':nam' : '');   // the modded HX Effects lists differ too
    if (want !== L6 || dev !== CATDEV) { L6 = want; CAT = null; CATDEV = dev; }   // the HX Effects' list differs from the Floor's
    var src = $('modelSrc');
    if (!src) return;
    if (isHx()) {
      src.textContent = L6HX ? 'Model data: your HX Edit (' + L6HX.sym.length + ' models)' : 'HX Edit not found, so blocks show without their names: click to find it';
      src.onclick = L6HX ? null : findHxEdit; src.style.cursor = L6HX ? '' : 'pointer';
    } else if (L6POD && L6POD.sym.length) {
      src.textContent = 'Model data: your POD Go Edit (' + L6POD.sym.length + ' models)'; src.onclick = null; src.style.cursor = '';
    } else if (S.preset) {
      src.textContent = 'POD Go Edit not found: click to find it'; src.onclick = findLine6; src.style.cursor = 'pointer';
    }
  }
  // ---- status
  function status(msg, bad) { if (hooks.demo && hooks.demo()) msg = String(msg).replace(/ (Previous contents are|What was there is) in the Unit backups folder\./, '');   // no files in the demo
    if (hooks.keptIn && hooks.keptIn()) msg = String(msg).replace('in the Unit backups folder', 'in ' + hooks.keptIn() + ', as this computer blocked the usual folder');
    var el = $('status'); el.textContent = msg; el.className = bad ? 'err' : ''; devPill(); }
  // what the modded firmware adds, from the build tag in the preset the pedal sent: [css name, pill, in full]. The same names, colours
  // and order as the pills on the web pages (pod-go-nam-lite web/pod-go/neon.css)
  var FEATS = { nam: ['NAM', 'NAM A2 Lite'], six: ['6 Snaps', 'six snapshots'], names: ['Names', 'capture names on the Model knob'], amps: ['Amps', 'Helix amps'],
    pre: ['Preamps', 'preamps'], cabs: ['Cabs', 'classic cabs'], splash: ['Splash', 'ToneShift splash screen'], fx5: ['5 More FX', 'five more effects'], vu: ['VU', 'VU meters'] };
  function fwFeats() {
    var pr = S.preset, m = pr && !isHx() && pr.buildTag ? /^v2\.01-19-g6e98f([0-9a-f]{2})$/.exec(pr.buildTag()) : null, bits = isFx() ? fxMods() : m ? parseInt(m[1], 16) : 0;
    return (isFx() ? [['nam', FX_NAM], ['six', FX_SIX], ['amps', FX_AMPS], ['pre', FX_PRE], ['cabs', FX_CABS], ['vu', FX_VU]]
      : [['nam', 1], ['six', 32], ['names', 64], ['splash', 128], ['fx5', 16], ['vu', 2]]).filter(function (x) { return bits & x[1]; }).map(function (x) { return [x[0]].concat(FEATS[x[0]]); });
  }
  // UIv2: the device pill in the top bar: which device this preset is for, live or not, and the modded firmware's features
  function devPill() {
    var el = $('devPill'); if (!el) return;
    if (!S.preset) { el.hidden = true; return; }
    var live = !!(hooks.connected && hooks.connected()), fx = isFx(), hx = isHx(), fw = hx ? S.preset.firmware() : 0;
    var hxt = hxtra() || (hxtraKnobs() ? {} : null), feats = hxt ? [['nam', 'HXtra', 'HXtra']].concat(hxt.snaps ? [['six', '6 Snaps', 'snapshots 4 to 6']] : []) : fwFeats(), tag = feats.length && !hxt ? S.preset.buildTag() : '';
    el.textContent = '';
    var add = function (cls, txt) { var s = document.createElement('span'); s.className = cls; s.textContent = txt; el.appendChild(s); return s; };
    add('ldot', '');
    add('dn', fx || isStomp() ? hxName() : hx ? 'Helix Floor' : 'POD Go');
    if (fw) add('fw', (fw >> 8) + '.' + (fw & 0xff).toString(16));
    feats.forEach(function (f) { add('feat ' + f[0], f[1]); });
    if (live && hooks.demo && hooks.demo()) add('mode', 'Demo');
    if (!live) add('mode', 'File'); else if (hooks.lookOnly && hooks.lookOnly()) add('mode', 'Look-only');
    el.classList.toggle('live', live); el.hidden = false;
    el.title = (live && hooks.demo && hooks.demo() ? 'A demo: a pretend pedal. Nothing here is sent to a real one or kept.' : live && hooks.lookOnly && hooks.lookOnly() ? 'Connected, look-only: nothing here is sent to the device.' : live ? 'Connected: changes here play on the device.' : 'Not connected: editing a file.') +
      (feats.length ? '\nModded firmware: ' + feats.map(function (f) { return f[2]; }).join(', ') + (tag ? ' (build tag ' + tag + ')' : '') + '.' : '');
  }
  // the Edited mark, and undo's view of it: any change ends here
  function dirty(on) { if (on) HIST.touch(); else HIST.saved(); mark(on); }
  function mark(on) { S.dirty = on; $('dirty').hidden = !on; document.title = (on ? '• ' : '') + (S.name ? S.name + (api.testPilot ? ' · Test Pilot' : '') : APP); }

  // ---- model data (the user's own POD Go Edit install)
  // nvals: how many values the block (or the model about to go in) stores. The five effects of the --hidden-blocks
  // firmware share preset ids with five Send/Return models, and only the count tells them apart (blocks.js FX5).
  // own (HX Stomp): how many of them are the model's settings, Trails aside: HXtra adds knobs to some models, and blocks under numbers of its own
  function info(model, nvals, own) {
    var hb = own !== undefined && isStomp() ? window.PGHxtra.block(model, own) : null;
    if (hb) return { model: model, symbol: 'hxtra:' + hb.name, name: hb.name, group: hb.group, hxtra: true, params: hb.params };
    var fx = nvals === undefined || isHx() ? null : window.PGBlocks.fx5Kind(model, nvals);
    if (fx === 'fx5') return window.PGBlocks.fx5Info(model, nvals);
    if (fx === 'unknown') return { model: model, symbol: 'model ' + model, name: 'Unknown on this firmware', group: null, unknown: true, params: [] };
    var symE = L6 && L6.sym[model], symbol = symE ? symE.symbol : 'model ' + model;
    var m = L6 && L6.models[symbol], names = symE ? symE.parameters : [];
    var byId = {};
    if (m && m.params) m.params.forEach(function (p) { byId[p.symbolicID] = p; });
    var out = { model: model, symbol: symbol, name: m ? m.name : symbol.replace(/^HD2_/, ''), group: m ? m.group : null,
      params: names.map(function (n) { return byId[n] || { name: n, symbolicID: n }; }) };
    if (!isFx() && out.group === 'cab' && byId['@mic'] && names.indexOf('@mic') < 0) out.params.push(byId['@mic']);   // the older cabs' microphone is stored last
    if (isNamM(model)) { out.name = NAM.name; if (namP().params) out.params = namP().params; }
    else if (own !== undefined && isStomp()) { var more = window.PGHxtra.knobs(symbol, names.length, own); if (more) out.params = out.params.slice(0, names.length).concat(more); }
    return out;
  }
  // the category icons (web/icons, the owner's own set): by models-file group
  var ICONS = { amp: 'amp', preamp: 'preamp', cab: 'cab', cabmicirs: 'cab', cabmicirswithpan: 'cab', distortion: 'drive', compressor: 'dynamics', gate: 'dynamics',
    modulation: 'mod', delay: 'delay', reverb: 'reverb', eq: 'eq', filter: 'filter', 'pitch-synth': 'pitch-synth', wah: 'wah',
    volumepan: 'vol-pan', sendreturn: 'fx-loop', fixed: 'ir', ir: 'ir' };
  function iconOf(group, b) {
    if (b && isNamM(b.model)) return 'icons/nam.png';
    if (b && b.kind === 22) return 'icons/looper.png';
    var n = ICONS[group]; if (!n) return null;
    if (n === 'amp' && b && b.cab) n = 'amp-cab';
    return 'icons/' + n + '.png';
  }
  // The firmware these features need (NAM block, snapshots 5 and 6, hybrid footswitches) is made on the project's
  // POD Go page; the app links there wherever a feature depends on it (POD Go only: the HX pages are separate).
  var FW_URL = 'https://tavishrox.github.io/pod-go-nam-lite/web/pod-go/', FW_URL_FX = 'https://tavishrox.github.io/pod-go-nam-lite/web/hx-effects/';
  function fwLink(text, url) {
    url = url || FW_URL;
    var a = document.createElement('a'); a.href = '#'; a.className = 'fwlink'; a.textContent = text || 'Get the firmware';
    a.title = 'Opens the ' + (url === FW_URL_FX ? 'HX Effects' : 'POD Go') + ' firmware page in your browser (' + url + ')';
    a.onclick = function (e) { e.preventDefault(); e.stopPropagation(); api.openSite(url); };
    return a;
  }
  function iconImg(src, cls) { var i = document.createElement('img'); i.className = 'ico' + (cls ? ' ' + cls : ''); i.src = src; i.alt = ''; return i; }
  // -> [label, colour, icon]
  function groupOf(b, inf) {
    if (b && isNamM(b.model)) return ['Amp', NAM_COLOUR, iconOf(null, b)];
    var g = inf.group || KIND_GROUP[b.kind] || null;
    if (b && b.kind === 22) return ['Looper', GROUPS.fixed[1], iconOf(g, b)];
    return (GROUPS[g] || ['Effect', '#9aa0b8']).concat([iconOf(g, b)]);
  }

  // ---- value display
  function fmt(p, v, isNamModel) {
    if (typeof v === 'boolean') return v ? 'On' : 'Off';
    if (isNamModel) {
      var n = namP().toSlot(v), nm = S.irNames ? S.irNames[n] : undefined;
      return 'slot ' + n + (nm ? ' · ' + nm : S.irNames ? ' · (empty)' : '');
    }
    var dt = p.displayType || '', min = p.min, max = p.max;
    if (Number.isInteger(v) && p.valueType !== 1) return String(v);
    if (dt === 'percent') return Math.round(v * 100) + '%';
    if (dt === 'volume') return (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';
    if (dt === 'pan' || dt === 'split_balance') return Math.abs(v - 0.5) < 0.005 ? 'Center' : (v < 0.5 ? 'L' : 'R') + Math.round(Math.abs(v - 0.5) * 200);
    if (dt === 'time_ms') return Math.round(v * 1000) + ' ms';
    if (/^time_sec/.test(dt)) return v.toFixed(v < 10 ? 2 : 1) + ' s';
    if (/db/i.test(dt)) return (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';
    if (/hz|freq/i.test(dt)) return v >= 1000 ? (v / 1000).toFixed(2) + ' kHz' : Math.round(v) + ' Hz';
    if ((min === 0 || min === undefined) && (max === 1 || max === undefined)) return (v * 10).toFixed(1);
    return Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2);
  }

  // ---- open / save
  // same: the open preset as the device saved it, so undo carries on
  function loadBlob(blob, name, file, same) {
    var pr = P.open(blob);
    if (same) HIST.flush();
    S.preset = pr; S.name = name || 'Preset'; S.file = file || null; S.grid = null; S.io = null; S.unit = null; S.route = null; panelMem = {}; S.holdAt = S.holdFile = null;
    setL6();
    document.body.classList.toggle('hx', !!pr.helix);
    document.body.classList.toggle('hxfx', !!(pr.lay && pr.lay.device === 'hxfx'));
    document.body.classList.toggle('stomp', isStomp());
    S.snap = Math.min(pr.current(), pr.snapshots().length - 1);
    $('presetName').value = S.name;
    $('fileName').textContent = file ? file : '';
    var first = pr.blocks().find(function (b) { return !b.empty; });
    S.grid = first ? first.grid : null;
    $('empty').hidden = true; $('editor').hidden = false; $('rightRail').hidden = false;
    if (same) HIST.sync(); else HIST.reset();
    dirty(false); render();
    status('Opened ' + S.name + (isStomp() ? ' (' + hxName() + ' preset).' : pr.helix ? ' (' + hxName() + ' preset: blocks, moves, knobs, snapshots, block on/off and footswitches can be edited)' : pr.hasSix() ? ': six snapshots' : '') + '.');
    fixPedals(pr);
  }
  // Companion 0.9.2 and 0.9.3 didn't keep the controller numbering in step when they took one away (a wah off its
  // pedal, a block removed): such a preset stops snapshot switching on the POD Go until a restart. Saving renumbers.
  function fixPedals(pr) {
    if (isStomp() || !pr.slotsOutOfStep()) return;       // look-only there: shown as the unit has it
    HIST.unsaved(); mark(true); render();
    status('This preset\'s pedal and snapshot assignments were out of step (from an older Companion), which stops snapshots switching on the ' + (pr.helix ? hxName() : 'POD Go') + '. Fixed here: save it to keep the fix.');
  }
  // POD Go Edit's own files: read into a preset here, from the empty NAM template cleared out
  function openPgp(bytes, fname) {
    if (!L6POD || !L6POD.sym || !L6POD.sym.length) { status('Opening a .pgp file needs POD Go Edit on this computer: the names of the blocks come from it.', true); return Promise.resolve(); }
    return api.templates().then(function (ts) {
      var t = ts.filter(function (x) { return x.name === 'NAM Blank'; })[0] || ts[0]; if (!t) throw new Error('the templates are missing');
      var r = window.PGPgp.read(bytes, C.bytesOf(C.unpackPlain(t.bytes).blob), L6POD, window.PGBlocks.build(L6POD, 0));
      if (S.backup) $('library').hidden = true; S.backup = null;
      loadBlob(r.blob, r.name || fname.replace(/\.[^.]+$/, ''), null);
      status('Opened ' + fname + ' from POD Go Edit.' + (r.notes.length ? ' Not carried over: ' + r.notes.join('; ') + '.' : ''), r.notes.length > 0);
    }).catch(function (e) { status('Could not open ' + fname + ': ' + e.message, true); });
  }
  function openBytes(bytes, fname, fpath) {
    var obj;
    if (/\.pgp$/i.test(fname || '') || window.PGPgp.isFile(bytes)) return openPgp(bytes, fname || 'preset.pgp');
    try { obj = C.unpackPlain(bytes); } catch (e) { obj = null; }
    if (obj && obj.format === 'podgo-companion-backup') {
      S.backup = obj; showLibrary(fname);
      var firstUsed = obj.presets.find(function (p) { return p.name !== 'New Preset'; }) || obj.presets[0];
      pickFromBackup(firstUsed.index);
      if (obj.irs) status('Opened a backup from ' + String(obj.saved).slice(0, 10) + ': ' + obj.presets.length + ' presets. Its ' + obj.irs.length + ' IR' + (obj.irs.length === 1 ? '' : 's') + (obj.globalEq ? ' and the Global EQ' : '') + ' can\'t be put back from here yet. To put several presets back, connect the pedal and use Put presets back.');
      return;
    }
    if (obj && (obj.format === 'podgo-preset' || obj.format === 'hx-preset')) {
      if (S.backup) $('library').hidden = true; S.backup = null;
      loadBlob(C.bytesOf(obj.blob), obj.name, fpath);
      if (obj.holdLabels) { S.holdFile = window.PGHxtra.cleanLabels(obj.holdLabels); render(); }
      return;
    }
    // a bare preset blob
    loadBlob(bytes, fname.replace(/\.[^.]+$/, ''), null);
  }
  function showLibrary(fname) {
    var ol = $('libList'); ol.innerHTML = '';
    S.backup.presets.forEach(function (p) {
      var li = document.createElement('li'), b = document.createElement('button');
      if (p.name === 'New Preset') li.className = 'blank';
      var six = false;
      try { six = P.open(C.bytesOf(p.blob)).hasSix(); } catch (e) { /* unreadable entry */ }
      b.innerHTML = '<span class="n">' + (p.index + 1) + '</span><span></span>' + (six ? '<span class="six">6 snaps</span>' : '');
      b.children[1].textContent = p.name;
      b.dataset.index = p.index;
      b.onclick = function () { if (confirmLose()) pickFromBackup(p.index); };
      li.appendChild(b); ol.appendChild(li);
    });
    $('library').hidden = false;
    $('fileName').textContent = fname;
  }
  function pickFromBackup(i) {
    var p = S.backup.presets.find(function (x) { return x.index === i; });   // by slot: never-used slots aren't in a backup
    S.backupIndex = i;
    loadBlob(C.bytesOf(p.blob), p.name, null);
    Array.prototype.forEach.call($('libList').querySelectorAll('button'), function (b) {
      b.setAttribute('aria-current', String(+b.dataset.index === i));
    });
  }
  function confirmLose() { return !S.dirty || window.confirm('Discard the changes to ' + S.name + '?'); }

  function wrapper() {
    if (S.preset.helix) return C.packPlain({ format: 'hx-preset', version: 1, device: 'helix', name: S.name, saved: new Date().toISOString(),
      blob: isStomp() ? window.PGHxtra.dropIdle(S.preset.save(), C) : S.preset.save(),
      holdLabels: isStomp() && holdLabels().some(Boolean) ? holdLabels() : undefined });
    return C.packPlain({ format: 'podgo-preset', version: 1, name: S.name, saved: new Date().toISOString(),
      firmware: { sixSnapshots: S.preset.hasSix() }, blob: S.preset.save() });
  }
  function save(as) {
    if (!S.preset) return;
    var at = HIST.at(), bytes = wrapper();
    var file = as ? null : S.file, edit = null;
    if (!S.preset.helix && L6 && L6.sym) try { edit = window.PGPgp.write(S.preset.save(), S.name, L6, catalogue()); } catch (e) { edit = null; }
    api.save(file, (S.name || 'Preset').replace(/[\\/:*?"<>|]/g, '_') + (S.preset.helix ? '.hxpreset' : '.podgopreset'), bytes, edit && edit.text).then(function (r) {
      if (!r) return;
      if (r.pgp) { status('Saved ' + r.name + ' for POD Go Edit.' + (edit.notes.length ? ' Left out: ' + edit.notes.join('; ') + '.' : ''), edit.notes.length > 0); return; }   // a copy for the editor: our own file and the unsaved mark stay as they were
      S.file = r.path; $('fileName').textContent = r.path; HIST.saved(at); mark(!HIST.atSaved());
      status('Saved ' + r.name + ' (' + bytes.length.toLocaleString() + ' bytes).');
    }, function (e) { status('Save failed: ' + e.message, true); });
  }

  // ---- render
  // Pick a snapshot to edit. With a POD Go connected, the unit switches to it too (hooks.snap), so what you hear
  // and what you edit stay the same snapshot.
  // the active snapshot: the one the connected unit is playing, else the preset's stored one
  function liveCur() { var v = hooks.liveSnap ? hooks.liveSnap() : null; return typeof v === 'number' ? v : S.preset.current(); }
  function pickSnap(v) { S.snap = v; render(); if (hooks.snap) hooks.snap(v); }
  // Redrawing empties a card before filling it, and the column with less in it jumps up: put it back where it was.
  function steady(draw) { var m = document.querySelector('.cols > main'), t = m ? m.scrollTop : 0; try { draw(); } finally { if (t && m.scrollTop !== t) m.scrollTop = t; } }
  function render() { steady(renderAll); }
  function renderAll() { renderSnaps(); renderOnOff(); renderChain(); renderSwitches(); renderBlock(); renderPad(); devPill(); if (window.PGMatch) window.PGMatch.draw(); fitWindow(true); }

  // Scale the page with the window only, never with the preset: a preset with more settings used to shrink
  // everything (to 72%), so sizes jumped about from preset to preset. Now the editor and right column scroll when a
  // preset needs more room, and the scale follows only the window (designed for 1560 x 1000: the default
  // 1360 x 900 window gets 87%; from 78% in small windows up to 115% in big ones), times Settings > Text size.
  var fitQ = 0;
  function fitWindow() {
    if (!fitQ) fitQ = requestAnimationFrame(function () { fitQ = 0; doFit(); });
  }
  // Settings > Text size multiplies it (Large, 1.1, unless changed).
  var UI_SCALE = parseFloat((window.localStorage && localStorage.getItem('uiScale')) || '1.1') || 1.1;
  $('uiScale').value = String(UI_SCALE);
  $('uiScale').onchange = function () {
    UI_SCALE = parseFloat(this.value) || 1.1;
    try { localStorage.setItem('uiScale', String(UI_SCALE)); } catch (e) { /* private mode */ }
    doFit();
  };
  // Settings > Controls: sliders (as always) or realistic knobs
  var KNOBS = !!window.localStorage && localStorage.getItem('controls') === 'knobs';
  $('ctlLook').value = KNOBS ? 'knobs' : 'sliders';
  $('ctlLook').onchange = function () {
    KNOBS = this.value === 'knobs';
    try { localStorage.setItem('controls', this.value); } catch (e) { /* private mode */ }
    if (S.preset) render();
  };
  // The page always gets at least FIT_W x FIT_H of room (at the zoom), the size the three columns need side by
  // side: a bigger text size than the window has room for is held at the biggest that fits, so nothing is ever
  // squeezed, cut off or pushed off the edge. Settings shows when that happens.
  var FIT_W = 1400, FIT_H = 860;
  function doFit() {
    var W = window.innerWidth, H = window.innerHeight;
    var want = Math.max(0.78, Math.min(1.15, Math.min(W / 1560, H / 1000))) * UI_SCALE;
    var room = Math.min(W / FIT_W, H / FIT_H);
    var z = Math.floor(Math.max(0.6, Math.min(want, room)) * 100) / 100;
    var root = document.documentElement;
    if (parseFloat(root.style.zoom || '1') !== z) root.style.zoom = z;
    var note = $('uiScaleNote');
    if (note) note.textContent = want > room + 0.005 ? 'This window has room for up to ' + Math.round(room * 100) + '%: make the window bigger for larger text.' : 'Now ' + Math.round(z * 100) + '%.';
    fitChainNames();
  }
  // A block name too long for its tile gets a smaller font (down to 8.5px) rather than breaking mid-word.
  function fitChainNames() {
    Array.prototype.forEach.call(document.querySelectorAll('#chain .blk:not(.io) .nm'), function (el) {
      el.style.fontSize = el.style.whiteSpace = el.style.display = ''; el.style.setProperty('overflow-wrap', 'normal', 'important'); el.style.setProperty('word-break', 'normal', 'important');
      var px = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth + 0.5 && px > 8.5) { px -= 0.5; el.style.setProperty('font-size', px + 'px', 'important'); }
      if (el.scrollWidth > el.clientWidth + 0.5) { el.style.setProperty('white-space', 'nowrap', 'important'); el.style.setProperty('display', 'block', 'important'); el.style.fontSize = '9.5px'; }   // ends in …
    });
  }
  // the chain's width also changes without the window's (side panels opening or closing)
  if (window.ResizeObserver) { var chainW = 0; new ResizeObserver(function (e) { var w = Math.round(e[0].contentRect.width); if (w !== chainW) { chainW = w; requestAnimationFrame(fitChainNames); } }).observe($('chain')); }
  window.addEventListener('resize', function () { fitWindow(true); });
  var renderBlockOnly = renderBlock;
  renderBlock = function () {
    popFollow();
    renderBlockOnly.apply(this, arguments); renderEqPop(); fitWindow(false);
  };

  // ---- blocks × snapshots: which blocks are on in each snapshot, all at once (click a cell to flip it)
  $('stompFw').value = STOMP_FW;
  $('stompFw').onchange = function () {
    STOMP_FW = this.value; try { localStorage.setItem('stompFw', STOMP_FW); } catch (e) { /* this time only */ }
    if (S.preset) { setL6(); render(); }
  };
  S.onoff = (window.localStorage && localStorage.getItem('onoff')) === '1';
  $('btnOnOff').onclick = function () {
    S.onoff = !S.onoff; try { localStorage.setItem('onoff', S.onoff ? '1' : '0'); } catch (e) { /* private mode */ }
    renderOnOff();
  };
  function renderOnOff() {
    var box = $('onoff'), pr = S.preset;
    $('btnOnOff').classList.toggle('on', !!S.onoff);
    box.hidden = !S.onoff; box.innerHTML = '';
    if (!S.onoff || !pr) return;
    var snaps = pr.snapshots().filter(function (x) { return !x.missing; }), blocks = pr.blocks().filter(function (b) { return !b.empty; });
    var t = document.createElement('table'), hr = t.insertRow(), th0 = document.createElement('th'); hr.appendChild(th0);
    snaps.forEach(function (sn) {
      var th = document.createElement('th'); th.textContent = sn.name || ('Snapshot ' + (sn.index + 1));
      th.style.setProperty('--snapc', (COLOURS[sn.colour || 0] || COLOURS[0])[1]);
      if (sn.index === S.snap) th.className = 'sel';
      th.onclick = function () { pickSnap(sn.index); };
      hr.appendChild(th);
    });
    blocks.forEach(function (b) {
      var inf = infoB(b), g = groupOf(b, inf), r = t.insertRow();
      var th = document.createElement('th'); th.className = 'bn' + (b.grid === S.grid ? ' sel' : ''); th.style.setProperty('--catc', g[1]);
      th.textContent = inf.name; th.onclick = function () { S.grid = b.grid; render(); }; r.appendChild(th);
      snaps.forEach(function (sn) {
        var on = !!sn.blocks[b.grid], td = r.insertCell(), bt = document.createElement('button');
        bt.type = 'button'; bt.className = 'cell' + (on ? ' on' : '') + (sn.index === S.snap ? ' cur' : '');
        bt.style.setProperty('--catc', g[1]);
        bt.title = inf.name + ' ' + (on ? 'on' : 'off') + ' in ' + (sn.name || 'snapshot ' + (sn.index + 1)) + '. Click to turn it ' + (on ? 'off' : 'on') + '.';
        bt.onclick = function () { edit(function () { pr.setBlockEnabled(b.grid, !on, sn.index); }); };
        td.appendChild(bt);
      });
    });
    box.appendChild(t);
  }

  // ---- footswitches (stomp mode): switches 1-6 are indexes 0-5, the pedal's toe switch is 8
  var FS_SLOTS = [0, 1, 2, 3, 4, 5, 8];
  // Physical switches in stomp mode, confirmed on the owner's unit 2026-12-09 (stomp view tiles and LEDs):
  // top row ▲ C D, bottom row ▼ A B, as indexes 0 1 2 / 3 4 5. The strip is laid out the same way.
  var FS_NAMES = { 0: 'FS ▲', 1: 'FS C', 2: 'FS D', 3: 'FS ▼', 4: 'FS A', 5: 'FS B', 6: 'FS7', 7: 'FS8', 8: 'Toe switch' };   // 6 and 7: switches on the jack at the back
  function fsName(i) {
    if (isFx() || isStomp()) return 'FS' + (i + 1);
    if (isHx()) return i === 12 ? 'Toe switch' : 'FS' + (i + 1);
    return FS_NAMES[i] || 'Switch ' + (i + 1);
  }
  // Helix Floor: FS1-FS6 top row, FS7-FS12 bottom (0-11), the pedal's toe switch 12; FS6 is MODE and FS12 TAP.
  function fsSlots() { return isStomp() ? S.preset.fsList() : isFx() ? [0, 1, 2, 3, 4, 5] : isHx() ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : FS_SLOTS; }
  function toeIx() { return isFx() || isStomp() ? -1 : isHx() ? 12 : 8; }
  function fsPlace(el, i) {
    if (isHx()) { el.style.gridColumn = el.style.gridRow = ''; return; }   // the Helix's layout is in app-after.css (two widths)
    if (i === 6 || i === 7) { el.classList.add('ext'); el.style.gridColumn = String(i - 5); el.style.gridRow = '4'; return; }     // FS7 and FS8 under the rest
    var hx = false, toe = i === toeIx();
    el.style.gridColumn = toe ? (hx ? '7' : '4') : String(i % (hx ? 6 : 3) + 1);
    el.style.gridRow = toe ? '1 / span 2' : String(Math.floor(i / (hx ? 6 : 3)) + 1);
  }
  // LED colours the unit stores, by category, on and off (read from 36 presets of a backup, 2026-12-09)
  var FS_LED = { compressor: [0x84ff00, 0x080c00], gate: [0x84ff00, 0x080c00], delay: [0x06ff00, 0x010900],
    distortion: [0xd0af00, 0x080600], eq: [0x84ff00, 0x080c00], modulation: [0x0032ff, 0x00040d],
    reverb: [0xff2d00, 0x100400], sendreturn: [0x6bffce, 0x07100c], volumepan: [0x00ff80, 0x000804],
    wah: [0x6b00ff, 0x03000b], 'pitch-synth': [0x6b00ff, 0x03000b], filter: [0x6b00ff, 0x03000b] };
  function infoB(b) { return info(b.model, b.values ? b.values.length : undefined, b.own); }
  function infoD(d) { return info(d.model, d.values ? d.values.length : undefined); }
  function ledFor(b) {
    var t = FS_LED[infoB(b).group] || [0x84ff00, 0x080c00];
    return b.enabled ? t[0] : t[1];
  }
  function hex(n) { return '#' + (n >>> 0).toString(16).padStart(6, '0'); }
  // Hybrid mode (mod firmware: hold MODE in stomp mode): switches the preset's layout makes snapshots select
  // them instead (no layout: ▼ A B = snapshots 1 2 3). The layout is saved in the preset; the view is the app's.
  function hybSnap(i) {                      // switch i's snapshot 0..5 in hybrid mode, or undefined: a stomp
    if (i > 5) return undefined;
    var v = S.preset.hybridLayout().layout[i];
    return v ? v - 1 : undefined;
  }
  S.fsView = (window.localStorage && localStorage.getItem('fsView')) === 'hybrid' ? 'hybrid' : 'stomp';
  function setFsView(v) {
    S.fsView = v; try { localStorage.setItem('fsView', v); } catch (e) { /* private mode */ }
    render();
  }
  function hybridTile(el, i, on) {
    var pr = S.preset, v = hybSnap(i), s = pr.snapshots()[v], cur = liveCur();
    el.className += ' snapsw' + (v === cur ? ' cur' : '');
    var c = COLOURS[(s && s.colour) || 0] || COLOURS[0];
    var b = document.createElement('button'); b.type = 'button'; b.className = 'swb snapb' + (v === S.snap ? ' sel' : '');
    var led = document.createElement('span'); led.className = 'led'; led.style.background = (s && s.colour) ? c[1] : (v === cur ? '#f2f0fa' : 'transparent');
    if (!(s && s.colour) && v !== cur) led.style.boxShadow = 'inset 0 0 0 1px var(--muted)';
    b.appendChild(led);
    var t = document.createElement('span'); t.textContent = 'Snapshot ' + (v + 1) + (s && !s.missing ? '' : ' (new)'); b.appendChild(t);
    b.title = 'Snapshot ' + (v + 1) + (v === cur ? ' (active)' : '') + '. Click to edit it.';
    b.onclick = function () { pickSnap(v); };
    el.appendChild(b);
    if (s && !s.missing) {
      var nm = document.createElement('input'); nm.type = 'text'; nm.className = 'swname'; nm.maxLength = P.NAME_MAX; nm.spellcheck = false;
      nm.value = s.name; nm.title = 'Rename snapshot ' + (v + 1);
      nm.onclick = function (e) { e.stopPropagation(); };
      nm.onkeydown = function (e) { if (e.key === 'Enter') nm.blur(); };
      nm.onchange = function () { edit(function () { pr.setSnapshotName(v, nm.value.toUpperCase()); }); };
      el.appendChild(nm);
    }
    if (on.length) {
      var u = document.createElement('div'); u.className = 'under';
      u.textContent = 'With hybrid off: ' + on.map(function (x) { return x.name; }).join(', ');
      el.appendChild(u);
    }
  }
  // a switch's job in hybrid mode: Stomp, or Snapshot 1..6 (5 and 6: six-snapshot firmware makes them on first use)
  function layoutPicker(i) {
    var pr = S.preset, sel = document.createElement('select'), lay = pr.hybridLayout().layout, six = pr.hasSix();
    sel.className = 'laysel'; sel.title = 'What ' + fsName(i) + ' does in hybrid mode';
    [['0', 'Stomp']].concat([1, 2, 3, 4, 5, 6].map(function (n) { return [String(n), 'Snapshot ' + n + (n > 4 && !six ? ' (new)' : '')]; }))
      .forEach(function (o) { var e = document.createElement('option'); e.value = o[0]; e.textContent = o[1]; sel.appendChild(e); });
    sel.value = String(lay[i]);
    sel.onclick = function (e) { e.stopPropagation(); };
    sel.onchange = function () {
      var next = pr.hybridLayout().layout; next[i] = +sel.value;
      edit(function () { pr.setHybridLayout(next); });
    };
    return sel;
  }
  // Expand: the footswitches fold out over the editor, bigger; Collapse, Esc or a click outside puts them back
  function fsExpand(on) {
    var card = $('fsCard'); if (!card) return;
    card.classList.toggle('fsbig', on);
    $('fsExpand').textContent = on ? 'Collapse' : 'Expand';
    $('fsExpand').title = on ? 'Back to the side panel' : 'Show the footswitches bigger';
    var back = $('fsBack');
    if (on && !back) { back = document.createElement('div'); back.id = 'fsBack'; back.className = 'fsback'; back.onclick = function () { fsExpand(false); }; document.body.appendChild(back); }
    if (!on && back) back.remove();
  }
  $('fsExpand').onclick = function () { fsExpand(!$('fsCard').classList.contains('fsbig')); };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('fsCard').classList.contains('fsbig')) fsExpand(false); });
  // HXtra's hold footswitches: holding FS1-FS5 presses FS6-FS10 (on an XL, with eight of its own, FS9-FS13). A preset keeps them as MIDI CC
  // 20 to 24. Which one a hold presses, and what that does, are settings on the pedal: shown as HXtra sets them at first.
  var HOLD_CC = 20, HOLDS = 5;
  function holdOn() { return S.preset.midiSwitches().filter(function (x) { return x.cc >= HOLD_CC && x.cc < HOLD_CC + HOLDS; }); }
  function hasHold() { return isStomp() && (STOMP_FW === 'hxtra' || !!(hooks.hxtra && hooks.hxtra()) || (STOMP_FW === 'auto' && (!!hxtra() || hxtraKnobs() || holdOn().length > 0))); }
  S.fsHeld = (window.localStorage && localStorage.getItem('fsHeld')) === '1';
  function setHeld(v) { S.fsHeld = v; try { localStorage.setItem('fsHeld', v ? '1' : '0'); } catch (e) { /* this time only */ } render(); }
  function holdName(cc) { return cc >= HOLD_CC && cc < HOLD_CC + HOLDS ? 'FS' + (S.preset.fsCount() + 1 + cc - HOLD_CC) : 'MIDI CC ' + cc; }
  function holdOptions(sel, now, none) {               // FS6 to FS10, each with the footswitch to hold for it, and the CC it is on if that is another
    var opt = function (v, t) { var o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); }; sel.innerHTML = '';
    if (none) opt('', none);
    for (var k = 0; k < HOLDS; k++) opt(HOLD_CC + k, holdName(HOLD_CC + k) + (S.preset.fsCount() === 5 ? ' (hold FS' + (k + 1) + ')' : ''));
    if (now !== null && now !== undefined && (now < HOLD_CC || now >= HOLD_CC + HOLDS)) opt(now, holdName(now));
  }
  // A knob on a hold footswitch: which one, and the two values it goes between
  function holdDialog(grid, param) {
    var pr = S.preset, box = document.createElement('div'), sel = document.createElement('select'), has = pr.midiSwitches().filter(function (x) { return x.grid === grid && x.param === param; })[0]; if (!has) return;
    var b = pr.block(grid), p = infoB(b).params[param], type = b.types[param], ch = choicesOf(p), lo = p.min !== undefined ? +p.min : 0, hi = p.max !== undefined ? +p.max : 1, vals = [has.min, has.max]; box.className = 'fsdlg';
    holdOptions(sel, has.cc, 'None (take it off)'); sel.value = has.cc;
    var line = function (t, el) { var l = document.createElement('label'), sp = document.createElement('span'); sp.textContent = t; l.appendChild(sp); l.appendChild(el); box.appendChild(l); return l; };
    line('Footswitch', sel);
    if (type !== 'bool') ['From', 'To'].forEach(function (t, k) {
      var el, out;
      if (ch) { el = document.createElement('select'); ch.forEach(function (x, n) { var o = document.createElement('option'); o.value = n + (type === 'int' ? lo : 0); o.textContent = x; el.appendChild(o); }); el.value = Math.round(vals[k]); el.onchange = function () { vals[k] = +el.value; }; line(t, el); }
      else { el = document.createElement('input'); el.type = 'range'; el.min = lo; el.max = hi; el.step = type === 'int' ? 1 : 'any'; el.value = vals[k]; out = document.createElement('span'); out.className = 'val'; out.textContent = fmt(p, vals[k], false); el.oninput = function () { vals[k] = +el.value; out.textContent = fmt(p, vals[k], false); }; line(t, el).appendChild(out); }
    });
    mxDialog(document, (p.name || 'This setting') + ' on ' + holdName(has.cc), 'Each hold goes from one value to the other.', box, 'Change', function () { edit(function () { pr.setMidiParam(grid, param, sel.value === '' ? null : +sel.value, vals[0], vals[1]); }); });
  }
  // Their labels: kept on this computer for a preset on the pedal, and in the file for one that is saved as a file (hxtra.js holdFind)
  function holdStore() { return hooks.demo && hooks.demo() ? 'holdLabelsDemo' : 'holdLabels'; }
  function holdAt() { if (S.unit) S.holdAt = { list: S.unit.setlist, slot: S.unit.slot, name: S.unit.name }; return S.holdAt; }
  function holdLabels() { var at = holdAt(); return at ? window.PGHxtra.holdFind(mxLoad(holdStore(), {}), at) : window.PGHxtra.cleanLabels(S.holdFile); }
  function setHoldLabel(k, text) {
    var l = holdLabels(), at = holdAt(); l[k] = text; l = window.PGHxtra.cleanLabels(l);
    if (!at) { S.holdFile = l; dirty(true); }
    else if (!mxKeep(holdStore(), window.PGHxtra.holdPut(mxLoad(holdStore(), {}), at, l))) return;
    render(); status(at ? 'Label for ' + holdName(HOLD_CC + k) + ' kept on this computer. The pedal has no place for it, so it shows only here.' : 'Label for ' + holdName(HOLD_CC + k) + ' changed. Save the file to keep it.');
  }
  function holdSaved(from, to) { var x = window.PGHxtra, st = mxLoad(holdStore(), {}); mxKeep(holdStore(), x.holdPut(st, to, x.holdFind(st, from))); }      // saved to a slot: they go along
  function renderHolds(box) {                          // the same tiles as FS1-FS5's
    var pr = S.preset, n = pr.fsCount(), all = holdOn(), names = holdLabels();
    for (var k = 0; k < HOLDS; k++) (function (k) {
      var id = holdName(HOLD_CC + k), on = all.filter(function (x) { return x.cc === HOLD_CC + k; }).map(function (x) {
        var b = pr.block(x.grid), two = x.param >= P.PAIR ? pr.second(x.grid) : null, p = x.type === 'param' && !b.empty && ((two ? infoD(two) : infoB(b)).params || [])[x.param % P.PAIR];
        return { type: x.type, grid: x.grid, name: x.type === 'param' ? p && p.name || 'Setting ' + (x.param % P.PAIR + 1) : b.empty ? 'Empty' : infoB(b).name, led: x.type === 'param' || b.empty ? 462860 : ledFor(b) };
      });
      var el = document.createElement('div'), h = document.createElement('div'); el.className = 'sw' + (on.length ? '' : ' none'); h.className = 'swh'; h.textContent = id; if (n === 5) h.title = 'Hold FS' + (k + 1); el.appendChild(h);
      switchRows(el, on, on.length && nameField(on, names[k], 'Your name for ' + id + '. Kept on this computer: the pedal has no place for it.', function (v) { setHoldLabel(k, v); }));
      box.appendChild(el);
    })(k);
  }
  // what is on a footswitch: its name, then a row for each thing
  function switchRows(el, on, field) {
    if (field) el.appendChild(field);
    if (!on.length) { var n = document.createElement('div'); n.className = 'swn'; n.textContent = '—'; el.appendChild(n); }
    on.forEach(function (x) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'swb' + (x.grid === S.grid ? ' sel' : '');
      var led = document.createElement('span'); led.className = 'led'; led.style.background = hex(x.led); b.appendChild(led);
      var t = document.createElement('span'); t.textContent = x.name + (x.type === 'param' ? ' (parameter)' : x.type === 'other' ? ' (not a block)' : ''); b.appendChild(t);
      if (x.type === 'block' && !S.preset.block(x.grid).empty) b.onclick = function () { S.grid = x.grid; render(); };
      else b.disabled = true;
      el.appendChild(b);
    });
  }
  function renderSwitches() {
    var pr = S.preset, box = $('switches'), all = pr.footswitches(), hyb = S.fsView === 'hybrid' && !isHx();
    box.classList.toggle('hx', isHx());
    $('fsViewStomp').parentNode.style.display = isHx() ? 'none' : '';
    $('fsViewStomp').classList.toggle('on', !hyb); $('fsViewHybrid').classList.toggle('on', hyb);
    var can = hasHold(), held = can && S.fsHeld, n = can ? pr.fsCount() : 0; $('fsHoldView').hidden = !can;
    if (can) {
      $('fsPress').textContent = 'FS1–' + n; $('fsHold').textContent = 'Hold: FS' + (n + 1) + '–' + (n + HOLDS);
      $('fsPress').title = 'What a press of each footswitch does in Stomp mode';
      $('fsHold').title = n === 5 ? 'What holding a footswitch does, as HXtra sets it up: FS1 held is FS6, FS2 is FS7, and so on to FS5, which is FS10. You can change that on the pedal. Holding FS1–FS3 works in Stomp mode only. Names here are kept on this computer, not on the pedal.'
        : 'HXtra\'s hold footswitches. Which footswitch you hold for each is set on the pedal. Names here are kept on this computer, not on the pedal.';
      [['fsPress', false], ['fsHold', true]].forEach(function (x) { var b = $(x[0]); b.classList.toggle('on', held === x[1]); b.setAttribute('aria-pressed', String(held === x[1])); b.onclick = function () { setHeld(x[1]); }; });
    }
    $('fsViewStomp').onclick = function () { setFsView('stomp'); };
    $('fsViewHybrid').onclick = function () { setFsView('hybrid'); };
    $('fsHint').textContent = hyb
      ? 'Hybrid mode (needs the mod firmware; hold MODE in stomp mode): choose for each switch a stomp or a snapshot. Saved with the preset. '
      : isFx() ? 'Stomp mode: the HX Effects\' six switches, FS1-FS6. Assign blocks from the block card.'
      : isStomp() ? 'Stomp mode: the ' + hxName() + '\'s switches, in number order.'
      : isHx() ? 'Stomp mode, laid out as on the Helix Floor. FS1 and FS7 work as stomps when the Helix is set to 10 stomp switches; FS6 and FS12 are MODE and TAP. Assign blocks from the block card.'
      : 'Stomp mode, laid out as on the POD Go. Click a block to edit it; assign blocks from the block card.';
    if (can) $('fsHint').textContent = '';             // told by the two buttons, when the mouse is on them
    if (hyb) $('fsHint').appendChild(fwLink());
    box.innerHTML = '';
    if (held) { renderHolds(box); return; }
    var h0 = false;
    (isHx() ? fsSlots() : fsSlots().concat([6, 7])).forEach(function (i) {
      var on = all.filter(function (x) { return x.fs === i; });
      if (!isHx() && (i === 6 || i === 7) && !on.length) return;      // FS7 and FS8: shown once something is on them
      var el = document.createElement('div'); el.className = 'sw' + (i === toeIx() ? ' toe' : '') + (on.length ? '' : ' none');
      fsPlace(el, i);
      if (isHx() && !isFx() && !isStomp() && (i === 5 || i === 11)) {
        el.classList.add('fixed'); el.innerHTML = '<div class="swh"></div><div class="swn"></div>';
        el.children[0].textContent = fsName(i); el.children[1].textContent = i === 5 ? 'MODE' : 'TAP';
        box.appendChild(el); return;
      }
      if (hyb && i <= 5) {
        var hh = document.createElement('div'); hh.className = 'swh'; hh.textContent = fsName(i) + ' · ';
        hh.appendChild(layoutPicker(i)); el.appendChild(hh);
        if (hybSnap(i) !== undefined) { hybridTile(el, i, on); box.appendChild(el); return; }
        h0 = true;
      }
      fsPlace(el, i);
      if (!h0) { var h = document.createElement('div'); h.className = 'swh'; h.textContent = fsName(i) + (on.length && on[0].momentary ? ' · momentary' : ''); el.appendChild(h); }
      h0 = false;
      switchRows(el, on, on.length && switchName(i, on));
      box.appendChild(el);
    });
  }
  // the switch's name on the unit, for all its blocks at once ('' = the unit shows the block names)
  function switchName(i, on) {
    var pr = S.preset;
    return nameField(on, on[0].custom || '', 'The name ' + fsName(i) + ' shows on the device' + (on.length > 1 ? ', for all ' + on.length + ' blocks on it' : '') + '. Empty: the block names.', function (v) { edit(function () { pr.setSwitchLabel(i, v); }); });
  }
  function nameField(on, value, title, set) {
    var inp = document.createElement('input');
    inp.type = 'text'; inp.className = 'swname'; inp.maxLength = P.FS_LABEL_MAX; inp.spellcheck = false;
    inp.value = value; inp.title = title;
    inp.placeholder = on.length > 1 ? 'Name (' + on.length + ' blocks)' : 'Name (' + on[0].name + ')';
    inp.onclick = function (e) { e.stopPropagation(); };
    inp.onkeydown = function (e) { if (e.key === 'Enter') inp.blur(); };
    inp.onchange = function () { set(inp.value); };
    return inp;
  }
  function renderFsRow(b) {
    var pr = S.preset, mine = pr.footswitches().filter(function (x) { return x.grid === S.grid && x.type === 'block'; })[0];
    var sel = $('fsSel'), g = infoB(b).group, pedal = g === 'wah' || g === 'volumepan';
    sel.innerHTML = '';
    [['', 'None']].concat(S.preset.fsList().filter(function (i) { return i !== toeIx() || pedal; }).map(function (i) { return [String(i), fsName(i)]; }))
      .forEach(function (o) {
        var e = document.createElement('option'); e.value = o[0];
        e.textContent = o[1] + (S.fsView === 'hybrid' && o[0] !== '' && hybSnap(+o[0]) !== undefined ? ' (hybrid off only)' : '');
        sel.appendChild(e);
      });
    sel.value = mine ? String(mine.fs) : '';
    $('fsHoldRow').hidden = !hasHold();
    if (hasHold()) {
      var hs = $('fsHoldSel'), on = pr.midiSwitches().filter(function (x) { return x.grid === S.grid && x.type === 'block'; })[0]; holdOptions(hs, on && on.cc, 'None'); hs.value = on ? on.cc : '';
      hs.onchange = function () { var v = hs.value === '' ? null : +hs.value; edit(function () { pr.setMidiBlock(S.grid, v); }); };
    }
    $('fsLabel').value = mine ? mine.custom : ''; $('fsLabel').placeholder = mine ? mine.name : ''; $('fsLabel').disabled = !mine;
    $('fsMom').checked = !!(mine && mine.momentary); $('fsMom').disabled = !mine;
    ($('fsMom').closest('label') || $('fsMom')).title = pr.helix ? 'The switch acts only while you hold it. Applies to the whole switch' : 'On only while you hold the switch. The POD Go keeps this setting, but its firmware ignores it today: a test firmware that acts on it, for FS7 and FS8 only, is being tried.';
    sel.onchange = function () {
      var v = sel.value === '' ? null : +sel.value;
      edit(function () { pr.setFootswitch(S.grid, v, mine ? {} : { name: infoB(b).name.slice(0, P.FS_LABEL_MAX), led: ledFor(b) }); });
    };
    $('fsLabel').onchange = function () { edit(function () { pr.setFootswitchField(S.grid, 'label', $('fsLabel').value); }); };
    $('fsMom').onchange = function () { edit(function () { pr.setFootswitchField(S.grid, 'momentary', $('fsMom').checked); }); };
  }

  // The snapshots: a row of small cards, S1, S2, S3. A click switches; a right-click (or F2) renames and colours
  function renderSnaps() {
    var pr = S.preset, snaps = pr.snapshots(), box = $('snaps'), cur = liveCur(), sel = snaps[S.snap];
    var had = document.activeElement && box.contains(document.activeElement);
    if (snapMenuEl && snapMenuEl.pr !== pr) closeSnapMenu(true);   // another preset came in
    box.innerHTML = '';
    snaps.forEach(function (s, v) {
      var el = document.createElement('button'), nm = s.missing ? '' : s.name || 'Snapshot ' + (v + 1); el.type = 'button';
      el.className = 'snap' + (s.missing ? ' missing' : ''); el.dataset.snap = v; el.disabled = !!s.missing;
      el.setAttribute('role', 'tab'); el.setAttribute('aria-selected', String(v === S.snap)); el.tabIndex = v === S.snap ? 0 : -1;
      el.style.setProperty('--snapc', (COLOURS[s.colour || 0] || COLOURS[0])[1]);
      el.textContent = 'S' + (v + 1);
      if (isStomp() && nm && !/^snapshot \d+$/i.test(nm)) { var lb = document.createElement('span'); lb.className = 'snaplabel'; lb.textContent = nm; el.textContent = (v + 1) + ' '; el.appendChild(lb); }   // its name, as on the pedal
      el.setAttribute('aria-label', 'Snapshot ' + (v + 1) + (nm ? ', ' + nm : '') + (v === cur ? (pr.helix ? ', the preset opens on it' : ', playing on the device') : ''));
      el.title = s.missing ? 'Not in this preset' : nm + (v === cur ? (pr.helix ? ' · the preset opens on this one' : ' · playing on the device') : '') + '\nClick to switch, right-click to rename or pick a colour';
      if (!s.missing && v === cur) { var dot = document.createElement('i'); dot.className = 'playing'; el.appendChild(dot); }
      el.onclick = function () { if (S.snap !== v) pickSnap(v); };
      el.oncontextmenu = function (e) { e.preventDefault(); snapMenu(v); };
      el.onkeydown = function (e) {
        if (e.key === 'F2') { e.preventDefault(); snapMenu(v); return; }
        var to = e.key === 'ArrowRight' ? v + 1 : e.key === 'ArrowLeft' ? v - 1 : -1;
        if (to >= 0 && snaps[to] && !snaps[to].missing) { e.preventDefault(); pickSnap(to); }
      };
      box.appendChild(el);
    });
    if (had) { var f = box.querySelector('[aria-selected="true"]'); if (f) f.focus(); }
    var gone = pr.hasSix() ? snaps.filter(function (s) { return s.missing; }).map(function (s) { return s.index + 1; }) : [5, 6];
    if (pr.helix ? gone.length && isFx() && (hooks.connected && hooks.connected() ? hooks.canPlay56() : fxMods() & FX_SIX) : !pr.hasSix()) {
      var add = document.createElement('button'); add.type = 'button'; add.className = 'snap addsnap'; add.textContent = '+ Add ' + gone.join(' and ');
      add.title = 'Adds snapshot' + (gone.length > 1 ? 's ' : ' ') + gone.join(' and ') + ' as ' + (gone.length > 1 ? 'copies' : 'a copy') + ' of snapshot 4. ' + (gone.length > 1 ? 'They work' : 'It works') + ' on ' + (pr.helix ? 'an HX Effects' : 'a POD Go') + ' running the six-snapshot firmware.';
      add.onclick = addSix; box.appendChild(add);
    }
    var name = $('snapName'); name.hidden = !sel || !!sel.missing;
    if (!name.hidden) { name.textContent = sel.name || 'Snapshot ' + (S.snap + 1); name.onclick = function () { snapMenu(S.snap); }; }
    $('snapNote').innerHTML = '';                    // (the firmware note is on the start screen)
    if (pr.hasSix()) {
      var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'ghost small rmsnap';
      rm.textContent = 'Remove 5 and 6'; rm.title = 'Back to four snapshots: snapshots 5 and 6 and their settings go';
      rm.onclick = removeSix;
      $('snapNote').appendChild(rm);
    }
  }
  var snapMenuEl = null;
  function closeSnapMenu(cancel) { var m = snapMenuEl; if (!m) return; snapMenuEl = null; if (!cancel) m.keep(); m.remove(); }
  function snapMenu(v) {
    closeSnapMenu();
    var pr = S.preset, s = pr.snapshots()[v], at = document.querySelector('#snaps [data-snap="' + v + '"]'); if (!s || s.missing || !at) return;
    var m = document.createElement('div'); m.className = 'ctxmenu snapmenu'; m.pr = pr; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Snapshot ' + (v + 1));
    var h = document.createElement('div'); h.className = 'ctxhead'; h.textContent = 'Snapshot ' + (v + 1); m.appendChild(h);
    var n = document.createElement('input'); n.type = 'text'; n.maxLength = P.NAME_MAX; n.spellcheck = false; n.value = s.name; n.setAttribute('aria-label', 'Name'); m.appendChild(n);
    m.keep = function () { var x = n.value.trim(); if (!pr.helix) x = x.toUpperCase();   // a Helix's names have small letters too
      if (S.preset === pr && x && x !== s.name) edit(function () { pr.setSnapshotName(v, x); }); };
    n.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); closeSnapMenu(); } };
    m.onkeydown = function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSnapMenu(true); var b = document.querySelector('#snaps [data-snap="' + v + '"]'); if (b) b.focus(); } };
    var g = document.createElement('div'); g.className = 'swatches'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Color');
    COLOURS.forEach(function (c, i) {
      var b = document.createElement('button'); b.type = 'button'; b.style.setProperty('--snapc', c[1]); b.title = c[0]; b.setAttribute('aria-label', c[0]); b.setAttribute('aria-pressed', String(i === (s.colour || 0)));
      b.onclick = function () { closeSnapMenu(); if (i !== (s.colour || 0)) edit(function () { S.preset.setSnapshotColour(v, i); }); };
      g.appendChild(b);
    });
    m.appendChild(g);
    var cn = document.createElement('div'); cn.className = 'swname'; cn.textContent = 'Color: ' + (COLOURS[s.colour || 0] || COLOURS[0])[0]; m.appendChild(cn);
    g.onmouseover = g.onfocusin = function (e) { if (e.target.title) cn.textContent = 'Color: ' + e.target.title; };
    document.body.appendChild(m); snapMenuEl = m;
    // under its card; the page is zoomed to fit the window, so measure in the page's own pixels
    var z = m.getBoundingClientRect().width / m.offsetWidth || 1, r = at.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(r.left / z, window.innerWidth / z - m.offsetWidth - 6)) + 'px'; m.style.top = (r.bottom / z + 6) + 'px';
    n.focus(); n.select();
  }
  document.addEventListener('pointerdown', function (e) { if (snapMenuEl && !snapMenuEl.contains(e.target)) closeSnapMenu(); }, true);
  window.addEventListener('resize', function () { closeSnapMenu(); });
  function removeSix() {
    var pr = S.preset;
    if (!window.confirm('Remove snapshots 5 and 6 from this preset? Their names, block on/off states and snapshot values go; snapshots 1 to 4 stay as they are.')) return;
    var moved;
    try { moved = pr.removeSnapshots56(); }
    catch (e) { status(e.message, true); return; }
    if (S.snap > 3) S.snap = 3;
    dirty(true); render();
    status('Removed snapshots 5 and 6: four snapshots now.' + (moved ? ' ' + moved + ' hybrid-mode switch' + (moved > 1 ? 'es' : '') + ' that chose snapshot 5 or 6 ' + (moved > 1 ? 'are' : 'is') + ' a stomp now.' : ''));
    HIST.flush(); if (hooks.edited) hooks.edited();
  }

  function addSix() {
    var pr = S.preset, first = pr.snapshot(4).missing ? 4 : 5, both = pr.snapshot(5).missing && first === 4;
    try { pr.addSnapshots56(); }
    catch (e) { status(e.message, true); return; }
    S.snap = first; dirty(true); render();
    status('Added snapshot' + (both ? 's 5 and 6, copies' : ' ' + (first + 1) + ', a copy') + ' of snapshot 4. ' + (both ? 'They need' : 'It needs') + ' the six-snapshot firmware on the ' + (pr.helix ? 'HX Effects' : 'POD Go') + '.');
    HIST.flush(); if (hooks.edited) hooks.edited();
  }

  // a capture from TONE3000 in a NAM block's Model slot: the T3K mark, above the tile (no on/off dot:
  // double-click a tile or use the on/off grid)
  function t3kChip(t, b) {
    var cr = namCredit(b); if (!cr) return;
    var chip = document.createElement('span'); chip.className = 't3kchip'; chip.title = (cr.title || 'TONE3000') + (cr.creator ? ' by ' + cr.creator : '') + ' (TONE3000)';
    var cm = document.createElement('img'); cm.className = 'mark'; cm.src = 't3k/t3k-mark.svg'; cm.alt = 'TONE3000'; chip.appendChild(cm);   // the mark only: the capture's picture is on the block card
    t.appendChild(chip); t.classList.add('hast3k');
  }
  function tile(cls, catLabel, name, colour, icon) {
    var b = document.createElement('button');
    b.className = 'blk ' + cls; b.type = 'button';
    if (colour) b.style.setProperty('--catc', colour);
    var c = document.createElement('span'); c.className = 'cat'; c.textContent = catLabel || '';
    var n = document.createElement('span'); n.className = 'nm'; n.textContent = name;
    b.appendChild(c); b.appendChild(n);
    if (name && !b.title) b.title = (catLabel ? catLabel + ': ' : '') + name;   // the full name, as the tile may cut it short
    if (icon) b.appendChild(iconImg(icon, 'tileico'));
    return b;
  }
  function ioTile(grid, name, title) {               // POD Go: the ends of the chain open their own card
    var t = tile('io ioset' + (S.io === grid ? ' sel' : ''), '', name); t.title = title; t.onclick = function () { pickIo(grid); };
    return t;
  }
  // what HXtra put in this preset that the screen doesn't show elsewhere
  function hxtraNote() {
    var h = hxtra(), el = $('hxtraNote'), say = [];
    if (h && h.rows) say.push(h.rows === 'serial' ? 'Serial preset: path B plays after path A. It is shown here as two paths, and its blocks can\'t be moved yet.'
      : 'The end of path B plays after path A in this preset. It is shown here as two paths, and its blocks can\'t be moved yet.');
    if (h && h.unread) say.push('This preset has snapshots 4 to 6 in a form this version can\'t read. They are kept as they are.');
    if (h && h.diBlend !== null && h.diBlend > -119.9) say.push('DI Blend: ' + (h.diBlend > 0 ? '+' : '') + h.diBlend.toFixed(1) + ' dB.');
    if (h && h.colour) say.push('Preset LED: ' + h.colour + '.');
    el.textContent = say.join(' '); el.hidden = !say.length;
  }
  var dragFrom = null, dragOver = null, dragRest = null;   // dragRest: the slots' resting x while dragging
  function renderChain() {
    var pr = S.preset, box = $('chain'), snap = pr.snapshot(S.snap);
    box.innerHTML = '';
    box.classList.toggle('hx', !!pr.helix);
    box.style.gridTemplateColumns = '';
    box.ondragover = box.ondragleave = box.ondrop = null;
    hxtraNote();
    if (pr.helix) { renderChainHx(pr, box, snap); return; }
    box.appendChild(ioTile(0, 'IN', 'Input: source and noise gate'));
    pr.blocks().forEach(function (b) {
      if (b.empty) {
        var e = tile('empty' + (b.grid === S.grid ? ' sel' : ''), 'slot ' + b.grid, '+ Add');
        e.title = 'Pick this position, then a model on the left'; e.onclick = function () { pickHere(b.grid); };
        box.appendChild(e); return;
      }
      var inf = infoB(b), g = groupOf(b, inf);
      var on = snap.missing ? b.enabled : !!snap.blocks[b.grid];
      var t = tile((on ? '' : 'off') + (b.grid === S.grid ? ' sel' : '') + (isNamM(b.model) ? ' nam' : ''), g[0], inf.name, g[1], g[2]);
      t3kChip(t, b); t.appendChild(xBtn(b.grid, inf.name));
      t.onclick = function () {                       // select without rebuilding the chain, so a double-click lands
        if (S.grid === b.grid) return;
        S.grid = b.grid;
        Array.prototype.forEach.call(box.children, function (el) { el.classList.remove('sel'); }); t.classList.add('sel');
        renderOnOff(); renderSwitches(); renderBlock(); renderPad();
      };
      // double-click: on or off in this snapshot (as the dot does)
      t.ondblclick = function (e) { e.preventDefault(); if (snap.missing) return; edit(function () { pr.setBlockEnabled(b.grid, !on, S.snap); }); };
      t.title = (t.querySelector('.nm') ? t.querySelector('.nm').textContent + ': ' : '') + 'click to edit · double-click to turn on or off';
      t.draggable = true;
      t.ondragstart = function (e) { e.dataTransfer.setData('text/x-grid', String(b.grid)); e.dataTransfer.effectAllowed = 'move'; dragFrom = b.grid;
        setTimeout(function () { if (dragFrom === b.grid) { t.classList.add('dragging'); document.body.classList.add('dragblk'); } }, 0); };   // after the drag image is taken: the tile itself hides, leaving only the gap
      t.ondragend = function () { t.classList.remove('dragging'); document.body.classList.remove('dragblk'); dragFrom = null; shuffle(null); };
      box.appendChild(t);
    });
    // drop on any block or empty slot: the dragged block goes to that position, the ones between shift along.
    // While dragging, the blocks between slide aside to show where it will land.
    function shuffle(to) {
      var kids = box.children, step = dragRest && dragRest.length > 2 ? dragRest[2] - dragRest[1] : 0;
      if (!to) dragRest = null;
      for (var k = 1; k <= 10 && k < kids.length; k++) {
        var d = 0;
        if (dragFrom && to) {
          if (k === dragFrom) d = (to - dragFrom) * step;
          else if (dragFrom < to && k > dragFrom && k <= to) d = -step;
          else if (dragFrom > to && k >= to && k < dragFrom) d = step;
        }
        kids[k].style.transform = d ? 'translateX(' + d + 'px)' : '';
      }
    }
    // where the pointer is, from the slots' resting places (not the sliding ones, which would chase the pointer)
    box.ondragover = function (e) {
      if (e.dataTransfer.types.indexOf('text/x-grid') < 0) return;
      e.preventDefault();
      if (!dragRest) dragRest = Array.prototype.map.call(box.children, function (k) { return k.getBoundingClientRect().left; });
      var to = 1;
      for (var k = 2; k <= 10 && k < dragRest.length; k++) if (e.clientX >= dragRest[k]) to = k;
      if (dragOver !== to) { dragOver = to; shuffle(to); }
    };
    box.ondragleave = function (e) { if (!box.contains(e.relatedTarget)) { dragOver = null; shuffle(null); } };
    box.ondrop = function (e) {
      e.preventDefault();
      var from = +e.dataTransfer.getData('text/x-grid'), to = dragOver;
      dragOver = null; shuffle(null);
      if (from && to && from !== to) moveBlock(from, to);
    };
    box.appendChild(ioTile(11, 'OUT', 'Output: level and pan'));
    renderDsp();
  }

  // Helix: each DSP is its own grid: a label column, then for each of the 8 columns a junction (the gap before it)
  // and the column itself, a last junction and the output. Junctions are thin, and wide where that DSP's split or
  // merge sits, so the route has room to show. Behind the tiles a line follows the signal: in, along path A, down
  // into path B at the split and back up at the merge, and out (to DSP 2, or out). The split and merge are dots on
  // the line: drag one along to move it, click it for its settings.
  function renderChainHx(pr, box, snap) {
    box.style.gridTemplateColumns = '1fr';
    box.title = 'Click a block to edit it · double-click turns it on or off in this snapshot · drag a block to move it · drag the split or merge dot to move it, click it for its settings';
    var Ly = pr.lay, N = Ly.cols;
    dsps().forEach(function (dsp) {
      var sp = pr.splitInfo(dsp), el = document.createElement('div'); el.className = 'hxdsp'; el.dataset.dsp = dsp;
      el.style.setProperty('--ncol', N);                // UIv2: names under the tiles take one column's width each
      var jw = function (c) { return sp.used && (c === sp.split || (sp.merged && c === sp.merge)) ? '28px' : '8px'; }, cols = '64px';
      for (var c = 1; c <= N; c++) cols += ' ' + jw(c) + ' minmax(0, 1fr)';
      el.style.gridTemplateColumns = cols + ' ' + jw(N + 1) + (sp.used && !sp.merged ? ' 74px' : ' 46px');
      [[1, 'A', 1], [Ly.split + 1, 'B', 2]].forEach(function (lane) {
        var used = false, thin = lane[1] === 'B' && !sp.used;   // no split: path B folds down to a thin row
        for (var k = 0; k < N; k++) {
          var g = dsp * Ly.n + lane[0] + k, b = pr.block(g), t = hxTile(pr, box, snap, b);
          if (!b.empty) used = true;
          if (thin) t.classList.add('thin');
          t.style.gridColumn = String(2 * (k + 1) + 1); t.style.gridRow = String(lane[2]);
          el.appendChild(t);
        }
        var lab = tile('io lane' + (used || (lane[1] === 'B' && sp.used) ? '' : ' unused') + (thin ? ' thin' : ''), '', thin ? (Ly.dsps > 1 ? (dsp + 1) + 'B' : 'B') : dspPre(dsp) + (Ly.dsps > 1 ? '' : 'Path ') + lane[1]);
        lab.title = dspPre(dsp) + 'path ' + lane[1] + (thin ? ': not in use (drag a block here to start it)' : '');
        lab.style.gridColumn = '1'; lab.style.gridRow = String(lane[2]);
        if (lane[1] === 'A') ioEnd(lab, dsp * Ly.n);
        if (Ly.device === 'hxfx' && (lane[1] === 'A' || sp.used)) {   // its input is fixed, with nothing to set (HX Edit's guide): named, no card
          var fxIn = document.createElement('small'); fxIn.className = 'ioname'; fxIn.textContent = lane[1] === 'A' ? 'Main In' : 'Path A'; lab.appendChild(fxIn);
          lab.title = lane[1] === 'A' ? 'Input: the HX Effects\' own input jacks. It is fixed on this unit: there is nothing to choose or set' : 'Path B splits off path A. The HX Effects has one input, so path B can\'t have its own';
          lab.style.cursor = 'pointer'; lab.onclick = (function (t) { return function () { status(t + '.'); }; })(lab.title);
        }
        if (lane[1] === 'B' && sp.used && hxIoOk(dsp * Ly.n + Ly.split)) ioEnd(lab, dsp * Ly.n + Ly.split);
        else if (thin && Ly.device === 'helix') { lab.style.cursor = 'pointer'; lab.onclick = function () { status('Path B on DSP ' + (dsp + 1) + ' has no blocks yet: drag one onto it, then click here to pick its input.'); }; }
        if (Ly.device === 'helix' && (lane[1] === 'A' || sp.used)) {   // where it comes from, small under the name
          var inN = ioChoices('input_type'), fromA = lane[1] === 'B' && !sp.ownIn, inAt = fromA ? 0 : pr.ioAt(dsp * Ly.n + (lane[1] === 'A' ? 0 : Ly.split)).at, sm = document.createElement('small');
          sm.className = 'ioname'; sm.textContent = fromA ? 'Path A' : inN && inN[inAt] ? inN[inAt] : 'Input ' + inAt; lab.appendChild(sm);
        }
        el.appendChild(lab);
        var out = document.createElement('div'); out.className = 'hxout' + (thin ? ' thin' : '');
        out.style.gridColumn = String(2 * N + 3); out.style.gridRow = String(lane[2]);
        if (lane[1] === 'A') {
          var o = pr.outputA(dsp);
          var fxOut = Ly.device === 'hxfx';           // one output, nothing to choose: the name its card has, not the big Helix's "Multi"
          out.textContent = fxOut ? 'Main Out' : o === 2 ? '→ DSP 2' : outName(o);
          if (fxOut) out.classList.add('two');       // on two lines, inside its column
          out.title = fxOut ? 'Output: the HX Effects\' own output jacks' : 'DSP ' + (dsp + 1) + ' path A goes to ' + (L6 && L6.controls ? outName(o) : 'output ' + o) + (o === 2 ? ' (DSP 2)' : '');
          ioEnd(out, dsp * Ly.n + Ly.out);
        } else if (sp.used && !sp.merged && Ly.device === 'helix') {   // path B with its own output
          var oB = pr.outputB(dsp);
          out.textContent = outName(oB); out.title = 'DSP ' + (dsp + 1) + ' path B goes to ' + outName(oB);
          ioEnd(out, dsp * Ly.n + Ly.merge);
        } else if (sp.used && !sp.merged) {             // path B with its own output: pick where it goes
          var ob = pr.outputB(dsp), sel = document.createElement('select'); sel.className = 'hxoutsel';
          OWN_OUTS.concat(OWN_OUTS.indexOf(ob) < 0 ? [ob] : []).forEach(function (n) { var op = document.createElement('option'); op.value = n; op.textContent = outName(n); sel.appendChild(op); });
          sel.value = ob; sel.title = 'Path B\'s own output';
          sel.onchange = function () { edit(function () { pr.setOutputB(dsp, +sel.value); }); status('DSP ' + (dsp + 1) + ': path B goes to ' + outName(+sel.value) + '.'); };
          out.appendChild(sel); out.classList.add('own');
        }
        el.appendChild(out);
      });
      box.appendChild(el);
    });
    requestAnimationFrame(drawHxWires);
    renderDsp();
  }
  // the signal line and the split/merge dots, from where the tiles are now
  var hxDrag = null;
  function drawHxWires() {
    var pr = S.preset;
    if (!pr || !pr.helix) return;
    Array.prototype.forEach.call(document.querySelectorAll('#chain .hxdsp'), function (el) {
      el.querySelectorAll('svg.wire').forEach(function (w) { w.remove(); });
      var dsp = +el.dataset.dsp, sp = hxDrag && hxDrag.dsp === dsp ? hxDrag.sp : pr.splitInfo(dsp), box = el.getBoundingClientRect();
      var tiles = Array.prototype.filter.call(el.children, function (t) { return t.classList.contains('blk') && !t.classList.contains('lane'); });
      var rowA = tiles.filter(function (t) { return t.style.gridRow === '1'; }), rowB = tiles.filter(function (t) { return t.style.gridRow === '2'; });
      var N = pr.lay.cols;
      if (rowA.length < N) return;
      // the page is scaled with the window (fitWindow): screen positions are scaled, the drawing inside isn't
      var k = el.offsetWidth ? box.width / el.offsetWidth : 1;
      var r = function (t) { var q = t.getBoundingClientRect(); return { left: (q.left - box.left) / k, right: (q.right - box.left) / k, top: (q.top - box.top) / k, height: q.height / k }; };
      var mid = function (t) { var q = r(t); return q.top + q.height / 2; };
      var ya = mid(rowA[0]), yb = rowB.length ? mid(rowB[0]) : ya;
      var jx = function (c) {                       // the middle of the junction before column c (N + 1 = after the last)
        if (c <= 1) return (r(el.querySelector('.blk.lane')).right + r(rowA[0]).left) / 2;
        if (c >= N + 1) return r(rowA[N - 1]).right + 14;
        return (r(rowA[c - 2]).right + r(rowA[c - 1]).left) / 2;
      };
      var lab = el.querySelector('.blk.lane'), out = el.querySelector('.hxout');
      var x0 = r(lab).right, x1 = r(out).left + 6;
      var d = 'M' + x0 + ' ' + ya + 'H' + x1, top = '';
      if (sp.used) {
        var labB = el.querySelectorAll('.blk.lane')[1], outB = el.querySelectorAll('.hxout')[1], dragIn = hxDrag && hxDrag.dsp === dsp && hxDrag.what === 'split', dragOut = hxDrag && hxDrag.dsp === dsp && hxDrag.what === 'merge';
        labB.classList.toggle('dotdrop', !!dragIn && sp.ownIn);
        if (dragOut && !outB.childNodes.length) { outB.textContent = 'Out'; outB.dataset.tmp = '1'; } else if (!dragOut && outB.dataset.tmp) { outB.textContent = ''; delete outB.dataset.tmp; }
        outB.classList.toggle('dotdrop', !!dragOut && !sp.merged);
        var xs = sp.ownIn ? r(labB).right + 3 : jx(sp.split), xm = sp.merged ? jx(sp.merge) : r(outB).left - 3;
        d += 'M' + xs + ' ' + (sp.ownIn ? yb : ya + 'V' + yb) + 'H' + xm + (sp.merged ? 'V' + ya : '');
        var dot = function (w, x, y, own) { return '<circle tabindex="0" role="button" class="node' + (hxDrag && hxDrag.what === w ? ' dragging' : '') + (S.route && S.route.dsp === dsp && S.route.which === w ? ' sel' : '') + (own ? ' own' : '') +
          '" data-node="' + w + '" cx="' + x + '" cy="' + y + '" r="7"><title>' + (own ? 'Path B has its own ' + (w === 'split' ? 'input: drag this back along the line to split off path A' : 'output: drag this back along the line to merge into path A') : (w === 'split' ? splitName(sp.splitModel) + ' split: drag to move it' + (ownInOk() ? ', or onto the input to give path B its own' : '') : 'Merge: drag to move it, or onto the output to give path B its own')) + '; click for its settings</title></circle>'; };
        top = dot('split', xs, sp.ownIn ? yb : ya, sp.ownIn) + dot('merge', xm, sp.merged ? ya : yb, !sp.merged);
      }
      el.insertAdjacentHTML('afterbegin', '<svg class="wire" aria-hidden="true"><path d="' + d + '"/><circle cx="' + x0 + '" cy="' + ya + '" r="3"/><circle cx="' + x1 + '" cy="' + ya + '" r="3"/></svg>');
      if (top) el.insertAdjacentHTML('beforeend', '<svg class="wire top">' + top + '</svg>');
    });
  }
  // drawn once the page has taken its new size and scale: measured in the middle of that, the lines land beside their dots
  var wireT = null;
  function wiresSoon() { cancelAnimationFrame(wireT); wireT = requestAnimationFrame(function () { wireT = requestAnimationFrame(function () { if (S.preset && S.preset.helix && !hxDrag) drawHxWires(); }); }); }
  window.addEventListener('resize', wiresSoon);
  if (window.ResizeObserver) new ResizeObserver(wiresSoon).observe($('chain'));
  // Where a dot may go. The split: 0 (path B gets its own input, at the In) or before a column up to path B's first
  // block. The merge: after path B's last block to the end (N + 1), or N + 2 (path B gets its own output, at the Out).
  function dotStops(dsp, what) {
    var pr = S.preset, N = pr.lay.cols, sp = pr.splitInfo(dsp), bc = [], out = [], k;
    for (var c = 1; c <= N; c++) if (!pr.block(pr.bPos(dsp, c)).empty) bc.push(c);
    if (what === 'split') {
      if (ownInOk() || sp.ownIn) out.push(0);
      for (k = 1; k <= Math.min(bc.length ? bc[0] : N, sp.merged ? sp.merge - 1 : N); k++) out.push(k);
    } else for (k = Math.max(2, bc.length ? bc[bc.length - 1] + 1 : 2, sp.split + 1); k <= N + 2; k++) out.push(k);
    return out;
  }
  function ownInOk() { return S.preset.lay.device === 'helix'; }
  function dotAt(dsp, what) { var sp = S.preset.splitInfo(dsp); return what === 'split' ? (sp.ownIn ? 0 : sp.split) : sp.merged ? sp.merge : S.preset.lay.cols + 2; }
  function dotEnd(dsp, what) { return dsp * S.preset.lay.n + (what === 'split' ? S.preset.lay.split : S.preset.lay.merge); }   // path B's own input or output
  function moveDot(dsp, what, to, src) {            // src: the input to give path B, when it gets its own
    var pr = S.preset, N = pr.lay.cols, sp = pr.splitInfo(dsp), own = what === 'split' ? to === 0 : to === N + 2, text;
    if (to === dotAt(dsp, what)) { drawHxWires(); return; }
    if (own) S.dotWas = { name: S.name, k: dsp + what, at: dotAt(dsp, what) };      // so that Path A in the menu puts it back there
    try {
      if (what === 'split') { if (own || sp.ownIn) pr.setOwnInput(dsp, own, to, src); else pr.setSplit(dsp, to, sp.merge); }
      else { if (own || !sp.merged) pr.setOwnOutput(dsp, own, 1); if (!own) pr.setSplit(dsp, sp.split, to); }
    } catch (err) { status('Can\'t move the ' + what + ': ' + err.message + '.', true); drawHxWires(); return; }
    var now = pr.splitInfo(dsp);
    if (own) {
      var end = dotEnd(dsp, what), at = pr.ioAt(end).at;
      S.io = hxIoOk(end) ? end : null; S.grid = null; S.route = null;
      text = what === 'split' ? 'path B has its own input' + (at ? ', ' + ((ioChoices('input_type') || [])[at] || at) + '.' : ', set to None: pick where it comes from below.') : 'path B goes to its own output (' + outName(at) + ').';
    } else text = 'path B now runs ' + (now.ownIn ? 'from its own input' : 'from column ' + now.split) + ' to ' + (now.merged ? 'column ' + (now.merge - 1) : 'its own output') + '.';
    blockChanged('DSP ' + (dsp + 1) + ': ' + text);
  }
  function openDot(dsp, what) {                       // a click on a dot: its settings, or those of path B's own input or output
    var end = dotEnd(dsp, what);
    if (S.preset.isIo(end)) { if (hxIoOk(end)) pickIo(end); return; }
    S.route = { dsp: dsp, which: what }; drawHxWires(); renderBlock();
  }
  // drag a dot along the line: it snaps to the places it may go; a click without moving opens its settings
  document.addEventListener('pointerdown', function (e) {
    var n = e.target.closest && e.target.closest('#chain .wire .node[data-node]');
    if (!n || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    var el = n.closest('.hxdsp'), dsp = +el.dataset.dsp, what = n.dataset.node, pr = S.preset, N = pr.lay.cols, stops = dotStops(dsp, what), was = dotAt(dsp, what), to = was;
    var rowA = Array.prototype.filter.call(el.children, function (t) { return t.classList.contains('blk') && !t.classList.contains('lane') && t.style.gridRow === '1'; }).map(function (t) { return t.getBoundingClientRect(); });
    var lab = el.querySelector('.blk.lane').getBoundingClientRect(), outA = el.querySelector('.hxout').getBoundingClientRect();
    var xOf = function (c) { return c === 0 ? lab.left + lab.width / 2 : c === N + 2 ? outA.left + outA.width / 2 : c === 1 ? rowA[0].left : c === N + 1 ? rowA[N - 1].right : (rowA[c - 2].right + rowA[c - 1].left) / 2; };
    var x0 = e.clientX, moved = false;
    hxDrag = { dsp: dsp, what: what, sp: Object.assign({}, pr.splitInfo(dsp)) };
    var move = function (ev) {
      if (Math.abs(ev.clientX - x0) > 4) moved = true;
      if (!moved) return;
      var best = stops.reduce(function (a, k) { return Math.abs(xOf(k) - ev.clientX) < Math.abs(xOf(a) - ev.clientX) ? k : a; }, stops[0]);
      if (best === to) return;
      to = best;
      if (what === 'split') { hxDrag.sp.ownIn = to === 0; hxDrag.sp.split = to; } else { hxDrag.sp.merged = to !== N + 2; hxDrag.sp.merge = to; }
      drawHxWires();
    };
    var up = function (ev) {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      hxDrag = null; drawHxWires();
      if (ev.type === 'pointercancel') return;
      if (!moved) openDot(dsp, what); else moveDot(dsp, what, to);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    drawHxWires();
  }, true);
  // the dots from the keyboard: Enter opens, the arrows move
  document.addEventListener('keydown', function (e) {
    var n = e.target.closest && e.target.closest('#chain .wire .node[data-node]');
    if (!n) return;
    var dsp = +n.closest('.hxdsp').dataset.dsp, what = n.dataset.node, step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDot(dsp, what); }
    else if (step) {
      e.preventDefault(); e.stopPropagation();
      var stops = dotStops(dsp, what), k = stops.indexOf(dotAt(dsp, what)) + step;
      if (k < 0 || k >= stops.length) return;
      moveDot(dsp, what, stops[k]);
      requestAnimationFrame(function () { requestAnimationFrame(function () { var m = document.querySelector('#chain .hxdsp[data-dsp="' + dsp + '"] .node[data-node="' + what + '"]'); if (m) m.focus(); }); });
    }
  });
  // path B's end: only once its blocks are gone, as on the unit
  function removeB(dsp) {
    var pr = S.preset, n = 0; for (var c = 1; c <= pr.lay.cols; c++) if (!pr.block(pr.bPos(dsp, c)).empty) n++;
    var b = ghost('Remove path B', n ? 'Path B has blocks: move or remove them first' : 'Ends path B on DSP ' + (dsp + 1), function () {
      try { pr.setPathB(dsp, false); } catch (e) { status('Can\'t remove path B: ' + e.message + '.', true); return; }
      S.route = null; S.io = null; blockChanged('DSP ' + (dsp + 1) + ': path B removed.');
    });
    b.disabled = n > 0; return b;
  }

  // The split's or merge's settings, in place of the block card: knobs from HX Edit's io.models (ranges, display)
  function renderRoute() {
    var pr = S.preset, card = $('routeCard'), rt = S.route;
    card.hidden = false;
    var cur = pr.routing(rt.dsp, rt.which), e = L6 && L6.sym && L6.sym[cur.model], md = e && L6.models && L6.models[e.symbol];
    $('rtCat').textContent = 'DSP ' + (rt.dsp + 1) + ' · ' + (rt.which === 'split' ? 'split' : 'merge');
    $('rtName').textContent = rt.which === 'split' ? splitName(cur.model) + ' split' : 'Merge';
    var box = $('rtParams'); box.innerHTML = '';
    if (!md || !md.params) { box.textContent = 'Its settings need HX Edit\'s model data on this computer.'; return; }
    e.parameters.forEach(function (name, i) {
      if (name === 'bypass') return;                // the split's bypass: not offered
      var p = md.params.find(function (q) { return q.symbolicID === name; }) || { name: name };
      var at = dotEnd(rt.dsp, rt.which), v = pr.paramIn(at, i, S.snap), wrap = document.createElement('div'); wrap.className = 'prm knobrow';
      var lab = document.createElement('label'); pname(lab, p.name || name); var chip = ctlChip(at, i, p, typeof v === 'boolean' ? 'bool' : 'float'); if (chip) lab.appendChild(chip);
      var val = document.createElement('span'); val.className = 'val'; val.textContent = fmt(p, v);
      if (typeof v === 'boolean') {
        var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = v;
        cb.onchange = function () { edit(function () { pr.setParam(at, i, cb.checked, S.snap); }, true); val.textContent = fmt(p, cb.checked); };
        wrap.appendChild(cb);
      } else {
        var k = knob(p.min, p.max, v, 0, null, function (x) { pr.setParam(at, i, x, S.snap); val.textContent = fmt(p, x); dirty(true); },
          function () { if (hooks.edited) hooks.edited(); }, function () { return p.default; });
        wrap.appendChild(k);
      }
      wrap.appendChild(lab); wrap.appendChild(val);
      box.appendChild(wrap);
    });
    var acts = document.createElement('div'); acts.className = 'rtacts'; box.appendChild(acts);
    if (rt.which === 'split') {
      var st = document.createElement('select'), wrapT = document.createElement('label'); st.id = 'rtType'; wrapT.textContent = 'Type'; wrapT.appendChild(st);
      SPLITS.forEach(function (x) {
        var o = document.createElement('option'); o.value = x[0]; o.textContent = x[1];
        o.disabled = x[0] !== cur.model && !splitDefaults(x[0]);     // a new type needs HX Edit's defaults
        st.appendChild(o);
      });
      st.value = cur.model; st.title = 'A new type starts at its defaults, as on the ' + hxName();
      st.onchange = function () { var t = +st.value; pr.dropControllers(dotEnd(rt.dsp, 'split')); pr.setSplitType(rt.dsp, t, splitDefaults(t)); blockChanged('DSP ' + (rt.dsp + 1) + ': the split is now ' + splitName(t) + '.'); };
      acts.appendChild(wrapT);
      if (ownInOk()) acts.appendChild(ghost('Own input for path B', 'Path B stops splitting off path A and gets an input of its own. Dragging the split onto the input does the same.', function () { moveDot(rt.dsp, 'split', 0); }));
    } else acts.appendChild(ghost('Own output for path B', 'Path B stops merging and goes to an output of its own. Dragging the merge onto the output does the same.', function () { moveDot(rt.dsp, 'merge', pr.lay.cols + 2); }));
    acts.appendChild(removeB(rt.dsp));
    $('rtNote').textContent = 'SNAP gives a setting its own value in each snapshot. ' + (rt.which === 'split'
      ? 'Drag the split along the line to move it' + (ownInOk() ? ', or onto the input to give path B its own input.' : '.')
      : 'Levels of path A and path B as they join, and the level after. Drag the merge along the line to move it, or onto the output to give path B its own output.');
  }
  function markEnds() { document.querySelectorAll('#dspRows [data-seg]').forEach(function (el) { el.classList.toggle('sel', S.grid === +el.dataset.seg); }); document.querySelectorAll('#chain [data-io]').forEach(function (el) { el.classList.toggle('sel', S.io === +el.dataset.io); }); }
  // path B's input place while path B is split off path A: no input there yet, but its card offers one
  function splitB(grid) { var pr = S.preset, L = pr && pr.lay; return !!L && L.device === 'helix' && typeof grid === 'number' && grid % L.n === L.split && !pr.isIo(grid) && pr.splitInfo(Math.floor(grid / L.n)).used; }
  function ioEnd(el, grid) {                          // an end of the chain that opens its card
    if (!hxIoOk(grid)) return;
    var split = splitB(grid), out = S.preset.isOut(grid), at = split ? 0 : S.preset.ioAt(grid).at, n = ioChoices('input_type');
    el.classList.add('ioset'); el.classList.toggle('sel', S.io === grid); el.dataset.io = grid;
    el.title = split ? 'Path B splits off path A. Click to give it an input of its own' : (out ? el.title + '. ' : (n && n[at] ? 'Input: ' + n[at] + '. ' : '')) + 'Click for ' + (out ? 'its level and pan' : 'the input and the noise gate');
    el.onclick = function () { pickIo(grid); };
    if (el.tagName !== 'BUTTON') { el.setAttribute('role', 'button'); el.tabIndex = 0; el.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickIo(grid); } }; }
  }
  function hxTile(pr, box, snap, b) {
    if (b.empty) {
      if (!pr.inPath(b.grid)) {                       // path B outside the split and merge, or no path B
        var o = tile('empty outside', '', '');
        var none = !pr.pathRange(b.grid).cols;
        o.title = none ? 'Path B isn\'t in use on this DSP: drag a block here to start it (the split goes before this column)' : 'Outside path B: it runs between the split and the merge';
        if (none) hxDrop(o, b.grid);
        return o;
      }
      if (pr.taken(b.grid)) {                         // HX Effects: its column has a block on the other path
        var k = tile('empty taken', '', '');
        k.title = 'Position ' + pr.col(b.grid) + ' is in use on the other path: on the HX Effects paths A and B share the nine positions';
        hxDrop(k, b.grid);
        return k;
      }
      var e = tile('empty' + (b.grid === S.grid ? ' sel' : ''), '', '+ Add');
      e.title = 'Pick ' + where(b.grid) + ', then a model on the left'; e.onclick = function () { pickHere(b.grid); };
      hxDrop(e, b.grid);
      return e;
    }
    var inf = infoB(b), g = groupOf(b, inf), on = snap.missing ? b.enabled : !!snap.blocks[b.grid];
    var t = tile((on ? '' : 'off') + (b.grid === S.grid ? ' sel' : ''), g[0], inf.name, g[1], g[2]);
    t3kChip(t, b); t.appendChild(xBtn(b.grid, inf.name));
    t.onclick = function () {
      if (S.grid === b.grid && !S.route) return;
      S.grid = b.grid; S.route = null;
      Array.prototype.forEach.call(box.querySelectorAll('.blk'), function (el) { el.classList.remove('sel'); }); t.classList.add('sel');
      drawHxWires(); renderOnOff(); renderSwitches(); renderBlock(); renderPad();
    };
    t.ondblclick = function (ev) { ev.preventDefault(); if (snap.missing) return; edit(function () { pr.setBlockEnabled(b.grid, !on, S.snap); }); };
    t.title = (g[0] ? g[0] + ': ' : '') + inf.name + ' · click to edit · double-click to turn on or off · drag to move';
    t.draggable = true;
    t.ondragstart = function (ev) { ev.dataTransfer.setData('text/x-grid', String(b.grid)); ev.dataTransfer.effectAllowed = 'move'; dragFrom = b.grid;
      setTimeout(function () { if (dragFrom === b.grid) { t.classList.add('dragging'); document.body.classList.add('dragblk'); } }, 0); };
    t.ondragend = function () { t.classList.remove('dragging'); document.body.classList.remove('dragblk'); dragFrom = null; };
    hxDrop(t, b.grid);
    return t;
  }
  // output names, from the user's HX Edit (HelixControls.json output_type: 1 Multi, 2 Path 2A, 5 1/4", 7 Send 1/2, ...)
  function outName(n) {
    var f = L6 && L6.controls && L6.controls.output_type && L6.controls.output_type.format;
    var t = f && f[n] !== undefined ? f[n] : 'Output ' + n;
    return t.replace(/ \(.*\)$/, '');
  }
  var OWN_OUTS = [1, 5, 6, 7, 8, 9, 10, 11, 12];   // where path B may go on its own (not into DSP 2, not tried)
  var SPLITS = [[257, 'Y'], [256, 'A/B'], [258, 'Crossover'], [563, 'Dynamic']];
  function splitName(m) { var x = SPLITS.find(function (s) { return s[0] === m; }); return x ? x[1] : 'Split'; }
  function splitDefaults(m) {                      // HX Edit's defaults for split model m, or null
    var e = L6 && L6.sym && L6.sym[m], md = e && L6.models && L6.models[e.symbol];
    if (!md || !md.params) return null;
    var out = e.parameters.map(function (n) { var p = md.params.find(function (q) { return q.symbolicID === n; }); return p ? p.default : undefined; });
    return out.some(function (v) { return v === undefined; }) ? null : out;
  }
  // Helix drop targets: a block dropped on a position goes there (along its own path the ones between shift along;
  // to another path or DSP, only onto an empty position). The target lights up while the drop would be taken.
  function hxDrop(t, grid) {
    var ok = function () {
      if (!dragFrom || dragFrom === grid) return false;
      var r = S.preset.pathRange(grid), c = S.preset.col(grid), rf = S.preset.pathRange(dragFrom);
      if (S.preset.shareWhy(dragFrom, grid)) return false;                                  // HX Effects: across from another block
      if (r.b && !r.cols) return S.preset.block(grid).empty && !(rf.dsp === r.dsp && rf.b);   // starts that path B
      if (!r.cols || c < r.cols[0] || c > r.cols[1]) return false;
      return (r.dsp === rf.dsp && r.b === rf.b) || S.preset.block(grid).empty;
    };
    t.ondragover = function (ev) { if (ev.dataTransfer.types.indexOf('text/x-grid') < 0 || !ok()) return; ev.preventDefault(); t.classList.add('drop'); };
    t.ondragleave = function () { t.classList.remove('drop'); };
    t.ondrop = function (ev) { ev.preventDefault(); t.classList.remove('drop'); var from = +ev.dataTransfer.getData('text/x-grid'); if (from) moveBlock(from, grid); };
  }

  function renderBlock() { steady(drawBlock); }
  function drawBlock() {
    var pr = S.preset, card = $('blockCard');
    if (S.route && pr.helix && pr.splitInfo(S.route.dsp).used && !pr.isIo(dotEnd(S.route.dsp, S.route.which))) { card.hidden = true; $('ioCard').hidden = true; S.io = null; markEnds(); renderRoute(); return; }
    S.route = null; $('routeCard').hidden = true;
    if (S.grid !== null || (S.io !== null && S.io !== undefined && S.io !== 'glob' && !pr.isIo(S.io) && !splitB(S.io))) S.io = null;                // a picked block closes the input / output card
    $('ioCard').hidden = true; markEnds();
    renderModels();
    if ($('v2empty')) $('v2empty').hidden = true;
    if (S.grid === null) { card.hidden = true; if (S.io !== null && S.io !== undefined) renderIo(); return; }
    card.hidden = false;
    var b = pr.block(S.grid);
    if (b.empty) {
      card.hidden = true;
      if ($('v2empty')) { $('v2empty').hidden = false; $('v2emptyWhere').textContent = where(S.grid).replace(/^b/, 'B'); }
      return;
    }
    var snap = pr.snapshot(S.snap), inf = infoB(b), g = groupOf(b, inf), isNam = isNamM(b.model);
    $('btnModel').onclick = function () { picker(S.grid); };
    $('btnRemove').onclick = function () { removeBlock(S.grid); };
    $('fsRow').style.display = '';
    renderFsRow(b);
    $('btnModel').disabled = false; $('btnModel').title = '';
    var hasSet = !!toneSet(b); $('btnMorf').hidden = !hasSet; if (!hasSet) morfMenu(false);
    var ct = CABT.filter(function (t) { return t[0] === cabTypeB(b); })[0], cab2 = ct && b.cab > 0 && b.cab !== b.model ? ' + ' + info(b.cab).name : '';
    $('blkCat').textContent = ct && (isHx() || ct[0] !== 's') ? 'Cab · ' + ct[1] : g[0]; $('blkCat').style.color = g[1];
    if (g[2]) $('blkCat').insertBefore(iconImg(g[2], 'big'), $('blkCat').firstChild);
    $('blkName').textContent = inf.name + cab2;
    var bo = isNam ? '' : window.PGBasedOn.line(inf.symbol), bo2 = cab2 && window.PGBasedOn.line(info(b.cab).symbol); if (bo && bo2) bo += ' + ' + bo2.replace(/^Based on /, ''); $('blkBased').textContent = bo; $('blkBased').hidden = !bo;
    $('blkBased').title = 'From Line 6\'s own model lists. Product names belong to their owners, who aren\'t connected with this app.';
    var bc = isNam ? namCredit(b) : null, bt = $('blkT3k');
    bt.hidden = !bc; bt.innerHTML = '';
    if (bc) {
      if (bc.image) { var bi = document.createElement('img'); bi.className = 'pic'; bi.alt = ''; t3kPic(bc.image, bi); bt.appendChild(bi); }
      var bm = document.createElement('img'); bm.className = 'mark'; bm.src = 't3k/t3k-mark.svg'; bm.alt = 'TONE3000'; bt.appendChild(bm);
      var bl = document.createElement('a'); bl.href = '#'; bl.textContent = bc.title || 'TONE3000 tone';
      bl.onclick = function (ev) { ev.preventDefault(); if (bc.url) api.t3kOpen(bc.url); };
      var bs = document.createElement('span');
      bs.textContent = ' · ' + [GEAR[bc.gear] || bc.gear, (bc.format || 'nam').toUpperCase(), bc.creator ? 'by ' + bc.creator : ''].filter(Boolean).join(' · ') + ' · IR slot ' + namSlot(b);
      bt.appendChild(bl); bt.appendChild(bs);
    }
    var fwn = $('blkFw');
    if (fwn && isNam && isFx() && hooks.connected && hooks.connected()) { fwn.hidden = false; fwn.textContent = NAM_FX_WHERE; }     // this pedal has the firmware
    else if (fwn) { fwn.hidden = !isNam; fwn.textContent = isNam ? 'The NAM block needs the NAM firmware on your ' + namP().dev + ' (stock firmware plays ' + namP().place + ' here). ' : ''; if (isNam) fwn.appendChild(fwLink(null, isFx() ? FW_URL_FX : FW_URL)); }
    $('blkSnapName').textContent = snap.missing ? '—' : snap.name;
    var on = snap.missing ? b.enabled : !!snap.blocks[S.grid];
    $('blkOn').checked = on; $('blkOn').disabled = !!snap.missing;
    $('blkOn').onchange = function () { edit(function () { pr.setBlockEnabled(S.grid, $('blkOn').checked, S.snap); }); };

    var ctl = pr.controllers(), box = $('params'), anySnap = false;
    box.innerHTML = '';
    // an EQ in its own view: the picture first, then its buttons, SNAP all and the footswitch under it
    var view = inf.unknown ? null : viewOf(S.grid), eqv = !!view && !knobsFor(view, S.grid), fsr = $('fsRow');
    if (eqv !== (fsr.previousElementSibling === box)) box.parentNode.insertBefore(fsr, eqv ? box.nextSibling : box);
    var capBox = $('blkCap'); capBox.innerHTML = ''; capBox.hidden = !isNam;       // the NAM capture: beside the block's name
    $('blockCard').classList.toggle('nam', isNam);
    if (inf.unknown) {                                // an id the five-effects firmware reuses, with neither shape's values
      var un = document.createElement('p'); un.className = 'hint';
      un.textContent = 'This block (model ' + b.model + ', ' + b.values.length + ' settings) isn\'t one this app knows on any POD Go firmware, so its settings are kept as they are and can\'t be changed here. You can still switch it on and off, move it, change it to another model or remove it.';
      box.appendChild(un); return;
    }
    // SNAP all: every knob in this block gets its own value in each snapshot (or none does). The POD Go allows 64
    // such settings in a preset, so it says how many are left and won't start what can't finish.
    var snapAble = [], snapOn = 0;
    b.values.forEach(function (_, i) {
      if (b.types[i] !== 'float' || (isNam && (i === 6 || namP().labels[i] === null)) || !inf.params[i]) return;
      var cc = ctl[S.grid + ':' + i];
      if (!cc) snapAble.push(i); else if (cc.snap) snapOn++;
    });
    var free = pr.snapControlFree(), bar = document.createElement('div'); bar.className = 'snapall';
    var sa = document.createElement('button'); sa.type = 'button'; sa.className = 'ghost small';
    var allOn = !snapAble.length && snapOn;
    sa.textContent = allOn ? 'SNAP none' : 'SNAP all';
    sa.disabled = !snapAble.length && !snapOn;
    sa.title = allOn ? 'Make every knob in this block the same in every snapshot (keeps ' + (snap.name || 'this snapshot') + '\'s values)'
                     : 'Give every knob in this block its own value in each snapshot, so changes here (MORF-X too) stay in ' + (snap.name || 'this snapshot');
    sa.onclick = function () {
      if (allOn) {
        edit(function () { b.values.forEach(function (_, i) { var cc = ctl[S.grid + ':' + i]; if (cc && cc.snap) pr.setSnapControl(S.grid, i, false); }); });
        return;
      }
      if (snapAble.length > free) {
        var m = 'This block has ' + snapAble.length + ' knobs to switch, but only ' + free + ' of the ' + (pr.helix ? hxName() : 'POD Go') + '\'s 64 per-snapshot settings are left in this preset. Turn SNAP off somewhere else first, or use SNAP on single knobs.';
        status(m, true); window.alert(m); return;
      }
      var all = function (q) {
        snapAble.forEach(function (i) {
          var pp = inf.params[i], lo = pp.min !== undefined ? +pp.min : 0, hi = pp.max !== undefined ? +pp.max : 1;
          q.setSnapControl(S.grid, i, true, lo, hi);
        });
      };
      try { all(P.open(pr.save())); }                 // on a copy first: all or nothing
      catch (e) { status('SNAP all didn\'t fit: ' + e.message, true); return; }
      edit(function () { all(pr); });
    };
    var used = document.createElement('span'); used.className = 'hint';
    used.textContent = (64 - free) + ' of 64 per-snapshot settings used in this preset' + (free <= 8 ? ' (nearly full)' : '');
    bar.appendChild(sa); bar.appendChild(used); if (!eqv) box.appendChild(bar);
    if (view) {                                       // an EQ or a compressor: faders or a curve in place of the sliders (or both ways, as you like)
      var plain = knobsFor(view, S.grid), noun = view.art ? artNoun(view) : view.kit ? 'effect' : view.cab ? 'cab' : view.delay ? 'delay' : view.comp ? 'compressor' : 'EQ';
      bar.appendChild(viewPick(S.grid));
      if (plain && eqLayout(S.grid)) eqSaveBtns(S.grid).forEach(function (x) { bar.appendChild(x); });
      if (!plain) {
        var out = popFor(S.grid); if (out) {
          var away = document.createElement('p'); away.className = 'hint eqaway'; away.textContent = 'This ' + noun + ' is open in its own window. ';
          away.appendChild(ghost('Show it', 'Bring that window to the front', function () { out.w.focus(); })); away.appendChild(document.createTextNode(' '));
          away.appendChild(ghost('Bring it back', 'Close that window and show it here', function () { out.w.close(); }));
          if (popList().length > 1) { away.appendChild(document.createTextNode(' ')); away.appendChild(ghost('Bring all ' + popList().length + ' back', 'Close all the effect windows', popAll)); }
          box.appendChild(away);
        } else {
          var eg = S.grid; drawnW = box.clientWidth; box.appendChild(viewPanel(eg, Math.max(480, drawnW), view.art ? 400 : 250, ((view.art && !eqLayout(eg)) || view.comp || view.delay || view.cab || view.kit ? [] : eqSaveBtns(eg)).concat(ghost('Pop out', 'Open this ' + noun + ' in a window of its own that you can resize and place anywhere. You can have several open', function () { popEq(eg); })), true));
        }
        box.appendChild(bar);
        $('paramNote').textContent = snapOn ? 'Lit SNAP settings have their own value in each snapshot: you are editing ' + (snap.name || 'this snapshot') + '.' : 'Click SNAP on a setting to give it its own value in each snapshot.';
        return;
      }
    }
    if (!view && artOf(S.grid)) bar.appendChild(viewPick(S.grid));
    var offer = expOffer(S.grid); if (offer) box.appendChild(offer);
    var order = b.values.map(function (_, i) { return i; });
    if (isNam) { var L = namP().labels, at = function (i) { var k = NAM_ORDER.indexOf(L[i]); return k < 0 ? 99 : k; }; order.sort(function (x, y) { return at(x) - at(y) || x - y; }); }
    order.forEach(function (i) {
      var p = inf.params[i] || (i === b.values.length - 1 && type0(b, i) === 'bool' ? { name: 'Trails' } : { name: 'Param ' + (i + 1) });
      var label = isNam ? namP().labels[i] : (p.name || p.symbolicID);
      if (isNam && label === null) return;           // NAM leaves Elektrik's Bias unused
      var c = ctl[S.grid + ':' + i], v = pr.paramIn(S.grid, i, S.snap), type = b.types[i];
      var row = document.createElement('div'); row.className = 'prm' + (type === 'bool' ? ' bool' : '');
      var lab = document.createElement('label'), nm = pname(lab, label);
      if (isNam && label === 'Q') { nm.textContent = nm.title = 'Q (Mid width)'; row.title = 'How wide the Mid knob works around Mid Freq: ' + (isFx() ? '0.7 is wide and gentle, 2.8 is narrow and focused.' : 'low is wide and gentle, high is narrow and focused.') + ' Little to hear while Mid is at its middle.'; }
      if (c && c.snap) anySnap = true;
      var chip = ctlChip(S.grid, i, p, type);       // the per-snapshot switch, or which controller it is on
      if (chip) lab.appendChild(chip);
      var fsb = fsChip(S.grid, i, p, type); if (fsb) lab.appendChild(fsb);
      row.appendChild(lab);
      var val = document.createElement('span'); val.className = 'val';
      // a setting with named choices in POD Go Edit's PGControls.json (Curve: Linear / Logarithmic, 9V / 18V…)
      var ch = L6 && L6.controls && p.displayType && L6.controls[p.displayType], fmtL = p.labels || (ch && ch.isDiscrete && Array.isArray(ch.format) ? ch.format : null);
      var base = type === 'int' ? (p.min !== undefined ? +p.min : 0) : 0;
      var plainL = fmtL && fmtL.every(function (x) { return typeof x === 'string'; });
      var irPick = isIrB(b) && i === 0 && S.irList && S.irList.length;   // the IR block's IR: picked by name below
      if (!irPick && plainL && (type === 'bool' ? fmtL.length === 2
          : type === 'int' && p.min !== undefined && p.max !== undefined && fmtL.length === p.max - p.min + 1 && v >= p.min && v <= p.max)) {
        row.classList.remove('bool');
        var cs = document.createElement('select'); cs.className = 'choice';
        fmtL.forEach(function (lab, k) { var o = document.createElement('option'); o.value = k; o.textContent = lab; cs.appendChild(o); });
        cs.value = type === 'bool' ? (v ? 1 : 0) : (v - base);
        cs.onchange = function () { var k = +cs.value; edit(function () { if (type === 'bool') setP(S.grid, i, k === 1, 'bool'); else setP(S.grid, i, base + k, 'int'); }, true); };
        row.appendChild(cs);
      } else if (type === 'bool') {
        var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!v;
        cb.onchange = function () { edit(function () { setP(S.grid, i, cb.checked, 'bool'); }, true); };
        row.appendChild(cb);
      } else if (isIrB(b) && i === 0 && S.irList && S.irList.length) {   // an IR block: pick the unit's IR by name
        var irs = document.createElement('select'); irs.className = 'irpick';
        var have = b.uuid ? S.irList.filter(function (x) { return irMd5(x) === b.uuid; })[0] : null;
        if (!have) { var o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'IR not on this unit (' + (b.uuid || '?').slice(0, 8) + ')'; o0.selected = true; irs.appendChild(o0); }
        S.irList.slice().sort(function (x, y) { return x.slot - y.slot; }).forEach(function (x) {
          var o = document.createElement('option'); o.value = x.slot; o.textContent = (x.slot + 1) + ' · ' + x.name;
          if (have && x.slot === have.slot) o.selected = true;
          irs.appendChild(o);
        });
        irs.onchange = function () {
          if (irs.value === '') return;
          var x = S.irList.filter(function (y) { return y.slot === +irs.value; })[0];
          edit(function () { S.preset.setIr(S.grid, x.slot, irMd5(x)); });
          status('IR ' + (x.slot + 1) + ' · ' + x.name + ' in this block.');
        };
        row.appendChild(irs);
        if (hooks.irOk && hooks.irOk()) {            // the unit's IRs (POD Go, HX Effects): add, rename, move, delete
          var mg = document.createElement('button'); mg.type = 'button'; mg.className = 'ghost small'; mg.textContent = 'IRs…';
          mg.title = 'Add, rename, move or delete the ' + (hooks.devName ? hooks.devName() : 'unit') + '\'s IRs'; mg.onclick = function () { hooks.irManager(); }; row.appendChild(mg);
        }
      } else if (type === 'int') {
        var nb = document.createElement('input'); nb.type = 'number'; nb.step = 1; nb.value = v;
        if (p.min !== undefined) nb.min = p.min; if (p.max !== undefined) nb.max = p.max;
        nb.onchange = function () { var x = Math.round(+nb.value); if (p.min !== undefined) x = Math.max(p.min, x); if (p.max !== undefined) x = Math.min(p.max, x); edit(function () { setP(S.grid, i, x, 'int'); }, true); };
        row.appendChild(nb);
      } else if (isNam && i === 6 && S.irNames) {    // the capture: pick it by name from the unit's IR list
        var sel = document.createElement('select'); sel.className = 'irpick';
        var cur = namP().toSlot(v);
        for (var n = 1; n <= namP().maxSlot; n++) {
          if (!S.irNames[n] && n !== cur) continue;
          var o = document.createElement('option'); o.value = n;
          o.textContent = n + ' · ' + (S.irNames[n] || '(empty slot)');
          if (n === cur) o.selected = true;
          sel.appendChild(o);
        }
        sel.onchange = function () {
          var x = namP().toVal(+sel.value);
          if (c && c.snap) {             // per snapshot: the whole preset goes to the unit (a live knob change
            edit(function () { S.preset.setParam(S.grid, i, x, S.snap); });   // there reaches every snapshot)
            S.note = 'Capture ' + sel.value + ' for ' + (snap.name || 'this snapshot') + '. Save to ' + namP().dev + ' to keep it: the ' + namP().dev + ' only switches captures between snapshots once the preset is saved.';
            status(S.note);
          } else { setP(S.grid, i, x, 'float'); dirty(true); }
          renderPad();
        };
        row.appendChild(sel);
      } else {
        var min = p.min !== undefined ? p.min : 0, max = p.max !== undefined ? p.max : 1;
        if (v < min) min = v; if (v > max) max = v;
        val.textContent = fmt(p, v, isNam && i === 6);
        row.appendChild(val);
        row.classList.add('knobrow');
        var step = isNam && i === 6 ? (isFx() ? 1 : 0.01) : 0;
        row.insertBefore(knob(min, max, v, step, g[1], function (x) {
          val.textContent = fmt(p, x, isNam && i === 6); setP(S.grid, i, x, 'float'); dirty(true);
        }, function () { renderPad(); }, function () { return p.default; }), row.firstChild);
      }
      if (isNam && i === 6) {                          // add captures: .nam files converted and written to free IR slots
        var fi = document.createElement('input'); fi.type = 'file'; fi.accept = '.nam'; fi.multiple = true; fi.hidden = true;
        var ab = document.createElement('button'); ab.className = 'ghost irimport'; ab.textContent = 'Add captures (.nam)…';
        ab.title = 'Converts each .nam and puts it in the first empty IR slot (1-' + namP().maxSlot + ') on the ' + namP().dev;
        ab.onclick = function () { fi.click(); };
        fi.onchange = function () {
          var files = Array.prototype.slice.call(fi.files || []); if (!files.length || !hooks.importCaptures) return;
          ab.disabled = true;
          hooks.importCaptures(files).then(function (added) {
            if (added.length) { setP(S.grid, 6, namP().toVal(added[0]), 'float'); dirty(true); }
          }).finally(function () { renderBlock(); });
        };
        row.appendChild(ab); row.appendChild(fi);
        var tb = document.createElement('button'); tb.className = 'ghost irimport t3kbtn';
        var tmk = document.createElement('img'); tmk.src = 't3k/t3k-mark.svg'; tmk.alt = ''; tb.appendChild(tmk); tb.appendChild(document.createTextNode('From TONE3000…'));
        tb.title = S.t3k && S.t3k.hasKey ? 'Pick a capture on TONE3000' : T3K_MISSING;
        tb.onclick = function () { fromTone3000(); };
        row.appendChild(tb);
        // the capture's input level, read from its IR slot on the unit: is Input 5.0 matched to it?
        var capN = namP().toSlot(v), cl = document.createElement('div'); cl.className = 'caplevel hint';
        if (hooks.capLevel && S.irNames && S.irNames[capN] && hooks.capLevel(capN, function (ci) {
          if (!cl.isConnected && cl.dataset.done) return;
          cl.dataset.done = '1'; cl.textContent = hooks.capText(ci); cl.classList.toggle('uncal', !!(ci.nam && ci.dbu === null));
        })) { if (!cl.dataset.done) cl.textContent = 'Checking this capture\'s input level…'; row.appendChild(cl); }
      }
      var er = type === 'float' ? expDials(S.grid, i, p, g[1]) : null; if (er) row.appendChild(er);
      (isNam && i === 6 ? capBox : box).appendChild(row);
    });
    $('paramNote').textContent = anySnap
      ? 'Lit SNAP knobs have their own value in each snapshot: you are editing ' + (snap.name || 'this snapshot') + '. Click SNAP on any knob to switch it.'
      : (isNam ? 'Model picks the capture\'s IR slot; with SNAP on, each snapshot plays its own capture once the preset is saved. ' + namP().editor + ' shows this block as ' + namP().place + '. ' : '') + 'Click SNAP on a knob to give it its own value in each snapshot.';
  }

  function type0(b, i) { return b.types[i]; }
  // a setting's name on its label, in a line of its own so the SNAP under it sits at the same height on every tile
  function pname(lab, name) { var e = document.createElement('span'); e.className = 'pname'; e.textContent = e.title = name; lab.appendChild(e); return e; }
  // SNAP on a number setting: lit = its own value in each snapshot, click to switch it. On a pedal or switch: which one.
  function ctlChip(grid, i, p, type) {
    var pr = S.preset, c = pr.controllers()[grid + ':' + i], here = pr.snapshot(S.snap).name || 'this snapshot', t;
    if (type === 'float' && (!c || c.snap)) {         // the NAM capture (Model) too: each snapshot can play its own
      var isSnap = !!c;
      t = document.createElement('button'); t.type = 'button'; t.className = 'snapctl' + (isSnap ? '' : ' off'); t.textContent = 'SNAP';
      t.setAttribute('aria-pressed', isSnap ? 'true' : 'false');
      t.title = isSnap ? 'Own value in each snapshot. Click to make it the same in every snapshot (keeps ' + here + '\'s value).'
                       : 'Same in every snapshot. Click to give it its own value in each snapshot (all start at the current value).';
      t.onclick = function (ev) {
        ev.stopPropagation();
        var lo = p.min !== undefined ? +p.min : 0, hi = p.max !== undefined ? +p.max : 1;
        edit(function () { pr.setSnapControl(grid, i, !isSnap, lo, hi); });
      };
      return t;
    }
    if (c && c.ctrl >= 3 && !c.snap && !pr.helix) {   // on a footswitch: which one, and a click to change it
      t = document.createElement('button'); t.type = 'button'; t.className = 'snapctl fsctl'; t.textContent = fsName(c.ctrl - 3);
      t.title = fsName(c.ctrl - 3) + ' switches this between ' + (type === 'bool' ? 'off and on' : fmtAny(p, c.min) + ' and ' + fmtAny(p, c.max)) + '. Click to change it or take it off.';
      t.onclick = function (ev) { ev.stopPropagation(); switchDialog(grid, i, p, type); }; return t;
    }
    if (c && c.ctrl === 8 && isStomp()) {             // on a MIDI CC, which the hold footswitches are
      t = document.createElement('button'); t.type = 'button'; t.className = 'snapctl fsctl'; t.textContent = c.cc >= HOLD_CC && c.cc < HOLD_CC + HOLDS ? holdName(c.cc) : 'CC ' + c.cc;
      t.title = holdName(c.cc) + ' takes this from ' + fmtAny(p, c.min) + ' to ' + fmtAny(p, c.max) + '. Click to change it or take it off.';
      t.onclick = function (ev) { ev.stopPropagation(); if (i < P.PAIR) holdDialog(grid, i); }; return t;
    }
    if (!c) return null;
    t = document.createElement('span'); t.className = c.snap ? 'snapctl' : 'ctl';
    t.textContent = c.snap ? 'SNAP' : c.ctrl === 1 ? 'EXP 1' : c.ctrl === 2 ? 'EXP 2' : 'CTL ' + c.ctrl;
    if (c.snap) t.title = 'Each snapshot has its own value';
    return t;
  }
  // on EXP 1 or 2: where the pedal takes it at heel and toe (min above max sweeps it backwards)
  // a value as the setting's own card shows it, named choices included
  function fmtAny(p, v) { var ch = choicesOf(p); return typeof v === 'boolean' ? (ch && ch.length === 2 ? ch[v ? 1 : 0] : v ? 'On' : 'Off') : ch && ch[Math.round(v) - (p.min || 0)] !== undefined ? ch[Math.round(v) - (p.min || 0)] : fmt(p, v, false); }
  // the small FS button on a setting that isn't on anything yet (POD Go)
  function fsChip(grid, i, p, type) {
    var pr = S.preset; if (pr.helix || (pr.hasSix() && type !== 'float') || pr.controllers()[grid + ':' + i] || (isNamM(pr.block(grid).model) && i === 6)) return null;
    var t = document.createElement('button'); t.type = 'button'; t.className = 'snapctl off fsadd'; t.textContent = 'FS';
    t.title = 'Put this on a footswitch: one press for one value, the next for another'; t.onclick = function (ev) { ev.stopPropagation(); switchDialog(grid, i, p, type); }; return t;
  }
  // Which footswitch works a setting, and the two values it goes between. Off is the first one: the setting starts there.
  function switchDialog(grid, i, p, type) {
    var pr = S.preset, c = pr.controllers()[grid + ':' + i], box = document.createElement('div'), sel = document.createElement('select'), v = pr.paramIn(grid, i, S.snap), bool = type === 'bool', ch = choicesOf(p);
    box.className = 'fsdlg'; var lo = p.min !== undefined ? +p.min : 0, hi = p.max !== undefined ? +p.max : 1, vals = c ? [c.min, c.max] : bool ? [false, true] : [v, v < (lo + hi) / 2 ? hi : lo];
    if (c) { var none = document.createElement('option'); none.value = ''; none.textContent = 'None (take it off)'; sel.appendChild(none); }
    pr.fsList().filter(function (f) { return f !== toeIx(); }).forEach(function (f) { var o = document.createElement('option'), on = pr.footswitches().filter(function (x) { return x.fs === f && !(x.type === 'param' && x.grid === grid && x.param === i); }); o.value = f; o.textContent = fsName(f) + (on.length ? ' (with ' + on.map(function (x) { return x.name; }).join(', ') + ')' : f === 6 || f === 7 ? ' (extra switch on the jack at the back)' : ''); sel.appendChild(o); });
    var free = pr.fsList().filter(function (f) { return f < 6 && !pr.footswitches().some(function (x) { return x.fs === f; }); })[0]; sel.value = c ? c.ctrl - 3 : free === undefined ? 0 : free;
    var line = function (t, el) { var l = document.createElement('label'), s = document.createElement('span'); s.textContent = t; l.appendChild(s); l.appendChild(el); box.appendChild(l); return l; };
    line('Footswitch', sel);
    if (!bool) ['Switch off', 'Switch on'].forEach(function (t, k) {
      var el, out;
      if (ch) { el = document.createElement('select'); ch.forEach(function (x, n) { var o = document.createElement('option'); o.value = n + (type === 'int' ? lo : 0); o.textContent = x; el.appendChild(o); }); el.value = Math.round(vals[k]); el.onchange = function () { vals[k] = +el.value; }; line(t, el); }
      else { el = document.createElement('input'); el.type = 'range'; el.min = lo; el.max = hi; el.step = type === 'int' ? 1 : 'any'; el.value = vals[k]; out = document.createElement('span'); out.className = 'val'; out.textContent = fmt(p, vals[k], false); el.oninput = function () { vals[k] = +el.value; out.textContent = fmt(p, vals[k], false); }; line(t, el).appendChild(out); }
    });
    mxDialog(document, (p.name || 'This setting') + ' on a footswitch', bool ? 'Each press turns it on or off.' : 'Each press goes from one value to the other.', box, c ? 'Change' : 'Put it on', function () {
      edit(function () {
        var n = pr.snapCount(), cur = Math.min(n - 1, pr.current()), on = [], k;           // on or off in each snapshot, as it was
        for (k = 0; k < n; k++) { var was = c && pr.controlOn(c.slot, k); on.push(was ? was.on : bool && !c && !!v); }
        if (c) pr.dropControl(grid, i); if (sel.value === '') return;
        var b = pr.block(grid); if (bool) vals = [false, true];
        pr.addControl(grid, i, +sel.value + 3, vals[0], vals[1], on.map(function (o) { return o ? vals[1] : vals[0]; }), on, { name: String(p.name || infoB(b).name).slice(0, P.FS_LABEL_MAX), led: on[cur] ? 7077838 : 462860 });
      });
    });
  }
  function expDials(grid, i, p, colour) {
    var pr = S.preset, c = pr.controllers()[grid + ':' + i];
    if (!c || !(c.ctrl === 1 || c.ctrl === 2) || typeof c.min !== 'number' || typeof c.max !== 'number') return null;
    var er = document.createElement('div'); er.className = 'exprange';
    er.title = 'EXP ' + c.ctrl + ': the value at heel (pedal back) and toe (pedal forward). Set heel above toe to sweep it backwards.';
    var pmin = p.min !== undefined ? +p.min : 0, pmax = p.max !== undefined ? +p.max : 1;
    [['Min (heel)', 'min'], ['Max (toe)', 'max']].forEach(function (hk) {
      var cell = document.createElement('div'); cell.className = 'expend';
      var v0 = c[hk[1]], lo = Math.min(pmin, v0), hi = Math.max(pmax, v0), cur = v0;
      var lab2 = document.createElement('span'); lab2.className = 'explab'; lab2.textContent = hk[0];
      var out = document.createElement('span'); out.className = 'val'; out.textContent = fmt(p, v0, false);
      var kn = knob(lo, hi, v0, 0, colour, function (x) { cur = x; out.textContent = fmt(p, x, false); }, function () {
        var mn = hk[1] === 'min' ? cur : c.min, mx = hk[1] === 'max' ? cur : c.max;
        edit(function () { pr.setExpRange(grid, i, mn, mx); });
      }, function () { return hk[1] === 'min' ? pmin : pmax; }, true);
      cell.appendChild(kn); cell.appendChild(lab2); cell.appendChild(out); er.appendChild(cell);
    });
    return er;
  }

  // a wah, volume, pan or pitch pedal whose Position is on no pedal yet has no range to set: put it on one from here
  function expOffer(grid) {
    var pr = S.preset, b = pr.block(grid), inf = infoB(b), at = -1; if (inf.unknown) return null; inf.params.forEach(function (p, i) { if (at < 0 && p.symbolicID === 'Pedal' && b.types[i] === 'float') at = i; });
    if (at < 0 || pr.controllers()[grid + ':' + at]) return null;
    var row = document.createElement('div'), l = document.createElement('span'); row.className = 'eqexp expoffer'; l.textContent = 'No expression pedal moves this yet. Put it on one to set its min and max.'; row.appendChild(l);
    [1, 2].forEach(function (n) { row.appendChild(ghost('Use EXP ' + n, inf.name + '\'s ' + (inf.params[at].name || 'Position') + ' follows EXP ' + n + '. Then set where it starts and ends', function () {
      try { P.open(pr.save()).addPedal(grid, n, at); } catch (e) { status('Couldn\'t put it on EXP ' + n + ': ' + e.message, true); return; }   // on a copy first
      HIST.flush(); edit(function () { pr.addPedal(grid, n, at); });
    })); }); return row;
  }

  // ---- In, Out and EQ panels (panels.js draws them, eq.js has the bands and the curve)
  var EQ = window.PGEq, PN = window.CompanionPanels;
  // one block's settings for a panel. done(): a gesture ended.
  var panelMem = {};
  function panelSrc(grid, params, send, types, off) {   // off: 1000 for a dual cab's second cab
    off = off || 0;
    var pr = S.preset, snap = S.snap, k = grid + ':' + (pr.isIo(grid) ? 'io' : pr.block(grid).model) + (off ? ':2' : '');
    var st = panelMem[k] = panelMem[k] || {};
    var get = function (i) { return S.preset.paramIn(grid, i + off, snap); };
    var put = function (i, v) { send(grid, i + off, v, types ? types[i] : typeof v === 'boolean' ? 'bool' : 'float'); dirty(true); };
    var src = { params: params, state: st, get: get, extras: [],
      set: function (i, v) { if (v !== get(i)) put(i, v); }, done: function () {}, isInt: function (i) { return !!types && types[i] === 'int'; },
      fmt: function (i, v) { return fmt(params[i], v); },
      redraw: function () { renderBlock(); },
      chip: function (i) { return ctlChip(grid, i + off, params[i], types ? types[i] : typeof get(i) === 'boolean' ? 'bool' : 'float'); },
      row: function (i, onInput) {                    // one slider, as in the block card
        var p = params[i], row = document.createElement('div'); row.className = 'prm knobrow';
        var lab = document.createElement('label'); pname(lab, p.name); var chip = src.chip(i); if (chip) lab.appendChild(chip);
        var val = document.createElement('span'); val.className = 'val'; val.textContent = fmt(p, get(i));
        row.dial = knob(p.min, p.max, get(i), 0, null, function (x) { src.set(i, x); val.textContent = fmt(p, x); if (onInput) onInput(x); }, function () { src.done(); }, function () { return p.default; });
        row.show = function (x) { row.dial.show(x); val.textContent = fmt(p, x); };
        row.appendChild(row.dial); row.appendChild(lab); row.appendChild(val);
        var er = expDials(grid, i + off, p, null); if (er) row.appendChild(er);
        return row;
      } };
    return src;
  }
  // the EQ at grid as a picture, or null: not an EQ, or one whose settings aren't the ones expected
  function eqLayout(grid) {
    var b = grid === null || !S.preset ? null : S.preset.block(grid);
    if (!b || b.empty) return null;
    var inf = infoB(b);
    if (inf.unknown || b.values.length !== inf.params.length || b.types.some(function (t) { return t !== 'float'; })) return null;
    var lay = EQ.layout(inf.symbol, inf.params);
    return lay ? { lay: lay, inf: inf, b: b } : null;
  }
  function eqPanel(grid, width, height, buttons, below) {
    var e = eqLayout(grid), src = panelSrc(grid, e.inf.params, setP), snap = S.preset.snapshot(S.snap), ctl = S.preset.controllers();
    src.layout = e.lay; src.on = snap.missing ? e.b.enabled : !!snap.blocks[grid];
    e.inf.params.forEach(function (p, i) {            // heel and toe for a setting on a pedal (the level's are on its own row)
      var er = i === e.lay.level && !e.lay.graphic ? null : expDials(grid, i, p, null); if (!er) return;
      var row = document.createElement('div'); row.className = 'eqexp'; var l = document.createElement('span'); l.textContent = p.name + ' on EXP ' + ctl[grid + ':' + i].ctrl;
      row.appendChild(l); row.appendChild(er); src.extras.push(row);
    });
    return PN.eq(src, { width: width, height: height, buttons: buttons, below: below });
  }
  // the compressor at grid as its own face, or null (comp.js has the faces); choices(p): the names of a setting's positions
  function choicesOf(p) { var ch = p.labels || (L6 && L6.controls && p.displayType && L6.controls[p.displayType] || {}).format; return Array.isArray(ch) && ch.every(function (x) { return typeof x === 'string'; }) ? ch : null; }
  function compLayout(grid) {
    var b = grid === null || !S.preset || S.preset.isIo(grid) ? null : S.preset.block(grid); if (!b || b.empty) return null;
    var inf = infoB(b); if (inf.unknown || b.values.length !== inf.params.length) return null;
    var lay = window.PGComp.layout(inf.symbol, inf.params); if (!lay) return null;
    var fits = inf.params.every(function (p, i) {
      var t = b.types[i]; if (t === 'float') return typeof p.min === 'number' && typeof p.max === 'number';
      var ch = choicesOf(p); return !!ch && ch.length === (t === 'bool' ? 2 : p.max - p.min + 1) && (t === 'bool' || i === lay.ratio);
    });
    return fits ? { comp: true, lay: lay, inf: inf, b: b } : null;
  }
  // the delay at grid as its own face, or null (delay.js says which)
  function delayLayout(grid) {
    var b = grid === null || !S.preset || S.preset.isIo(grid) ? null : S.preset.block(grid); if (!b || b.empty) return null;
    var inf = infoB(b), extra = b.values.length - inf.params.length; if (inf.unknown || extra < 0 || extra > 1 || (extra && b.types[b.types.length - 1] !== 'bool')) return null;
    if (extra) inf = Object.assign({}, inf, { params: inf.params.concat({ symbolicID: 'Trails', name: 'Trails', valueType: 2, min: false, max: true, displayType: 'off_on' }) });   // kept after the model's own settings
    var lay = window.PGDelay.layout(inf.symbol, inf.params); if (!lay) return null;
    var fits = inf.params.every(function (p, i) {
      var t = b.types[i], ch = choicesOf(p); if (t === 'bool') return !ch || ch.length === 2;
      return typeof p.min === 'number' && typeof p.max === 'number' && (t === 'float' ? p.valueType === 1 : t === 'int' && (!ch || ch.length === p.max - p.min + 1));
    });
    return fits ? { delay: true, lay: lay, inf: inf, b: b } : null;
  }
  function delayPanel(grid, width, height, buttons) {
    var e = delayLayout(grid), src = panelSrc(grid, e.inf.params, setP, e.b.types), snap = S.preset.snapshot(S.snap), ctl = S.preset.controllers();
    src.layout = e.lay; src.on = snap.missing ? e.b.enabled : !!snap.blocks[grid]; src.choices = function (i) { return e.inf.params[i].valueType === 2 ? choicesOf(e.inf.params[i]) || ['Off', 'On'] : choicesOf(e.inf.params[i]); }; src.done = function () { HIST.flush(); };
    src.bpm = S.preset.tempo(S.snap); src.say = window.PGDelay.say; src.noteName = function (v) { return window.PGDelay.NOTE[v - 1] || ''; };
    e.inf.params.forEach(function (p, i) {
      var er = e.b.types[i] === 'float' ? expDials(grid, i, p, null) : null; if (!er) return;
      var row = document.createElement('div'); row.className = 'eqexp'; var l = document.createElement('span'); l.textContent = p.name + ' on EXP ' + ctl[grid + ':' + i].ctrl; row.appendChild(l); row.appendChild(er); src.extras.push(row);
    });
    return PN.delay(src, { width: width, height: height, buttons: buttons });
  }
  // cabs come in up to four sorts, as HX Edit's menu has them (a POD Go has no dual ones, an HX Effects with cabs only legacy)
  var CABT = [['s', 'Single'], ['d', 'Dual'], ['ls', 'Legacy single'], ['ld', 'Legacy dual']];
  function cabType(d) { return /^cab/.test(d.group || '') ? (d.group === 'cab' ? 'l' : '') + (d.dual ? 'd' : 's') : ''; }
  function cabTypeB(b) { return b && !b.empty ? cabType({ group: infoB(b).group, dual: b.cab > 0 }) : ''; }
  function cabTag(el, d) { var t = { d: 'Dual', ls: 'Legacy', ld: 'Legacy dual' }[cabType(d)]; if (t) { var s = document.createElement('small'); s.className = 'cabtag'; s.textContent = t; el.appendChild(s); } }
  // the row of sorts under a list's Cabs. -> the sort shown, or '' for no row (one sort only)
  function cabRow(row, list, on, now, pick) {
    var has = CABT.filter(function (t) { return list.some(function (d) { return cabType(d) === t[0]; }); }); row.innerHTML = ''; row.hidden = !on || has.length < 2; if (row.hidden) return '';
    if (!has.some(function (t) { return t[0] === now; })) now = has[0][0];
    has.forEach(function (t) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t[1]; b.dataset.k = t[0]; b.setAttribute('aria-pressed', String(t[0] === now)); b.onclick = function () { pick(t[0]); }; row.appendChild(b); });
    return now;
  }
  function sameD(d, cur) { return !!cur && !cur.empty && window.PGBlocks.isSame(d, cur.model) && (!isHx() || !cabType(d) || !!d.dual === cur.cab > 0); }
  // the cab at grid with its speaker and microphone, or null (cab.js says which settings it has)
  // a dual cab has two of everything: halfOf says which of them the picture works
  var halfOf = {};
  function halfAt(grid) { return halfOf[grid + ':' + S.preset.block(grid).model] && S.preset.second(grid) ? 1 : 0; }
  function cabLayout(grid) {
    var b = grid === null || !S.preset || S.preset.isIo(grid) ? null : S.preset.block(grid); if (!b || b.empty) return null;
    if (/^cab/.test(infoB(b).group || '') && halfAt(grid)) b = Object.assign({}, b, S.preset.second(grid));
    var inf = infoB(b), n = b.values.length; if (inf.unknown || n > inf.params.length || inf.params.slice(n).some(function (p) { return p.min !== undefined && p.symbolicID !== '@mic'; })) return null;
    if (n < inf.params.length) inf = Object.assign({}, inf, { params: inf.params.slice(0, n) });   // the last one is the cab's own sound data, or a mic this pedal keeps elsewhere
    var lay = window.PGCab.layout(inf.symbol, inf.name, inf.params, (L6.models[inf.symbol] || {}).capEdge); if (!lay) return null;
    var fits = inf.params.every(function (p, i) { if (typeof p.min !== 'number' || typeof p.max !== 'number') return false; var ch = choicesOf(p); return i === lay.mic ? b.types[i] === 'int' && !!ch && ch.length === p.max - p.min + 1 : b.types[i] === 'float'; });
    return fits ? { cab: true, lay: lay, inf: inf, b: b } : null;
  }
  // above the picture: which of a dual cab's two it works, and the cabs by sort. One of the block's own sort changes this cab
  // alone; one of another sort changes the block, as picking it in the Models list does. null: one sort only (HX Effects)
  function cabBar(grid, half, model) {
    var pr = S.preset, blk = pr.block(grid), two = !!pr.second(grid), now = cabTypeB(blk), list = catalogue().filter(cabType);
    var has = CABT.filter(function (t) { return list.some(function (d) { return cabType(d) === t[0]; }); }); if (has.length < 2 && !two) return null;
    var box = document.createElement('div'); box.className = 'cabhalf';
    if (two) {
      var seg = document.createElement('div'); seg.className = 'cseg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Which cab of the two'); box.appendChild(seg);
      [0, 1].forEach(function (h) { var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Cab ' + (h + 1); b.className = h === half ? 'on' : ''; b.setAttribute('aria-pressed', String(h === half)); b.onclick = function () { HIST.flush(); halfOf[grid + ':' + blk.model] = h; renderBlock(); }; seg.appendChild(b); });
    }
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'ghost small cabpick'; btn.textContent = info(model).name + ' ▾'; btn.title = 'Change this cab, or pick one from another category';
    btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
    btn.onclick = function () { cabMenu(btn, { grid: grid, half: half, model: model, two: two, now: now, list: list }); };
    box.appendChild(btn); return box;
  }
  // the list that button opens: the sorts on top, the cabs of the one picked below, in whichever window the button is
  var cabMenuEl = null;
  function closeCabMenu(back) { var m = cabMenuEl; if (!m) return; cabMenuEl = null; m.off(); m.remove(); m.at.setAttribute('aria-expanded', 'false'); if (back && m.at.isConnected) m.at.focus(); }
  function cabMenu(at, o) {
    if (cabMenuEl) { var again = cabMenuEl.at === at; closeCabMenu(); if (again) return; }
    var doc = at.ownerDocument, win = doc.defaultView, mk = function (par, tag, cls, txt) { var e = doc.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; par.appendChild(e); return e; };
    var pr = S.preset, m = doc.createElement('div'), show = o.now; m.className = 'ctxmenu cabmenu'; m.at = at; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Cabs');
    var row = mk(m, 'div', 'mbst cabst'), note = mk(m, 'div', 'hint'), ol = mk(m, 'ol', 'mblist');
    var fill = function () {
      show = cabRow(row, o.list, true, show, function (t) { show = t; fill(); var b = row.querySelector('[data-k="' + t + '"]'); if (b) b.focus(); }) || show;
      var dual = /d$/.test(show), own = show === o.now, whys = {}, blocks = pr.blocks(), here = null;
      note.textContent = own ? (o.two ? 'Changes cab ' + (o.half + 1) + ' only.' : 'Changes this cab.') : o.two ? (dual ? 'Changes both cabs.' : 'One cab in place of the two.') : dual ? 'Two cabs in place of the one.' : 'Changes this cab.';
      ol.innerHTML = '';
      o.list.forEach(function (d) {
        if (cabType(d) !== show) return;
        var b = mk(mk(ol, 'li'), 'button', '', d.name), k = d.kind + '/' + d.cost, bo = window.PGBasedOn.line(d.symbol), is = own && d.model === o.model; b.type = 'button'; b.title = bo;
        if (is) { b.disabled = true; b.parentNode.className = 'here'; here = b; return; }
        if (!own) {                                  // the block's own sort has the same load: that always fits
          if (whys[k] === undefined) whys[k] = fxAmpLimit(o.grid, d) || (isHx() ? window.PGBlocks.checkHx(blocks, o.grid, d, CATBY, pr.lay.n, dspCap()) : window.PGBlocks.check(blocks, o.grid, d, CATBY)) || '';
          if (whys[k]) { b.disabled = true; b.title = whys[k]; b.parentNode.className = 'no'; return; }
        }
        b.onclick = function () {
          closeCabMenu(); if (S.preset !== pr) return; HIST.flush();
          if (o.two && own) { pr.setHalf(o.grid, o.half, d); blockChanged('Changed cab ' + (o.half + 1) + ' to ' + d.name + '.'); } else { MB.cabs = show; putModel(o.grid, d); }
        };
      });
      ol.scrollTop = here ? here.offsetTop - ol.offsetTop - ol.clientHeight / 2 : 0;
    };
    var down = function (e) { if (!m.contains(e.target) && !at.contains(e.target)) closeCabMenu(); }, shut = function () { closeCabMenu(); };
    m.off = function () { doc.removeEventListener('pointerdown', down, true); win.removeEventListener('resize', shut); win.removeEventListener('pagehide', shut); };
    m.onkeydown = function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCabMenu(true); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault();
      var bs = Array.prototype.slice.call(ol.querySelectorAll('button:not([disabled])')), n = bs.indexOf(doc.activeElement) + (e.key === 'ArrowDown' ? 1 : -1); if (bs.length) bs[Math.max(0, Math.min(bs.length - 1, n))].focus();
    };
    doc.body.appendChild(m); cabMenuEl = m; at.setAttribute('aria-expanded', 'true');
    // under its button, inside the window; the page is zoomed to fit, so measure in the page's own pixels
    var z = m.getBoundingClientRect().width / m.offsetWidth || 1, r = at.getBoundingClientRect(), H = win.innerHeight / z, top = r.bottom / z + 4, room = H - top - 8;
    if (room < 240) { top = Math.max(8, H - 8 - Math.min(400, H - 16)); room = H - top - 8; }
    m.style.top = top + 'px'; m.style.maxHeight = Math.min(400, room) + 'px'; m.style.left = Math.max(4, Math.min(r.left / z, win.innerWidth / z - m.offsetWidth - 6)) + 'px';
    fill(); (row.querySelector('[aria-pressed="true"]') || m).focus({ preventScroll: true });
    doc.addEventListener('pointerdown', down, true); win.addEventListener('resize', shut); win.addEventListener('pagehide', shut);
  }
  function cabPanel(grid, width, height, buttons, pop) {
    var half = halfAt(grid), off = half * 1000, e = cabLayout(grid), src = panelSrc(grid, e.inf.params, setP, e.b.types, off), snap = S.preset.snapshot(S.snap), ctl = S.preset.controllers();
    src.layout = e.lay; src.on = snap.missing ? e.b.enabled : !!snap.blocks[grid]; src.choices = function (i) { return choicesOf(e.inf.params[i]); }; src.done = function () { HIST.flush(); }; src.say = window.PGCab.say;
    var two = !S.preset.second(grid) ? null : half ? S.preset.block(grid) : S.preset.second(grid), i2 = two && info(two.model), l2 = i2 && !i2.unknown && window.PGCab.layout(i2.symbol, i2.name, i2.params);   // a dual cab's other half: drawn faded
    src.head = cabBar(grid, half, e.b.model);
    if (l2) src.other = { n: half ? 1 : 2, name: i2.name, mic: (choicesOf(i2.params[l2.mic]) || [])[two.values[l2.mic] - (i2.params[l2.mic].min || 0)] || '', pos: l2.pos === undefined ? null : S.preset.paramIn(grid, l2.pos + 1000 - off, S.snap), dist: S.preset.paramIn(grid, l2.dist + 1000 - off, S.snap), angle: l2.angle === undefined ? 0 : S.preset.paramIn(grid, l2.angle + 1000 - off, S.snap) };
    e.inf.params.forEach(function (p, i) {
      var er = e.b.types[i] === 'float' ? expDials(grid, i + off, p, null) : null; if (!er) return;
      var row = document.createElement('div'); row.className = 'eqexp'; var l = document.createElement('span'); l.textContent = p.name + ' on EXP ' + ctl[grid + ':' + (i + off)].ctrl; row.appendChild(l); row.appendChild(er); src.extras.push(row);
    });
    // the cab from the front, with its own clean or worn look
    var A = window.PedalArt, w = pop ? pop.w : window, g = A && A.cab && A.works() ? A.cab(e.inf.name) : null; src.art = g;
    return PN.cab(src, { width: width, height: height, buttons: buttons, where: pop ? pop.id : 'main', worn: !!lookOf(grid)[half ? 'worn2' : 'worn'], ratio: Math.min(3, (w.devicePixelRatio || 1) * (parseFloat(w.document.documentElement.style.zoom || '1') || 1)),
      onlook: function (worn) { lookKeep(grid, half ? 'worn2' : 'worn', worn); } });
  }
  // any other effect at grid as a piece of kit, or null (kit.js says which)
  function kitLayout(grid) {
    var b = grid === null || !S.preset || S.preset.isIo(grid) ? null : S.preset.block(grid); if (!b || b.empty || isNamM(b.model)) return null;
    var inf = infoB(b), extra = b.values.length - inf.params.length; if (inf.unknown || extra < 0 || extra > 1 || (extra && b.types[b.types.length - 1] !== 'bool')) return null;
    if (extra) inf = Object.assign({}, inf, { params: inf.params.concat({ symbolicID: 'Trails', name: 'Trails', valueType: 2, min: false, max: true, displayType: 'off_on' }) });
    var lay = window.PGKit.layout(inf.group, inf.symbol, inf.name, inf.params); if (!lay) return null;
    var fits = inf.params.every(function (p, i) {
      var t = b.types[i], ch = choicesOf(p); if (t === 'bool') return p.valueType === 2 && (!ch || ch.length === 2);
      return typeof p.min === 'number' && typeof p.max === 'number' && (t === 'float' ? p.valueType === 1 : t === 'int' && p.valueType === 0 && (!ch || ch.length === p.max - p.min + 1));
    });
    return fits ? { kit: true, lay: lay, inf: inf, b: b } : null;
  }
  function kitPanel(grid, width, height, buttons) {
    var e = kitLayout(grid), src = panelSrc(grid, e.inf.params, setP, e.b.types), snap = S.preset.snapshot(S.snap), ctl = S.preset.controllers();
    src.layout = e.lay; src.on = snap.missing ? e.b.enabled : !!snap.blocks[grid]; src.choices = function (i) { return e.inf.params[i].valueType === 2 ? choicesOf(e.inf.params[i]) || ['Off', 'On'] : choicesOf(e.inf.params[i]); }; src.done = function () { HIST.flush(); };
    src.bpm = S.preset.tempo(S.snap); src.say = window.PGKit.say; src.noteName = function (v) { return window.PGDelay.NOTE[v - 1] || ''; }; src.title = e.inf.name; src.flip = function () { HIST.flush(); edit(function () { S.preset.setBlockEnabled(grid, !src.on, S.snap); }); };
    e.inf.params.forEach(function (p, i) {
      var er = e.b.types[i] === 'float' ? expDials(grid, i, p, null) : null; if (!er) return;
      var row = document.createElement('div'); row.className = 'eqexp'; var l = document.createElement('span'); l.textContent = p.name + ' on EXP ' + ctl[grid + ':' + i].ctrl; row.appendChild(l); row.appendChild(er); src.extras.push(row);
    });
    var offer = expOffer(grid); if (offer) src.extras.push(offer);
    return PN.kit(src, { width: width, height: height, buttons: buttons });
  }
  // a model with a drawing of its own (artpanel.js): a pedal or an amp's head with its knobs on it, unless you put it away for that model
  function artOf(grid) {
    var b = grid === null || !S.preset || S.preset.isIo(grid) ? null : S.preset.block(grid); if (!b || b.empty || b.cab > 0 || isNamM(b.model)) return null;
    var inf = infoB(b), has = inf.params.length; while (has > b.values.length && inf.params[has - 1].valueType === undefined) has--;   // names Line 6 lists that the block has no value for
    if (has < inf.params.length) inf = Object.assign({}, inf, { params: inf.params.slice(0, has) });
    var extra = b.values.length - inf.params.length; if (inf.unknown || extra < 0 || extra > 1 || (extra && b.types[b.types.length - 1] !== 'bool')) return null;
    if (extra) inf = Object.assign({}, inf, { params: inf.params.concat({ symbolicID: 'Trails', name: 'Trails', valueType: 2, min: false, max: true, displayType: 'off_on' }) });
    var fits = inf.params.every(function (p, i) {
      var t = b.types[i], ch = choicesOf(p); if (t === 'bool') return p.valueType === 2 && (!ch || ch.length === 2);
      return typeof p.min === 'number' && typeof p.max === 'number' && (t === 'float' ? p.valueType === 1 : t === 'int' && p.valueType === 0 && (!ch || ch.length >= p.max - p.min + 1));
    }), lay = fits ? PN.artLayout(inf.symbol, inf.params) : null;
    return lay ? { art: true, lay: lay, inf: inf, b: b } : null;
  }
  // How a block is shown (Picture, Panel or Sliders) and whether its picture is worn: kept for each block of each preset, on this computer.
  // A block is known by its preset, its model and which one of that model it is, so moving it along the path keeps its look.
  function lookKey(grid) { var b = S.preset.block(grid), n = 0; S.preset.blocks().some(function (x) { if (x.grid === grid) return true; if (!x.empty && x.model === b.model) n++; return false; }); return [mxFamily(), S.name, b.model, n].join('|'); }
  function lookOf(grid) { return mxLoad('blockLook', {})[lookKey(grid)] || {}; }
  function lookKeep(grid, what, v) {
    var all = mxLoad('blockLook', {}), k = lookKey(grid), one = all[k] || {}; one[what] = v; delete all[k]; all[k] = one;   // the last ones used stay longest
    Object.keys(all).slice(0, -600).forEach(function (x) { delete all[x]; }); mxKeep('blockLook', all);
  }
  function panelOf(grid) { return eqLayout(grid) || compLayout(grid) || delayLayout(grid) || cabLayout(grid) || kitLayout(grid); }
  function artLayout(grid) { var a = artOf(grid), v = a && lookOf(grid).view; return a && v !== 'list' && !(v === 'panel' && panelOf(grid)) ? a : null; }
  // the views this block has, as buttons in one frame; the one on show is lit
  function viewPick(grid) {
    var a = artOf(grid), pn = panelOf(grid), v = viewOf(grid), now = !v || knobsFor(v, grid) ? 'list' : v.art ? 'art' : 'panel', box = document.createElement('div'); box.className = 'fsview viewpick'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'How this block is shown');
    [a && ['art', 'Picture', 'The drawn ' + artNoun(a || pn) + ', with its knobs on it'], pn && ['panel', 'Panel', pn.cab ? 'The cab, its speaker and its microphone' : pn.delay ? 'Its settings, with a time line of the repeats' : pn.comp ? 'Dials and the curve' : pn.kit ? 'Its settings as dials' : 'Faders, or a curve you can drag'],
      ['list', KNOBS ? 'Knobs' : 'Sliders', 'The plain list of settings']].filter(Boolean).forEach(function (x) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = x[1]; b.title = x[2] + '. For this block only'; b.className = x[0] === now ? 'on' : ''; b.setAttribute('aria-pressed', String(x[0] === now));
      b.onclick = function () { if (x[0] !== now) setView(grid, x[0]); }; box.appendChild(b);
    });
    return box;
  }
  function setView(grid, view) {
    lookKeep(grid, 'view', view); var p = popFor(grid); if (p && !viewOf(grid)) p.w.close(); renderBlock(); renderEqPop();
    var b = document.querySelector('#params .viewpick .on'); if (b) b.focus({ preventScroll: true });
  }
  function artNoun(a) { return /^(amp|preamp)/.test(a.inf.group || '') ? 'amp' : /rack|head/.test(a.lay.gear.shape || '') ? 'unit' : 'pedal'; }
  function few(p, ch) { return ch && ch.length > p.max - p.min + 1 ? ch.slice(0, p.max - p.min + 1) : ch; }   // a list of names can go on past what this model has
  function artPanel(grid, width, height, buttons, pop) {
    var e = artLayout(grid), src = panelSrc(grid, e.inf.params, setP, e.b.types), snap = S.preset.snapshot(S.snap), ctl = S.preset.controllers(), w = pop ? pop.w : window, look = lookOf(grid).worn;
    src.layout = e.lay; src.name = e.lay.key; src.title = e.inf.name; src.on = snap.missing ? e.b.enabled : !!snap.blocks[grid]; src.choices = function (i) { return e.inf.params[i].valueType === 2 ? choicesOf(e.inf.params[i]) || ['Off', 'On'] : few(e.inf.params[i], choicesOf(e.inf.params[i])); };
    src.done = function () { HIST.flush(); }; src.bpm = S.preset.tempo(S.snap); src.say = /^comp/.test(e.inf.group || '') ? window.PGComp.say : window.PGKit.say; src.noteName = function (v) { return window.PGDelay.NOTE[v - 1] || ''; };
    if (!snap.missing) src.flip = function () { HIST.flush(); edit(function () { S.preset.setBlockEnabled(grid, !src.on, S.snap); }); };
    e.inf.params.forEach(function (p, i) {
      var er = e.b.types[i] === 'float' ? expDials(grid, i, p, null) : null; if (!er) return;
      var row = document.createElement('div'); row.className = 'eqexp'; var l = document.createElement('span'); l.textContent = p.name + ' on EXP ' + ctl[grid + ':' + i].ctrl; row.appendChild(l); row.appendChild(er); src.extras.push(row);
    });
    var offer = expOffer(grid); if (offer) src.extras.push(offer);
    var art = PN.art(src, { width: width, height: height, buttons: buttons, worn: look === undefined ? e.lay.gear.look === 'worn' : !!look, where: pop ? pop.id : 'main',
      onlook: function (worn) { lookKeep(grid, 'worn', worn); }, ratio: Math.min(3, (w.devicePixelRatio || 1) * (parseFloat(w.document.documentElement.style.zoom || '1') || 1)) });
    var m = e.lay.gear.meter; if (!m || !api.meters) return art;       // a meter on the drawing: it moves with the pedal, like the compressors' needles
    var cl = window.PGComp.layout(e.inf.symbol, e.inf.params); compBoxes[grid] = { grid: grid, box: art, on: src.on, meters: 1, bands: cl ? cl.meters : 1, level: m.kind === 'level' };
    if (hooks.gainNote) art.say(hooks.gainNote(compBoxes[grid])); setTimeout(compNotes, 0); return art;
  }
  PN.artLost = function () { if (S.preset) { renderBlock(); renderEqPop(); } };
  function viewOf(grid) { return artLayout(grid) || panelOf(grid); }
  function viewPanel(grid, width, height, buttons, below, pop) { return artLayout(grid) ? artPanel(grid, width, height, buttons, pop) : eqLayout(grid) ? eqPanel(grid, width, height, buttons, below) : delayLayout(grid) ? delayPanel(grid, width, height, buttons) : cabLayout(grid) ? cabPanel(grid, width, height, buttons, pop) : kitLayout(grid) ? kitPanel(grid, width, height, buttons) : compPanel(grid, width, height, buttons); }
  // the compressors on show. The pedal reports one at a time (live.js asks which): the one picked here or in the window last used
  var compBoxes = {};
  function compShown() { return Object.keys(compBoxes).map(function (g) { return compBoxes[g]; }).filter(function (c) { var v = c.box.ownerDocument.defaultView; return c.box.isConnected && v && !v.closed; }); }
  function compPick() { var all = compShown(), at = function (g) { return all.find(function (c) { return c.grid === g; }); }; return (popLast && !popLast.lost && popLast.w.document.hasFocus() && at(popLast.grid)) || at(S.grid) || (popLast && at(popLast.grid)) || all[0] || null; }
  function compNotes() { var on = compPick(); compShown().forEach(function (c) { c.other = c !== on; if (c.other) c.box.gain(null); if (hooks.gainNote) c.box.say(hooks.gainNote(c)); }); }
  function compPanel(grid, width, height, buttons) {
    var e = compLayout(grid), src = panelSrc(grid, e.inf.params, setP, e.b.types), snap = S.preset.snapshot(S.snap), ctl = S.preset.controllers();
    src.layout = e.lay; src.on = snap.missing ? e.b.enabled : !!snap.blocks[grid]; src.choices = function (i) { return choicesOf(e.inf.params[i]); }; src.done = function () { HIST.flush(); };
    e.inf.params.forEach(function (p, i) {
      var er = e.b.types[i] === 'float' ? expDials(grid, i, p, null) : null; if (!er) return;
      var row = document.createElement('div'); row.className = 'eqexp'; var l = document.createElement('span'); l.textContent = p.name + ' on EXP ' + ctl[grid + ':' + i].ctrl; row.appendChild(l); row.appendChild(er); src.extras.push(row);
    });
    var box = PN.comp(src, { width: width, height: height, buttons: buttons, needle: !!(hooks.gained && hooks.gained()) }); compBoxes[grid] = { grid: grid, box: box, on: src.on, meters: e.lay.meters };
    if (hooks.gainNote) box.say(hooks.gainNote(compBoxes[grid])); setTimeout(compNotes, 0); return box;
  }
  function ghost(label, title, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = 'ghost small'; b.textContent = label; b.title = title; b.onclick = fn; return b; }
  S.eqKnobs = (window.localStorage && localStorage.getItem('eqKnobs')) === '1';
  S.compKnobs = (window.localStorage && localStorage.getItem('compKnobs')) === '1';
  S.delayKnobs = (window.localStorage && localStorage.getItem('delayKnobs')) === '1';
  S.cabKnobs = (window.localStorage && localStorage.getItem('cabKnobs')) === '1';
  S.kitKnobs = (window.localStorage && localStorage.getItem('kitKnobs')) === '1';
  // the plain list for this block? One never chosen for follows what was picked for its kind before views were kept for each block
  function knobsFor(v, grid) { if (v.art) return false; var w = lookOf(grid).view; return w ? w === 'list' : v.kit ? S.kitKnobs : v.cab ? S.cabKnobs : v.delay ? S.delayKnobs : v.comp ? S.compKnobs : S.eqKnobs; }

  // ---- saved EQs (eq.js has the rules): on this computer, for any block with the same EQ
  function eqSaves() { return mxLoad('savedEqs', []); }
  function eqSaveBtns(grid) {
    return [ghost('Save EQ…', 'Keep these settings on this computer under a name', function () { eqSaveDlg(this.ownerDocument, grid); }),
      ghost('Saved EQs…', 'Load, rename or delete an EQ you saved', function () { eqListDlg(this.ownerDocument, grid); })];
  }
  function eqSaveDlg(doc, grid) {
    var e = eqLayout(grid); if (!e) return;
    var body = el(doc, 'div'), name = el(doc, 'input'); name.type = 'text'; name.maxLength = 32; name.placeholder = 'My EQ'; name.setAttribute('aria-label', 'Name'); body.appendChild(name);
    mxDialog(doc, 'Save this EQ', 'Keeps the ' + e.inf.name + '\'s settings as they are in this snapshot, on this computer (not on the device).', body, 'Save EQ', function () {
      var list = window.PGEq.saveEq(eqSaves(), name.value, e.inf.symbol, e.inf.params, function (i) { return S.preset.paramIn(grid, i, S.snap); });
      if (mxKeep('savedEqs', list)) status('Saved the EQ "' + list[list.length - 1].name + '" on this computer.');
    });
    name.focus();
  }
  function eqLoad(grid, x) {
    var e = eqLayout(grid), sets = e && window.PGEq.loadEq(x, e.inf.symbol, e.inf.params);
    if (!sets) { status('"' + x.name + '" doesn\'t fit this block.', true); return; }
    HIST.group('load EQ "' + x.name + '"', function () { sets.forEach(function (s) { setP(grid, s[0], s[1], 'float'); }); dirty(true); });
    renderBlock(); renderPad(); status('Loaded the EQ "' + x.name + '" into ' + e.inf.name + '.');
  }
  function eqListDlg(doc, grid) {
    var e = eqLayout(grid); if (!e) return;
    var body = el(doc, 'div', 'eqlist'), d;
    function draw(edit) {
      body.textContent = '';
      eqSaves().filter(function (x) { return window.PGEq.fits(x, e.inf.symbol); }).forEach(function (x) {
        var row = el(doc, 'div', 'eqrow'), add = function (label, cls, fn) { var b = el(doc, 'button', cls, label); b.type = 'button'; b.onclick = fn; row.appendChild(b); };
        if (edit === x.id) {
          var inp = el(doc, 'input'); inp.type = 'text'; inp.maxLength = 32; inp.value = x.name; inp.setAttribute('aria-label', 'New name'); row.appendChild(inp);
          var keep = function () { if (inp.value.trim()) mxKeep('savedEqs', window.PGEq.renameEq(eqSaves(), x.id, inp.value)); draw(); };
          inp.onkeydown = function (k) { if (k.key === 'Enter') { k.preventDefault(); k.stopPropagation(); keep(); } else if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); draw(); } };
          add('Rename', 'ghost small', keep); add('Cancel', 'ghost small', function () { draw(); });
          body.appendChild(row); inp.focus(); inp.select(); return;
        }
        row.appendChild(el(doc, 'b', '', x.name));
        add('Load', 'ghost small', function () { d.close(); eqLoad(grid, x); });
        add('Rename', 'ghost small', function () { draw(x.id); });
        add('Delete', 'ghost small danger', function () {
          if (doc.defaultView.confirm('Delete the saved EQ "' + x.name + '"? This can\'t be undone. Presets that use it keep their sound.')) { mxKeep('savedEqs', window.PGEq.removeEq(eqSaves(), x.id)); draw(); }
        });
        body.appendChild(row);
      });
      if (!body.children.length) body.appendChild(el(doc, 'p', 'small', 'None saved for ' + e.inf.name + ' yet. Shape the EQ, then press Save EQ….'));
    }
    draw();
    d = mxDialog(doc, 'Saved EQs: ' + e.inf.name, 'Load one into this block. SNAP settings change in this snapshot only. Kept on this computer.', body, null, null);
  }

  // Effects in windows of their own, as many as you like, like pedals on a board. Each stays with its own effect: it follows it when the
  // block moves, rests when a preset doesn't have it, and comes back with one that does.
  var pops = [], popNo = 0, popLast = null;          // {w, grid, sym, name, key, held, late}
  function popList() { return (pops = pops.filter(function (p) { return !p.w.closed; })); }
  function popFor(grid) { return popList().find(function (p) { return p.grid === grid && !p.lost; }) || null; }
  function popKey() { return S.name + '|' + (S.unit ? S.unit.setlist + '/' + S.unit.slot : ''); }
  function eqTop(on) { try { localStorage.setItem('eqTop', on ? '1' : '0'); } catch (e) { /* this time only */ } popList().forEach(function (p) { if (api.padOnTop) api.padOnTop(on, p.id); var c = p.w.document.querySelector('.ontop'); if (c) c.checked = on; }); }
  function eqTopOn() { try { return localStorage.getItem('eqTop') !== '0'; } catch (e) { return true; } }
  // where it goes: where this effect's window was last time, else the first free place along the bottom of the screen
  function popSpots() { var o = mxLoad('popAt', {}); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; }
  function popSpot(sym, w, h) {
    var sc = window.screen, L = sc.availLeft || 0, T = sc.availTop || 0, R = L + sc.availWidth, B = T + sc.availHeight, G = 8, was = popSpots()[sym];
    var open = popList().map(function (p) { return [p.w.screenX, p.w.screenY, p.w.outerWidth, p.w.outerHeight]; });
    var free = function (x, y, w, h) { return !open.some(function (o) { return x < o[0] + o[2] + G && o[0] < x + w + G && y < o[1] + o[3] + G && o[1] < y + h + G; }); };
    if (Array.isArray(was) && was.length === 4 && was.every(isFinite) && was[0] >= L - 40 && was[1] >= T - 4 && was[0] + 120 < R && was[1] + 60 < B && !open.some(function (o) { return Math.abs(o[0] - was[0]) + Math.abs(o[1] - was[1]) < 30; })) return { at: was, was: true };
    w = Math.min(w, sc.availWidth); h = Math.min(h, sc.availHeight);
    for (var y = B - h; y >= T; y -= 40) for (var x = L; x + w <= R; x += 20) if (free(x, y, w, h)) return { at: [x, y, w, h] };
    var n = open.length % 8; return { at: [Math.min(R - w, L + 40 + n * 34), Math.min(B - h, T + 40 + n * 34), w, h] };
  }
  function popSize(e) {
    if (e.art) { var ag = e.lay.gear, ak = ag.w > 190 ? 2.7 : 2.5, more = e.lay.rest.length + e.lay.syncs.length; return [Math.max(more ? 520 : 340, Math.round((ag.w + 20) * ak) + 40), Math.round((ag.h + 26) * ak) + 230 + (more ? 170 : 0)]; }
    if (e.lay.face === 'bands') return [900, 640]; if (e.comp && e.lay.face === 'pedal') return [640, 300]; if (!e.kit || e.lay.kind !== 'box') return [760, 560];
    var n = e.lay.dials.length, per = e.lay.face === 'round' || n <= 5 ? n : n <= 8 ? Math.ceil(n / 2) : 4; return [Math.max(380, per * 108 + 44 + 60), 260 + 125 * Math.ceil(n / Math.max(1, per)) + (e.lay.sw.length ? 60 : 0)];
  }
  function popEq(grid) {
    var e = viewOf(grid), had = popFor(grid); if (!e) return;
    if (had) { had.w.focus(); return; }
    var z = popSize(e), spot = popSpot(e.inf.symbol, z[0], z[1]), id = 'eqpanel-' + (++popNo), a = spot.at.map(Math.round);
    var w = window.open('about:blank', id, 'left=' + a[0] + ',top=' + a[1] + ',width=' + a[2] + ',height=' + a[3]);
    if (!w) { status('The window could not open.', true); return; }
    var p = { w: w, id: id, grid: grid, sym: e.inf.symbol, name: e.inf.name, key: popKey(), small: z[0] < 600, fit: !spot.was && !!(e.art || e.kit || e.comp || e.delay || e.cab) };   // an EQ's curve takes the height it is given
    pops.push(p); popLast = p; watch(w);
    var d = w.document, left = CSS_FILES.length;
    d.title = e.inf.name; d.documentElement.dataset.theme = document.documentElement.dataset.theme || 'studio';
    CSS_FILES.forEach(function (f) { var l = d.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(f, location.href).href; l.onload = function () { drawPop(p); if (!--left && p.fit) popFit(p); }; d.head.appendChild(l); });
    d.body.className = 'eqpop' + (p.small ? ' small' : '');
    w.addEventListener('resize', function () { drawPop(p); });
    w.addEventListener('focus', function () { popLast = p; compNotes(); });
    // while a control in it is held, nothing redraws it: that would drop what you hold
    w.addEventListener('pointerdown', function () { p.held = true; }, true);
    ['pointerup', 'pointercancel', 'blur'].forEach(function (t) { w.addEventListener(t, function () { if (!p.held) return; p.held = false; if (p.late) setTimeout(function () { drawPop(p); }, 0); }, true); });
    w.addEventListener('pagehide', function () {
      PN.artDrop(p.id); if (pops.indexOf(p) < 0) return; pops.splice(pops.indexOf(p), 1); if (popLast === p) popLast = pops[pops.length - 1] || null;
      var o = popSpots(); o[p.sym] = [w.screenX, w.screenY, w.outerWidth, w.outerHeight]; mxKeep('popAt', o);
      setTimeout(function () { if (S.preset) renderBlock(); }, 0);
    });
    w.addEventListener('keydown', function (e) { if (e.key === 'Escape') w.close(); });
    if (api.padOnTop) setTimeout(function () { if (!w.closed) api.padOnTop(eqTopOn(), id); }, 100);
    renderBlock();
  }
  // a window opens as tall as what is in it
  function popFit(p, n) {
    var w = p.w; if (w.closed) return;
    if (w.outerWidth < 200 || w.outerHeight <= w.innerHeight - 1 || w.innerWidth < 200) { if ((n || 0) < 40) setTimeout(function () { popFit(p, (n || 0) + 1); }, 25); return; }   // no real size until it is on the screen
    var b = w.document.body, end = b.lastElementChild.getBoundingClientRect().bottom + w.scrollY + (parseFloat(w.getComputedStyle(b).paddingBottom) || 0), h = Math.min(window.screen.availHeight, Math.ceil(end) + w.outerHeight - w.innerHeight);
    if (Math.abs(h - w.outerHeight) < 2) return;
    var foot = w.screenY + w.outerHeight; w.resizeTo(w.outerWidth, h); w.moveTo(w.screenX, Math.max(window.screen.availTop || 0, foot - h));   // its foot stays put, so a row lines up
    if ((p.fits = (p.fits || 0) + 1) < 4) setTimeout(function () { popFit(p); }, 90);   // the picture is drawn to the window's height, so again until it settles
  }
  function popAll() { popList().slice().forEach(function (p) { p.w.close(); }); }
  // which block each window shows now
  function popFollow() {
    var key = popKey(), taken = {}, fits = function (g, p) { var e = S.preset && !taken[g] ? viewOf(g) : null; return e && e.inf.symbol === p.sym; }, rest = [];
    popList().forEach(function (p) { if (fits(p.grid, p)) { taken[p.grid] = 1; p.lost = false; p.key = key; } else rest.push(p); });
    rest.forEach(function (p) {
      var b = S.preset && S.preset.blocks().find(function (b) { return !b.empty && fits(b.grid, p); }), e;
      if (b) { p.grid = b.grid; p.key = key; p.lost = false; }
      else if (p.key === key && !taken[p.grid] && (e = viewOf(p.grid))) { p.sym = e.inf.symbol; p.name = e.inf.name; p.lost = false; }   // another model put in its place
      else p.lost = true;
      if (!p.lost) taken[p.grid] = 1;
    });
  }
  function renderEqPop() { popList().forEach(function (p) { drawPop(p); }); }
  function drawPop(p, again) {
    if (p.w.closed) return;
    if (p.held) { p.late = true; return; } p.late = false;
    var grid = p.grid, d = p.w.document, body = d.body, e = p.lost ? null : viewOf(grid), y = p.w.scrollY;
    body.textContent = '';
    var head = document.createElement('div'); head.className = 'eqhead'; d.title = p.name;
    var dock = function () { return ghost('Dock', 'Put it back in the main window', function () { p.w.close(); }); };
    if (!e) { var h0 = document.createElement('h2'), say = document.createElement('p'); h0.textContent = p.name; head.appendChild(h0); body.appendChild(head); say.className = 'hint'; say.textContent = 'Not in this preset. It comes back with a preset that has it.'; body.appendChild(say); var bar0 = document.createElement('div'); bar0.className = 'popdock'; bar0.appendChild(dock()); body.appendChild(bar0); return; }
    var h = document.createElement('h2'); h.textContent = e.inf.name; head.appendChild(h);
    var sub = document.createElement('span'); sub.className = 'hint'; sub.textContent = S.name + ' · ' + where(grid); head.appendChild(sub);
    var snap = S.preset.snapshot(S.snap), sw = document.createElement('label'); sw.className = 'switch';
    var cb = document.createElement('input'); cb.type = 'checkbox'; cb.disabled = !!snap.missing; cb.checked = snap.missing ? e.b.enabled : !!snap.blocks[grid];
    cb.onchange = function () { edit(function () { S.preset.setBlockEnabled(grid, cb.checked, S.snap); }); };
    sw.appendChild(cb); sw.appendChild(document.createTextNode(' On in ' + (snap.name || 'this snapshot'))); head.appendChild(sw);
    var tl = document.createElement('label'); tl.className = 'switch'; var tc = document.createElement('input'); tc.type = 'checkbox'; tc.className = 'ontop'; tc.checked = eqTopOn(); tc.onchange = function () { eqTop(tc.checked); };
    tl.appendChild(tc); tl.appendChild(document.createTextNode(' Always on top')); if (api.padOnTop) head.appendChild(tl);
    body.appendChild(head);
    var ur = [['btnUndo', 'undobtn', true], ['btnRedo', 'redobtn', false]].map(function (x) { var b = ghost('', '', function () { undo(x[2]); }); b.innerHTML = $(x[0]).innerHTML; b.classList.add(x[1]); return b; });
    var box = e.art || (e.kit && e.lay.kind === 'box'), w = Math.max(box ? 260 : 480, p.w.innerWidth - 28), other = e.art ? p.round || 230 : e.cab || e.kit ? 330 : e.delay ? (e.lay.taps.length ? 480 : 330) : e.comp ? (e.lay.face === 'bands' ? 440 : 300) : e.lay.graphic ? 200 : e.lay.bands.length > 3 ? 350 : 330;
    body.appendChild(viewPanel(grid, w, Math.max(170, p.w.innerHeight - other), ur.concat((e.art && !eqLayout(grid)) || e.comp || e.delay || e.cab || e.kit ? [] : eqSaveBtns(grid), dock()), undefined, p));
    if (e.art) {                                       // what is round the drawing, measured: the drawing gets the rest of the window
      var st = body.querySelector('.artstage'), zz = parseFloat(d.documentElement.style.zoom || '1') || 1, rnd = Math.ceil((body.lastElementChild.getBoundingClientRect().bottom + y + 14) / zz - st.offsetHeight);
      if (Math.abs(rnd - (p.round || 0)) > 3 && !again) { p.round = rnd; drawPop(p, true); return; }
    }
    if (y) p.w.scrollTo(0, y);
    drawUndo();
  }
  // the space for a panel changed (a resized window, or the page settling after a preset opens): draw it again at its new width
  var eqW = 0, drawnW = 0;
  if (window.ResizeObserver) {
    var fitPanel = new ResizeObserver(function (es) {
      if (!S.preset || !es.some(function (e) { return e.contentRect.width > 0; })) return;
      clearTimeout(eqW); eqW = setTimeout(function () {
        var io = S.io !== null && S.io !== undefined, w = $(io ? 'ioBody' : 'params').clientWidth;
        if (w && Math.abs(w - drawnW) > 20 && (io || (viewOf(S.grid) && !knobsFor(viewOf(S.grid), S.grid)))) renderBlock();
      }, 80);
    });
    fitPanel.observe($('params')); fitPanel.observe($('ioBody'));
  }
  window.addEventListener('panes', function () { if (S.preset) renderBlock(); });   // a panel was resized (panes.js)
  window.addEventListener('pagehide', function () { popAll(); closeGeq(); });

  // The input and output cards (POD Go). S.io: 0 the input, 11 the output, 'glob' the Global EQ view, null neither.
  function pickIo(io) { S.io = io; S.grid = null; S.route = null; render(); }
  function sendIo(grid, i, v, type) { HIST.before(); S.preset.setParam(grid, i, v, S.snap); if (hooks.param) hooks.param(grid, i, v, type); }
  function ioParams(grid) {                           // ranges and names from the user's POD Go Edit or HX Edit (io.models)
    var hx = S.preset.helix, out = S.preset.isOut(grid), fx = hx && S.preset.lay.device === 'hxfx';
    var m = L6 && L6.models && L6.models[hx ? (out ? (fx ? 'HelixFx_AppDSPFlowOutput' : 'HD2_AppDSPFlowOutput') : 'HD2_AppDSPFlow1Input') : out ? 'P34_AppDSPFlowOutput' : 'P34_AppDSPFlowInput'];
    var ps = m && (out ? ['pan', 'gain'] : ['noiseGate', 'threshold', 'decay']).map(function (id) { return m.params.find(function (p) { return p.symbolicID === id; }); });
    return ps && ps.every(Boolean) ? ps : null;
  }
  // the ends of a Helix's paths that have a card: each path's input and output, path B's while they are its own (an HX Effects' output only; not the Stomp, which is look-only)
  function hxIoOk(grid) { var d = S.preset.lay && S.preset.lay.device; return d === 'helix' || (d === 'hxfx' && grid % S.preset.lay.n === S.preset.lay.out); }
  function ioChoices(kind) { var f = L6 && L6.controls && L6.controls[kind] && L6.controls[kind].format; return Array.isArray(f) ? f : null; }
  // where a path's sound comes from or goes: a menu of HX Edit's own names
  function ioPick(grid, box) {
    var pr = S.preset, L = pr.lay, dsp = Math.floor(grid / L.n), isB = grid % L.n === L.split || grid % L.n === L.merge, split = splitB(grid), out = pr.isOut(grid), at = split ? -1 : pr.ioAt(grid).at, names = ioChoices(out ? 'output_type' : 'input_type') || [], sel = document.createElement('select');
    sel.className = 'iopick'; sel.setAttribute('aria-label', out ? 'Goes to' : 'Input from');
    if (isB) { var oa = document.createElement('option'); oa.value = -1; oa.textContent = out ? 'Path A (merge into it)' : 'Path A (split off it)'; sel.appendChild(oa); }
    names.forEach(function (n, i) { if (out && grid >= pr.lay.n && i >= 2 && i <= 4 && i !== at) return; var o = document.createElement('option'); o.value = i; o.textContent = n; sel.appendChild(o); });
    if (at >= 0 && !names[at]) { var o = document.createElement('option'); o.value = at; o.textContent = (out ? 'Output ' : 'Input ') + at; sel.appendChild(o); }
    sel.value = at; sel.onchange = function () { var v = +sel.value;
      if (v < 0) { var w = out ? 'merge' : 'split', m = S.dotWas, back = m && m.k === dsp + w && m.name === S.name && dotStops(dsp, w).indexOf(m.at) >= 0 ? m.at : out ? L.cols + 1 : 1; moveDot(dsp, w, back); return; }
      if (split) { moveDot(dsp, 'split', 0, v); return; }
      edit(function () { pr.setIoAt(grid, v); }); status('DSP ' + (Math.floor(grid / L.n) + 1) + ' path ' + (grid % L.n >= L.split ? 'B' : 'A') + (out ? ' goes to ' : ' comes from ') + (names[v] || v) + '.'); };
    box.appendChild(sel);
  }
  function renderIo() {
    var card = $('ioCard'), box = $('ioBody'), pr = S.preset, grid = S.io, add = function (par, tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; par.appendChild(e); return e; };
    card.hidden = false; box.textContent = ''; box.className = 'iobody'; drawnW = box.clientWidth;
    if (grid === 'glob') { globalEq(box); return; }
    var isOut = pr.isOut(grid), floor = pr.helix && pr.lay.device === 'helix';
    $('ioCat').textContent = floor ? 'DSP ' + (Math.floor(grid / pr.lay.n) + 1) + ' \u00b7 path ' + (grid % pr.lay.n >= pr.lay.split ? 'B' : 'A') : 'Signal flow'; $('ioName').textContent = isOut ? 'Output' : 'Input';
    var ps = ioParams(grid);
    if (!ps) { add(box, 'p', 'hint', 'These settings need ' + (pr.helix ? 'HX Edit' : 'POD Go Edit') + '\'s model data on this computer.'); return; }
    var io = pr.helix ? { source: splitB(grid) ? 0 : pr.ioAt(grid).at } : pr.io(), src = panelSrc(grid, ps, sendIo), left = add(box, 'div', 'iosub'), right = add(box, 'div', 'iosub wide');
    if (isOut) {
      add(left, 'h3', '', 'Goes to');
      if (floor) { ioPick(grid, left); add(left, 'p', 'hint', (grid < pr.lay.n ? 'Path 2A, 2B and 2A+B go on into DSP 2. ' : '') + 'Saved in the preset, the same in every snapshot.');
        if (grid % pr.lay.n === pr.lay.merge) add(left, 'div', 'eqbar').append(removeB(Math.floor(grid / pr.lay.n))); }
      else { add(left, 'p', 'iodest', 'Main Out'); add(left, 'p', 'hint', pr.helix ? 'Level and pan are saved in the preset.' : 'The only choice on a POD Go. Level and pan are saved in the preset.'); }
      add(right, 'h3', '', 'Level and pan');
      right.appendChild(src.row(1)); right.appendChild(src.row(0));
      var acts = add(right, 'div', 'eqbar');
      acts.appendChild(ghost('Reset', 'Level 0 dB, pan in the center', function () { src.set(1, ps[1].default); src.set(0, ps[0].default); src.redraw(); }));
      return;
    }
    add(left, 'h3', '', 'Input from');
    if (floor) {
      ioPick(grid, left);
      add(left, 'p', 'hint', 'Saved in the preset, the same in every snapshot.' + (grid >= pr.lay.n && !splitB(grid) ? ' Leave it on None when DSP 1 feeds this path.' : ''));
      if (grid % pr.lay.n === pr.lay.split) add(left, 'div', 'eqbar').append(removeB(Math.floor(grid / pr.lay.n)));
      if (!io.source) { add(right, 'h3', '', 'Noise gate'); add(right, 'p', 'hint', splitB(grid) ? 'Path B takes its sound from path A at the split. Pick an input on the left to give it its own.' : 'This path has no input of its own, so there is no gate to set.'); return; }
    } else {
    var seg = add(left, 'div', 'ioseg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Input from');
    ['1', '4', '2', '3'].concat(P.SOURCES[io.source] ? [] : [String(io.source)]).forEach(function (k) {
      var on = +k === io.source, sb = ghost(P.SOURCES[k] || 'Source ' + k, '', function () { if (!on) edit(function () { pr.setSource(+k); }); });
      sb.classList.toggle('on', on); sb.setAttribute('aria-pressed', String(on)); seg.appendChild(sb);
    });
    add(left, 'p', 'hint', 'The Wireless choices are for a POD Go Wireless. Saved in the preset, the same in every snapshot.');
    }
    var hd = add(right, 'div', 'iohead'); add(hd, 'h3', '', 'Noise gate');
    var lab = add(hd, 'label', 'switch'), cb = add(lab, 'input'); cb.type = 'checkbox'; cb.checked = src.get(0); add(lab, 'span', '', 'On in ' + (pr.snapshot(S.snap).name || 'this snapshot'));
    var chip = src.chip(0); if (chip) hd.appendChild(chip); else lab.lastChild.textContent = 'On';
    cb.onchange = function () { src.set(0, cb.checked); src.redraw(); };
    var pic = PN.gate(src, right.clientWidth - 26, function (v) { rt.show(v); });
    right.appendChild(pic);
    var rt = src.row(1, pic.upd), rd = src.row(2, pic.upd); right.appendChild(rt); right.appendChild(rd);
  }
  // Global EQ (POD Go, Helix): what the connected pedal has. S.geq: {on, vals} as live.js read it, {error}, or null while reading.
  // S.geqWas: how it was when first read on this connection (Put back). It's the pedal's, not the preset's: no undo, no Edited.
  var geqPick = {};
  function geqRow(i, g, put) {                      // the Level under the curve, as a block's
    var p = EQ.GLOBAL_HX[i], row = document.createElement('div'), lab = document.createElement('label'), val = document.createElement('span'); row.className = 'prm knobrow';
    lab.textContent = p.name; val.className = 'val'; val.textContent = fmt(p, g.vals[i]);
    row.dial = knob(p.min, p.max, g.vals[i], 0, null, function (x) { put(i, x); val.textContent = fmt(p, x); }, function () {}, function () { return p.default; });
    row.appendChild(row.dial); row.appendChild(lab); row.appendChild(val); return row;
  }
  // It opens in a window of its own, so it stays in view while you work; Dock puts it in the main window, and it opens there from then on.
  var geqWin = null;
  function geqOpen() { return !!(geqWin && !geqWin.closed); }
  function geqStored(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function geqStore(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* this time only */ } }
  function openGeq() {
    if (geqStored('geqDock') === '1' || !popGeq()) { S.io = 'glob'; S.grid = null; S.route = null; render(); }
  }
  function closeGeq() { if (geqOpen()) geqWin.close(); geqWin = null; }
  function dockGeq(dock) {                          // from its window into the main one, or out again
    geqStore('geqDock', dock ? '1' : '0');
    if (dock) { closeGeq(); S.io = 'glob'; S.grid = null; S.route = null; render(); }
    else if (popGeq()) { if (S.io === 'glob') S.io = null; render(); }
  }
  function drawGeq() { if (S.io === 'glob') renderBlock(); if (geqOpen()) renderGeqPop(); }
  function popGeq() {
    if (geqOpen()) { geqWin.focus(); renderGeqPop(); return true; }
    var w = window.open('about:blank', 'geqpanel'); if (!w) return false;
    geqWin = w; watch(w);
    var d = w.document;
    d.title = 'Global EQ'; d.documentElement.dataset.theme = document.documentElement.dataset.theme || 'studio';
    CSS_FILES.forEach(function (f) { var l = d.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(f, location.href).href; l.onload = renderGeqPop; d.head.appendChild(l); });
    d.body.className = 'eqpop';
    w.addEventListener('resize', renderGeqPop);
    w.addEventListener('pagehide', function () { if (geqWin === w) geqWin = null; });
    w.addEventListener('keydown', function (e) { if (e.key === 'Escape') w.close(); });
    if (api.padOnTop) setTimeout(function () { api.padOnTop(geqStored('geqTop') !== '0', 'geqpanel'); }, 100);
    renderGeqPop(); return true;
  }
  function renderGeqPop() {
    if (!geqOpen()) return;
    var de = geqWin.document.documentElement; drawGeqPop(geqWin.innerWidth);
    if (de.clientWidth < geqWin.innerWidth) drawGeqPop(de.clientWidth);     // too low for all of it: leave room for the scroll bar
  }
  function drawGeqPop(room) {
    var body = geqWin.document.body, y = body.scrollTop || geqWin.scrollY, head = document.createElement('div'), h = document.createElement('h2'), sub = document.createElement('span'), box = document.createElement('div');
    body.textContent = ''; head.className = 'eqhead'; h.textContent = geqTitle(); sub.className = 'hint'; head.appendChild(h); head.appendChild(sub);
    if (api.padOnTop) {
      var tl = document.createElement('label'), tc = document.createElement('input'); tl.className = 'switch'; tc.type = 'checkbox'; tc.checked = geqStored('geqTop') !== '0';
      tc.onchange = function () { geqStore('geqTop', tc.checked ? '1' : '0'); api.padOnTop(tc.checked, 'geqpanel'); };
      tl.appendChild(tc); tl.appendChild(document.createTextNode(' Always on top')); head.appendChild(tl);
    }
    body.appendChild(head); body.appendChild(box);
    globalEq(box, { width: Math.max(480, room - 28), height: Math.max(170, geqWin.innerHeight - (S.geq && S.geq.vals && S.geq.vals.length > 11 ? 440 : 370)) });
    if (y) geqWin.scrollTo(0, y);
  }
  function geqTitle() { var g = S.geq; return 'Global EQ' + (g && g.vals ? g.on ? ': on' : ': off' : ''); }
  function globalEq(box, pop) {
    var g = S.geq, dev = hooks.devName ? hooks.devName() : 'device', say = function (cls, t) { var e = document.createElement('p'); e.className = cls; e.textContent = t; box.appendChild(e); };
    if (!pop) { $('ioCat').textContent = 'Device setting'; $('ioName').textContent = geqTitle(); }
    box.className = 'iobody one';
    say('ioWarn', 'Changes the sound of every preset. Kept on the ' + dev + ', not in the preset.');
    if (!g || g.error) {
      say('hint', g ? 'Couldn\'t read it: ' + g.error : 'Reading it from the ' + dev + '…');
      if (g) box.appendChild(ghost('Try again', '', function () { hooks.globalEqRead(); }));
      return;
    }
    var put = function (i, v) { if (v === g.vals[i]) return; g.vals[i] = v; hooks.globalEqSet(i, v); };
    var turn = function (on) { if (on === g.on) return; g.on = on; hooks.globalEqSet('on', on); };
    var lab = document.createElement('label'), cb = document.createElement('input'), tx = document.createElement('span');
    lab.className = 'switch geqon'; cb.type = 'checkbox'; cb.checked = g.on; cb.id = 'geqOn'; tx.textContent = 'Global EQ on'; lab.appendChild(cb); lab.appendChild(tx); var top = document.createElement('div'); top.className = 'geqtop'; top.appendChild(lab); box.appendChild(top);
    cb.onchange = function () { turn(cb.checked); drawGeq(); };
    var hx = g.vals.length > 11;                      // a Helix: which outputs it works on, and a level
    if (hx) {
      var ap = document.createElement('label'), as = document.createElement('select'); ap.className = 'geqto'; ap.appendChild(document.createTextNode('Works on')); as.id = 'geqTo';
      [[3, '1/4" and XLR outputs'], [1, '1/4" outputs only'], [2, 'XLR outputs only']].forEach(function (x) { var o = document.createElement('option'); o.value = x[0]; o.textContent = x[1]; as.appendChild(o); });
      as.value = g.vals[12]; as.onchange = function () { put(12, +as.value); }; ap.appendChild(as); top.appendChild(ap);
    }
    var back = ghost('Put back', 'Back to how it was when you connected', function () { S.geqWas.vals.forEach(function (v, i) { put(i, v); }); turn(S.geqWas.on); drawGeq(); }), move = pop ? ghost('Dock', 'Put it in the main window. It opens there from then on', function () { dockGeq(true); })
      : ghost('Pop out', 'Open it in a window of its own that you can resize and place anywhere', function () { dockGeq(false); });
    box.appendChild(PN.eq({ params: hx ? EQ.GLOBAL_HX : EQ.GLOBAL, layout: EQ.globalLayout(hx), row: function (i) { return geqRow(i, g, put); }, state: geqPick, extras: [], on: g.on, get: function (i) { return g.vals[i]; }, set: put, done: function () {}, redraw: drawGeq },
      { width: pop ? pop.width : box.clientWidth, height: pop ? pop.height : 250, buttons: (S.geqWas ? [back] : []).concat(move) }));
  }

  // A dial for one number: drag up/down (Shift: fine), wheel or arrow keys; double-click types a value.
  // onInput(x) on every move, onDone() when a gesture ends. step 0: continuous (1/200 of the range per notch).
  // Settings > Controls picks its look: a slider, or a realistic knob (knob3d.js). flat: always a slider.
  function knob(min, max, v, step, colour, onInput, onDone, def, flat) {
    var el = document.createElement('div'); el.className = 'knob'; el.tabIndex = 0;
    el.setAttribute('role', 'slider'); el.setAttribute('aria-valuemin', min); el.setAttribute('aria-valuemax', max);
    if (colour) el.style.setProperty('--kc', colour);
    var slide = flat || !KNOBS, dial, turn, span = max - min || 1, cur = v, notch = step || span / 200;
    if (slide) {
      dial = document.createElement('div'); dial.className = 'dial'; dial.appendChild(document.createElement('i')); el.appendChild(dial);
      el.classList.add('slide'); el.setAttribute('aria-orientation', 'horizontal');
    } else {                                         // its ring starts at 0 for a setting that goes both ways
      el.classList.add('turn'); el.title = 'Drag up or down, Shift for fine steps. Double-click to type a value.';
      turn = window.CompanionKnob.build(el, min < 0 && max > 0 && max / -min > 0.3 && min > -60 ? -min / span : 0);
    }
    function show() { var f = Math.max(0, Math.min(1, (cur - min) / span)); el.style.setProperty('--v', f); el.setAttribute('aria-valuenow', cur); if (turn) turn(f); }
    function set(x) {
      x = Math.max(min, Math.min(max, x));
      if (step) x = min + Math.round((x - min) / step) * step;
      if (x === cur) return;
      cur = x; show(); onInput(x);
    }
    show();
    el.show = function (x) { cur = Math.max(min, Math.min(max, x)); show(); };   // a value set elsewhere (no onInput)
    el.onpointerdown = function (e) {
      if (e.button !== 0) return;
      e.preventDefault(); el.focus(); el.setPointerCapture(e.pointerId);
      var y0 = e.clientY, v0 = cur;
      if (slide) {                                   // click on the track jumps there; drag sideways (shift: fine)
        var rc = dial.getBoundingClientRect(), w = rc.width || 1, x0 = e.clientX;
        if (!e.target.closest('i')) { v0 = min + Math.max(0, Math.min(1, (e.clientX - rc.left) / w)) * span; set(v0); }
        el.onpointermove = function (m) { set(v0 + (m.clientX - x0) / w * span * (m.shiftKey ? 0.2 : 1)); };
      } else
      el.onpointermove = function (m) { set(v0 + (y0 - m.clientY) / (m.shiftKey ? 800 : 160) * span); };
      el.onpointerup = el.onpointercancel = function () { el.onpointermove = el.onpointerup = el.onpointercancel = null; onDone(); };
    };
    var wheelT = null;
    el.onwheel = function (e) { e.preventDefault(); set(cur - Math.sign(e.deltaY) * notch * (e.shiftKey ? 1 : 4)); clearTimeout(wheelT); wheelT = setTimeout(onDone, 300); };
    el.onkeydown = function (e) {
      var d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
      if (d) { e.preventDefault(); set(cur + d * notch * (e.shiftKey ? 1 : 4)); onDone(); }
      if (e.key === 'Home') { set(min); onDone(); } if (e.key === 'End') { set(max); onDone(); }
    };
    el.ondblclick = function () {                    // type a value (in the stored units, as the unit has them)
      if (el.querySelector('input')) return;
      var d = def && def(), inp = document.createElement('input');
      inp.type = 'number'; inp.className = 'kedit'; inp.value = String(+cur.toFixed(4)); inp.step = 'any';
      inp.title = min + ' to ' + max + (d !== undefined ? ', default ' + d : '') + '. Enter sets it, Esc cancels.';
      var close = function (ok) { if (!inp.parentNode) return; if (ok && inp.value.trim() !== '' && isFinite(+inp.value)) { set(+inp.value); onDone(); } inp.remove(); el.focus(); };
      inp.onkeydown = function (e) { e.stopPropagation(); if (e.key === 'Enter') close(true); if (e.key === 'Escape') close(false); };
      inp.onblur = function () { close(true); };
      inp.onpointerdown = function (e) { e.stopPropagation(); };
      el.appendChild(inp); inp.focus(); inp.select();
    };
    return el;
  }

  // ---- changing blocks: the model list comes from the user's POD Go Edit (blocks.js)
  var CAT = null, CATBY = {}, CATDEV = null;
  function catalogue() {
    if (!CAT && L6 && L6.sym && L6.sym.length) {
      CAT = window.PGBlocks.build(L6, isHx() ? S.preset.firmware() : 0, isStomp() ? 'stomp' : isFx() ? 'hxfx' : null); CATBY = {};
      // HX Effects modded firmware: its cabs sit in EQ and the unit stores them as plain effect blocks (kind 1) with
      // their five values and no @mic on the end (read back from a cab added on the unit, 2026-12-20). Amps store as
      // on the Helix (kind 17).
      if (isFx()) CAT = CAT.map(function (d) {
        // NAM in Xenomorph Fuzz Mono's place (tag bit 1): its own DSP cost (tools/effects.py Table 1: 2275) and knob defaults
        if (d.model === NAM_HX.model && fxMods() & FX_NAM && d.values.length === NAM_HX.params.length)   // (an HX Stomp's further down)
          return Object.assign({}, d, { cost: 2275, values: NAM_HX.params.map(function (p, i) { return d.types[i] === 'int' ? Math.round(p.default) : p.default; }) });
        if (d.group !== 'cab' || d.kind !== 15) return d;
        var n = d.values.length - (d.tail || 0);
        return Object.assign({}, d, { kind: 1, tail: 0, values: d.values.slice(0, n), types: d.types.slice(0, n) });
      });
      CAT.forEach(function (d) { CATBY[d.model] = d; });   // every model, so any block in a preset is named
      if (isHx() && !isFx()) {                             // dual cabs: a legacy one is the same model as the single, so that one keeps its place here
        var du = window.PGBlocks.duals(L6, S.preset.firmware(), isStomp() ? 'stomp' : null); du.forEach(function (d) { if (!CATBY[d.model]) CATBY[d.model] = d; }); CAT = CAT.concat(du);
      }
      // HX Effects: stock has no amps, preamps or cabs. Our modded firmware (build tag) adds 110 amps (all but Cali 400
      // Ch1, which the firmware has on its own preset id), the 41 classic cabs and, with bit 8, the 112 preamps;
      // never mic-IR cabs or amp+cab blocks. A d972f07 image may hold preamps too, but its tag can't say so.
      if (isFx()) {
        var mods = fxMods();
        CAT = CAT.filter(function (d) {
          if (d.group === 'amp') return !!(mods & FX_AMPS) && d.symbol !== 'HD2_AmpCali400Ch1';
          if (d.group === 'preamp') return !!(mods & FX_PRE);
          if (d.group === 'cab') return !!(mods & FX_CABS);
          return !/^(amp|preamp|cab)/.test(d.group || '');
        });
      }
    }
    return CAT || [];
  }
  // The HX Effects holds less than HX Edit's 100% of block load: 75%, from its firmware (blocks.js FX_ROOM). It agrees with
  // the unit: on 23A 74.96% saved and played, and it had no room for a 3.32% Simple Delay on top (2026-12-20).
  var FX_DSP_CAP = window.PGBlocks.FX_ROOM / 100;
  function dspCap() { return isFx() ? FX_DSP_CAP : 100; }
  // which models the chain has: a figure read from the unit counts only for the chain it was read with
  function chainKey() { return S.preset ? S.preset.blocks().map(function (b) { return b.empty ? '' : b.model + '/' + b.values.length; }).join() : ''; }
  function dspSeen(total, chain) { S.dspSeen = { total: total, chain: chain }; if (S.preset) renderDsp(); }
  // a model's cost in the lists, on the same scale as the DSP bar
  function costText(d) { return (isHx() ? d.cost / dspCap() : window.PGBlocks.share(d.cost)).toFixed(1) + '%'; }
  // The DSP, two ways (the switch by the snapshots): 'blocks', a bar cut up by block under the snapshots; 'flow', a figure at the
  // signal flow: in the first box of each DSP's row on a Helix and an HX Effects, in the flow's heading on a POD Go
  var DSPVIEW = 'flow';                             // always at startup (owner, 2026-12-26)
  function setDspView(v) { DSPVIEW = v; if (S.preset) renderDsp(); }
  $('dspBlocks').onclick = function () { setDspView('blocks'); }; $('dspFlow').onclick = function () { setDspView('flow'); };
  // [{pc, about, title, segs: [{grid, name, pc, colour}]}], one a DSP; null when the models' loads aren't known
  function dspUse() {
    var pr = S.preset, bl = pr.blocks().filter(function (b) { return !b.empty; }), hx = isHx();
    if (!CAT || (hx && !CAT.length)) return null;
    var seg = function (b, pc) { var inf = infoB(b); return { grid: b.grid, name: inf.name, pc: pc, colour: groupOf(b, inf)[1] || '#8b919c' }; };
    if (hx) {
      var per = window.PGBlocks.usageHx(pr.blocks(), CATBY, pr.lay.n);
      var own = isFx() && S.dspSeen && S.dspSeen.chain === chainKey() ? window.PGBlocks.fxShare(S.dspSeen.total) : null;   // the HX Effects' own figure
      return per.slice(0, pr.lay.dsps).map(function (x, d) {
        var sum = x / dspCap() * 100, k = own !== null && sum > 0 ? own / sum : 1;
        return { pc: own !== null ? own : sum, about: !isFx(), title: own !== null ? 'The HX Effects\' own figure for the preset it is playing'
          : isFx() ? 'Worked out from what each block costs in the HX Effects\' firmware' : 'The blocks\' own DSP loads from HX Edit; the unit adds a little of its own',
          segs: bl.filter(function (b) { return Math.floor(b.grid / pr.lay.n) === d && CATBY[b.model]; }).map(function (b) { return seg(b, window.PGBlocks.costOf(b, CATBY) / dspCap() * k); }) };
      });
    }
    var u = window.PGBlocks.usage(pr.blocks(), CATBY), seen = S.dspSeen && S.dspSeen.chain === chainKey() ? S.dspSeen.total : null;
    var sum = window.PGBlocks.share(u.cost), pc = seen === null ? sum : window.PGBlocks.unitShare(seen), k = sum > 0 ? pc / sum : 1;   // the blocks' parts fill the figure shown
    return [{ pc: pc, about: seen === null, fx: u.fx + ' of ' + window.PGBlocks.MAX_FX + ' effects',
      title: seen === null ? 'Worked out from what each block costs in the POD Go\'s firmware' : 'The POD Go\'s own figure for the preset it is playing',
      segs: bl.map(function (b) { return seg(b, window.PGBlocks.share(window.PGBlocks.usage([b], CATBY).cost) * k); }) }];
  }
  function dspPick(grid) { S.grid = grid; S.route = null; S.io = null; render(); }
  function renderDsp() {
    catalogue();
    var use = dspUse(), rows = $('dspRows'), head = $('dspHead'), flow = DSPVIEW === 'flow', pr = S.preset, mk = function (par, tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; par.appendChild(e); return e; };
    $('dspSwitch').hidden = !use; rows.hidden = !use || flow; head.hidden = true; rows.innerHTML = head.innerHTML = '';
    document.querySelectorAll('#chain .lanedsp').forEach(function (e) { e.remove(); });
    $('dspBlocks').setAttribute('aria-pressed', String(!flow)); $('dspFlow').setAttribute('aria-pressed', String(flow));
    if (!use) return;
    use.forEach(function (d, i) {
      var label = use.length > 1 ? 'DSP ' + (i + 1) : 'DSP', num = d.about ? Math.round(d.pc) + '%' : d.pc.toFixed(1) + '%', hot = d.pc >= 90;
      var tip = label + (d.about ? ' about ' : ' ') + num + ' used' + (d.fx ? ', ' + d.fx : '') + '. ' + d.title + '. 100% is full.';
      var meter = function (par) { var m = mk(par, 'span', 'dspmeter' + (hot ? ' hot' : '')), b = mk(m, 'i'); b.style.width = Math.max(0, Math.min(100, d.pc)) + '%'; return m; };
      var lane = flow && pr.helix ? document.querySelector('#chain .hxdsp[data-dsp="' + i + '"] .blk.lane') : null;
      if (flow && use.length > 1 && !lane) return;
      if (lane) {
        var l = mk(lane, 'span', 'lanedsp' + (hot ? ' hot' : '')); mk(l, 'b', '', Math.round(d.pc) + '%'); meter(l); l.title = tip; return;
      }
      if (flow) { head.hidden = false; head.title = tip; mk(head, 'span', '', label); meter(head); mk(head, 'b', hot ? 'hot' : '', num); if (d.fx) mk(head, 'span', '', d.fx); return; }
      var r = mk(rows, 'div', 'dsprow'); r.title = tip;
      mk(r, 'span', 'dl', label);
      var bar = mk(r, 'div', 'dspbar'), scale = d.pc > 100 ? 100 / d.pc : 1;
      d.segs.forEach(function (s) {
        if (!(s.pc > 0)) return;
        var b = mk(bar, 'button', 'dspseg' + (s.grid === S.grid ? ' sel' : ''), s.pc >= 7 ? s.name : ''); b.type = 'button'; b.dataset.seg = s.grid;
        b.style.width = s.pc * scale + '%'; b.style.setProperty('--catc', s.colour);
        b.title = s.name + ' · ' + (s.pc < 10 ? s.pc.toFixed(1) : Math.round(s.pc)) + '%'; b.setAttribute('aria-label', s.name + ', ' + Math.round(s.pc) + '% of ' + label);
        b.onclick = function () { dspPick(s.grid); };
      });
      var free = 100 - d.pc;
      mk(r, 'span', 'df' + (hot ? ' hot' : ''), free < 0 ? Math.round(-free) + '% over' : (d.about ? Math.round(free) : free.toFixed(1)) + '% free');
      if (d.fx) mk(r, 'span', 'dx', d.fx);
    });
  }
  function namDefaults(def) {               // NAM: start from our template's settings, not Elektrik's
    if (isFx()) {                            // HX Effects: NAM's own defaults (tools/effects.py), not Xenomorph's
      if (def.values.length !== NAM_HX.params.length) return def;
      return Object.assign({}, def, { values: NAM_HX.params.map(function (p, i) { return def.types && def.types[i] === 'int' ? Math.round(p.default) : p.default; }) });
    }
    var t = (templates || []).find(function (x) { return /NAM Blank/.test(x.name); }) || (templates || [])[0];
    if (!t) return def;
    try {
      var w = C.unpackPlain(t.bytes), pr = P.open(C.bytesOf(w.blob));
      var nb = pr.blocks().find(function (x) { return isNamM(x.model); });
      if (nb && nb.values.length === def.values.length) return Object.assign({}, def, { values: nb.values, types: nb.types });
    } catch (e) { /* the stock defaults, then */ }
    return def;
  }
  function blockChanged(what) {
    panelMem = {};                                  // blocks moved or changed: which dot was picked no longer fits
    dirty(true); HIST.flush();
    render();
    status(what + (hooks.blocks ? '' : ' Save to keep it.'));
    if (hooks.blocks) hooks.blocks(what);
  }
  function moveBlock(from, to) {
    if (!from || from === to || !S.preset.isSlot(to)) return;
    var b = S.preset.block(from), name = infoB(b).name, pos;
    if (isHx() && Math.floor(from / S.preset.lay.n) !== Math.floor(to / S.preset.lay.n) && CATBY && CATBY[b.model]) {   // the other DSP must have room
      var why = window.PGBlocks.checkHx(S.preset.blocks().filter(function (x) { return x.grid !== from; }), to, { model: b.model, cab: b.cab }, CATBY, S.preset.lay.n, dspCap());
      if (why) { status('Can\'t move ' + name + ' there. ' + why, true); return; }
    }
    var was = isHx() ? dsps().map(function (d) { return S.preset.splitInfo(d).used; }) : null;
    try { pos = S.preset.moveBlock(from, to); }
    catch (e) { status('Can\'t move ' + name + ' there: ' + e.message + '.', true); return; }
    if (S.grid !== null && pos[S.grid]) S.grid = pos[S.grid];
    popList().forEach(function (p) { if (!p.lost && pos[p.grid]) p.grid = pos[p.grid]; });
    var note = '';
    if (was) dsps().forEach(function (d) {
      var now = S.preset.splitInfo(d).used;
      if (now && !was[d]) note += ' Path B started on DSP ' + (d + 1) + ' (split before column ' + S.preset.splitInfo(d).split + ', merge at the end).';
      if (!now && was[d]) note += ' Path B on DSP ' + (d + 1) + ' had no blocks left, so it ended (as on the Helix).';
    });
    blockChanged('Moved ' + name + ' to ' + (isHx() ? where(to) : 'position ' + to) + '.' + note);
  }
  // Alt and an arrow key on the chain: the selected block goes one place that way (HX Effects: past a position path A or B has taken)
  function moveStep(d) {
    var pr = S.preset, g = S.grid, to = null; if (!pr || g === null || pr.block(g).empty) return;
    if (isHx()) { var r = pr.pathRange(g), c = pr.col(g); for (var k = c + d; r.cols && k >= r.cols[0] && k <= r.cols[1]; k += d) if (!pr.shareWhy(g, g + k - c)) { to = g + k - c; break; } }
    else if (g + d >= 1 && g + d <= 10) to = g + d;
    if (to === null) return;
    moveBlock(g, to); var t = document.querySelector('#chain .blk.sel'); if (t) t.focus({ preventScroll: true });
  }
  $('chain').addEventListener('keydown', function (e) { if (!e.altKey || e.metaKey || e.ctrlKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return; e.preventDefault(); moveStep(e.key === 'ArrowLeft' ? -1 : 1); });
  function putModel(grid, def) {
    var old = S.preset.block(grid);
    if (isNamM(def.model)) def = namDefaults(def);
    if (isIrB(def) && !def.uuid) {            // a new IR block starts on the unit's first IR (changed in the block card)
      var ir0 = (S.irList || []).slice().sort(function (x, y) { return x.slot - y.slot; })[0];
      var keep = isIrB(old) && old.uuid;
      if (!ir0 && !keep) { status('An IR block needs one of the unit\'s IRs: connect it first.', true); return; }
      def = Object.assign({}, def, keep ? { uuid: old.uuid, values: [old.values[0]].concat(def.values.slice(1)) }
                                         : { uuid: irMd5(ir0), values: [ir0.slot + 1].concat(def.values.slice(1)) });
    }
    S.preset.setBlock(grid, def); delete halfOf[grid + ':' + def.model];
    var sw = S.preset.footswitches().filter(function (x) { return x.grid === grid && x.type === 'block'; })[0];
    if (sw) {                                      // the switch follows the new model: its name (unless renamed) and colour
      S.preset.setFootswitchField(grid, 'name', infoD(def).name);
      S.preset.setFootswitchField(grid, 'led', ledFor(S.preset.block(grid)));   // same colours on the Helix (read 2026-12-19)
    }
    var pedal = old.empty ? pedalUp(grid, def) : '';
    S.grid = grid;
    blockChanged((old.empty ? 'Added ' : 'Changed ' + where(grid) + ' to ') + infoD(def).name + (old.empty ? ' at ' + where(grid) : '') + '.' + pedal);
  }
  // A wah or volume pedal added to an empty block is set up as the POD Go's own presets have it (factory 01A): the
  // wah's Position on EXP 1, the volume pedal's on EXP 2, heel 0 and toe 100%, both on the pedal's toe switch; a wah
  // joining a volume pedal on the toe switch starts off, so the toe switch swaps between them. A pedal another block
  // already uses is left alone.
  function pedalUp(grid, def) {
    var inf = infoD(def), pr = S.preset;
    var ctrl = inf.group === 'wah' ? 1 : inf.group === 'volumepan' && /vol/i.test(inf.name) && !/pan/i.test(inf.name) ? 2 : 0;
    if (!ctrl) return '';
    var param = -1;
    inf.params.forEach(function (p, i) { if (param < 0 && /^(position|pedal)$/i.test(p.name || '') && def.types[i] === 'float') param = i; });
    if (param < 0) return '';
    var ctls = pr.controllers(), taken = Object.keys(ctls).some(function (k) { return ctls[k].ctrl === ctrl; });
    var said = [];
    if (!taken) {
      try { if (pr.addPedal(grid, ctrl, param)) said.push('Position on EXP ' + ctrl); } catch (e) { return ' (' + e.message + ')'; }
    }
    if (isHx()) return said.length ? ' ' + inf.name + ': ' + said.join(', ') + '.' : '';   // the Helix family: the pedal only, the toe switch as it was
    var toe = pr.footswitches().filter(function (x) { return x.fs === 8 && x.type === 'block' && x.grid !== grid; });
    var onSwitch = pr.footswitches().some(function (x) { return x.grid === grid && x.type === 'block'; });
    if (!onSwitch) {
      var off = ctrl === 1 && toe.some(function (x) { var b = pr.block(x.grid); return !b.empty && infoB(b).group === 'volumepan'; });
      if (off) { pr.setEnabledAll(grid, false); pr.setBlockEnabled(grid, false); }   // before the switch entry and LED, which follow it
      pr.setFootswitch(grid, 8, { name: inf.name, led: ledFor(pr.block(grid)) });
      said.push('on the toe switch');
      if (off) said.push('off until you press it (the toe switch swaps it with the volume pedal)');
    }
    return said.length ? ' ' + inf.name + ': ' + said.join(', ') + '.' : '';
  }
  // UIv2: the × in a tile's top-left corner removes that block (same question and undo as Remove), every device
  function xBtn(grid, name) {
    var x = document.createElement('button'); x.type = 'button'; x.className = 'xrm'; x.textContent = '×';
    x.title = 'Remove ' + name; x.setAttribute('aria-label', 'Remove ' + name); x.draggable = false;
    x.onpointerdown = function (e) { e.stopPropagation(); };
    x.onclick = function (e) { e.stopPropagation(); removeBlock(grid); };
    return x;
  }
  function removeBlock(grid) {
    var b = S.preset.block(grid);
    if (b.empty) return;
    var name = infoB(b).name;
    if (!window.confirm('Remove ' + name + ' from ' + where(grid) + '? Its settings, snapshot values and pedal assignments go with it.')) return;
    var dsp = isHx() ? Math.floor(grid / S.preset.lay.n) : 0, wasB = isHx() && S.preset.splitInfo(dsp).used;
    S.preset.clearBlock(grid);
    var next = S.preset.blocks().find(function (x) { return !x.empty; });
    S.grid = next ? next.grid : null;
    var ended = wasB && !S.preset.splitInfo(dsp).used ? ' Path B had no blocks left, so it ended (as on the unit).' : '';
    blockChanged('Removed ' + name + ' from ' + where(grid) + '.' + ended);
  }
  // amps and cabs on the modded HX Effects: listed, not added from here until a unit-made one has been read back
  // (how the unit stores them is not known yet: notes/COMPANION-HX-PLAN.md)
  var FX_AMP_MAX = 3;            // the modded HX Effects firmware takes up to three amps and preamps (together) in a preset
  // an IR list entry's MD5 (key 104, NUL-padded): the ID an IR block stores in key 27
  function irMd5(x) { return String(x.md5 || '').toLowerCase().replace(/[^0-9a-f]/g, ''); }
  // an IR block (or catalogue entry): kind 19 on the Helix family; on the POD Go kind 15 (as a cab) with the IR's MD5
  function isIrB(b) { return !!(b && !b.empty && (b.ir || b.kind === 19 || b.uuid)); }
  function fxAmpLimit(grid, d) {   // HX Effects: a fourth amp (not counting the block being changed) won't go in
    if (isIrB(d) && !(S.irList && S.irList.length)) return 'An IR block plays one of the unit\'s own IRs: connect your unit (with IRs on it) first';
    if (!isFx()) return null;
    if (S.preset.taken(grid)) return 'That position is in use on the other path';
    var lim = window.PGBlocks.limitFx(S.preset.blocks(), grid, d, CATBY); if (lim) return lim;
    var ampish = function (g) { return g === 'amp' || g === 'preamp'; };
    if (!ampish(d.group)) return null;
    var n = S.preset.blocks().filter(function (b) { return !b.empty && b.grid !== grid && ampish((CATBY[b.model] || {}).group); }).length;
    return n >= FX_AMP_MAX ? 'The HX Effects takes up to ' + FX_AMP_MAX + ' amps and preamps in a preset' : null;
  }
  var PICK_GROUPS = [['All', null], ['Amps', ['amp']], ['Preamps', ['preamp']], ['Cabs', ['cabmicirs', 'cab']], ['Drive', ['distortion']],
    ['Dynamics', ['compressor', 'gate']], ['EQ', ['eq']], ['Mod', ['modulation']], ['Delay', ['delay']], ['Reverb', ['reverb']],
    ['Pitch/Synth', ['pitch-synth']], ['Filter', ['filter']], ['Wah', ['wah']], ['Vol/Pan', ['volumepan']], ['FX Loop', ['sendreturn']], ['IR', ['ir']], ['Looper', ['fixed']]];
  // whether a model is in one of those groups. The HX Effects' NAM block is with the amps as well: that's where people look for it (owner,
  // 2026-12-29). The pedal has no Amp menu of its own, so there it's under Distortion.
  function inGroup(groups, d) { return groups.indexOf(d.group) >= 0 || (groups[0] === 'amp' && isFx() && isNamM(d.model)); }
  function namFirst(groups, list) { return groups && groups[0] === 'amp' && isFx() ? list.filter(function (d) { return isNamM(d.model); }).concat(list.filter(function (d) { return !isNamM(d.model); })) : list; }
  var NAM_FX_WHERE = 'On the pedal, NAM A2 Lite is under Distortion > Mono, not with the amps. HX Edit shows it as Xenomorph Fuzz.';
  function namNote(ol) { var li = document.createElement('li'); li.className = 'namnote'; li.textContent = NAM_FX_WHERE; ol.appendChild(li); }
  // The five effects of the --hidden-blocks firmware are offered only when the connected POD Go is known to run it
  // (hooks.fx5: true / false / null = not known yet; undefined = no POD Go connected). Not known: the app asks the
  // unit (hooks.fx5Check) and fills the list again with the answer.
  function fx5Note(state) {
    return state === undefined ? 'Needs a connected POD Go running the firmware with the five extra effects'
      : state === false ? 'This POD Go\'s firmware doesn\'t have it (it needs the five extra effects option)'
      : 'Checking whether this POD Go\'s firmware has it…';
  }
  // the real gear, small under a model's name while searching (the rest of the time it is in the row's tip)
  function basedTag(el, text) { var s = document.createElement('small'); s.className = 'bo'; s.textContent = text.replace(/^Based on /, ''); el.appendChild(s); }
  var FIXED_EQ = 'Goes in as the preset\'s fixed EQ: not one of the 7 effects.';
  function picker(grid) {
    var list = isHx() ? catalogue().slice() : window.PGBlocks.mergeEq(catalogue());
    if (!isHx()) window.PGBlocks.FX5.forEach(function (f) {          // after the last model of its group, as on the unit's menus
      var at = -1; list.forEach(function (d, k) { if (d.group === f.def.group) at = k; });
      list.splice(at < 0 ? list.length : at + 1, 0, f.def);
    });
    var fx5 = hooks.fx5 ? hooks.fx5() : undefined;
    if (!list.length) { status('Changing blocks needs ' + (isHx() ? 'HX Edit' : 'POD Go Edit') + '\'s model data on this computer.', true); return; }
    var pr = S.preset, cur = pr.block(grid), blocks = pr.blocks();
    var ov = document.createElement('div'); ov.className = 'overlay';
    ov.innerHTML = '<div class="dialog card picker" role="dialog" aria-modal="true" aria-labelledby="pk-h">' +
      '<div class="eyebrow">' + where(grid).replace(/^b/, 'B') + '</div><h2 id="pk-h"></h2>' +
      '<input id="pk-q" type="search" placeholder="Search models or the real gear (Klon, JCM800…)" spellcheck="false">' +
      '<div class="chips" id="pk-g"></div><div class="mbst cabst" id="pk-c" hidden></div><ol class="models" id="pk-l"></ol>' +
      '<div class="row"><span class="hint" id="pk-n"></span><button class="ghost" id="pk-x">Cancel</button></div></div>';
    document.body.appendChild(ov);
    ov.querySelector('#pk-h').textContent = cur.empty ? 'Add a block' : 'Change ' + infoB(cur).name + ' to…';
    var q = ov.querySelector('#pk-q'), gl = ov.querySelector('#pk-g'), ol = ov.querySelector('#pk-l'), grp = null, cabs = cabTypeB(cur);
    var start = cur.empty ? null : PICK_GROUPS.find(function (g) { return g[1] && (isFx() && isNamM(cur.model) ? g[0] === 'Amps' : g[1].indexOf(infoB(cur).group) >= 0); });
    if (start) grp = start[1];
    PICK_GROUPS.forEach(function (g) {
      if (isFx() && g[1] && /^(amp|preamp|cab)/.test(g[1][0]) &&             // stock HX Effects: none; modded: amps, cabs
        !(g[0] === 'Amps' && fxMods() & (FX_AMPS | FX_NAM)) && !(g[0] === 'Preamps' && fxMods() & FX_PRE) && !(g[0] === 'Cabs' && fxMods() & FX_CABS)) return;
      var c = document.createElement('button'); c.className = 'chip'; c.textContent = g[0]; c.type = 'button';
      c.onclick = function () { grp = g[1]; fill(); };
      c.dataset.k = g[0]; gl.appendChild(c);
    });
    function fill() {
      Array.prototype.forEach.call(gl.children, function (c) {
        var g = PICK_GROUPS.find(function (x) { return x[0] === c.dataset.k; });
        c.setAttribute('aria-pressed', String(g[1] === grp));
      });
      var words = q.value.toLowerCase().split(/\s+/).filter(Boolean), shown = 0;
      var want = cabRow(ov.querySelector('#pk-c'), list, !!grp && grp.indexOf('cab') >= 0, cabs, function (t) { cabs = t; fill(); });
      ol.innerHTML = '';
      namFirst(grp, list).forEach(function (d) {
        if (grp && !inGroup(grp, d)) return;
        if (want && !words.length && cabType(d) !== want) return;
        var nm = isNamM(d.model) ? NAM.name + ' (' + namP().place + ' on stock firmware)' : d.name;
        var bo = isNamM(d.model) ? '' : window.PGBasedOn.line(d.symbol), hay = (nm + ' ' + d.group).toLowerCase() + ' ' + (bo ? window.PGBasedOn.hay(d.symbol) : '');
        if (words.some(function (w) { return hay.indexOf(w) < 0; })) return;
        shown++;
        var same = sameD(d, cur), one = isHx() ? null : window.PGBlocks.choose(blocks, grid, d, CATBY), use = same && d.alt && cur.kind === 23 ? d.alt : one ? one.def : d;
        var why = fxAmpLimit(grid, d) ||
          (isHx() ? window.PGBlocks.checkHx(blocks, grid, d, CATBY, S.preset.lay.n, dspCap()) : d.fx5 && fx5 !== true ? fx5Note(fx5) : one.why);
        var li = document.createElement('li'), b = document.createElement('button'); b.type = 'button';
        var g = GROUPS[d.group] || ['Effect', '#9aa0b8'], gi = iconOf(d.group, d);
        b.innerHTML = '<span class="gc"></span><span class="mn"></span><span class="cost"></span>';
        if (d.kind === 22) { g = ['Looper', g[1]]; if (isHx()) nm += /Stereo$/.test(d.symbol) ? ' (stereo)' : ' (mono)'; }
        b.children[0].textContent = g[0]; b.children[0].style.color = g[1];
        if (gi) b.children[0].insertBefore(iconImg(gi), b.children[0].firstChild);
        b.children[1].textContent = nm; if (!want || words.length) cabTag(b.children[1], d); if (bo && words.length) basedTag(b.children[1], bo);
        b.children[2].textContent = costText(use);
        if (same) { b.disabled = true; b.title = 'This block already'; }
        else if (why) { b.disabled = true; b.title = why; li.className = 'no'; }
        else { b.onclick = function () { ov.remove(); putModel(grid, use); }; if (use.kind === 23) b.title = FIXED_EQ; }
        if (bo) b.title = bo + (b.title ? '. ' + b.title : '');
        li.appendChild(b); ol.appendChild(li); if (grp && grp[0] === 'amp' && isFx() && isNamM(d.model)) namNote(ol);
      });
      ov.querySelector('#pk-n').textContent = isHx()
        ? shown + ' models offered on ' + (isFx() ? (fxMods() & (FX_AMPS | FX_CABS | FX_PRE) ? 'this modded HX Effects (' + ['amps', 'preamps', 'cabs'].filter(function (w, k) { return fxMods() & [FX_AMPS, FX_PRE, FX_CABS][k]; }).join(', ') + ' included)' : 'an HX Effects') : 'a Helix Floor') + ' at this preset\'s firmware. Greyed ones would go over the DSP. Cost is a share of one DSP. Not offered yet: IR blocks, mic-IR cabs, and a few Helix-only pitch and delay models.'
        : shown + ' models. DSP free for this block: ' + Math.max(0, window.PGBlocks.room(blocks, grid, CATBY)).toFixed(1) + '%. Greyed ones would go over a limit (hover for why).';
    }
    q.oninput = fill;
    ov.querySelector('#pk-x').onclick = function () { ov.remove(); };
    ov.addEventListener('keydown', function (e) { if (e.key === 'Escape') ov.remove(); });
    ov.addEventListener('click', function (e) { if (e.target === ov) ov.remove(); });
    fill(); q.focus();
    if (fx5 === null && hooks.fx5Check) hooks.fx5Check().then(function (v) { fx5 = v; if (ov.parentNode) fill(); });
  }

  // ---- UIv2: the model browser in the left column (stage 3). Same list and limit checks as the picker above;
  // a click puts the model at the picked position (an empty one: added; a block: changed to it).
  var MB = { grp: null, q: '', st: 'all', built: false };
  function modelList() {
    var list = catalogue().slice();
    if (!isHx()) window.PGBlocks.FX5.forEach(function (f) {
      var at = -1; list.forEach(function (d, k) { if (d.group === f.def.group) at = k; });
      list.splice(at < 0 ? list.length : at + 1, 0, f.def);
    });
    return list;
  }
  function pickHere(grid) {
    S.grid = grid; S.route = null; render();
    if ($('v2tabModels')) $('v2tabModels').click();
    var q = $('mb-q'); if (q) q.focus();
  }
  function mbTarget() {
    var pr = S.preset; if (!pr) return null;
    if (S.grid !== null && pr.block(S.grid) && !pr.taken(S.grid)) return S.grid;
    var e = pr.blocks().find(function (b) { return b.empty && (!pr.helix || pr.inPath(b.grid)) && !pr.taken(b.grid); });
    return e ? e.grid : null;
  }
  function renderModels() {
    var pane = $('v2models'); if (!pane) return;
    if (!MB.built) {
      pane.innerHTML = '<div class="mb"><input id="mb-q" type="search" placeholder="Search models or real gear…" spellcheck="false">' +
        '<div class="mbcats" id="mb-c"></div><div class="mbst" id="mb-s"></div><div class="mbst cabst" id="mb-t" hidden></div><ol class="mblist" id="mb-l"></ol><p class="hint mbfoot" id="mb-n"></p></div>';
      $('mb-q').oninput = function () { MB.q = this.value; renderModels(); };
      ['All', 'Mono', 'Stereo'].forEach(function (k) {
        var b = document.createElement('button'); b.type = 'button'; b.textContent = k; b.dataset.k = k.toLowerCase();
        b.onclick = function () { MB.st = b.dataset.k; renderModels(); }; $('mb-s').appendChild(b);
      });
      MB.built = true;
    }
    var pr = S.preset, cats = $('mb-c'), ol = $('mb-l'), note = $('mb-n');
    Array.prototype.forEach.call($('mb-s').children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.k === MB.st)); });
    if (!pr) { cats.innerHTML = ''; ol.innerHTML = ''; note.textContent = 'Connect a device or open a preset file to add models.'; return; }
    var list = modelList();
    if (!list.length) { cats.innerHTML = ''; ol.innerHTML = ''; note.textContent = 'Model names and settings need ' + (isHx() ? 'HX Edit' : 'POD Go Edit') + ' on this computer.'; return; }
    // categories: the picker's groups that have models here (the stock HX Effects has no amps or cabs, ...)
    cats.innerHTML = '';
    PICK_GROUPS.forEach(function (g) {
      if (!g[1] || !list.some(function (d) { return inGroup(g[1], d); })) return;
      var c = document.createElement('button'), col = (GROUPS[g[1][0]] || [])[1] || '#9aa0b8', ic = iconOf(g[1][0], g[0] === 'Looper' ? { kind: 22 } : null);
      c.type = 'button'; c.className = 'mbcat'; c.style.setProperty('--catc', col);
      if (ic) c.appendChild(iconImg(ic, 'mbico'));
      c.appendChild(document.createTextNode(g[0]));
      if (isFx() && /^(amp|cab)/.test(g[1][0])) c.classList.add('star');   // added by the modded HX Effects firmware
      c.setAttribute('aria-pressed', String(MB.grp === g[1]));
      c.onclick = function () { MB.grp = MB.grp === g[1] ? null : g[1]; var t = mbTarget(); if (t !== null) MB.cabs = cabTypeB(S.preset.block(t)) || MB.cabs; renderModels(); };
      cats.appendChild(c);
    });
    var tgt = mbTarget(), cur = tgt !== null ? pr.block(tgt) : null, blocks = pr.blocks(), fx5 = hooks.fx5 ? hooks.fx5() : undefined;
    var words = MB.q.toLowerCase().split(/\s+/).filter(Boolean), shown = 0;
    var cabsOn = !!MB.grp && MB.grp.indexOf('cab') >= 0, want = cabRow($('mb-t'), list, cabsOn, MB.cabs, function (t) { MB.cabs = t; renderModels(); $('mb-l').scrollTop = 0; }); $('mb-s').hidden = cabsOn;   // no cab is mono or stereo
    ol.innerHTML = '';
    // MORF-X favourites first (saved on this computer): a model and its five points, put at the picked place
    var favs = MB.grp ? [] : mxFavs().filter(function (f) {
      return list.some(function (d) { return d.symbol === f.sym; }) && (f.name + ' ' + f.model + ' morf-x favourite').toLowerCase().indexOf(words.join(' ')) >= 0;
    });
    if (favs.length) {
      var fh = document.createElement('li'); fh.className = 'mxfavhead'; fh.textContent = '★ MORF-X favourites'; ol.appendChild(fh);
      favs.forEach(function (f) {
        var d = list.filter(function (x) { return x.symbol === f.sym; })[0], li = document.createElement('li'), fb = document.createElement('button'), g = GROUPS[d.group] || ['Effect', '#9aa0b8'];
        fb.type = 'button'; fb.style.setProperty('--catc', g[1]);
        fb.innerHTML = '<span class="mn"></span><span class="cost"></span>';
        fb.children[0].textContent = '★ ' + f.name; fb.children[1].textContent = f.model;
        var same = cur && !cur.empty && cur.model === d.model;
        var why = tgt === null ? (isFx() ? 'All nine positions are in use' : 'Pick a position in the signal flow first') : same ? '' : fxAmpLimit(tgt, d) ||
          (isHx() ? window.PGBlocks.checkHx(blocks, tgt, d, CATBY, pr.lay.n, dspCap()) : d.fx5 && fx5 !== true ? fx5Note(fx5) : window.PGBlocks.check(blocks, tgt, d, CATBY));
        if (why) { fb.disabled = true; fb.title = why; li.className = 'no'; }
        else {
          fb.title = same ? 'Load this favourite into ' + infoB(cur).name : (cur && !cur.empty ? 'Change ' + infoB(cur).name + ' to ' : 'Add at ' + where(tgt) + ': ') + f.model + ' with this favourite';
          fb.onclick = function () { var at = tgt; HIST.group('add ' + f.name, function () { if (!same) putModel(at, d); if (S.preset.block(at).model === d.model) mxApply(at, f); }); };
        }
        li.appendChild(fb); ol.appendChild(li);
      });
    }
    (isHx() ? namFirst(MB.grp, list) : window.PGBlocks.mergeEq(list)).forEach(function (d) {
      if (MB.grp && !inGroup(MB.grp, d)) return;
      if (want && !words.length && cabType(d) !== want) return;
      if (!cabsOn && MB.st === 'mono' && /Stereo$/.test(d.symbol || '')) return;
      if (!cabsOn && MB.st === 'stereo' && !/Stereo$/.test(d.symbol || '')) return;
      var nm = isNamM(d.model) ? NAM.name : d.name, bo = isNamM(d.model) ? '' : window.PGBasedOn.line(d.symbol), hay = (nm + ' ' + d.group).toLowerCase() + ' ' + (bo ? window.PGBasedOn.hay(d.symbol) : '');
      if (words.some(function (w) { return hay.indexOf(w) < 0; })) return;
      if (shown++ > 400) return;
      var same = sameD(d, cur), one = isHx() || tgt === null ? null : window.PGBlocks.choose(blocks, tgt, d, CATBY), use = same && d.alt && cur.kind === 23 ? d.alt : one ? one.def : d;
      var why = tgt === null ? (isFx() ? 'All nine positions are in use' : 'Pick a position in the signal flow first')
        : fxAmpLimit(tgt, d) ||
        (isHx() ? window.PGBlocks.checkHx(blocks, tgt, d, CATBY, pr.lay.n, dspCap())
        : d.fx5 && fx5 !== true ? fx5Note(fx5) : one.why);
      var li = document.createElement('li'), b = document.createElement('button'), g = GROUPS[d.group] || ['Effect', '#9aa0b8'];
      if (d.kind === 22 && isHx()) nm += /Stereo$/.test(d.symbol) ? ' (stereo)' : ' (mono)';      // listed once for each
      b.type = 'button'; b.style.setProperty('--catc', g[1]);
      b.innerHTML = '<span class="mn"></span><span class="cost"></span>';
      b.children[0].textContent = nm; if (!want || words.length) cabTag(b.children[0], d); b.children[1].textContent = costText(use); if (bo && words.length) basedTag(b.children[0], bo);
      if (same) { b.disabled = true; b.title = 'This block already'; li.className = 'here'; }
      else if (why) { b.disabled = true; b.title = why; li.className = 'no'; }
      else { b.title = (cur && !cur.empty ? 'Change ' + infoB(cur).name + ' to ' : 'Add at ' + where(tgt) + ': ') + nm + (use.kind === 23 ? '. ' + FIXED_EQ : ''); b.onclick = function () { putModel(tgt, use); }; }
      if (bo) b.title = bo + '. ' + b.title;
      li.appendChild(b); ol.appendChild(li); if (MB.grp && MB.grp[0] === 'amp' && isFx() && isNamM(d.model)) namNote(ol);
    });
    note.textContent = tgt === null ? 'Pick a position in the signal flow, then a model here.'
      : (cur && !cur.empty ? 'Click a model to change ' + infoB(cur).name + ' to it.' : 'Click a model to put it at ' + where(tgt) + '.') +
        ' Greyed: over a limit (hover for why).' + (isFx() && fxMods() & (FX_AMPS | FX_CABS) ? ' ★ Amp and Cab come from the modded firmware (up to three amps in a preset).' : '');
  }

  // ---- one knob: the preset here, and (through hooks.param) the connected POD Go
  var hooks = { param: null, edited: null, blocks: null, fx5: null, fx5Check: null };
  // the unit's name for messages: the connected one's (live.js), else the open preset's family
  function unitName() { return hooks.devName && hooks.connected && hooks.connected() ? hooks.devName() : isHx() ? hxName() : 'POD Go'; }
  function showUnitName() { Array.prototype.forEach.call(document.querySelectorAll('.unitname'), function (e) { e.textContent = unitName(); }); }
  function setP(grid, i, value, type) {
    HIST.before();
    S.preset.setParam(grid, i, value, S.snap);
    if (hooks.param) hooks.param(grid, i, value, type);
  }

  // ---- undo and redo (history.js): copies of the whole preset, a step per change
  var HIST = window.PGHistory.make({
    take: function () { return { blob: S.preset.raw(), name: S.name, snap: S.snap, pad: { key: pad.key, x: pad.x, y: pad.y } }; },
    describe: function (a, b, from) {
      if (a.name !== b.name) return { text: 'preset name', grid: null };
      var pa = P.open(a.blob), pb = P.open(b.blob), d = window.PGHistory.describe(pa, pb, {
        block: function (x) { return x.io ? (S.preset.isOut(x.grid) ? 'Output' : 'Input') + (S.preset.helix && x.grid % S.preset.lay.n >= S.preset.lay.split ? ' B' : '') : infoB(x).name; },
        param: function (x, i) { var p = x.io ? (ioParams(x.grid) || [])[i] : infoB(x).params[i]; return p && p.name ? p.name : 'setting'; } });
      if (d || from) return d;
      var ta = pa.save(), tb = pb.save();             // yours, but nothing known by name: a step only if it is more than tidying
      return ta.length === tb.length && ta.every(function (v, i) { return v === tb[i]; }) ? null : { text: 'last change', grid: null };
    },
    changed: drawUndo });
  function drawUndo() {
    var n = HIST ? HIST.next() : {}, mac = /Mac/.test(navigator.platform);
    [['undo', 'Undo', mac ? '⌘Z' : 'Ctrl+Z'], ['redo', 'Redo', mac ? '⇧⌘Z' : 'Ctrl+Y']].forEach(function (x) {
      var say = (n[x[0]] ? x[1] + ': ' + n[x[0]] : 'Nothing to ' + x[0]) + ' (' + x[2] + ')';
      [document].concat(popList().map(function (p) { return p.w.document; })).forEach(function (d) {
        var b = d && d.querySelector(d === document ? (x[0] === 'undo' ? '#btnUndo' : '#btnRedo') : '.' + x[0] + 'btn'); if (!b) return;
        b.disabled = !n[x[0]]; b.title = say; b.setAttribute('aria-label', say);
      });
    });
  }
  function undo(back) {
    if (!S.preset) return;
    var e = back ? HIST.undo() : HIST.redo(); if (!e) return;
    var grid = S.grid, io = S.io;
    S.preset = P.open(e.state.blob); S.name = e.state.name; $('presetName').value = S.name; S.route = null; panelMem = {};
    if (S.preset.snapshots()[e.snap]) S.snap = e.snap;     // show where it happened
    S.snap = Math.min(S.snap, S.preset.snapshots().length - 1);
    if (e.grid !== null && S.preset.isIo(e.grid)) { S.io = e.grid; S.grid = null; }
    else {
      var ok = function (g) { return g !== null && S.preset.block(g) && !S.preset.block(g).empty; };
      if (ok(e.grid)) { grid = e.grid; io = null; }
      S.io = io; if (io === null) S.grid = ok(grid) ? grid : (S.preset.blocks().find(function (b) { return !b.empty; }) || { grid: null }).grid;
    }
    mark(!HIST.atSaved()); render();
    if (e.state.pad.key === pad.key) { pad.x = e.state.pad.x; pad.y = e.state.pad.y; drawPad(); }
    var what = (back ? 'Undid: ' : 'Redid: ') + e.text + '.';
    status(what);
    if (hooks.restored) hooks.restored(what);
  }
  // in every window of the app: a drag is one step; Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z and Ctrl+Y, but not while typing
  function watch(w) {
    w.addEventListener('pointerdown', function (e) { if (e.button === 0) HIST.pointer(true); }, true);
    ['pointerup', 'pointercancel', 'change'].forEach(function (t) { w.addEventListener(t, function () { HIST.pointer(false); }, true); });
    w.addEventListener('blur', function (e) { if (e.target === w) HIST.pointer(false); });
    w.addEventListener('pointermove', function (e) { if (!e.buttons) HIST.lift(); }, true);   // a menu can swallow the button's release
    var held = null;
    w.addEventListener('keydown', function (e) {
      if (e.key !== held || !/^(Arrow|Page)/.test(e.key)) HIST.flush();   // an arrow key held down is one step
      held = e.key;
      var k = e.key.toLowerCase(), z = k === 'z' && (e.metaKey || e.ctrlKey) && !e.altKey, y = k === 'y' && e.ctrlKey && !e.metaKey && !e.altKey;
      if (!z && !y) return;
      var t = e.target, d = w.document;
      if (t && (t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !/^(checkbox|radio|range|button)$/.test(t.type)))) return;
      if (d.querySelector('dialog[open], .overlay') || document.querySelector('dialog[open], .overlay')) return;
      e.preventDefault(); undo(z && !e.shiftKey);
    }, true);
  }
  watch(window);
  $('btnUndo').onclick = function () { undo(true); }; $('btnRedo').onclick = function () { undo(false); };

  // ---- edits
  function edit(fn, keepBlock) {
    HIST.flush();
    try { fn(); dirty(true); HIST.flush(); if (hooks.edited && !keepBlock) hooks.edited(); }
    catch (e) { status(e.message, true); }
    if (keepBlock) { renderChain(); renderPad(); } else render();
  }

  // ---- MORF-X pad
  var pad = { x: 0, y: 0, set: null, names: null, key: null, mem: {} };
  var MX = { view: 'mine' };   // MORF-X: which set the pad plays ('mine': this preset's points over the originals)   // mem: where the puck was left, per block (grid:model)
  function toneSet(b) {
    if (!tones || isNamM(b.model)) return null;
    var fx = window.PGBlocks.fx5Info(b.model, b.values.length);   // one of the five: by its own model, not the id's
    var sym = fx ? fx.symbol : L6 && L6.sym[b.model] ? L6.sym[b.model].symbol : null;
    return sym && tones.sets[sym] ? tones.sets[sym] : null;
  }
  function weights(x, y) {
    var c = (1 - Math.abs(x)) * (1 - Math.abs(y)), s = (x + 1) / 2, t = (y + 1) / 2, r = 1 - c;
    return [c, r * (1 - s) * t, r * s * t, r * (1 - s) * (1 - t), r * s * (1 - t)];
  }
  function regionValue(set, k, n) { var r = set.regions[k] || {}; return n in r ? r[n] : (set.regions.origin || {})[n]; }
  function renderPad() {
    var card = pe('morfCard'), b = S.grid !== null ? S.preset.block(S.grid) : null;
    var orig = b && !b.empty ? toneSet(b) : null;
    var key = b && !b.empty ? S.name + '|' + S.grid + ':' + b.model : null;   // each block (per preset) keeps its own puck; a new one starts centred
    if (key !== pad.key) {
      if (pad.key) pad.mem[pad.key] = { x: pad.x, y: pad.y };
      var m = key && pad.mem[key]; pad.x = m ? m.x : 0; pad.y = m ? m.y : 0; pad.key = key;
      MX.view = 'mine';
    }
    var pts = orig ? mxPoints(S.grid).pts : {}, nMine = Object.keys(pts).length;
    var set = orig && nMine && MX.view === 'mine' ? mxMerge(orig, pts) : orig;
    pad.set = set; pad.orig = orig;
    card.classList.toggle('disabled', !set);
    pe('mxView').hidden = !nMine;
    pe('mxMine').classList.toggle('on', MX.view === 'mine'); pe('mxOrig').classList.toggle('on', MX.view !== 'mine');
    pe('mxRestore').disabled = !nMine; pe('mxFavSave').disabled = !set;
    var corner = function (id, k) {
      pe(id).textContent = set && set.regions[k] ? set.regions[k].name : '';
      pe(id).classList.toggle('mine', !!(set && pts[k] && MX.view === 'mine'));
      pe(id).classList.toggle('nameable', !!set && MX.view === 'mine');
      pe(id).title = set ? (MX.view === 'mine' ? 'Double-click to rename this point (this preset only)' : 'Switch to This preset to rename') : '';
      pe(id).dataset.k = k;
    };
    corner('cC', 'origin'); corner('cTL', 'x_min_y_max'); corner('cTR', 'x_max_y_max'); corner('cBL', 'x_min_y_min'); corner('cBR', 'x_max_y_min');
    pe('morfTitle').textContent = set ? set.modelName : 'Tone pad';
    pe('morfNote').textContent = !b || b.empty ? '' :
      isNamM(b.model) ? 'NAM plays captures, so it has no tone set: use the knobs.' :
      !set ? 'No tone set for this model (cabs, loops, IRs and I/O have none).' :
      (nMine && MX.view === 'mine' ? nMine + ' of 5 points are your own in this preset (●). ' : nMine ? 'Showing the originals; your points are kept. ' : '') +
      'Drag to blend five tones. SNAP knobs change in ' + (S.preset.snapshot(S.snap).name || 'this snapshot') + ' only; the others change in every snapshot.';
    drawPad();
  }
  function drawPad() {
    var cv = pe('pad'), dpr = cv.ownerDocument.defaultView.devicePixelRatio || 1, W = cv.clientWidth || 300, H = cv.clientHeight || 300;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var css = getComputedStyle(document.documentElement), tok = function (n, d) { return (css.getPropertyValue(n) || d).trim(); };
    var cy = tok('--cyan', '#5fe0db'), pk = tok('--padhalo', '') || tok('--pink', '#ec7bb6'), gridc = tok('--padgrid', '#ffffff10');
    ctx.strokeStyle = gridc; ctx.lineWidth = 1;
    for (var i = 1; i < 8; i++) { ctx.beginPath(); ctx.moveTo(i * W / 8, 0); ctx.lineTo(i * W / 8, H); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * H / 8); ctx.lineTo(W, i * H / 8); ctx.stroke(); }
    ctx.strokeStyle = cy; ctx.globalAlpha = .3; ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke(); ctx.globalAlpha = 1;
    if (!pad.set) return;
    var px = (pad.x + 1) / 2 * W, py = (1 - pad.y) / 2 * H;
    var g = ctx.createRadialGradient(px, py, 0, px, py, W / 5);
    g.addColorStop(0, pk); g.addColorStop(1, 'transparent');
    ctx.globalAlpha = .33; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    ctx.fillStyle = cy; ctx.shadowColor = cy; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
  }
  function padAt(e) {
    var r = pe('pad').getBoundingClientRect();
    pad.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    pad.y = Math.max(-1, Math.min(1, 1 - ((e.clientY - r.top) / r.height) * 2));
    applyPad(); drawPad();
    if (!padRender) padRender = setTimeout(function () { padRender = null; if (dragging) renderBlock(); }, 70);   // the sliders follow as you drag
  }
  var padRender = null;
  function applyPad() {
    var set = pad.set, pr = S.preset; if (!set) return;
    var b = pr.block(S.grid), names = set.order || L6.sym[b.model].parameters, w = weights(pad.x, pad.y), top = w.indexOf(Math.max.apply(null, w));
    names.forEach(function (n, i) {
      var beh = set.params && set.params[n];
      if (!beh || beh === 'exclude') return;
      var kind = b.types[i], v;
      if (kind !== 'float' || beh === 'quantize') v = regionValue(set, PAD_KEYS[top], n);
      else v = PAD_KEYS.reduce(function (a, k, j) { var rv = regionValue(set, k, n); return a + w[j] * (typeof rv === 'number' ? rv : b.values[i]); }, 0);
      if (v === undefined) return;
      setP(S.grid, i, kind === 'bool' ? !!v : v, kind);
    });
    dirty(true);
  }
  var dragging = false;
  $('pad').addEventListener('pointerdown', function (e) { if (!pad.set) return; dragging = true; pe('pad').setPointerCapture(e.pointerId); padAt(e); });
  $('pad').addEventListener('pointermove', function (e) { if (dragging) padAt(e); });
  $('pad').addEventListener('pointerup', function () { if (dragging) { dragging = false; renderBlock(); } });

  // ---- MORF-X: your own points and favourites (2026-12-20). Kept on this computer, never sent to a unit as such:
  // only the knob values the pad sets go to the unit, as always.
  //   points: per preset (unit family + preset name) and per block (its model and which one of that model it is,
  //     so moving the block keeps them); each replaces one of the five tones, and the original is always kept.
  //   favourites: a model's whole five-point set, named, for any block of that model in any preset.
  var MX_POS = { origin: [0, 0], x_min_y_max: [-1, 1], x_max_y_max: [1, 1], x_min_y_min: [-1, -1], x_max_y_min: [1, -1] };
  var MX_WHERE = { origin: 'Centre', x_min_y_max: 'Top left', x_max_y_max: 'Top right', x_min_y_min: 'Bottom left', x_max_y_min: 'Bottom right' };
  function mxLoad(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function mxKeep(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { status('Could not save on this computer: ' + e.message, true); return false; } }
  function mxFamily() { return isFx() ? 'hxfx' : isHx() ? 'helix' : 'podgo'; }
  function mxSym(b) {
    var fx = window.PGBlocks.fx5Info(b.model, b.values.length);
    return fx ? fx.symbol : L6 && L6.sym[b.model] ? L6.sym[b.model].symbol : 'model' + b.model;
  }
  function mxBlockKey(grid) {
    var pr = S.preset, b = pr.block(grid), n = 0;
    pr.blocks().forEach(function (o) { if (!o.empty && o.model === b.model && o.grid < grid) n++; });
    return mxSym(b) + '#' + n;
  }
  function mxPoints(grid) {
    var all = mxLoad('morfPoints', {}), pk = mxFamily() + '|' + (S.name || ''), bk = mxBlockKey(grid);
    return { all: all, pk: pk, bk: bk, pts: (all[pk] && all[pk][bk]) || {} };
  }
  function mxStore(p) {
    var a = p.all[p.pk] || {};
    if (Object.keys(p.pts).length) a[p.bk] = p.pts; else delete a[p.bk];
    if (Object.keys(a).length) p.all[p.pk] = a; else delete p.all[p.pk];
    return mxKeep('morfPoints', p.all);
  }
  function mxMerge(orig, pts) {
    var set = Object.assign({}, orig, { regions: Object.assign({}, orig.regions) });
    Object.keys(pts).forEach(function (k) { set.regions[k] = Object.assign({}, orig.regions[k] || {}, pts[k].v, { name: pts[k].name }); });
    return set;
  }
  function mxNames(b, set) { return set.order || (L6 && L6.sym[b.model] ? L6.sym[b.model].parameters : []); }
  function mxNow(b, set) {                               // the block's knobs, in the tone set's terms
    var v = {};
    mxNames(b, set).forEach(function (n, i) {
      var beh = set.params && set.params[n];
      if (!beh || beh === 'exclude' || b.values[i] === undefined) return;
      v[n] = typeof b.values[i] === 'boolean' ? (b.values[i] ? 1 : 0) : b.values[i];
    });
    return v;
  }
  function mxDialog(doc, title, intro, body, okText, onOk) {
    var d = doc.createElement('dialog'); d.className = 'settings morfdlg';
    d.innerHTML = '<form method="dialog"><h2></h2><p class="small"></p><div class="mxbody"></div><div class="setfoot"><button class="ghost" value="cancel"></button>' +
      (okText ? '<button value="ok" class="mxok"></button>' : '') + '</div></form>';
    d.querySelector('h2').textContent = title; d.querySelector('p').textContent = intro;
    d.querySelector('.setfoot .ghost').textContent = okText ? 'Cancel' : 'Close';
    if (okText) d.querySelector('.mxok').textContent = okText;
    d.querySelector('.mxbody').appendChild(body);
    d.addEventListener('close', function () { var ok = d.returnValue === 'ok'; d.remove(); if (ok && onOk) onOk(); });
    d.addEventListener('keydown', function (e) {             // Enter in a text field saves (the form's first button is Cancel)
      if (e.key !== 'Enter' || !okText || e.isComposing || !e.target.matches || !e.target.matches('input[type=text]')) return;
      e.preventDefault(); d.close('ok');
    });
    doc.body.appendChild(d); d.showModal();
    return d;
  }
  function el(doc, tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function mxReady() {
    var b = S.grid !== null && S.preset ? S.preset.block(S.grid) : null;
    if (!b || b.empty) { status('Pick a block first.', true); return null; }
    var orig = toneSet(b);
    if (!orig) { status(isNamM(b.model) ? 'NAM plays captures, so it has no MORF-X tone set.' : 'This model has no MORF-X tone set.', true); return null; }
    return { b: b, orig: orig };
  }
  // Save to MORF-X: the knobs as they are now become one of the five points (this preset only)
  function mxSaveDlg(doc) {
    var r = mxReady(); if (!r) return;
    var b = r.b, orig = r.orig, p = mxPoints(S.grid), now = mxNow(b, orig), inf = infoB(b), names = mxNames(b, orig);
    var pick = 'origin', body = el(doc, 'div'), grid = el(doc, 'div', 'mxgrid'), table = el(doc, 'table'), name = el(doc, 'input');
    name.type = 'text'; name.maxLength = 24; name.className = 'mxname';
    var typed = false; name.oninput = function () { typed = true; };
    function nameFor(k) { return p.pts[k] ? p.pts[k].name : ((orig.regions[k] || {}).name || MX_WHERE[k]) + ' (mine)'; }
    var cells = { x_min_y_max: 0, x_max_y_max: 2, origin: 4, x_min_y_min: 6, x_max_y_min: 8 }, btns = {};
    for (var c = 0; c < 9; c++) {
      var k = Object.keys(cells).filter(function (x) { return cells[x] === c; })[0];
      if (!k) { grid.appendChild(el(doc, 'span')); continue; }
      var bt = el(doc, 'button', 'ghost' + (p.pts[k] ? ' mine' : '')); bt.type = 'button'; bt.dataset.k = k;
      bt.appendChild(el(doc, 'small', '', MX_WHERE[k]));
      bt.appendChild(el(doc, 'b', '', p.pts[k] ? p.pts[k].name : (orig.regions[k] || {}).name || MX_WHERE[k]));
      bt.appendChild(el(doc, 'small', '', p.pts[k] ? (Object.keys(p.pts[k].v || {}).length ? 'yours' : 'renamed') + ' · original ' + ((orig.regions[k] || {}).name || '') : 'original'));
      bt.onclick = function () { pick = this.dataset.k; draw(); };
      btns[k] = bt; grid.appendChild(bt);
    }
    function draw() {
      Object.keys(btns).forEach(function (k) { btns[k].classList.toggle('on', k === pick); });
      if (!typed) name.value = nameFor(pick);
      name.placeholder = nameFor(pick);
      var cur = p.pts[pick] ? mxMerge(orig, p.pts).regions[pick] : orig.regions[pick] || {};
      table.innerHTML = '<tr><th>Knob</th><th>At this point now</th><th>Will be</th></tr>';
      var changed = 0;
      names.forEach(function (n, i) {
        if (!(n in now)) return;
        var was = n in cur ? cur[n] : regionValue(orig, 'origin', n), pp = inf.params[i] || { name: n }, ty = b.types[i];
        var chs = L6 && L6.controls && pp.displayType && L6.controls[pp.displayType];
        var labs = pp.labels || (chs && chs.isDiscrete && Array.isArray(chs.format) ? chs.format : null);   // named choices, as the block card shows them
        var show = function (v) { return v === undefined ? '—' : labs && labs[Math.round(+v) - (+pp.min || 0)] !== undefined ? labs[Math.round(+v) - (+pp.min || 0)] : fmt(pp, ty === 'bool' ? !!v : v); };
        var diff = was === undefined || Math.abs(+was - +now[n]) > 1e-6; if (diff) changed++;
        var tr = el(doc, 'tr'); tr.appendChild(el(doc, 'td', '', pp.name || n)); tr.appendChild(el(doc, 'td', '', show(was)));
        tr.appendChild(el(doc, 'td', diff ? 'ch' : '', show(now[n]))); table.appendChild(tr);
      });
      if (!changed) { var tr = el(doc, 'tr'), td = el(doc, 'td', '', 'The knobs already match this point.'); td.colSpan = 3; tr.appendChild(td); table.appendChild(tr); }
    }
    var lab = el(doc, 'label', 'mxnamelab', 'Point name'); lab.appendChild(name);
    body.appendChild(grid); body.appendChild(table); body.appendChild(lab); draw();
    var sd = mxDialog(doc, 'Save to MORF-X', 'Which point should hold ' + inf.name + '\'s knobs as they are now? It is kept in this preset only, ' +
      'on this computer. The original tone stays: switch to Originals or use Restore at any time.', body, 'Save to point', function () {
      p.pts[pick] = { name: name.value.trim() || nameFor(pick), v: now };
      if (!mxStore(p)) return;
      MX.view = 'mine'; pad.x = MX_POS[pick][0]; pad.y = MX_POS[pick][1];   // the puck sits on that point: the sound doesn't change
      renderPad(); status('Saved to MORF-X: ' + MX_WHERE[pick].toLowerCase() + ' of ' + inf.name + ' as "' + p.pts[pick].name + '", in this preset (on this computer).');
    });
    name.focus(); name.select();
  }
  // Rename a point on the pad (docked or popped out): double-click its name. Only the name changes; a point you
  // haven't saved keeps the original knobs and gets just your name. Clearing the name puts the original one back.
  function mxRename(k) {
    var r = mxReady(); if (!r || MX.view !== 'mine') return;
    var lab = pe({ origin: 'cC', x_min_y_max: 'cTL', x_max_y_max: 'cTR', x_min_y_min: 'cBL', x_max_y_min: 'cBR' }[k]);
    if (!lab || lab.isContentEditable) return;
    var p = mxPoints(S.grid), oname = (r.orig.regions[k] || {}).name || MX_WHERE[k], was = lab.textContent, done = false;
    lab.contentEditable = 'plaintext-only'; lab.classList.add('editing');
    var dc = lab.ownerDocument, rg = dc.createRange(); rg.selectNodeContents(lab);
    var sel = dc.defaultView.getSelection(); sel.removeAllRanges(); sel.addRange(rg); lab.focus();
    function finish(keep) {
      if (done) return; done = true;
      lab.contentEditable = 'false'; lab.classList.remove('editing');
      var nm = lab.textContent.replace(/\s+/g, ' ').trim().slice(0, 24);
      if (!keep || nm === was) { renderPad(); return; }
      var own = p.pts[k] && Object.keys(p.pts[k].v || {}).length;
      if (!nm || (nm === oname && !own)) { if (own) p.pts[k].name = oname + ' (mine)'; else delete p.pts[k]; }
      else if (p.pts[k]) p.pts[k].name = nm;
      else p.pts[k] = { name: nm, v: {} };
      if (mxStore(p)) status(MX_WHERE[k] + ' of ' + infoB(r.b).name + ' is now "' + (p.pts[k] ? p.pts[k].name : oname) + '" (this preset, on this computer).');
      renderPad();
    }
    lab.onkeydown = function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      else if (e.key.length === 1 && lab.textContent.length >= 24 && dc.defaultView.getSelection().isCollapsed) e.preventDefault();
    };
    lab.onblur = function () { finish(true); };
  }
  ['cC', 'cTL', 'cTR', 'cBL', 'cBR'].forEach(function (id) {
    $(id).addEventListener('dblclick', function (e) { e.preventDefault(); if (this.dataset.k) mxRename(this.dataset.k); });
  });
  // Restore: a point, or all five, back to the original
  function mxRestoreDlg(doc) {
    var r = mxReady(); if (!r) return;
    var p = mxPoints(S.grid), orig = r.orig, body = el(doc, 'div', 'mxlist'), d;
    function draw() {
      body.innerHTML = '';
      PAD_KEYS.forEach(function (k) {
        if (!p.pts[k]) return;
        var row = el(doc, 'div'), t = el(doc, 'span');
        t.appendChild(el(doc, 'b', '', MX_WHERE[k] + ': ' + p.pts[k].name)); t.appendChild(el(doc, 'small', '', '  original: ' + ((orig.regions[k] || {}).name || '')));
        var bt = el(doc, 'button', 'ghost small', 'Restore'); bt.type = 'button';
        bt.onclick = function () { delete p.pts[k]; mxStore(p); renderPad(); draw(); status(MX_WHERE[k] + ' of ' + infoB(r.b).name + ' is the original again.'); };
        row.appendChild(t); row.appendChild(bt); body.appendChild(row);
      });
      if (!body.children.length) body.appendChild(el(doc, 'p', 'small', 'All five points are the originals.'));
    }
    draw();
    d = mxDialog(doc, 'Restore originals', 'Put back the original tone at a point. Your version is removed from this preset (a favourite you saved keeps it).',
      body, 'Restore all five', function () { p.pts = {}; mxStore(p); renderPad(); status('All five MORF-X points of ' + infoB(r.b).name + ' are the originals again.'); });
  }
  // Favourites: a model's whole set, on this computer
  function mxFavs() { return mxLoad('morfFavs', []); }
  function mxFavSaveDlg(doc) {
    var r = mxReady(); if (!r) return;
    var set = pad.set || r.orig, sym = mxSym(r.b), body = el(doc, 'div'), name = el(doc, 'input');
    name.type = 'text'; name.maxLength = 32; name.placeholder = set.modelName + ' favourite';
    body.appendChild(name);
    var list = el(doc, 'p', 'small', 'Points: ' + PAD_KEYS.map(function (k) { return (set.regions[k] || {}).name; }).filter(Boolean).join(' · '));
    body.appendChild(list);
    mxDialog(doc, 'Save as a MORF-X favourite', 'Keeps ' + set.modelName + '\'s five points as the pad shows them now, on this computer (not on the unit). ' +
      'Add it to any ' + set.modelName + ' block, in any preset, from MORF-X > ★ Favourites on the block card or the Models list.', body, 'Save favourite', function () {
      var favs = mxFavs(), regions = {};
      PAD_KEYS.forEach(function (k) { var g = set.regions[k]; if (!g) return; var v = Object.assign({}, g); delete v.name; regions[k] = { name: g.name, v: v }; });
      favs.push({ name: name.value.trim() || set.modelName + ' favourite ' + (favs.filter(function (f) { return f.sym === sym; }).length + 1), sym: sym, model: set.modelName, regions: regions });
      if (mxKeep('morfFavs', favs)) { status('MORF-X favourite saved on this computer.'); renderModels(); }
    });
    name.focus();
  }
  // a favourite onto the block at grid: its points become this preset's (the ones that differ from the originals)
  function mxApply(grid, f) {
    var b = S.preset.block(grid), orig = toneSet(b); if (!orig) return;
    var p = mxPoints(grid); p.pts = {};
    Object.keys(f.regions).forEach(function (k) {
      var o = orig.regions[k] || {}, g = f.regions[k];
      var same = o.name === g.name && Object.keys(g.v).every(function (n) { return o[n] === g.v[n]; });
      if (!same) p.pts[k] = { name: g.name, v: g.v };
    });
    mxStore(p);
    S.grid = grid; MX.view = 'mine'; pad.key = null; renderPad();
    pad.x = 0; pad.y = 0; applyPad(); render();             // the knobs go to the favourite's centre point
    status('Loaded the MORF-X favourite "' + f.name + '" into ' + infoB(S.preset.block(grid)).name + ' (this preset).');
  }
  function mxFavDlg(doc) {
    var b = S.grid !== null && S.preset ? S.preset.block(S.grid) : null;
    if (!b || b.empty) { status('Pick a block first.', true); return; }
    var sym = mxSym(b), body = el(doc, 'div', 'mxlist'), d;
    function draw() {
      body.innerHTML = '';
      mxFavs().forEach(function (f, j) {
        if (f.sym !== sym) return;
        var row = el(doc, 'div'), t = el(doc, 'span');
        t.appendChild(el(doc, 'b', '', f.name)); t.appendChild(el(doc, 'small', '', '  ' + PAD_KEYS.map(function (k) { return (f.regions[k] || {}).name; }).filter(Boolean).join(' · ')));
        var load = el(doc, 'button', 'small', 'Load'); load.type = 'button';
        load.onclick = function () { d.close(); mxApply(S.grid, f); };
        var del = el(doc, 'button', 'ghost small danger', 'Delete'); del.type = 'button';
        del.onclick = function () { var all = mxFavs(); all.splice(j, 1); mxKeep('morfFavs', all); draw(); renderModels(); };
        row.appendChild(t); row.appendChild(load); row.appendChild(del); body.appendChild(row);
      });
      if (!body.children.length) body.appendChild(el(doc, 'p', 'small', 'No favourites for this model yet. Shape the pad, then ★ Save as favourite on the MORF-X card.'));
    }
    draw();
    d = mxDialog(doc, 'MORF-X favourites: ' + infoB(b).name, 'Load one into this block\'s pad (this preset only). The knobs move to its centre point.', body, null, null);
  }
  // the MORF-X button's menu
  function morfMenu(on, back) {
    var m = $('morfMenu'), b = $('btnMorf'); if (m.hidden === !on) return; m.hidden = !on; b.setAttribute('aria-expanded', String(!!on)); if (back) b.focus();
    if (!on) return;
    var z = m.getBoundingClientRect().width / m.offsetWidth || 1, r = b.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(r.left / z, window.innerWidth / z - m.offsetWidth - 6)) + 'px'; m.style.top = (r.bottom / z + 4) + 'px'; $('btnMorfSave').focus({ preventScroll: true });
  }
  $('btnMorf').onclick = function () { morfMenu($('morfMenu').hidden); };
  $('morfMenu').onkeydown = function (e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); morfMenu(false, true); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); $(document.activeElement === $('btnMorfSave') ? 'btnMorfFav' : 'btnMorfSave').focus(); }
    else if (e.key === 'Tab') morfMenu(false, true);
  };
  document.addEventListener('pointerdown', function (e) { if (!$('morfMenu').hidden && !$('morfMenu').contains(e.target) && !$('btnMorf').contains(e.target)) morfMenu(false); }, true);
  window.addEventListener('resize', function () { morfMenu(false); }); document.querySelector('.cols > main').addEventListener('scroll', function () { morfMenu(false); });
  $('btnMorfSave').onclick = function () { morfMenu(false); mxSaveDlg(document); };
  $('btnMorfFav').onclick = function () { morfMenu(false); mxFavDlg(document); };
  $('mxRestore').onclick = function () { mxRestoreDlg(this.ownerDocument); };
  $('mxFavSave').onclick = function () { mxFavSaveDlg(this.ownerDocument); };
  $('mxMine').onclick = function () { MX.view = 'mine'; renderPad(); applyPad(); renderBlock(); };
  $('mxOrig').onclick = function () { MX.view = 'orig'; renderPad(); applyPad(); renderBlock(); };
  if (window.ResizeObserver) new ResizeObserver(function () { requestAnimationFrame(drawPad); }).observe($('pad'));

  // ---- the pad in a window of its own (resizable; Dock or closing it puts it back)
  var padWin = null, padSpot = null;
  function pe(id) { return (padWin && !padWin.closed ? padWin.document : document).getElementById(id); }
  function fitPad() {
    if (!padWin || padWin.closed) return;
    var d = padWin.document, card = d.getElementById('morfCard'), wrap = card.querySelector('.padwrap');
    var other = card.offsetHeight - wrap.offsetHeight;
    var size = Math.max(160, Math.min(padWin.innerWidth - 32, padWin.innerHeight - other - 32));
    wrap.style.width = wrap.style.height = size + 'px';
    var cv = d.getElementById('pad'); cv.style.width = cv.style.height = size + 'px';
    drawPad();
  }
  // popped out, the pad stays in front of other windows unless switched off; remembered on this computer
  function padTopOn() { try { return localStorage.getItem('padTop') !== '0'; } catch (e) { return true; } }
  function padTop(card, on) {
    var t = card.querySelector('#padTop');
    t.setAttribute('aria-pressed', on ? 'true' : 'false'); t.classList.toggle('on', on);
    if (api.padOnTop) api.padOnTop(on);
  }
  function popPad() {
    if (padWin && !padWin.closed) { padWin.focus(); return; }
    var w = window.open('about:blank', 'morfpad');
    if (!w) { status('The pad window could not open.', true); return; }
    padWin = w; watch(w);
    var d = w.document;
    d.title = 'MORF-X pad';
    d.documentElement.dataset.theme = document.documentElement.dataset.theme || 'studio';
    CSS_FILES.forEach(function (f) {   // with the colour schemes
      var l = d.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(f, location.href).href; d.head.appendChild(l);
    });
    d.body.className = 'padpop';
    var card = $('morfCard');
    padSpot = document.createComment('morf pad');
    card.parentNode.insertBefore(padSpot, card);
    d.body.appendChild(d.adoptNode(card));
    card.querySelector('#padPop').textContent = 'Dock';
    card.querySelector('#padTop').hidden = !api.padOnTop; padTop(card, padTopOn());
    w.addEventListener('resize', fitPad);
    w.addEventListener('load', fitPad);
    w.addEventListener('pagehide', dockPad);
    setTimeout(fitPad, 50); setTimeout(fitPad, 300);
  }
  function dockPad() {
    var w = padWin; if (!w) return;
    padWin = null;
    var card = w.document.getElementById('morfCard');
    if (card && padSpot) {
      padSpot.parentNode.replaceChild(document.adoptNode(card), padSpot);
      card.querySelector('.padwrap').style.width = card.querySelector('.padwrap').style.height = '';
      var cv = card.querySelector('#pad'); cv.style.width = cv.style.height = '';
      card.querySelector('#padPop').textContent = 'Pop out'; card.querySelector('#padTop').hidden = true;
    }
    padSpot = null;
    if (!w.closed) w.close();
    drawPad();
  }
  $('padTop').onclick = function () {
    var on = !padTopOn(); try { localStorage.setItem('padTop', on ? '1' : '0'); } catch (e) { /* this time only */ }
    if (padWin && !padWin.closed) padTop(padWin.document.getElementById('morfCard'), on);
  };
  $('padPop').onclick = function () { if (padWin && !padWin.closed) dockPad(); else popPad(); };
  window.addEventListener('pagehide', function () { if (padWin && !padWin.closed) padWin.close(); });

  // ---- templates
  var templates = [];
  function showTemplates(anchorMenu) {
    var m = $('tplMenu');
    m.innerHTML = '';
    if (!templates.length) { var x = document.createElement('div'); x.className = 'hint'; x.style.padding = '10px'; x.textContent = 'No templates found.'; m.appendChild(x); }
    templates.forEach(function (t) {
      var b = document.createElement('button');
      b.innerHTML = '<span></span><span class="sub"></span>';
      b.children[0].textContent = t.name;
      b.children[1].textContent = t.note;
      b.onclick = function () { m.hidden = true; if (!confirmLose()) return; if (S.backup) $('library').hidden = true; S.backup = null; openBytes(t.bytes, t.name + '.podgopreset', null); S.file = null; $('fileName').textContent = 'from template'; };
      m.appendChild(b);
    });
    m.hidden = !m.hidden;
  }
  document.addEventListener('click', function (e) { if (!e.target.closest('.menu')) $('tplMenu').hidden = true; });

  // ---- wiring
  function doOpen() {
    if (!confirmLose()) return;
    api.open().then(function (r) { if (r) openBytes(r.bytes, r.name, r.path); }, function (e) { status('Open failed: ' + e.message, true); })
      .catch(function (e) { status('Could not read that file: ' + e.message, true); });
  }
  if ($('btnConnect2')) $('btnConnect2').onclick = function () { $('btnConnect').click(); };
  if (!S.preset) { renderPad(); if ($('v2models')) renderModels(); }   // the start view: the panels drawn empty
  $('btnOpen').onclick = doOpen; $('btnOpen2').onclick = doOpen; $('btnOpen3').onclick = doOpen;
  $('btnTemplates').onclick = function () { showTemplates(); };
  $('btnTpl2').onclick = function (e) { e.stopPropagation(); showTemplates(); };
  $('btnTpl3').onclick = function (e) { e.stopPropagation(); showTemplates(); };
  $('btnSave').onclick = function () { save(false); };
  $('btnSaveAs').onclick = function () { save(true); };
  $('presetName').onchange = function () { S.name = $('presetName').value.slice(0, 16) || 'Preset'; dirty(true); HIST.flush(); };
  window.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); save(e.shiftKey); }
    if ((e.metaKey || e.ctrlKey) && e.key === 'o') { e.preventDefault(); doOpen(); }
  });
  window.addEventListener('beforeunload', function (e) { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ---- colour scheme (layout.css: html[data-theme]); kept between sessions
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('theme2', t); } catch (e) { /* private mode (UIv2 keeps its own, the data folder is shared) */ }
    $('theme').value = t;
    if (S.preset) try { renderBlock(); } catch (e) { /* not ready yet */ }
    if (padWin && !padWin.closed) padWin.document.documentElement.dataset.theme = t;
    popList().forEach(function (p) { p.w.document.documentElement.dataset.theme = t; });
    if (geqOpen()) geqWin.document.documentElement.dataset.theme = t;
    if (S.preset) { drawPad(); }
  }
  $('theme').onchange = function () { setTheme($('theme').value); };

  // ---- Settings: the TONE3000 key. The page sends it to the main process once and only ever hears back
  // whether one is set (preload: t3kStatus / t3kSetKey / t3kClearKey).
  var T3K_MISSING = 'Connect TONE3000: add your key in Settings.';
  S.t3k = { hasKey: false };
  function t3kRefresh() {
    if (!api.t3kStatus) return Promise.resolve(S.t3k);
    return api.t3kStatus().then(function (st) {
      S.t3k = st;
      var devField = st.dev && !st.bundled;             // release builds carry the app's ID: no key field
      $('t3kDev').hidden = !devField; $('t3kDevNote').hidden = !devField;
      $('t3kState').textContent = (st.bundled ? 'TONE3000 is built in. ' : devField ? (st.saved ? 'A key is saved (not shown; type a new one to replace it). ' : 'No key saved yet. ') :
        'This build has no TONE3000 app ID. ') + (st.signedIn ? 'Signed in to TONE3000.' : 'Not signed in to TONE3000.');
      $('t3kClear').disabled = !st.saved;
      $('t3kSignOut').disabled = !st.signedIn;
      return st;
    });
  }
  function openSettings(focusKey) {
    t3kRefresh();
    $('t3kKey').value = '';
    if (!$('settings').open) $('settings').showModal();
    if (focusKey) $('t3kKey').focus();
  }
  $('btnSettings').onclick = function () { openSettings(false); };

  // ---- Settings > Updates: is there a newer version? (update.js, in the main process, asks GitHub)
  // A newer version is announced once in a card of its own; after Later, the green button at the top stays
  function noteUpdate(up) {
    var k = 'updateLater', seen = null; try { seen = localStorage.getItem(k); } catch (e) { /* shown again next time */ }
    $('updNote').hidden = !up || seen === up.version; if (!up) return;
    $('updNoteH').textContent = 'HX-Companion ' + up.version + ' is out'; $('updNoteT').textContent = up.title ? up.title.charAt(0).toUpperCase() + up.title.slice(1) + '.' : 'It opens the download page. Your presets and settings stay.';
    $('updNoteLater').onclick = function () { try { localStorage.setItem(k, up.version); } catch (e) { /* */ } $('updNote').hidden = true; };
    $('updNoteGet').onclick = function () { $('updNote').hidden = true; api.updateOpen(); };
  }
  function showUpdate(u, now) {
    if (!u) return;
    noteUpdate(u.update);
    var up = u.update, st = $('updState'), day = u.last ? new Date(u.last).toLocaleDateString() : '';
    $('btnUpdate').hidden = !up; $('updGet').hidden = !up;
    if (up) { $('btnUpdate').textContent = 'Update ' + up.version; $('updGet').textContent = 'Get ' + up.version + '…'; }
    $('updAuto').checked = u.auto; $('appVer').textContent = 'v' + u.version;
    st.textContent = 'You have ' + u.version + '. ' + (now && u.error ? 'Couldn\'t check just now. ' + u.error + '.'
      : up ? 'Version ' + up.version + ' is out' + (up.title ? ': ' + up.title : '') + '.'
      : u.last ? 'That\'s the newest' + (now ? '.' : ' (checked ' + day + ').') : 'Not checked yet.');
  }
  if (api.stompTest) { document.body.classList.add('stomptest'); }
  // the level meters, Match levels and the compressors' needles need POD Go firmware with VU meters (package.json "meters")
  if (api.meters) document.body.classList.add('meters');
  if (api.testPilot) { document.body.classList.add('testpilot'); $('pilotMark').hidden = false; document.title = APP; }
  if (api.updateDaily) {
    api.updateDaily().then(function (u) { showUpdate(u); }).catch(function () {});
    $('btnUpdate').onclick = function () { openSettings(false); $('updSec').scrollIntoView({ block: 'nearest' }); };
    $('updCheck').onclick = function () {
      var b = $('updCheck'); b.disabled = true; $('updState').textContent = 'Checking…';
      api.updateCheck().then(function (u) { showUpdate(u, true); }).catch(function () { $('updState').textContent = 'Couldn\'t check just now. Try again later.'; })
        .then(function () { b.disabled = false; });
    };
    $('updAuto').onchange = function () { api.updateAuto($('updAuto').checked).then(function (u) { showUpdate(u); }); };
    $('updGet').onclick = function () { api.updateOpen(); };
  } else $('updSec').hidden = true;
  if (api.backupOpen) {
    api.backupPlace().then(function (p) { $('bakPlace').textContent = p; }).catch(function () {});
    $('bakOpen').onclick = function () { api.backupOpen().then(function (p) { $('bakPlace').textContent = p; }).catch(function (e) { $('bakPlace').textContent = 'The folder couldn\'t be opened: ' + String(e.message || e).replace(/^Error invoking remote method '[^']*': (Error: )?/, ''); }); };
  } else $('bakSec').hidden = true;
  $('fwNoteLink').onclick = function (e) { e.preventDefault(); api.openSite(FW_URL); };
  // the built-in guide (index.html #guide); its contents links scroll inside it
  $('btnHelp').onclick = function () { $('guide').showModal(); };
  Array.prototype.forEach.call(document.querySelectorAll('#guide .guidenav a'), function (a) {
    a.onclick = function (e) { e.preventDefault(); var t = document.querySelector(a.getAttribute('href')); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  });
  Array.prototype.forEach.call(document.querySelectorAll('#guide [data-fw]'), function (a) { a.onclick = function (e) { e.preventDefault(); api.openSite(FW_URL); }; });
  $('t3kSave').onclick = function () {
    var k = $('t3kKey').value;
    $('t3kKey').value = '';                        // not kept in the page
    api.t3kSetKey(k).then(function () { t3kRefresh(); status('TONE3000 key saved.'); })
      .catch(function (e) { $('t3kState').textContent = String(e.message || e).replace(/^Error invoking remote method '[^']*': (Error: )?/, ''); });
  };
  $('t3kKey').onkeydown = function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); $('t3kSave').click(); } };
  $('t3kSignOut').onclick = function () {
    api.t3kSignOut().then(function () {
      t3kRefresh(); status('Signed out of TONE3000 on this Mac.');
      var n = Object.keys(t3kCred).length;
      if (n && window.confirm('Also delete the TONE3000 credits kept for ' + n + ' IR slot' + (n > 1 ? 's' : '') + '?\n\nThey show who made each capture. The captures stay on the ' + unitName() + ' either way.'))
        return api.t3kClearCredits().then(loadCredits).then(function () { status('Signed out of TONE3000; the slot credits are deleted.'); });
    });
  };
  $('t3kClear').onclick = function () { api.t3kClearKey().then(function () { t3kRefresh(); status('TONE3000 key removed.'); }); };
  t3kRefresh();
  // "From TONE3000…" next to the capture import. TONE3000's tone picker opens in a small window inside the app (or the
  // browser, if Google sign-in needs it); the tone's NAM A2 Lite capture is then downloaded, converted and put in a
  // free IR slot on its own (hooks.importCaptures, as for .nam files). Several A2 Lite captures: tick boxes first.
  // None: say so and offer another pick. Sign-in, tokens and downloads stay in the main process (t3k.js).
  var LICENCE = { t3k: 'TONE3000 licence', 'cc-by': 'CC BY', 'cc-by-sa': 'CC BY-SA', 'cc-by-nc': 'CC BY-NC', 'cc-by-nc-sa': 'CC BY-NC-SA',
                  'cc-by-nd': 'CC BY-ND', 'cc-by-nc-nd': 'CC BY-NC-ND', cco: 'CC0' };
  var GEAR = { amp: 'Amp', 'amp-cab': 'Amp + cab', pedal: 'Pedal', outboard: 'Outboard', cab: 'Cab', space: 'Space', experimental: 'Experimental' };
  var t3kBusy = false, t3kPicked = null;
  // A2 models on TONE3000 often carry no size: an A2 .nam is usually a SlimmableContainer with every size inside, and
  // the converter takes its 3-channel (Lite) model. So every model counts unless its size says it's a smaller one.
  function liteOf(r) { return r.models.filter(function (m) { return !/^(feather|nano|custom)$/i.test(m.size || ''); }); }
  // credits kept for each IR slot (t3k.js credit()): the chain and block card show the tone a NAM block plays
  var t3kCred = {}, t3kPics = {};
  function loadCredits() { return api.t3kCredits().then(function (c) { t3kCred = c || {}; if (S.preset) { renderChain(); renderBlock(); } }).catch(function () {}); }
  function namSlot(b) { return namP() ? namP().toSlot(b.values[6]) : 0; }
  function namCredit(b) { return b && isNamM(b.model) && b.values ? t3kCred[credKey(namSlot(b))] || null : null; }
  function t3kPic(url, img) {                    // pictures come through the main process as data: URLs (memory only)
    img.hidden = true;
    var done = function (d) { if (d) { img.src = d; img.hidden = false; } };
    if (url in t3kPics) return done(t3kPics[url]);
    api.t3kImage(url).then(function (d) { t3kPics[url] = d || null; done(d); }).catch(function () {});
  }
  loadCredits();

  // "From TONE3000…": not signed in, the welcome (full logo, what it's for, Continue); signed in, the user's own lists
  // with "Browse TONE3000" (TONE3000's picker) always there. A tone opens its card: image, details, its captures.
  function fromTone3000() {
    if (t3kBusy) { status('TONE3000 is already open: pick a tone there, or close its window and try again.', true); return Promise.resolve(); }
    return t3kRefresh().then(function (st) {
      if (!st.hasKey) { status(st.dev ? T3K_MISSING : 'This build of the Companion has no TONE3000 app ID.', true); if (st.dev) openSettings(true); return; }
      if (!(hooks.connected && hooks.connected())) { var m = 'Connect the device first: TONE3000 captures go straight to its IR slots.'; status(m, true); window.alert(m); return; }
      if ($('t3kPick').open) $('t3kPick').close();
      showUnitName();
      t3kHome(st.signedIn ? 'lists' : 'welcome');
    });
  }
  var t3kKind = 'favorited', t3kPage = 1;
  function t3kHome(mode) {
    $('t3kWelcome').hidden = mode !== 'welcome'; $('t3kLists').hidden = mode === 'welcome';
    if (!$('t3kHome').open) $('t3kHome').showModal();
    if (mode === 'welcome') return;
    api.t3kMe().then(function (u) {
      $('t3kMeName').textContent = u.username || u.name || 'your TONE3000 account';
      $('t3kMeAvatar').hidden = !u.avatar; if (u.avatar) $('t3kMeAvatar').src = u.avatar;
    }).catch(t3kSignedOut);
    t3kLoad(t3kKind, 1);
  }
  function t3kSignedOut(e) {
    var m = t3kErr(e);
    if (/not signed in|expired/i.test(m)) { t3kRefresh(); t3kHome('welcome'); }
    else $('t3kListNote').textContent = m;
  }
  function t3kLoad(kind, page) {
    t3kKind = kind; t3kPage = page;
    Array.prototype.forEach.call(document.querySelectorAll('.t3ktabs [data-kind]'), function (b) { b.setAttribute('aria-selected', String(b.dataset.kind === kind)); });
    var grid = $('t3kGrid'); if (page === 1) grid.innerHTML = '';
    $('t3kMore').hidden = true; $('t3kListNote').textContent = 'Loading…';
    api.t3kList(kind, page).then(function (j) {
      if (kind !== t3kKind) return;
      j.tones.forEach(function (t) { grid.appendChild(t3kCard(t)); });
      $('t3kMore').hidden = j.page >= j.pages;
      var what = { favorited: 'favourited', created: 'made', downloaded: 'downloaded' }[kind];
      $('t3kListNote').textContent = grid.children.length ? '' :
        'No NAM tones you\'ve ' + what + ' yet. Use Browse to find more captures in the whole TONE3000 library.';
    }).catch(t3kSignedOut);
  }
  function t3kCard(t) {
    var c = document.createElement('button'); c.type = 'button'; c.className = 't3ktone';
    var im = document.createElement('div'); im.className = 'pic';
    if (t.image) { var i = document.createElement('img'); i.src = t.image; i.alt = ''; im.appendChild(i); }
    var info = document.createElement('div'); info.className = 'info';
    var ti = document.createElement('b'); ti.textContent = t.title || 'Untitled';
    var me = document.createElement('span'); me.className = 'small'; me.textContent = [GEAR[t.gear] || t.gear, (t.format || '').toUpperCase()].filter(Boolean).join(' · ');
    var by = document.createElement('span'); by.className = 'by small';
    if (t.avatar) { var a = document.createElement('img'); a.src = t.avatar; a.alt = ''; by.appendChild(a); }
    by.appendChild(document.createTextNode(t.username || t.creator || ''));
    info.appendChild(ti); info.appendChild(me); info.appendChild(by);
    c.appendChild(im); c.appendChild(info);
    c.onclick = function () {
      $('t3kListNote').textContent = 'Opening "' + (t.title || 'tone') + '"…';
      api.t3kTone(t.id).then(function (r) {
        t3kPicked = r; $('t3kHome').close();
        showT3k(r, liteOf(r).length ? 'pick' : 'none');
      }).catch(t3kSignedOut);
    };
    return c;
  }
  Array.prototype.forEach.call(document.querySelectorAll('.t3ktabs [data-kind]'), function (b) { b.onclick = function () { t3kLoad(b.dataset.kind, 1); }; });
  $('t3kMore').onclick = function () { t3kLoad(t3kKind, t3kPage + 1); };
  $('t3kContinue').onclick = function () { browseT3k(); };
  $('t3kBrowse').onclick = function () { browseT3k(); };
  // TONE3000's own picker (it signs in first if needed): the whole library
  function browseT3k() {
    if (t3kBusy) return;
    if ($('t3kHome').open) $('t3kHome').close();
      t3kBusy = true;
      status('Pick a tone in the TONE3000 window (sign in if asked).');
      return api.t3kSelect().then(function (r) {
        if (!r || r.canceled) { status('No tone picked on TONE3000.'); return; }
        t3kPicked = r;
        var lite = liteOf(r);
        if (lite.length === 1) return addT3k(r, [{ id: lite[0].id, name: lite[0].name }]);   // the usual case: straight in
        showT3k(r, lite.length ? 'pick' : 'none');
      }).catch(function (e) { status(t3kErr(e), true); })
        .finally(function () { t3kBusy = false; t3kRefresh(); });
  }
  function t3kErr(e) { return String((e && e.message) || e).replace(/^Error invoking remote method '[^']*': (Error: )?/, ''); }
  // the tone card: mode 'pick' (tick boxes), 'none' (no A2 Lite), 'done' (what was added, with credit)
  function showT3k(r, mode, done) {
    var t = r.tone, lite = liteOf(r), box = $('t3kModels');
    $('t3kTitle').textContent = t.title || 'TONE3000 tone';
    $('t3kAvatar').hidden = !t.avatar; if (t.avatar) $('t3kAvatar').src = t.avatar;
    $('t3kBy').textContent = 'by ' + (t.creator || 'unknown');
    $('t3kMeta').textContent = [GEAR[t.gear] || t.gear, (t.format || '').toUpperCase(), LICENCE[t.license] || t.license].filter(Boolean).join(' · ');
    $('t3kImg').hidden = !t.image; if (t.image) $('t3kImg').src = t.image;
    $('t3kDesc').hidden = !t.description || mode === 'done'; $('t3kDesc').textContent = t.description || '';
    box.innerHTML = '';
    if (mode === 'pick') lite.forEach(function (m) {
      var lab = document.createElement('label'); lab.className = 'opt';
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.value = m.id; cb.checked = true; cb.dataset.name = m.name;
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + m.name)); box.appendChild(lab);
    });
    if (mode === 'done') done.added.forEach(function (a) {
      var row = document.createElement('div'); row.className = 'opt';
      row.textContent = '✓ IR slot ' + a.slot + ': ' + a.name; box.appendChild(row);
    });
    var others = r.models.length - lite.length;
    $('t3kNote').textContent = mode === 'pick'
      ? 'This tone has ' + lite.length + ' captures. Each ticked one goes to the next free IR slot on the ' + unitName() + ' (its A2 Lite model).'
      : mode === 'none'
        ? 'This tone has no NAM A2 Lite capture, the only size the ' + unitName() + ' can run' + (function () { var z = r.models.map(function (m) { return m.size; }).filter(Boolean); return z.length ? ' (it has ' + z.join(', ') + ')' : ''; })() + '. Pick another tone.'
        : (done.added.length ? 'On the ' + unitName() + ' now' + (done.knob ? '; the Model knob is set to slot ' + done.added[0].slot : '') + '. Credit for each slot is kept in the app.' : 'Nothing was added.') +
          (done.failed.length ? ' Not added: ' + done.failed.join('; ') : '');
    $('t3kAdd').hidden = mode !== 'pick';
    $('t3kAdd').disabled = false;
    if (!$('t3kPick').open) $('t3kPick').showModal();
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-t3k-home]'), function (a) { a.onclick = function (ev) { ev.preventDefault(); api.t3kOpen('https://www.tone3000.com'); }; });
  $('t3kBy').onclick = function () { if (t3kPicked && t3kPicked.tone.url) api.t3kOpen(t3kPicked.tone.url); };
  $('t3kAgain').onclick = function () { $('t3kPick').close(); fromTone3000(); };
  $('t3kAdd').onclick = function () {
    var picks = Array.prototype.slice.call($('t3kModels').querySelectorAll('input:checked'))
      .map(function (cb) { return { id: +cb.value, name: cb.dataset.name }; });
    if (!t3kPicked || !picks.length) return;
    $('t3kAdd').disabled = true;
    addT3k(t3kPicked, picks);
  };
  // download (memory only), convert and install each pick, record the credit, then show the card
  function addT3k(r, picks) {
    var t = r.tone, added = [], failed = [];
    var one = function (k) {
      if (k >= picks.length) return Promise.resolve();
      var p = picks[k], label = picks.length > 1 ? t.title + ' ' + p.name : (t.title || p.name);
      status('Adding "' + label + '" from TONE3000… (' + (k + 1) + ' of ' + picks.length + ')');
      return api.t3kDownload(p.id).then(function (d) {
        NAM2IR.convert(d.text);                      // check first: the converter's own message if there's no A2 Lite model
        var f = new File([d.text], label.replace(/[\\/:*?"<>|]/g, ' ') + '.nam', { type: 'application/json' });
        return hooks.importCaptures([f]).then(function (slots) {
          if (!slots || !slots.length) { failed.push(p.name); return; }
          added.push({ slot: slots[0], name: label.replace(/[^\x20-\x7e]/g, '').slice(0, 31) });
          return api.t3kCredit({ slot: credKey(slots[0]), toneId: t.id, modelId: p.id, model: p.name, title: t.title, creator: t.creator,
                                 username: t.username, license: t.license, url: t.url, gear: t.gear, format: t.format, image: t.imageUrl || undefined });
        });
      }).catch(function (e) { failed.push(p.name + ': ' + t3kErr(e)); }).then(function () { return one(k + 1); });
    };
    return one(0).then(function () {
      var knob = false;
      if (added.length && S.preset && S.grid) {
        var b = S.preset.block(S.grid);
        if (b && !b.empty && isNamM(b.model)) { setP(S.grid, 6, namP().toVal(added[0].slot), 'float'); dirty(true); knob = true; }
      }
      loadCredits();
      renderBlock();
      status((added.length ? 'Added "' + t.title + '" by ' + (t.creator || 'unknown') + ' to IR slot' + (added.length > 1 ? 's ' : ' ') +
        added.map(function (a) { return a.slot; }).join(', ') + '. Powered by TONE3000.' : 'Nothing added from TONE3000.') +
        (failed.length ? ' Not added: ' + failed.join('; ') : ''), !!failed.length || !added.length);
      showT3k(r, 'done', { added: added, failed: failed, knob: knob });
    });
  }
  setTheme((window.localStorage && localStorage.getItem('theme2')) || 'v2');
  // UIv2: Models / Presets tabs in the left column
  (function () {
    function tab(models) {
      $('v2tabModels').setAttribute('aria-selected', String(models)); $('v2tabPresets').setAttribute('aria-selected', String(!models));
      $('v2models').hidden = !models; $('v2presets').hidden = models;
    }
    if ($('v2tabModels')) { $('v2tabModels').onclick = function () { tab(true); }; $('v2tabPresets').onclick = function () { tab(false); }; }
  })();

  // ---- start
  // Line 6's lists call two cabs "2x12 Match H30"; the second is the one with Greenback 25s, as its symbol and its legacy version say
  function g25(d) { ['', 'WithPan'].forEach(function (x) { var m = d.models && d.models['HD2_CabMicIr_2x12MatchG25' + x]; if (m) m.name = '2x12 Match G25'; }); return d; }
  function useLine6(d) {
    var src = $('modelSrc'), n = $('line6Note');
    if (d && !d.error) {
      L6POD = g25(d); L6 = null; setL6();
      src.textContent = 'Model data: your POD Go Edit (' + d.sym.length + ' models)'; src.onclick = null; src.style.cursor = '';
      n.hidden = true;
      if (S.preset) render();
      return true;
    }
    L6POD = null; L6 = null; setL6();
    src.textContent = 'POD Go Edit not found: click to find it'; src.style.cursor = 'pointer'; src.onclick = findLine6;
    n.hidden = false; n.textContent = 'POD Go Edit wasn\'t found, so blocks show by number. Install POD Go Edit, or ';
    var b = document.createElement('button'); b.className = 'ghost'; b.textContent = 'Find POD Go Edit…'; b.onclick = findLine6;
    n.appendChild(b);
    return false;
  }
  function findLine6() {
    api.line6(true).then(function (d) {
      if (d === null) return;                           // cancelled
      if (!useLine6(d)) status((d && d.error) || 'No model data in that folder.', true);
    });
  }
  function useHxEdit(d) {
    L6HX = d && !d.error ? g25(d) : null;
    if (isHx()) { L6 = null; setL6(); render(); }
  }
  function findHxEdit() {
    api.line6hx(true).then(function (d) {
      if (d === null) return;                           // cancelled
      if (d.error) { status(d.error, true); return; }
      useHxEdit(d); status('Model data: your HX Edit (' + d.sym.length + ' models)');
    });
  }
  api.line6(false).then(useLine6);
  if (api.line6hx) api.line6hx(false).then(useHxEdit);
  fetch('focus-defaults.json').then(function (r) { return r.json(); }).then(function (j) { tones = j; }).catch(function () { tones = null; });
  api.templates().then(function (t) {
    var notes = { 'NAM Blank': 'Volume and NAM only', 'NAM Essentials': 'A compact NAM board', 'NAM Full Board': 'Eight blocks around NAM' };
    templates = t.map(function (x) { return { name: x.name, bytes: x.bytes, note: notes[x.name] || '' }; });
  });
  window.CompanionApp = { holdSaved: holdSaved, namDefaults: namDefaults, isNamModel: isNamM, drawPops: renderEqPop, openGeq: openGeq, drawGeq: drawGeq, closeGeq: closeGeq, geqShown: function () { return S.io === 'glob' || geqOpen(); }, S: S, meters: !!api.meters, hooks: hooks, t3kShow: function (r, mode, done) { showT3k(r, mode || 'pick', done); }, t3kCard: function (t) { return t3kCard(t); }, t3kCredits: function (c) { t3kCred = c; render(); }, picker: picker, putModel: putModel, removeBlock: removeBlock, catalogue: function () { return { list: catalogue(), by: CATBY }; }, loadBlob: loadBlob, render: render, renderBlock: renderBlock, status: status,
    ask: function (title, intro, body, okText, onOk) { return mxDialog(document, title, intro, body, okText, onOk); },   // window.prompt doesn't exist in Electron
    pickSnap: pickSnap, colour: function (i) { return (COLOURS[i] || COLOURS[0])[1]; }, edit: edit, dirty: dirty, mark: mark, chainKey: chainKey, dspSeen: dspSeen, hist: HIST, confirmLose: confirmLose, shows: function (grid) { return grid === S.grid || grid === S.io || !!popFor(grid); }, info: info, isNam: isNamM, namSlot: namSlot,
    compOn: compPick };
  window.__companion = { S: S, openBytes: openBytes, render: render, pickFromBackup: pickFromBackup,
    pad: pad, saves: eqSaves, eqLoad: eqLoad, padTo: function (x, y) { pad.x = x; pad.y = y; applyPad(); renderBlock(); drawPad(); }, wrapper: wrapper, hist: HIST, undo: undo,
    pickIo: pickIo, globalEq: function () { if (hooks.globalEq) hooks.globalEq(); }, geqWin: function () { return geqWin; }, popEq: popEq, popAll: popAll, pops: popList, eqWin: function () { return popLast && !popLast.w.closed ? popLast.w : null; } };   // dev hook for screenshots
})();
