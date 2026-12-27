# Movement test

A tool for working out how the stage view follows you. It runs on your own Windows computer and is
**never merged to `main`**, because everything on `main` is published on the website.

To put it on your desktop, run this once in PowerShell:

```powershell
irm https://raw.githubusercontent.com/sightpicture/sightpicture.github.io/refs/heads/claude/project-thread-mlsqur/movetest/install.ps1 | iex
```

After that, double-click **Movement test** on the desktop. It gets the newest version of this branch and opens it
at http://localhost:8790. Logs go to `Movement test logs` in Documents. They hold numbers only, no video.

- `course.js`: the test range, the moves, what counts as working, the reasons and the tuning. `tests/movecourse.test.mjs` covers it.
- `tool.js`: the screen. Tracking (`track.js`), the view (`view.js`) and drawing (`scene.js`) are the stages' own, from `js/stages/`. Merge the stages' branch into this one to pick up changes to them.
- `report.mjs`: prints a saved log and works its results out again: `node movetest/report.mjs log.json`.
- `start.ps1`: gets the newest version and serves it. `Movement test.cmd` is the desktop icon.
- To run this copy without downloading: `powershell -ExecutionPolicy Bypass -File movetest\start.ps1 -Root .`
