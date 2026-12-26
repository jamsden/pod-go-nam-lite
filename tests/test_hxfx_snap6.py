"""tools/hxfx_snap6.py: the committed code moves to any address, is what its source compiles to, and is loaded by the page."""
import os
import re
import shutil
import struct
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import builds  # noqa: E402
import hxfx_snap6 as h  # noqa: E402


def test_code_moves_whole():
    a, sa = h.code_at(h.SEG_VA)
    b, sb = h.code_at(h.SEG_VA + 0xd940)
    assert a == open(h.CODE, 'rb').read() and len(a) % 16 == 0
    moved = [k for k in range(0, len(a), 4) if a[k:k + 4] != b[k:k + 4]]
    assert moved
    for k in moved:
        x, y = struct.unpack_from('<I', a, k)[0], struct.unpack_from('<I', b, k)[0]
        assert y - x == 0xd940 and h.SEG_VA <= x < h.SEG_VA + len(a)
    assert all(sb[n] - sa[n] == 0xd940 for n in sa)
    assert {n for *_, n in h.JUMPS + h.CALLS} | {h.POINTER[2]} == set(sa)


@pytest.mark.skipif(shutil.which('arm-none-eabi-gcc') is None, reason='no ARM compiler')
def test_code_is_its_source():
    import json
    code, syms, rel = h.compile_code()
    meta = json.load(open(h.META))
    assert (code, syms, rel) == (open(h.CODE, 'rb').read(), meta['symbols'], meta['relocations'])


def test_page_offers_it():
    js = open(os.path.join(ROOT, 'web', 'pod-go', 'firmware-worker.js')).read()
    for f in ('tools/hxfx_snap6.py', 'tools/snap6fx/code.bin', 'tools/snap6fx/code.json'):
        assert '"%s"' % f in js and os.path.exists(os.path.join(ROOT, f)), f
    made = re.search(r'\["/repo", (.+?)\]\.forEach', js).group(1)       # every source's folder is made before it is written
    for f in re.findall(r'^  "([^"]+/[^"/]+)",$', js[js.index('var SOURCES'):js.index('var DRIVER')], re.M):
        assert '"/repo/%s"' % os.path.dirname(f) in made, f
    page = open(os.path.join(ROOT, 'web', 'hx-effects', 'index.html')).read()
    box = re.search(r'<input type="checkbox" id="fwsix"[^>]*>', page).group(0)
    assert 'checked' not in box                                # off unless asked for
    for b in builds.all_for('hxfx'):
        if b.get('variant') == 'tag2' and 'extras' not in b['features']:
            assert b['md5'] in page and b['out'] in page, b['out']
