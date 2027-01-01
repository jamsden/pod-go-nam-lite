// Made-up HX Stomp presets as HXtra stores them, byte by byte from HXtra's notes (docs/research/features/more-snapshots.md and
// preset-color.md there), not with the app's own writer.
'use strict';
const C = require('../web/codec.js'), P = require('../web/preset.js'), D = require('../web/demo.js');
const int = v => ({ t: 'int', v, f: v > 127 ? 0xcc : null });
const bin = v => ({ t: 'bin', v, f: v.length < 256 ? 0xc4 : 0xc5 });

// s: {name, renamed, used, colour, tempo, off: [grid], rows: [[slot, value]], fs: [[id, ...7 bytes]]}; filler: every byte nobody has named
function record(s, filler) {
  const r = new Uint8Array(0x260).fill(filler), dv = new DataView(r.buffer);
  for (let g = 0; g < 20; g++) r[g] = (s.off || []).includes(g) ? 1 : 0;
  for (let j = 0; j < 64; j++) {
    const q = 0x28 + 7 * j, row = (s.rows || [])[j]; r[q] = row ? row[0] : 64;
    if (row) { r[q + 1] = 3; dv.setFloat32(q + 2, row[1], true); r[q + 6] = 0; }
  }
  for (let i = 0; i < 11; i++) { const q = 0x1e8 + 9 * i, f = (s.fs || [])[i]; r.set(f ? f.concat(1) : [13, 0, 0, 0, 0, 0, 0, 0, 0], q); }
  r[0x24b] = s.used === false ? 0 : 1; r[0x24c] = s.renamed ? 1 : 0; dv.setFloat32(0x250, s.tempo || 120, true); r[0x254] = s.colour || 0;
  r.fill(0, 0x255, 0x260); [...s.name].forEach((c, i) => { r[0x255 + i] = c.charCodeAt(0); });
  return r;
}
function bank(snaps, { live = 0, version = 1, filler = 0xa5 } = {}) {
  const b = new Uint8Array(8 + 3 * 0x260); b.set([0x48, 0x58, 0x36, 0x42, version, live, 0x11, 0x22]);
  snaps.forEach((s, i) => b.set(record(s, filler), 8 + i * 0x260)); return b;
}
const SNAPS = [{ name: 'CHORUS', renamed: true, colour: 3, tempo: 97.5, off: [3], fs: [[2, 1, 2, 3, 200, 5, 6, 7]] }, { name: 'SNAPSHOT 5', used: false }, { name: 'SOLO BOOST', renamed: true, colour: 11, off: [1, 2] }];

// a block: [grid, {model, values, types, tail, kind}]
function preset({ blocks = [], snaps = SNAPS, bankOpts, rawBank, colour = null, routing, edit } = {}) {
  const p = P.open(D.bytes(D.BLANK.stomp));
  for (const [g, d] of blocks) p.setBlock(g, Object.assign({ kind: 1, tail: 0, cab: -1, types: d.values.map(v => typeof v === 'boolean' ? 'bool' : 'float') }, d));
  // as the pedal writes it: 11 footswitch rows, where the sample has 13
  for (const s of C.get(p.snapSec(), 10).a) C.get(s, 1).a.length = 11;
  for (const s of C.get(p.snapSec(), 10).a) C.get(s, 1).f = null;
  if (edit) edit(p);
  if (routing !== undefined) C.set(C.get(p.sec, 0), 21, int(routing));
  const parts = C.split(p.save()), add = (k, v) => parts.sections.e.push([int(k), v]);
  if (rawBank || snaps) add(0x64, bin(rawBank || bank(snaps, bankOpts)));
  if (colour !== null) add(0x65, bin(Uint8Array.from([0x48, 0x58, 0x50, 0x43, colour])));
  return C.build(parts);
}
module.exports = { record, bank, preset, SNAPS };
