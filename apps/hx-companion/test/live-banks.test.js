'use strict';
// What the app may ask a look-only pedal, and putting snapshots 4 to 6 of a stored preset with the one that plays.
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../web/codec.js'), P = require('../web/preset.js'), X = require('../web/hxtra.js'), F = require('./hxtra-fixture.js');
const U = require('../web/podgo-usb.js').PODGOUSB;
const m = (...e) => new Map(e);

test('the look-only gate lets only looks out', () => {
  for (const ok of [[6, 0x17], [6, 0x16, m([0x7a, 1])], [6, 0x58, m([0x5c, 2])], [6, 0x65], [6, 0x65, null], [6, 0x65, m([0x5c, 0])], [6, 0x65, m([0x5c, 5])], [2, 1], [2, 4, m([0x6b, 0], [0x6c, 3], [0x65, 2])]])
    assert.ok(U.lookOk(...ok), JSON.stringify(ok));
  for (const no of [[6, 0x65, m([0x5c, 6])], [6, 0x65, m([0x5c, -1])], [6, 0x65, m([0x5c, 1.5])], [6, 0x65, m([0x5c, 3], [0x6d, 'Solo'])], [6, 0x65, m([0x5c, 3], [0x5d, 2])], [6, 0x65, m([0x6d, 'x'])], [6, 0x65, m()],
    [6, 0x65, 3], [6, 0x15, m()], [6, 0x46, m()], [6, 0x47], [6, 0x1e, m()], [6, 0x19, m()], [6, 0x4d], [6, 0x59], [6, 0x62], [2, 9], [2, 10], [2, 15], [4, 0x17]])
    assert.ok(!U.lookOk(...no), JSON.stringify(no));
});
test('the gate holds on the wire', async () => {
  const sent = [], ch = new U.Channel({ stream: () => ({ write: async b => { sent.push(b); }, peerMtu: 512 }), streams: [] }, { svc: 6, local: 1, remote: 2 });
  ch.st = { write: async b => { sent.push(b); } }; ch.svc = 6; ch.lookOnly = true; ch.unit = 'HX Stomp';
  const msg = (cmd, params) => { const b = U.MP.encode(m([0x66, 1], [0x64, cmd], [0x65, params])), d = new Uint8Array(8 + b.length); d.set(b, 8); return d; };
  await ch.writeMsg(msg(0x65, null)); await ch.writeMsg(msg(0x65, m([0x5c, 4]))); assert.equal(sent.length, 2);
  for (const bad of [msg(0x65, m([0x5c, 4], [0x5d, 2])), msg(0x65, m([0x5c, 4], [0x6d, new Uint8Array([65, 0])])), msg(0x15, m()), Uint8Array.of(1, 2, 3)]) await assert.rejects(ch.writeMsg(bad), /only looks/);
  assert.equal(sent.length, 2);
});
test('the bank answer: read, refused, and not understood', async () => {
  const pg = Object.create(U.PodGo.prototype), ask = r => { pg.ed = { request: async () => { if (r instanceof Error) throw r; return r; } }; return pg.snapBanks(); };
  assert.deepEqual(await ask(m([0, true], [1, 1], [2, 4])), { made: true, live: 1, current: 4 });
  assert.equal(await ask(new Error('command 0x65 refused (status 255, error -45)')), null);
  assert.equal(await ask(m([0, 1], [1, 1], [2, 4])), null); assert.equal(await ask(m([0, true], [1, 0], [2, 6])), null); assert.equal(await ask(null), null);
  await assert.rejects(ask(new Error('timed out waiting')), /timed out/);
});
test('snapshots 4 to 6 as stored go with the preset as it plays', () => {
  const BLK = [[1, { model: 100, values: [0.5, 0.5, 0.5] }]], stored = F.preset({ blocks: BLK, bankOpts: { live: 1 } }), p = P.open(F.preset({ blocks: BLK, snaps: null }));
  p.setBlockEnabled(1, false, 0); const live = p.save(), got = P.open(X.withBank(live, stored, C));
  assert.equal(got.snapCount(), 6); assert.equal(got.current(), p.current()); assert.equal(got.snapshots()[5].name, 'SOLO BOOST'); assert.equal(got.block(1).enabled, p.block(1).enabled);
  assert.equal(X.withBank(live, live, C), null);
  const s = C.split(stored); C.set(s.sections, 4, { t: 'int', v: 1, f: null }); assert.equal(X.withBank(live, C.build(s), C), null, 'other controllers');
});
