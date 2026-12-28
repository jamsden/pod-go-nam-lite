#!/usr/bin/env python3
"""VU meters for the POD Go 2.50 (build_podgo.py --vu): the firmware hands its own output level and gain-reduction
meters to HX-Companion over USB, about 20 times a second.

    python3 podgo/vu.py --update-code      re-assemble the committed code (podgo/vu/; needs arm-none-eabi binutils)

Entry 0: 500-odd bytes after the application's code segment and two calls that go through them (HOOKS). Editor
command 0x13 (no parameters) answers the output level left and right, the highest since the last request, and up to
three gain-reduction values; command 0x1d chooses the block those come from. Both only read: no preset, sound or
storage code changes. The timer on which the main processor answers the sound processor goes from 200 ms to 20 ms, or
the values queue up and arrive seconds late. Entry 4: the time between two meter values goes from 1000 ms to 50 ms (output) and from 100 ms
to 50 ms (compressors), in the sound processor's data. docs/research/POD_GO_VU.md.
"""
import json
import os
import struct
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path[:0] = [os.path.join(ROOT, 'tools'), HERE]

SRC = os.path.join(HERE, 'vu', 'vu.s')
CODE_BIN = os.path.join(HERE, 'vu', 'vu_code.bin')       # committed, linked at 0
CODE_SYMS = os.path.join(HERE, 'vu', 'vu_syms.json')     # its symbols, and the words that hold an address inside it
SEG6_DST = 0x28c58ba0
SDRAM_END = 0x28f00000
# address of a stock bl: (where it goes, our routine)
HOOKS = {0x28c85d1a: (0x28c89dc8, 'reg_hook'), 0x28cd3bb0: (0x28ccb4e8, 'tun_hook')}
# the first 8 bytes of every stock function the code calls: another firmware is refused
STOCK = {0x28c85a08: '71280dd870b500eb', 0x28c88820: '0020704730b589b0', 0x28ccb4e8: '2de9f0410c4686b0',
         0x28cc00fc: '084611461a46adf7', 0x28cc01b8: '084611461a46009b', 0x28c8534c: '2de9f04f4ff0000a',
         0x28c89dc8: '10b5064a064c84b0', 0x28c87500: '2de9f04188b08b68', 0x28cc5224: '70b5456805f11006',
         0x28cc529c: '38b5446804f11005', 0x28cc50e0: '4b29436806d803eb', 0x28cd19e4: '20b9044b18680830',
         0x28cd19fc: '20b9044b18680830'}
MS = 50.0
# the thread that answers the sound processor: sleep(200000 us); tick(link, 200 ms); again. Both numbers change together,
# so that the link's own time-outs keep their length
TIMER = 0x28c72918, bytes.fromhex('08b5054d054c284667f0f6fac8212046fef788fcf7e700bf400d0300e8f62328')
TIMER_MS = 20
# blob 1 (P34_App) holds two output blocks: (object, left meter, right meter, where their settings start)
OUTPUTS = ((0x25, 0x163, 0x166, 0x3c5), (0x13, 0x192, 0x195, 0x3f9))
# compressor blobs: the words that hold the time between two gain-reduction values (parameter 7, stock 100 ms)
GR_TIME = {521: [0x3e], 532: [0x36, 0x5c, 0x8c], 545: [0x1c], 546: [0x20], 547: [0x1c], 548: [0x1c], 549: [0x1c],
           550: [0x1c], 566: [0x36], 578: [0x2a]}


def _bits(x):
    return struct.unpack('<I', struct.pack('<f', x))[0]


def _link(obj, va, t, entry='reg_hook'):
    elf, b = os.path.join(t, 'v.elf'), os.path.join(t, 'v.bin')
    subprocess.run(['arm-none-eabi-ld', f'-Ttext={va:#x}', '-e', entry, obj, '-o', elf], check=True)
    subprocess.run(['arm-none-eabi-objcopy', '-O', 'binary', elf, b], check=True)
    nm = subprocess.run(['arm-none-eabi-nm', elf], capture_output=True, text=True, check=True).stdout
    return open(b, 'rb').read(), {x.split()[2]: int(x.split()[0], 16) for x in nm.splitlines()}


KEEP = ('reg_hook', 'tun_hook', 'on_level', 'on_gr', 'handler', 'follow', 'M', 'BUF')


def update_code(src=SRC, code_bin=CODE_BIN, code_syms=CODE_SYMS, keep=KEEP):
    """vu.s -> vu_code.bin and vu_syms.json (or another option's: message_jobs.py). The words that move are found by linking at two addresses."""
    with tempfile.TemporaryDirectory() as t:
        obj = os.path.join(t, 'v.o')
        subprocess.run(['arm-none-eabi-as', '-mcpu=cortex-m4', src, '-o', obj], check=True)
        code, syms = _link(obj, 0, t, keep[0])
        moved, _ = _link(obj, 0x28cf0000, t, keep[0])
    words = []
    for k in range(0, len(code), 4):
        a, b = struct.unpack_from('<I', code, k)[0], struct.unpack_from('<I', moved, k)[0]
        if a != b:
            assert b - a == 0x28cf0000, hex(k)
            words.append(k)
    open(code_bin, 'wb').write(code)
    with open(code_syms, 'w') as f:
        json.dump({'move': words, 'syms': {k: syms[k] for k in keep}}, f, indent=1, sort_keys=True)
        f.write('\n')
    print(f'{code_bin}: {len(code)} B, {len(words)} words to move')


def code_at(va, code_bin=CODE_BIN, code_syms=CODE_SYMS):
    """The code for this address, and its symbols there."""
    code, d = bytearray(open(code_bin, 'rb').read()), json.load(open(code_syms))
    for k in d['move']:
        struct.pack_into('<I', code, k, struct.unpack_from('<I', code, k)[0] + va)
    return bytes(code), {k: v + va for k, v in d['syms'].items()}


def append(e0, code_bin=CODE_BIN, code_syms=CODE_SYMS):
    """(Entry 0 with committed code after the end of segment 6, its symbols, its length, its address)."""
    import patch_amp as pa
    segs = pa._parse_e0_segments(e0)
    hdr, poff, slen, dst, nxt = segs[6]
    assert len(segs) == 7 and dst == SEG6_DST and len(e0) - nxt < 4, 'Entry 0 is not the 2.50 layout'
    cave = (dst + slen + 15) & ~15
    code, syms = code_at(cave, code_bin, code_syms)
    assert cave + len(code) < SDRAM_END
    pad = cave - (dst + slen)
    out = bytearray(e0[:nxt]) + b'\0' * pad + code
    out += b'\0' * (-len(out) & 3)
    n = slen + pad + len(code)
    struct.pack_into('<3I', out, hdr, n, dst, poff + n)
    struct.pack_into('<I', out, 4, len(out))
    return out, syms, len(code), cave


def entry0(e0, log=print):
    """Entry 0 (swapped payload) with the code appended to segment 6, after every other option's, the two calls and the
    timer."""
    import patch_amp as pa
    from snapshots6 import thumb_bw
    segs = pa._parse_e0_segments(e0)

    def fo(va):
        return pa._e0_vaddr_to_foff(segs, va)
    for va, want in STOCK.items():
        assert bytes(e0[fo(va):fo(va) + 8]) == bytes.fromhex(want), f'Entry 0 at {va:#x} is not stock'
    va, want = TIMER
    assert bytes(e0[fo(va):fo(va) + len(want)]) == want, f'Entry 0 at {va:#x} is not the stock timer'
    out, syms, n, cave = append(e0)
    for va, (old, name) in HOOKS.items():
        assert bytes(out[fo(va):fo(va) + 4]) == thumb_bw(va, old, True), f'Entry 0 at {va:#x} is not the stock call'
        out[fo(va):fo(va) + 4] = thumb_bw(va, syms[name], True)
    out[fo(TIMER[0] + 0xc)] = TIMER_MS
    struct.pack_into('<I', out, fo(TIMER[0] + 0x18), TIMER_MS * 1000)
    log(f'[+] Entry 0: VU meters, {n} B at {cave:#x}; the sound processor is answered every {TIMER_MS} ms')
    return bytes(out)


def entry4(e4, log=print):
    """Entry 4 (swapped payload) with the meters' own clocks at MS. Values only: nothing moves."""
    w = list(struct.unpack('<%dI' % (len(e4) // 4), e4))

    def blob(i):
        n, off = w[w[3] + 2 * i], w[w[3] + 2 * i + 1]
        b = w[off:off + n]
        return b, off, [b[b[10] + 4 * k:b[10] + 4 * k + 4] for k in range(b[11])]

    def alone(bind, a):                                  # no other setting shares this word
        return sum(r[2] <= a < r[2] + 2 * r[3] for r in bind) == 1
    b, off, bind = blob(1)
    assert len(b) == 16517 and b[:4] == [3, 2, 0x620, 0xaf], 'blob 1 is not the stock 2.50 P34_App'
    for block, left, right, at in OUTPUTS:
        k = bind.index([left, 1, at, 1])
        assert bind[k + 1:k + 4] == [[left, 2, at + 2, 1], [right, 1, at + 4, 1], [right, 2, at + 6, 1]], 'not the meters'
        assert bind[k - 1][0] == block and b[at:at + 8] == [1, 0, 1, _bits(1000.0)] * 2
        for a in (at + 3, at + 7):
            assert alone(bind, a), 'shared value'
            w[off + a] = _bits(MS)
    for i, places in GR_TIME.items():
        b, off, bind = blob(i)
        found = [r[2] + 1 for r in bind if r[1] == 7 and r[3] == 1 and b[r[2]:r[2] + 2] == [1, _bits(100.0)]]
        assert b[:2] == [3, 2] and found == places, f'blob {i} is not the stock compressor'
        for a in places:
            assert alone(bind, a), 'shared value'
            w[off + a] = _bits(MS)
    log(f'[+] Entry 4: output and gain-reduction meters every {MS:g} ms ({4 + sum(map(len, GR_TIME.values()))} values)')
    return struct.pack('<%dI' % len(w), *w)


if __name__ == '__main__':
    if sys.argv[1:] != ['--update-code']:
        sys.exit(__doc__)
    update_code()
