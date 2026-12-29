# The HX Effects 3.80.0's message jobs (`tools/hxfx_jobs.py`, every build)

The same two faults as in the [POD Go](POD_GO_MESSAGE_JOBS.md). The main processor sends its USB messages through a list of 60 jobs at
`0x28185990` and a shared message memory. Found by reading the stock firmware:

- **A lost job:** when there is no memory for a message, `0x280d8134` (notifications), `0x280c67c8` (late replies), `0x280bbe8c` (the
  pedal's own events) and `0x280d8704` (sent messages) don't give their job back.
- **A write to address 0:** with all 60 taken, `0x280d63d4` copies its 72-byte template to address 0 and the late reply goes on with job 0.

The link's timer (`0x280e3830`) also waits 200 ms, which on the POD Go made level readings run seconds late.

## The change
152 bytes, last in the `0x29000000` segment. Five calls go through them: a job without memory is given back, and no job means no message,
an error the callers already handle. The timer waits 20 ms. The feature tag doesn't change.

## Checked
- In an emulator, all four builds: 200 messages with the memory full leave 5 jobs taken (stock: all 60), and address 0 is never written.
- Each build is its earlier pinned file plus this change and nothing else.
- On an HX Effects (2026-12-29): the build with every option ran 20 minutes of snapshots, whole presets, loads and
  reconnects, no fault. All stored presets were the same afterwards.
- **Not proven:** that this fault ever crashed an HX Effects. Only the build with every option (`HXE380_NAM-AMP-PRE-CAB-6SNAP-VU.hxf`) has been installed.
