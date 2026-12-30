// The models a POD Go block can hold, built at run time from the user's own POD Go Edit install (PodGo.sym and
// *.models: never copied). For each: block kind, parameter defaults in the order a preset stores them, and cost.
// The rules below were checked against the stock firmware's own tables (2026-12-09): all 569 models the unit offers
// get the same kind and parameter list; cost = load x 100 for all but 4 (three put right in FW_COST; the fourth is NAM's place).
(function (root) {
  'use strict';
  var NOT_STORED = { IrData: 1, Smart: 1 };          // listed in PodGo.sym, not kept in a preset's values
  var HIDDEN = { HD2_EQParametricStereo: 1, HD2_PreampLine62204Mod: 1 };   // not in the unit's model lists
  // The POD Go's IR block (IR 1024, model 125, kind 15 like the cab it stands in for): its five values, then the IR's
  // MD5 in key 27, which is what picks the IR (fretwire docs/pod-go.md "Backups convert"). Offered with the unit's IR
  // list (group 'ir', ir: true), as on the Helix family.
  var NAM_MODEL = 27, NAM_COST = 2850;
  // The unit refuses a total over 9,000 (its own check), and counts 1,000 for itself: 8,000 left for the blocks. Agrees
  // with what it did with real chains (7,975 kept, 8,500 dropped). Command 0x17 reports that total (key 0x53).
  var BUDGET = 8000, UNIT_BASE = 1000;
  var FW_COST = { 9: 2450, 99: 250, 615: 350 };       // the firmware's own cost where POD Go Edit's file differs (ANGL Meteor, Deluxe Comp, Teardrop Bass Q)
  var MAX_FX = 7;
  // one of each of these per preset
  var ONE_OF = { 17: 'amp', 15: 'cab', 26: 'cab', 23: 'fixed EQ', 9: 'FX loop', 13: 'FX loop' };

  // The five effects of the firmware's --hidden-blocks option (podgo/hidden_blocks.py): in the stock POD Go 2.50 with
  // no menu item. That build gives them the preset ids of five Send/Return models no POD Go menu offers (213 214 195
  // 196 217), so a block with one of these ids is either: one of the five (it stores that effect's own number of
  // values), the Send/Return model (2 values), or neither (left read-only). POD Go Edit doesn't know them: their
  // knobs (names, ranges, defaults, in the order a preset stores them: the firmware's slot order, checked against
  // all 582 stock models), list labels and costs (Table 1's, the HX Stomp 3.80's + 15%) are from the firmware.
  var FX5 = [
    { pid: 213, symbol: 'HD2_DelayCosmosEchoStereo', name: 'Cosmos Echo', group: 'delay', kind: 8, cost: 2225,
      params: [
        { n: "Time", t: 'float', d: 0.6, min: 0.15, max: 2, dt: "time" },
        { n: "Ramp", t: 'float', d: 0.75, min: 0, max: 1, dt: "knob" },
        { n: "Feedback", t: 'float', d: 0.38, min: 0, max: 1, dt: "percent" },
        { n: "Wow Fluttr", t: 'float', d: 0.5, min: 0, max: 1, dt: "knob" },
        { n: "Mix", t: 'float', d: 0.5, min: 0, max: 1, dt: "percent" },
        { n: "Level", t: 'float', d: 0, min: -60, max: 6, dt: "db" },
        { n: "Headroom", t: 'float', d: 0, min: -12, max: 12, dt: "db" },
        { n: "Mode", t: 'int', d: 4, min: 0, max: 5, dt: "list", l: ["Head 1", "Head 2", "Head 3", "Head 1 3", "Head 2 3", "Head 1 2 3"] },
        { n: "Bass", t: 'float', d: 0, min: -18, max: 18, dt: "db" },
        { n: "Treble", t: 'float', d: 0, min: -18, max: 18, dt: "db" },
        { n: "FB Tone", t: 'float', d: 0.38, min: 0, max: 1, dt: "knob" },
        { n: "Splice", t: 'float', d: 0, min: 0, max: 1, dt: "knob" },
        { n: "Dry Thru", t: 'bool', d: false },
        { n: "Spread", t: 'float', d: 1, min: 0, max: 1, dt: "knob" },
        { n: "TSync1", t: 'bool', d: false },
        { n: "Time", t: 'int', d: 6, min: 1, max: 19, dt: "list", l: ["1/1", "1/2 Dotted", "1/2", "1/2 Triplet", "1/4 Dotted", "1/4", "1/4 Triplet", "1/8 Dotted", "1/8", "1/8 Triplet", "1/16 Dotted", "1/16", "1/16 Triplet", "1/32 Dotted", "1/32", "1/32 Triplet", "1/64 Dotted", "1/64", "1/64 Triplet"] }] },
    { pid: 214, symbol: 'HD2_DistVitalDistMono', name: 'Vital Dist', group: 'distortion', kind: 1, cost: 1800,
      params: [
        { n: "Gain", t: 'float', d: 1, min: 0, max: 1, dt: "knob" },
        { n: "Filter", t: 'float', d: 0, min: 0, max: 1, dt: "knob" },
        { n: "Level", t: 'float', d: 0.5, min: 0, max: 1, dt: "knob" },
        { n: "Clipping", t: 'int', d: 0, min: 0, max: 2, dt: "list", l: ["Opamp", "Asymmetrical", "Symmetric"] },
        { n: "Octave", t: 'float', d: 0.4, min: 0, max: 1, dt: "knob" }] },
    { pid: 195, symbol: 'HD2_DistVitalBoostMono', name: 'Vital Boost', group: 'distortion', kind: 1, cost: 650,
      params: [
        { n: "Boost", t: 'float', d: 0.5, min: 0, max: 1, dt: "knob" }] },
    { pid: 196, symbol: 'HD2_ReverbNonLinearStereo', name: 'Nonlinear', group: 'reverb', kind: 8, cost: 2950,
      params: [
        { n: "Decay", t: 'float', d: 1, min: 0.05, max: 2, dt: "time" },
        { n: "Predelay", t: 'float', d: 0, min: 0, max: 0.5, dt: "time" },
        { n: "Shape", t: 'int', d: 1, min: 0, max: 7, dt: "list", l: ["Linear", "Logarithmic", "Inverse Log", "Gauss", "Inverse Gauss", "Triangle", "Inverse Triangle", "Full"] },
        { n: "Late Dry", t: 'float', d: 0, min: 0, max: 1, dt: "percent" },
        { n: "Mix", t: 'float', d: 0.5, min: 0, max: 1, dt: "percent" },
        { n: "Level", t: 'float', d: 0, min: -60, max: 6, dt: "db" },
        { n: "Diffusion", t: 'float', d: 0.88, min: 0, max: 1, dt: "percent" },
        { n: "Low Cut", t: 'float', d: 80, min: 19.9, max: 500, dt: "hz" },
        { n: "High Cut", t: 'float', d: 8168.799805, min: 500, max: 20100, dt: "hz" },
        { n: "Mod", t: 'float', d: 0.5, min: 0, max: 1, dt: "knob" },
        { n: "Rate", t: 'float', d: 0.066, min: 0, max: 1, dt: "knob" },
        { n: "Spread", t: 'float', d: 1, min: 0, max: 1, dt: "knob" },
        { n: "TempoSync1", t: 'bool', d: false },
        { n: "Speed", t: 'int', d: 6, min: 1, max: 19, dt: "list", l: ["1/1", "1/2 Dotted", "1/2", "1/2 Triplet", "1/4 Dotted", "1/4", "1/4 Triplet", "1/8 Dotted", "1/8", "1/8 Triplet", "1/16 Dotted", "1/16", "1/16 Triplet", "1/32 Dotted", "1/32", "1/32 Triplet", "1/64 Dotted", "1/64", "1/64 Triplet"] },
        { n: "TempoSync2", t: 'bool', d: false },
        { n: "Speed", t: 'int', d: 6, min: 1, max: 19, dt: "list", l: ["1/1", "1/2 Dotted", "1/2", "1/2 Triplet", "1/4 Dotted", "1/4", "1/4 Triplet", "1/8 Dotted", "1/8", "1/8 Triplet", "1/16 Dotted", "1/16", "1/16 Triplet", "1/32 Dotted", "1/32", "1/32 Triplet", "1/64 Dotted", "1/64", "1/64 Triplet"] },
        { n: "Width", t: 'float', d: 0.318, min: 0, max: 1, dt: "knob" },
        { n: "Manual", t: 'float', d: 0.362, min: 0, max: 1, dt: "knob" },
        { n: "Room Size", t: 'int', d: 2, min: 0, max: 2, dt: "list", l: ["10 m", "20 m", "30 m"] }] },
    { pid: 217, symbol: 'VIC_ReverbDynBloomStereo', name: 'Dynamic Bloom', group: 'reverb', kind: 8, cost: 2425,
      params: [
        { n: "Decay", t: 'float', d: 2, min: 0.1, max: 45.099998, dt: "rt60" },
        { n: "Damping", t: 'float', d: 3720, min: 500, max: 20000, dt: "hz" },
        { n: "Mot Rate", t: 'float', d: 0.2, min: 0, max: 1, dt: "knob" },
        { n: "Rise Time", t: 'int', d: 1, min: 0, max: 2, dt: "list", l: ["Short", "Medium", "Long"] },
        { n: "Mix", t: 'float', d: 0.4, min: 0, max: 1, dt: "percent" },
        { n: "Low Freq", t: 'float', d: 100, min: 20, max: 500, dt: "hz" },
        { n: "Low Gain", t: 'float', d: 0, min: -15, max: 3, dt: "db" },
        { n: "Low Cut", t: 'float', d: 100, min: 19.9, max: 1000, dt: "hz" },
        { n: "High Cut", t: 'float', d: 10000, min: 1000, max: 20100, dt: "hz" },
        { n: "Ducking", t: 'float', d: 0.2, min: 0, max: 1, dt: "knob" },
        { n: "Level", t: 'float', d: 0, min: -60, max: 6, dt: "db" }] }
  ];
  // the firmware's display names and types, as POD Go Edit names the same settings on the stock models
  var FX5_NAME = { TSync1: 'Tempo Sync', 'Wow Fluttr': 'Wow/Flutter', TempoSync1: 'Tempo Sync', TempoSync2: 'Tempo Sync 2' };
  var FX5_DT = { time: 'time_ms', rt60: 'time_sec', knob: 'generic_knob', db: 'volume', hz: 'frequency', list: '' };
  var FX5_BY = {};
  FX5.forEach(function (f) {
    var sync = 0;
    f.params.forEach(function (p) { if (p.l && p.l[0] === '1/1') { sync++; p.n = sync > 1 ? 'Note Sync 2' : 'Note Sync'; } });
    var trails = f.kind === 8;                        // delays and reverbs keep a Trails switch after their knobs
    var types = f.params.map(function (p) { return p.t; }), values = f.params.map(function (p) { return p.d; });
    if (trails) { types.push('bool'); values.push(false); }
    f.def = { model: f.pid, symbol: f.symbol, name: f.name, group: f.group, kind: f.kind, cost: f.cost, values: values,
              types: types, trails: trails, fx5: true };
    f.info = { model: f.pid, symbol: f.symbol, name: f.name, group: f.group, fx5: true,
               params: f.params.map(function (p) {
                 return { name: FX5_NAME[p.n] || p.n, min: p.min, max: p.max, displayType: FX5_DT[p.dt] || p.dt, labels: p.l,
                          valueType: p.t === 'int' ? 0 : p.t === 'bool' ? 2 : 1 }; }) };
    FX5_BY[f.pid] = f;
  });
  // For a block {model, values}: 'fx5' (one of the five), 'stock' (the Send/Return model), 'unknown', or null
  // (not one of these ids).
  function fx5Kind(model, nvals) {
    var f = FX5_BY[model];
    if (!f) return null;
    if (nvals === f.def.values.length) return 'fx5';
    if (nvals === 2) return 'stock';
    return 'unknown';
  }
  function fx5Def(model, nvals) { return fx5Kind(model, nvals) === 'fx5' ? FX5_BY[model].def : null; }
  function fx5Info(model, nvals) { return fx5Kind(model, nvals) === 'fx5' ? FX5_BY[model].info : null; }

  function kindOf(group, s) {
    if (group === 'amp' || group === 'preamp') return 17;
    if (group === 'cabmicirs') return 26;
    if (group === 'cab') return 15;
    if (group === 'sendreturn') return /Stereo/.test(s) ? 13 : 9;
    if (/^HD2_Looper/.test(s)) return 22;
    if (/^HD2_ImpulseResponse/.test(s)) return 15;
    if (/^HD2_Synth\w*Generator/.test(s)) return 24;
    if (/^HD2_EQ_STATIC_/.test(s)) return 23;
    if (/^VIC_Delay(StutterEdit|Ratchet)/.test(s)) return 25;
    if (group === 'delay' || group === 'reverb') return 8;
    return 1;
  }

  // ---- Helix family (HX Edit's files). A preset stores a block's values in Helix.sym's order (IrData not stored),
  // then, not counted in its key 11.3: @trails for delays and reverbs, @mic for the legacy cabs. Checked on 54 blocks
  // read from a Helix Floor (2026-12-19). A model's "devices" list (when it has one) says which units offer it, with
  // the lowest firmware: 2162689 Helix Floor, 2162690 Rack, 2162692 LT, 2162944 the Floor/Rack/LT family,
  // 2162693 HX Effects, 2162694 HX Stomp, 2162699 HX Stomp XL (HX Edit's prefsDialog.xml).
  var HX_FLOOR = [2162689, 2162690, 2162692, 2162944], HX_STOMP = [2162694, 2162699];
  // Block kinds (preset key 9). Seen on the unit: 1 effects, 8 delays and reverbs with trails, 15 legacy cab,
  // 17 amp, 19 IR, 24 (VIC Poly Sustain), 32 cab + mic IR with pan.
  // From Line 6's factory presets: 16 dual legacy cab, 18 amp + legacy cab, 31 cab + mic IR, 33 amp + cab + mic IR. HX_KIND holds per-symbol kinds that a rule
  // can't give (filled from the unit and .hlx evidence); hxKind returns null for a model whose kind isn't known,
  // and such a model isn't offered.
  // Kinds: models the POD Go also has take the POD Go's rule (kindOf, checked against its firmware's tables), which
  // also matches every one of those seen on the Helix. Helix-only models get a kind only where the unit has shown it
  // (HX_KIND) or the rule is plain (effects 1, delays and reverbs with trails 8); the rest aren't offered yet: HX_ONLY
  // names them, and so is any model past HX_KNOWN (Helix.sym's length in HX Edit 3.80), which came after this list.
  // Until 1.0.9 the user's POD Go Edit was asked instead, so without it Pitch/Synth and Preamp were empty.
  // IR 1024 Mono: kind 19, seen on the Helix Floor and the HX Effects (hxfx-ir-1.bin, 2026-12-20). It also needs the IR's
  // MD5 from the unit's IR list (preset key 27), so it's offered only where that list was read (group 'ir').
  var HX_KIND = { VIC_DelayPolySustainMono: 24, VIC_DelayPolySustainStereo: 24, HD2_ImpulseResponse1024Mono: 19, HD2_ImpulseResponse2048Mono: 20 };   // 20, and 22 for every looper: the block menus in the 3.80 firmware (HX Effects and Helix Floor, 2026-12-29)
  var HX_SKIP = /^HD2_ImpulseResponse(?!(1024|2048)Mono$)|^ShufflingLooper|^VIC_LooperShuffling|^HD2_AppDSPFlow|^P34_|^HD2_EQ_STATIC/;   // need data from the unit, aren't blocks, or (the Shuffling Looper) not yet seen in a preset from a pedal
  // Send, Return and FX Loop: each model has its own kind, read from the block menus in the 3.80 firmware (HX Effects, Stomp,
  // Stomp XL and Helix Floor all agree, 2026-12-26). HX Edit gives the stereo ones no load: the firmware's own costs.
  // An FX Loop keeps a Trails switch after its knobs. Loops 3 and 4 exist on the Helix only.
  var HX_LOOPS = { HD2_ReturnMono1: 2, HD2_ReturnMono2: 3, HD2_ReturnMono3: 4, HD2_ReturnMono4: 5, HD2_ReturnStereo1_2: 6, HD2_ReturnStereo3_4: 7,
                   HD2_FXLoopMono1: 9, HD2_FXLoopMono2: 10, HD2_FXLoopMono3: 11, HD2_FXLoopMono4: 12, HD2_FXLoopStereo1_2: 13, HD2_FXLoopStereo3_4: 14,
                   HD2_SendMono1: 25, HD2_SendMono2: 26, HD2_SendMono3: 27, HD2_SendMono4: 28, HD2_SendStereo1_2: 29, HD2_SendStereo3_4: 30 };
  var HX_LOOP_COST = { HD2_FXLoopStereo1_2: 173, HD2_FXLoopStereo3_4: 173, HD2_ReturnStereo1_2: 186, HD2_ReturnStereo3_4: 186, HD2_SendStereo1_2: 130, HD2_SendStereo3_4: 130 };
  // The HX Effects' own DSP sum, read from its 3.80 firmware (2026-12-26): it starts at 1500 for the unit itself, adds each
  // block's cost and refuses more than 9000, so blocks have 7500. All 424 models it holds cost what HX Edit says but the IR;
  // two preamps differ in our build's own table.
  // A looper costs nothing there: the unit's own figure stays the same with or without one (6 and 1 Switch, on the pedal 2026-12-29)
  var FX_BASE = 1500, FX_ROOM = 7500, FX_COST = { HD2_ImpulseResponse1024Mono: 250, HD2_ImpulseResponse2048Mono: 250, HD2_PreampLine6Oblivion: 2700, HD2_PreampLine6Clarity: 1700 };
  function fxShare(total) { return (total - FX_BASE) / FX_ROOM * 100; }     // the total the unit reports, as a share of the blocks' room
  var HX_KNOWN = 833;
  var HX_ONLY = {};
  ['L6SPB_PolyPitchMono', 'L6SPB_PolyDowntuneMono', 'L6SPB_PolyWhamMono', 'L6SPB_PolyBassWhamMono', 'L6SPB_12StringMono',
    'VIC_PitchTwelveStringMono', 'VIC_PitchBoctaverStereo', 'L6SPB_InfSustainMono', 'VIC_DelayStutterEditMono', 'VIC_DelayRatchetMono',
    'HD2_PreampPVVitriolCrunch', 'HD2_PreampPVVitriolLead', 'HD2_PreampPVVitriolClean', 'HD2_PreampEVPanamaRed', 'HD2_PreampEVPanamaBlue']
    .forEach(function (s) { HX_ONLY[s] = true; });
  function hxKind(group, sym, m, model) {
    if (HX_KIND[sym] !== undefined) return HX_KIND[sym];
    if (group === 'sendreturn') return HX_LOOPS[sym] || null;
    if (/Looper/.test(sym)) return 22;
    if (group === 'amp') return 17;
    if (group === 'cab') return 15;
    if (group === 'cabmicirs') return 31;             // a single newer cab: 24 in Line 6's own Helix and Stomp presets (3.80 firmware files, 2026-12-26)
    if (group === 'cabmicirswithpan') return null;    // only ever half of a dual cab (kind 32)
    if ((group === 'delay' || group === 'reverb') && hasTrails(m)) return 8;
    if (group === 'delay' || group === 'reverb' || group === 'preamp' || group === 'pitch-synth')
      return HX_ONLY[sym] || model >= HX_KNOWN ? null : kindOf(group, sym);
    return 1;
  }
  function hasTrails(m) { return !!(m && (m.params || []).some(function (p) { return p.symbolicID === '@trails'; })); }
  function verNum(v) { return typeof v === 'string' ? parseInt(v, 16) >>> 16 : 0; }   // 0x03790000 -> 0x0379
  function offeredOn(m, fw, ids) {
    if (!m.devices) return true;
    return m.devices.some(function (d) { return (ids || HX_FLOOR).indexOf(d.id) >= 0 && (!fw || verNum(d.version) <= fw); });
  }
  function buildHx(L6, fw, ids, two, costs, halves) {   // two: a unit with Sends and Returns 1 and 2 only
    var out = [];
    L6.sym.forEach(function (e, model) {
      var m = e && L6.models[e.symbol];
      if (!m || !m.group || m.group === 'io' || HX_SKIP.test(e.symbol) || !offeredOn(m, fw, ids) || (two && HX_LOOPS[e.symbol] && /[34]$/.test(e.symbol))) return;
      var kind = halves && m.group === 'cabmicirswithpan' ? 32 : hxKind(m.group, e.symbol, m, model);
      if (kind === null) return;
      var byId = {};
      (m.params || []).forEach(function (p) { byId[p.symbolicID] = p; });
      var values = [], types = [];
      var push = function (p) {
        var d = p.default, t = p.valueType === 2 ? 'bool' : p.valueType === 0 ? 'int' : 'float';
        types.push(t); values.push(t === 'bool' ? !!d : t === 'int' ? Math.round(+d || 0) : +d || 0);
      };
      var bad = false;
      e.parameters.forEach(function (n) { if (NOT_STORED[n] || (kind === 22 && !byId[n])) return; if (!byId[n]) bad = true;   // a looper's running state isn't stored
         push(byId[n] || {}); });
      if (bad) return;                                // a stored value HX Edit doesn't describe: not offered
      var tail = 0;
      var trails = !!byId['@trails'] && (kind === 8 || /^HD2_FXLoop/.test(e.symbol));
      if (trails) { push(byId['@trails']); tail++; }
      if (kind === 15 && byId['@mic']) { push(byId['@mic']); tail++; }
      out.push({ model: model, symbol: e.symbol, name: m.name || e.symbol, group: kind === 19 || kind === 20 ? 'ir' : m.group, ir: kind === 19 || kind === 20, kind: kind,
                 cost: costs && kind === 22 ? 0 : (costs && costs[e.symbol]) || HX_LOOP_COST[e.symbol] || Math.round((m.load || 0) * 100), values: values, types: types, trails: trails, tail: tail,
                 stereo: /Stereo$/.test(e.symbol) });
    });
    return out;
  }
  // The dual cabs of a Helix or HX Stomp: one block holding two cabs, the second under pair. A new one starts with the same cab
  // twice, on its defaults. Kind 32, two of the models "with pan"; kind 16, two legacy ones (Line 6's own presets, 2026-12-26).
  function duals(L6, fw, device) {
    if (!L6 || L6.family !== 'helix' || device === 'hxfx') return [];
    var ids = device === 'stomp' ? HX_STOMP : null, out = [];
    var add = function (d, kind) {
      out.push(Object.assign({}, d, { kind: kind, dual: true, half: d.cost, cost: d.cost * 2, pair: { model: d.model, values: d.values.slice(), types: d.types.slice(), tail: d.tail } }));
    };
    buildHx(L6, fw, ids, true, null, true).forEach(function (d) {
      if (d.group === 'cabmicirswithpan') add(Object.assign(d, { group: 'cabmicirs' }), 32); else if (d.kind === 15) add(d, 16);
    });
    return out;
  }
  // a block's own load: both cabs of a dual one, and an amp's cab
  function costOf(b, cat) { var c = cat[b.model], two = b.cab > 0 && cat[b.cab]; return (c ? c.half || c.cost : 0) + (two ? two.half || two.cost : 0); }
  // per DSP, the blocks' own loads (%): [dsp1, dsp2]. n: grid positions a DSP (20 Helix Floor, 22 HX Effects)
  function usageHx(blocks, cat, n) {
    var per = [0, 0]; n = n || 20;
    blocks.forEach(function (b) { if (!b.empty && cat[b.model]) per[Math.floor(b.grid / n)] += costOf(b, cat) / 100; });
    return per;
  }
  // cap: how much of HX Edit's 100% a DSP takes for blocks (lower on the HX Effects, which has its own overhead)
  function checkHx(blocks, grid, def, cat, n, cap) {
    var rest = blocks.filter(function (b) { return b.grid !== grid; }); n = n || 20; cap = cap || 100;
    var per = usageHx(rest.concat([{ grid: grid, empty: false, model: def.model, cab: def.pair ? def.pair.model : def.cab }]), cat, n), d = Math.floor(grid / n);
    var ret = returnWhy(rest.map(function (b) { return !b.empty && cat[b.model] ? cat[b.model].symbol || '' : ''; }), (cat[def.model] || {}).symbol || ''); if (ret) return ret;
    if (per[d] > cap) return 'That would need about ' + Math.round(per[d] / cap * 100) + '% of ' + (n === 20 ? 'DSP ' + (d + 1) : 'the DSP') + ' for the blocks alone.';
    return null;
  }

  // HX Effects: what one preset holds at most, from HX Edit's guide (2026-12-26): one looper, one polyphonic effect, two
  // single 1,024-point IRs (a 2,048 or a dual one counts as two), and one block for each Return. The amps' own limit is the app's.
  var FX_POLY = { VIC_FeedbackSim: 1, L6SPB_InfSustain: 1, VIC_DelayPolySustain: 1, L6SPB_PolyChorus: 1, L6SPB_12String: 1, L6SPB_PolyBassWham: 1,
                  L6SPB_PolyDowntune: 1, L6SPB_PolyPitch: 1, L6SPB_PolyWham: 1, VIC_PitchTwelveString: 1 };
  function returnsOf(s) { var m = /^HD2_(?:FXLoop|Return)(?:Mono|Stereo)(\d)(?:_(\d))?/.exec(s); return m ? [m[1]].concat(m[2] ? [m[2]] : []) : []; }
  // each Return feeds one block in a preset, on every unit. rest: the other blocks' symbols
  function returnWhy(rest, s) {
    var used = [].concat.apply([], rest.map(returnsOf)), clash = returnsOf(s).filter(function (r) { return used.indexOf(r) >= 0; })[0];
    return clash ? 'Return ' + clash + ' is already used by another block in this preset' : null;
  }
  function irWeight(s) { return !/^HD2_ImpulseResponse/.test(s) ? 0 : /2048|Dual/.test(s) ? 2 : 1; }
  function limitFx(blocks, grid, def, cat) {
    var s = def.symbol || '', rest = blocks.filter(function (b) { return !b.empty && b.grid !== grid; }).map(function (b) { return (cat[b.model] || {}).symbol || ''; });
    if (/Looper/.test(s) && rest.some(function (x) { return /Looper/.test(x); })) return 'The HX Effects takes one looper in a preset';
    if (FX_POLY[s] && rest.some(function (x) { return FX_POLY[x]; })) return 'The HX Effects takes one polyphonic effect in a preset';
    var w = irWeight(s);
    if (w && w + rest.reduce(function (n, x) { return n + irWeight(x); }, 0) > 2) return 'The HX Effects takes two 1,024-point IRs in a preset, or one 2,048 or dual IR';
    return returnWhy(rest, s);
  }

  // fw: the preset's firmware (0x0380 for 3.80) for a Helix one; device: 'stomp', 'hxfx' or null
  function build(L6, fw, device) {
    var out = [];
    if (!L6 || !L6.sym) return out;
    if (L6.family === 'helix') return buildHx(L6, fw, device === 'stomp' ? HX_STOMP : null, device === 'hxfx' || device === 'stomp', device === 'hxfx' ? FX_COST : null);
    L6.sym.forEach(function (e, model) {
      var m = e && L6.models[e.symbol];
      if (!m || !m.group || m.group === 'io' || HIDDEN[e.symbol]) return;
      var byId = {};
      (m.params || []).forEach(function (p) { byId[p.symbolicID] = p; });
      var values = [], types = [];
      e.parameters.forEach(function (n) {
        if (NOT_STORED[n] || (!byId[n] && /^HD2_Looper/.test(e.symbol))) return;   // a looper keeps the four settings POD Go Edit shows, not its running state
        var p = byId[n] || {}, d = p.default;
        var t = p.valueType === 2 ? 'bool' : p.valueType === 0 ? 'int' : 'float';
        types.push(t);
        values.push(t === 'bool' ? !!d : t === 'int' ? Math.round(+d || 0) : +d || 0);
      });
      var trails = byId['@trails'];                  // stored after the knobs, not counted in the knob total
      if (trails) { types.push('bool'); values.push(!!trails.default); }
      var mic = byId['@mic'], old15 = !trails && mic && kindOf(m.group, e.symbol) === 15;   // the older cabs' microphone: last, not counted either (read from a pedal 2026-12-25)
      if (old15) { types.push('int'); values.push(Math.round(+mic.default || 0)); }
      var cost = model === NAM_MODEL ? NAM_COST : FW_COST[model] || Math.round((m.load || 0) * 100);
      var ir = /^HD2_ImpulseResponse/.test(e.symbol);
      out.push({ model: model, symbol: e.symbol, name: m.name || e.symbol, group: ir ? 'ir' : m.group, ir: ir,
                 kind: kindOf(m.group, e.symbol), cost: cost, values: values, types: types, trails: !!trails });
      if (old15) out[out.length - 1].tail = 1;
    });
    return out;
  }

  // What a chain uses, and whether adding (or swapping in) model def at grid would break the unit's rules.
  // blocks: [{grid, empty, model, kind}]; cat: model -> entry (for costs). Returns null if fine, else a reason.
  function usage(blocks, cat) {
    var fx = 0, cost = 0, one = {};
    blocks.forEach(function (b) {
      if (b.empty) return;
      var c = fx5Def(b.model, b.values ? b.values.length : -1) || cat[b.model]; cost += c ? c.cost : 0;
      if (ONE_OF[b.kind]) one[ONE_OF[b.kind]] = (one[ONE_OF[b.kind]] || 0) + 1; else fx++;
    });
    return { fx: fx, cost: cost, one: one };
  }
  // cost units as a share (%) of what the POD Go has for blocks: 100% is full
  function share(cost) { return cost / BUDGET * 100; }
  function unitShare(total) { return share(total - UNIT_BASE); }        // the total the unit reports, on the same scale
  // the DSP free for the block at grid (%), counting what is there now as free
  function room(blocks, grid, cat) { return 100 - share(usage(blocks.filter(function (b) { return b.grid !== grid; }), cat).cost); }
  function check(blocks, grid, def, cat) {
    var rest = blocks.filter(function (b) { return b.grid !== grid; });
    var u = usage(rest.concat([{ grid: grid, empty: false, model: def.model, kind: def.kind, values: def.values }]), cat);
    var what = ONE_OF[def.kind];
    if (what && u.one[what] > 1) return 'This preset already has ' + (what === 'amp' ? 'an ' : 'a ') + what + ': the POD Go allows one. Change that block instead, or remove it first.';
    if (!what && u.fx > MAX_FX) return 'The POD Go allows ' + MAX_FX + ' effects besides the amp, cab, fixed EQ and FX loop.';
    if (u.cost > BUDGET) return 'Not enough DSP: that would take it to ' + share(u.cost).toFixed(1) + '%.';
    return null;
  }

  // The POD Go stores six of its EQs as two models each, with the same settings: an ordinary effect (one of the 7), and the
  // preset's own fixed EQ (HD2_EQ_STATIC_, one per preset, not one of the 7, 3% whichever it is). Parametric is fixed only
  // here: NAM has the ordinary one's place. mergeEq shows each once (the ordinary one, .alt the fixed one); choose says which
  // of the two goes in at grid, or why neither can.
  function mergeEq(list) {
    var fixed = {}, own = {}, bare = function (s) { return s.replace(/^HD2_(EQ_STATIC_|EQ)?/, ''); };
    list.forEach(function (d) { if (d.kind === 23) fixed[bare(d.symbol)] = d; else if (d.group === 'eq') own[bare(d.symbol)] = d; });
    return list.filter(function (d) { return d.kind !== 23 || !own[bare(d.symbol)]; })
      .map(function (d) { return d.group === 'eq' && d.kind !== 23 && fixed[bare(d.symbol)] ? Object.assign({}, d, { alt: fixed[bare(d.symbol)] }) : d; });
  }
  function choose(blocks, grid, d, cat) {
    if (!d.alt) return { def: d, why: check(blocks, grid, d, cat) };
    var cur = blocks.filter(function (b) { return b.grid === grid && !b.empty; })[0], ce = cur && cat[cur.model];
    var order = ce && ce.group === 'eq' && cur.kind !== 23 ? [d, d.alt] : [d.alt, d];      // an ordinary EQ stays one; else the fixed place first: it saves one of the 7
    for (var i = 0; i < 2; i++) if (!check(blocks, grid, order[i], cat)) return { def: order[i], why: null };
    var taken = blocks.some(function (b) { return !b.empty && b.grid !== grid && b.kind === 23; });
    return { def: d, why: check(blocks, grid, d, cat) + (taken ? ' Its fixed EQ is in use too: change that block instead.' : '') };
  }
  function isSame(d, model) { return d.model === model || !!d.alt && d.alt.model === model; }

  var api = { share: share, unitShare: unitShare, fxShare: fxShare, FX_ROOM: FX_ROOM, room: room, mergeEq: mergeEq, choose: choose, isSame: isSame, duals: duals, costOf: costOf, build: build, usageHx: usageHx, checkHx: checkHx, limitFx: limitFx, HX_KIND: HX_KIND, hxKind: hxKind, usage: usage, check: check, kindOf: kindOf, BUDGET: BUDGET, MAX_FX: MAX_FX, ONE_OF: ONE_OF, NAM_MODEL: NAM_MODEL,
              FX5: FX5, fx5Kind: fx5Kind, fx5Def: fx5Def, fx5Info: fx5Info };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGBlocks = api;
})(this);
