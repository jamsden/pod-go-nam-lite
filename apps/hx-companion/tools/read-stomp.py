#!/usr/bin/env python3
"""Copy every stored preset of an HX Stomp to this computer, as .hxpreset files HX-Companion opens. It only reads.

usage: python3 tools/read-stomp.py OUT_FOLDER --hxtra PATH_TO_HXTRA_CHECKOUT [--first N]

Quit HX Edit and HX-Companion first, and don't save on the pedal while it runs. Presets are read from their slots (librarian 0x04), not
loaded: what plays, and unsaved changes, stay. Snapshots 4-6 of HXtra are in the files, unlike in HX Edit's backups.
It uses HXtra's USB client (tools/hx_ctl.py there; needs pyusb, msgpack and libusb) and lets three requests out, all of them reads.
IRs and the global settings are not copied.
"""
import argparse, datetime, hashlib, json, os, re, sys, time

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('out'); ap.add_argument('--hxtra', required=True); ap.add_argument('--first', type=int)
a = ap.parse_args()
sys.path.insert(0, os.path.join(a.hxtra, 'tools'))
try:                                                     # libusb from pip, when the system has none
    import libusb_package, usb.core
    _find = usb.core.find
    usb.core.find = lambda *x, **k: _find(*x, **dict({'backend': libusb_package.get_libusb1_backend()}, **k))
except ImportError:
    pass
import msgpack
import hx_ctl, hx_dfu_reboot as hxu

READS = {(6, 0x17), (2, 0x01), (2, 0x04)}                # (service, command): current preset, preset names, a stored preset


class ReadOnly(hx_ctl.Channel):
    def request(self, cmd, params=None, **k):
        if (self.svc, cmd) not in READS:
            raise SystemExit('refused: command 0x%02x is not one of the reads' % cmd)
        return super().request(cmd, params, **k)


if os.path.exists(a.out) and os.listdir(a.out):
    raise SystemExit('%s is not empty: give a new folder' % a.out)
link = hxu.UsbLink(0x4246, 3000, False)
chans = []
try:
    with hx_ctl._Quiet(False):
        link.purge(0.5)
    ed = ReadOnly(link, **hx_ctl.EDITOR); chans.append(ed)
    lib = ReadOnly(link, **hx_ctl.LIBRARIAN); chans.append(lib)
    cur = ed.request(0x17); sl = cur[0x6b]
    print('connected; setlist %d, on preset %d "%s"' % (sl, cur[0x6c], hx_ctl.clean_name(cur[0x6d])))
    names = hx_ctl.preset_names(lib.request(0x01, {0x6b: sl}, timeout=8)) or []
    if not names:
        raise SystemExit('the pedal gave no preset list')
    time.sleep(1.5)                                      # a slot read right after a save may be damaged (seen on a POD Go)
    os.makedirs(a.out, exist_ok=True)
    now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'); index = []
    for slot, name in names[:a.first]:
        blob = lib.request(0x04, {0x6b: sl, 0x6c: slot, 0x65: 2}, timeout=8)
        where = '%02d%s' % (slot // 3 + 1, 'ABC'[slot % 3]); row = {'slot': slot, 'where': where, 'name': name}
        if blob is None:
            row['empty'] = True
        elif not isinstance(blob, bytes) or not blob.startswith(b'\xa9l6-helix'):
            raise SystemExit('slot %s: not a preset: %r' % (where, blob[:20] if isinstance(blob, bytes) else blob))
        else:
            f = '%s %s.hxpreset' % (where, re.sub(r'[\\/:*?"<>|\x00-\x1f]', '_', name or 'Preset'))
            with open(os.path.join(a.out, f), 'xb') as h:
                h.write(msgpack.packb({'format': 'hx-preset', 'version': 1, 'device': 'helix', 'name': name or 'Preset', 'saved': now, 'blob': blob}))
            row.update(file=f, bytes=len(blob), md5=hashlib.md5(blob).hexdigest())
        index.append(row)
    with open(os.path.join(a.out, 'index.json'), 'x') as h:
        json.dump({'read': now, 'setlist': sl, 'presets': index}, h, indent=1)
    end = ed.request(0x17)
    print('read %d slots, %d with a preset; the pedal is still on preset %d%s' % (len(index), sum('file' in r for r in index), end[0x6c],
          '' if end == cur else ' (its state changed meanwhile: %r -> %r)' % (cur, end)))
finally:
    for c in reversed(chans):
        c.close()
    link.close()
