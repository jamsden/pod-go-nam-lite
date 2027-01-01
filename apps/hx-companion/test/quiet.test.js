'use strict';
// A stored slot is read only when the pedal has been quiet for a while.
const test = require('node:test'), assert = require('node:assert/strict');
const U = require('../web/podgo-usb.js').PODGOUSB;
test('quiet waits from the last message, whoever sent it', async () => {
  const pg = Object.create(U.PodGo.prototype); let t = Date.now();
  pg.heard = t - 1000; pg.stirred = t; await pg.quiet(120); assert.ok(Date.now() - t >= 118);
  t = Date.now(); await pg.quiet(50); assert.ok(Date.now() - t < 40, 'already quiet');
  t = Date.now(); pg.movedAt = t; setTimeout(() => { pg.heard = Date.now(); }, 60); await pg.quiet(100); assert.ok(Date.now() - t >= 155, 'a message starts it again');
});
