# Dry Fire

**Open it: https://sightpicture.github.io**

Dry fire drills as a web app you can install on a phone or run in any browser.
Pick your USPSA class, choose a drill or routine, and press Start. The phone plays the
beeps: a random delay, a start beep, then a double beep at each par.

**[DRILLS.md](DRILLS.md) is the drill list.** The app reads it directly, so to add or change
a drill, edit that file in the same format and publish again. Nothing else needs changing.

## Stages

The Stages tab turns a laptop plugged into a TV or monitor, or a phone shown on a TV, into a USPSA
stage. You walk it with the camera following you, plan your positions, targets and reloads on a map, then shoot
your plan against a par. **New stage** opens a builder for laying out your own, saved on that device.
To add or change a built-in stage, edit `js/stages/stages.js` and run `node --test`,
which checks that every target can be seen from somewhere you can stand.

## What's here

| File | What it does |
|---|---|
| `DRILLS.md` | Every drill, par and routine |
| `index.html`, `style.css` | The page |
| `js/drills.js` | Reads DRILLS.md; par and delay rules |
| `js/timer.js` | Beep timing, scheduled on the audio clock so pars are exact |
| `js/app.js` | Screens, saved pars and settings |
| `js/stages/` | The Stages tab. `stages.js` holds the stages, `classifiers.js` the USPSA classifiers, `targets.js` the rulebook target shapes, `rules.js` the stage format, line of sight, reloads and plan checks, `brief.js` the written stage brief, `cast.js` the steps for showing a phone on a TV, `scene.js` the 3D view, `track.js` the camera, `builder.js` the stage builder, `custom.js` the checks on stages you build, `ui.js` the other screens |
| `stages.css` | Styles for the Stages tab |
| `vendor/` | Libraries for the Stages tab, downloaded only when used |
| `tests/` | Checks for the stage rules and layouts: `node --test` |
| `sw.js`, `manifest.webmanifest`, `icons/` | Install to home screen and offline use |
| `tools/serve.ps1` | Local test server: `powershell -File tools\serve.ps1`, then open http://localhost:8765 |
| `tools/make-icons.ps1` | Redraws the icons |

## Publishing

The app lives in the `sightpicture` organization's repository `sightpicture.github.io`, and
GitHub Pages serves the `main` branch at https://sightpicture.github.io. Push to `main` and
the site updates within a minute.

Whenever you change any app file (`index.html`, `style.css`, `stages.css`, anything in `js/`, `icons/` or
`assets/`, the manifest, or `sw.js` itself), also bump `VERSION` in `sw.js`. Without a bump,
phones that already have the app keep the old files. After a bump they show "Update available"
the next time the app is opened. `DRILLS.md` is the one exception: drill edits show up on their
own, with no bump.

## Installing

- **Android (Chrome):** open the link, tap the menu, then **Add to Home screen** or **Install app**.
- **iPhone (Safari):** open the link, tap Share, then **Add to Home Screen**. Turn the ring switch off silent or you won't hear beeps.
- **Desktop (Chrome or Edge):** open the link and click the install icon in the address bar, or just use it as a page.

Pars you change, your class, and drills and routines you make in the app (My drills,
My routines) are saved on each device only. Voice callouts use the phone's built-in voice
and can be turned off in Settings.
