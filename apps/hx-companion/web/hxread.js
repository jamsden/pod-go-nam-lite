// Read from Helix: read-only. Opens a Helix Floor/Rack/LT preset in the editor straight from the unit.
// Each read is one short USB session (connect, read, close cleanly: FIN on every stream, release the interface).
// Reading sends only 0x17 current, the librarian list, 0x14 load (switching presets, as a footswitch does) and 0x16
// read edit buffer.
// Send to Helix: the open Helix preset into the Helix's edit buffer (0x15), then read back and compared byte for
// byte; nothing saved (the owner saves on the Helix to keep it). What the Helix held before is read first and kept,
// and Undo send writes it back (also compared). Refused unless the preset's firmware matches the Helix's. Tried on
// the owner's Helix Floor 2026-12-19 with them present (notes/companion-hx-probe/write_test*.py).
// Save to Helix slot: switch to the chosen slot, keep what is saved there, write the preset (0x15, compared), save
// it there with the chosen name (0x46), reload the slot and compare. Undo save puts the kept preset and name back
// the same way. As tried on the owner's Helix Floor 2026-12-19 (save_test.py, 04C), with them present.
(function () {
  'use strict';
  var A = window.CompanionApp, U = window.PODGOUSB, $ = function (id) { return document.getElementById(id); };
  var HELIX = U.DEVICES.filter(function (d) { return d.productId === 0x4248; });   // Helix Floor (probed 2026-11-16, 2026-12-19)
  var READ = U.DEVICES.filter(function (d) { return d.productId === 0x4248 || d.productId === 0x4245; });   // reading also from the HX Effects (read-only, 2026-12-19)
  var H = { pg: null, busy: false, setlist: null };

  async function session(fn, devs) {     // one connection for fn(pg), always closed afterwards; writes: Helix Floor only
    if (H.busy) throw new Error('Still talking to the device.');
    H.busy = true;
    var pg = null;
    try {
      pg = await U.connect(navigator.usb, { devices: devs || HELIX, others: U.OTHERS, otherName: window.companion && window.companion.otherUnit });
      H.pg = pg;
      return await fn(pg);
    } finally {
      H.pg = null;
      if (pg) { try { await Promise.race([pg.close(), new Promise(function (r) { setTimeout(r, 3000); })]); } catch (e) { /* gone */ } }
      H.busy = false;
    }
  }
  function nice(e) {
    var m = e && e.message || String(e);
    if (/No device selected|requestDevice/i.test(m)) return 'No device found. Connect it by USB (quit HX Edit first) and try again.';
    return m;
  }

  // the dialog: the current preset first, then the set list's presets
  function show(cur, list, setlist) {
    var ov = document.createElement('div'); ov.className = 'overlay';
    ov.innerHTML = '<div class="dialog card picker hxread" role="dialog" aria-modal="true" aria-labelledby="hx-h">' +
      '<div class="eyebrow">Device · read only</div><h2 id="hx-h">Read a preset from the device</h2>' +
      '<div class="row hxtop"><button type="button" id="hx-cur"></button>' +
      '<label>Set list <select id="hx-sl"></select></label></div>' +
      '<p class="hint" id="hx-n">Reading another preset switches the device to it for a moment, then back to the one it was on. ' +
      'Unsaved changes on the device are lost when it switches, so save them on the device first. Nothing is written to the device.</p>' +
      '<ol class="models" id="hx-l"></ol>' +
      '<div class="row"><span class="hint" id="hx-s"></span><button class="ghost" id="hx-x">Close</button></div></div>';
    document.body.appendChild(ov);
    var close = function () { ov.remove(); };
    $('hx-x').onclick = close;
    ov.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    var cb = $('hx-cur');
    cb.className = 'primary';
    cb.textContent = 'Open the current preset: ' + (cur.name || 'preset ' + (cur.preset + 1)) + (cur.edited ? ' (with its unsaved changes)' : '');
    cb.title = 'Reads what the device is playing now, as it is (no switching)';
    cb.onclick = function () { readCurrent(close); };
    var sl = $('hx-sl');
    for (var i = 0; i < 8; i++) { var o = document.createElement('option'); o.value = i; o.textContent = String(i + 1); sl.appendChild(o); }
    sl.value = setlist;
    sl.onchange = function () {
      var n = +sl.value; $('hx-s').textContent = 'Reading set list ' + (n + 1) + '…';
      session(function (pg) { return pg.presetList(n); }, READ)
        .then(function (l) { fill(l, n); $('hx-s').textContent = ''; }, function (e) { $('hx-s').textContent = nice(e); });
    };
    function fill(l, n) {
      var ol = $('hx-l'); ol.innerHTML = '';
      l.forEach(function (p) {
        var li = document.createElement('li'), b = document.createElement('button'); b.type = 'button';
        b.innerHTML = '<span class="gc"></span><span class="mn"></span><span class="cost"></span>';
        b.children[0].textContent = String(Math.floor(p.index / 4) + 1).padStart(2, '0') + 'ABCD'[p.index % 4];
        b.children[1].textContent = p.name || '—';
        if (cur.setlist === n && cur.preset === p.index) b.children[2].textContent = 'now';
        if (/^New Preset$/.test(p.name)) li.className = 'no';
        b.onclick = function () { readOne(n, p, cur, close); };
        li.appendChild(b); ol.appendChild(li);
      });
    }
    fill(list, setlist);
  }

  // snapshots 5 and 6 come only when asked for, and only an HX Effects whose build tag says it has six is asked
  async function readAll(pg) {
    var b = await pg.readPreset(false), p = window.PGPreset.open(b);
    return p.lay && p.lay.device === 'hxfx' && p.fxMods() & 32 ? pg.readPreset(true) : b;
  }
  async function readCurrent(done) {
    try {
      A.status('Reading from the device…');
      var got = await session(async function (pg) { var c = await pg.current(); return { cur: c, blob: await readAll(pg) }; }, READ);
      open(got.blob, got.cur.name, got.cur);
      if (done) done();
    } catch (e) { A.status('Read from device: ' + nice(e), true); }
  }
  async function readOne(setlist, p, start, done) {
    if (!A.confirmLose()) return;
    var here = start.setlist === setlist && start.preset === p.index;
    var warn = here ? '' : 'The device switches to ' + (p.name || 'that preset') + ' to read it, then back to ' + (start.name || 'its preset') + '.' +
      (start.edited ? ' The device has unsaved changes to ' + start.name + ': they will be lost.' : ' Unsaved changes on the device would be lost.');
    if (warn && !window.confirm(warn + '\n\nGo ahead?')) return;
    try {
      A.status('Reading ' + (p.name || 'preset') + ' from the device…');
      var got = await session(async function (pg) {
        var now = await pg.current(), blob, name;
        if (now.setlist === setlist && now.preset === p.index) return { blob: await readAll(pg), name: now.name, cur: now };
        await pg.select(p.index, setlist);
        try { blob = await readAll(pg); name = (await pg.current()).name; }
        finally { await pg.select(now.preset, now.setlist); }      // back to where it was
        return { blob: blob, name: name, cur: { setlist: setlist, preset: p.index } };
      }, READ);
      open(got.blob, got.name || p.name, got.cur);
      if (done) done();
    } catch (e) { A.status('Read from device: ' + nice(e), true); }
  }
  function open(blob, name, cur) {
    A.loadBlob(blob, name || 'Device preset', null);
    A.dirty(false);
    A.status('Read ' + (name || 'the preset') + ' from the device (set list ' + (cur.setlist + 1) + ', ' +
      String(Math.floor(cur.preset / 4) + 1).padStart(2, '0') + 'ABCD'[cur.preset % 4] + '). It is open here only: Save as… keeps it as a file.');
  }

  $('btnHelix').onclick = async function () {
    var btn = $('btnHelix');
    if (!A.confirmLose()) return;
    btn.disabled = true;
    try {
      A.status('Looking for the device…');
      var got = await session(async function (pg) { var c = await pg.current(); return { cur: c, list: await pg.presetList(c.setlist) }; }, READ);
      A.status('Device found: ' + (got.cur.name || '') + '.');
      show(got.cur, got.list, got.cur.setlist);
    } catch (e) { A.status('Read from device: ' + nice(e), true); }
    finally { btn.disabled = false; }
  };

  // ---- Send to Helix (edit buffer only)
  var undo = null;                                  // { blob, where: {setlist, preset, name} }: what the Helix held before
  function same(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
  function slotName(c) { return 'set list ' + (c.setlist + 1) + ', ' + String(Math.floor(c.preset / 4) + 1).padStart(2, '0') + 'ABCD'[c.preset % 4]; }
  async function send() {
    var pr = A.S.preset;
    if (!pr || !pr.helix) { A.status('Open a preset for this device first.', true); return; }
    if (pr.lay.device !== 'helix') { A.status('That preset is for another kind of device: it can\'t go to this one.', true); return; }
    var blob = pr.save();
    try {
      A.status('Checking the device…');
      var cur = await session(async function (pg) { var c = await pg.current(); return { c: c, held: await pg.readPreset(false) }; });
      var P = window.PGPreset, fwU = P.open(cur.held).firmware(), fwP = pr.firmware();
      if (fwU !== fwP) { A.status('Not sent: this preset is from firmware ' + (fwP >> 8) + '.' + (fwP & 0xff).toString(16) + ', the device runs ' + (fwU >> 8) + '.' + (fwU & 0xff).toString(16) + '. Open it in HX Edit to convert it first.', true); return; }
      if (!window.confirm('Send "' + A.S.name + '" to the device?\n\nIt replaces what the device is playing now: ' + (cur.c.name || 'its preset') + ' (' + slotName(cur.c) + ')' +
        (cur.c.edited ? ', with its unsaved changes' : '') + '. Nothing is saved: to keep it, save on the device. Undo send puts back what was there.')) return;
      A.status('Sending to the device…');
      var res = await session(async function (pg) {
        var c2 = await pg.current(), held = await pg.readPreset(false);
        if (c2.setlist !== cur.c.setlist || c2.preset !== cur.c.preset || !same(held, cur.held)) throw new Error('The device changed while you were deciding: nothing sent. Try again.');
        await pg.writeEditBuffer(blob);
        return { back: await pg.readPreset(false), c: c2, held: held };
      });
      undo = { blob: res.held, where: res.c };
      $('btnHelixUndo').hidden = false;
      $('btnHelixUndo').title = 'Write back what the device held before: ' + (res.c.name || '') + ' (' + slotName(res.c) + ')';
      if (same(res.back, blob)) A.status('Sent to the device (' + slotName(res.c) + ', in place of ' + (res.c.name || 'its preset') + '); it read back identical. Not saved: save on the device to keep it, or Undo send.');
      else A.status('Sent, but the device read it back different. Use Undo send to put back what was there.', true);
    } catch (e) { A.status('Send to device: ' + nice(e), true); }
  }
  async function undoSend() {
    if (!undo) return;
    try {
      A.status('Putting back what the device held…');
      var ok = await session(async function (pg) {
        var c = await pg.current();
        if (c.setlist !== undo.where.setlist || c.preset !== undo.where.preset) throw new Error('The device is on another preset now (' + slotName(c) + '): go back to ' + slotName(undo.where) + ' first.');
        await pg.writeEditBuffer(undo.blob);
        return same(await pg.readPreset(false), undo.blob);
      });
      A.status(ok ? 'Put back what the device held before (' + slotName(undo.where) + '); it read back identical.' : 'Put back, but it read back different: check the device.', !ok);
      if (ok) { undo = null; $('btnHelixUndo').hidden = true; }
    } catch (e) { A.status('Undo send: ' + nice(e), true); }
  }
  // ---- Save to Helix slot (0x46), with undo
  var saved = null;                                 // { setlist, slot, blob, name }: what the slot held before
  function slotLabel(i) { return String(Math.floor(i / 4) + 1).padStart(2, '0') + 'ABCD'[i % 4]; }
  function cleanName(n) { return String(n || '').replace(/[^\x20-\x7e]/g, '').trim().slice(0, 16); }
  async function saveDialog() {
    var pr = A.S.preset;
    if (!pr || !pr.helix) { A.status('Open a preset for this device first.', true); return; }
    if (pr.lay.device !== 'helix') { A.status('That preset is for another kind of device: it can\'t go to this one.', true); return; }
    var cur;
    try { A.status('Reading the device…'); cur = await session(async function (pg) { var c = await pg.current(); return { c: c, list: await pg.presetList(c.setlist), held: await pg.readPreset(false) }; }); }
    catch (e) { A.status('Save to device: ' + nice(e), true); return; }
    var fwU = window.PGPreset.open(cur.held).firmware(), fwP = pr.firmware();
    if (fwU !== fwP) { A.status('Not saved: this preset is from firmware ' + (fwP >> 8) + '.' + (fwP & 0xff).toString(16) + ', the device runs ' + (fwU >> 8) + '.' + (fwU & 0xff).toString(16) + '. Open it in HX Edit to convert it first.', true); return; }
    A.status('');
    var ov = document.createElement('div'); ov.className = 'overlay';
    ov.innerHTML = '<div class="dialog card hxsave" role="dialog" aria-modal="true" aria-labelledby="hs-h">' +
      '<div class="eyebrow">Device</div><h2 id="hs-h">Save to a device preset slot</h2>' +
      '<div class="row"><label>Set list <select id="hs-sl"></select></label><label>Slot <select id="hs-slot"></select></label></div>' +
      '<div class="row"><label>Name <input id="hs-name" maxlength="16" spellcheck="false"></label></div>' +
      '<p class="hint" id="hs-w"></p>' +
      '<div class="row"><span class="hint" id="hs-s"></span><button class="ghost" id="hs-x">Cancel</button><button class="primary" id="hs-ok">Save to device</button></div></div>';
    document.body.appendChild(ov);
    var close = function () { ov.remove(); }, list = cur.list, sl = $('hs-sl'), so = $('hs-slot'), nm = $('hs-name');
    $('hs-x').onclick = close;
    ov.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    for (var i = 0; i < 8; i++) { var o = document.createElement('option'); o.value = i; o.textContent = String(i + 1); sl.appendChild(o); }
    sl.value = cur.c.setlist; nm.value = cleanName(A.S.name.replace(/\.[^.]*$/, ''));
    function rel(l) { var b = Math.min.apply(null, l.map(function (p) { return p.index; })); return l.map(function (p) { return { index: p.index - b, name: p.name }; }); }
    function fill(keep) {
      list = rel(list); so.innerHTML = '';
      list.forEach(function (p) { var o = document.createElement('option'); o.value = p.index; o.textContent = slotLabel(p.index) + ' · ' + (p.name || '—'); so.appendChild(o); });
      var firstEmpty = list.find(function (p) { return p.name === 'New Preset'; });
      so.value = keep !== undefined ? keep : firstEmpty ? firstEmpty.index : cur.c.preset;
      warn();
    }
    function warn() {
      var p = list.find(function (x) { return x.index === +so.value; }) || {};
      $('hs-w').textContent = 'Replaces ' + (p.name === 'New Preset' ? 'the empty slot ' : '"' + (p.name || '?') + '" in ') + 'set list ' + (+sl.value + 1) + ', ' + slotLabel(+so.value) +
        '. The device switches to that slot (unsaved changes on the device are lost) and saves this preset there. Undo save puts back what the slot held.';
      $('hs-ok').disabled = !cleanName(nm.value);
    }
    so.onchange = warn; nm.oninput = warn;
    sl.onchange = function () {
      $('hs-s').textContent = 'Reading set list ' + (+sl.value + 1) + '…';
      session(function (pg) { return pg.presetList(+sl.value); }).then(function (l) { list = l; fill(); $('hs-s').textContent = ''; }, function (e) { $('hs-s').textContent = nice(e); });
    };
    fill();
    $('hs-ok').onclick = function () {
      var setlist = +sl.value, slot = +so.value, name = cleanName(nm.value), p = list.find(function (x) { return x.index === slot; }) || {};
      if (p.name !== 'New Preset' && !window.confirm('Replace "' + (p.name || '?') + '" in set list ' + (setlist + 1) + ', ' + slotLabel(slot) + ' with "' + name + '"?\n\nUndo save can put it back while this window is open.')) return;
      close(); doSave(setlist, slot, name, pr.save());
    };
  }
  async function doSave(setlist, slot, name, blob) {
    var where = 'set list ' + (setlist + 1) + ', ' + slotLabel(slot);
    try {
      A.status('Saving to the device (' + where + ')…');
      var res = await session(async function (pg) {
        await pg.select(slot, setlist);
        var c = await pg.current();
        if (c.setlist !== setlist || c.preset !== slot) throw new Error('The device did not switch to ' + where + ': nothing saved.');
        var orig = await pg.readPreset(false), origName = c.name;
        await pg.writeEditBuffer(blob);
        if (!same(await pg.readPreset(false), blob)) { await pg.writeEditBuffer(orig); throw new Error('The device did not take the preset: nothing saved.'); }
        await pg.saveAs(slot, name, setlist);
        await pg.select(slot, setlist);                       // reload from the slot to check what was stored
        return { ok: same(await pg.readPreset(false), blob), orig: orig, origName: origName };
      });
      saved = { setlist: setlist, slot: slot, blob: res.orig, name: res.origName };
      undo = null; $('btnHelixUndo').hidden = true;           // the Helix has moved: Undo send no longer applies
      $('btnHelixUndoSave').hidden = false;
      $('btnHelixUndoSave').title = 'Put back "' + res.origName + '" in ' + where;
      A.status(res.ok ? 'Saved "' + name + '" to the device (' + where + '); reloaded from the slot, it matches. Undo save puts back "' + res.origName + '".'
        : 'Saved to ' + where + ', but reloaded from the slot it differs. Use Undo save to put back "' + res.origName + '".', !res.ok);
    } catch (e) { A.status('Save to device: ' + nice(e), true); }
  }
  async function undoSave() {
    if (!saved) return;
    var sv = saved, where = 'set list ' + (sv.setlist + 1) + ', ' + slotLabel(sv.slot);
    if (!window.confirm('Put back "' + sv.name + '" in ' + where + '? The device switches to that slot.')) return;
    try {
      A.status('Putting back ' + where + '…');
      var ok = await session(async function (pg) {
        await pg.select(sv.slot, sv.setlist);
        var c = await pg.current();
        if (c.setlist !== sv.setlist || c.preset !== sv.slot) throw new Error('The device did not switch to ' + where + ': nothing changed.');
        await pg.writeEditBuffer(sv.blob);
        if (!same(await pg.readPreset(false), sv.blob)) throw new Error('The device did not take it: nothing saved. Switch presets on the device to discard.');
        await pg.saveAs(sv.slot, sv.name, sv.setlist);
        await pg.select(sv.slot, sv.setlist);
        return same(await pg.readPreset(false), sv.blob);
      });
      A.status(ok ? 'Put back "' + sv.name + '" in ' + where + '; reloaded from the slot, it matches.' : 'Put back, but reloaded from the slot it differs: check ' + where + ' on the device.', !ok);
      if (ok) { saved = null; $('btnHelixUndoSave').hidden = true; }
    } catch (e) { A.status('Undo save: ' + nice(e), true); }
  }
  function once(id, fn) { $(id).onclick = function () { var b = $(id); b.disabled = true; fn().finally(function () { b.disabled = false; }); }; }
  once('btnHelixSave', saveDialog); once('btnHelixUndoSave', undoSave);

  $('btnHelixSend').onclick = function () { var b = $('btnHelixSend'); b.disabled = true; send().finally(function () { b.disabled = false; }); };
  $('btnHelixUndo').onclick = function () { var b = $('btnHelixUndo'); b.disabled = true; undoSend().finally(function () { b.disabled = false; }); };

  // main.js asks before the window closes or the app quits: finish and close a session in progress
  window.__hxread = {
    shutdown: async function () {
      var t0 = Date.now();
      while (H.busy && Date.now() - t0 < 5000) await new Promise(function (r) { setTimeout(r, 100); });
      return H.busy ? 'helix busy' : 'helix closed';
    }
  };
})();
