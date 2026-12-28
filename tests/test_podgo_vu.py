"""podgo/vu.py and podgo/message_jobs.py on the stock POD Go 2.50 file: the code lands after segment 6 with its addresses
moved, only the calls, the link timer and the meters' clocks change, and other firmware is refused. Needs PODGO_HXF."""
import json
import os
import struct
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [os.path.join(ROOT, 'podgo'), os.path.join(ROOT, 'tools')]
HXF = os.environ.get('PODGO_HXF')
needs_file = pytest.mark.skipif(not HXF or not os.path.exists(HXF), reason="PODGO_HXF is not set")
quiet = lambda *_: None


@pytest.mark.parametrize("option", ["vu", "message_jobs"])
def test_committed_code_moves_as_a_whole(option):
    import vu
    mod = __import__(option)
    raw, d = open(mod.CODE_BIN, 'rb').read(), json.load(open(mod.CODE_SYMS))
    for va in (0x28ce4030, 0x28cf1a80):
        code, syms = vu.code_at(va, mod.CODE_BIN, mod.CODE_SYMS)
        assert len(code) == len(raw) and syms == {k: v + va for k, v in d['syms'].items()}
        for k in range(0, len(raw), 4):
            a, b = struct.unpack_from('<I', raw, k)[0], struct.unpack_from('<I', code, k)[0]
            assert b - a == (va if k in d['move'] else 0), hex(k)
            if k in d['move']:
                assert a < len(raw) + 1          # an address inside the code itself


@needs_file
def test_entry0_changes_two_calls_and_appends():
    import kit_patch_amp as kp
    import patch_amp as pa
    import vu
    data, _ = kp.load_l6ia_from_any(HXF)
    e0 = kp.get_entry_swapped(data, 0)
    new = vu.entry0(e0, log=quiet)
    segs = pa._parse_e0_segments(e0)
    hdr, _, _, _, nxt = segs[6]
    allowed = set(range(hdr, hdr + 12)) | set(range(4, 8))
    for va in vu.HOOKS:
        f = pa._e0_vaddr_to_foff(segs, va)
        allowed |= set(range(f, f + 4))
    timer = pa._e0_vaddr_to_foff(segs, vu.TIMER[0])
    allowed |= {timer + 0xc} | set(range(timer + 0x18, timer + 0x1c))
    assert {k for k in range(nxt) if e0[k] != new[k]} <= allowed
    assert new[timer + 0xc:timer + 0xe] == b'\x14\x21' and struct.unpack_from('<I', new, timer + 0x18)[0] == 20000
    assert len(pa._parse_e0_segments(new)) == 7
    with pytest.raises(AssertionError):          # not twice
        vu.entry0(new, log=quiet)


@needs_file
def test_message_jobs_changes_five_calls_and_one_end():
    import kit_patch_amp as kp
    import message_jobs as mj
    import patch_amp as pa
    data, _ = kp.load_l6ia_from_any(HXF)
    e0 = kp.get_entry_swapped(data, 0)
    new = mj.entry0(e0, log=quiet)
    segs = pa._parse_e0_segments(e0)
    hdr, _, _, _, nxt = segs[6]
    allowed = set(range(hdr, hdr + 12)) | set(range(4, 8))
    for va, n in [(va, 4) for va in mj.CALLS] + [(mj.END[0], 6)]:
        f = pa._e0_vaddr_to_foff(segs, va)
        assert new[f:f + n] != e0[f:f + n]
        allowed |= set(range(f, f + n))
    assert {k for k in range(nxt) if e0[k] != new[k]} <= allowed
    assert len(pa._parse_e0_segments(new)) == 7
    with pytest.raises(AssertionError):          # not twice
        mj.entry0(new, log=quiet)


@needs_file
def test_entry4_changes_only_the_clocks():
    import kit_patch_amp as kp
    import vu
    data, _ = kp.load_l6ia_from_any(HXF)
    e4 = kp.get_entry_swapped(data, 4)
    new = vu.entry4(e4, log=quiet)
    a, b = (struct.unpack('<%df' % (len(x) // 4), x) for x in (e4, new))
    old = [(x, y) for x, y in zip(a, b) if x != y and not (x != x and y != y)]
    assert len(e4) == len(new) and len(old) == 16
    assert sorted(set(old)) == [(100.0, 50.0), (1000.0, 50.0)] and old.count((1000.0, 50.0)) == 4
    with pytest.raises((AssertionError, ValueError)):
        vu.entry4(new, log=quiet)
