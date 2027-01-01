# Design: HXtra support in HX-Companion

Draft for review, 2027-01-01.

## Goal

Connect HX-Companion to an HX Stomp running [HXtra](https://github.com/wisemandenny/hxtra), show everything in the preset
correctly, and later edit it, **without ever losing data that HXtra keeps and Line 6's firmware does not**.

Not goals for now: the HX Stomp XL, installing firmware from the app, and replacing the DSP or screen features of HXtra.

## Decisions

All agreed as recommended on 2027-01-01. For D2, that means `next` and v2.0.0.

| # | Question | Decision | Why |
|---|---|---|---|
| D1 | Which pedal first? | HX Stomp only; the XL stays look-only | The XL has 4 + 4 snapshots in a different layout, and HXtra's USB snapshot and settings commands are Stomp only |
| D2 | Which HXtra versions may the app write to? | Only builds that answer command `0x65` (`next`, and v2.0.0 if it ships with it) | v1.2.1 can lose snapshots 4–6 on a whole-preset write, and looks like stock over USB |
| D3 | Where does the Stomp mode live? | Keep the existing separate Stomp mode until writing is proven, then merge it into the normal app | Its own data folder and command gate already protect the other pedals |
| D4 | Contribute to both projects, or keep a fork? | Aim to contribute; ask both authors before Phase 3 | The firmware requests need HXtra's author, and a fork must follow two fast-moving projects |
| D5 | Store test presets in the repo? | No: keep yours in an ignored folder, commit only made-up ones | Presets read from a pedal may hold personal or Line 6 content |

## What exists today

**HX-Companion** reads Stomp presets (20 grid positions, 3 snapshots) and has a look-only Stomp mode, started with
`COMPANION_STOMP=1`. In that mode every message passes one gate, `Channel.writeMsg` in `web/podgo-usb.js`, which lets out
only the commands in `LOOK`. Its device table marks the Stomp `untested`. The codec keeps sections it
does not know, so a preset opened and saved unchanged keeps HXtra's data.

**HXtra `next`** already provides:

| Command | What it does | Status in HXtra's notes |
|---|---|---|
| `0x65` no parameters | Whether 4–6 exist, which bank is live, current snapshot 0–5, six names, six colours | Checked offline; the base command is noted as not yet run on a pedal |
| `0x65` `{0x5c: n}` | Select snapshot n (0–5), then the same reply. Selecting 4–6 **creates** them if missing | as above |
| `0x65` with `0x6d` / `0x5d` | Rename / set colour | Colours run on a Stomp from RAM |
| `0x15` write the edit buffer | Keeps 4–6 when the data sent has none of HXtra's keys | Checked on a Stomp |
| `0x04` (librarian) read a stored preset | Includes HXtra's keys | Used on a Stomp |
| `0x18` / `0x19` get / set a global setting | Set works for HXtra settings only in `HX_EDITOR_EXTRAS` builds, which the setup page does not make | Offline only |
| `0x36` status | Says `0x19` takes HXtra settings; same builds only | Offline only |

HXtra adds two sections to a stored preset:

- **`0x64`**, snapshots 4–6: `"HX6B"`, version 1, 3 spare bytes (the first says whether 4–6 were live when saved), then three
  raw records of `0x260` bytes.
- **`0x65`**, the preset's LED colour: `"HXPC"` and one byte. (Same number as the USB command, but unrelated.)

## Design

### 1. Detecting HXtra

On connecting to a Stomp, after the normal reads, send `0x65` with no parameters.

| Result | The app treats it as |
|---|---|
| A well-formed reply | HXtra with six snapshots, and safe for whole-preset writes. The write fix was merged before this command |
| Refused (stock answers error −45) | **Unknown**: stock, NAM-only, HXtra v1.2.1 or older, or HXtra built without More Snapshots |

*Unknown* stays look-only. A stored preset with section `0x64` or `0x65` shows that HXtra wrote it, not that the pedal still
runs it.

NAM cannot be detected safely: it takes the ID of Xenomorph Fuzz Mono (555) with the same number of knobs. So Settings gets
**"My Stomp's firmware: Automatic / Line 6 / NAM A2 Lite / HXtra"**. Automatic assumes NAM only when HXtra was detected. This
choice affects names and labels only. It never unlocks writing.

### 2. Snapshots 4–6

They become the fourth to sixth entries of the preset's snapshot list, as the app already does for the HX Effects
(`unfoldSix` and `folded` in `web/preset.js`). Stomp code is separate, because the container and record differ.

| Field | HX Stomp record (`0x260`) | HX Effects record (`0x26c`) |
|---|---|---|
| Block on/off | `0x00`, 20 bytes | `0x00`, 22 bytes |
| Controller rows, 7 bytes each | `0x28` (64) | `0x2c` (64) |
| Footswitch rows, 9 bytes each | `0x1e8` | `0x1ec` (12) |
| Used / renamed | `0x24b` / `0x24c` | `0x258` / `0x259` |
| Tempo | `0x250` | `0x25c` |
| Colour | `0x254` | `0x260` |
| Name, 11 bytes | `0x255` | `0x261` |

**11 footswitch rows, settled 2027-01-01:** firmware 3.80 writes 11 rows, as the record holds. In 126 presets read from a real
Stomp, those saved by 3.80 itself had 11 (10 of 11), and those from older firmware had 13, with the last two never in use. The pedal
loads both kinds. We still cut to 11 before sending: the part of its reader we read shows no limit on the number of rows.

In a preset **file**, 4–6 can therefore be edited like the others. Only the fields that changed are written over the original
bytes. On the pedal they are edited one setting at a time while they play (section 6).

Where the values come from:

| Situation | Source | Shown as |
|---|---|---|
| Names, colours, which is playing | `0x65`, live | Live |
| Values in 4–6 not yet played since connecting | Stored preset, `0x04`. After that the app keeps what it last saw or changed in each | "As last saved" until then |
| Values in the one of 4–6 that is playing, when editing is on | Each block asked with `0x2d`, laid over the stored preset | Live |
| Values in 1–3 | Edit buffer, `0x16` | Live |

Unsaved changes in a snapshot of 4–6 that is not playing cannot be read today. The app must say so and not show saved values as live.

### 3. Reading without disturbing the sound

On HXtra, `0x16` while 4–6 are playing switches briefly to 1–3 and back. It can be heard, and with Snapshot Edits on *Discard*
it can undo unsaved bypass changes. HX-Companion reads the edit buffer often. So on a detected HXtra:

1. Ask `0x65` which bank is live before any `0x16`.
2. Bank 1–3 live: read as now.
3. Bank 4–6 live: show the stored preset, marked "as last saved", with a **Read live** button that explains the side effect.

The check and the read are two requests, so a footswitch press between them can still cause one blip. That is acceptable: it
is rare and loses nothing that is saved.

### 4. Blocks and knobs

One table, `web/hxtra.js`, holds what HXtra adds. `info()` in `web/app.js` consults it before the HX Edit model list.

| Addition | How it is recognised |
|---|---|
| NAM A2 Lite, 555 | The firmware choice above. Same knob order as the HX Effects version |
| Metronome 181, MIDI 380, Phones 381, Hold Sustain 382 | Model ID, when HXtra is detected or chosen |
| Meter knobs on compressors; gate knobs on FX Loop and Return; Input Sidechain on Noise Gate; Frequency, Mode and Mix on distortions | The model has exactly the stock number of values plus the known extras |
| DI Blend on the Output block | The Output's value count |
| Real block names | Display option only; presets do not change |

If a count matches nothing in the table, the app keeps the values, and labels them "Param n". Extra knobs are
**not always last**: on an FX Loop they come before Trails. The table therefore stores positions, not just names.

The table was checked against all 84 models that HXtra changes in a local build of `next` (`fe9f0a7`).

**NAM in Automatic:** HXtra's extra knobs on a stock block count as a sign of HXtra too. In the real presets they were the only one.

**Known gap:** the DSP figure uses HX Edit's costs, so it is too low for presets with HXtra's own blocks or added knobs.

### 5. More Blocks

HXtra can put two blocks in one column and run path B after path A (flags in the routing byte). The app would draw such a preset
as parallel. Until it can draw it properly, it shows the blocks with the banner "Serial preset: shown as two paths", and never
offers whole-preset writes or moves for it.

### 6. Writing, later

| Rule | Reason |
|---|---|
| The gate opens command by command, only after `0x65` has answered in this connection | D2 |
| The gate checks parameters, not just the command number | `0x65` both reads and renames |
| Single knob changes (`0x1e`) and block on/off (`0x29`) come first | They do not rewrite the preset |
| Only the snapshot playing is changed, and the pedal is asked which one that is just before | Going between 1–3 and 4–6 is not announced |
| A change that can't go as single edits is put back in the app (`web/edits.js`) | The app must never show something the pedal does not have, or a later knob could reach the wrong block |
| Before a whole write, read the stored preset and keep a copy on disk | Recovery |
| Send **either none or all** of HXtra's sections | If `0x65` is sent without `0x64`, HXtra takes it that the preset has no snapshots 4–6 |
| Cut a snapshot's footswitch rows to 11 before sending | See section 2 |
| Read back and compare after saving, including `0x64` and `0x65`, at least one second later | On a POD Go, a slot read just after saving came back damaged |
| Any mismatch stops writing for the session and offers the copy | Fail safe |

### 7. Backups

**Trap waiting in the code:** whole-pedal backup is switched off for the Stomp today, so nobody is affected yet. Switched on as
it is, it would leave out 4–6 **without a warning**, for two reasons:

- `quickRead` in `web/live.js` allows stored reads only on the POD Go and HX Effects, so a Stomp backup would load each preset and
  read `0x16`.
- `asLoaded` in `web/podgo-usb.js` accepts only sections 0–7 and 10, so a stored preset with `0x64` or `0x65` would be rejected
  and read the same way.

Both must change first. On HXtra, if a stored read fails, the backup must report that preset, not fall back.

### 8. HXtra's global settings

A later settings page, available only if `0x36` answers. IDs, labels and choices are generated from HXtra's
`tools/setting_ids.py` and feature modules, because choices change between versions. The page needs to know the version, so it
depends on request F1.

## Requests to HXtra

| # | Request | Why | If declined |
|---|---|---|---|
| F1 | A feature list in every build: extend `0x36` with the version and the features built in | Ends the guessing about NAM, knobs and settings | Keep the manual choice and value counts |
| F2 | A read of 4–6 as they are now, without switching banks | All of 4–6 live, not only the one playing | The one playing is read block by block; the others show as last saved |
| F3 | Include `HX_EDITOR_EXTRAS` in setup-page builds | The settings page is useless without it | No settings page |

Phases 1, 2 and 4 need none of these.

## Risks

| Risk | Handling |
|---|---|
| Losing snapshots 4–6 | D2, the write rules, and look-only by default |
| `next` changes before release | Check every format's version byte; unknown version means look-only |
| Stomp protocol differs from what the app assumes | Phase 2 is a look-only trial on your pedal |
| `0x04` read while the pedal is saving | Wait a second after any save seen; whether the Stomp needs this is unknown |
| Conflicts with upstream changes | New code in new files, small hooks in existing ones |

## How sure we are

- **Read in the code:** the app behaviour above, the formats, the gate, and the backup trap.
- **Taken from HXtra's notes:** everything about pedals in the tables. We have not repeated it.
- **Our own check on firmware files:** v1.2.1's edit-buffer read does not go through HXtra's extra sections.
- **Found in the stock firmware by disassembly, then run by us on an HX Stomp:** `0x29`, which takes a block's position and on or off.
  After it the pedal updates the block's footswitch light in the preset by itself. After a knob that a pedal or switch controls, it
  copies the value into the snapshot playing. `web/edits.js` allows for both, or undo would be refused.
- **Run by us on an HX Stomp:** reading presets and showing and switching all six snapshots, and knobs, block on/off and single-block
  reads (`0x2d`) in snapshots 1 and 2. Editing 4–6, names,
  colours and the pedal's own save (`0x46`) were run on two presets.
- **Seen there, and allowed for:** 4–6 are made as copies of 1–3. A change of snapshot is told as knob changes first (`0x1e`), before
  anything says it changed, so the app asks which one plays before it believes one. The controllers (section 4) come in the opposite
  order in the preset as it plays and as saved. Message 22 (a global setting) can come ten times a second with nobody touching it.
