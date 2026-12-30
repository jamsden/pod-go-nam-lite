# HX-Companion source

This is the source of HX-Companion 1.1.1 for Mac and Windows, as released in
[hx-companion-v1.1.1](https://github.com/tavishrox/pod-go-nam-lite/releases/tag/hx-companion-v1.1.1).

## Run it

You need Node.js, and POD Go Edit or HX Edit installed for the block names. Quit Line 6's editor first: only one app can use the pedal at a time.

    npm ci
    npm start

## Build an installer

    npm run dist:mac
    npm run dist:win

The builds aren't signed.

## What is where

- `main.js`, `preload.js`: the desktop app. `backup.js`, `update.js`, `t3k.js`: backups, the update check and TONE3000.
- `web/`: the editor. `web/podgo-usb.js` talks to the pedal.
- `templates/`: the NAM starter presets.
- `tools/`: small scripts used while making the app.

## What isn't here

- The app's TONE3000 client ID. To use TONE3000 in your own build, get your own ID and put it in `t3k-client.json`, in the form shown in `t3k-client.example.json`.
- The tests, which need presets read from our own pedals.
- Line 6's firmware and model files. The app reads block names from your own copy of POD Go Edit or HX Edit.

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
