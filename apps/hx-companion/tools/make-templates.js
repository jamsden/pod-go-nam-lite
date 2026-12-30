// node tools/make-templates.js BACKUP.podgobackup
// The NAM templates as the unit saved them (they were imported from templates/*.pgp), wrapped as .podgopreset.
const fs = require('fs'), path = require('path'), C = require('../web/codec.js'), P = require('../web/preset.js');
const bk = C.unpackPlain(new Uint8Array(fs.readFileSync(process.argv[2])));
const want = { 'NAM Blank': 28, 'NAM Essentials': 29, 'NAM Full Board': 30 };
for (const [name, i] of Object.entries(want)) {
  const p = bk.presets[i];
  if (p.name !== name) throw new Error(`slot ${i + 1} holds ${p.name}, not ${name}`);
  P.open(p.blob);   // must parse
  const out = C.packPlain({ format: 'podgo-preset', version: 1, name, saved: '2026-11-15T18:07:39Z', firmware: { sixSnapshots: false }, blob: p.blob });
  fs.writeFileSync(path.join(__dirname, '..', 'templates', name + '.podgopreset'), Buffer.from(out));
  console.log('wrote', name, p.blob.length, 'bytes');
}
