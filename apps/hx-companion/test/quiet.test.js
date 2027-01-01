'use strict';
// A stored slot is read only when the pedal has been quiet for a while.
const test = require('node:test'), assert = require('node:assert/strict');
const U = require('../web/podgo-usb.js').PODGOUSB;
test('quiet waits from the last message, whoever sent it', async () => {
  const pg = Object.create(U.PodGo.prototype); let t = Date.now();
  pg.spoke = t - 1000; pg.stirred = t; await pg.quiet(120); assert.ok(Date.now() - t >= 118);
  t = Date.now(); await pg.quiet(50); assert.ok(Date.now() - t < 40, 'already quiet');
  t = Date.now(); pg.movedAt = t; setTimeout(() => { pg.spoke = Date.now(); }, 60); await pg.quiet(100); assert.ok(Date.now() - t >= 155, 'a message starts it again');
});
test('an HX Stomp telling a global setting over and over holds nothing up', async () => {
  const pg = Object.create(U.PodGo.prototype); pg.device = { lookOnly: true }; const t = Date.now(); pg.spoke = t - 5000; pg.stirred = t - 200; const hum = setInterval(() => { pg.heard = Date.now(); }, 10);
  try { await pg.quiet(150); await pg.calm(120); assert.ok(Date.now() - t < 100); } finally { clearInterval(hum); }
});
