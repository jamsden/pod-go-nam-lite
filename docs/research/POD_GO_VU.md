# VU meters on the POD Go 2.50 (`podgo/vu.py`)

HX-Companion can show the POD Go's output level and a compressor's gain reduction. The sound processor already works these
out for the POD Go's own use; stock firmware has no USB command that hands them over. This option adds one.

## What changes
- **Entry 0:** 1,236 bytes after the application's code segment, reached from two calls: `0x28c85d1a` (registers the USB
  commands) and `0x28cd3bb0` (after the tuner starts: subscribes to the output block's two meters).
- **Entry 4:** the time between two meter values. Output meters 1000 ms -> 50 ms (4 values, in blob 1, which holds the
  output block that really runs; blob 619 is never loaded). Compressors 100 ms -> 50 ms (12 values in 10 blobs).
- **Entry 0, the link timer:** the main processor answers the sound processor on a 200 ms timer (thread `0x28c72918`) when it has
  nothing else to send. Meter values then queue up: on a quiet link a change reached the computer after 5.3 s. The timer is now
  20 ms (both its sleep and the time it tells the link, so the link's time-outs keep their length). Measured on a POD Go Wireless,
  2026-12-28: 20 values a second, a change seen after 69-92 ms, the bars 11-54 ms after a hit.
- Nothing in the sound path, the presets or the storage code.

## The two commands (editor service, read only)
| Command | Parameters | Answer |
|---|---|---|
| `0x13` | none | `[state, count L, count R, L, R, highest L, highest R, GR count, GR 1, GR 2, GR 3, block]`, in dB. "Highest" starts again with each request. State 0 is working, -1000 not started, -1001 nobody listening |
| `0x1d` | `{0x62: block 1-10, or 0}` | how many gain-reduction meters that block has; `0x13` then carries their values |

Stock firmware refuses both, and HX-Companion then shows no meter.

## The code
`podgo/vu/vu.s`, committed assembled (`vu_code.bin`, linked at address 0) because the setup page has no assembler. Where it
goes depends on the other options, so `vu_syms.json` lists the seven words that hold an address and `vu.py` moves them.
After a change: `python3 podgo/vu.py --update-code` (arm-none-eabi binutils), then new pins in `builds.json`.
