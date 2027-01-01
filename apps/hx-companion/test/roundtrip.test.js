// A preset opened and saved without an edit must come out byte for byte the same.
// Uses the demo's empty presets and our own templates. Put presets of your own (.hxpreset, .podgopreset) in test/private/,
// which git ignores, and they are tested too.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const C = require('../web/codec.js'), P = require('../web/preset.js'), D = require('../web/demo.js');

const APP = path.join(__dirname, '..'), PRIVATE = path.join(__dirname, 'private');
const DEVICE = { podgo: null, hxfx: 'hxfx', helix: 'helix', stomp: 'stomp', xl: 'stomp' };   // the XL shares the Stomp's layout
const SNAPS = { podgo: 4, hxfx: 4, helix: 8, stomp: 3, xl: 4 };

function same(got, want) {
  let at = 0; while (at < want.length && got[at] === want[at]) at++;
  assert.ok(got.length === want.length && at === want.length, `differs at byte ${at} (${got.length} bytes, expected ${want.length})`);
}
function unchanged(blob) {
  const orig = blob.slice(), parts = C.split(blob.slice());
  same(C.build(parts), orig);                      // the codec alone
  const p = P.open(blob.slice());
  same(p.raw(), orig);
  same(p.save(), orig);                            // with the tidying that a save does
  same(P.open(p.save()).save(), orig);
}
function presetFile(file) {
  const b = new Uint8Array(fs.readFileSync(file)), o = C.unpackPlain(b);
  assert.ok(o && o.blob instanceof Uint8Array, 'no preset in this file');
  return o.blob;
}

test('every demo pedal has a sample here', () => {
  assert.deepEqual(D.KINDS.filter(k => !k.like).map(k => k.id).sort(), Object.keys(DEVICE).sort());
});
for (const id of Object.keys(DEVICE)) {
  test(`${id}: the empty preset is recognised and saves unchanged`, () => {
    const blob = D.bytes(D.BLANK[id]), p = P.open(blob.slice());
    assert.equal(p.lay ? p.lay.device : null, DEVICE[id]);
    assert.equal(p.snapshots().filter(s => !s.missing).length, SNAPS[id]);
    unchanged(blob);
  });
}
for (const f of fs.readdirSync(path.join(APP, 'templates')).filter(f => f.endsWith('.podgopreset')))
  test(`template ${f} saves unchanged`, () => unchanged(presetFile(path.join(APP, 'templates', f))));

// what a pedal wrote may hold leftovers that a save tidies (values of controllers that are gone), so there only reading must be exact
function kept(blob) {
  const p = P.open(blob.slice()); same(C.build(C.split(blob.slice())), blob); same(p.raw(), blob);
  const saved = p.save(), q = P.open(saved.slice()); same(q.save(), saved);
  assert.deepEqual(q.snapshots().map(s => [s.name, s.colour, s.blocks]), P.open(blob.slice()).snapshots().map(s => [s.name, s.colour, s.blocks]));
  assert.deepEqual(q.blocks(), P.open(blob.slice()).blocks());
}
const MORE = process.env.HX_PRESETS;                  // another folder of them, such as one tools/read-stomp.py made
const own = fs.existsSync(PRIVATE) ? fs.readdirSync(PRIVATE).filter(f => /\.(hxpreset|podgopreset)$/.test(f)) : [];
test('presets of your own', { skip: own.length ? false : 'none in test/private/' }, async t => {
  for (const f of own) await t.test(f, () => kept(presetFile(path.join(PRIVATE, f))));
});
test('the presets in HX_PRESETS', { skip: MORE ? false : 'HX_PRESETS not set' }, () => {
  const all = fs.readdirSync(MORE).filter(f => /\.(hxpreset|podgopreset)$/.test(f)); assert.ok(all.length);
  for (const f of all) try { kept(presetFile(path.join(MORE, f))); } catch (e) { e.message = f + ': ' + e.message; throw e; }
});
