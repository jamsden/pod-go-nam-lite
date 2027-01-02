# HXtra support in HX-Companion

Status: decisions agreed 2027-01-01. Phase 0 is done. Phase 1 is built, and all six snapshots show and switch on a real HX Stomp.
Phase 2 (look-only on the pedal) is under way. The first step of Phase 4, knobs and block on/off, works in all six
snapshots of a real HX Stomp, and so do renaming them and saving.

| Document | Read it for |
|---|---|
| [hxtra-design.md](hxtra-design.md) | What we are building, how it works, the risks, and the decisions |
| [hxtra-plan.md](hxtra-plan.md) | The order of work, and what must be true before each phase ends |

Based on HX-Companion 1.1.1 (`4ab06a5`) and HXtra `next` (`fe9f0a7`, 31 December 2026). `next` is not released and is
still changing, so check the facts marked with a command or address again when v2.0.0 is out.

## Try it on an HX Stomp

Unless you turn on [editing](#5-editing-experimental), the app is **look-only** with an HX Stomp: it can't edit or save to it. Clicking a preset or snapshot in the app does
switch the pedal, and that drops unsaved edits there.

### 1. Back up

- **Everything:** in HX Edit, choose **File > Create Backup...**. This includes IRs and global settings, but only snapshots
  1-3 of each preset.
- **Presets with snapshots 4-6:** use `tools/read-stomp.py`, which only reads from the pedal. It needs a checkout of HXtra
  and a new folder for the output, and doesn't copy IRs or global settings. Quit HX Edit and HX-Companion, then run this
  in `apps/hx-companion`:

```sh
pip install pyusb msgpack libusb-package
python3 tools/read-stomp.py <new folder> --hxtra <HXtra checkout>
```

### 2. Install the firmware

You need an HXtra `.hxf` (see [HXtra build options](#hxtra-build-options)) and the stock 3.80.0 `.hxf`, in case you have to
go back. HXtra is unofficial, and builds of `next` are unreleased: install them at your own risk.

1. Quit HX Edit and HX-Companion.
2. Open Line 6 Updater, sign in and select the HX Stomp.
3. Click **Choose File** and pick the HXtra `.hxf`.
4. Don't disconnect the power or USB until it finishes.

HXtra says installing doesn't erase presets.

**If the pedal stops at the startup screen:** hold **Page Right** while powering on, then install the stock `.hxf` with
Line 6 Updater. See [HXtra's recovery steps](https://wisemandenny.github.io/hxtra/web/#recovery).

### 3. Make a test preset

1. Copy a preset to an empty slot on the pedal.
2. In Snapshot footswitch mode, hold **FS2** for a second to reach snapshots 4-6. Holding **FS1** goes back to 1-3.
3. Select snapshot 4, change something obvious, such as turning a block off, and save.

### 4. Run the app

You need Node.js. In `apps/hx-companion`:

```sh
npm ci                        # the first time only
COMPANION_STOMP=1 npm start
```

`COMPANION_STOMP=1` lets the app connect to an HX Stomp or HX Stomp XL, and to nothing else. Released copies of
HX-Companion don't have the HXtra changes.

1. Quit HX Edit and Line 6 Updater, then click **Connect** in the app.
2. Click the test preset. Check that snapshots 4-6 appear and that snapshot 4 shows your change.
3. Check a NAM preset, and one with a compressor: its added meter knobs should have names.

4. Switch among all six snapshots, on the pedal and in the app: each should follow the other within about two seconds.

Snapshots 4-6 are shown **as last saved**, because HXtra doesn't send their unsaved changes. New ones appear once the preset
is saved on the pedal. This needs an HXtra build that answers command `0x65` (`next`; v1.2.1 doesn't). Switching
among all six was tried on a real HX Stomp on 2027-01-01. The app's demo has one too: **HX Stomp with HXtra**.

### 5. Editing (experimental)

To see it without a pedal: start the app with `npm start`, click **Demo** and pick **HX Stomp with HXtra**.

Tried on a real HX Stomp on 2027-01-01, with two presets. Back up first, and use a copy of a preset:

```sh
COMPANION_STOMP=1 COMPANION_STOMP_EDIT=1 npm start
```

- All six snapshots always show, whether or not the preset has 4–6 yet. HXtra makes them the first time you go to one, from the app
  or from a footswitch: 4, 5 and 6 start as copies of 1, 2 and 3.
- You can change knobs and turn blocks on or off in the snapshot that is playing. You hear it straight away.
- Right-click a snapshot to rename or recolor it. Naming one of 4–6 before they exist makes the pedal go to it.
- **Footswitches**: type a label on FS1–FS5, or choose a block's footswitch on its card. **Hold: FS6–10** shows what holding a
  footswitch does. Choose a block's **Hold** footswitch on its card, while snapshot 1, 2 or 3 plays. You can change a knob that is on
  FS6–FS10 from the label under the knob, but not put a new one there yet. You can name FS6–FS10 once something is on them. The preset
  has no place for those names, so the app keeps them on your computer: they don't show on the pedal or on another computer. They go
  along when you save to another slot, and are in a preset you save as a file. A preset renamed on the pedal or in HX Edit loses them.
- **Save to device** has the pedal save what it is playing, with all its snapshots. The app first keeps a copy of what was in the
  slot, and reads the slot back afterwards. You can also save on the pedal, or load the preset again to drop your changes.
- Anything else, such as adding a block, isn't sent: the app puts the preset back as it was.
- After a switch of snapshot the pedal can count the preset as changed, so the app may ask before it loads another.
- It needs an HXtra build that answers command `0x65`. Otherwise the app stays look-only.

## HXtra build options

What an HXtra build can contain, from HXtra's source at `fe9f0a7`. HXtra's
[feature guide](https://wisemandenny.github.io/hxtra/web/features.html) has every setting and demos. That guide and the
public setup page follow HXtra's latest release, so they can differ from this list.

There are two ways to build:

- **Setup page** (in the browser): builds every feature under "Always included", and lets you choose the DSP features and
  Real Block Names.
- **Command line** (`build.py`): builds only what you switch on, for example `HX_GR=1 HX_BPM=1 python3 build.py <stock .hxf>`.
  With no switches you get NAM A2 Lite, the boot screen and the fixes.

"XL" says whether the option also exists for the HX Stomp XL. On the XL the setup page includes every supported feature
and 2 NAM blocks, and Real Block Names is the only choice.

### DSP features (your choice)

These share the DSP memory that NAM leaves free, so not all of them fit together. Sizes are in words of that memory.

| Option | What it does | Switch | Setup page default | XL | Size |
|---|---|---|---|---|---|
| NAM A2 Lite | Plays Neural Amp Modeler captures; the number is how many blocks can play at once | `HX_NAM_SLOTS=2`, `1` or `0` (`3`: command line only) | 2 | Yes | See below |
| Gain Reduction Meter | Shows how hard a compressor is working; adds three Mtr knobs to six compressors | `HX_GR` | On | Yes | 732 |
| USB & Send Routing | Sends path A to the computer or the Send jacks, instead of or as well as Main | `HX_USB_MONITOR` | On | Yes | 375 |
| FX Loop Noise Gate | Adds Gate, Threshold and Decay to the FX Loop and Return blocks | `HX_FX_GATE` | On | Yes | 339 |
| Noise Gate Input Sidechain | Lets a Noise Gate follow the clean guitar input (experimental) | `HX_GATE_SC` | On | Yes | 249 |
| Metronome | A click block in time with the tempo | `HX_CLICK` | On | Yes | 213 |
| MIDI Block and Phones Block | A block that sends a MIDI message as it turns on or off, and one that feeds only the headphones. One box on the setup page | `HX_MIDI_BLOCK`, `HX_PHONES_BLOCK` | Off | No | 45 + 570 |
| DI Blend | Mixes the clean input under the processed sound, from a knob on the Output block | `HX_DI_BLEND` | Off | No | 306 |
| Distortion Mix | Adds Frequency, Mode and Mix to the mono distortions | `HX_DIST_XOVER` | Off | No | 147 |
| Hold Sustain | A block that freezes the sound you just played | `HX_HOLD_SUSTAIN` | Off | No | 6441 |

**What fits on the HX Stomp.** I/O Meters and Overload Guard are always in a setup page build and take 498 words.

| NAM blocks | Words left for your choices | What you can have |
|---|---|---|
| 2 | 2030 | The five defaults (1908). To add DI Blend or Distortion Mix, drop any one default. To add the MIDI and Phones blocks, drop the Gain Reduction Meter |
| 1 | 6792 | The five defaults plus Distortion Mix, and either DI Blend or the MIDI and Phones blocks. Hold Sustain fits with only one small option beside it: Metronome, FX Loop Noise Gate, Input Sidechain, DI Blend or Distortion Mix |
| 0 | 13741 | Everything |

The DSP's startup data has a size limit too, and the table allows for it. A build that doesn't fit stops with a message.

Some options also use DSP in a preset: about 1% for each mono distortion with Distortion Mix, 0.2% (mono) or 0.4% (stereo)
for each FX Loop or Return block with its gate, and 0.1% or 0.2% for each Noise Gate with Input Sidechain. With Distortion
Mix, factory presets 13B, 18A and 29C no longer fit and open empty.

### Always included by the setup page

The switches are only needed on the command line.

| Option | What it does | Switch | XL |
|---|---|---|---|
| **Presets and blocks** | | | |
| More Blocks | Up to 16 blocks in a preset, in parallel, in series or with a tail | `HX_MORE_BLOCKS` | No |
| More Snapshots | 6 snapshots on the HX Stomp, 8 on the XL | `HX_MORE_SNAPSHOTS` | Yes |
| **Footswitches** | | | |
| Long Press and Virtual Footswitches | A second job for a held switch, and five extra switches, FS6 to FS10 | `HX_LONG_PRESS` | Yes |
| Footswitch View | A screen that shows the switches and their blocks | `HX_FOOTSWITCH_VIEW` | No |
| Lit Snapshot Switches | A switch that steps through snapshots lights for the one playing | `HX_CC_SNAP_LIT` | Yes |
| Tap Command | A switch that taps the tempo only in the presets you choose | `HX_CC_TAP` | Yes |
| Looper | Clears a stopped loop silently; a double press stops more reliably | `HX_LOOPER` | Yes |
| TAP LED Color | The colour of the TAP ring, or no blinking | `HX_TAP_COLOR` | Yes |
| Preset Mode LED Color | A footswitch colour for each preset | `HX_PRESET_COLOR` | Yes |
| **Screen** | | | |
| DSP Usage Display | Each block's share of the DSP, and the total | `HX_DSP_METER` | Yes |
| Overload Guard | A warning when a preset goes past 100% DSP | `HX_OVERLOAD_GUARD` | Yes |
| I/O Meters | Input and output levels | `HX_IO_METER` | No |
| EXP Display | Expression pedal positions on the Home screen | `HX_EXP_DISPLAY` | No |
| BPM Display | The tempo and a beat dot on the Home screen | `HX_BPM` | Yes |
| Breathing Line | Animates the line across the screen | `HX_BREATHING_LINE` | Yes |
| Label Color | A colour for the names of HXtra's own settings and knobs | `HX_LABEL_COLOR` | Yes |
| **Tuner and output** | | | |
| Extra tuner settings | Opens with a press of TAP, locks its settings, shows sharps or flats | `HX_TUNER` | Yes |
| Volume Off | Lets you disable the VOLUME knob, with outputs at unity | `HX_VOLUME_OFF` | Yes |

### Other options

| Option | What it does | Switch | Setup page | XL |
|---|---|---|---|---|
| Real Block Names | Names blocks after the gear they are based on. Presets are not affected | `HX_REAL_NAMES` | Off by default | Yes |
| Boot screen | Your own startup picture and a line of text (up to 23 characters) | `--splash`, `--splash-fit`, `--splash-text`, `--splash-glyph` | HXtra's boot screen always included | Yes |
| Editor Extras | Lets an app such as HX-Companion set HXtra's own settings | `HX_EDITOR_EXTRAS` | Not offered | No |
| USB Input | Lets a computer press the pedal's controls (for developers) | `HX_USB_INPUT` | Not offered | Yes |
| Screen Mirror | Shows the pedal's screen on a computer (for developers) | `HX_SCREEN_MIRROR` | Not offered | Yes |

Every build also has HXtra's fixes, which have no switch: for example, for a key queue that could freeze the pedal, for
presets saved one byte short, and for added knobs losing their values when HX Edit moves a block.

### Before you change builds

A preset that uses a block or knob your new build leaves out may open with no blocks. Don't save it in that state: you
would overwrite the original. Back up your presets first, and go back to a build that has the option to recover them.
