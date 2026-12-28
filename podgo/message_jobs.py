#!/usr/bin/env python3
"""The POD Go 2.50's message jobs, mended (every build): a fault in the stock firmware that HX-Companion's traffic can reach.

    python3 podgo/message_jobs.py --update-code      re-assemble the committed code (podgo/jobs/; needs arm-none-eabi binutils)

The main processor has 60 jobs for the messages it sends over USB. The stock code loses one each time there is no
memory for a message, and with none left it writes 72 bytes to address 0. Here a job without memory is given back,
and with no job there is no message, which the callers already expect. Entry 0 only: 168 bytes after the last code,
five calls and the end of one function. docs/research/POD_GO_MESSAGE_JOBS.md.
"""
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path[:0] = [os.path.join(ROOT, 'tools'), HERE]

import vu  # noqa: E402  (the same way of moving committed code)

SRC, CODE_BIN, CODE_SYMS = (os.path.join(HERE, 'jobs', n) for n in ('jobs.s', 'jobs_code.bin', 'jobs_syms.json'))
KEEP = ('take_hook', 'mem_r4', 'mem0_r4', 'mem_r6', 'N_NOJOB', 'N_NOMEM')
# address of a stock bl: (where it goes, our routine, a bl again?)
CALLS = {0x28c83462: (0x28c5cd94, 'take_hook', False), 0x28c85708: (0x28c5cd04, 'mem_r4', True),
         0x28c83432: (0x28c5cd0c, 'mem0_r4', True), 0x28c64084: (0x28c5cd04, 'mem_r6', True),
         0x28c640f0: (0x28c5cd04, 'mem_r4', True)}
# no job free: movs r5, #0 and on to the copy -> movs r0, #0; pop.w {r4-r8, pc}
END = (0x28c5cdf6, bytes.fromhex('0025f2e700bf'), bytes.fromhex('0020bde8f081'))
# the first 8 bytes of the functions this is about: another firmware is refused
STOCK = {0x28c5cd04: '0122fff719bf00bf', 0x28c5cd0c: '044b1b685a1c02d0', 0x28c5cd94: '2de9f04107468068',
         0x28c5cdfc: '70b504461a481ff0', 0x28c8345c: '10b501460448d9f7', 0x28c856ec: '2de9f04f89b00f46',
         0x28c83414: '70b50c4682b01546', 0x28c64058: '164b1b680bb10020', 0x28c640c0: '30b5164b8bb01b68'}


def entry0(e0, log=print):
    """Entry 0 (swapped payload) with the code appended to segment 6, after every other option's."""
    import patch_amp as pa
    from snapshots6 import thumb_bw
    e0 = bytearray(e0)
    segs = pa._parse_e0_segments(e0)

    def fo(va):
        return pa._e0_vaddr_to_foff(segs, va)
    for va, want in STOCK.items():
        assert bytes(e0[fo(va):fo(va) + 8]) == bytes.fromhex(want), f'Entry 0 at {va:#x} is not stock'
    out, syms, n, cave = vu.append(e0, CODE_BIN, CODE_SYMS)
    for va, (to, name, link) in CALLS.items():
        assert bytes(out[fo(va):fo(va) + 4]) == thumb_bw(va, to, True), f'Entry 0 at {va:#x} is not the stock call'
        out[fo(va):fo(va) + 4] = thumb_bw(va, syms[name], link)
    va, old, new = END
    assert bytes(out[fo(va):fo(va) + 6]) == old, f'Entry 0 at {va:#x} is not stock'
    out[fo(va):fo(va) + 6] = new
    log(f'[+] Entry 0: message jobs mended, {n} B at {cave:#x}')
    return bytes(out)


if __name__ == '__main__':
    if sys.argv[1:] != ['--update-code']:
        sys.exit(__doc__)
    vu.update_code(SRC, CODE_BIN, CODE_SYMS, KEEP)
