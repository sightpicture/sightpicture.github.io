# Dry Fire

The Dry Fire Bot's drills as a web app you can install on a phone or run in any browser.
Pick your USPSA class, choose a drill or routine, and press Start. The phone plays the
same beeps as the bot: a random delay, a start beep, then a double beep at each par.

**[DRILLS.md](DRILLS.md) is the drill list.** The app reads it directly, so to add or change
a drill, edit that file in the same format and publish again. Nothing else needs changing.

## What's here

| File | What it does |
|---|---|
| `DRILLS.md` | Every drill, par and routine |
| `index.html`, `style.css` | The page |
| `js/drills.js` | Reads DRILLS.md; par and delay rules from the bot's `/par` |
| `js/timer.js` | Beep timing, scheduled on the audio clock so pars are exact |
| `js/app.js` | Screens, saved pars and settings |
| `sw.js`, `manifest.webmanifest`, `icons/` | Install to home screen and offline use |
| `tools/serve.ps1` | Local test server: `powershell -File tools\serve.ps1`, then open http://localhost:8765 |
| `tools/make-icons.ps1` | Redraws the icons |

## Publishing on GitHub Pages

1. Make a new public repository on GitHub, for example `dryfire`.
2. Upload everything in this folder to it.
3. In the repository go to **Settings > Pages**, set the source to **Deploy from a branch**,
   pick `main` and `/ (root)`, and save.
4. After a minute the app is at `https://<your-username>.github.io/dryfire/`. Share that link.

When you add or rename a file, also bump `VERSION` in `sw.js` so installed copies pick it up.
Changes to existing files show up the second time someone opens the app.

## Installing

- **Android (Chrome):** open the link, tap the menu, then **Add to Home screen** or **Install app**.
- **iPhone (Safari):** open the link, tap Share, then **Add to Home Screen**. Turn the ring switch off silent or you won't hear beeps.
- **Desktop (Chrome or Edge):** open the link and click the install icon in the address bar, or just use it as a page.

Pars you change and your class are saved on each device.
