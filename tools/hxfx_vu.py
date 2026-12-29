"""HX Effects 3.80.0: the output level and the compressors' gain reduction over USB, for HX-Companion's VU meters.

    tools/hxfx_vu.py IN OUT [--donor stock.hxf]      IN: a tagged build of this project (.l6ia or .hxf), before hxfx_jobs.py
    tools/hxfx_vu.py --update-code                   assemble the committed code again (needs arm-none-eabi binutils)

The sound processor works these levels out already; stock firmware has no USB command that hands them over. Entry 0: the
code (tools/vufx/vufx.s, committed assembled as code.bin with its symbols and relocations in code.json) at the end of the
0x29000000 segment, two calls through it, and the vu bit in the feature tag. Entry 4: the time between two meter values,
1000 ms -> 50 ms for the outputs and 100 ms -> 50 ms for the compressors. docs/research/HX_EFFECTS_VU.md.
"""
import json
import os
import struct
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import builds  # noqa: E402
import effects  # noqa: E402
import kit_patch_amp as kp  # noqa: E402
import l6ia  # noqa: E402
from hxfx_snap6 import APP_VA, SEG_VA, _branch, close_segment, move_code, open_segment  # noqa: E402

SRC = os.path.join(HERE, 'vufx')
CODE, META = os.path.join(SRC, 'code.bin'), os.path.join(SRC, 'code.json')
CALLS = [(0x280d896a, 0x280ddfe0, 'reg_hook'), (0x2810d138, 0x280fa098, 'tun_hook')]      # a stock bl, where it goes, our routine
# the first 8 bytes of every stock function the code calls: another firmware is refused
STOCK = {0x280d84d0: '7b2813d810b50a46', 0x280dbe44: '0020704770b50d46', 0x280fa098: '2de9f0430c4687b0',
         0x280ecbf4: '084611461a4628f0', 0x280eccb0: '084611461a46009b', 0x280d7f78: '2de9f04fb0f80045',
         0x280ddfe0: '10b5064a064c84b0', 0x280da9ec: '2de9f04188b08b68', 0x281098d8: '20b9044b18680830',
         0x281098f0: '20b9044b18680830', 0x280f207c: '2de9f0414568dff8', 0x280f2154: '38b5446804f11005',
         0x280f1e64: '70b50c4646681546'}
FAST_VA = 0x100870e0                                       # the segment that runs in fast memory
FAST = {0x10087838: 'f8b50746fff7f0ff', 0x100878ec: '70b50446fff78aff'}
MS = 50.0
OUTPUTS = [(0x29, 0x188, 0x18b, 0x405), (0x19, 0x194, 0x197, 0x417)]      # blob 1: object, left meter, right meter, their settings
# compressors, mono and stereo: blob -> how many of its values are the time between two gain-reduction values (parameter 7)
GR_TIME = {67: 1, 104: 3, 123: 1, 124: 1, 125: 1, 126: 1, 127: 1, 128: 1, 144: 1, 166: 1, 349: 2, 392: 6, 466: 2}
NAMES = {0xfaa: 'output.0', 0xfa0: 'output.1', 4012: 'HD2Tuner'}


def _need(ok, what):
    if not ok:
        raise SystemExit('hxfx_vu: ' + what)


def compile_code():
    """(code linked at SEG_VA, {symbol: offset}, offsets of the words that hold an address inside it)."""
    def link(base, d):
        run = lambda *a: subprocess.run(a, check=True, capture_output=True, text=True).stdout  # noqa: E731
        run('arm-none-eabi-as', os.path.join(SRC, 'vufx.s'), '-o', d + '/v.o')
        run('arm-none-eabi-ld', '-Ttext=%#x' % base, '-e', 'reg_hook', d + '/v.o', '-o', d + '/v.elf')
        run('arm-none-eabi-objcopy', '-O', 'binary', d + '/v.elf', d + '/v.bin')
        syms = {f[2]: int(f[0], 16) - base for f in map(str.split, run('arm-none-eabi-nm', d + '/v.elf').splitlines()) if f[1] == 'T'}
        with open(d + '/v.bin', 'rb') as f:
            code = f.read()
        return code + bytes(-len(code) % 4), syms
    with tempfile.TemporaryDirectory() as d:
        code, syms = link(SEG_VA, d)
        other, syms2 = link(SEG_VA + 0x123450, d)          # linked twice: the words that moved are the relocations
    assert len(code) == len(other) and syms == syms2
    rel = [k for k in range(0, len(code), 4) if code[k:k + 4] != other[k:k + 4]]
    for k in rel:
        a, b = struct.unpack_from('<I', code, k)[0], struct.unpack_from('<I', other, k)[0]
        assert b - a == 0x123450 and SEG_VA <= a < SEG_VA + len(code), hex(k)
    return code, {n: v & ~1 for n, v in sorted(syms.items()) if n[0] != '_' and n != 'end'}, rel


def update_code():
    code, syms, rel = compile_code()
    with open(CODE, 'wb') as f:
        f.write(code)
    with open(META, 'w') as f:
        json.dump({'base': SEG_VA, 'symbols': syms, 'relocations': rel}, f, indent=1)
        f.write('\n')
    print('%s: %d bytes, %d symbols, %d relocations' % (CODE, len(code), len(syms), len(rel)))


def _entry0(old):
    e0, app, head, room, base = open_segment(old, 'hxfx_vu')
    fast = next(s for s in effects._segs(old) if s[3] == FAST_VA)
    for seg, table in ((app, STOCK), (fast, FAST)):
        for va, want in table.items():
            k = va - seg[3] + seg[1]
            _need(old[k:k + 8] == bytes.fromhex(want), '%#x is not stock' % va)
    prefix = builds.load()['tags']['hxfx']['prefix'].encode()
    at = [k for k in range(len(old) - 8) if old[k:k + len(prefix)] == prefix and old[k + 7] == 0]
    _need(len(at) == 1 and old[at[0] - 4:at[0]] == b'F15\0', 'this image has no feature tag (build it with --tag or --amps first)')
    feats = builds.fxtag_features(old[at[0]:at[0] + 7].decode())
    _need('vu' not in feats, 'this image has the VU meters already')
    code, sym = move_code(CODE, META, base)
    close_segment(e0, head, room, code)
    for va, was, name in CALLS:
        k = va - APP_VA + app[1]
        _need(bytes(e0[k:k + 4]) == _branch(va, was, True), 'not the stock call at %#x' % va)
        e0[k:k + 4] = _branch(va, sym[name], True)
    tag = builds.fxtag(feats + ['vu'])
    e0[at[0]:at[0] + 7] = tag.encode()
    return l6ia.fix_internal_crcs(bytes(e0)), len(code), base, tag


def _entry4(e4):
    bits = lambda x: struct.unpack('<I', struct.pack('<f', x))[0]  # noqa: E731
    w = list(struct.unpack('<%dI' % (len(e4) // 4), e4))

    def blob(i):                                           # (its place in w, its words, its bindings)
        n, off = w[w[3] + 2 * i], w[w[3] + 2 * i + 1]
        b = w[off:off + n]
        return off, b, [b[b[10] + 4 * k:b[10] + 4 * k + 4] for k in range(b[11])]

    def retime(off, b, bind, a, was):                      # a value only one binding uses
        _need(b[a] == bits(was) and sum(r[2] <= a < r[2] + 2 * r[3] for r in bind) == 1, 'a meter time is shared or not stock')
        w[off + a] = bits(MS)
    off, b, bind = blob(1)
    _need(b[:4] == [3, 2, 0x809, 0xea], 'blob 1 is not HelixFx_App')
    for obj, left, right, at in OUTPUTS:
        want = [[left, 1, at, 1], [left, 2, at + 2, 1], [right, 1, at + 4, 1], [right, 2, at + 6, 1]]
        k = bind.index(want[0]) if want[0] in bind else 0
        _need(k and bind[k:k + 4] == want and bind[k - 1][0] == obj, 'the output meters are not where 3.80.0 has them')
        for a in (at + 3, at + 7):
            retime(off, b, bind, a, 1000.0)
    for i, many in GR_TIME.items():
        off, b, bind = blob(i)
        at = [r[2] + 1 for r in bind if r[1] == 7 and r[3] == 1 and b[r[2]:r[2] + 2] == [1, bits(100.0)]]
        _need(b[:2] == [3, 2] and len(at) == many, 'blob %d is not the compressor expected' % i)
        for a in at:
            retime(off, b, bind, a, 100.0)
    return struct.pack('<%dI' % len(w), *w)


def patch(l6):
    """l6ia bytes of a tagged HX Effects build -> the same with the meters handed out over USB."""
    get = lambda x, n: bytes(kp.get_entry_swapped(x, n))  # noqa: E731
    e3 = kp.parse_entry3_full(get(l6, 3))
    _need(all(e3['strings'][k] == v for k, v in NAMES.items()), 'the name list is not the 3.80.0 one')
    by = {m['blob_index']: m['name'] for m in e3['models']}
    _need(all(by[i].startswith(('HD2_Compressor', 'HD2_DM4')) for i in GR_TIME), 'not the compressors expected')
    e0, size, base, tag = _entry0(get(l6, 0))
    out = l6ia.rebuild_archive(l6, {0: e0, 4: _entry4(get(l6, 4))})[0]
    for n in range(1, 14):                                 # Entry 4: the meter times; nothing in the others
        a, b = get(l6, n), get(out, n)
        d = [k for k in range(0, len(a), 4) if a[k:k + 4] != b[k:k + 4]]
        _need(len(a) == len(b) and len(d) == (4 + sum(GR_TIME.values()) if n == 4 else 0), 'entry %d changed' % n)
    print('VU meters: %d bytes at %#x, 2 calls, %d meter times, feature tag %s' % (size, base, 4 + sum(GR_TIME.values()), tag))
    return out


def main():
    a = sys.argv[1:]
    if a == ['--update-code']:
        return update_code()
    donor = None
    if '--donor' in a:
        k = a.index('--donor')
        donor = a[k + 1]
        del a[k:k + 2]
    if len(a) != 2:
        sys.exit(__doc__)
    l6, _ = kp.load_l6ia_from_any(a[0])
    kp.save_l6ia_to_any(patch(l6), a[1], donor_hxf=donor)
    print('wrote', a[1])


if __name__ == '__main__':
    main()
