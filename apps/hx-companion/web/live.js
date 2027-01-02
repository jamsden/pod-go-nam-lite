// POD Go Companion: the connected POD Go. Reads its Factory and User preset lists, opens any preset, sends knob
// changes to the edit buffer as you make them, and saves to a slot when asked (backup of the slot first, then
// write, then read back to check). Commands used: 0x17 current, librarian 0x01 list, 0x14 load, 0x16 read (with
// the six-snapshot marker), 0x1e set parameter, 0x15 set edit buffer (block changes, saving) + 0x46 save as.
// A backup is put back only as picked presets, each checked before and after it's saved, never the whole of it in one go.
(function () {
  'use strict';
  var A = window.CompanionApp, C = window.PGCodec, P = window.PGPreset, X = window.PGHxtra, E = window.PGEdits, U = window.PODGOUSB, B = window.PGBlocks, api = window.companion;
  // no backup files from the demo's pretend pedal
  if (api) api = Object.assign({}, api, { unitBackup: function (label, bytes, whole) { return L.demo ? Promise.resolve({ path: 'no file, as this is the demo' }) : window.companion.unitBackup(label, bytes, whole).then(function (r) { if (r && !whole) L.keptIn = r.moved ? r.dir : null; return r; }); } });
  // the file a copy went to: its name, or all of where it is when the computer blocked Documents
  if (api && api.backupPlace) api.backupPlace().then(function (p) { L.place = p; }).catch(function () {});     // shown before a save
  function keptAs(bk) { return bk.moved ? bk.path + ', as this computer blocked the usual folder' : bk.path.split(/[\\/]/).pop(); }
  var $ = function (id) { return document.getElementById(id); };
  var PODGO_LISTS = [{ id: 0, name: 'Factory', short: 'F' }, { id: 1, name: 'User', short: 'U' }];
  var HX_LISTS = [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) { return { id: i, name: 'Set list ' + (i + 1), short: String(i + 1) }; });
  var SETLISTS = PODGO_LISTS;
  // HX-Companion (2026-12-19): the same live link for a Helix Floor. Knobs go as 0x1e (block id = grid number,
  // as MORF-X does on the Helix), block changes as a whole edit buffer (0x15: tried on the owner's Helix with them
  // present, read back identical) and saving as 0x46 (tried the same day). POD Go-only parts (IR list, six
  // snapshots, the five extra effects, hybrid layouts) are skipped on a Helix.
  // HX Effects (0x4245): one list of 128 presets, 01A-32D, no set lists. Copy, paste, live changes and saving work
  // on any of them, and so do the preset tools (READ_ONLY keeps the rest off).
  // The HX Stomp test version (main.js STOMP, built with stomp-test.config.js): connects to a Stomp or Stomp XL and nothing
  // else, and only looks. podgo-usb.js refuses every other command for them (LOOK), whatever this file does.
  var STOMP = !!(api && api.stompTest), STOMP_UNITS = [0x4246, 0x4253];
  var HX_UNITS = STOMP ? STOMP_UNITS : [0x4248, 0x4245], READ_ONLY = STOMP ? STOMP_UNITS : [0x4245];
  // HX Effects writes: knobs (0x1e), block changes (0x15) and Save to device (0x46) were each proven on 23A with the
  // owner (2026-12-19 and 20: identical read-backs), and limited to it until the owner lifted that on 2026-12-22.
  // Swap, rename, duplicate and delete use the same select, write, save and read back (FX_MANAGE, 2026-12-26).
  var FX_KNOBS = true;
  var FX_BLOCKS = true;
  var FX_SAVE = true;
  var FX_MANAGE = true;
  function canManage() { return !L.ro || !!(L.fx && FX_MANAGE && L.blocks && L.save); }
  var FX_IRS = true;           // captures (and TONE3000) into the HX Effects' IR store: empty slots only, checked first
  function fxSlotOk(setlist, slot) { return !setlist && Number.isInteger(slot) && slot >= 0 && slot < 128; }   // one list, 01A-32D
  var FX_LISTS = [{ id: 0, name: 'Presets', short: 'P' }];
  function DEV() { return L.st ? L.st : L.fx ? 'HX Effects' : L.hx ? 'Helix' : 'POD Go'; }
  // Copy only reads, so it works on every unit. Paste writes.
  function canPasteAt(setlist, slot) { return !L.ro || !!(L.fx && L.blocks && L.save && fxSlotOk(setlist, slot)); }
  var NO_PASTE = 'Paste isn\'t available for that slot';
  function roNote() { A.status('The ' + DEV() + ' is read-only in HX-Companion for now: changes stay here and nothing is sent to it.', true); }
  // the six-snapshot marker: the POD Go always, an HX Effects whose build tag says it has six (L.fx6)
  function rd() { return L.st && L.bank ? rdBanks() : L.pg.readPreset(!L.hx || !!L.fx6); }
  // An HX Stomp with HXtra's six snapshots. What it plays is read without 4-6, and reading it while one of those plays makes it go to 1-3
  // and back, which can be heard. So 4-6 come from the stored preset, as last saved, and while they play all of it does.
  // L.bank: what the pedal last said of its snapshots (null: no such firmware). L.bankFrom: where the preset shown came from.
  // L.kept: the preset with all six as the app last knew them, and the slot it is in. pr follows every change made since (setMirror), so a
  // snapshot of 4-6 still shows what was changed in it, saved or not, once another plays. known: 4-6 in it came from the pedal.
  async function rdBanks() {
    var pg = L.pg, b = await pg.snapBanks();
    if (!b) throw Object.assign(new Error('The ' + DEV() + ' didn\'t say which snapshot is playing.'), { keep: true });
    L.bank = b;
    var moved = function () { return Object.assign(new Error('The ' + DEV() + ' changed preset while it was being read.'), { keep: true, moved: true }); };
    var node = function (x) { return !!x && !!C.get(C.split(x).sections, X.KEY_SNAPS); };
    var c0 = await pg.current(), c = c0, mem = L.can.blockRead && L.kept && L.kept.setlist === c0.setlist && L.kept.slot === c0.preset ? L.kept : null;
    var done = function (blob, known) {
      var pr = E.label(P.open(blob), b); if (b.made) pr.ownBank();
      var out = pr.raw(); L.kept = { setlist: c.setlist, slot: c.preset, blob: out, pr: mem && mem.pr, known: known, sure: mem ? mem.sure : !c0.edited || !b.made }; return out;    // sure: nothing of 4-6 was changed on the pedal before the app looked      // (pr until this read is shown: it may be dropped for a change made meanwhile)
    };
    if (!b.made) {                                   // none yet: shown as the pedal makes them
      var plays = await pg.readPreset(false); c = await pg.current(); if (c.preset !== c0.preset || c.setlist !== c0.setlist) throw moved();
      L.bankFrom = 'live'; return done(X.withDefaults(plays, P, C) || plays, true);
    }
    // A stored slot is read only once the pedal has been quiet for a while, and only if it is still on that preset with 4-6 in it. One slot
    // of an HX Stomp was found empty after presets were switched with the app connected (2027-01-01); that a read did it isn't shown.
    if (!mem) { await pg.quiet(1500); c = await pg.current(); b = await pg.snapBanks(); }
    if (!b || !b.made || c.preset !== c0.preset || c.setlist !== c0.setlist) throw moved();
    L.bank = b;
    var stored = mem ? null : await pg.readStored(c.setlist, c.preset), known = mem ? mem.known : node(stored);
    var base = mem ? (mem.pr ? mem.pr.raw() : mem.blob) : node(stored) ? stored : stored && X.withDefaults(stored, P, C) || stored;
    if (node(base)) base = P.open(base).ownBank().raw();
    if (b.live) {
      if (!base) throw Object.assign(new Error('Snapshots 4-6 are playing and this preset was never saved. Save it on the ' + DEV() + ' to see it here.'), { keep: true });
      var on = node(base) && L.can.blockRead ? await playingNow(pg, base, b.current, c) : null;     // (bankFrom only once it's read: until then what is shown, and may be edited, is what was)
      L.bankFrom = on ? 'blocks' : known ? 'stored' : 'unsaved'; L.blocksOf = on ? b.current : null;
      return done(on || base, known);
    }
    var now = await pg.readPreset(false), all = node(base) ? X.withBank(now, base, C) : null;
    L.bankFrom = all && known ? 'both' : 'unsaved';
    return done(all || X.withDefaults(now, P, C) || now, !!all && known);
  }
  function keepMirror() { if (L.kept && !L.kept.pr) L.kept.pr = L.mirror; }     // a read that isn't shown: what is known stays what it was
  function setMirror(blob) { L.mirror = L.st ? P.open(blob) : null; if (L.kept) L.kept.pr = L.mirror; }
  // The stored preset with what each block is set to now, or null when that can't be had: the pedal doesn't answer for its blocks, or has others
  async function playingNow(pg, kept, snap, c) {
    var infos = {}, bl = P.open(kept.slice()).blocks().filter(function (b) { return !b.empty; });
    for (var i = 0; i < bl.length; i++) {
      try { infos[bl[i].grid] = await pg.slotInfo(bl[i].grid); }
      catch (e) { if (!/refused/.test(e.message)) throw e; L.can.blockRead = false; return null; }
    }
    var b = await pg.snapBanks(), now = await pg.current();
    if (!b || b.current !== snap || now.preset !== c.preset || now.setlist !== c.setlist) throw Object.assign(new Error('The ' + DEV() + ' changed snapshot while it was being read.'), { keep: true, moved: true });
    var pr = E.overlay(P, kept.slice(), infos, snap); return pr ? pr.raw() : null;
  }
  function bankNote() {
    if (!(L.st && L.bank) || L.bankFrom === 'live') return '';
    if (L.can.blockRead) return L.bankFrom === 'unsaved' ? ' Snapshots 4-6 aren\'t saved in it yet: each shows its own settings once it is picked.' : L.bankFrom === 'stored' ? ' Shown as last saved: its blocks were changed on the ' + DEV() + ' since.' : '';
    return L.bankFrom === 'unsaved' ? ' Snapshots 4-6 aren\'t saved in it yet: save the preset on the ' + DEV() + ' to see them as they are.' : L.bankFrom === 'both' ? ' Snapshots 4-6 are shown as last saved.' : ' Shown as last saved: changes not saved on the ' + DEV() + ' aren\'t here.';
  }
  // Going between 1-3 and 4-6, and saving, aren't always announced, and what is announced counts 0-2: so it is asked, every second and a half.
  var bankTimer = null;
  function bankSoon(ms) { clearTimeout(bankTimer); if (L.pg && L.st && L.bank) bankTimer = setTimeout(bankLook, ms); }
  function bankLook() {
    var pg = L.pg, u = A.S.unit; if (!pg || !L.bank) return;
    if (!u || L.busy || L.selecting || L.snapping || L.loading || L.rescuing || L.connecting) { bankSoon(500); return; }
    q(async function () { return [await pg.snapBanks(), await pg.current()]; }).then(function (r) {
      var b = r[0], c = r[1], was = L.bankSeen, S = A.S;
      if (L.pg !== pg || !b || S.unit !== u || L.selecting || L.snapping) return;
      if (c.preset !== u.slot || c.setlist !== u.setlist) return;       // another preset: its own message sees to that
      L.bank = b; L.bankSeen = { made: b.made, live: b.live, edited: c.edited, says: JSON.stringify([b.names, b.colours]) };
      if (b.current !== L.liveSnap) { L.liveSnap = b.current; if (S.preset && S.preset.snapshots()[b.current]) { S.snap = b.current; A.render(); } unitSnap = true; }
      // just saved there: not read for a moment (a slot read right after a save came back damaged on a POD Go)
      var saved = was && was.edited && !c.edited;
      if (saved) { if (!(L.kept && L.kept.known && L.kept.sure)) L.kept = null; L.justSaved = true; if (L.can.knobs && !L.pending.size && !L.flushing && !editTimer) A.dirty(false); }
      if (unitSnap || saved || (was && (was.made !== b.made || was.live !== b.live || was.says !== L.bankSeen.says))) { clearTimeout(unitTimer); unitTimer = setTimeout(refreshFromUnit, saved ? 1500 : 150); }
    }).catch(lost).finally(function () { if (L.pg === pg) bankSoon(1500); });
  }
  // The whole preset to the unit's edit buffer, and proof that it got there: now and then a POD Go ends up with an empty one instead
  // (2026-12-28). Then once more, and if it is empty again an error, so an empty preset is never saved over a good one. -> what the unit holds
  // A preset over the DSP limit comes back empty every time (POD Go, same day): before, what was in the edit buffer, then goes back, and the
  // error carries it (e.back).
  function filled(blob) { return P.open(blob.slice()).blocks().filter(function (b) { return !b.empty; }).length; }
  async function put(blob, before) {
    var want = filled(blob), back, had = null;
    for (var i = 0; i < 2; i++) {
      await L.pg.writeEditBuffer(blob); back = await rd();
      if (!want || filled(back)) return back;
      try { console.error('[empty after sending] try ' + (i + 1)); } catch (x) {}
      await sleep(700);
    }
    if (before && filled(before)) { await L.pg.writeEditBuffer(before); had = await rd(); if (!filled(had)) had = null; }
    throw Object.assign(new Error('the ' + DEV() + ' came back with an empty preset, twice: this one may be over its DSP limit. Nothing was saved.' +
      (had ? '' : ' Load the preset again on the ' + DEV() + '.')), { keep: true, back: had });
  }
  function mismatch() {                                    // a POD Go preset on a Helix, a Helix Floor one on an HX Effects, ...
    var pr = A.S.preset;
    return !!(pr && (!!pr.helix !== !!L.hx || (L.hx && (pr.lay ? pr.lay.device : '') !== (L.st ? 'stomp' : L.fx ? 'hxfx' : 'helix'))));
  }
  var FREE = 'New Preset';
  var MAX_BLOB = 60000;
  var L = { pg: null, can: X.can(null), fw: null, lists: {}, full: {}, tab: 1, pending: new Map(), sentAt: {}, flushing: false, selecting: false, warnedSnap: false };

  // every request to the unit goes through one queue: the editor stream takes one request at a time
  var chain = Promise.resolve();
  function q(fn) { var p = chain.then(fn); chain = p.catch(function () {}); return p; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function slotLabel(setlist, slot) { var s = SETLISTS.find(function (x) { return x.id === setlist; }); return (s ? s.name : 'Set list ' + setlist) + ' ' + slotName(slot); }
  function nameAt(setlist, slot) { var l = L.lists[setlist]; return l && l[slot] ? l[slot].name : ''; }

  // ---- connect
  async function connect(ev, demo) {                 // demo: a pretend pedal instead (demo.js), by its id
    if (L.connecting) return;                         // a second click while the first is still opening the device
    if (L.pg) return disconnect();
    if (!A.confirmLose()) return;
    A.status('Connecting…');
    L.connecting = true; $('btnConnect').disabled = true;
    try {
      L.demo = demo || null;
      L.pg = demo ? window.PGDemo.open(demo, { P: P, U: U, models: demoModels, group: function (m) { return L.demoBy && L.demoBy[m]; } }) : await U.connect(navigator.usb, { devices: U.DEVICES.filter(function (d) { return (d.family === 'podgo' && !STOMP) || HX_UNITS.indexOf(d.productId) >= 0; }), others: STOMP ? [] : U.OTHERS, otherName: api && api.otherUnit }); L.blank = null;
      L.hx = !!(L.pg.device && L.pg.device.family === 'helix');
      L.fx = !!(L.pg.device && L.pg.device.productId === 0x4245);
      L.st = L.pg.device && STOMP_UNITS.indexOf(L.pg.device.productId) >= 0 ? L.pg.device.name : null;
      L.ro = !!(L.pg.device && (READ_ONLY.indexOf(L.pg.device.productId) >= 0 || L.st));
      L.knobs = L.fx && FX_KNOBS; L.blocks = L.fx && FX_BLOCKS;
      L.save = L.fx && FX_SAVE;
      L.bank = L.bankSeen = L.bankFrom = L.kept = L.mirror = null; L.can = X.can(null);
      if (L.st) {                                      // before the first read of what it plays. Edits only when asked for (main.js STOMP_EDIT), and in the demo
        L.bank = await q(function () { return L.pg.snapBanks(); });
        L.can = X.can(L.bank, !!L.bank && !!(L.demo || (api && api.stompEdit)) && await q(function () { return L.pg.allowEdits(); }));
        L.knobs = L.can.knobs; L.save = L.can.save;
      }
      if (L.save && L.fx) {                                    // only ever to one of its 128 slots
        var sa = L.pg.saveAs.bind(L.pg);
        L.pg.saveAs = function (slot, name, setlist) { return fxSlotOk(setlist, slot) ? sa(slot, name, setlist) : Promise.reject(Object.assign(new Error('the ' + DEV() + ' has no such preset slot'), { keep: true })); };
      }
      L.irs = L.fx && FX_IRS;
      if (L.irs) {                                     // an IR goes only into a slot the unit's own IR list shows empty
        var iu = L.pg.irUpload.bind(L.pg);
        L.pg.irUpload = async function (slot, name, blob) {
          var now = await L.pg.irList({ noBrowse: true });
          var there = now.filter(function (x) { return x.slot === slot; })[0];
          if (there) throw Object.assign(new Error('IR slot ' + (slot + 1) + ' on the ' + DEV() + ' holds "' + there.name + '"; nothing written'), { keep: true });
          return iu(slot, name, blob, false);
        };
      }
      if (L.ro) (L.blocks ? [] : ['writeEditBuffer']).concat(L.save ? [] : ['saveAs'], ['restore'], L.irs ? [] : ['irSelect', 'irUpload', 'irRename', 'irDelete'], L.knobs ? [] : ['setParam', 'setParams']).forEach(function (k) {
        L.pg[k] = function () { return Promise.reject(Object.assign(new Error('the ' + DEV() + ' is read-only in HX-Companion for now'), { keep: true })); };
      });
      SETLISTS = L.fx ? FX_LISTS : L.hx ? HX_LISTS : PODGO_LISTS; L.tab = L.hx ? 0 : 1; L.lists = {}; L.full = {};
      document.body.classList.add('live'); $('btnGeq').hidden = !L.pg.hasGlobalEq || !L.pg.hasGlobalEq(); $('btnGeq').title = 'The ' + DEV() + '\'s own EQ: it changes the sound of every preset'; L.meter = false; $('btnVu').hidden = true; document.body.classList.toggle('hxunit', L.hx);
      L.pg.onNotify(onNote);
      if (L.hx) {                                      // the Helix's firmware, from what it is playing
        L.fw = null; L.fx6 = false;
        var held = P.open(await q(rd)), fwv = held.firmware(); L.fx6 = L.fx && !!(held.fxMods() & 32); L.fxVu = L.fx && !!(held.fxMods() & 64); L.hxVersion = (fwv >> 8) + '.' + (fwv & 0xff).toString(16);
      } else {
        L.fw = await q(function () { return L.pg.firmware(); });
        if (L.fw) L.fw.fx5 = null;                       // the five extra effects: not known until a read or a check shows it
      }
      var cur = await q(function () { return L.pg.current(); });
      if (L.st) { SETLISTS = [{ id: cur.setlist, name: 'Presets', short: 'P' }]; L.tab = cur.setlist; }   // one list; its number as the unit gives it
      else if (L.hx && !L.fx) cur.setlist in { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1 } && (L.tab = cur.setlist);
      await loadLists();
      if (!L.hx || L.fx) await loadIrs();          // HX Effects too: the list read alone (2026-12-20, fx_irlist.py)
      var bad = null;
      try { await readCurrent(cur); } catch (e) { if (!e.keep) throw e; bad = e; }
      if (A.meters && !L.hx && L.fw && L.fw.tag !== undefined) {   // (Test Pilot) our firmware: does it have the level meter? Without it the pedal refuses, and there's no button
        try { var lv = await q(function () { return L.pg.level(); }); L.meter = true; meterShown(); L.gain = lv.gain !== undefined; L.gainBad = 0; if (L.gain) { gainLoop(L.pg); needles(); } } catch (e) { if (!L.pg) throw e; }
      }
      if (A.meters && L.fxVu) {                        // (Test Pilot) an HX Effects whose build tag says it has the meters: they open in a window of their own
        try { var fl = await q(function () { return L.pg.level(); }); L.meter = true; L.vuBad = fl.state < 0; $('btnVu').hidden = false; L.gain = fl.gain !== undefined; L.gainBad = 0; if (L.gain) { gainLoop(L.pg); needles(); } } catch (e) { if (!L.pg) throw e; }
      }
      $('btnConnect').textContent = L.demo ? 'Leave the demo' : 'Disconnect'; $('btnDemo').hidden = true; $('btnConnect').classList.add('on');
      $('btnSaveUnit').hidden = !!L.ro && !L.save;
      if (bad) { A.status(bad.message, true); return; }
      if (L.st && L.can.knobs) { A.status('Connected: ' + DEV() + ' firmware ' + L.hxVersion + ' with HXtra. Knobs, block on/off, footswitches and snapshot names and colors go to it straight away; Save to device keeps them. Nothing else is sent to it.' + bankNote()); return; }
      if (L.ro && (L.knobs || L.blocks)) { A.status('Connected: ' + DEV() + ' firmware ' + L.hxVersion + '. ' + (L.knobs && L.blocks ? 'Changes' : L.blocks ? 'Block changes' : 'Knob changes') + ' here play on the ' + DEV() + ' straight away; ' + (L.save ? 'nothing is stored on it until you use Save to device.' : 'Save to device is off.')); return; }
      if (L.st) { A.status('Connected: ' + DEV() + ' firmware ' + L.hxVersion + ', look-only: nothing is written to it. Picking a preset or snapshot here selects it on the ' + DEV() + '.' + bankNote() + ' When you\'re done: Presets tab, Copy test report.'); return; }
      if (L.ro) { A.status('Connected: ' + DEV() + ' firmware ' + L.hxVersion + ', read-only: picking a preset or snapshot here selects it on the unit, but no changes are sent to it.'); return; }
      if (L.hx) { A.status('Connected: Helix firmware ' + L.hxVersion + '. Changes here play on the Helix straight away; nothing is stored on it until you use Save to device.'); return; }
      var mods = fwMods();
      A.status('Connected: ' + DEV() + ' firmware ' + (L.fw ? L.fw.version : '?') + (mods ? (mods.length ? ', our build with ' + mods.join(', ') : ', our build') :
        (L.fw && L.fw.sixSnap ? ', six snapshots' : L.fw && L.fw.sixSnap === null ? ' (six-snapshot firmware: shows once a preset with snapshots 5 and 6 is read)' : '') + ' (no build tag: stock or an older build, so its mods are guessed)') + '.');
    } catch (e) {
      if (!L.pg && /No device selected|user gesture/i.test((e && e.message) || '')) A.status('No device found. Connect your pedal by USB, quit HX Edit or POD Go Edit, then try again.', true);
      else lost(e);
    }
    finally {
      L.connecting = false; $('btnConnect').disabled = false; if (!L.pg) L.demo = null;
      if (L.demo) A.status('Demo: a pretend ' + DEV() + (L.can && L.can.knobs ? ' with HXtra: knobs and block on/off can be changed' : L.st ? ', look-only as in the app today' : '') + '. It makes no sound, and nothing in it is kept. ' + (Object.keys(L.demoBy || {}).length ? 'Leave the demo to connect your own pedal.' : 'Its presets are empty because the blocks come from ' + (L.hx ? 'HX Edit' : 'POD Go Edit') + ', which isn\'t on this computer.'));
    }
  }
  // The capture names: the unit's user IRs, by slot (the NAM block's Model knob shows them). Read only; a unit
  // that doesn't answer just leaves the knob showing slot numbers.
  async function loadIrs() {
    try {
      var list = await q(function () { return L.pg.irList({ noBrowse: L.hx }); }), names = {};
      list.forEach(function (x) { names[x.slot + 1] = x.name; });
      A.S.irNames = names; A.S.irList = list; L.capCache = {};
    } catch (e) { A.S.irNames = null; A.S.irList = null; console.warn('IR list: ' + e.message); }
  }
  A.hooks.keptIn = function () { return L.demo ? null : L.keptIn; };       // where the copies go when Documents is blocked
  A.hooks.connected = function () { return !!L.pg; };
  // the level meter's readings go through the same queue, and wait while a preset or snapshot is changing
  A.hooks.metered = function () { return !!(L.pg && L.meter); };
  function meterShown() { if (!window.PGMatch || !window.PGMatch.state.open) return; if (L.meter && window.PGLevel) window.PGLevel.show(true); window.PGMatch.draw(); }   // on the Levels page already
  if (window.PGLevel) window.PGLevel.start = function () {
    var pg = L.pg; if (!pg || (L.hx && !L.fx) || !L.meter) return;
    window.PGLevel.open(function () { return L.busy || L.selecting || L.snapping ? null : q(function () { if (L.pg !== pg) throw new Error('not connected'); return pg.level().then(SEEN); }); },
      function () { return A.S.unit ? [A.S.unit.setlist, A.S.unit.slot, A.S.snap].join('/') : ''; });
  };
  $('btnVu').onclick = function () { if (window.PGLevel) window.PGLevel.window(DEV()); };
  // the needles and their notes are offered only while a pedal that reports its levels is connected
  A.hooks.gained = function () { return !!(A.meters && L.pg && (!L.hx || L.fx) && L.gain); };
  function needles() { if (A.S.preset) { A.render(); A.drawPops(); } }
  // the needle of the compressor on show: the pedal follows that block, and its values come with the level. When the level card is
  // open too, one reading serves both (seen).
  var seen = null, SEEN = function (r) { seen = { r: r, t: performance.now() }; return r; };
  A.hooks.gainNote = function (c) {
    if (!A.hooks.gained()) return '';
    if (c.level) return !c.on ? 'Off in this snapshot, so the needle rests.' : c.other ? 'One drawn meter moves at a time. Click this one to move its needle.' : 'The needle shows the level coming out of the pedal.';
    return !c.on ? 'Off in this snapshot, so the needle rests.' : c.other ? 'The pedal reports one compressor at a time. Click this one to move its needle.' : c.meters > 1 ? 'What hangs from the top is each band\'s real gain reduction, from the pedal.' : c.bands > 1 ? 'The needle shows the band with the most real gain reduction, from the pedal.' : 'The needle shows this block\'s real gain reduction, from the pedal.';
  };
  async function gainLoop(pg) {
    var grid = 0, asked = 0, n = null, at = 0, box = null, none = false, round = 0;
    while (L.pg === pg) {
      await sleep(grid || box ? Math.max(15, 45 - (performance.now() - round)) : 60); round = performance.now(); var c = A.compOn && A.compOn(), level = !!(c && c.level), want = c && c.on && !level ? c.grid : 0, now = performance.now();
      if (L.busy || L.selecting || L.snapping || L.matching || L.connecting) continue;
      try {
        if (want !== grid || (want && now - asked > 1000)) {   // asked again each second: a new preset or model on the pedal drops it
          await q(function () { if (L.pg !== pg) throw new Error('not connected'); return pg.followGain(want); }); if (want !== grid) n = null; grid = want; asked = now;
        }
        if (!want && !(level && c.on)) { if (box) { box.gain(null); box = null; } continue; }
        var r = seen && now - seen.t < 55 ? seen.r : SEEN(await q(function () { if (L.pg !== pg) throw new Error('not connected'); return pg.level(); }));
        if (n !== null && r.gn !== n) at = performance.now(); if (n === null) at = 0; n = r.gn;
        if (c.box !== box) { if (box) box.gain(null); box = c.box; none = false; }
        var live = level ? r.state >= 0 : r.grid === grid && performance.now() - at < 400; if (live || !none) box.gain(!live ? null : level ? [Math.max(r.l, r.r) - window.PGLevel.ref()] : r.gain); none = !live;
      } catch (e) { if (L.pg !== pg) return; if (++L.gainBad > 3) { L.gain = false; if (c) c.box.gain(null); needles(); return; } }
    }
  }
  A.hooks.canPlay56 = function () { return !!(L.hx ? L.fx6 : L.fw && L.fw.sixSnap); };
  // Match levels (match.js): visit the snapshots and collect the pedal's level in each, then put everything back as it was. With usb, the
  // pedal's edit buffer gets this same preset with its input set to USB 3/4 for as long as it takes. Nothing is saved.
  A.hooks.matchRun = function (o) { return (L.matching = matchRun(o).finally(function () { L.matching = null; })); };
  async function matchStop() { if (!L.matching) return; if (window.PGMatch) window.PGMatch.state.run = 0; try { await L.matching; } catch (e) { /* said in the card */ } }   // the pedal's input goes back before we leave
  var HEARD = -40;   // dB: the riff is getting through
  async function matchRun(o) {
    var pg = L.pg, S = A.S; if (!pg || L.hx || !S.unit || !S.preset || mismatch()) throw new Error('Connect a POD Go and open one of its presets first.');
    for (var w = 0; w < 60 && (L.pending.size || L.flushing || editTimer || L.selecting || L.snapping); w++) await sleep(50);
    var was = liveSnap(), mine = S.preset.save(), swapped = false, pr = S.preset, home = S.unit, left = false;
    var still = async function () { var c = await q(function () { return pg.current(); }); if (c.preset !== home.slot || c.setlist !== home.setlist) { left = true; throw new Error('The pedal changed preset, so measuring stopped.'); } };
    if (!sixSure(pr)) throw new Error('This preset has snapshots 5 and 6, which this firmware can\'t play.');
    L.selecting = true;
    try {
      // a snapshot never used takes whatever was playing before it: it's given now what Match will write there, so that is what's measured
      var t = P.open(mine.slice()), filled = t.useSnaps(); if (o.usb) t.setSource(4);
      if (o.usb || filled) { swapped = true; await q(function () { return pg.writeEditBuffer(t.save()); }); }
      for (var k = 0; k < o.snaps.length && o.go(); k++) {
        var i = o.snaps[k], list = [], n = null, t0, r; o.at(i, true);
        await q(function () { return pg.selectSnapshot(i); }); await sleep(o.usb ? 900 : 600);
        // about one time in six the pedal hears nothing of a sound just opened (seen 2026-12-25), or next to nothing (-47 dB for -7, 2026-12-28):
        // open it again until it does. A preset that really is that quiet costs three tries.
        for (var tries = 0; !k && o.usb && tries < 4 && o.go(); tries++) {
          var top = -Infinity; for (var e = 0; e < 5 && top < HEARD; e++) { await sleep(120); r = await q(function () { return pg.level(); }); top = Math.max(top, r.l, r.r); }
          if (top >= HEARD || tries === 3) break; await o.again(); await sleep(300);
        }
        for (t0 = performance.now(); o.go();) {
          r = await q(function () { return pg.level(); }); if (r.state < 0) throw new Error('The POD Go\'s level meter isn\'t running. Turn the pedal off and on, then connect again.');
          if (r.n !== n) {
            window.PGLevel.feed(r);
            if (n !== null && (o.usb || list.length || Math.max(r.l, r.r) > -60)) { if (!list.length) { t0 = performance.now(); o.at(i, false); } list.push([r.l, r.r]); }
            n = r.n;
          }
          if (list.length && performance.now() - t0 >= o.seconds * 1000) break;
          if (!list.length && performance.now() - t0 > (o.usb ? 4000 : 20000)) throw new Error(o.usb ? 'The pedal gave no readings.' : 'Nothing heard. Play, and try again.');
          await sleep(20);
        }
        await still(); if (o.go()) o.got(i, list, t.paramIn(11, 1, i));
      }
    } finally {
      try {
        if (L.pg === pg && !left) try { await still(); } catch (e) { if (!left) throw e; }
        if (L.pg === pg && !left) {                   // never into another preset; with what was changed here meanwhile
          if (swapped) await q(function () { return pg.writeEditBuffer(S.preset === pr ? pr.save() : mine); });
          await q(function () { return pg.selectSnapshot(was); }); L.liveSnap = was;
          L.lastBuffer = await q(function () { return rd(); });
        }
      } finally { setTimeout(function () { L.selecting = false; if (left && L.pg === pg && !S.dirty) readCurrent().catch(lost); }, 600); }
    }
  }
  // ---- the Global EQ card (POD Go, Helix): read when it's opened, and again when a global setting changes on the pedal. Changes made in
  // the card go out as they're made (the newest value of each), then it's read back to show what the pedal really has.
  var geqT = null, geqOut = new Map(), geqBusy = false, geqN = 0, geqAt = 0;
  function sameGeq(a, b) { return !!(a && b && a.vals && b.vals) && a.on === b.on && a.vals.every(function (v, i) { return Math.abs(v - b.vals[i]) <= 1e-4 * Math.max(1, Math.abs(v)); }); }
  function geqSoon(ms) { clearTimeout(geqT); geqT = setTimeout(readGeq, ms); }
  async function readGeq() {
    var pg = L.pg, n = geqN; if (!pg || L.fx) return;
    if (geqBusy || performance.now() - geqAt < 400) { geqSoon(450); return; }   // still being changed here
    var g; try { g = await q(function () { return pg.globalEq(); }); } catch (e) { g = { error: e.message }; }
    if (L.pg !== pg) return;
    if (n !== geqN) { geqSoon(450); return; }         // changed here while it was read: that answer is old
    if (sameGeq(g, A.S.geq)) return;                  // nothing new: leave the card (and a hand on it) alone
    A.S.geq = g; if (g.vals && !A.S.geqWas) A.S.geqWas = { on: g.on, vals: g.vals.slice() };
    A.drawGeq();
  }
  async function sendGeq() {
    if (geqBusy) return; geqBusy = true;
    var pg = L.pg, bad = null;
    try {
      while (geqOut.size && L.pg === pg && pg) {
        var k = geqOut.keys().next().value, v = geqOut.get(k); geqOut.delete(k);
        await q(function () { return pg.setGlobalEq(k, v); }); geqAt = performance.now();
      }
    } catch (e) { bad = e; geqOut.clear(); } finally { geqBusy = false; }
    if (L.pg !== pg || !pg) return;
    if (bad) { A.status('The ' + DEV() + ' didn\'t take the Global EQ change: ' + bad.message, true); A.S.geq = null; }
    geqSoon(500);
  }
  A.hooks.globalEqSet = function (k, v) { if (!L.pg || L.ro || L.fx) return; geqN++; geqAt = performance.now(); geqOut.set(k, v); sendGeq(); };
  A.hooks.globalEq = function () { if (!L.pg || L.ro || L.fx || !A.S.preset) return; if (!A.geqShown()) A.S.geq = null; A.openGeq(); readGeq(); };
  A.hooks.globalEqRead = function () { A.S.geq = null; A.drawGeq(); readGeq(); };
  var geqTold = null;                                // the pedal says so often while a knob turns: one read for each tenth of a second
  function geqEvent() { if (!geqTold) geqTold = setTimeout(function () { geqTold = null; if (A.geqShown()) readGeq(); }, 100); }
  $('btnGeq').onclick = function () { A.hooks.globalEq(); };
  A.hooks.devName = DEV;
  A.hooks.hxtra = function () { return !!(L.pg && L.bank); };      // the pedal answers as HXtra does
  A.hooks.lookOnly = function () { return !!(L.pg && L.st && !L.can.knobs); };
  // ---- a capture's input level: nam2ir.js puts 0.5, -0.5, 3 at the start of a NAM capture's IR, and in word 5
  // 10^(-input_level_dbu/20), or 0 when the .nam gave none. The NAM block trims its input by that, so at Input 5.0
  // the unit's input drives the model as the capture's own interface did. -> { nam, dbu (null: none) }
  function capOf(blob) {
    var f = new Float32Array(blob.buffer.slice(blob.byteOffset, blob.byteOffset + 32));
    if (f[0] !== 0.5 || f[1] !== -0.5 || f[2] !== 3) return { nam: false };
    return { nam: true, dbu: f[5] > 0 ? -20 * Math.log10(f[5]) : null };
  }
  // read once per slot and name (cleared when the IR list is reloaded); cb(info) or cb({ error })
  A.hooks.capLevel = function (n, cb) {
    var name = A.S.irNames && A.S.irNames[n];
    if (!irOk() || !name) return false;
    L.capCache = L.capCache || {};
    var key = n + ':' + name, c = L.capCache[key];
    if (c && c.info) { cb(c.info); return true; }
    if (c) { c.cbs.push(cb); return true; }
    c = L.capCache[key] = { cbs: [cb] };
    q(function () { return L.pg.irRead(n - 1); }).then(function (r) { c.info = capOf(r.blob); },
      function (e) { delete L.capCache[key]; c.info = { error: e.message }; })
      .then(function () { c.cbs.forEach(function (f) { try { f(c.info); } catch (x) {} }); c.cbs = []; });
    return true;
  };
  A.hooks.capText = function (info) {
    if (info.error) return 'Couldn\'t read this capture\'s input level (' + info.error + ').';
    if (!info.nam) return 'This slot holds an ordinary IR, not a NAM capture.';
    if (info.dbu === null) return 'Not calibrated: this capture doesn\'t say what level it was made at, so Input 5.0 isn\'t matched to anything. Set Input by ear.';
    return 'Calibrated: made at ' + (info.dbu >= 0 ? '+' : '') + info.dbu.toFixed(1) + ' dBu. At Input 5.0 your guitar hits it as hard as the capture\'s own rig hit the amp; turn Input up to drive it harder.';
  };
  A.hooks.loadIrs = function () { return L.pg ? loadIrs() : Promise.resolve(); };
  // ---- adding NAM captures: each .nam converted here (nam2ir.js, the converter page's code: the same bytes as
  // tools/nam2ir.py) and written to the first empty IR slot of 1-101 (the NAM block's Model range), named after
  // the file. Never over an IR that's there. -> the slots written (1-based)
  function wavData(wav) {
    var v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength), p = 12;
    while (p + 8 <= wav.length) {
      var id = String.fromCharCode(wav[p], wav[p + 1], wav[p + 2], wav[p + 3]), n = v.getUint32(p + 4, true);
      if (id === 'data') return wav.slice(p + 8, p + 8 + n);
      p += 8 + n + (n & 1);
    }
    throw new Error('the converted file has no samples');
  }
  A.hooks.importCaptures = async function (files) {
    if (!L.pg) { A.status('Connect the ' + DEV() + ' first: captures are added straight to its IR slots.', true); return []; }
    if (!A.S.irList) await loadIrs();
    if (!A.S.irList) { A.status('The ' + DEV() + ' didn\'t list its IRs, so no free slot is known. Nothing added.', true); return []; }
    var added = [], bad = [];
    for (var f = 0; f < files.length; f++) {
      var file = files[f], name = file.name.replace(/\.nam$/i, '').replace(/[^\x20-\x7e]/g, '').slice(0, 31), data;
      try { data = wavData(NAM2IR.convert(await file.text()).wav); }
      catch (e) { bad.push(file.name + ': ' + e.message); continue; }
      var used = {}; A.S.irList.forEach(function (x) { used[x.slot] = 1; });
      var top = L.fx ? 128 : 101;                     // the NAM block's Model range: POD Go 1-101, HX Effects 1-128
      var slot = -1; for (var s = 0; s < top; s++) if (!used[s]) { slot = s; break; }
      if (slot < 0) { bad.push(file.name + ': IR slots 1-' + top + ' are all in use'); break; }
      A.status('Adding "' + name + '" to IR slot ' + (slot + 1) + '… (' + (f + 1) + ' of ' + files.length + ')');
      try {
        await q(function () { return L.pg.irUpload(slot, name, data, false); });
        A.S.irList.push({ slot: slot, name: name }); A.S.irNames[slot + 1] = name; added.push(slot + 1);
      } catch (e) { bad.push(file.name + ': ' + e.message); if (!L.pg) break; }
    }
    if (L.pg) await loadIrs();
    A.status((added.length ? 'Added ' + added.length + ' capture' + (added.length > 1 ? 's' : '') + ' (IR slot' + (added.length > 1 ? 's ' : ' ') + added.join(', ') + ').' : 'No captures added.') +
      (bad.length ? ' Not added: ' + bad.join('; ') : ''), !!bad.length);
    return added;
  };
  async function disconnect() {
    await matchStop();
    var pg = L.pg; L.pg = null;
    try { if (pg) await pg.close(); } catch (e) { /* already gone */ }
    offline(L.demo ? 'The demo is over. Its last preset stays open here.' : 'Disconnected. The preset stays open here.');
  }
  // A preset from the unit that this app can't read: say so, but keep the connection (the USB link is fine).
  // Six-snapshot firmware: L.fw.sixSnap true (a read has shown key 14), false (it didn't keep 5 and 6), or null
  // (not known yet: a four-snapshot preset reads the same on stock firmware). Any read with key 14 settles it.
  // The POD Go's "what's playing" reply stops at snapshot 4 (index 3), even on the six-snapshot firmware: on 5 or 6
  // it still says 4. The edit buffer it sends does say 5 or 6 (seen on the owner's unit 2026-12-21), so when the
  // reply says 4 and the preset has six, the edit buffer decides.
  function playing(reported, pr) {
    if (L.st && L.bank) return L.bank.current;        // its usual answer counts 0-2 in 4-6 too
    if (reported !== 3 || !pr || !pr.hasSix || !pr.hasSix()) return reported;
    var c = pr.current();
    return c === 4 || c === 5 ? c : reported;
  }
  function sawRead(blob) { if (L.fw && L.fw.sixSnap !== true && U.snapshots56(blob)) L.fw.sixSnap = true; }
  // The five extra effects (--hidden-blocks firmware, blocks.js FX5) reuse five Send/Return preset ids. The unit
  // fits every block it loads to its own model: missing values get defaults, a block with too many is emptied
  // (seen on the unit 2026-12-16). So a block with one of those ids, as the unit sends it, shows which model the
  // firmware has there: the effect's own number of values, or the Send/Return model's 2.
  // A POD Go build tag (builds.json tags.podgo, written by podgo/build_podgo.py since 2026-12-20): the unit copies
  // the firmware's version string into every preset. "v2.01-19-g6e98f" + 2 hex digits of bits: 1 NAM, 2 VU meters, 16 the five
  // extra effects, 32 six snapshots, 64 capture names, 128 Splash (the boot screen). Stock and older builds carry "...g6e98447".
  // the mods a tagged POD Go build says it has, in words (null: no tag, so not known)
  var TAG_NAMES = [[1, 'NAM'], [2, 'VU meters'], [16, 'the five extra effects'], [32, 'six snapshots'], [64, 'capture names'], [128, 'the Splash boot screen']];
  function fwMods() {
    if (!L.fw || L.hx || L.fw.tag === undefined) return null;
    return TAG_NAMES.filter(function (x) { return L.fw.tag & x[0]; }).map(function (x) { return x[1]; });
  }
  A.hooks.fwMods = function () { return L.pg ? fwMods() : null; };
  function podTag(pr) {
    var m = pr.buildTag && /^v2\.01-19-g6e98f([0-9a-f]{2})$/.exec(pr.buildTag());
    if (!m || !L.fw) return null;
    var bits = parseInt(m[1], 16);
    L.fw.tag = bits; L.fw.fx5 = !!(bits & 16);
    if (bits & 32) { L.fw.sixSnap = true; L.fw.sixAssumed = false; } else L.fw.sixSnap = false;
    return bits;
  }
  function fx5Seen(pr) {
    if (!L.fw) return;
    if (L.fw.tag === undefined && podTag(pr) !== null) return;   // the tag says it; no need to guess from blocks
    if (L.fw.tag !== undefined) return;
    pr.blocks().forEach(function (b) {
      if (b.empty) return;
      var k = B.fx5Kind(b.model, b.values.length);
      if (k === 'fx5') L.fw.fx5 = true; else if (k === 'stock') L.fw.fx5 = false;
    });
  }
  function fx5Blocks(pr) { if (L.hx || pr.helix) return []; return pr.blocks().filter(function (b) { return !b.empty && B.fx5Kind(b.model, b.values.length) === 'fx5'; }); }
  // Not known yet: ask the unit. A copy of the current preset with Vital Boost's id and its one value in one block
  // goes to the edit buffer and is read back (that firmware keeps one value; stock fills it out to the Return
  // model's two), then the preset goes back as it was. Returns true, false, or null (no answer).
  var fx5Asking = null;
  function fx5Check() {
    if (!L.pg || !L.fw) return Promise.resolve(undefined);
    if (L.fw.fx5 !== null) return Promise.resolve(L.fw.fx5);
    if (fx5Asking) return fx5Asking;
    L.selecting = true;
    fx5Asking = q(async function () {
      var before = await rd(), pr = P.open(before), bs = pr.blocks();
      var spot = bs.filter(function (b) { return b.empty; })[0] || bs.filter(function (b) { return !b.empty && b.kind === 1; })[0];
      if (!spot) return null;
      var vb = B.FX5.filter(function (f) { return f.pid === 195; })[0].def;
      pr.setBlock(spot.grid, vb);
      var back;
      try { await L.pg.writeEditBuffer(pr.save()); back = P.open(await rd()).block(spot.grid); }
      finally {
        await L.pg.writeEditBuffer(before);
        var again = await rd();
        if (again.length !== before.length || again.some(function (x, i) { return x !== before[i]; })) await L.pg.writeEditBuffer(before);
      }
      var got = back.empty || back.model !== 195 ? null : back.values.length === 1 ? true : back.values.length === 2 ? false : null;
      if (got !== null && L.fw) L.fw.fx5 = got;
      return got;
    }).catch(function (e) { lost(e); return null; }).finally(function () { fx5Asking = null; setTimeout(function () { L.selecting = false; }, 600); });
    return fx5Asking;
  }
  A.hooks.fx5 = function () { return L.pg && L.fw ? L.fw.fx5 : undefined; };
  A.hooks.fx5Check = fx5Check;
  // Before a preset with any of the five goes to the unit: true if it can play them (asking it if need be)
  async function fx5Sure(pr) {
    if (!fx5Blocks(pr).length) return true;
    return (await fx5Check()) === true;
  }
  var FX5_NO = 'the ' + DEV() + ' isn\'t running the firmware with the five extra effects (Vital Dist, Vital Boost, Cosmos Echo, Nonlinear, Dynamic Bloom)';
  // Before sending a preset with snapshots 5 and 6: true if the unit can hold them. Unknown: ask once; the
  // read-back after the send checks the answer (sixCheck).
  function sixSure(pr) {
    if (L.hx) return !pr.hasSix() || !!L.fx6;
    if (!pr.hasSix() || !L.fw) return true;
    if (L.fw.sixSnap === true) return true;
    if (L.fw.sixSnap === false) return false;
    var yes = window.confirm('Is this ' + DEV() + ' running the six-snapshot firmware?\n\nThis preset has snapshots 5 and 6. The app can\'t tell from the presets read so far. ' +
      'Choose OK if it is (the read-back checks it), Cancel if not.');
    L.fw.sixSnap = yes ? true : false; L.fw.sixAssumed = yes;
    return yes;
  }
  // after a send: did 5 and 6 come back? If not, the unit isn't running it (and the app stops assuming it)
  function sixCheck(want, back) {
    if (L.hx) { var kept = !want.hasSix() || P.open(back).hasSix(); if (!kept) L.fx6 = false; return kept; }
    if (!want.hasSix() || !L.fw) return true;
    if (U.snapshots56(back)) { L.fw.sixSnap = true; L.fw.sixAssumed = false; return true; }
    L.fw.sixSnap = false;
    return false;
  }
  function openUnit(blob) {
    sawRead(blob);
    try { var pr = P.open(blob); fx5Seen(pr); return pr; }
    catch (e) {
      var err = new Error('The ' + DEV() + ' sent a preset this app can\'t read (' + e.message + '). The connection is still open: ' +
        'pick another preset, or save a good copy over this one.');
      err.keep = true; throw err;
    }
  }
  function lost(e) {
    try { console.error('[usb lost] ' + (e && e.keep ? '(kept) ' : '') + ((e && (e.stack || e.message)) || String(e))); } catch (x) {}   // to the app's log, for diagnosis
    if (L.st && e) (L.stErr = L.stErr || []).push(String(e.message || e).slice(0, 200));   // for the tester's report
    if (e && e.keep) { A.status(e.message, true); return; }
    if (!L.pg && !L.connecting && e instanceof TypeError) return;   // work that was still waiting when the link went: the reason is on screen already
    // One request that got no answer isn't a lost link (seen on the Helix 2026-12-19: a preset switch now and then
    // went unanswered for 10 s while the unit kept working). Ask the unit where it is; if it answers, stay connected
    // and show what it is playing. Only a unit that doesn't answer that either is treated as gone.
    if (L.pg && /timed out waiting/.test((e && e.message) || '') && !(L.pg.link && L.pg.link.error)) {
      try { if (L.pg.link && L.pg.link.trace) console.error('[usb trace] ' + JSON.stringify(L.pg.link.trace.slice(-150))); } catch (x) {}
      if (L.rescuing) return;
      L.rescuing = true;
      var pg0 = L.pg;
      A.status('The ' + DEV() + ' isn\'t answering. Checking the connection…', true);
      q(function () { return askAgain(pg0, 3); }).then(function (c) {      // in the queue: two requests at once would read each other's replies
        L.rescuing = false;
        if (L.pg !== pg0) return;
        console.error('[usb] still answering after the timeout: stayed connected');
        A.status('The ' + DEV() + ' was slow to answer, so the app checked: still connected, on ' + slotLabel(c.setlist, c.preset) + '.');
        if (!A.S.dirty) readCurrent(c).catch(lost);
      }, function (e2) { L.rescuing = false; if (L.pg !== pg0) return; if (pg0.link && pg0.link.error) gone(pg0.link.error); else revive(e); });
      return;
    }
    if (L.rescuing) return;
    gone(e);
  }
  // Ask where the unit is, a few times over ~20 s: an HX Effects busy with its flash (after IR changes) can
  // miss one request, then answer the next. Seen 2026-12-21: a preset load right after IR deletes got no answer.
  async function askAgain(pg, n) {
    for (var i = 0; ; i++) {
      try { return await pg.current(); }
      catch (e) { if (i >= n - 1 || L.pg !== pg || (pg.link && pg.link.error)) throw e; await new Promise(function (r) { setTimeout(r, 1500); }); }
    }
  }
  // Silent, but still on USB: close the connection and open a new one, once a minute at most. Changes not saved stay
  // open here instead: connecting would replace them with what the unit plays.
  function revive(e) {
    var pg = L.pg, again = !A.S.dirty && !L.busy && !(performance.now() - L.revived < 60000);
    if (!again) { gone(new Error('The ' + DEV() + ' stopped answering. The preset stays open here. Press Connect to try again; if that doesn\'t help, turn the ' + DEV() + ' off and on.')); return; }
    L.revived = performance.now(); L.pg = null;
    console.error('[usb] no answer: closing the connection and opening a new one');
    var name = DEV(); offline('The ' + name + ' stopped answering. Connecting again…', true); $('btnConnect').disabled = true;
    pg.close().catch(function () {}).then(function () { return sleep(800); }).then(function () { $('btnConnect').disabled = false; if (!L.pg && !A.S.dirty) return connect(); });
  }
  function gone(e) {
    var pg = L.pg; L.pg = null; try { if (pg && pg.link && pg.link.trace) console.error("[usb trace] " + JSON.stringify(pg.link.trace.slice(-150))); } catch (x) {}
    if (pg) pg.close().catch(function () {});
    offline((e && e.message) || String(e), true);
  }
  function offline(msg, bad) {
    $('btnConnect').textContent = 'Connect'; $('btnConnect').classList.remove('on'); $('btnDemo').hidden = STOMP; L.demo = null;
    document.body.classList.remove('live'); document.body.classList.remove('hxunit'); L.st = null; L.can = X.can(null); L.kept = L.mirror = null; L.hx = L.fx = L.fx6 = L.ro = L.knobs = L.blocks = L.warnedRo = false;
    $('btnSaveUnit').hidden = true;
    if (A.S.unit) A.S.unit = null;
    clearTimeout(geqT); geqOut.clear(); $('btnGeq').hidden = $('btnVu').hidden = true; L.meter = L.fxVu = false; if (window.PGLevel) window.PGLevel.close(); meterShown(); A.S.geq = A.S.geqWas = null; A.closeGeq(); if (A.S.io === 'glob') { A.S.io = null; if (A.S.preset) A.render(); }
    A.S.irNames = null; A.S.irList = null;
    if (L.gain) { L.gain = false; needles(); }
    $('library').hidden = true;
    A.status(msg, bad);
  }
  if (navigator.usb) navigator.usb.addEventListener('disconnect', function (e) {
    if (L.pg && !L.demo && e.device && (e.device.productId === 0x424b || e.device.productId === 0x4247 || HX_UNITS.indexOf(e.device.productId) >= 0)) lost(new Error('The ' + DEV() + ' was unplugged. The preset stays open here.'));
  });

  // ---- the unit's preset lists
  // The set lists under the names the Helix has for them ("Gigs"); two with the same name keep their number too
  function namedLists(names) {
    return HX_LISTS.map(function (s) {
      var n = (names.find(function (x) { return x.id === s.id; }) || {}).name;
      var twin = n && names.filter(function (x) { return x.name === n; }).length > 1;
      return { id: s.id, name: !n ? s.name : twin ? n + ' (set list ' + (s.id + 1) + ')' : n, short: s.short };
    });
  }
  async function loadLists() {
    if (L.hx && !L.fx && !L.st) try { SETLISTS = namedLists(await q(function () { return L.pg.setlistNames(); })); } catch (e) { /* numbers will do */ }
    for (var i = 0; i < SETLISTS.length; i++) {
      var id = SETLISTS[i].id;
      L.lists[id] = await q(function () { return L.pg.presetList(id); });
    }
    renderLists(); setTimeout(lookFree, 1200);
  }
  function renderLists() {
    var lib = $('library'), S = A.S;
    lib.hidden = false;
    lib.innerHTML = '';
    var head = document.createElement('div'); head.className = 'eyebrow'; head.textContent = 'Presets on the ' + DEV() + ''; lib.appendChild(head);
    if (!L.hx && L.fw) {                              // what the firmware says it is (the build tag), always in view
      var mods = fwMods(), fwl = document.createElement('p'); fwl.className = 'hint fwline';
      fwl.textContent = 'Firmware ' + L.fw.version + (mods ? ': ' + (mods.length ? mods.join(' · ') : 'our build') : ': no build tag (stock or older build)');
      fwl.title = mods ? 'From the build tag (' + L.fw.build + ')' : 'This build carries no tag, so the app works out six snapshots and the extra effects from the presets it reads';
      lib.appendChild(fwl);
    }
    var tabs = document.createElement('div'); tabs.className = 'tabs';
    if (SETLISTS.length > 3) {                         // a Helix has eight: a menu, as tabs wouldn't all fit
      var pick = document.createElement('select'); pick.className = 'setpick'; pick.setAttribute('aria-label', 'Set list');
      SETLISTS.forEach(function (s) { var o = document.createElement('option'), n = (L.lists[s.id] || []).filter(function (p) { return p.name !== FREE; }).length; o.value = s.id; o.textContent = s.name + ' (' + n + ' preset' + (n === 1 ? '' : 's') + ')'; pick.appendChild(o); });
      pick.value = L.tab; pick.onchange = function () { L.tab = +pick.value; renderLists(); }; lib.appendChild(pick);
    } else SETLISTS.forEach(function (s) {
      var t = document.createElement('button'); t.className = 'tab'; t.textContent = s.name;
      t.setAttribute('aria-selected', String(L.tab === s.id));
      t.onclick = function () { L.tab = s.id; renderLists(); };
      tabs.appendChild(t);
    });
    if (tabs.firstChild) lib.appendChild(tabs);
    var search = document.createElement('input'); search.type = 'search'; search.className = 'libsearch'; search.placeholder = 'Search presets';
    search.value = L.search || '';
    lib.appendChild(search);
    var list = L.lists[L.tab] || [], free = list.filter(function (p, i) { return isFree(L.tab, i); }).length;
    var hint = document.createElement('p'); hint.className = 'hint';
    hint.textContent = L.swapFrom ? 'Swap: click the preset to swap ' + slotLabel(L.swapFrom.setlist, L.swapFrom.slot) + ' with (Esc cancels).'
      : list.length + ' presets, ' + free + ' free. Click one to load it' + (L.st ? ' on the ' + DEV() + ' and see it here.' : (canManage() ? '; drag it to move or swap' : '') + '; right-click to copy or paste.');
    if (L.swapFrom) hint.className = 'hint picking';
    lib.appendChild(hint);
    var ol = document.createElement('ol'); ol.id = 'libList';
    list.forEach(function (p, slot) {
      var li = document.createElement('li'), b = document.createElement('button');
      var empty = isFree(L.tab, slot);
      li.className = (empty ? 'blank' : '') + (L.swapFrom && L.swapFrom.setlist === L.tab && L.swapFrom.slot === slot ? ' marked' : '') +
        (L.working && L.working.setlist === L.tab && L.working.slot === slot ? ' working' : '') +
        (L.clip && L.clip.src && L.clip.src.setlist === L.tab && L.clip.src.slot === slot ? ' clip' : '');
      li.dataset.name = (empty ? 'free' : p.name).toLowerCase();
      b.innerHTML = '<span class="n"></span><span></span>';
      b.children[0].textContent = slotName(slot);
      b.children[1].textContent = empty ? 'free' : p.name;
      b.setAttribute('aria-current', String(!!(S.unit && S.unit.setlist === L.tab && S.unit.slot === slot)));
      b.dataset.slot = slot;
      b.onclick = function () { closeMenu(); if (L.swapFrom) swapWith(L.tab, slot); else openFromUnit(L.tab, slot); };
      b.oncontextmenu = function (e) { e.preventDefault(); if (!L.st) slotMenu(L.tab, slot, e.clientX, e.clientY); };
      if (!L.st && canManage() && !L.busy && !empty) {
        b.draggable = true;
        b.ondragstart = function (e) { closeMenu(); L.dragging = { setlist: L.tab, slot: slot }; e.dataTransfer.setData('text/x-slot', String(slot)); e.dataTransfer.effectAllowed = 'copyMove'; li.classList.add('dragged'); };
        b.ondragend = function () { L.dragging = null; li.classList.remove('dragged'); clearDrop(ol); };
      }
      li.appendChild(b); ol.appendChild(li);
    });
    ol.ondragover = function (e) {
      var li = e.target.closest && e.target.closest('li'), x = li && L.dragging && L.pg && !L.busy ? li.firstChild : null, to = x && { setlist: L.tab, slot: +x.dataset.slot };
      var o = to && canPasteAt(to.setlist, to.slot) ? DROP.presetOver(L.dragging, to, isFree(to.setlist, to.slot), e.altKey || e.ctrlKey) : null;
      showDrop(ol, o ? li : null, o && o.say); if (!o) return;
      e.preventDefault(); e.dataTransfer.dropEffect = o.act === 'copy' ? 'copy' : 'move';
    };
    ol.ondragleave = function (e) { if (!ol.contains(e.relatedTarget)) clearDrop(ol); };
    ol.ondrop = function (e) {
      var li = e.target.closest && e.target.closest('li'), from = L.dragging; clearDrop(ol); L.dragging = null;
      if (!li || !from) return;
      e.preventDefault(); e.stopPropagation();
      dropPreset(from, { setlist: L.tab, slot: +li.firstChild.dataset.slot }, e.altKey || e.ctrlKey);   // Option on a Mac, Ctrl on Windows
    };
    lib.appendChild(ol);
    var filter = function () {
      var t = search.value.trim().toLowerCase(); L.search = search.value;
      Array.prototype.forEach.call(ol.children, function (li) { li.hidden = !!t && li.dataset.name.indexOf(t) < 0; });
    };
    search.oninput = filter; filter();
    lib.appendChild(L.st ? reportTools() : tools());
    // the list keeps its place when it is redrawn; it only moves to show a newly loaded preset that is out of view
    var key = L.tab + ':' + (S.unit ? S.unit.setlist + '/' + S.unit.slot : '');
    if (L.listScroll && L.listScroll.tab === L.tab) ol.scrollTop = L.listScroll.top;
    var cur = ol.querySelector('[aria-current="true"]');
    if (cur && L.listKey !== key) cur.scrollIntoView({ block: 'nearest' });
    L.listKey = key;
    ol.onscroll = function () { L.listScroll = { tab: L.tab, top: ol.scrollTop }; };
    L.listScroll = { tab: L.tab, top: ol.scrollTop };
  }
  // ---- drag and drop (drop.js has the rules): the row under the pointer says what letting go would do
  var DROP = window.PGDrop;
  function clearDrop(ol) { Array.prototype.forEach.call(ol.querySelectorAll('.dropto'), function (li) { li.classList.remove('dropto'); delete li.dataset.say; }); }
  function showDrop(ol, li, say) { if (li && li.classList.contains('dropto') && li.dataset.say === say) return; clearDrop(ol); if (li) { li.classList.add('dropto'); li.dataset.say = say; } }
  // the unit's numbering: 4 presets a bank, 01A..
  // (the HX Stomp: 3 a bank, 01A-42C)
  function slotName(slot) { var n = L.st && L.pg && L.pg.device.perBank || 4; return String(Math.floor(slot / n) + 1).padStart(2, '0') + 'ABCD'[slot % n]; }

  // ---- the HX Stomp test version: what the app saw, for the tester to send. No preset names, no serial number.
  function report() {
    var pr = A.S.preset, C2 = window.PGCodec, l = L.lists[L.tab] || [], out = [];
    var line = function (k, fn) { var v; try { v = fn(); } catch (e) { v = 'failed: ' + e.message; } out.push(k + ': ' + v); };
    out.push('HX-Companion HX Stomp test, look-only');
    line('System', function () { return navigator.platform; });
    line('Device', function () { return DEV() + ' (0x' + L.pg.device.productId.toString(16) + '), firmware ' + L.hxVersion + ', build ' + pr.buildTag(); });
    line('Preset list', function () { return l.length + ' presets, list ' + L.tab + ', on ' + slotName(A.S.unit.slot); });
    line('Preset layout', function () { return (pr.lay ? pr.lay.device : 'not known') + ', grid ' + C2.get(C2.get(pr.sec, 0), 22).a.length + ', second DSP ' + (C2.get(pr.sec, 1) ? 'yes' : 'no'); });
    line('Snapshots', function () { return pr.snapCount() + ', playing ' + (typeof L.liveSnap === 'number' ? L.liveSnap + 1 : '?'); });
    line('HXtra snapshots', function () { return L.bank ? (L.bank.made ? '4-6 made' : 'no 4-6') + ', ' + (L.bank.live ? '4-6' : '1-3') + ' live, shown from ' + L.bankFrom : 'not answered'; });
    line('Switches', function () { return pr.fsCount(); });
    line('Blocks', function () { return pr.blocks().filter(function (b) { return !b.empty; }).map(function (b) { var i = A.info(b.model, b.values.length); return b.grid + '=' + b.model + (i.group ? '' : ' (name not known)'); }).join(', ') || 'none'; });
    line('Saves back the same', function () { var b = pr.save(); return A.S.dirty ? 'edited here' : L.lastBuffer && b.length === L.lastBuffer.length && b.every(function (x, i) { return x === L.lastBuffer[i]; }) ? 'yes' : 'no'; });
    line('Presets opened', function () { return L.opened || 0; });
    if (L.stErr && L.stErr.length) out.push('Problems: ' + L.stErr.join(' | '));
    return out.join('\n');
  }
  function reportTools() {
    var box = document.createElement('div'); box.className = 'libtools';
    var b = document.createElement('button'); b.type = 'button'; b.className = 'ghost small wide'; b.id = 'stReport'; b.textContent = 'Copy test report';
    b.title = 'Copies what the app saw (device, firmware, layout and block numbers) so you can paste it into a message. No preset names.';
    b.onclick = function () {
      var t = report();
      navigator.clipboard.writeText(t).then(function () { A.status('Test report copied. Paste it into the GitHub issue, and say what looked wrong.'); }, function () { var ta = document.createElement('textarea'); ta.value = t; ta.readOnly = true; ta.rows = 10; ta.style.width = '100%'; A.ask('Copy this test report', 'Select it all and copy it.', ta, null, null); ta.select(); });
    };
    box.appendChild(b);
    return box;
  }

  // ---- managing the unit's presets. Every write backs up what was in the slot first (Unit backups folder), as
  // Save to unit does. The tools act on the preset loaded (the one highlighted).
  function tools() {
    var S = A.S, u = S.unit, box = document.createElement('div'); box.className = 'libtools';
    function btn(label, title, fn, off, wide) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'ghost small' + (wide ? ' wide' : '');
      b.textContent = label; b.title = !canManage() ? 'Not available on the ' + DEV() + ' yet' : title; b.disabled = !!off || !L.pg || L.busy || !canManage(); b.onclick = fn; box.appendChild(b); return b;
    }
    var cb = btn('Copy', u ? 'Copy ' + S.name + ' (with your edits). Right-click any preset to copy that one (⌘C / Ctrl+C)' : 'Load a preset first', function () {
      copySlot(u.setlist, u.slot);
    }, !u || !S.preset);
    cb.disabled = !u || !S.preset || !L.pg || L.busy; if (L.ro) cb.title = u ? 'Copy ' + S.name + '. Right-click any preset to copy that one (⌘C / Ctrl+C)' : 'Load a preset first';
    var pt = !L.clip ? 'Copy a preset first' : u ? 'Put "' + L.clip.name + '" into ' + slotLabel(u.setlist, u.slot) + ', the loaded slot (what\'s there is backed up first). Right-click any slot to paste there (⌘V / Ctrl+V)' : 'Load the slot to paste into, or right-click it';
    var pb = btn('Paste', pt, function () { pasteInto(u.setlist, u.slot); }, !L.clip || !u);
    if (L.ro) { var okAt = !!u && canPasteAt(u.setlist, u.slot); pb.disabled = !L.clip || !u || !L.pg || L.busy || !okAt; pb.title = okAt || !L.clip ? pt : NO_PASTE; }
    btn(L.swapFrom ? 'Cancel swap' : 'Swap with…', 'Swap the loaded preset with another slot (both are backed up first)', function () {
      if (L.swapFrom) { L.swapFrom = null; renderLists(); return; }
      if (!A.confirmLose()) return;
      L.swapFrom = { setlist: u.setlist, slot: u.slot }; renderLists();
    }, !u);
    btn('Rename…', 'Rename the loaded preset on the ' + DEV() + '', function () { renameBox(box); }, !u);
    if (irOk()) {                                     // the unit's IR store (POD Go, HX Effects): open even when presets are read-only
      var irb = btn('IRs…', 'The ' + DEV() + '\'s IRs and NAM captures: add, rename, move and delete them', function () { irManager(); });
      irb.disabled = !L.pg || L.busy; irb.title = 'The ' + DEV() + '\'s IRs and NAM captures: add, rename, move and delete them';
    }
    btn('Duplicate', 'Copy the loaded preset (with your edits) into the first free slot of this list', function () {
      var l = L.lists[L.tab] || [], slot = -1, free = [];
      for (var i = 0; i < l.length; i++) if (isFree(L.tab, i) && !(u.setlist === L.tab && u.slot === i)) free.push(i);
      if (free.length) slot = free[0];
      if (slot < 0) { A.status('No free slot in ' + (SETLISTS.find(function (x) { return x.id === L.tab; }) || {}).name + '.', true); return; }
      var blob = S.preset.save(), name = S.name, tab = L.tab, wasDirty = S.dirty;
      manage('Duplicating', async function () {
        slot = await emptySlot(tab, free, u, blob, wasDirty); var where = slotLabel(tab, slot);     // named free isn't enough
        var back = await writeSlot(tab, slot, blob, name);
        return { open: [tab, slot], lists: [], back: back, msg: 'Duplicated "' + name + '" to ' + where + '.' };
      });
    }, !u || !S.preset);
    var isFree = !!u && nameAt(u.setlist, u.slot) === FREE && !(S.preset && inUse(S.preset));
    var del = btn('Delete', u && !isFree ? 'Clear the loaded preset: the slot becomes a free "New Preset" (what\'s there is backed up first)' : 'Load a preset first', function () {
      var where = slotLabel(u.setlist, u.slot), old = nameAt(u.setlist, u.slot);
      if (!window.confirm('Delete "' + old + '" from ' + where + '?\n\nThe slot becomes a free "New Preset". What\'s there now is backed up first (Unit backups folder).')) return;
      if (!A.confirmLose()) return;
      L.swapFrom = null; L.working = { setlist: u.setlist, slot: u.slot };
      var sl = u.setlist, sn = u.slot;
      manage('Deleting "' + old + '" from ' + where, async function () {
        await writeSlot(sl, sn, await blankPreset(sl, sn), FREE);
        return { open: [sl, sn], lists: [sl], msg: 'Deleted "' + old + '" from ' + where + ': it\'s a free slot now.' };
      });
    }, !u || isFree);
    del.classList.add('danger');
    btn(L.hx && !L.fx ? 'Back up this set list…' : 'Back up the whole pedal…', L.fx ? 'Read your 128 presets and the names of your IRs and captures into one dated file. Nothing on the pedal is changed' :
      L.hx ? 'Read the 128 presets of this set list into one dated file. Nothing on the pedal is changed' : 'Read your 128 presets, your IRs and captures and the Global EQ into one dated file. Nothing on the pedal is changed', backupAll, false, true);
    btn('Put presets back…', 'Pick presets from a backup file and put them back in their slots (what\'s there now is backed up first)', restoreOpen, false, true);
    var note = document.createElement('span'); note.className = 'hint wide';
    note.textContent = L.clip ? 'Clipboard: "' + L.clip.name + '" (' + L.clip.from + ')' : '';
    if (L.clip) box.appendChild(note);
    return box;
  }
  function renameBox(box) {
    var S = A.S, u = S.unit;
    if (box.querySelector('input')) return;
    var inp = document.createElement('input'); inp.type = 'text'; inp.maxLength = 16; inp.className = 'wide'; inp.value = nameAt(u.setlist, u.slot);
    inp.spellcheck = false; box.appendChild(inp); inp.focus(); inp.select();
    inp.onkeydown = function (e) {
      if (e.key === 'Escape') { inp.remove(); return; }
      if (e.key !== 'Enter') return;
      var name = inp.value.replace(/[^\x20-\x7e]/g, '').slice(0, 16).trim(); inp.remove();
      if (!name) return;
      if (S.dirty && !window.confirm('Renaming saves the preset as it is on the ' + DEV() + ' now. Your unsaved edits here are lost (use Save to device to keep them). Rename?')) return;
      var where = slotLabel(u.setlist, u.slot);
      manage('Renaming ' + where, async function () {
        await q(function () { return L.pg.select(u.slot, u.setlist); });       // the slot as stored, then saved under the new name
        if (!L.hx && !filled(await q(rd))) throw Object.assign(new Error('the ' + DEV() + ' came back with an empty preset, so nothing was saved. Load the preset again and retry.'), { keep: true });   // a POD Go preset always has blocks
        await q(function () { return L.pg.saveAs(u.slot, name, u.setlist); });
        return { open: [u.setlist, u.slot], fresh: true, msg: 'Renamed ' + where + ' to "' + name + '".' };
      });
    };
  }
  async function readSlot(setlist, slot) {
    await q(function () { return L.pg.select(slot, setlist); });
    var blob = await q(function () { return rd(); });
    openUnit(blob); note(setlist, slot, blob);
    return blob;
  }
  // blob into (setlist, slot) under name, after backing up what's there. Kept short over USB: a caller that already holds the slot's contents passes them as old, and the one
  // read-back at the end is both the six-snapshot check and what the editor shows (-> that read-back). The list
  // entry's name is set here, so the preset list needn't be read again.
  async function writeSlot(setlist, slot, blob, name, old) {
    var pr = P.open(blob);
    if (blob.length > MAX_BLOB) throw new Error('that preset is ' + blob.length + ' bytes, more than a ' + DEV() + ' preset should be');
    if (!sixSure(pr)) throw new Error('it has snapshots 5 and 6, which the firmware on this ' + DEV() + ' can\'t hold');
    if (!(await fx5Sure(pr))) throw new Error('it has one of the five extra effects, and ' + FX5_NO);
    var where = slotLabel(setlist, slot), oldName = nameAt(setlist, slot);
    name = String(name).slice(0, 16);
    await q(function () { return L.pg.select(slot, setlist); });      // the slot becomes the current preset, which saveAs then stores
    A.S.unit = Object.assign({}, A.S.unit, { setlist: setlist, slot: slot, name: oldName });
    // A preset saved without naming it is still called New Preset (the pedals' own default name), so the name doesn't
    // prove the slot is empty: always back it up.
    if (!old) old = await q(function () { return rd(); });
    await api.unitBackup(where + ' ' + oldName, C.packPlain({ format: 'podgo-preset', version: 1, name: oldName,
      saved: new Date().toISOString(), source: { setlist: setlist, slot: slot }, blob: old }));
    await q(function () { return put(blob, old); });
    await q(function () { return L.pg.saveAs(slot, name, setlist); });
    var back = await q(function () { return rd(); });
    openUnit(back); note(setlist, slot, back);
    if (pr.hasSix() && !sixCheck(pr, back)) throw new Error(where + ' was saved without snapshots 5 and 6: the ' + DEV() + ' isn\'t running the six-snapshot firmware');
    var l = L.lists[setlist];
    if (l && l[slot]) l[slot] = Object.assign({}, l[slot], { name: name });
    return back;
  }
  // An empty preset as the POD Go makes it: read from a free slot (kept for the session). The unit has no
  // "clear slot" command; a deleted slot is that empty preset saved under the name New Preset, as on a new unit.
  // Whether a preset has anything of the player's in it. A POD Go's empty preset has six blocks of its own: wah, volume, amp, cab,
  // EQ and FX loop (these models in all 108 empty slots of the owner's unit, 2026-12-26); on the others an empty preset has none.
  var PG_EMPTY = [224, 239, 119, 41, 549, 472];
  function inUse(pr) { return pr.blocks().some(function (b) { return !b.empty && (pr.helix || PG_EMPTY.indexOf(b.model) < 0); }); }
  // A slot named New Preset can hold a preset saved without a name. L.full: "setlist:slot" -> whether it does, for the slots read so far
  function note(setlist, slot, blob) { try { L.full[setlist + ':' + slot] = !!blob && inUse(P.open(blob.slice())); } catch (e) { L.full[setlist + ':' + slot] = true; } }
  function isFree(setlist, slot) { return nameAt(setlist, slot) === FREE && !L.full[setlist + ':' + slot]; }
  function whatIn(blob) { return P.open(blob.slice()).blocks().filter(function (b) { return !b.empty; }).map(function (b) { return A.isNam(b.model) ? 'NAM A2 Lite' : (A.info(b.model, b.values.length) || {}).name || 'a block'; }).slice(0, 6).join(', '); }
  // HX Effects: the slots named New Preset are read once, without loading them, so the list doesn't call a used one free
  async function lookFree() {
    var pg = L.pg; if (!L.fx || !quickRead() || L.looking) return; L.looking = true;
    try {
      for (var s = 0; s < SETLISTS.length; s++) for (var id = SETLISTS[s].id, l = L.lists[id] || [], i = 0; i < l.length; i++) {
        if (L.pg !== pg || L.busy) return;
        if (l[i].name === FREE && L.full[id + ':' + i] === undefined) await stored({ setlist: id, slot: i });
      }
    } catch (e) { console.error('[free slots] ' + e.message); }
    finally { L.looking = false; if (L.pg === pg && !L.busy && !L.dragging && !menuEl) { for (var k in L.full) if (L.full[k]) { renderLists(); break; } } }
  }
  // the first of these slots that is really empty (each is loaded to see: a preset with blocks can be called New Preset)
  // None: back to the preset it was on, edits and all, and nothing is saved.
  async function emptySlot(setlist, slots, home, blob, wasDirty) {
    for (var i = 0; i < slots.length; i++) {
      A.status('Looking for an empty slot: ' + slotLabel(setlist, slots[i]) + '…');
      if (!inUse(P.open(await readSlot(setlist, slots[i])))) return slots[i];
    }
    await readSlot(home.setlist, home.slot);
    if (wasDirty) { await q(function () { return L.pg.writeEditBuffer(blob); }); openUnit(blob); A.dirty(true); }
    throw Object.assign(new Error('every slot called "' + FREE + '" has blocks in it, so none is free'), { keep: true, clean: true });
  }
  async function blankPreset(notSetlist, notSlot) {
    if (L.blank) return L.blank;
    var ids = L.hx ? SETLISTS.map(function (x) { return x.id; }) : [1, 0];
    ids = ids.filter(function (x) { return x === notSetlist; }).concat(ids.filter(function (x) { return x !== notSetlist; }));     // this list's own first
    for (var k = 0; k < ids.length; k++) {
      var l = L.lists[ids[k]] || [];
      for (var i = 0; i < l.length; i++) if (l[i].name === FREE && !(ids[k] === notSetlist && i === notSlot)) {
        var got = await readSlot(ids[k], i);
        if (inUse(P.open(got))) continue;
        L.blank = got;
        return L.blank;
      }
    }
    throw new Error('there\'s no free slot on the ' + DEV() + ' to copy an empty preset from');
  }
  // ---- copy and paste. Copy only remembers: the loaded preset as it is here (with your edits), or for another
  // slot just where it is, read once when it is pasted. Nothing goes to the unit until you paste.
  function copySlot(setlist, slot) {
    var S = A.S, u = S.unit, name = nameAt(setlist, slot), loaded = !!(u && u.setlist === setlist && u.slot === slot && S.preset);
    if (isFree(setlist, slot) && !loaded) { A.status(slotLabel(setlist, slot) + ' is a free slot: nothing to copy.', true); return; }
    if (u && u.setlist === setlist && u.slot === slot && S.preset) L.clip = { blob: S.preset.save(), name: S.name, from: slotLabel(setlist, slot) + (S.dirty ? ', with your edits' : '') };
    else L.clip = { ref: { setlist: setlist, slot: slot }, name: name, from: slotLabel(setlist, slot) };
    L.clip.src = { setlist: setlist, slot: slot };
    A.status('Copied "' + L.clip.name + '". Right-click a slot and choose Paste, or load a slot and press Paste.');
    renderLists();
  }
  function pasteInto(setlist, slot) {
    var clip = L.clip, where = slotLabel(setlist, slot), old = nameAt(setlist, slot);
    if (!clip || !L.pg || L.busy) return;
    if (!canPasteAt(setlist, slot)) { A.status(NO_PASTE + '.', true); return; }
    if (clip.ref && clip.ref.setlist === setlist && clip.ref.slot === slot) { A.status('That\'s the slot "' + clip.name + '" was copied from.', true); return; }
    if (old !== FREE && !window.confirm('Replace "' + old + '" in ' + where + ' with "' + clip.name + '"?\n\nWhat\'s there now is backed up first.')) return;
    if (!A.confirmLose()) return;
    L.swapFrom = null; L.working = { setlist: setlist, slot: slot, paste: true };
    manage('Pasting "' + clip.name + '" into ' + where, async function () {
      var blob = clip.blob;
      if (!blob) {                                    // copied from the list: read it now (once; kept for more pastes)
        await q(function () { return L.pg.select(clip.ref.slot, clip.ref.setlist); });
        blob = await q(function () { return rd(); });
        openUnit(blob);
        if (L.clip === clip) clip.blob = blob;
      }
      var back = await writeSlot(setlist, slot, blob, clip.name);
      return { open: [setlist, slot], lists: [], back: back, msg: 'Pasted "' + clip.name + '" into ' + where + '.' };
    });
  }
  // the right-click menu on a preset in the list
  var menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  function slotMenu(setlist, slot, x, y) {
    closeMenu();
    var name = nameAt(setlist, slot), where = slotLabel(setlist, slot);
    var m = document.createElement('div'); m.className = 'ctxmenu'; m.setAttribute('role', 'menu');
    function item(label, fn, dis, title) {
      var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = label;
      b.disabled = !!dis; if (title) b.title = title;
      b.onclick = function () { closeMenu(); fn(); };
      m.appendChild(b); return b;
    }
    var head = document.createElement('div'); head.className = 'ctxhead'; head.textContent = where + ' ' + (isFree(setlist, slot) ? 'free' : name); m.appendChild(head);
    item('Load', function () { openFromUnit(setlist, slot); }, !L.pg || L.busy);
    var offR = !L.pg || L.busy, okAt = canPasteAt(setlist, slot);
    var u = A.S.unit, loaded = !!(u && u.setlist === setlist && u.slot === slot && A.S.preset);
    item('Copy', function () { copySlot(setlist, slot); }, offR || (isFree(setlist, slot) && !loaded));
    item(L.clip ? 'Paste "' + L.clip.name + '"' : 'Paste', function () { pasteInto(setlist, slot); },
      offR || !okAt || !L.clip || !!(L.clip.ref && L.clip.ref.setlist === setlist && L.clip.ref.slot === slot), !okAt ? NO_PASTE : L.clip ? 'What\'s there now is backed up first' : 'Copy a preset first');
    document.body.appendChild(m);
    var r = m.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(x, window.innerWidth - r.width - 4)) + 'px';
    m.style.top = Math.max(4, Math.min(y, window.innerHeight - r.height - 4)) + 'px';
    menuEl = m;
    var first = m.querySelector('button:not([disabled])'); if (first) first.focus();
  }
  document.addEventListener('mousedown', function (e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }, true);
  window.addEventListener('blur', closeMenu);
  window.addEventListener('resize', closeMenu);
  async function swapWith(setlist, slot) {
    var a = L.swapFrom; L.swapFrom = null;
    if (a.setlist === setlist && a.slot === slot) { renderLists(); return; }
    var na = nameAt(a.setlist, a.slot), nb = nameAt(setlist, slot), wa = slotLabel(a.setlist, a.slot), wb = slotLabel(setlist, slot);
    if (!window.confirm('Swap "' + na + '" (' + wa + ') with "' + (isFree(setlist, slot) ? 'free' : nb) + '" (' + wb + ')?\n\nBoth are backed up first.')) { renderLists(); return; }
    manage('Swapping ' + wa + ' and ' + wb, async function () {
      var back = await quickMove({ setlist: setlist, slot: slot }, a, 'swap', nb, na, true); if (back) return { open: [a.setlist, a.slot], lists: [], back: back, msg: 'Swapped ' + wa + ' and ' + wb + '.' };
      var ba = await readSlot(a.setlist, a.slot), bb = await readSlot(setlist, slot);
      await writeSlot(setlist, slot, ba, na, bb);
      back = await writeSlot(a.setlist, a.slot, bb, nb, ba);   // the unit ends on this slot, so the editor shows it
      return { open: [a.setlist, a.slot], lists: [], back: back, msg: 'Swapped ' + wa + ' and ' + wb + '.' };
    });
  }
  // The quick way to move, swap or copy between slots, POD Go and HX Effects (quickRead): what both slots hold is read without loading them (readStored), the
  // preset is loaded once and saved under the other slot, and that slot is loaded and compared before its old one is touched. Three
  // loads, where the slow way takes five. Both slots are read once more a second later (checkSoon). act: move, swap or copy. -> what the pedal holds at the end, on slot `to`; null: not this way, and nothing has
  // been changed, so the caller goes the slow way.
  function quickRead() { return !!L.pg && (!L.hx || !!L.fx) && typeof L.pg.readStored === 'function'; }     // untried on a Helix
  async function stored(at) {                           // -> the blob, null: never used, undefined: it can't be had like this
    try { var b = await q(function () { return L.pg.readStored(at.setlist, at.slot); }); note(at.setlist, at.slot, b); if (b) { try { P.open(b.slice()); } catch (e) { return undefined; } if (!U.asLoaded(b)) return undefined; } return b; }
    catch (e) { if (L.pg && / refused /.test(e.message)) return undefined; throw e; }
  }
  function keepCopy(at, name, blob) {
    return api.unitBackup(slotLabel(at.setlist, at.slot) + ' ' + name, C.packPlain({ format: 'podgo-preset', version: 1, name: name, saved: new Date().toISOString(), source: { setlist: at.setlist, slot: at.slot }, blob: blob }));
  }
  function named(at, name) { var l = L.lists[at.setlist]; if (l && l[at.slot]) l[at.slot] = Object.assign({}, l[at.slot], { name: name }); }
  async function quickMove(from, to, act, nf, nt, sure) {      // sure: a used slot named New Preset may go
    if (!quickRead()) return null;
    var bf = await stored(from), bt = await stored(to);
    if (!bf || !filled(bf) || bt === undefined || (!bt && nt !== FREE)) return null;
    if (nt === FREE && !sure && bt && inUse(P.open(bt.slice()))) return null;      // the caller asks first
    var rest = act === 'copy' ? null : bt || await quickBlank(from, to);
    await q(function () { return L.pg.select(from.slot, from.setlist); });
    if (!asSent(bf, await q(rd))) return null;           // a preset picked on the pedal just now, or a knob turned
    await keepCopy(from, nf, bf); if (bt) await keepCopy(to, nt, bt);
    await q(function () { return L.pg.saveAs(to.slot, nf, to.setlist); });
    L.pg.stirred = Date.now();                          // the pedal goes to that slot by itself, as after a load
    await q(function () { return L.pg.select(to.slot, to.setlist); });
    var back = await q(rd); openUnit(back);
    if (!asSent(bf, back)) {
      if (bt ? asSent(bt, back) : !inUse(P.open(back.slice()))) return null;      // it saved nothing there: the slow way
      throw Object.assign(new Error(slotLabel(to.setlist, to.slot) + ' doesn\'t read back as "' + nf + '"'), { keep: true });
    }
    named(to, nf); note(to.setlist, to.slot, back); A.S.unit = Object.assign({}, A.S.unit, { setlist: to.setlist, slot: to.slot, name: nf });
    if (rest) {
      await q(function () { return put(rest, bf); });
      await q(function () { return L.pg.saveAs(from.slot, nt, from.setlist); });
      L.pg.stirred = Date.now(); named(from, nt); note(from.setlist, from.slot, rest);
      await q(function () { return L.pg.select(to.slot, to.setlist); });
      back = await q(rd);
    }
    checkSoon([[to, bf, nf]].concat(rest ? [[from, rest, nt]] : []));
    return back;
  }
  // What was saved, read once more from its slots when the pedal has finished with them. Nobody waits for it; it only speaks up.
  function checkSoon(list) {
    var pg = L.pg, id = L.checking = (L.checking || 0) + 1;
    return sleep(1500).then(async function () {
      for (var i = 0; i < list.length; i++) {
        if (L.pg !== pg || L.busy || L.checking !== id) return;      // something else is going on: it may be changing these slots
        var b = await stored(list[i][0]), good = false;
        if (L.pg !== pg || L.busy || L.checking !== id) return;
        try { good = !!b && asSent(list[i][1], b); } catch (e) { /* unreadable */ }
        if (!good) { A.status(slotLabel(list[i][0].setlist, list[i][0].slot) + ' doesn\'t read back as it was saved ("' + list[i][2] + '"). Load it to check. A copy is in the Unit backups folder.', true); return; }
      }
      L.checked = id;
    }).catch(function (e) { console.error('[check after moving] ' + e.message); });
  }
  // an empty preset without loading one where possible: from a free slot that was saved once. Kept for the session
  async function quickBlank(from, to) {
    var l = L.lists[from.setlist] || [];
    for (var i = 0; !L.blank && i < l.length; i++) if (l[i].name === FREE && i !== from.slot) {
      var b = await stored({ setlist: from.setlist, slot: i }); if (b && (L.hx || filled(b)) && !inUse(P.open(b.slice()))) L.blank = b;     // a POD Go's empty preset still has its fixed blocks
    }
    return L.blank || blankPreset(from.setlist, from.slot);
  }
  // A preset let go on another slot: a free slot takes it (and its own slot becomes free), a used one swaps with it after a question,
  // and with Option (Ctrl on Windows) it is copied. The unit ends on the slot it was dropped on.
  function dropPreset(from, to, copy) {
    if (!L.pg || L.busy || !canManage() || !canPasteAt(to.setlist, to.slot) || !canPasteAt(from.setlist, from.slot)) return;
    var nf = nameAt(from.setlist, from.slot), nt = nameAt(to.setlist, to.slot), wf = slotLabel(from.setlist, from.slot), wt = slotLabel(to.setlist, to.slot);
    var free = isFree(to.setlist, to.slot), o = DROP.presetOver(from, to, free, copy); if (!o || isFree(from.setlist, from.slot)) return;
    if (!free && !window.confirm(o.act === 'copy' ? 'Replace "' + nt + '" in ' + wt + ' with a copy of "' + nf + '"?\n\nWhat\'s there now is backed up first.'
      : 'Swap "' + nf + '" (' + wf + ') with "' + nt + '" (' + wt + ')?\n\nBoth are backed up first.')) return;
    if (!A.confirmLose()) return;
    L.swapFrom = null; L.working = { setlist: to.setlist, slot: to.slot };
    manage((o.act === 'copy' ? 'Copying "' : o.act === 'swap' ? 'Swapping "' : 'Moving "') + nf + '" ' + (o.act === 'swap' ? 'and "' + nt + '"' : 'to ' + wt), async function () {
      // called free, but it may only be named New Preset: what's in it is said, and the player decides
      var sure = !free, ask = function (b) {
        if (sure || !b || !inUse(P.open(b.slice()))) return;
        if (!window.confirm(wt + ' is named "' + FREE + '" but isn\'t empty (' + whatIn(b) + ').\n\n' + (o.act === 'copy' ? 'Replace it with a copy of "' + nf + '"?' : 'Swap it with "' + nf + '" (' + wf + ')?') + '\n\nWhat\'s there now is backed up first.'))
          throw Object.assign(new Error('Nothing was moved.'), { calm: true });
        sure = true; if (o.act === 'move') o = { act: 'swap' };
      };
      if (nt === FREE && !sure && quickRead()) ask(await stored(to));
      var msg = o.act === 'copy' ? 'Copied "' + nf + '" to ' + wt + '.' : o.act === 'swap' ? 'Swapped ' + wf + ' and ' + wt + '.' : 'Moved "' + nf + '" from ' + wf + ' to ' + wt + '.';
      var back = await quickMove(from, to, o.act, nf, nt, sure); if (back) return { open: [to.setlist, to.slot], lists: [], back: back, msg: msg };
      var bt = await readSlot(to.setlist, to.slot);
      ask(bt);
      var bf = await readSlot(from.setlist, from.slot);
      if (!L.hx && !filled(bf)) throw Object.assign(new Error('the ' + DEV() + ' came back with an empty preset'), { keep: true, clean: true });
      back = await writeSlot(to.setlist, to.slot, bf, nf, bt);
      if (o.act !== 'copy') { await writeSlot(from.setlist, from.slot, bt, nt, bf); back = await readSlot(to.setlist, to.slot); }
      return { open: [to.setlist, to.slot], lists: [], back: back, msg: msg };
    });
  }
  // Everything that can be read from the pedal, into one file. It only reads. Each preset comes straight from its slot (readStored),
  // so the pedal keeps playing what it plays. A preset another editor put there (asLoaded), or one that can't be opened that way, is
  // loaded and read, and then the preset that was open is loaded again. A Helix loads every preset: the quick read is untried there. HX Effects (the same 99 presets either way, 2026-12-29): its presets and the list of its IRs (reading the
  // IRs themselves is untried there). Helix: the presets of the set list on show.
  function backupKind() { return L.fx ? 'hxfx' : L.hx ? 'helix' : 'podgo'; }
  function backupNot() {
    return L.fx ? ['the IR and capture files (only their names)', 'the pedal\'s own menus'] : L.hx ? ['the other set lists', 'IRs', 'the Helix\'s own menus (Global Settings, except the Global EQ)']
      : ['the factory presets', 'the pedal\'s own menus (Global Settings, except the Global EQ)'];
  }
  async function backupAll() {
    var pg = L.pg; if (!pg || L.st || L.busy) return;
    var sl = L.fx ? 0 : L.hx ? L.tab : 1, WHOLE_NOT = backupNot(), nameTo = DEV() + (L.hx && !L.fx ? ' ' + (SETLISTS.find(function (x) { return x.id === sl; }) || {}).name : '');
    await matchStop(); if (L.pg !== pg || L.busy) return;
    var home, ov = document.createElement('div'), stop = false, warn = []; ov.className = 'overlay';
    ov.innerHTML = '<div class="dialog card" role="dialog" aria-modal="true" aria-labelledby="bk-h"><div class="eyebrow">Backup</div><h2 id="bk-h">Backing up your ' + DEV() + '</h2>' +
      '<p id="bk-now" aria-live="polite"></p><progress id="bk-bar" max="1" value="0"></progress><p class="hint" id="bk-hint">' + (L.hx ? 'The pedal steps through its presets while this runs: leave its controls alone.' : 'Presets are read as they were last saved.') + ' Nothing on the pedal is changed.</p>' +
      '<div class="row"><button class="ghost" id="bk-stop">Stop</button></div></div>';
    document.body.appendChild(ov);
    var now = ov.querySelector('#bk-now'), bar = ov.querySelector('#bk-bar'), sb = ov.querySelector('#bk-stop'); sb.onclick = function () { stop = true; sb.disabled = true; now.textContent = 'Stopping…'; }; sb.focus();
    var say = function (t, v) { if (!stop) now.textContent = t; bar.value = v; }, live = function () { if (L.pg !== pg) throw new Error('the pedal was disconnected'); if (stop) throw new Error('stopped'); };
    L.busy = true; renderLists();
    var quick = quickRead(), walked = false, unused = 0;
    var walk = async function (i) {                   // the old way: load it, read it, check the pedal is still on it
      if (!walked) {
        if (!A.confirmLose()) { stop = true; throw new Error('stopped'); }
        home = await q(function () { return pg.current(); });     // where the pedal is now: it may have been moved since the backup began
        walked = L.selecting = true; ov.querySelector('#bk-hint').textContent = 'Some presets have to be opened on the pedal to be read: leave its controls alone. Nothing on it is changed.';
      }
      for (var t = 0; ; t++) {                        // a turn of its knob in between would mix them up
        await q(function () { return pg.select(i, sl); }); var b = await q(function () { return rd(); });
        var c = await q(function () { return pg.current(); }); if (c.preset === i && c.setlist === sl) return b;
        if (t === 2) throw new Error('the pedal kept changing preset');
        live();
      }
    };
    var out = { format: 'podgo-companion-backup', version: 2, device: backupKind(), setlist: sl, saved: new Date().toISOString(), firmware: L.hx ? L.hxVersion || '' : L.fw && L.fw.version || '', presets: [], irs: [], globalEq: null, notIncluded: WHOLE_NOT }, r, done = null, bad = null;
    try {
      var list = await q(function () { return pg.presetList(sl); }), irs = L.hx && !L.fx ? [] : await q(function () { return pg.irList({ noBrowse: L.hx }); }), n = list.length + irs.length * 0.6, k = 0;
      for (var i = 0; i < list.length; i++) {
        live(); say('Preset ' + (i + 1) + ' of ' + list.length + ': ' + list[i].name, k++ / n);
        r = undefined;
        if (quick) {
          try { r = await q(function () { return pg.readStored(sl, i); }); }
          catch (e) { if (!/ refused /.test(e.message)) throw e; quick = false; }      // this pedal doesn't give presets that way
          if (r === null && list[i].name === FREE) { unused++; continue; }     // nothing was ever saved in this slot
          if (r) try { P.open(r); if (!U.asLoaded(r)) r = undefined; } catch (e) { r = undefined; }
        }
        if (!r) r = await walk(i);
        openUnit(r); out.presets.push({ index: i, name: list[i].name, blob: r });
      }
      for (var j = 0; j < irs.length; j++) {
        live(); if (L.hx) { out.irs.push({ slot: irs[j].slot, name: irs[j].name, md5: irs[j].md5 }); continue; }
        say('IR ' + (j + 1) + ' of ' + irs.length + ': ' + irs[j].name, (list.length + j * 0.6) / n);
        try { r = await q(function () { return pg.irRead(irs[j].slot); }); out.irs.push({ slot: r.slot, name: r.name, md5: irs[j].md5, blob: r.blob }); }
        catch (e) { live(); warn.push('IR ' + (irs[j].slot + 1)); }
      }
      live(); if (pg.hasGlobalEq && pg.hasGlobalEq()) try { out.globalEq = await q(function () { return pg.globalEq(); }); } catch (e) { live(); warn.push('the Global EQ'); }
      done = await api.unitBackup(nameTo, window.PGCodec.packPlain(out), true);
    } catch (e) { bad = e; }
    try {
      if (L.pg === pg && walked) { say('Going back to ' + home.name, 1); await q(function () { return pg.select(home.preset, home.setlist); }); A.dirty(false); await readCurrent(home); }
      if (done) A.status('Backed up ' + out.presets.length + ' presets' + (unused ? ' (' + unused + ' never-used slot' + (unused === 1 ? '' : 's') + ' left out)' : '') + (L.hx ? '' : ', ' + out.irs.length + ' IRs') + (out.globalEq ? ' and the Global EQ' : '') + ' to ' + done.path + (done.moved ? ', as this computer blocked the usual folder' : '') + '. Not in it: ' + WHOLE_NOT.concat(warn).join('; ') + '.', warn.length > 0);
      else if (stop) A.status('Backup stopped. No file was made, and nothing on the pedal changed.'); else if (L.pg === pg) A.status('The backup didn\'t finish: ' + bad.message + '. No file was made.', true);
    } catch (e) { lost(e); }
    finally { ov.remove(); L.busy = false; setTimeout(function () { L.selecting = false; }, 600); if (L.pg) renderLists(); }
    if (bad && !stop && L.pg !== pg) A.status('The backup didn\'t finish: ' + bad.message + '. No file was made.', true);
  }
  // ---- putting presets back from a backup. Picked ones only, RESTORE_MAX at a time: the pedal's flash is written once for each,
  // and sending 128 in one go is the prime suspect in the 18 Nov 2026 failure. For each: what's in the slot is backed up, the
  // preset is sent and read back BEFORE it is saved, saved, and read back again. The first difference stops the rest.
  var RESTORE_MAX = 16;
  // the pedal gives a preset's assigned settings back in an order of its own (POD Go, 2026-12-28)
  function inOrder(o) { return Object.keys(o).sort().map(function (k) { return [k, o[k]]; }); }
  // the snapshots without the on/off flags that do nothing: empty positions, and the split and merge of a path B that isn't in use. The HX
  // Effects sets the playing snapshot's split flag as it saves (Line 6's "A Wash", 2026-12-29)
  function snapsHeard(pr) {
    if (!pr.helix) return snapsOf(pr);
    var n = pr.lay.n, quiet = {}; pr.blocks().forEach(function (b) { if (b.empty) quiet[b.grid] = 1; });
    for (var d = 0; d < pr.lay.dsps; d++) if (!pr.splitInfo(d).used) quiet[d * n + pr.lay.split] = quiet[d * n + pr.lay.merge] = 1;
    return JSON.stringify(pr.snapshots().filter(function (x) { return !x.missing; }).map(function (x) { return [x.name, x.colour, x.blocks.map(function (f, g) { return quiet[g] ? 0 : f; })]; }));
  }
  function hxEnds(pr) {                                // HX Effects: the output's level and pan, and path B
    if (!pr.helix || pr.lay.device !== 'hxfx') return 0;
    var s = pr.splitInfo(0); return [pr.io(), s.used ? s : 0];
  }
  function partsOf(pr) { return JSON.stringify([pr.blocks().map(function (b) { return b.empty ? 0 : [b.model, b.enabled, b.uuid, b.values.concat((pr.second(b.grid) || { model: 0, values: [] }).model, (pr.second(b.grid) || { values: [] }).values).map(function (v) { return typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v; })]; }), snapsHeard(pr), hxEnds(pr), inOrder(pr.controllers()),
    // switches: what each does and its own label. The pedal rewrites its built-in names and lamp colors as it likes (seen 2026-12-26)
    pr.footswitches().map(function (f) { return [f.fs, f.type, f.grid, f.param, f.custom, f.momentary, f.colourSet, f.colourSet ? f.colour : 0]; })]); }
  function asSent(blob, back) { return sameBytes(blob, back) || partsOf(P.open(blob)) === partsOf(P.open(back)); }
  function backupPresets(obj) {                          // -> the presets of a backup file that fit this pedal, or why not
    if (!obj || obj.format !== 'podgo-companion-backup' || !Array.isArray(obj.presets)) throw new Error('that isn\'t a backup made by this app');
    var kind = obj.device || 'podgo', names = { podgo: 'a POD Go', hxfx: 'an HX Effects', helix: 'a Helix' };
    if (kind !== backupKind()) throw new Error('that backup is from ' + (names[kind] || 'another pedal') + ', and this is ' + names[backupKind()]);
    return obj.presets.filter(function (p) { return p && Number.isInteger(p.index) && p.index >= 0 && p.index < 128 && p.blob; }).map(function (p) {
      var x = { index: p.index, name: String(p.name || 'Preset').slice(0, 16), blob: C.bytesOf(p.blob), bad: '' };
      try {
        var pr = P.open(x.blob.slice()), k = pr.lay ? pr.lay.device : 'podgo'; if (k !== kind) throw new Error('from another pedal');
        x.empty = x.name === FREE && !inUse(pr);
        if (!x.empty) x.irs = lostIrs(pr, obj.irs || []);
      } catch (e) { x.bad = 'can\'t be read'; }
      return x;
    }).filter(function (x) { return !x.empty; });
  }
  // the IRs and captures a preset uses that aren't on the pedal now, or whose slot holds something else than when it was backed up
  function lostIrs(pr, was) {
    var md = function (x) { return String(x && x.md5 || '').toLowerCase().replace(/[^0-9a-f]/g, ''); }, now = A.S.irList, n = 0;
    if (!now) return 0;
    pr.blocks().forEach(function (b) {
      if (b.empty) return;
      if (b.uuid) { if (!now.some(function (x) { return md(x) === b.uuid; })) n++; return; }
      if (!A.isNam(b.model)) return;
      var s = A.namSlot(b) - 1, there = now.filter(function (x) { return x.slot === s; })[0], then = was.filter(function (x) { return x.slot === s; })[0];
      if (!there || (then && md(then) !== md(there))) n++;
    });
    return n;
  }
  async function restoreOpen() {
    if (!L.pg || L.busy || !canManage() || !A.confirmLose()) return;
    var f = await api.open(); if (!f) return;
    try { var obj; try { obj = C.unpackPlain(f.bytes); } catch (e) { obj = null; } restorePick(backupPresets(obj), obj); }
    catch (e) { A.status('Nothing was put back: ' + e.message + '.', true); }
  }
  function restorePick(list, obj) {
    if (!list.length) throw new Error('there are no presets in that backup');
    var sl = L.fx ? 0 : L.hx ? L.tab : 1, pg = L.pg, ov = document.createElement('div'); ov.className = 'overlay';
    ov.innerHTML = '<div class="dialog card restore" role="dialog" aria-modal="true" aria-labelledby="rs-h"><div class="eyebrow">Backup from ' + String(obj.saved || '').slice(0, 10).replace(/[^0-9-]/g, '') + '</div><h2 id="rs-h">Put presets back</h2>' +
      '<p class="hint" id="rs-to"></p><div class="rshead"><span></span><span>Slot</span><span>In the backup</span><span>There now</span><span></span></div><ul id="rs-list"></ul>' +
      '<p id="rs-n" aria-live="polite"></p><div class="row"><button class="ghost" id="rs-no">Cancel</button><button class="primary" id="rs-go" disabled>Put back</button></div></div>';
    ov.querySelector('#rs-to').textContent = 'Each goes back to its own slot' + (L.hx && !L.fx ? ' in ' + (SETLISTS.find(function (x) { return x.id === sl; }) || {}).name : '') + '. What\'s there now is backed up first.';
    var ul = ov.querySelector('#rs-list'), go = ov.querySelector('#rs-go'), note = ov.querySelector('#rs-n'), boxes = [];
    list.forEach(function (x) {
      var li = document.createElement('li'), la = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox'; c.disabled = !!x.bad; c.dataset.index = x.index;
      la.appendChild(c); [slotName(x.index), x.name, nameAt(sl, x.index) === FREE ? 'free' : nameAt(sl, x.index), x.bad || (x.irs ? 'IR missing' : '')].forEach(function (t, i) { var s = document.createElement('span'); s.textContent = s.title = t; s.className = ['n', 'nm', 'now', 'why'][i]; la.appendChild(s); });
      if (x.irs) la.lastChild.title = 'It uses ' + (x.irs === 1 ? 'an IR or capture that isn\'t' : x.irs + ' IRs or captures that aren\'t') + ' on the ' + DEV() + ' now, or whose slot holds another one';
      li.appendChild(la); ul.appendChild(li); boxes.push(c); c.onchange = count;
    });
    function count() {
      var n = boxes.filter(function (b) { return b.checked; }).length; go.disabled = !n;
      boxes.forEach(function (b, i) { b.disabled = !!list[i].bad || (!b.checked && n >= RESTORE_MAX); });
      note.textContent = n >= RESTORE_MAX ? RESTORE_MAX + ' picked, the most in one go. Do the rest afterwards.' : n + ' picked, up to ' + RESTORE_MAX + ' in one go.';
      go.textContent = n ? 'Put ' + n + ' back' : 'Put back';
    }
    count();
    var close = function () { ov.remove(); }; ov.querySelector('#rs-no').onclick = close;
    ov.onkeydown = function (e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    go.onclick = function () { var pick = list.filter(function (x, i) { return boxes[i].checked; }); close(); if (L.pg === pg && pick.length) restoreRun(pick, sl); };
    document.body.appendChild(ov); (boxes.filter(function (b) { return !b.disabled; })[0] || ov.querySelector('#rs-no')).focus();
  }
  async function restoreRun(pick, sl) {
    var pg = L.pg, u = A.S.unit; if (!pg || L.busy || !canManage()) return;
    await matchStop(); if (L.pg !== pg || L.busy) return;
    var home = u ? { setlist: u.setlist, preset: u.slot } : await q(function () { return pg.current(); }), done = [], stop = false, bad = null, at = '';
    var ov = document.createElement('div'); ov.className = 'overlay';
    ov.innerHTML = '<div class="dialog card" role="dialog" aria-modal="true" aria-labelledby="rr-h"><div class="eyebrow">Backup</div><h2 id="rr-h">Putting presets back</h2><p id="rr-now" aria-live="polite"></p><progress id="rr-bar" max="1" value="0"></progress>' +
      '<p class="hint">Leave the pedal\'s controls alone and don\'t unplug it.</p><div class="row"><button class="ghost" id="rr-stop">Stop after this one</button></div></div>';
    document.body.appendChild(ov); var sb = ov.querySelector('#rr-stop'); sb.onclick = function () { stop = true; sb.disabled = true; }; sb.focus();
    L.busy = true; L.selecting = true; renderLists();
    try {
      for (var i = 0; i < pick.length && !stop; i++) {
        var x = pick[i], pr = P.open(x.blob.slice()); at = slotLabel(sl, x.index);
        ov.querySelector('#rr-now').textContent = (i + 1) + ' of ' + pick.length + ': ' + x.name + ' to ' + at; ov.querySelector('#rr-bar').value = i / pick.length;
        if (x.blob.length > MAX_BLOB) throw new Error('it is bigger than a ' + DEV() + ' preset should be');
        if (!sixSure(pr)) throw new Error('it has snapshots 5 and 6, which the firmware on this ' + DEV() + ' can\'t hold');
        if (!(await fx5Sure(pr))) throw new Error('it has one of the five extra effects, and ' + FX5_NO);
        await q(function () { return pg.select(x.index, sl); });
        var c = await q(function () { return pg.current(); }); if (c.preset !== x.index || c.setlist !== sl) throw new Error('the pedal is on another preset');
        var old = await q(rd), oldName = nameAt(sl, x.index);
        await api.unitBackup(at + ' ' + oldName, C.packPlain({ format: 'podgo-preset', version: 1, name: oldName, saved: new Date().toISOString(), source: { setlist: sl, slot: x.index }, blob: old }));
        await q(function () { return pg.writeEditBuffer(x.blob); });
        var back = await q(rd);
        if (!asSent(x.blob, back)) { await q(function () { return pg.select(x.index, sl); }); throw new Error('the ' + DEV() + ' didn\'t take it as it was, so it wasn\'t saved'); }
        c = await q(function () { return pg.current(); }); if (c.preset !== x.index || c.setlist !== sl) throw new Error('the pedal changed preset, so it wasn\'t saved');
        await q(function () { return pg.saveAs(x.index, x.name, sl); });
        await q(function () { return pg.select(x.index, sl); }); back = await q(rd);      // loaded again: what the slot itself now holds
        if (!asSent(x.blob, back)) throw new Error('it reads back differently after saving; what was there is in the Unit backups folder');
        var l = L.lists[sl]; if (l && l[x.index]) l[x.index] = Object.assign({}, l[x.index], { name: x.name });
        done.push(x); if (i + 1 < pick.length) await sleep(400);
      }
    } catch (e) { bad = e; }
    var said = done.length + ' preset' + (done.length === 1 ? '' : 's') + ' put back' + (done.length ? ' and checked' : '');
    try {
      if (L.pg === pg) {
        ov.querySelector('#rr-now').textContent = 'Going back to the preset you were on'; ov.querySelector('#rr-bar').value = 1;
        await q(function () { return pg.select(home.preset, home.setlist); }); A.dirty(false); await readCurrent({ setlist: home.setlist, preset: home.preset, name: nameAt(home.setlist, home.preset) });
        A.status(bad ? 'Stopped at ' + at + ': ' + bad.message + '. ' + said + '.' : said + (stop && done.length < pick.length ? ', then stopped' : '') + '. What was there before is in the Unit backups folder.', !!bad);
      } else A.status('The pedal was disconnected at ' + at + '. ' + said + '. What was there before is in the Unit backups folder.', true);
    } catch (e) { lost(e); }
    finally { ov.remove(); L.busy = false; setTimeout(function () { L.selecting = false; }, 600); if (L.pg) renderLists(); }
  }
  // run one manager job: no other unit work meanwhile, then refresh the lists and load the result
  function manage(what, job) {
    if (!L.pg || L.busy) return;
    if (!canManage() && !(L.working && L.working.paste && canPasteAt(L.working.setlist, L.working.slot))) { roNote(); return; }
    L.busy = true; L.selecting = true; renderLists();
    A.status(what + '…');
    matchStop().then(function () { L.selecting = true; return job(); }).then(async function (r) {
      if (r.lists) { for (var i = 0; i < r.lists.length; i++) { var id = r.lists[i]; L.lists[id] = await q(function () { return L.pg.presetList(id); }); } }
      else await loadLists();
      A.dirty(false);
      await readCurrent({ setlist: r.open[0], preset: r.open[1], name: nameAt(r.open[0], r.open[1]) }, r.back);
      A.status(r.msg + (r.fresh ? '' : ' Previous contents are in the Unit backups folder.'));
    }).catch(function (e) {
      if (e.calm) { A.status(e.message); return; }
      if (e.clean) { A.status(what + ' stopped: ' + e.message + '. Nothing was saved.', true); return; }
      var err = new Error(what + ' stopped: ' + e.message + '. Check the slots on the unit; the previous contents are in the Unit backups folder.');
      err.keep = e.keep; lost(err);
    }).finally(function () { L.busy = false; L.working = null; setTimeout(function () { L.selecting = false; }, 600); if (L.pg) renderLists(); });
  }
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (menuEl) { closeMenu(); return; } if (L.swapFrom) { L.swapFrom = null; renderLists(); } return; }
    // ⌘C / ⌘V (Ctrl on Windows): the preset focused in the list, else the loaded one. Only from the list or with
    // nothing else focused, never while typing or with text selected.
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || (e.key !== 'c' && e.key !== 'v')) return;
    var lib = $('library'), ae = document.activeElement, t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (!L.pg || !lib || lib.hidden || !ae || !(ae === document.body || lib.contains(ae)) || ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable) return;
    if (window.getSelection && String(window.getSelection())) return;
    var u = A.S.unit, at = ae.dataset && ae.dataset.slot !== undefined ? { setlist: L.tab, slot: +ae.dataset.slot } : u ? { setlist: u.setlist, slot: u.slot } : null;
    if (!at || L.busy) return;
    e.preventDefault();
    if (e.key === 'c') copySlot(at.setlist, at.slot);
    else if (L.clip) { if (canPasteAt(at.setlist, at.slot)) pasteInto(at.setlist, at.slot); else A.status(NO_PASTE + '.', true); }
  });

  // ---- the unit's IRs (POD Go): add .wav IRs and .nam captures, rename, move, delete. Each write reads the slot back
  // (podgo-usb.js). IR blocks find their IR by its MD5, so they follow a move; NAM blocks pick a capture by slot number.
  // POD Go and HX Effects (L.irs: the owner's go for its IR store, 2026-12-20; rename/delete/move added 2026-12-21)
  var IR_SLOTS = 128;
  function irOk() { return !!L.pg && (!L.hx || (L.fx && L.irs)); }
  async function wavToIr(buf) {                       // any WAV the browser can decode -> 2,048 float samples at 48 kHz
    var ctx = new OfflineAudioContext(1, 2048, 48000);
    var ab = await ctx.decodeAudioData(buf.slice(0));
    var ch = ab.getChannelData(0), out = new Float32Array(2048);
    out.set(ch.subarray(0, 2048));
    return new Uint8Array(out.buffer);
  }
  function irUses(slot) {                             // how the open preset uses IR slot (0-based)
    var S = A.S, x = (S.irList || []).filter(function (y) { return y.slot === slot; })[0], md = x ? String(x.md5).toLowerCase().replace(/[^0-9a-f]/g, '') : '';
    if (!S.preset) return '';
    var n = 0;
    S.preset.blocks().forEach(function (b) {
      if (b.empty) return;
      if (b.uuid && md && b.uuid === md) n++;
      else if (A.isNam && A.isNam(b.model) && A.namSlot && A.namSlot(b) === slot + 1) n++;
    });
    return n ? 'in this preset' : '';
  }
  function irManager(dropped) {
    if (!irOk() || document.querySelector('.irmgr')) return;
    var NAM_TOP = L.fx ? IR_SLOTS : 101;              // the NAM block's Model range: POD Go 1-101, HX Effects 1-128
    var ov = document.createElement('div'); ov.className = 'overlay';
    ov.innerHTML = '<div class="dialog card irmgr" role="dialog" aria-modal="true" aria-labelledby="ir-h">' +
      '<div class="eyebrow">IRs and captures</div><h2 id="ir-h">IRs on the ' + DEV() + '</h2>' +
      '<p class="hint" id="ir-info"></p><ol class="irlist" id="ir-list"></ol>' +
      '<div class="row irbtns"><button class="ghost" id="ir-add">Add files…</button><button class="ghost" id="ir-ren">Rename…</button>' +
      '<button class="ghost" id="ir-mv">Move to…</button><button class="ghost danger" id="ir-del">Delete</button><button id="ir-close">Done</button></div>' +
      '<input type="file" id="ir-file" accept=".wav,.nam" multiple hidden></div>';
    document.body.appendChild(ov);
    var pick = null, list = ov.querySelector('#ir-list'), info = ov.querySelector('#ir-info');
    var bAdd = ov.querySelector('#ir-add'), bRen = ov.querySelector('#ir-ren'), bMv = ov.querySelector('#ir-mv'), bDel = ov.querySelector('#ir-del'), file = ov.querySelector('#ir-file');
    function at(slot) { return (A.S.irList || []).filter(function (x) { return x.slot === slot; })[0]; }
    function has(slot) { return !!at(slot); }
    function freeFrom(start, top) { return DROP.freeFrom(start, top, has); }
    var dragIr = null;
    function draw(msg) {
      list.innerHTML = '';
      var used = (A.S.irList || []).length;
      info.textContent = msg || (used + ' of ' + IR_SLOTS + ' slots in use. NAM captures go in 1–' + NAM_TOP + '. Drag one to move or swap it, or drop .wav and .nam files on a slot. Or click a slot, then choose what to do.');
      for (var i = 0; i < IR_SLOTS; i++) (function (slot) {
        var x = at(slot), li = document.createElement('li'), b = document.createElement('button');
        b.type = 'button'; b.className = (x ? '' : 'free') + (pick === slot ? ' sel' : '');
        b.innerHTML = '<span class="n"></span><span class="nm"></span><span class="use"></span>';
        b.children[0].textContent = slot + 1; b.children[1].textContent = x ? x.name : 'free'; b.children[2].textContent = x ? irUses(slot) : '';
        b.onclick = function () { pick = slot; draw(); };
        b.dataset.slot = slot;
        if (x && !L.busy) {
          b.draggable = true;
          b.ondragstart = function (e) { dragIr = slot; e.dataTransfer.setData('text/x-ir', String(slot)); e.dataTransfer.effectAllowed = 'move'; li.classList.add('dragged'); };
          b.ondragend = function () { dragIr = null; li.classList.remove('dragged'); clearDrop(list); };
        }
        li.appendChild(b); list.appendChild(li);
      })(i);
      var x = pick === null ? null : at(pick), off = L.busy;
      bAdd.disabled = off; bRen.disabled = off || !x; bMv.disabled = off || !x; bDel.disabled = off || !x;
      var sel = list.querySelector('.sel'); if (sel && !msg) sel.scrollIntoView({ block: 'nearest' });
      if (x && !msg && !off) {
        var want = pick, base = info.textContent;
        A.hooks.capLevel(pick + 1, function (ci) {
          if (pick !== want || !ov.isConnected || L.busy) return;
          info.textContent = base + ' Slot ' + (want + 1) + ': ' + (ci.nam ? A.hooks.capText(ci) : ci.error ? A.hooks.capText(ci) : 'an ordinary IR.');
        });
      }
    }
    function job(what, fn) {
      if (!L.pg || L.busy) return;
      L.busy = true; draw(what + '…'); A.status(what + '…');
      q(async function () { var m = await fn(); await askAgain(L.pg, 4); return m; }).then(async function (msg) {
        await loadIrs(); A.render(); A.status(msg); draw(msg);
      }).catch(async function (e) {
        try { await loadIrs(); } catch (x) { /* shown below */ }
        A.status(what + ' stopped: ' + e.message, true); draw(what + ' stopped: ' + e.message);
      }).finally(function () { L.busy = false; draw(info.textContent); renderLists(); });
    }
    var NAM_WARN = '\n\nNAM blocks choose their capture by slot number: presets with a NAM block on slot ';
    bDel.onclick = function () {
      var x = at(pick); if (!x) return;
      if (!window.confirm('Delete "' + x.name + '" from IR slot ' + (x.slot + 1) + ' on the ' + DEV() + '?\n\nIt can\'t be undone here: keep the file if you want it back. ' +
        'IR blocks that use it will show "IR not on this unit".' + NAM_WARN + (x.slot + 1) + ' will play nothing there.')) return;
      job('Deleting IR ' + (x.slot + 1), async function () { await L.pg.irDelete(x.slot); return 'Deleted "' + x.name + '" from IR slot ' + (x.slot + 1) + '.'; });
    };
    bRen.onclick = function () {
      var x = at(pick); if (!x) return;
      var inp = document.createElement('input'); inp.type = 'text'; inp.maxLength = 31; inp.value = x.name; inp.id = 'ir-name'; inp.setAttribute('aria-label', 'New name');
      A.ask('Rename IR ' + (x.slot + 1), 'Up to 31 characters.', inp, 'Rename', function () {
        var nm = inp.value.replace(/[^\x20-\x7e]/g, '').slice(0, 31).trim(); if (!nm || nm === x.name) return;
        job('Renaming IR ' + (x.slot + 1), async function () { await L.pg.irRename(x.slot, nm); return 'Renamed IR ' + (x.slot + 1) + ' to "' + nm + '".'; });
      });
      inp.select();
    };
    bMv.onclick = function () {
      var x = at(pick); if (!x) return;
      var free = []; for (var i = 0; i < IR_SLOTS; i++) if (!at(i)) free.push(i);
      if (!free.length) { draw('Every IR slot is in use: delete one first.'); return; }
      var sel = document.createElement('select'), next = freeFrom(x.slot + 1, IR_SLOTS); sel.id = 'ir-to'; sel.setAttribute('aria-label', 'Free slot');
      free.forEach(function (f) { var o = document.createElement('option'); o.value = f; o.textContent = 'Slot ' + (f + 1); sel.appendChild(o); });
      sel.value = next;
      A.ask('Move "' + x.name + '"', 'From IR slot ' + (x.slot + 1) + ' to a free slot. IR blocks follow it. NAM blocks choose their capture by slot number: in presets with a NAM block on slot ' +
        (x.slot + 1) + ', set the capture again.' + (NAM_TOP < IR_SLOTS ? ' NAM captures only work in 1–' + NAM_TOP + '.' : ''), sel, 'Move', function () { moveTo(x, +sel.value); });
      sel.focus();
    };
    function moveTo(x, t, dragged) {
      job('Moving IR ' + (x.slot + 1) + ' to ' + (t + 1), async function () {
        var r = await L.pg.irRead(x.slot);                       // read and checked first: nothing changes if this fails
        if (dragged) mustPlay(r, t);
        await L.pg.irUpload(t, r.name, r.blob, false);
        await L.pg.irDelete(x.slot);
        pick = t;
        return 'Moved "' + r.name + '" from IR slot ' + (x.slot + 1) + ' to ' + (t + 1) + '.' + (dragged ? namNote([[r, x.slot]]) : '');
      });
    }
    // a capture dragged out of the NAM block's range could no longer be picked
    function mustPlay(r, t) { if (t >= NAM_TOP && capOf(r.blob).nam) throw new Error('"' + r.name + '" is a NAM capture, and those only work in slots 1–' + NAM_TOP + '. Nothing was moved'); }
    function namNote(l) { l = l.filter(function (p) { return capOf(p[0].blob).nam; }).map(function (p) { return p[1] + 1; }); return l.length ? ' NAM blocks pick a capture by slot number: set it again in presets that used slot ' + l.join(' or ') + '.' : ''; }
    function swapIr(x, y) {
      var spare = DROP.fileSlot(false, y.slot + 1, IR_SLOTS, NAM_TOP, has), said = '';
      if (spare < 0) { draw('Swapping needs one free slot, and every IR slot is in use: delete one first.'); return; }
      if (!window.confirm('Swap "' + x.name + '" (slot ' + (x.slot + 1) + ') with "' + y.name + '" (slot ' + (y.slot + 1) + ')?\n\nIR blocks follow their IR. NAM blocks choose their capture by slot number, so presets with a NAM block on either slot will play the other one.')) return;
      job('Swapping IR ' + (x.slot + 1) + ' and ' + (y.slot + 1), async function () {
        var r = { a: await L.pg.irRead(x.slot), b: await L.pg.irRead(y.slot) }, st = DROP.irSwapSteps(x.slot, y.slot, spare);
        mustPlay(r.a, y.slot); mustPlay(r.b, x.slot);
        try { for (var i = 0; i < st.length; i++) { if (st[i][0] === 'put') { await L.pg.irUpload(st[i][2], r[st[i][1]].name, r[st[i][1]].blob, false); if (!i) said = '. A copy of "' + y.name + '" is in slot ' + (spare + 1); } else await L.pg.irDelete(st[i][1]); } }
        catch (e) { e.message += said; throw e; }
        pick = y.slot;
        return 'Swapped "' + r.a.name + '" (now in slot ' + (y.slot + 1) + ') and "' + r.b.name + '" (now in slot ' + (x.slot + 1) + ').';
      });
    }
    function overRow(e) { var li = e.target.closest && e.target.closest('li'); return li && list.contains(li) ? li : null; }
    function hasFiles(e) { return Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0; }
    list.ondragover = function (e) {
      var li = overRow(e), slot = li ? +li.firstChild.dataset.slot : -1, off = !li || L.busy, o = off ? null : hasFiles(e) ? { say: has(slot) ? 'Add in the next free slot' : 'Add here', act: 'add' } : DROP.irOver(dragIr, slot, has);
      showDrop(list, o ? li : null, o && o.say); if (!o) return;
      e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = o.act === 'add' ? 'copy' : 'move';
    };
    list.ondragleave = function (e) { if (!list.contains(e.relatedTarget)) clearDrop(list); };
    list.ondrop = function (e) {
      var li = overRow(e), slot = li ? +li.firstChild.dataset.slot : -1, from = dragIr; clearDrop(list); dragIr = null;
      if (!li || L.busy) return;
      e.preventDefault(); e.stopPropagation();
      if (hasFiles(e)) { addFiles(Array.prototype.slice.call(e.dataTransfer.files), slot, true); return; }
      var o = DROP.irOver(from, slot, has), x = at(from); if (!o || !x) return;
      if (o.act === 'move') moveTo(x, slot, true); else swapIr(x, at(slot));
    };
    bAdd.onclick = function () { file.value = ''; file.click(); };
    file.onchange = function () {
      addFiles(Array.prototype.slice.call(file.files || []), pick !== null && !at(pick) ? pick : 0);
    };
    // start: the slot to begin at (0-based); wanted: the user pointed at it, so say when a file had to go somewhere else
    function addFiles(files, start, wanted) {
      if (!files.length) return;
      var first = start, has0 = has(first);
      job('Adding ' + files.length + ' file' + (files.length > 1 ? 's' : ''), async function () {
        var added = [], bad = [];
        for (var f = 0; f < files.length; f++) {
          var fl = files[f], kind = DROP.fileKind(fl.name), nam = kind === 'nam', name = fl.name.replace(/\.(wav|nam)$/i, '').replace(/[^\x20-\x7e]/g, '').slice(0, 31), data;
          if (kind !== 'nam' && kind !== 'wav') { bad.push(fl.name + ': only .wav and .nam files go here'); continue; }
          try { data = nam ? wavData(NAM2IR.convert(await fl.text()).wav) : await wavToIr(await fl.arrayBuffer()); }
          catch (e) { bad.push(fl.name + ': ' + (nam ? e.message : 'not a WAV file this app can read')); continue; }
          var slot = DROP.fileSlot(nam, start, IR_SLOTS, NAM_TOP, has);
          if (slot < 0) { bad.push(fl.name + ': no free slot' + (nam ? ' in 1–' + NAM_TOP : '')); continue; }
          info.textContent = 'Adding "' + name + '" to slot ' + (slot + 1) + '… (' + (f + 1) + ' of ' + files.length + ')';
          await L.pg.irUpload(slot, name, data, false);
          A.S.irList.push({ slot: slot, name: name, md5: '' }); added.push(slot + 1); start = slot + 1;
        }
        pick = added.length ? added[0] - 1 : pick;
        return (added.length ? 'Added ' + added.length + ' (slot' + (added.length > 1 ? 's ' : ' ') + added.join(', ') + ').' : 'Nothing added.') +
          (wanted && added.length && added[0] !== first + 1 ? (first >= NAM_TOP && !has0 ? ' Captures only work in slots 1–' + NAM_TOP + '.' : ' Slot ' + (first + 1) + ' was taken.') : '') + (bad.length ? ' Not added: ' + bad.join('; ') : '');
      });
    }
    function close() { if (L.busy) return; ov.remove(); }
    ov.querySelector('#ir-close').onclick = close;
    ov.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    ov.addEventListener('mousedown', function (e) { if (e.target === ov) close(); });
    draw();
    ov.querySelector('#ir-close').focus();
    if (dropped && dropped.length) addFiles(dropped, 0);
  }
  A.hooks.irManager = function () { if (irOk()) irManager(); };
  A.hooks.irOk = irOk;
  // Files let go anywhere else in the window: a preset or backup opens, IRs and captures go to the first free slots. Without this the
  // window would try to open the file as a page (main.js stops that, but nothing would happen).
  function filesOver(e) { return !!e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0; }
  window.addEventListener('dragover', function (e) { if (!filesOver(e) || e.defaultPrevented) return; e.preventDefault(); e.dataTransfer.dropEffect = document.querySelector('.overlay,dialog[open]') ? 'none' : 'copy'; });
  window.addEventListener('drop', function (e) {
    if (!filesOver(e) || e.defaultPrevented) return;
    e.preventDefault(); if (document.querySelector('.overlay,dialog[open]')) return;
    var files = Array.prototype.slice.call(e.dataTransfer.files), kinds = files.map(function (f) { return DROP.fileKind(f.name); });
    if (files.length === 1 && kinds[0] === 'preset') {
      if (A.confirmLose()) files[0].arrayBuffer().then(function (b) { window.__companion.openBytes(new Uint8Array(b), files[0].name, null); }).catch(function (x) { A.status('Could not open ' + files[0].name + ': ' + x.message, true); });
    } else if (files.length && kinds.every(function (k) { return k === 'nam' || k === 'wav'; })) {
      if (irOk() && !L.busy) irManager(files); else A.status('Connect a POD Go or HX Effects to add IRs and captures.', true);
    } else A.status(files.length > 1 && kinds.indexOf('preset') >= 0 ? 'Drop one preset at a time.' : 'That kind of file can\'t be opened here: drop a preset, a .wav IR or a .nam capture.', true);
  });

  // ---- reading presets
  async function readCurrent(cur, blob) {             // blob: the edit buffer, when the caller has just read it
    cur = cur || await q(function () { return L.pg.current(); });
    if (!blob) blob = await q(function () { return rd(); });
    openUnit(blob);                                   // must parse before it reaches the editor
    A.loadBlob(blob, cur.name, null);
    L.lastBuffer = blob; setMirror(blob); L.opened = (L.opened || 0) + 1;
    A.S.unit = { setlist: cur.setlist, slot: cur.preset, name: cur.name };
    var info = typeof cur.snapshot === 'number' ? cur : await q(function () { return L.pg.current(); });
    L.liveSnap = typeof info.snapshot === 'number' ? playing(info.snapshot, A.S.preset) : null;
    if (L.liveSnap !== null && A.S.preset.snapshots()[L.liveSnap]) { A.S.snap = L.liveSnap; A.render(); }   // open on the snapshot playing
    else if (L.st) A.render();                        // (the hold footswitches' labels go by the slot)
    L.tab = cur.setlist in L.lists ? cur.setlist : L.tab;
    $('fileName').textContent = slotLabel(cur.setlist, cur.preset) + ' on the ' + DEV() + '';
    showLive(); renderLists(); dspSoon();
    A.status('Read ' + cur.name + ' from ' + slotLabel(cur.setlist, cur.preset) + (cur.edited && !(L.st && L.bank && L.bankFrom === 'stored') ? ' (with the unit\'s unsaved edits)' : '') + '.' + bankNote());
    bankSoon(1500);
  }
  // The POD Go's or HX Effects' own DSP figure for what it is playing (key 0x53 of the same read-only 0x17), asked for whenever the
  // chain here has just been read from it or sent to it. No answer: the app's own sum stays.
  var dspTimer = null;
  function dspSoon() {
    clearTimeout(dspTimer);
    if (L.hx && !L.fx) return;                        // the Helix's and Stomp's scale isn't known; the HX Effects' is (blocks.js FX_BASE)
    dspTimer = setTimeout(function () {
      if (!L.pg || !A.S.unit) return;
      if (L.flushing || L.pending.size || editTimer || L.snapping) { dspSoon(); return; }
      var chain = A.chainKey();
      q(function () { return L.pg.current(); }).then(function (c) {
        if (A.S.unit && typeof c.dsp === 'number' && A.chainKey() === chain) A.dspSeen(c.dsp, chain);
      }).catch(function (e) { console.warn('DSP figure: ' + e.message); });
    }, 200);
  }
  // The preset open here stops being the one the unit plays (another is loading there): nothing of it goes out any more, not
  // even a change still waiting to be sent. readCurrent ties the two together again.
  function letGo() { L.pending.clear(); clearTimeout(editTimer); editTimer = null; clearTimeout(unitTimer); unitTimer = null; A.S.unit = null; }
  // One load at a time: presets clicked while one is loading don't queue up, the last one clicked is loaded next.
  async function openFromUnit(setlist, slot) {
    if (L.rescuing) { A.status('The ' + DEV() + ' isn\'t answering. Checking the connection…', true); return; }
    if (L.loading) { L.nextLoad = [setlist, slot]; return; }
    L.loading = true; L.nextLoad = null;
    try { await loadFromUnit(setlist, slot); } finally { L.loading = false; }
    var nx = L.nextLoad; L.nextLoad = null;
    if (nx && L.pg && !L.rescuing) openFromUnit(nx[0], nx[1]);
  }
  async function loadFromUnit(setlist, slot) {
    var asked = A.S.dirty;
    if (!L.pg || L.busy || !A.confirmLose()) return;
    await matchStop(); if (!L.pg || L.busy) return;     // the pedal's input goes back before another preset is loaded
    if (L.st) {                                       // switching drops edits not saved on the pedal: ask first
      try { var now = await q(function () { return L.pg.current(); }); } catch (e) { lost(e); return; }
      if (now.edited && !(asked && L.can.knobs) && !window.confirm('The ' + DEV() + ' has unsaved changes to the preset it is on. Loading another preset loses them. Load it anyway?')) return;
    }
    L.selecting = true;
    letGo(); A.dirty(false);                           // the changes were let go above, whatever happens to the load: never stuck on EDITED (GitHub issue 5)
    try {
      A.status('Loading ' + slotLabel(setlist, slot) + ' on the ' + DEV() + '…');
      await q(function () { return L.pg.select(slot, setlist); });
      await readCurrent({ setlist: setlist, preset: slot, name: nameAt(setlist, slot) });
    } catch (e) { lost(e); }
    finally { setTimeout(function () { L.selecting = false; }, 600); }
  }
  function showLive() {
    var u = A.S.unit; if (!u) return;
    $('fileName').textContent = slotLabel(u.setlist, u.slot);
    $('fileName').title = L.st && L.can.knobs ? 'Live: changes play on the ' + DEV() + ' straight away. Nothing is stored on it until you use Save to device, or save on the pedal.' : L.st ? 'Look-only: what the ' + DEV() + ' has here. Nothing is sent to it.' : 'Live: changes play on the ' + DEV() + ' straight away. Nothing is stored on it until you use Save to device.';
  }

  // ---- snapshots: the app and the unit play the same one. Picking one here switches the unit (op 88) and reads
  // the edit buffer back, so blocks and SNAP knobs show that snapshot as the unit has it. A snapshot switched on
  // the unit (event 42, {0x5c index}) shows here at once, then the same read-back follows.
  L.snapping = 0; L.liveSnap = null;
  // The snapshot the unit is playing: from read-info (key 0x5c) and snapshot events. The preset's own current() is
  // the stored one and stays put when you switch (seen on the unit 2026-12-10).
  function liveSnap() { return typeof L.liveSnap === 'number' ? L.liveSnap : A.S.preset ? A.S.preset.current() : 0; }
  A.hooks.liveSnap = function () { return L.pg && A.S.unit ? liveSnap() : null; };
  A.hooks.snap = function (v) {
    var S = A.S;
    if (!L.pg || !S.unit || !S.preset || mismatch()) return;
    var sn = S.preset.snapshots()[v];
    if (!sn || sn.missing) return;                    // snapshots 5 and 6 not in this preset yet: edit here only
    if (!S.preset.bank && v >= 4 && !A.hooks.canPlay56()) return;     // (HXtra makes its 4-6 on the first visit, from here as from its footswitch)
                                                       // the unit can't play 5 and 6 without the six-snapshot firmware
    if (v === liveSnap() && !L.snapping) return;
    L.snapping++;
    var r0 = A.hist.rev(), u0 = S.unit;
    (async function () {                               // send what's waiting first (knobs, a block change)
      for (var i = 0; i < 40 && (L.pending.size || L.flushing || editTimer); i++) await sleep(50);
      if (A.S.unit !== u0) return null;                // another preset meanwhile
      return q(async function () { if (L.st && L.bank) { L.bank = await L.pg.snapBanks(v) || L.bank; } else await L.pg.selectSnapshot(v); L.liveSnap = v; return rd(); });
    })().then(function (blob) {
      if (!blob || A.S.unit !== u0 || A.S.snap !== v) return;        // picked another one meanwhile: that one's read wins
        if (A.hist.rev() !== r0) { keepMirror(); unitTimer = unitTimer || setTimeout(refreshFromUnit, 600); return; }   // changed here meanwhile: keep that, look again after it is sent
      reload(blob, { grid: S.grid, snap: v, unit: S.unit, name: S.name }, 'snap');
      A.status('Snapshot ' + (v + 1) + ' on the ' + DEV() + '.' + bankNote());
    }).catch(lost).finally(function () { setTimeout(function () { L.snapping--; }, 400); });
  };

  // ---- knob changes go to the unit (the edit buffer), coalesced to about 30 a second
  function legacyCab(b) { return /^HD2_Cab(?!MicIr)/.test(A.info(b.model, b.values.length).symbol); }
  A.hooks.param = function (grid, i, value, type) {
    if (!L.pg || !A.S.unit || mismatch()) return;
    if (L.ro && !L.knobs) {
      if (!L.warnedRo) { L.warnedRo = true; roNote(); }
      return;
    }
    var pr = A.S.preset, ctl = pr.controllers()[grid + ':' + i];
    if (L.st && (!editHere() || A.S.snap !== liveSnap())) { putBackSoon(); return; }
    if (ctl && ctl.snap && A.S.snap !== liveSnap()) {
      if (!L.warnedSnap) { L.warnedSnap = true; A.status('That knob belongs to another snapshot than the one playing: it changes here, and reaches the unit when you save.'); }
      return;
    }
    if (pr.helix && pr.isIo(grid) && (grid % pr.lay.n === pr.lay.split || grid % pr.lay.n === pr.lay.merge)) { A.hooks.edited(); return; }   // path B's own ends: with the preset
    var it = wire(pr, grid, i, value, type);
    if (L.st && !it) { putBackSoon(); return; }
    if (!it) { if (it === null) A.status('That setting can\'t be sent to the unit live; it goes with Save to device.'); return; }
    it[6] = i; L.pending.set(grid + ':' + i, it); flush();
  };
  // one setting as pg.setParams takes it. null: it can't be sent by itself; undefined: a model this app doesn't know
  function wire(pr, grid, i, value, type) {
    if (pr.isIo(grid)) return [grid, i, value, false];   // POD Go input and output: the same command
    if (i >= 1000) {                                  // a dual cab's second cab: the same command with 0x1a 1, as the unit's own events have it
      var k2 = i - 1000, own = pr.knobs(grid, 1);
      return [grid, k2, value, type === 'int', k2 >= own ? k2 - own : undefined, true];
    }
    var b = pr.block(grid), f = A.info(b.model, b.values.length, b.own), n = f.params.length;
    if (f.unknown) return undefined;
    if (pr.helix && legacyCab(b)) n = pr.knobs(grid);  // its microphone comes after the knobs, as Trails does
    if (n && i >= n && i - n > 0) return null;
    return n && i >= n ? [grid, i, value, type === 'int', i - n] : [grid, i, value, type === 'int'];   // past the knobs: Trails
  }
  // ---- an HX Stomp with HXtra: one setting or one block's on/off at a time, in the snapshot playing (edits.js). L.mirror is the preset as the
  // pedal has it: what was last read, with every change sent or told since. What can't be sent is put back here, so the two never part.
  function editHere() { return L.can.knobs && !!L.mirror && !!L.bank && (!L.bank.live || (L.bankFrom === 'blocks' && L.blocksOf === liveSnap())); }
  var backTimer = null;
  function putBackSoon() { clearTimeout(backTimer); backTimer = setTimeout(function () { backTimer = null; putBack(); }, 250); }   // not in the middle of a drag
  function putBack(why) {
    var S = A.S; if (!L.mirror || !S.unit || !S.preset) return;
    var tok = A.hist.mark(), held = L.lastBuffer, at = S.snap, here = editHere(), now = L.mirror.snapshot(liveSnap());
    reload(L.mirror.raw(), { grid: S.grid, snap: now && !now.missing ? liveSnap() : S.snap, unit: S.unit, name: S.name }, 'refused', tok); L.lastBuffer = held;
    A.status(why || (!here ? 'Not sent: the app can\'t see all of what the ' + DEV() + ' plays in this snapshot. Save the preset on the pedal, then try again.'
      : at !== liveSnap() ? 'Not sent: only the snapshot that is playing can be changed on the ' + DEV() + '. Pick it first.'
      : 'Not sent: for now only knobs, block on/off, footswitches and snapshot names and colors can be changed on the ' + DEV() + '. The preset is as it was.'), true);
  }
  // Going between 1-3 and 4-6 isn't announced, so before anything is sent the pedal is asked whether it still plays what is on screen
  var sureAt = 0;
  async function sure(pg) {
    if (performance.now() - sureAt < 300) return;
    var u = A.S.unit, c = await pg.current(), b = await pg.snapBanks();
    if (!u || c.preset !== u.slot || c.setlist !== u.setlist || !b || b.current !== liveSnap()) throw Object.assign(new Error('Not sent: the ' + DEV() + ' changed preset or snapshot just now.'), { keep: true, moved: true });
    sureAt = performance.now();
  }
  function resync(e) {                                // after a change that didn't go: show what the pedal has
    L.pending.clear(); sureAt = 0; lost(e);
    if (!L.pg || !e.keep) return;
    var u = A.S.unit;
    q(function () { return L.pg.current(); }).then(function (c) {
      if (!u || A.S.unit !== u) return;
      if (c.preset !== u.slot || c.setlist !== u.setlist) { putBack(e.message); movedAway(); return; }
      putBack(e.message); unitSnap = true; unitChanged(0);
    }).catch(lost);
  }
  async function sendEdits(what) {
    var S = A.S, u = S.unit, pg = L.pg;
    for (var i = 0; i < 60 && (L.pending.size || L.flushing || L.snapping); i++) await sleep(50);
    if (L.pg !== pg || S.unit !== u || !L.mirror) return;
    var snap = liveSnap(), p = editHere() && S.snap === snap ? E.plan(P, L.mirror, S.preset, snap) : null, out = p && p.params.map(function (x) { return wire(S.preset, x[0], x[1], x[2], x[3]); });
    if (L.can.assign && S.snap === snap && !p && E.onlySwitches(P, L.mirror, S.preset, snap)) { await sendSwitches(what); return; }
    if (!p || out.some(function (x) { return !x; })) { putBack(); return; }
    if (!p.onoff.length && !out.length && !p.names.length && !p.colours.length) return;
    var made = null;
    L.flushing = true;
    try {
      await q(async function () {
        await sure(pg);
        for (var x of p.onoff) { await pg.setBlockOn(x[0], x[1]); if (L.mirror) E.apply(L.mirror, { onoff: [x], params: [] }, snap); }
        if (out.length) { await pg.setParams(out); if (L.mirror) E.apply(L.mirror, { onoff: [], params: p.params }, snap); }
        for (var n of p.names.map(function (x) { return [x[0], x[1], null]; }).concat(p.colours.map(function (x) { return [x[0], null, x[1]]; }))) {
          if (n[0] > 2 && !L.bank.made) { L.bank = await pg.snapBanks(n[0]) || L.bank; L.liveSnap = made = n[0]; sureAt = 0; }     // HXtra has nowhere to keep it until 4-6 are made, which is by going there
          await pg.labelSnapshot(n[0], n[1], n[2]); if (L.mirror) E.apply(L.mirror, n[1] !== null ? { onoff: [], params: [], names: [[n[0], n[1]]] } : { onoff: [], params: [], colours: [[n[0], n[2]]] }, snap);
        }
      });
      p.params.forEach(function (x) { L.sentAt[x[0] + ':' + x[1]] = performance.now(); });
      if (made !== null) { S.snap = made; A.render(); unitSnap = true; clearTimeout(unitTimer); unitTimer = setTimeout(refreshFromUnit, 150); }
      A.status(what + ' On the ' + DEV() + ' now' + (made !== null ? ', which went to snapshot ' + (made + 1) + ' to make it' : '') + '; Save to device keeps it.');
    } catch (e) { resync(e); }
    finally { L.flushing = false; }
    if (L.pending.size) flush();
  }
  async function flush() {
    if (L.flushing) return;
    L.flushing = true;
    try {
      while (L.pending.size && L.pg) {
        var items = Array.from(L.pending.values()), now = performance.now();
        L.pending.forEach(function (it, key) { L.sentAt[key] = now; }); L.pending.clear();
        await q(async function () {
          if (L.st) await sure(L.pg);
          await L.pg.setParams(items);
          if (L.st && L.mirror) items.forEach(function (it) { L.mirror.setParam(it[0], it[6], it[2], liveSnap()); });
        });
        await sleep(33);
      }
    } catch (e) { if (L.st) resync(e); else lost(e); }
    finally { L.flushing = false; }
  }
  // What a footswitch does, a label, or a hold footswitch: the whole preset, to what the pedal is playing and nowhere else, then read back.
  // Only while 1-3 play (reading it while 4-6 do can be heard), and only when 4-6 are known, as they go with it. Saving is the pedal's own.
  async function sendSwitches(what) {
    for (var i = 0; i < 80 && L.bank.made && !L.kept && (L.busy || L.loading || unitTimer); i++) await sleep(50);      // just saved on the pedal: being read
    if (!L.pg || !A.S.unit || !L.mirror || !L.bank) return;
    var S = A.S, u = S.unit, pg = L.pg, snap = liveSnap(), made = L.bank.made, bad = E.badSwitches(S.preset);
    if (bad) { putBack('Not sent: ' + bad + '. The preset is as it was.'); return; }
    if (L.bank.live) { putBack('Not sent: footswitches can be changed while snapshot 1, 2 or 3 plays. Pick one of those first.'); return; }
    if (made && !(L.kept && L.kept.known && L.kept.sure)) { putBack('Not sent: the app can\'t be sure of snapshots 4-6, which go along with a footswitch change. Save the preset first, then try again.'); return; }
    var want = P.open(S.preset.raw()), keep = { grid: S.grid, snap: S.snap, unit: u, name: S.name }, tok = A.hist.mark(), held = L.mirror.raw();
    var form = function (pr) { var b = pr.raw(); return made ? b : X.dropIdle(b, C); }, has = function (b) { return !!C.get(C.split(b).sections, X.KEY_SNAPS); };
    var whole = function (now, base) { var b = made ? X.withBank(now, base, C) : X.withDefaults(now, P, C) || now; if (!b) return null; var pr = E.label(P.open(b), L.bank); if (made) pr.ownBank(); return pr; };
    var blob = form(want), old = form(P.open(held));
    if (has(blob) !== made || has(old) !== made || blob.length > MAX_BLOB) { putBack('Not sent: the preset couldn\'t be put together with its snapshots 4-6. It is as it was.'); return; }
    L.flushing = L.selecting = true; A.status(what + ' Sending to the ' + DEV() + '…');
    try {
      await q(async function () {
        sureAt = 0; await sure(pg);
        var was = whole(await pg.readPreset(false), held);
        if (!was || !E.alike(P, was, P.open(held), snap)) throw Object.assign(new Error('Not sent: something was changed on the ' + DEV() + ' just now. Try again.'), { keep: true, moved: true });
        var check = async function (sent) { var b = await pg.snapBanks(), got = whole(await pg.readPreset(false), sent.raw()); return b && b.made === made && b.current === snap && got && filled(got.raw()) === filled(sent.raw()) && !E.switchesDiffer(got, sent).length && E.alike(P, got, sent, snap) ? got : null; };
        await pg.writeOnly(blob); var got = await check(want);
        if (!got) {
          await pg.writeOnly(old); var back = await check(P.open(held));
          throw Object.assign(new Error('The ' + DEV() + ' didn\'t take that as it was sent. ' + (back ? 'The preset is as it was, here and on the pedal.' : 'Load the preset again on the pedal: what it plays now may not be right. Nothing was saved.')), { keep: true });
        }
        var c = await pg.current(); if (c.preset !== u.slot || c.setlist !== u.setlist || L.pg !== pg || A.S.unit !== u) return;
        if (A.hist.rev() !== tok.rev) { setMirror(got.raw()); L.lastBuffer = got.raw(); A.hooks.edited(); return; }      // changed again meanwhile: that goes next
        reload(got.raw(), keep, 'sent');
        A.status(what + ' On the ' + DEV() + ' now; Save to device keeps it.');
      });
    } catch (e) { resync(e); }
    finally { L.flushing = false; sureAt = 0; setTimeout(function () { L.selecting = false; }, 600); }
  }
  // ---- block changes, block on/off and snapshot names/colours go to the unit as a whole edit buffer (0x15, as
  // podgo/blocks.py since 8 Nov), then read back. For block changes the unit is the judge of its limits: if the
  // chain that comes back isn't the one sent, the previous buffer goes back.
  function chainOf(pr) { return pr.blocks().map(function (b) { return b.empty ? null : b.model + (b.cab > 0 ? '+' + b.cab : ''); }).join(','); }
  function snapsOf(pr) {
    return JSON.stringify(pr.snapshots().filter(function (x) { return !x.missing; })
      .map(function (x) { return [x.name, x.colour, x.blocks]; }));
  }
  function labelsOf(pr) {
    var seen = {};
    pr.footswitches().forEach(function (f) { if (f.type === 'block' && f.custom) seen[f.fs + ':' + f.custom] = 1; });
    return Object.keys(seen);
  }
  function canSend() {
    if (!L.pg || !A.S.unit || mismatch()) return false;
    if (L.ro && !L.blocks) { roNote(); return false; }
    if (L.fw && L.fw.fx5 === false && fx5Blocks(A.S.preset).length) {
      A.status('This preset has one of the five extra effects, but ' + FX5_NO + ', so changes stay here.', true);
      return false;
    }
    if (!sixSure(A.S.preset)) {
      A.status('This preset now has snapshots 5 and 6, which the firmware on this ' + DEV() + ' can\'t hold, so changes stay here until it runs the six-snapshot firmware.', true);
      return false;
    }
    return true;
  }
  function send(what, isBlocks) {
    if (L.st && L.can.knobs) { if (L.pg && A.S.unit && !mismatch()) sendEdits(what).catch(lost); return; }
    if (!canSend()) return;
    if (L.matching) { matchStop().then(function () { send(what, isBlocks); }); return; }
    var S = A.S, tok = A.hist.mark(), sent = S.preset.save(), keep = { grid: S.grid, snap: S.snap, unit: S.unit, name: S.name };
    L.selecting = true;
    A.status(what + ' Sending to the ' + DEV() + '…');
    q(async function () {
      if (sent.length > MAX_BLOB) throw new Error('The preset grew past ' + MAX_BLOB + ' bytes. Not sent.');
      var before = await rd();       // the unit's buffer as it is now (knob edits included)
      var back;
      try { back = await put(sent, before); }
      catch (e) {
        if (!e.back) throw e;
        reload(e.back, keep, 'refused', tok);
        A.status('The ' + DEV() + ' refused that (over one of its limits, most likely DSP). The preset is as it was, here and on the unit.', true);
        return;
      }
      var got = openUnit(back), want = P.open(sent);
      // One of the five that comes back as the Send/Return model (filled out to its values) proves the firmware lacks
      // them. One that comes back empty doesn't: the unit drops a block over its DSP limit too (and, on stock
      // firmware, one with more values than the Send/Return model has), so that goes to the limits check below.
      var gone = fx5Blocks(want).filter(function (b) { var g = got.block(b.grid); return !g.empty && B.fx5Kind(g.model, g.values.length) !== 'fx5'; });
      if (gone.length) {
        if (L.fw) L.fw.fx5 = false;
        await L.pg.writeEditBuffer(before); back = await rd();
        reload(back, keep, 'refused', tok);
        A.status('Not sent: ' + FX5_NO + '. The preset is as it was, here and on the unit.', true);
        return;
      }
      var fx5Kept = fx5Blocks(want).filter(function (b) { var g = got.block(b.grid); return !g.empty && B.fx5Kind(g.model, g.values.length) === 'fx5'; });
      if (fx5Kept.length && L.fw) L.fw.fx5 = true;
      if (isBlocks && chainOf(got) !== chainOf(want)) {
        await L.pg.writeEditBuffer(before); back = await rd();
        reload(back, keep, 'refused', tok);
        var fxNew = fx5Blocks(want).some(function (b) { return got.block(b.grid).empty; }) && !(L.fw && L.fw.fx5 === true);
        A.status('The ' + DEV() + ' refused that (over one of its limits' + (fxNew ? ', or its firmware doesn\'t have that effect' : '') + '). The preset is as it was, here and on the unit.', true);
        return;
      }
      if (A.hist.rev() !== tok.rev) {                  // changed again while this was on its way (another undo, a knob): send that too, don't show the older one
        L.lastBuffer = back; A.hooks.edited(); return;
      }
      if (!sixCheck(want, back)) {
        reload(back, keep, 'sent'); L.lastBuffer = back;
        A.status(what + ' The ' + DEV() + ' didn\'t keep snapshots 5 and 6, so it isn\'t running the six-snapshot firmware. The preset here is what the unit has now.', true);
        return;
      }
      var same = snapsOf(got) === snapsOf(want);
      var dropped = labelsOf(want).filter(function (x) { return labelsOf(got).indexOf(x) < 0; });
      var layOk = L.hx || got.hybridLayout().layout.join() === want.hybridLayout().layout.join();
      reload(layOk ? back : sent, keep, 'sent');    // a firmware without layouts: keep the app's layout, say so
      L.lastBuffer = back;                         // what the unit holds: no re-read for its own echo
      if (dropped.length) {
        A.status(what + ' The ' + DEV() + ' didn\'t keep the switch name' + (dropped.length > 1 ? 's ' : ' ') + dropped.map(function (x) { return '"' + x.split(':')[1] + '"'; }).join(', ') + '.', true);
        return;
      }
      if (A.S.note && same && layOk) { A.status(A.S.note); A.S.note = null; return; }   // a message the edit left (the per-snapshot capture)
      A.status(what + (!layOk ? ' This ' + DEV() + ' firmware doesn\'t keep hybrid layouts (it needs the layout build); the layout stays here only.'
        : same ? ' On the ' + DEV() + ' now; Save to device keeps it.' : ' Sent, but the ' + DEV() + ' reads back different snapshot settings: check the device.'), !same || !layOk);
    }).catch(lost).finally(function () { setTimeout(function () { L.selecting = false; }, 600); });
  }
  A.hooks.blocks = function (what) { send(what, true); };
  var editTimer = null;
  A.hooks.edited = function () {                     // on/off, names, colours: a moment's pause collects a few clicks
    if (!L.pg || !A.S.unit || mismatch()) return;
    clearTimeout(editTimer);
    editTimer = setTimeout(function () { editTimer = null; send('Changed.', false); }, 350);
  };
  // Undo or redo: the whole preset goes, checked like a block change, and the unit goes to the snapshot shown
  A.hooks.restored = function (what) {
    if (!L.pg || !A.S.unit || mismatch()) return;
    if (L.st && L.can.knobs && A.S.snap !== liveSnap()) { putBack('Not undone: that change was in another snapshot than the one playing. Pick it first.'); return; }
    L.pending.clear(); clearTimeout(editTimer);
    editTimer = setTimeout(function () { editTimer = null; send(what, true); }, 250);   // a few quick undos go as one
    A.hooks.snap(A.S.snap);
  };
  // the unit's copy of the preset replaces the one here. how: 'sent' (read back after a send), 'refused' (tok: the
  // history's mark from before it), 'snap' (it changed snapshot), 'unit' (something was changed on it)
  function reload(blob, keep, how, tok) {
    var S = A.S, was = S.dirty;
    A.hist.flush();
    S.preset = P.open(blob); L.lastBuffer = blob; setMirror(blob);
    if (L.liveSnap >= S.preset.snapCount()) L.liveSnap = S.preset.current();      // 5 or 6 was playing and has gone
    if (keep.grid === null && S.io !== null) S.grid = null;          // the input or output card stays open
    else S.grid = keep.grid !== null && !S.preset.block(keep.grid).empty ? keep.grid : (S.preset.blocks().find(function (b) { return !b.empty; }) || { grid: null }).grid;
    S.snap = Math.min(keep.snap, S.preset.snapshots().length - 1);
    S.unit = keep.unit; S.name = keep.name;
    if (how === 'refused') { A.hist.refused(tok); A.mark(!A.hist.atSaved()); }
    else if (how === 'unit') A.mark(A.hist.unit('on the ' + DEV()) || was);
    else { A.hist.sync(); A.mark(how === 'snap' ? was : !A.hist.atSaved()); }
    A.render(); dspSoon();
  }

  // ---- what the unit says
  var reRender = null;
  // Another preset was loaded on the unit while this one has changes: they stay here, but no longer go to the unit, where they
  // would land in the other preset. The same slot loaded again (or our own load, told late) changes nothing here.
  function movedAway() {
    var u = A.S.unit; if (!u) return;
    q(function () { return L.pg.current(); }).then(function (c) {
      if (A.S.unit !== u || (c.preset === u.slot && c.setlist === u.setlist)) return;
      letGo(); A.hist.clear(); A.render(); renderLists();
      A.status('The ' + DEV() + ' is on ' + slotLabel(c.setlist, c.preset) + ' now. Your changes to ' + A.S.name + ' are kept here but no longer reach it: use Save to device to keep them, or click a preset in the list.');
    }).catch(lost);
  }
  function onNote(m) {
    if (!(m instanceof Map)) return;
    var ev = m.get(0x69), body = m.get(0x6a);
    if (ev === 4) {                                   // a preset was loaded on the unit
      L.kept = null;
      if (L.selecting) return;
      if (!A.S.dirty) setTimeout(function () { if (L.pg) readCurrent().catch(lost); }, 300);
      else movedAway();
      return;
    }
    if (ev === 42 && body instanceof Map && typeof body.get(0x5c) === 'number') {   // a snapshot switched on the unit
      var to = body.get(0x5c), S = A.S;
      if (L.st && L.bank) { bankSoon(100); return; }   // 0-2 whichever three play: ask which
      if (L.snapping) return;                          // our own switch coming back (it may say 4 for 5 and 6)
      L.liveSnap = to;
      if (S.preset && to !== S.snap && S.preset.snapshots()[to]) { S.snap = to; A.render(); }
      unitSnap = true; clearTimeout(unitTimer); unitTimer = setTimeout(refreshFromUnit, 150);
      return;
    }
    if (ev === 42 || ev === 46) { if (L.snapping) return; }
    if (ev === 22 && A.geqShown()) geqEvent();   // a global setting changed on the unit
    if (ev !== 0x1e) { if (NOISE.indexOf(ev) < 0) unitChanged(ev); return; }
    if (!(body instanceof Map) || !(body.get(0x6a) instanceof Map) || !A.S.preset) return;
    var p = body.get(0x6a), grid = p.get(0x62), k = p.get(0x1c), v = p.get(0x77);
    var two = p.get(0x1a) === 1;                      // a dual cab's second cab
    if (two) { if (!A.S.preset.second(grid)) return; k = 1000 + k + (p.get(0x1d) === false ? A.S.preset.knobs(grid, 1) : 0); }
    else if (p.get(0x1d) === false) {                      // an extra value (Trails): it sits after the knobs
      var eb = A.S.preset.block(grid); if (!eb || eb.empty) return;
      k = (A.S.preset.helix && legacyCab(eb) ? A.S.preset.knobs(grid) : A.info(eb.model, eb.values.length, eb.own).params.length) + k;
    }
    if (v && typeof v === 'object' && 'v' in v) v = v.v;
    if (performance.now() - (L.sentAt[grid + ':' + k] || 0) < 1000) return;   // our own change coming back
    if (L.st && L.bank) { heard.set(grid + ':' + k, [grid, k, v]); hearKnobs(); return; }
    A.hist.before('on the ' + DEV());
    try { A.S.preset.setParam(grid, k, v, null); } catch (e) { return; }
    if (L.mirror) try { L.mirror.setParam(grid, k, v, null); } catch (e) { /* not there */ }
    A.hist.touch('on the ' + DEV()); A.mark(true);
    // while a knob on the unit turns: redraw at most every 60 ms (not only once it stops)
    if (A.shows(grid) && !reRender) reRender = setTimeout(function () { reRender = null; A.renderBlock(); }, 60);
  }

  // An HX Stomp also tells every knob that gets another value from a change of snapshot, and before it says that one changed: taken as it
  // comes, that would go in the snapshot being left (seen 2027-01-01). So it is asked first which one plays; if another does, its read shows them.
  var heard = new Map(), hearing = false;
  function hearKnobs() {
    if (hearing) return; hearing = true;
    var pg = L.pg, u = A.S.unit;
    q(function () { return pg.snapBanks(); }).then(function (b) {
      var all = Array.from(heard.values()); heard.clear();
      if (L.pg !== pg || !u || A.S.unit !== u || !A.S.preset) return;
      if (!b || L.snapping || L.selecting || b.current !== liveSnap() || A.S.snap !== b.current) { bankSoon(100); return; }
      A.hist.before('on the ' + DEV()); var did = false;
      all.forEach(function (x) {
        try { if (A.S.preset.paramIn(x[0], x[1], b.current) === x[2]) return; A.S.preset.setParam(x[0], x[1], x[2], b.current); did = true; } catch (e) { return; }
        if (L.mirror) try { L.mirror.setParam(x[0], x[1], x[2], b.current); } catch (e) { /* not there */ }
      });
      if (!did) return;
      A.hist.touch('on the ' + DEV()); A.mark(true);
      if (all.some(function (x) { return A.shows(x[0]); }) && !reRender) reRender = setTimeout(function () { reRender = null; A.renderBlock(); }, 60);
    }).catch(lost).finally(function () { hearing = false; if (heard.size && L.pg === pg) hearKnobs(); });
  }

  // Changes made on the unit other than knobs (block on/off, model, move, add, remove, snapshot): read the edit
  // buffer again a moment later and show it, keeping the block and snapshot in view. Not while this app is
  // sending (its own changes come back as events too). Events that carry no change are ignored: 4/8 preset
  // load (handled above), 20 request done, 22 idle/global setting, 23 snapshot committed, 41 footswitch press
  // (a 49 follows), 46 (follows 42). PROTOCOL notes: fretwire docs/protocol.md, notes/MORF-X-PHASE2-COMMANDS.md.
  var NOISE = [4, 8, 20, 22, 23, 41, 46];
  var unitTimer = null, unitLast = 0, unitSnap = false;
  function unitChanged(ev) {
    if (!L.pg || !A.S.unit || !A.S.preset || L.selecting) return;
    if (ev === 42) unitSnap = true;
    clearTimeout(unitTimer);
    var wait = Math.max(250, 1000 - (performance.now() - unitLast));   // at most one read a second
    unitTimer = setTimeout(refreshFromUnit, wait);
  }
  function refreshFromUnit() {
    unitTimer = null;
    var ae = document.activeElement, typing = ae && (ae.tagName === 'INPUT' && ae.type === 'text' || ae.tagName === 'SELECT');
    if (!A.S.unit) return;
    if (!L.pg || L.selecting || L.flushing || L.pending.size || editTimer || typing) { if (L.pg) unitTimer = setTimeout(refreshFromUnit, 400); return; }
    unitLast = performance.now(); A.hist.flush();
    var r0 = A.hist.rev();
    var S = A.S, followSnap = unitSnap || S.snap === liveSnap() || !!(L.bank && !S.preset.snapshots()[liveSnap()]);   // (4-6 playing, not shown until now)
    unitSnap = false;
    var saved = L.justSaved; L.justSaved = false;
    q(function () { return rd(); }).then(function (blob) {
      if (L.selecting || !A.S.unit) return;
      if (L.st && L.snapping) { keepMirror(); L.justSaved = L.justSaved || saved; unitSnap = true; unitChanged(0); return; }     // another snapshot was picked here during the read: that one's own read shows it
      if (A.hist.rev() !== r0) { keepMirror(); L.justSaved = L.justSaved || saved; unitChanged(0); return; }     // something changed here during the read: look again
      if (L.lastBuffer && sameBytes(blob, L.lastBuffer)) { keepMirror(); if (L.st && L.bank && followSnap) A.status('Snapshot ' + (liveSnap() + 1) + ' on the ' + DEV() + '.' + bankNote()); return; }
      var got = openUnit(blob);
      if (L.st && L.can.knobs && S.snap === liveSnap() && E.alike(P, got, S.preset, liveSnap())) {          // our own change, come round, with its switch's light: not a step of its own
        var edited = S.dirty; if (sameBytes(blob, S.preset.raw())) { L.lastBuffer = blob; setMirror(blob); } else { reload(blob, { grid: S.grid, snap: S.snap, unit: S.unit, name: S.name }, 'snap'); A.mark(edited); }
        return;
      }
      if (typeof L.liveSnap === 'number') L.liveSnap = playing(L.liveSnap, got);   // a switch to 5 or 6 on the unit reports 4
      var keep = { grid: S.grid, snap: followSnap ? liveSnap() : S.snap, unit: S.unit, name: S.name };
      var went = L.st && L.can.knobs && followSnap && S.preset.current() !== liveSnap();       // only another snapshot: not a step to undo
      reload(blob, keep, went ? 'snap' : 'unit'); if (saved && L.can.knobs && !L.pending.size && !editTimer) A.dirty(false);     // what it holds is what it saved
      A.status('Updated from the ' + DEV() + '.' + bankNote());
    }).catch(lost);
  }
  function sameBytes(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  // ---- save to the unit
  function modal() {
    if (L.ro && !L.save) { roNote(); return; }
    var S = A.S, ov = document.createElement('div'); ov.className = 'overlay';
    ov.innerHTML =
      '<div class="dialog card" role="dialog" aria-modal="true" aria-labelledby="sv-h">' +
      '<div class="eyebrow">Save to device</div><h2 id="sv-h">Where should it go?</h2>' +
      '<div class="field"><label for="sv-list">Set list</label><select id="sv-list"></select></div>' +
      '<div class="field"><label for="sv-slot">Slot</label><select id="sv-slot"></select></div>' +
      '<div class="field"><label for="sv-name">Name on the unit</label><input id="sv-name" type="text" maxlength="16" spellcheck="false"></div>' +
      '<label class="warn" id="sv-warnrow" hidden><input type="checkbox" id="sv-ok"><span id="sv-warn"></span></label>' +
      '<p class="hint" id="sv-info"></p>' +
      '<div class="row"><button class="ghost" id="sv-cancel">Cancel</button><button id="sv-go">Save</button></div></div>';
    document.body.appendChild(ov);
    var list = ov.querySelector('#sv-list'), slotSel = ov.querySelector('#sv-slot'), nm = ov.querySelector('#sv-name');
    var warnRow = ov.querySelector('#sv-warnrow'), ok = ov.querySelector('#sv-ok'), go = ov.querySelector('#sv-go');
    SETLISTS.forEach(function (s) { var o = document.createElement('option'); o.value = s.id; o.textContent = s.name; list.appendChild(o); });
    function firstFree(id) { var l = L.lists[id] || []; for (var i = 0; i < l.length; i++) if (isFree(id, i)) return i; return -1; }
    function fillSlots(pick) {
      var id = +list.value, l = L.lists[id] || [];
      slotSel.innerHTML = '';
      l.forEach(function (p, i) {
        var o = document.createElement('option'); o.value = i;
        o.textContent = (L.hx ? slotName(i) : String(i + 1)) + '  ' + (isFree(id, i) ? '— free —' : p.name);
        slotSel.appendChild(o);
      });
      if (pick !== undefined && pick >= 0) slotSel.value = pick;
      check();
    }
    function check() {
      var id = +list.value, slot = +slotSel.value, cur = nameAt(id, slot), free = isFree(id, slot);
      var self = S.unit && S.unit.setlist === id && S.unit.slot === slot;
      warnRow.hidden = free;
      ov.querySelector('#sv-warn').textContent = free ? '' :
        (self ? 'Replace ' + slotLabel(id, slot) + ' "' + cur + '" (the preset you opened) with these edits.' :
                'Overwrite ' + slotLabel(id, slot) + ' "' + cur + '". It will be replaced.') +
        (!L.hx && id === 0 ? ' This is a factory preset.' : '') + ' A copy is kept first in ' + (L.keptIn || (L.place ? L.place + ' > Unit backups' : 'the Unit backups folder')) + '.';
      ok.checked = false;
      go.disabled = !free && !ok.checked;
      ov.querySelector('#sv-info').textContent = (free ? 'The slot is named "' + FREE + '", so it looks free; a copy of what\'s there is kept first anyway. ' : '') +
        (L.st ? 'The ' + DEV() + ' saves what it is playing, with all its snapshots, and the app reads it back to check.'
          : 'The unit loads that slot, takes this preset into its edit buffer and saves it there, then the app reads it back to check.');
    }
    ok.onchange = function () { go.disabled = !ok.checked; };
    list.onchange = function () { fillSlots(firstFree(+list.value)); };
    slotSel.onchange = check;
    nm.value = (S.name || 'Preset').slice(0, 16);
    var startList = S.unit ? S.unit.setlist : L.tab, startSlot = S.unit ? S.unit.slot : firstFree(L.tab);
    if (!S.unit && startSlot < 0) startSlot = 0;
    list.value = startList; fillSlots(startSlot);
    function close() { ov.remove(); }
    ov.querySelector('#sv-cancel').onclick = close;
    ov.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    go.onclick = function () {
      var id = +list.value, slot = +slotSel.value, name = nm.value.replace(/[^\x20-\x7e]/g, '').slice(0, 16) || 'Preset';
      close(); saveToUnit(id, slot, name);
    };
    nm.focus();
  }

  function sectionsDiffer(a, b) {
    var sa = C.split(a).sections.e, sb = C.split(b).sections.e, out = [];
    var enc = function (kv) { return Array.from(C.encode(kv[1])).join(','); };
    var mb = {}; sb.forEach(function (kv) { mb[kv[0].v] = enc(kv); });
    sa.forEach(function (kv) { if (mb[kv[0].v] !== enc(kv)) out.push(kv[0].v); });
    return out;
  }

  // An HX Stomp with HXtra saves what it plays itself (0x46), so all six snapshots go as the pedal has them: nothing is sent back to it first
  async function saveStomp(setlist, slot, name) {
    var S = A.S, pg = L.pg, u = S.unit, where = slotLabel(setlist, slot), keep = S.grid, said = false;
    if (!u || !L.mirror) { A.status('Not saved: the preset here isn\'t the one the ' + DEV() + ' is playing. Click it in the list first.', true); return; }
    for (var i = 0; i < 100 && (L.pending.size || L.flushing || L.snapping || editTimer || unitTimer); i++) await sleep(50);
    if (L.pg !== pg || S.unit !== u || L.selecting) return;
    L.selecting = true; $('btnSaveUnit').disabled = true;
    try {
      A.status('Saving to ' + where + ': keeping a copy of what\'s there…');
      var was = nameAt(setlist, slot), old = await q(async function () { await pg.quiet(1500); return pg.readStored(setlist, slot); });
      if (!old && !isFree(setlist, slot)) throw Object.assign(new Error('what\'s there couldn\'t be read to keep a copy. Nothing was saved.'), { keep: true });
      var bk = old && await api.unitBackup(where + ' ' + was, C.packPlain({ format: 'hx-preset', version: 1, device: 'helix', name: was, saved: new Date().toISOString(), source: { setlist: setlist, slot: slot }, blob: old }));
      A.status('Saving to ' + where + '…');
      var want = null, six = false;
      await q(async function () { sureAt = 0; await sure(pg); want = P.open(L.mirror.raw()); six = L.bank.made; said = true; await pg.saveAs(slot, name, setlist); });
      await sleep(1000);
      var back = await q(async function () {
        await pg.quiet(1500); var got = await pg.readStored(setlist, slot), c = await pg.current();
        if ((c.preset !== slot || c.setlist !== setlist) && got && !E.differs(P, P.open(got), want).length) await pg.select(slot, setlist);      // saved somewhere else: go on with that one, now that it is known to be there
        return got;
      });
      var got = back && P.open(back), kept = old ? ' Previous contents kept in ' + keptAs(bk) + '.' : '';
      if (!got || !got.blocks().some(function (b) { return !b.empty; }) && want.blocks().some(function (b) { return !b.empty; })) throw Object.assign(new Error(where + ' reads back empty.' + kept), { keep: true });
      var no6 = six && !got.bank, diff = E.differs(P, got, want).filter(function (n) { return six || n < 4; }), sw = E.switchesDiffer(got, want);
      if (A.holdSaved) A.holdSaved({ list: u.setlist, slot: u.slot, name: u.name }, { list: setlist, slot: slot, name: name });
      L.kept = null; await loadLists(); await readCurrent(); L.bankSeen = null;       // (our own save: no news when the pedal is next asked)
      if (keep !== null && !A.S.preset.block(keep).empty) { A.S.grid = keep; A.render(); }
      A.status('Saved "' + name + '" to ' + where + '.' + (no6 ? ' Snapshots 4-6 are not in it: check them on the pedal.' : diff.length ? ' Snapshot' + (diff.length > 1 ? 's ' : ' ') + diff.join(', ') + ' came back different from what was here: what you see now is what was saved.' : sw.length ? ' Check ' + sw.join(', ') + ' on the pedal: what is on ' + (sw.length > 1 ? 'them, or their labels,' : 'it, or its label,') + ' came back different.' : ' Read back: as it was here, with ' + (six ? 'all six snapshots.' : 'its snapshots.')) + kept, no6 || diff.length > 0 || sw.length > 0);
    } catch (e) {
      var err = new Error('Saving to ' + where + ' stopped: ' + e.message + (said ? ' Check the slot on the pedal before saving again.' : '')); err.keep = e.keep; lost(err);
    } finally { $('btnSaveUnit').disabled = false; setTimeout(function () { L.selecting = false; }, 600); }
  }

  async function saveToUnit(setlist, slot, name) {
    if (L.st) return saveStomp(setlist, slot, name);
    var S = A.S, where = slotLabel(setlist, slot), oldName = nameAt(setlist, slot);
    var blob, keepGrid = S.grid, keepIo = S.io, keepSnap = S.snap;
    try {
      blob = S.preset.save();
      P.open(blob);
      if (blob.length > MAX_BLOB) throw new Error('This preset is ' + blob.length + ' bytes, more than a ' + DEV() + ' preset should be. Not sent.');
      if (!sixSure(S.preset)) throw new Error('This preset has snapshots 5 and 6, but the ' + DEV() + ' isn\'t running the six-snapshot firmware. Not sent.');
    } catch (e) { A.status(e.message, true); return; }
    if (!(await fx5Sure(S.preset))) { A.status('Not saved: this preset has one of the five extra effects, but ' + FX5_NO + '.', true); return; }
    L.selecting = true;
    $('btnSaveUnit').disabled = true;
    try {
      // 1. keep what's in the slot now
      A.status('Saving to ' + where + ': keeping a copy of what\'s there…');
      await q(function () { return L.pg.select(slot, setlist); });
      var old = await q(function () { return rd(); });
      var bk = await api.unitBackup(where + ' ' + oldName, C.packPlain({ format: 'podgo-preset', version: 1, name: oldName,
        saved: new Date().toISOString(), source: { setlist: setlist, slot: slot }, blob: old }));
      // 2. this preset into the edit buffer, then save it to the slot
      A.status('Saving to ' + where + '…');
      await q(function () { return put(blob, old); });
      await q(function () { return L.pg.saveAs(slot, name, setlist); });
      // 3. read it back
      await q(function () { return L.pg.select(slot, setlist); });
      var back = await q(function () { return rd(); });
      openUnit(back);
      var lost56 = !sixCheck(P.open(blob), back);
      var diff = sectionsDiffer(blob, back);
      await loadLists();
      A.loadBlob(back, name, null, true);
      L.lastBuffer = back;
      S.unit = { setlist: setlist, slot: slot, name: name };
      // stay on the block and snapshot you were working on (the read-back reload starts from the first block)
      if (keepGrid !== null && keepGrid !== undefined && S.preset && !S.preset.block(keepGrid).empty) S.grid = keepGrid;
      if (keepIo !== null && S.preset) { S.io = keepIo; S.grid = null; }
      if (typeof keepSnap === 'number' && S.preset && keepSnap < S.preset.snapshots().length && keepSnap !== S.snap && A.hooks.snap) { S.snap = keepSnap; A.hooks.snap(keepSnap); }
      A.render();
      $('fileName').textContent = where + ' on the ' + DEV() + '';
      showLive(); renderLists();
      if (lost56) { A.status('Saved "' + name + '" to ' + where + ', but without snapshots 5 and 6: the ' + DEV() + ' isn\'t running the six-snapshot firmware. Previous contents kept in ' + keptAs(bk) + '.', true); return; }
      A.status('Saved "' + name + '" to ' + where + '. Read back: ' +
        (diff.length ? 'differs in section ' + diff.join(', ') + ' (the unit keeps its own state there)' : 'identical') +
        '. Previous contents kept in ' + keptAs(bk) + '.');
    } catch (e) {
      var err = new Error('Saving to ' + where + ' stopped: ' + e.message + ' Check the slot on the unit before saving again.');
      err.keep = e.keep; lost(err);
    } finally {
      $('btnSaveUnit').disabled = false;
      setTimeout(function () { L.selecting = false; }, 600);
    }
  }

  $('btnConnect').onclick = connect;
  // ---- the demo
  function demoModels(blank) {                         // the app's own list of models for that pedal: an empty preset of its kind is opened to get it
    A.loadBlob(blank, FREE, null); var c = A.catalogue(), l = ((c && c.list) || []).map(function (d) { return A.isNamModel(d.model) ? A.namDefaults(d) : d; }); L.demoBy = {}; l.forEach(function (d) { L.demoBy[d.model] = d; }); return l;
  }
  A.hooks.demo = function () { return L.pg ? L.demo : null; };
  $('demoList').append.apply($('demoList'), window.PGDemo.KINDS.map(function (k) {
    var b = document.createElement('button'), im = document.createElement('img'), t = document.createElement('b'), s = document.createElement('span'), d = U.DEVICES.find(function (x) { return x.productId === k.product; });
    b.type = 'button'; b.dataset.demo = k.id; im.src = d.image; im.alt = ''; t.textContent = k.name; s.textContent = k.note; b.append(im, t, s);
    b.onclick = function () { $('demoDlg').close(); connect(null, k.id); }; return b;
  }));
  $('btnDemo').onclick = $('btnDemo2').onclick = function () { if (!L.pg && !L.connecting) $('demoDlg').showModal(); };
  $('demoClose').onclick = function () { $('demoDlg').close(); };
  if (STOMP) $('btnDemo').hidden = $('btnDemo2').hidden = document.querySelector('.demohint').hidden = true;
  $('btnSaveUnit').onclick = function () { if (L.pg && A.S.preset) modal(); };
  // Before the window closes or the app quits (main.js asks): let the request in flight finish, then close the
  // session properly (FIN on each stream, release the interface). A session left open seems to upset the unit:
  // it froze on 9 Dec after many test runs that quit while connected (notes/companion-crash/2026-12-09-incident.md).
  async function shutdown(why) {
    await matchStop();
    var pg = L.pg;
    if (!pg) return 'not connected';
    clearTimeout(editTimer);
    await Promise.race([chain.catch(function () {}), sleep(3000)]);
    L.pg = null;
    try { await Promise.race([pg.close(), sleep(3000)]); } catch (e) { /* gone */ }
    offline(why || 'Disconnected from the ' + DEV() + '.');
    return 'closed';
  }
  window.__live = { onNote: onNote, restorePick: function (o) { restorePick(backupPresets(o), o); }, L: L, q: q, connect: connect, readCurrent: readCurrent, renderLists: renderLists, showLive: showLive, openFromUnit: openFromUnit, saveToUnit: saveToUnit, shutdown: shutdown };
})();
