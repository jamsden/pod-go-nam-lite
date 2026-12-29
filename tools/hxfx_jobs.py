"""HX Effects 3.80.0: the stock firmware's message jobs mended, and its link timer 20 ms instead of 200 (every HX Effects build).

    tools/hxfx_jobs.py IN OUT [--donor stock.hxf]      IN: a tagged build of this project (.l6ia or .hxf), with every other option in
    tools/hxfx_jobs.py --update-code                   assemble the committed code again (needs arm-none-eabi binutils)

The main processor has 60 jobs for the messages it sends over USB. The stock code loses one each time there is no
memory for a message, and with none left it writes 72 bytes to address 0. Here a job without memory is given back,
and with no job there is no message, which the callers already expect. The code is tools/jobsfx/ (jobsfx.s), committed
assembled as code.bin with its symbols and relocations (code.json); it goes last in the 0x29000000 segment.
Entry 0 only: the code, five calls and the timer. The feature tag stays the same. docs/research/HX_EFFECTS_MESSAGE_JOBS.md.
"""
import json
import os
import struct
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import kit_patch_amp as kp  # noqa: E402
import l6ia  # noqa: E402
from hxfx_snap6 import APP_VA, SEG_VA, _branch, close_segment, move_code, open_segment  # noqa: E402

SRC = os.path.join(HERE, 'jobsfx')
CODE, META = os.path.join(SRC, 'code.bin'), os.path.join(SRC, 'code.json')
CALLS = [  # address of a stock bl, where it goes, our routine, a bl again?
    (0x280c6816, 0x280d63d4, 'take_hook', False), (0x280d8150, 0x280d62fc, 'mem_r5', True),
    (0x280bbeb0, 0x280d62fc, 'mem_r5', True), (0x280d8704, 0x280d62fc, 'mem_r5', True),
    (0x280c67e6, 0x280d633c, 'mem0_r4', True)]
TIMER = [(0x280e383c, 'c821', '1421'), (0x280e3848, '400d0300', '204e0000')]      # 200 ms, 200000 us -> 20 ms, 20000 us
# the first 8 bytes of the functions this is about: another firmware is refused
STOCK = {0x280d6080: '70b5064680683ff0', 0x280d62fc: '0122fff71dbf00bf', 0x280d633c: '10b5074b1c68631c',
         0x280d63d4: '10b582b00191fff7', 0x280d63f0: '70b504461a483ef0', 0x28114e78: '844641ea000313f0',
         0x280c67c8: '70b50c4682b01546', 0x280c6810: '10b5014604480ff0', 0x280bbe8c: '70b5204a82b00023',
         0x280d8134: '2de9f04f87b09146', 0x280e3830: '08b5054d054c2846'}


def compile_code():
    """(code linked at SEG_VA, {symbol: offset}, offsets of the words that hold an address inside it)."""
    def link(base, d):
        run = lambda *a: subprocess.run(a, check=True, capture_output=True, text=True).stdout  # noqa: E731
        run('arm-none-eabi-as', '-mcpu=cortex-m4', os.path.join(SRC, 'jobsfx.s'), '-o', d + '/j.o')
        run('arm-none-eabi-ld', '-Ttext=%#x' % base, '-e', 'take_hook', d + '/j.o', '-o', d + '/j.elf')
        run('arm-none-eabi-objcopy', '-O', 'binary', d + '/j.elf', d + '/j.bin')
        syms = {f[2]: int(f[0], 16) - base for f in map(str.split, run('arm-none-eabi-nm', d + '/j.elf').splitlines()) if f[1] == 'T'}
        with open(d + '/j.bin', 'rb') as f:
            return f.read(), syms
    with tempfile.TemporaryDirectory() as d:
        code, syms = link(SEG_VA, d)
        other, syms2 = link(SEG_VA + 0x123450, d)          # linked twice: the words that moved are the relocations
    assert len(code) == len(other) and len(code) % 4 == 0 and syms == syms2
    rel = [k for k in range(0, len(code), 4) if code[k:k + 4] != other[k:k + 4]]
    for k in rel:
        a, b = struct.unpack_from('<I', code, k)[0], struct.unpack_from('<I', other, k)[0]
        assert b - a == 0x123450 and SEG_VA <= a < SEG_VA + len(code), hex(k)
    used = {n for _, _, n, _ in CALLS} | {'N_NOJOB', 'N_NOMEM'}
    return code, {n: syms[n] & ~1 for n in sorted(used)}, rel


def update_code():
    code, syms, rel = compile_code()
    with open(CODE, 'wb') as f:
        f.write(code)
    with open(META, 'w') as f:
        json.dump({'base': SEG_VA, 'symbols': syms, 'relocations': rel}, f, indent=1)
        f.write('\n')
    print('%s: %d bytes, %d symbols, %d relocations' % (CODE, len(code), len(syms), len(rel)))


def patch(l6):
    """l6ia bytes of a tagged HX Effects build -> the same with the message jobs mended and the 20 ms timer."""
    old = bytes(kp.get_entry_swapped(l6, 0))
    e0, app, head, room, base = open_segment(old, 'hxfx_jobs')
    off = lambda va: va - APP_VA + app[1]  # noqa: E731
    for va, want in STOCK.items():
        if old[off(va):off(va) + 8] != bytes.fromhex(want):
            raise SystemExit('hxfx_jobs: %#x is not stock (or this image has the change already)' % va)
    code, sym = move_code(CODE, META, base)
    close_segment(e0, head, room, code)
    edits = [(a, _branch(a, was, True), _branch(a, sym[n], again)) for a, was, n, again in CALLS]
    edits += [(a, bytes.fromhex(was), bytes.fromhex(new)) for a, was, new in TIMER]
    for a, was, new in edits:
        p = off(a)
        if bytes(e0[p:p + len(was)]) != was:
            raise SystemExit('hxfx_jobs: %#x holds %s, not the stock %s' % (a, bytes(e0[p:p + len(was)]).hex(), was.hex()))
        e0[p:p + len(new)] = new
    out = l6ia.rebuild_archive(l6, {0: l6ia.fix_internal_crcs(bytes(e0))})[0]
    for n in range(1, 14):                                     # nothing but Entry 0 changes
        if bytes(kp.get_entry_swapped(l6, n)) != bytes(kp.get_entry_swapped(out, n)):
            raise SystemExit('hxfx_jobs: entry %d changed' % n)
    print('message jobs mended: %d bytes at %#x, %d places changed' % (len(code), base, len(edits)))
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
