'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../web/codec.js'), P = require('../web/preset.js'), X = require('../web/hxtra.js'), F = require('./hxtra-fixture.js');
const eq = (a, b, m) => assert.ok(Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0, m || 'bytes differ');
const sect = (blob, k) => { const n = C.get(C.split(blob).sections, k); return n && n.v; };
const BLK = [[1, { model: 100, values: [0.5, 0.5, 0.5] }], [2, { model: 123, values: [-48, 0.1, 0, false] }], [3, { model: 80, values: [0.5, 0.3, 0.4, 0, 0.6] }]];

test('snapshots 4 to 6 open as the preset\'s own, and save unchanged', () => {
  const blob = F.preset({ blocks: BLK, colour: 7 }), p = P.open(blob.slice()), s = p.snapshots();
  assert.deepEqual(s.map(x => x.name), ['SNAPSHOT 1', 'SNAPSHOT 2', 'SNAPSHOT 3', 'CHORUS', 'SNAPSHOT 5', 'SOLO BOOST']);
  assert.deepEqual(s.slice(3).map(x => x.colour), [3, 0, 11]); assert.deepEqual(s.slice(3).map(x => x.valid), [true, false, true]);
  assert.equal(p.tempo(3), 97.5);
  assert.deepEqual([1, 2, 3].map(g => s[3].blocks[g]), [true, true, false]); assert.deepEqual([1, 2, 3].map(g => s[5].blocks[g]), [false, false, true]);
  assert.deepEqual(p.hxtra(), { snaps: true, unread: false, colour: 'Blue', rows: null, diBlend: null });
  eq(p.save(), blob); eq(p.raw(), blob); eq(P.open(p.save()).save(), blob);
});
test('a preset saved while 4 to 6 played opens on that snapshot', () => {
  const blob = F.preset({ bankOpts: { live: 1 }, edit: p => C.set(p.snapSec(), 6, { t: 'int', v: 2, f: null }) }), p = P.open(blob.slice());
  assert.equal(p.current(), 5); eq(p.save(), blob);
  assert.equal(P.open(F.preset()).current(), 0);
});
test('moving to another snapshot sets the saved bank and the index within it', () => {
  const p = P.open(F.preset()); p.play(4); const out = p.save();
  assert.equal(sect(out, 0x64)[5], 1); assert.equal(C.plain(C.get(C.get(C.split(out).sections, 10), 6)), 1); assert.equal(P.open(out).current(), 4);
  const q = P.open(out); q.play(1); assert.equal(sect(q.save(), 0x64)[5], 0);
});
test('a change in snapshot 4 changes only its own bytes', () => {
  const blob = F.preset({ blocks: BLK }), p = P.open(blob.slice()); p.setBlockEnabled(1, false, 3); p.setSnapshotName(4, 'VERSE');
  const a = sect(blob, 0x64), b = sect(p.save(), 0x64), at = []; a.forEach((x, i) => { if (x !== b[i]) at.push(i - 8); });
  const second = at.filter(i => i >= 0x260);
  assert.ok(at.includes(1), 'the block\'s switch'); assert.ok(at.filter(i => i < 0x260).every(i => i === 1), 'and nothing else in snapshot 4: ' + at);
  assert.ok(second.includes(0x260 + 0x24c), 'marked as renamed, or the pedal shows its number');
  assert.ok(second.every(i => i === 0x260 + 0x24c || i >= 0x260 + 0x255 || i - 0x260 < 0x20 || i === 0x260 + 0x24b), 'snapshot 5: ' + second);
  assert.equal(P.open(p.save()).snapshots()[4].name, 'VERSE');
});
test('a knob on snapshots gets its own value in all six', () => {
  const p = P.open(F.preset({ blocks: BLK })); p.setSnapControl(1, 0, true, 0, 1);
  for (let v = 0; v < 6; v++) p.setParam(1, 0, (v + 1) / 8, v);
  const q = P.open(p.save()); for (let v = 0; v < 6; v++) assert.equal(q.paramIn(1, 0, v), (v + 1) / 8);
  q.setSnapControl(1, 0, false); assert.doesNotThrow(() => P.open(q.save()).save());
});
test('rows in 4 to 6 that lag behind the preset stay as they were', () => {
  const snaps = F.SNAPS.map(s => Object.assign({}, s, { rows: [[9, 0.25], [4, 0.75]] })), blob = F.preset({ snaps });
  eq(P.open(blob.slice()).save(), blob);
});
test('what can\'t be read is kept, and not shown', () => {
  const good = F.bank(F.SNAPS);
  for (const [why, rawBank] of [['version 2', F.bank(F.SNAPS, { version: 2 })], ['cut short', good.slice(0, 900)], ['another mark', Uint8Array.from(good, (x, i) => i === 3 ? 0x43 : x)], ['empty', new Uint8Array(0)]]) {
    const blob = F.preset({ rawBank }), p = P.open(blob.slice());
    assert.equal(p.snapshots().length, 3, why); assert.equal(p.hxtra().unread, true, why); eq(p.save(), blob, why);
  }
  for (const c of [0, 11, 255]) { const blob = F.preset({ colour: c }); assert.equal(P.open(blob.slice()).hxtra().colour, null); eq(P.open(blob.slice()).save(), blob); }
});
test('a stock preset shows no sign of HXtra', () => {
  const blob = F.preset({ snaps: null, blocks: BLK }), p = P.open(blob.slice()); assert.equal(p.hxtra(), null); assert.equal(p.snapshots().length, 3); eq(p.save(), blob);
});
test('the offset table ends at the first added section, as the pedal writes it', () => {
  const blob = F.preset({ colour: 1 }), t = C.split(blob).table.v, w = i => [3, 2, 1, 0].reduce((n, k) => n * 256 + t.charCodeAt(4 * i + k), 0);
  assert.equal(blob[w(10)], 0x64); assert.equal(w(10), w(11)); assert.equal(blob[w(9)], 10);
});
test('serial and tail presets are told apart, and can\'t be rearranged', () => {
  for (const [routing, rows] of [[0x11, 'serial'], [0x21, 'tail'], [1, null]]) {
    const blob = F.preset({ blocks: BLK, routing }), p = P.open(blob.slice()); assert.equal(p.rowsInLine(), rows); eq(p.save(), blob);
    assert.equal(p.splitInfo(0).ownIn, false);
    if (rows) for (const f of [() => p.moveHx(1, 5), () => p.setPathB(0, true, 2), () => p.setSplit(0, 1, 5), () => p.setOwnOutput(0, true)]) assert.throws(f, /one after the other/);
    eq(p.save(), blob);
  }
});
test('every added knob and block has its name, and nothing else does', () => {
  const names = (s, n, own) => (X.knobs(s, n, own) || []).map(k => k.name);
  assert.deepEqual(names('HD2_CompressorDeluxeCompMono', 7, 10), ['Mtr Position', 'Mtr Direction', 'Mtr Size']);
  assert.deepEqual(names('HD2_FXLoopStereo1_2', 3, 6), ['Gate', 'Threshold', 'Decay']); assert.deepEqual(names('HD2_ReturnMono4', 2, 5), ['Gate', 'Threshold', 'Decay']);
  assert.deepEqual(names('HD2_GateNoiseGateStereo', 3, 4), ['Input Sidechain']);
  assert.deepEqual(names('HD2_DistMinotaurMono', 3, 6), ['Frequency', 'Mode', 'Mix']); assert.deepEqual(names('HD2_DistPillarsMono', 4, 7), ['Frequency', 'Crossover', 'Mix']);
  assert.deepEqual(names('HD2_DM4FuzzPi', 5, 8), ['Frequency', 'Mode', 'Mix']); assert.deepEqual(names('KillerZ', 6, 9), ['Frequency', 'Mode', 'Mix']);
  assert.deepEqual(names('HD2_DistMegaphoneMono', 6, 9), ['Frequency', 'Mode', 'Blend']); assert.deepEqual(names('HD2_DistObsidian7000Mono', 13, 15), ['Frequency', 'Mode']);
  for (const [s, n, own] of [['HD2_CompressorDeluxeCompMono', 7, 7], ['HD2_CompressorDeluxeCompMono', 7, 9], ['HD2_Compressor3BandCompMono', 9, 12], ['HD2_DistMinotaurStereo', 3, 6], ['HD2_DelaySimpleDelayMono', 6, 9], ['HD2_GateHardGateMono', 5, 6]])
    assert.equal(X.knobs(s, n, own), null, s + ' ' + own);
  for (const [id, n, name] of [[181, 6, 'Metronome'], [380, 5, 'MIDI'], [381, 2, 'Phones'], [382, 5, 'Hold Sustain']]) { assert.equal(X.block(id, n).name, name); assert.equal(X.block(id, n + 1), null); }
});
test('the count of a block\'s own settings leaves Trails out', () => {
  const p = P.open(F.preset({ blocks: [[1, { model: 141, values: [0, 0, 1, false, -48, 0.1, true], tail: 1 }]] })); assert.equal(p.block(1).own, 6); assert.equal(p.block(1).values.length, 7);
});

test('the hold footswitches are read from the MIDI CCs, a block and a knob on the same one too', () => {
  const I = v => ({ t: 'int', v, f: null }), M = e => ({ t: 'map', e: e.map(([k, v]) => [I(k), v]), f: null }), num = v => ({ t: 'f32', v }), A = a => ({ t: 'arr', a, f: null });
  const knob = (slot, cc, grid, param, lo, hi) => M([[0, I(slot)], [1, M([[0, I(8)], [1, I(cc)], [2, num(lo)], [3, num(hi)], [4, I(0)], [5, I(grid)], [6, M([[28, I(0)], [29, I(param)], [41, false]])], [7, I(0)]])]]);
  const block = (slot, cc, grid) => M([[0, I(slot)], [1, M([[0, I(8)], [1, I(cc)], [2, null], [3, null], [4, I(2)], [5, I(grid)]])]]);
  const blob = F.preset({ blocks: BLK, edit: p => { const l = C.get(p.sec, 4); while (l.a.length <= 8) l.a.push(null); l.a[8] = A([block(5, 24, 3), knob(4, 20, 1, 2, 0.25, 0.5), block(3, 20, 2), block(6, 85, 1)]); } });
  const p = P.open(blob.slice());
  assert.deepEqual(p.midiSwitches(), [{ cc: 20, type: 'param', grid: 1, param: 2, min: 0.25, max: 0.5 }, { cc: 20, type: 'block', grid: 2, param: null, min: null, max: null },
    { cc: 24, type: 'block', grid: 3, param: null, min: null, max: null }, { cc: 85, type: 'block', grid: 1, param: null, min: null, max: null }]);
  eq(p.save(), blob); assert.deepEqual(P.open(F.preset({ blocks: BLK })).midiSwitches(), []);
});

const ASG = [[1, { model: 100, values: [0.5, 0.25, 0.75] }], [2, { model: 101, values: [0.5, 0.5] }], [3, { model: 80, values: [0.5, 0.3] }]], E = require('../web/edits.js');
for (const six of [false, true]) test('hold footswitches are put on, moved and taken off' + (six ? ', with snapshots 4 to 6' : ''), () => {
  const start = six ? F.preset({ blocks: ASG }) : X.dropIdle(F.preset({ blocks: ASG }), C), p = P.open(start.slice()), held = P.open(start.slice()), n = p.snapCount(), step = t => { assert.equal(p.slotsOutOfStep(), false, t); assert.equal(E.badSwitches(p), null, t); assert.ok(E.onlySwitches(P, held, p, p.current()), t + ': nothing else changed'); };
  p.setMidiBlock(2, 20); step('a block'); p.setMidiParam(1, 1, 24, 0.25, 0.9); step('a knob');
  const q = P.open(p.raw()); for (let v = 0; v < n; v++) assert.equal(q.paramIn(1, 1, v), 0.25, 'its own value in snapshot ' + (v + 1));
  assert.deepEqual(q.midiSwitches().map(x => [x.cc, x.type, x.grid, x.param]), [[20, 'block', 2, null], [24, 'param', 1, 1]]); assert.deepEqual(E.switchesDiffer(q, held), ['CC 20', 'CC 24']);
  p.setMidiBlock(2, 22); step('moved'); assert.deepEqual(p.midiSwitches().map(x => x.cc), [22, 24]);
  const s1 = p.controllers()['1:1'].slot; p.setMidiParam(1, 1, 21, 0, 0.5); step('knob moved'); assert.equal(p.controllers()['1:1'].slot, s1); assert.equal(p.controllers()['1:1'].max, 0.5);
  p.setMidiBlock(2, null); p.setMidiParam(1, 1, null); step('off'); assert.deepEqual(p.midiSwitches(), []); assert.equal(p.paramIn(1, 1, 0), 0.25); assert.deepEqual(E.switchesDiffer(p, held), []);
  p.setSnapControl(1, 2, true, 0, 1); assert.throws(() => p.setMidiParam(1, 2, 20, 0, 1), /snapshots/);
});
test('labels of the footswitches are told apart, and nothing else passes for one', () => {
  const held = P.open(F.preset({ blocks: ASG, edit: p => { p.setFootswitch(1, 0, { name: 'One' }); p.setFootswitch(2, 0, { name: 'Two' }); p.setFootswitch(3, 4, { name: 'Three' }); } })), now = P.open(held.raw());
  now.setSwitchLabel(0, 'BOOST'); now.setSwitchLabel(4, 'Lead 2'); assert.ok(E.onlySwitches(P, held, now, 0)); assert.deepEqual(E.switchesDiffer(held, now), ['FS1', 'FS5']); assert.equal(E.badSwitches(now), null);
  const other = P.open(now.raw()); other.setParam(1, 0, 0.9, 0); assert.ok(!E.onlySwitches(P, held, other, 0)); const nm = P.open(now.raw()); nm.setSnapshotName(1, 'X'); assert.ok(!E.onlySwitches(P, held, nm, 0));
  const twice = P.open(held.raw()), l = C.get(C.get(twice.sec, 3), 8).a[0].a; C.set(l[1], 10, { t: 'int', v: C.plain(C.get(l[0], 10)), f: null }); assert.match(E.badSwitches(twice), /FS1/);
});
test('a whole preset gets out only as the one that was let through', () => {
  const U = require('../web/podgo-usb.js').PODGOUSB, a = F.preset(), b = a.slice(), m = x => new Map([[0x6e, x]]); b[200] ^= 1;
  assert.ok(U.lookOk(6, 0x15, m(a.slice()), true, a)); assert.ok(!U.lookOk(6, 0x15, m(b), true, a)); assert.ok(!U.lookOk(6, 0x15, m(a), true)); assert.ok(!U.lookOk(6, 0x15, m(a), false, a)); assert.ok(!U.lookOk(2, 0x15, m(a), true, a)); assert.ok(!U.lookOk(6, 0x46, m(a), true, a));
});
test('names of the hold footswitches are kept by slot and preset name', () => {
  const at = (slot, name) => ({ list: 0, slot, name }), none = ['', '', '', '', ''], s = X.holdPut({}, at(5, 'Lead '), ['BOOST', 'caf\u00e9', 'x'.repeat(30), 7]);
  assert.deepEqual(X.holdFind(s, at(5, 'Lead')), ['BOOST', 'caf', 'x'.repeat(16), '', '']);
  assert.deepEqual(X.holdFind(s, at(9, 'Lead'))[0], 'BOOST', 'moved'); assert.deepEqual(X.holdFind(s, at(5, 'Other')), none, 'another preset in the slot');
  assert.deepEqual(X.holdFind(X.holdPut(s, at(8, 'Lead'), ['B']), at(9, 'Lead')), none, 'two of that name: not guessed');
  const gone = X.holdPut(s, at(5, 'Lead'), none); assert.deepEqual(X.holdFind(gone, at(5, 'Lead')), none); assert.equal(X.holdFind(s, at(5, 'Lead'))[0], 'BOOST');
  assert.deepEqual(X.holdFind(X.holdPut({}, at(3, 'New Preset'), ['A']), at(4, 'New Preset')), none); assert.deepEqual(X.cleanLabels(null), none);
});
