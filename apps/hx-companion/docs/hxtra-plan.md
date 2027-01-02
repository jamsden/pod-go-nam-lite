# Plan: HXtra support in HX-Companion

Draft for review, 2027-01-01. Reasons and terms are in [hxtra-design.md](hxtra-design.md).

| Phase | Result | Pedal needed | Size | Waits for |
|---|---|---|---|---|
| 0 | App runs from source, with tests | No | S | Done |
| 1 | HXtra presets open correctly from a file | No, but sample presets help | M | A real preset |
| 2 | Look-only on a real Stomp | **Yes** | M | 1, D1–D3 |
| 3 | Firmware requests F1–F3 | Yes | M | D4, HXtra's author |
| 4 | Editing | **Yes** | L | 2 |
| 5 | Settings page, footswitches, Tap command | Yes | L | 4; F1 and F3 for settings |

Phase 3 can run beside the others: editing does not wait for it (decided 2027-01-01). After Phase 2 there is something useful even if
the rest never happens.

## Phase 0: setup (done 2027-01-01)

- [x] Node.js 26.15.1 installed with Homebrew; `npm ci` and `npm start` work.
- [x] `npm test` uses Node's built-in test runner; upstream's tests are not published.
- [x] Ignored `test/private/` for your own presets (`.hxpreset` or `.podgopreset`); any put there are tested too.
- [x] Baseline tests (`test/roundtrip.test.js`): the app's empty preset for each pedal and its three templates open and save byte
      for byte the same.

`npm start` uses the installed app's data folder. To keep them apart: `npm start -- --user-data-dir=/some/other/folder`.

**Done when** tests pass and demo mode shows a Stomp. Both seen.

## Phase 1: read HXtra presets, offline (built 2027-01-01; values in 4–6 still to check)

- [x] `web/hxtra.js`: parse and build sections `0x64` and `0x65`; refuse wrong lengths and unknown versions.
- [x] `web/preset.js`: show 4–6 as snapshots, leaving the original bytes untouched on save.
- [x] `web/hxtra.js`: table of added models and knobs, with positions, taken from HXtra's source.
- [x] `web/app.js`: names, labels and the HXtra pill; "My Stomp's firmware" setting.
- [x] More Blocks presets: detect and show the banner.
- [x] `asLoaded`: accept `0x64` and `0x65`.
- [x] Explain the 11 or 13 footswitch rows: 3.80 writes 11, older firmware wrote 13 (see the design).
- [x] Open a preset with snapshots 4–6 from a real Stomp: shown and switched live, 2027-01-01. Values checked
      too, with a knob set differently in snapshot 5.

**Tests:** made-up presets with and without each section, cut short, and with an unknown version; every added model and knob;
unchanged save is byte-identical; other pedals' presets unaffected.

**Done when** a preset saved on your Stomp with six snapshots shows the right names, blocks and knob values.

## Phase 2: look-only on the pedal

- [x] Before any firmware change, read every stored preset from the Stomp: done 2027-01-01 on v1.2.1 with `tools/read-stomp.py`,
      126 presets, read twice with the same result. None has snapshots 4–6. To test the app with them: `HX_PRESETS=folder npm test`.
- [x] Gate: allow `0x04`, and `0x65` **only** with no parameters or exactly `{0x5c: n}`. Test that renames, colours and every
      write are still refused.
- [x] Detect HXtra; treat refusal as unknown and keep the connection.
- [x] Ask for the live bank before reading the edit buffer. Also ask every 1.5 seconds, as a change of bank may not be announced.
- [ ] Add **Read live**. Not built, and only look-only mode would use it: with editing on, the snapshot playing is read block by block.
- [x] Switch among six snapshots. Since 2027-01-01 4–6 always show; only picking one creates them, not looking.
- [x] Extend the pretend pedal in `web/demo.js` with an HXtra Stomp.

**Firmware for the trial:** HXtra `next`. Running it from RAM needs Line 6's stock 3.80.0 installed, so if HXtra is installed on
your pedal now, that means putting stock back first. The alternative is to install a `next` build. Your choice, after a backup
with HX Edit.

**Trial on your Stomp:**

1. Back up with HX Edit, then quit it.
2. Compare six presets: names, blocks, knobs, path B.
3. Step through all six snapshots from the pedal and from the app.
4. With 4–6 playing, listen: no blip until **Read live** is pressed.
5. Repeat the connection on v1.2.1 or stock: it must say unknown, and stay look-only.
6. Make another HX Edit backup; the presets must be unchanged.

**Done when** all six pass. Presets with 4–6 also need a check on the pedal itself, because HX Edit backups do not contain them.

## Phase 3: firmware requests

- [ ] Agree F1–F3 with HXtra's author before writing code; `next` takes pull requests.
- [ ] Build on `companion-support`, with emulator tests, and try each from RAM.
- [ ] Update HXtra's notes with what was seen on the pedal.

**Done when** each request is merged, or declined and the design's fallback is accepted.

## Phase 4: editing

Uses what HXtra `next` has today. What the connected firmware allows is decided in one place, `can()` in `web/hxtra.js`, so if
HXtra gains F1–F3 that is where the app learns of it. Each step is proven on **one spare preset** before the next begins.

- [x] 4a. Single knobs and block on/off in all six snapshots, not saved. Built 2027-01-01. Works in all six
      snapshots of a real HX Stomp. Off unless started with `COMPANION_STOMP_EDIT=1`.
      Checked on the pedal:
  - [x] knobs (`0x1e`) and block on/off (`0x29`) work, and the preset read back has the footswitch light following its block
  - [x] reading single blocks (`0x2d`) works in 1–3
  - [x] reading single blocks shows unsaved changes in 4–6 (whether it can be heard was not listened for)
  - [x] a preset with unused snapshots (most have some) behaves the same
  - [x] changes in 4–6 stay in that snapshot after a save; 1–3 are unchanged
- [x] 4b. Renames and colours of snapshots, with HXtra's own `0x65`. Built 2027-01-01. Both work on a real HX Stomp. All six
      snapshots now show in every preset (asked for by the user), so picking 4–6 makes them, as the footswitch does.
- [x] 4c. Save, with the copy, the read-back and the comparison. Built 2027-01-01 with the pedal's own save (`0x46`), so no preset is
      written back to it. Works on a real HX Stomp: in the same slot with all six, and to another slot with a preset that had only 1–3.
- [ ] Tell HX-Companion's author about 4a–4c before proposing them, so work isn't done twice.
- [ ] 4d. Whole-preset writes: add, remove and move blocks. All six snapshots must change together, because they refer to blocks by
      position. Start from the stored preset, and only when the pedal has no unsaved changes. A preset
      sent whole (`0x15`) came back with its unused snapshots 2 and 3 marked used (seen 2027-01-01).
- [ ] 4e. Whole-pedal backup and restore, including 4–6: turn on stored reads for the Stomp (`quickRead`), with no silent fallback.

**Must pass before 4c is on by default:**

- [x] 50 saves in a row on the spare preset, with sections `0x64` and `0x65` identical each time
  (the live-bank mark aside; the pedal first brings an assigned knob that is outside its range back into it, in the snapshot playing, 1–3 too)
- [ ] a pulled USB cable during a save leaves a usable copy
- [ ] v1.2.1 and stock are refused

## Phase 5: extras

- [ ] HXtra settings page.
- [x] FS6–FS10 by name (they are MIDI CC 20–24): the footswitch panel switches between FS1–5 and Hold: FS6–10. Built 2027-01-01.
  Checked on a real HX Stomp with a preset that uses FS6–FS8. Which footswitch a hold presses, and what FS6–FS10 do, are settings
  on the pedal the app can't read, so it shows HXtra's defaults.
- [x] Assigning blocks and knobs to FS6–FS10, and what is on FS1–FS5 and their labels. Built 2027-01-01. Goes as a whole preset (`0x15`) with
  4–6 in it, only while 1–3 play, read back and compared, and put back if it differs. Checked on a real HX Stomp with and without
  snapshots 4–6: kept by a save, 4–6 unchanged, undo works.
- [ ] A new design for putting knobs on footswitches. One footswitch can work many knobs, which don't fit on its tile. Two views:
  for a knob, which footswitch, snapshots or MIDI CC change it; for a footswitch, which knobs it changes. Until then the FS6–FS10
  tiles look like FS1–FS5's and only show what is there. `setMidiParam` can already put a knob on one.
- [x] Text fields for the names of FS6–FS10. Built 2027-01-01. Kept on the computer, by slot and preset name, and in saved preset files.
- [ ] Labels for FS6–FS10 on the pedal. Neither the preset nor the firmware has a place for them: a MIDI assignment holds no text, and the
  footswitch table ends at FS5. It needs a section of HXtra's own in the preset, as `0x65` is for the LED colour.
- [ ] Preset LED colour.
- [ ] Drawing serial presets properly.
- [ ] Command Center with Tap. The app has no Command Center now, so this may deserve its own design.

## Answered 2027-01-01

D1–D5 agreed. The Stomp has HXtra v1.2.1 (18 November 2026) installed. Its presets are backed up; `next` is to be
installed, and a preset with snapshots 4–6 saved on it.
