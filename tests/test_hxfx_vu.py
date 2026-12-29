"""tools/hxfx_vu.py: the committed code moves to any address, is what its source assembles to, and the page offers it."""
import json
import os
import re
import shutil
import struct
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import builds  # noqa: E402
import hxfx_vu as h  # noqa: E402


def test_code_moves_whole():
    a, sa = h.move_code(h.CODE, h.META, h.SEG_VA)
    b, sb = h.move_code(h.CODE, h.META, h.SEG_VA + 0xd940)
    assert a == open(h.CODE, 'rb').read() and len(a) % 4 == 0
    moved = [k for k in range(0, len(a), 4) if a[k:k + 4] != b[k:k + 4]]
    assert len(moved) == 7
    for k in moved:
        x, y = struct.unpack_from('<I', a, k)[0], struct.unpack_from('<I', b, k)[0]
        assert y - x == 0xd940 and h.SEG_VA <= x < h.SEG_VA + len(a)
    assert {n for _, _, n in h.CALLS} <= set(sa) and all(sb[n] - sa[n] == 0xd940 for n in sa)


@pytest.mark.skipif(shutil.which('arm-none-eabi-as') is None, reason='no ARM assembler')
def test_code_is_its_source():
    meta = json.load(open(h.META))
    assert h.compile_code() == (open(h.CODE, 'rb').read(), meta['symbols'], meta['relocations'])


def test_page_offers_it():
    js = open(os.path.join(ROOT, 'web', 'pod-go', 'firmware-worker.js')).read()
    for f in ('tools/hxfx_vu.py', 'tools/vufx/code.bin', 'tools/vufx/code.json'):
        assert '"%s"' % f in js and os.path.exists(os.path.join(ROOT, f)), f
    page = open(os.path.join(ROOT, 'web', 'hx-effects', 'index.html')).read()
    assert 'checked' not in re.search(r'<input type="checkbox" id="fwvu"[^>]*>', page).group(0)      # off unless asked for
    with_vu = [b for b in builds.all_for('hxfx') if 'vu' in b['features']]
    assert len(with_vu) == 4
    for b in with_vu:
        assert builds.fxtag(b['features']) == b['tag'] and b['md5'] in page and b['out'] in page, b['out']
