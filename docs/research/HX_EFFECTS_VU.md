# VU meters on the HX Effects 3.80.0 (`tools/hxfx_vu.py`, `build.py --vu`)

The [POD Go's VU meters](POD_GO_VU.md) for the HX Effects, with the same two USB commands (editor service, read only).

## What changes
- **Entry 0:** 1,536 bytes at the end of the `0x29000000` segment, reached from two calls: `0x280d896a` (registers the USB commands) and
  `0x2810d138` (after the tuner starts: subscribes to the output blocks' meters). The feature tag gains bit 64.
- **Entry 4:** the time between two meter values: 1000 ms -> 50 ms for the two outputs (4 values, blob 1), 100 ms -> 50 ms for the
  compressors (22 values, 13 blobs).
- Nothing in the sound path, the presets or the storage code.

The link's 20 ms timer comes with [every build](HX_EFFECTS_MESSAGE_JOBS.md); without it the values reached the computer seconds late.

## The two commands
| Command | Parameters | Answer |
|---|---|---|
| `0x13` | none | state, two counts, then now left and right and highest left and right for the main output and path B, then the gain reduction, in dB. State 0 is working, -1000 not started, -1001 nobody listening |
| `0x1d` | `{0x62: place 1-9 (path A) or 12-20 (path B), or 0}` | how many gain-reduction meters that block has; `0x13` then carries their values |

## The code
`tools/vufx/vufx.s`, committed assembled (`code.bin`) because the setup page has no assembler; `code.json` lists the seven words that hold an
address. After a change: `python3 tools/hxfx_vu.py --update-code`, then new pins in `builds.json`.

## Checked
- The build with every option ticked is byte for byte the test build installed on an HX Effects on 2026-12-29: about 20 values a second, 20
  minutes of stress with no fault, stored presets unchanged.
- All four builds with meters pass the same 95 checks in an emulator, and differ from the build without them only in the places above.
- The owner played that build on 2026-12-29: the meters, the compressor needles and the tuner work.
- **Not done:** the other three haven't been installed.
