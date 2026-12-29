"""HX Effects 3.80.0: six snapshots. In Snapshot mode, hold MODE: FS4 FS5 FS6 are snapshots 1 2 3 and FS1 FS2 FS3
are 4 5 6; hold it again for the stock four. Snapshots 5 and 6 are saved inside the preset.

    tools/hxfx_snap6.py IN OUT [--donor stock.hxf]      IN: a tagged build of this project (.l6ia or .hxf)
    tools/hxfx_snap6.py --update-code                   compile the committed code again (needs arm-none-eabi gcc)

The code is tools/snap6fx/ (snap6fx.c, tramp.s), committed compiled as code.bin with its symbols and relocations
(code.json), so neither build.py nor the web page needs a compiler. It goes at the end of the 0x29000000 segment the
amps build adds, or in a new one on a NAM-only build, so its address depends on the options: every absolute address
in it is moved to fit. Entry 0's code segment changes only at the places below, each checked against the stock bytes
first; the feature tag gains the snap6 bit (builds.json tags.hxfx).

A preset saved with a snapshot 5 or 6 loads its snapshots only on a build with this option.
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

SRC = os.path.join(HERE, 'snap6fx')
CODE, META = os.path.join(SRC, 'code.bin'), os.path.join(SRC, 'code.json')
APP_VA, SEG_VA = 0x28000000, 0x29000000
JUMPS = [  # b.w to our routine: address, the stock bytes, routine
    (0x280b94a8, '2de9f04f', 'c_select'), (0x280b87c4, '2de9f047', 'c_knob_add'), (0x280b8d34, '2de9f84f', 'c_knob_del'),
    (0x280b8ee8, '2de9f04f', 'c_cc_add'), (0x280b90d4, '2de9f04f', 'c_cc_del'), (0x280b91f4, '2de9f84f', 'c_cc_save'),
    (0x280b92e4, '2de9f04f', 'c_cc_swap'), (0x280b93f8, '70b54318', 'c_bypass'), (0x280b89e8, 'f0b50c46', 'c_event'),
    (0x2807fde0, '2de9f047', 'c_switch'), (0x280a1a90, '2de9f04f', 'c_draw'), (0x2807f988, '70b5cf4d', 'c_redraw'),
    (0x280b8754, 'f0b54ff0', 'h_reset'), (0x280ba66c, '2de9f04f', 'c_read'), (0x280a5e7a, '0f4b1b78', 'h_mode')]
CALLS = [  # bl to our routine: address, where the stock bl goes, routine
    (0x280c8728, 0x280ba0e4, 'h_serial'), (0x280d0198, 0x280c84cc, 'c_to_store'), (0x280dfd44, 0x280c84cc, 'c_to_usb'),
    (0x280df7c6, 0x280b94a8, 'o_select')]
POINTER = (0x280e153c, 0x280dbe45, 'c_params')        # the preset-read command's handler
BYTES = (0x280bc932, '032d', '052d')                  # MIDI CC69: up to snapshot 6


def _branch(at, to, link):
    d = to - (at + 4)
    assert -(1 << 24) <= d < 1 << 24 and not d & 1, hex(at)
    s, i1, i2 = (d >> 24) & 1, (d >> 23) & 1, (d >> 22) & 1
    return struct.pack('<HH', 0xf000 | s << 10 | (d >> 12) & 0x3ff,
                       (0xd000 if link else 0x9000) | (1 - (i1 ^ s)) << 13 | (1 - (i2 ^ s)) << 11 | (d >> 1) & 0x7ff)


def compile_code():
    """(code linked at SEG_VA, {symbol: offset}, offsets of the words that hold an address inside it)."""
    def link(base, d):
        run = lambda *a: subprocess.run(a, check=True, capture_output=True, text=True).stdout  # noqa: E731
        cpu = ['-mcpu=cortex-m4', '-mthumb']
        run('arm-none-eabi-gcc', *cpu, '-mfloat-abi=soft', '-Os', '-ffreestanding', '-fno-builtin', '-fno-common', '-Wall',
            '-Wextra', '-Werror', '-c', os.path.join(SRC, 'snap6fx.c'), '-o', d + '/c.o')
        run('arm-none-eabi-as', *cpu, os.path.join(SRC, 'tramp.s'), '-o', d + '/t.o')
        run('arm-none-eabi-ld', '-T', os.path.join(SRC, 'snap6fx.ld'), '--defsym=BASE=%#x' % base, d + '/c.o', d + '/t.o', '-o', d + '/s.elf')
        run('arm-none-eabi-objcopy', '-O', 'binary', d + '/s.elf', d + '/s.bin')
        syms = {f[2]: (int(f[0], 16) & ~1) - base for f in map(str.split, run('arm-none-eabi-nm', d + '/s.elf').splitlines())}
        return open(d + '/s.bin', 'rb').read(), syms
    with tempfile.TemporaryDirectory() as d:
        code, syms = link(SEG_VA, d)
        other, syms2 = link(SEG_VA + 0x123450, d)          # linked twice: the words that moved are the relocations
    assert len(code) == len(other) and len(code) % 16 == 0 and syms == {k: v for k, v in syms2.items()}
    rel = [k for k in range(0, len(code), 4) if code[k:k + 4] != other[k:k + 4]]
    for k in rel:
        a, b = struct.unpack_from('<I', code, k)[0], struct.unpack_from('<I', other, k)[0]
        assert b - a == 0x123450 and SEG_VA <= a < SEG_VA + len(code), hex(k)
    used = {n for *_, n in JUMPS + CALLS} | {POINTER[2]}
    return code, {n: syms[n] for n in sorted(used)}, rel


def update_code():
    code, syms, rel = compile_code()
    with open(CODE, 'wb') as f:
        f.write(code)
    with open(META, 'w') as f:
        json.dump({'base': SEG_VA, 'symbols': syms, 'relocations': rel}, f, indent=1)
        f.write('\n')
    print('%s: %d bytes, %d symbols, %d relocations' % (CODE, len(code), len(syms), len(rel)))


def move_code(code_bin, meta_json, base):
    """Committed code moved to base, and {symbol: address}."""
    with open(code_bin, 'rb') as f:
        code = bytearray(f.read())
    with open(meta_json) as f:
        meta = json.load(f)
    for k in meta['relocations']:
        struct.pack_into('<I', code, k, struct.unpack_from('<I', code, k)[0] - meta['base'] + base)
    return bytes(code), {n: base + v for n, v in meta['symbols'].items()}


def code_at(base):
    return move_code(CODE, META, base)


def open_segment(old, who):
    """Room for code of ours at the end of Entry 0: (a copy, the application's segment, the segment's header,
    its length so far with the padding, the address the code will have). close_segment() puts the code in."""
    e0, segs = bytearray(old), effects._segs(old)              # (header, data, length, address, end)
    app, last = next(s for s in segs if s[3] == APP_VA), segs[-1]
    if struct.unpack_from('<I', old, 4)[0] != len(old) or last[4] != len(old):
        raise SystemExit(who + ': Entry 0 does not end with its last segment')
    if last[3] == SEG_VA:                                      # there is one already (the amps build's): grow it
        head, length = last[0], last[2]
        pad = -length % 16
    elif len(segs) == 4 and not any(SEG_VA <= s[3] < SEG_VA + 0x100000 for s in segs):
        head, length, pad = len(old), 0, 0                     # a NAM-only build: a segment of our own
        e0 += bytes(12)
        assert struct.unpack_from('<I', old, 16)[0] == 4
        struct.pack_into('<I', e0, 16, 5)
    else:
        raise SystemExit(who + ': unexpected segments in Entry 0')
    e0 += bytes(pad)
    return e0, app, head, length + pad, SEG_VA + length + pad


def close_segment(e0, head, length, code):
    e0 += code
    struct.pack_into('<I', e0, 4, len(e0))
    struct.pack_into('<3I', e0, head, length + len(code), SEG_VA, len(e0))


def patch(l6):
    """l6ia bytes of a tagged HX Effects build -> the same with six snapshots."""
    old = bytes(kp.get_entry_swapped(l6, 0))
    e0, app, head, room, base = open_segment(old, 'hxfx_snap6')
    off = lambda va: va - APP_VA + app[1]  # noqa: E731

    prefix = builds.load()['tags']['hxfx']['prefix'].encode()
    at = [k for k in range(len(old) - 8) if old[k:k + len(prefix)] == prefix and old[k + 7] == 0]
    if len(at) != 1 or old[at[0] - 4:at[0]] != b'F15\0':
        raise SystemExit('hxfx_snap6: this image has no feature tag (build it with --tag or --amps first)')
    feats = builds.fxtag_features(old[at[0]:at[0] + 7].decode())
    if 'snap6' in feats:
        raise SystemExit('hxfx_snap6: this image has six snapshots already')

    code, sym = code_at(base)
    close_segment(e0, head, room, code)

    edits = [(a, bytes.fromhex(was), _branch(a, sym[n], False)) for a, was, n in JUMPS]
    edits += [(a, _branch(a, was, True), _branch(a, sym[n], True)) for a, was, n in CALLS]
    edits += [(POINTER[0], struct.pack('<I', POINTER[1]), struct.pack('<I', sym[POINTER[2]] | 1)),
              (BYTES[0], bytes.fromhex(BYTES[1]), bytes.fromhex(BYTES[2]))]
    for a, was, new in edits:
        p = off(a)
        if bytes(e0[p:p + len(was)]) != was:
            raise SystemExit('hxfx_snap6: %#x holds %s, not the stock %s' % (a, bytes(e0[p:p + len(was)]).hex(), was.hex()))
        e0[p:p + len(new)] = new
    tag = builds.fxtag(feats + ['snap6']).encode()
    e0[at[0]:at[0] + 7] = tag

    new = l6ia.fix_internal_crcs(bytes(e0))
    out = l6ia.rebuild_archive(l6, {0: new})[0]
    assert len(effects._segs(bytes(kp.get_entry_swapped(out, 0)))) == 5
    for n in range(1, 14):                                     # nothing but Entry 0 changes
        if bytes(kp.get_entry_swapped(l6, n)) != bytes(kp.get_entry_swapped(out, n)):
            raise SystemExit('hxfx_snap6: entry %d changed' % n)
    print('six snapshots: %d bytes at %#x, %d places changed, feature tag %s' % (len(code), base, len(edits), tag.decode()))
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
