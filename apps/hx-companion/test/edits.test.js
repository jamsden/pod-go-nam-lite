'use strict';
// Single edits to an HX Stomp with HXtra: what the gate lets out, which changes can go one by one, and seeing a snapshot of 4-6 live.
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../web/codec.js'), P = require('../web/preset.js'), X = require('../web/hxtra.js'), E = require('../web/edits.js'), F = require('./hxtra-fixture.js');
const U = require('../web/podgo-usb.js').PODGOUSB;
const m = (...e) => new Map(e), BLK = [[1, { model: 100, values: [0.5, 0.25, 0.75] }], [2, { model: 101, values: [0.5, 0.5] }]];
const six = () => F.preset({ blocks: BLK, bankOpts: { live: 1 } }), open = b => P.open(b.slice());
const param = (...x) => m([0x62, 1], [0x1d, true], [0x1a, 0], [0x1c, 2], [0x77, 0.5], ...x);

test('single edits stay shut unless they were opened', () => {
  for (const [cmd, p] of [[0x1e, param()], [0x29, m([0x62, 1], [0x3b, true])], [0x2d, m([0x62, 1])]]) { assert.ok(!U.lookOk(6, cmd, p)); assert.ok(!U.lookOk(6, cmd, p, 1)); assert.ok(U.lookOk(6, cmd, p, true)); assert.ok(!U.lookOk(2, cmd, p, true)); }
});
test('open, only the exact forms get out', () => {
  for (const v of [true, 0, 1, new U.F32(0.5)]) assert.ok(U.lookOk(6, 0x1e, param([0x77, v]), true));
  for (const no of [[0x1e, param([0x62, 20])], [0x1e, param([0x62, -1])], [0x1e, param([0x1a, 2])], [0x1e, param([0x1c, 64])], [0x1e, param([0x77, NaN])], [0x1e, param([0x77, new U.F32(Infinity)])], [0x1e, param([0x77, 'x'])], [0x1e, param([0x11, 1])],
    [0x1e, null], [0x29, m([0x62, 1])], [0x29, m([0x62, 1], [0x3b, 1])], [0x29, m([0x62, 1], [0x3b, true], [0x11, 0])], [0x29, m([0x3b, true], [0x5c, 1])], [0x2d, m()], [0x2d, m([0x62, 1], [0x1a, 0])],
    [0x15, m([0x6e, 1])], [0x46, m()], [0x45, m()], [0x47, m()], [0x19, m()], [0x2b, m([0x4b, 1], [0x4c, 2])], [0x65, m([0x5c, 1], [0x6d, 'x'])]]) assert.ok(!U.lookOk(6, no[0], no[1], true), no[0].toString(16));
  assert.ok(U.lookOk(6, 0x16, null, true));
});
test('only an HXtra pedal opens them', async () => {
  const pg = (device, answer) => Object.assign(Object.create(U.PodGo.prototype), { device, ed: { request: async () => { if (answer instanceof Error) throw answer; return answer; } } }), yes = m([0, true], [1, 0], [2, 0]);
  const a = pg({ lookOnly: true }, yes); assert.equal(await a.allowEdits(), true); assert.equal(a.ed.edit, true);
  const b = pg({ lookOnly: true }, new Error('command 0x65 refused (status 255, error -45)')); assert.equal(await b.allowEdits(), false); assert.equal(b.ed.edit, false);
  assert.equal(await pg({ name: 'HX Effects' }, yes).allowEdits(), false);
});
test('block on/off goes as one message', async () => {
  const pg = Object.create(U.PodGo.prototype), sent = []; pg.ed = { request: async (c, p) => { sent.push([c, p]); } };
  await pg.setBlockOn(3, false); assert.deepEqual(sent, [[0x29, m([0x62, 3], [0x3b, false])]]); assert.ok(U.lookOk(6, ...sent[0], true));
});
test('what the firmware can do is said in one place', () => {
  assert.deepEqual([X.can(null, true).knobs, X.can({}, false).knobs, X.can({}, true).knobs, X.can({}, false).snaps], [false, false, true, true]);
  assert.ok(X.can({}, true).save && X.can({}, true).names && !X.can({}, false).save && !X.can({}, true).whole);
});
for (const snap of [0, 4]) test('knobs and on/off in snapshot ' + (snap + 1), () => {
  const held = open(six()); if (held.current() !== snap) held.play(snap);
  const now = P.open(held.raw()); now.setParam(1, 1, 0.9, snap); now.setBlockEnabled(2, !held.snapshot(snap).blocks[2], snap);
  const p = E.plan(P, held, now, snap);
  assert.deepEqual(p.onoff, [[2, !held.snapshot(snap).blocks[2]]]); assert.equal(p.params.length, 1); assert.deepEqual(p.params[0].slice(0, 2), [1, 1]); assert.ok(Math.abs(p.params[0][2] - 0.9) < 1e-6);
  E.apply(held, p, snap); assert.deepEqual(held.raw(), now.raw());
  assert.deepEqual(E.plan(P, held, now, snap), { onoff: [], params: [], names: [], colours: [] });
});
test('anything else is not sent', () => {
  const held = open(six()); held.play(4); const not = fn => { const now = P.open(held.raw()); fn(now); assert.equal(E.plan(P, held, now, 4), null); };
  not(x => x.clearBlock(1)); not(x => x.setBlockEnabled(1, !held.snapshot(5).blocks[1], 5)); not(x => x.setBlockEnabled(1, !held.snapshot(0).blocks[1], 0));
  not(x => { x.clearBlock(1); x.setSnapshotName(0, 'ALSO'); });
});
test('a snapshot of 4-6 as it plays: the stored preset with what each block says', () => {
  const stored = six(), p = open(stored), info = {}; p.blocks().forEach(b => { if (!b.empty) info[b.grid] = { model: b.model, on: p.snapshot(4).blocks[b.grid], values: b.values.slice() }; });
  info[1].values[2] = 0.125; info[2].on = !info[2].on;
  const got = E.overlay(P, stored.slice(), info, 4); assert.equal(got.current(), 4); assert.equal(got.paramIn(1, 2, 4), 0.125); assert.equal(got.snapshot(4).blocks[2], info[2].on);
  assert.deepEqual(got.snapshot(5).blocks, p.snapshot(5).blocks); assert.equal(P.open(got.save()).snapCount(), 6);
  for (const bad of [{ ...info, 1: null }, { ...info, 1: { ...info[1], model: 7 } }, { ...info, 1: { ...info[1], values: [1] } }]) assert.equal(E.overlay(P, stored.slice(), bad, 4), null);
});
test('what the pedal keeps in step by itself is no edit: undo still goes', () => {
  const before = open(six()); before.play(4); before.setFootswitch(2, 1, { name: 'DRIVE', led: 0x00ff00 });
  const light = p => C.get(C.get(C.get(p.sec, 3), 8).a.filter(x => x && x.a && x.a.length)[0].a[0], 11), on = before.snapshot(4).blocks[2];
  const held = P.open(before.raw()); held.setBlockEnabled(2, !on, 4); const d = light(held); C.set(d, 7, !C.get(d, 7)); C.set(d, 6, { t: 'int', v: 5, f: null });     // as it comes back from the pedal
  assert.deepEqual(E.plan(P, held, before, 4), { onoff: [[2, on]], params: [], names: [], colours: [] });
  const colour = P.open(held.raw()); C.set(light(colour), 6, { t: 'int', v: 9, f: null }); assert.equal(E.plan(P, held, colour, 4), null, 'a colour changed here is an edit');
});
test('snapshots never used: switching a block leaves them unused, and undo goes whether or not the pedal has used them since', () => {
  const b = six(), fresh = open(b), used = (p, v) => C.get(p.msgSnap(p.where(v).msg), 0); [1, 2].forEach(v => C.set(fresh.msgSnap(v), 0, false)); fresh.play(0);
  const before = P.open(fresh.raw()), on = before.snapshot(0).blocks[2], held = P.open(before.raw()); held.setBlockEnabled(2, !on, 0);
  assert.equal(used(held, 1), false); assert.deepEqual(E.plan(P, held, before, 0), { onoff: [[2, on]], params: [], names: [], colours: [] });
  const since = P.open(held.raw()); since.useSnaps(); assert.equal(used(since, 1), true); assert.deepEqual(E.plan(P, since, before, 0), { onoff: [[2, on]], params: [], names: [], colours: [] });
  const other = P.open(held.raw()); other.setBlockEnabled(2, on, 1); assert.equal(E.plan(P, held, other, 0), null, 'an edit to another snapshot is not one of these');
});
test('names and colours of any of the six are found, and go as their own messages', async () => {
  const held = open(six()); held.play(4); const now = P.open(held.raw()); now.setSnapshotName(0, 'CLEAN'); now.setSnapshotName(5, 'LEAD'); now.setSnapshotColour(5, 4); now.setParam(1, 0, 0.1, 4);
  const p = E.plan(P, held, now, 4); assert.deepEqual([p.names, p.colours, p.params.length], [[[0, 'CLEAN'], [5, 'LEAD']], [[5, 4]], 1]); E.apply(held, p, 4); assert.deepEqual(held.raw(), now.raw());
});
test('names, colours and the save pass the gate on the wire in their exact forms, and only when editing is open', async () => {
  const run = async edit => {
    const sent = [], ch = new U.Channel({ stream: () => ({}), streams: [] }, { svc: 6, local: 1, remote: 2 }); ch.st = { write: async b => { sent.push(b); } }; ch.svc = 6; ch.lookOnly = true; ch.edit = edit;
    const pg = Object.create(U.PodGo.prototype); pg.event = () => null; pg.settle = async () => {};
    pg.ed = { request: async (c, q) => { const b = U.MP.encode(m([0x66, 1], [0x64, c], [0x65, q])), d = new Uint8Array(8 + b.length); d.set(b, 8); await ch.writeMsg(d); } };
    await pg.labelSnapshot(4, 'SOLO BOOST!', null); await pg.labelSnapshot(0, null, 11); await pg.saveAs(5, 'NW Electric2', 0); return sent.length;
  };
  assert.equal(await run(true), 3); await assert.rejects(run(false), /only looks/);
  const nm = s => new TextEncoder().encode(s), ok = (c, p) => U.lookOk(6, c, p, true);
  for (const no of [m([0x5c, 6], [0x6d, nm('A')]), m([0x5c, 1], [0x6d, nm('')]), m([0x5c, 1], [0x6d, nm('ELEVEN CHAR')]), m([0x5c, 1], [0x5d, 12]), m([0x6d, nm('A')]), m([0x5c, 1], [0x6d, nm('A')], [0x5d, 1])]) assert.ok(!ok(0x65, no));
  for (const no of [m([0x6b, 0], [0x6c, 126], [0x6d, nm('A\0')]), m([0x6b, 0], [0x6c, 5]), m([0x6b, 0], [0x6c, 5], [0x6d, nm('A\0')], [0x11, 1]), m([0x6b, 0], [0x6c, 5], [0x6d, nm('')])]) assert.ok(!ok(0x46, no));
});
test('a preset without 4-6 shows them as HXtra makes them: copies of 1-3, and unused until they are made', () => {
  const bare = F.preset({ blocks: BLK, snaps: null, edit: x => { x.setBlockEnabled(1, false, 1); x.setBlockEnabled(2, false, 2); } }), p = P.open(X.withDefaults(bare, P, C));
  const bareCopies = q => { for (const i of [0, 1, 2]) assert.deepEqual(q.snapshot(i + 3).blocks, q.snapshot(i).blocks); };
  assert.equal(p.snapCount(), 6); assert.deepEqual(p.snapshots().slice(3).map(s => s.name), ['SNAPSHOT 4', 'SNAPSHOT 5', 'SNAPSHOT 6']); bareCopies(p);
  assert.equal(C.get(p.msgSnap(p.where(4).msg), 0), false); assert.equal(X.withDefaults(six(), P, C), null);
  assert.deepEqual(X.dropIdle(p.raw(), C), bare, 'a file of it has none'); p.setSnapshotName(4, 'SOLO'); assert.deepEqual(X.dropIdle(p.raw(), C), p.raw()); assert.deepEqual(X.dropIdle(six(), C), six());
  const q = P.open(X.withDefaults(bare, P, C)); q.play(1); q.setBlockEnabled(1, true, 1); q.ownBank(); bareCopies(q); assert.equal(C.get(q.msgSnap(4), 0), true, 'made from what 1-3 are then'); q.setBlockEnabled(1, false, 1); q.ownBank(); assert.equal(q.snapshot(4).blocks[1], true, 'and kept');
});
test('the names the pedal gives go on the preset', () => {
  const p = open(six()); E.label(p, { names: ['', 'B', '', 'D', '', 'F'], colours: [0, 1, 0, 2, 0, 3] });
  assert.deepEqual(p.snapshots().map(s => s.name).slice(1), ['B', 'SNAPSHOT 3', 'D', 'SNAPSHOT 5', 'F'].map((n, i) => i === 1 ? p.snapshots()[2].name : n)); assert.deepEqual(p.snapshots().map(s => s.colour || 0), [0, 1, 0, 2, 0, 3]);
});
test('a save read back: which snapshots differ', () => {
  const a = open(six()), b = P.open(a.raw()); assert.deepEqual(E.differs(P, a, b), []); b.setSnapshotName(5, 'X'); b.setBlockEnabled(1, !b.snapshot(3).blocks[1], 3); assert.deepEqual(E.differs(P, a, b), [4, 6]);
  b.clearBlock(1); assert.equal(E.differs(P, a, b).length, 6);
});
test('controllers in another order are the same controllers', () => {
  const stored = six(), s = C.split(stored), sec = C.get(s.sections, 4); let n = 0; for (const of of sec.a) if (of && of.a && of.a.length > 1) { of.a.reverse(); n++; } const turned = C.build(s), bare = C.split(turned); bare.sections.e = bare.sections.e.filter(kv => kv[0].v !== X.KEY_SNAPS);
  const all = X.withBank(C.build(bare), stored, C); assert.ok(all); assert.equal(P.open(all).snapCount(), 6); const a = open(stored), b = P.open(turned); if (n) assert.ok(E.alike(P, a, b, a.current()));
});
