"""tools/hxfx_jobs.py: the committed code moves to any address, is what its source assembles to, and every build and the page use it."""
import json
import os
import shutil
import struct
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import builds  # noqa: E402
import hxfx_jobs as h  # noqa: E402


def test_code_moves_whole():
    a, sa = h.move_code(h.CODE, h.META, h.SEG_VA)
    b, sb = h.move_code(h.CODE, h.META, h.SEG_VA + 0x113d0)
    assert a == open(h.CODE, 'rb').read() and len(a) % 4 == 0
    moved = [k for k in range(0, len(a), 4) if a[k:k + 4] != b[k:k + 4]]
    assert sorted(struct.unpack_from('<I', a, k)[0] for k in moved) == sorted([sa['N_NOJOB'], sa['N_NOMEM']])
    assert all(struct.unpack_from('<I', b, k)[0] - struct.unpack_from('<I', a, k)[0] == 0x113d0 for k in moved)
    assert {n for _, _, n, _ in h.CALLS} <= set(sa) and all(sb[n] - sa[n] == 0x113d0 for n in sa)


@pytest.mark.skipif(shutil.which('arm-none-eabi-as') is None, reason='no ARM assembler')
def test_code_is_its_source():
    code, syms, rel = h.compile_code()
    meta = json.load(open(h.META))
    assert (code, syms, rel) == (open(h.CODE, 'rb').read(), meta['symbols'], meta['relocations'])


def test_every_build_and_the_page_use_it():
    js = open(os.path.join(ROOT, 'web', 'pod-go', 'firmware-worker.js')).read()
    for f in ('tools/hxfx_jobs.py', 'tools/jobsfx/code.bin', 'tools/jobsfx/code.json'):
        assert '"%s"' % f in js and os.path.exists(os.path.join(ROOT, f)), f
    for text in (js[js.index('async function buildHxfx'):], open(os.path.join(ROOT, 'build.py')).read()):
        assert text.rindex('tools/hxfx_snap6.py"') < text.index('"tools/hxfx_vu.py", image') < text.index('"tools/hxfx_jobs.py"') < text.index('"tools/l6ia_verify.py"')      # last
    for b in builds.all_for('hxfx'):
        if b.get('variant') == 'tag2' and 'extras' not in b['features'] and 'vu' not in b['features']:
            assert b['before_mend_md5'] != b['md5']
