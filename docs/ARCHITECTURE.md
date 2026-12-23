# How Adhyayan works

The technical reference for the app: how it runs, where it saves things, the tutor bridge, the desktop app, and the
course file and catalogue formats. For setup and tests, see [CONTRIBUTING.md](../CONTRIBUTING.md). For what the app is,
see the [README](../README.md).

- [Where courses come from](#where-courses-come-from)
- [How it works](#how-it-works)
- [The desktop app](#the-desktop-app)
- [Courses and the catalogue](#courses-and-the-catalogue)

## Where courses come from

Courses come from the course catalogue, a list published by the
[course repository](https://github.com/Samir-Giripunje/adhyayan-courses) on GitHub Pages. The app reads it when it
opens and at most once a day after that, keeps the last copy for offline use, and only ever downloads over https; every
course file is checked against the catalogue's SHA-256, then file by file, before anything is installed.

- **Home → Explore courses** (also **You → Explore courses**): each course with its lessons, hours and size, and a
  **Get** button. Get shows its progress, then **Start**. Courses you have started show **Continue**.
- **You → Library**: the courses on this computer, each **Up to date** or **Update available** with a line on what is
  new, and **Update** (it shows what changes first; your progress, notes and doubts are kept) or **Update all**. A dot
  on the You button and a line on Home say when updates are waiting.
- **Settings → Advanced**: the catalogue's address (for a catalogue of your own), and **Install from a file** for a
  course file (`.adhy`) someone gave you, or when there is no internet. Double-clicking a `.adhy` file opens the same
  preview in the desktop app.

Courses are installed into `~/Adhyayan/library/`; your progress is in `~/Adhyayan/me/` and no course install or
update ever touches it. To fix a lesson or add a course, see the course repository's README: lessons are plain JSON,
and pull requests are checked with this app's own validator.

## How it works

On a Mac, double-click **`Adhyayan.command`**: it runs `npm install` the first time, then `npm start -- --port 5432` (the
browser address the progress was kept under before; `ADHY_PORT` changes it). It stays for running from this folder in a
browser; the desktop app (see [The desktop app](#the-desktop-app), at the end) is the version to install.

**The learner flow (v2):** Home ("What do you want to learn?" or Continue) → course preview → course path → lesson → practice → result → Next, with everything else under **You**. Next (`#/next/<course>`) opens the next step that can actually be done; it never points at itself or back at the screen that sent the learner there, and when the next lesson isn't written yet it shows the course with a prompt to generate it (Generate → being written → the lesson opens). Engine screens (item kinds, the generation queue, the swarm contract, the old sketch, intake and Strata pages) and the MOCK notice are dev-only: open the app with `?dev=1` (`?dev=0` to leave). See BUILD_LOG.md, "v2".

No build step: plain ES modules plus pinned libraries in `app/vendor/`, so the app works offline. `npm run vendor`
(`tools/vendor.mjs`) downloads the exact versions in `tools/vendor-manifest.json` and checks each file's SHA-256; it is
idempotent (`--check` verifies without the network). Preact/htm, marked, DOMPurify, KaTeX with its woff2 fonts,
CodeMirror and Ajv (about 0.9 MB) are committed; Pyodide's core files and its `sqlite3` package (about 14 MB) are
gitignored and downloaded. The Python worker loads the package only for a program that names `sqlite3`.
A missing file falls back to the same pinned CDN URL with a console warning, so a fresh clone works online without
`npm run vendor`; `npm start` says once when the folder is incomplete.

**The Python inside the app.** `npm run vendor` also fetches one pinned CPython (about 22 MB, gitignored in
`vendor-python/`; `--python none` skips it). The installer carries its own system's archive; `bridge/python-home.mjs`
unpacks it once into `<ADHY_HOME>/runtime/`, `bridge/python-run.mjs` runs programs, `app/py-real.js` is the page's side,
and `bridge/python.mjs` decides who gets it (official courses only; everything else stays with Pyodide). Switched on for
Apple-silicon Macs only (`PYTHON_SYSTEMS`) until the others have been tried; `ADHY_PYTHON=1` / `0` forces it.
Any static server still works (`python3 -m http.server 8741`), but then the tutor is offline, answers are mocked and
progress stays in the browser only.

**Progress on this computer.** With `npm start`, progress is saved in `~/Adhyayan/me/` (`ADHY_HOME` moves the whole
folder; `bridge/paths.mjs` resolves every path, including where course content lives, see [Run from source](../CONTRIBUTING.md#run-from-source)):

| File | What |
|---|---|
| `me/events/<device>.jsonl` | The event log (answers, tests, doubts, lesson patches…), one JSON event per line, append-only, one file per browser. |
| `me/progress.json` | `adhy.me/1`: `rev` (every write), `srev` (writes of the fields below), `epoch` (changes on Restore or Start over), each log's committed length, and `settings`, `notes`, `drafts`, `cards`. Written atomically (temp file, fsync, rename) after the append: it is the commit point, so a torn append is cut off on the next write. |
| `me/backups/progress-YYYY-MM-DD.json` | Before the first save of each day, a copy (the format Restore from a file reads); the last 14 are kept. |
| `me/backups/browser-copy-<time>.json` | The browser's own copy, byte for byte, kept when it was first uploaded. |
| `me/backups/before-<restore\|start-over>-<time>.json` | The files before a restore or a fresh start replaced them (last 5). |

The browser keeps localStorage as its fast copy and its fallback. On load (`app/disk.js`, rules in
`app/core/progress-sync.js`): files empty and the browser has progress → it is uploaded once and the page says “Your
progress is now saved on this computer.”; the browser empty and the files have progress (another port, a cleared
browser) → the files' copy is loaded; both have data → event logs merge by id, never dropping one. After that each change
is sent within a moment: events are never refused (merged by id); settings, notes and drafts are written against the
revision the tab last saw, and a stale write (another tab or browser saved first) comes back with the current copy, the
tab lays its own changed keys on top and sends again. Settings → Back up my progress shows the folder, with Open folder
and Copy path. Endpoints (on the bridge, same token, Origin and Host checks; no request names a file):
`GET /me` (where the files are), `GET /me/progress` (the snapshot), `POST /me/progress` (`{device, base, epoch, events,
state?}` → 200, or 409 `stale` / `replaced` with the snapshot), `POST /me/progress/migrate` (first upload with the
browser's original copy; 409 `not_empty` if the files already have progress), `POST /me/progress/replace` (Restore from a
file / Start over, after a backup), `POST /me/open` (`{what: "me" | "backups"}`: opens the folder with `open`,
`xdg-open` or Explorer).

**The tutor ("Raise a doubt").** `npm start` runs the static server and a local bridge (`bridge/server.mjs`, 127.0.0.1:8765, per-launch bearer token that only the app's own origin can read, Origin and Host checked). It answers through your own subscriptions, never an API key:

| Provider | Uses | Connect it |
|---|---|---|
| Claude | `@anthropic-ai/claude-agent-sdk` 0.3.325 (bundles Claude Code 2.1.325), tool-less: `tools: []`, no settings, MCP or skills, `dontAsk` | `claude`, then `/login` |
| Codex | `@openai/codex-sdk` 0.170.0, read-only sandbox, approvals `never`, web search, shell, apps, plugins and your MCP servers switched off | `codex login` |

Settings → **AI tutor** shows which are connected, and you pick one provider, its model (the CLI's own list; default = the CLI default) and effort. Only that provider is used for doubts, follow-ups and "Patch the lesson here". If it is not connected or out of quota, the window says so, offers a one-click switch, and answers with the labelled mock. During a test or check nothing reaches the tutor: the window is hidden and the bridge refuses any request with an open attempt or item data. Endpoints: `GET /health`, `POST /doubt` (SSE), `POST /doubt/:thread/followup` (SSE, resumes the session), `POST /bridge-patch` (a `block_bridge` validated against `topic-schema.json`), `POST /judge` (AI feedback on a try-it's written or design answer: one verdict per rubric point, each quote checked verbatim against the answer; refused during a test). `node tools/tutor-e2e.mjs` re-runs the real end-to-end check (a few calls per connected provider).

| Path | What |
|---|---|
| `app/core/` | Pure logic (no DOM, no storage): rules, grading, planners, the Strata legacy adapter. Runs in the browser and in Node. |
| `app/`, `app/views/` | Shell, store and screens (Preact + htm). |
| `app/kinds/` | The course activity registry: one module per kind (question bank, mock exam, case study, projects, build task, try-it: a short skippable hands-on task after a lesson, see [AUTHORING.md §12.1](../AUTHORING.md)) with its schema, renderer, writer, preview, done rule and evidence policy. Activities sit on the path after a lesson, a unit, a stage or at the end. Agents change instances at runtime; a new kind is a code change ([AUTHORING.md §12](../AUTHORING.md)). |
| Lessons (flow) | A lesson is a short sequence of steps (`topic.flow`): a hook with a guess the learner makes, the answer, 3–6 steps (`explain`, `example`, `worked`, `try`), each a little text plus at most one picture, example or thing to do (a `turn`: pick, number, order, sort, fill or output; never scored), and the points to remember. `app/core/lesson.js` derives the engine skeleton (`flowParts`: one part, one beat `b-lesson`, block ids from each step's author-written id, `blk-<topic>-<slug>-01..03`, with `hook-`, `recap-` and `deeper<i>-` slots, so later edits never move a saved tutor explanation; a flow lesson without step ids keeps `blk-<topic>-f-NN`) and the page layout (`lessonLayout`); `app/core/turn.js` checks and grades turns; `app/core/stock.js` holds the Referee's G1 rows (`flowChecks`). Older answer-first lessons (answer, example, how, check) and beat lessons in installed courses keep working unchanged. A course file holding a flow lesson needs app 0.2.0 (`needs.app`, the catalogue's `min_app`). Contract: [AUTHORING.md §0](../AUTHORING.md), `desk/.agents/skills/adhy-author/SKILL.md`, exemplar `framework/lesson-exemplar.json`; a lesson written outside the queue goes in with `node tools/lesson-apply.mjs`. |
| Lesson diagrams | Typed diagrams written as data (`{ type: "diagram", kind, title, caption_md, alt, spec }`, kinds `flow`, `architecture`, `sequence`, `chart`, `memory`, `image`; schemas in `topic-schema.json#/$defs/block_diagram`). `app/core/diagram-layout.js` lays them out (layered layout for flow and architecture), `app/views/diagram.js` draws themed SVG with Play steps, text-step sync, zoom and a text version, `app/core/diagram.js` is the gate (G6 in the Referee; the `diagram` and `visual-fit` rows of stock-check). In a flow lesson each diagram is the block of the step it explains, and its step tags refer to that step's numbered list. Contract: [AUTHORING.md §0](../AUTHORING.md), `desk/.agents/skills/adhy-visual/SKILL.md`. Every kind: `#/dev/kit?dev=1`, Diagrams. |
| `topics/` | The old Strata pages (dev-only screens), rendered through `app/core/legacy.js`. Stays with the app. |
| `tests/core/` | `node --test` unit tests; every `app/core` module has one. |
| `tests/smoke/` | Playwright smoke tests driven from `node --test`. |
| `schemas/` | §13 as JSON Schema 2020-12; `tests/schemas/` has a valid and an invalid fixture for each. |
| `framework/` | Kind profiles, archetypes, admission (written by the sim gate), visual fallback: engine configuration, read from the app (never from the course folder). |
| `atlas/topics/`, `courses/`, `sheets/` | Course content: in the [course repository](https://github.com/Samir-Giripunje/adhyayan-courses), installed into the course folder. `tests/fixtures/content/` holds the frozen copy the tests read. |
| `tools/adhy.mjs` | `validate [--course id] [--phase S,U,T]` (lints plus the G1 stock report) · `migrate-strata` · `compile [dir]` (deterministic: `course.json`, `sketch.json`, phase-S lints) · `architect --goal "<goal>"` (scout → course pass → stage passes → compile → critic → validate through your own `claude`/`codex` login) · `integrate desk/jobs/<job>` (Referee: stock-check, then copy into `atlas/`). |
| `tools/stock-check.mjs <dir>` | G0–G2 for one topic's files: schemas, §7.6 quotas (a shortfall in a count is a note; no practice, no exit item or a broken item fails), the lesson's G1 rows (flow, answer-first or beat lessons), every derivation and code test re-run in `python3`. |
| `tools/lesson-apply.mjs` | `--atlas <dir> --topic <id> --from <author-output.json> [--dry]`: runs a lesson written outside the queue through every deterministic lesson gate (format, G0, G1, G4 revision, G6) and, only if all pass, writes that topic.json (drafted). No model rounds; the novice and critic checks follow in the queue. |
| `desk/.agents/skills/` | All `adhy-*` skills (symlinked into `desk/.claude/skills/`). Start Claude Code in `desk/` and run `/adhy-work` to work the queue interactively. |
| Screens (steps 5–6) | `#/` Today: the day plan for today's budget, sittings, Keep going, Review more, pace and hands-on time · `#/practice` Abhyas: Session Sets on the L1–L5 ladder, halfway check, Forge, "Log what I studied" · `#/review` reviews · `#/test/<attempt>` exam hall · `#/analysis/<attempt>` analysis · `#/c/<course>/u/<unit>/lab` Lab. |
| `app/core/` (steps 5–6) | `planner.js` (§6), `obligations.js` (§6.4, §8.4), `evidence.js` (§8 reducer, `adhy-core@1`), `assemble.js` (§7.2–7.3, §7.7), `ladder.js` (§7.4–7.5), `blueprint.js` (§9.2), `analysis.js` (§9.5), `fsrs.js` (ts-fsrs 6.0.0 port), `walk.js` (deterministic learner walk). |
| Screens | `#/c` courses · `#/c/<course>` map (stages, units, tiers, why drawer, three zooms) · `#/c/<course>/u/<unit>` unit · `#/c/<course>/t/<topic>` lesson · `#/kinds` one item of every kind. |
| `sim/` (step 7) | The sim gate (§6.6): `node sim/gate.mjs [--seeds 400] [--confirm 1000] [--g7-first 1000] [--g7-seeds 4000] [--stream-seeds 101]` runs the real planner, assembler, blueprint, analysis and evidence over the three goldens and a reference stream in worker threads, writes `framework/admission.json` and `sim/out/{gate-report.json, GATE_REPORT.md}`. It imports `mulberry` and `ASSUME` from the engine simulator of the planning workspace this app grew in, vendored unchanged in `sim/vendor/` (`sim.mjs` and the `rules.mjs` it imports; its `ts-fsrs` import resolves to `sim/ts-fsrs-shim.mjs`, the app's own FSRS port), so a fresh clone runs the sim gate, `adhy forecast` and `tests/core/gate.test.js`. |
| `tools/adhy.mjs` (steps 7–9) | `forecast --golden <case\|all> \| --course <id\|all> [--grid 60,90,120,180]` (median and p90 of 101 seeded gate runs: `forecast.json`, the sketch's "model estimate") · `diffs --course <id>` (critic findings → accept/reject diffs) · `sheet import <file> --list <id>` (link-only, merged by key) · `architect … --dry-run` (prints the intent the intake built). |
| Screens (steps 8–9) | `#/new` intake (goal box, chips) · `#/new/fork/<id>` interpretation cards · `#/sketch/<id>` sketch with forecast, critic diffs and Adopt · `#/placement/<course>` placement (≤ 12 min) · `#/sheets` tracker: Blind 75 and NeetCode 150 subsets merged by key, name-the-pattern-first attempts, revisits, recognition stats. |
| Generator (step 10) | `node tools/adhy.mjs stock --course <id> --adopted [--level l] [--scope u0,probe,kcfix] [--dry-run]` (the §11.3 stock rule → jobs) · `job next [--role r] [--json] [--background]` / `job done <id>` (the `/adhy-work` protocol) · `job list [--pending]` · `job run <id>` · `job add forge --topic t --level same\|harder\|mix --count 5` · `job retry <id>` · `job report --course <id> --write <path>` (tokens per job) · `worker [--course id] [--scope …] [--port 8766] [--max-jobs n] [--watch]` (background stocking through your own `claude -p` login; verifies every flag against `--help`, probes headless use, falls back to session-only, pauses on quota-out) · `worker on\|off\|status\|verify` · `architect --measure [--stage-only <stage>]` (I13: per-stage source slicing). |
| `desk/` (step 10) | `jobs/<id>/{spec.json, state.json, inputs/, out/, staged/}` (gitignored) · `queue.json` and `worker.json` (what the header chip and `#/queue` read) · skills: all 14 `adhy-*` contracts, including `/adhy-work` and a `SessionStart` hook that lists pending jobs. The Referee (`tools/referee.mjs`) owns ids and runs G0–G6 before anything reaches `atlas/`. |
| `tests/golden/` | Embeddings, ML and DSA compile inputs with `course.json`, `sketch.json` and `expect.json`. ML and DSA are authored from `tools/golden/{ml,dsa}.mjs` by `node tools/golden/author.mjs`. |

Everything marked **MOCK** on screen (interview judging, sealing, and tutor answers when the tutor is offline) is a prototype stand-in.
Strata's own docs (`DESIGN.md`, `AUTHORING.md`) describe the base this grew from.

## Looks: how the app is dressed

`data-look` on the root element (beside `data-theme`; `index.html` sets both before the first paint) names the look.
There is one app. **Behaviour works once and each look draws it.** State, actions and what a part says are shared
functions with no look in them; a look draws the part with its own css over the same markup where that gives its
original picture, and otherwise with its own view. No shared component asks which look is on.

| Part | Where | What it holds |
|---|---|---|
| Story | `app/core/house.js`, `app/core/where.js` (pure, tested) | What to show from the course and the learner's record: lamps (done, half, dark), rooms, project, practice, test, stage exams, reviews due, the words, the finished moment; where Diya stands. `app/looks/data.js` is the only place a view touches the store. |
| Shared behaviour and markup | `app/looks/theme.js`, `icons.js`, `rows.js`, `app/css/looks-parts.css` (`.lk-*`) | Night or morning, icons, a unit's rows, panel, key, tabs, steps. They name roles, never a colour or a font (`tests/core/looks.test.js`). |
| Sheet | `app/css/look-<name>.css` | The role tokens (`--ground`, `--panel`, `--ink`, `--key`, `--trace`, `--syn-*`, type, corners, shadows, motion) and how this look draws the shared markup. Screens not yet moved read the old names (`--bg-*`, `--text*`, `--accent`), which the sheet maps to roles. |
| Views | `app/looks/<name>/` | Home, room, street, finished moment, the room picture, Diya, the result sign. `viewOf(view, settings)` (`app/looks/index.js`) picks them; a look without a view of its own gets the plain one in `app/looks/plain/`. |
| Plain building | `app/looks/plain/building.js` | For a course with no drawn house (System Design, a learner's own): a floor per stage, a window per unit. |

`house` is design 5 ("light at night"; `authoring/council-app/designs/final/LOOK.md` in the planning workspace). `code`
(design 3) has a place (`settings.look: 'code'`) and nothing drawn yet. It needs its own sheet and, where css over the
same markup does not give its picture, its own views in `app/looks/code/`; a sheet of tokens alone is not the look.

The House's drawings (`app/looks/house/art.js`, generated from the mock's `rooms/*.js`) are painted once into canvases and
kept (`pictures.js`), so a lit room or the whole house is a copy on screen, not hundreds of shapes repainted. The lesson
page's frame and Diya's rule of where she stands (`app/core/where.js`) can be seen with `?dev=1` at `#/dev/frame`.
`app/files.js` (`ownFile(name)`) is the one place a look asks for the learner's own files; it answers `null` until
the coding place fills it in.

## The desktop app

```bash
npm run desktop                  # Electron on this working tree (writes where npm start writes; View → Reload and DevTools)
npm run dist                     # npm run vendor, then the unsigned macOS arm64 .dmg and .zip in dist/ (about 1 min); no courses inside
npm run dist:mac                 # arm64 and x64 · dist:win (NSIS installer) · dist:linux (AppImage): configured, build on that OS
npm run test:desktop             # launches the app over a temp ADHY_HOME (part of npm test); ADHY_APP=dist/mac-arm64/Adhyayan.app tests a build
npm run icons                    # redraws electron/build/ icons from the logo (committed; dist does not need it)
```

**How it is put together.** `electron/main.mjs` runs the same static server and bridge as `npm start`, inside the app,
both on 127.0.0.1 and on free ports (the app's port from last time first, so the page keeps its origin and its
localStorage; never 5432, 8000, 8031, 8080, 8090, 8741, 8765 or 8766). One window loads `http://127.0.0.1:<port>/`, so
the token hand-off (`tutor-bridge.json`, same origin only) and the bridge's Origin and Host checks are unchanged. Plain
http on loopback rather than an `app://` scheme: the page, its Pyodide worker and the bridge's CORS checks then behave
exactly as in the browser, and nothing new has to be made privileged; the tightening is in the window. The window is
sandboxed (context isolation, no Node, no webview, no remote module) and every response carries a
Content-Security-Policy: scripts, styles, fonts and fetches from the app's own origin, fetches also to the bridge,
`data:`/`blob:` for images, fonts and workers, inline scripts only by hash, no CDN (`'unsafe-eval'` because Ajv compiles
the lesson schemas and Pyodide evaluates its own glue; `'wasm-unsafe-eval'` for Pyodide). `electron/preload.cjs` gives
the page a few calls: Open folder (`shell.openPath` in the main process, for the progress or backups folder only), the
first-run facts, "welcome seen", and app updates (the state, check, download, restart, the download page, and a
listener for state changes). Links that leave the app open in the default browser. A second launch focuses the
running window; the window's size and place are remembered; the menu has About, Hide, Quit, Edit (copy and paste) and
View (reload only in `npm run desktop`); light and dark follow the system. Quitting closes the window first (its last
changes reach the files), then stops the bridge, every process it started (workers, builds) and its timers, then anything
still under the app's process, by pid. The log is in Help → Open the log.

**Finding `claude` and `codex`.** An app opened from the Dock gets a short PATH, so at start-up the app asks your login
shell for its PATH (`$SHELL -ilc env`, 6 s at most) and adds the usual install folders (`~/.local/bin`, `/opt/homebrew/bin`,
`~/.bun/bin`, nvm's Node folders…); the tutor, the lesson writer and course builds all use it (`bridge/cli-env.mjs`). The
installed app does not carry the SDKs' own CLI binaries (over 300 MB each): it uses yours. When one is missing,
Settings → AI tutor says so and how to install it.

**Where it writes.** Progress: `~/Adhyayan/me/`, as with `npm start` (the same files: progress you saved through the
browser is picked up). The installed app ships no courses: the ones you get from the catalogue go into
`~/Adhyayan/library/` (courses/, atlas/, sheets/), with the generation queue, job folders, uploads, change and build
records (`library/desk/`). An install from an earlier version, which copied the built-in courses there, keeps them as
they are. `framework/` (the engine's configuration) is read from the app itself. `.adhy` files open with the app (see
[Courses and the catalogue](#courses-and-the-catalogue)). The app's own settings (window, port, localStorage) are in
`~/Library/Application Support/Adhyayan/`; with `ADHY_HOME` set, both move under that folder.

**Install it (unsigned).** Open `dist/Adhyayan-<version>-arm64.dmg` and drag Adhyayan to Applications. The first time,
macOS says it cannot check the app: right-click (or Control-click) Adhyayan in Applications → Open → Open. If macOS says
the app is damaged, run `xattr -dr com.apple.quarantine /Applications/Adhyayan.app` once. On Windows, SmartScreen
shows “Windows protected your PC”: More info → Run anyway.

**Bring your progress over.** If you used Adhyayan through `npm start` since progress moved to `~/Adhyayan/me`, the app
finds it by itself. If some progress is still only in the browser (for example at `http://127.0.0.1:5432`), open the
browser version once first (double-click `Adhyayan.command`): it uploads that progress to `~/Adhyayan/me` on load. Or,
in the browser, You → Settings → Save a copy, then in the app use Settings → Back up my progress → **Restore from a
file**.

**App updates** (not course updates). The app's update feed is this repository's GitHub Releases
(`ADHY_RELEASE_REPO=<owner>/<repo>` at build time points it elsewhere, `ADHY_RELEASE_REPO=none` builds without one). To
publish a version: bump `version` in package.json, run `npm run dist:mac`, create a GitHub release tagged `v<version>` in that
repository, and upload everything in `dist/` it made (`.dmg`, `.zip`, `.zip.blockmap` and `latest-mac.yml`; on
Windows the `.exe` and `latest.yml`). The zips and `latest-mac.yml` are what the Mac app updates itself from.

The app checks at start-up and every 6 hours (`electron/updater.mjs`, with electron-updater's check; no dialog). When a
newer version is out, a small control at the bottom right of every screen says **Update to x.y.z**; pressed, it
downloads in the background (**Downloading update… 43%**), then offers **Restart to update** ("or it installs when you
quit"). **Later** hides it until the next start. Settings → **Adhyayan x.y.z** shows the same state in words, with
**Check for updates**. In development builds, or a build without a feed, updates are off and the page shows nothing.

- **Windows and Linux:** electron-updater downloads and installs on quit (Restart is `quitAndInstall`).
- **Mac:** the builds are still unsigned, and electron-updater's Mac installer (Squirrel.Mac) only installs into a
  signed app, so the app updates itself (`electron/mac-update.mjs`). It downloads the release zip for this Mac
  (Apple silicon or Intel) into `<app settings>/updates/`, over https from github.com or GitHub's release-asset hosts
  only (every redirect is checked), never more than the size in `latest-mac.yml`, and uses it only if its size and
  sha512 match that file: integrity rests on https and that sha512, there is no signature. It unpacks it with `ditto`
  into a staging folder, checks that the app inside is Adhyayan (`app.adhyayan.desktop`) at the announced, newer
  version with a program built for this Mac's processor, and removes the quarantine flag. A download that receives
  nothing for a minute is given up. When the app quits, a small detached helper waits for it to exit (60 s at most),
  checks that the installed app is still the version that started it, brings the new app next to the installed one,
  moves the old app aside and the new one into its place (and the old one back if that fails), and with Restart opens
  the new version. The old app stays beside it (`Adhyayan.app.previous-<number>`) until the new version has started
  once, which removes it. Its log is `updates/swap.log`; a failed swap is reported once at the next start, with the
  download page as the way out. Your progress (`~/Adhyayan`) is never touched.
- A copy that cannot replace itself (run from the disk image, translocated by macOS, or in a folder you cannot write)
  never tries: the control says **Version x.y.z is out** and **Get it** opens the release page.
- For tests, `ADHY_UPDATE_FEED=http://127.0.0.1:<port>/` makes the Mac app read `latest-mac.yml` and the zip from a
  local server (127.0.0.1 or localhost only).

## Python and the learner's own files

- `app/py-open.js` picks the engine as the route changes: a course with programs (`app/core/py-course.js`) is offered the
  computer's Python, anything else and every page outside a course gets the browser's. `#/dev/run` tries both by hand.
- `app/py.js` is the one door to Python for the coding place: `startRun` (events: lines, printed text with the line that
  wrote it, names, end), `check`, `openPrompt`. Behind it stand `app/py-pyodide.js` (a worker of the page: `py-worker.js`,
  `py-door.js`, `py-door.py`) and, plugged in with `useEngine`, the real Python. Lesson cells and practice still use
  `app/runner.js`.
- His own files are real files in `~/Adhyayan/python/reports/` (`bridge/files.mjs`, routes `/files…`), with earlier
  versions in `python/versions/reports/` (50 a file); on the website they are kept in the browser (`app/files.js`). A save
  names the text it was made from, and writes nothing if the file is something else now.
- `app/core/result.js`: what a run is said to have done (expected and printed lines, the one sentence, the way back).

## Courses and the catalogue

**The catalogue** (`schemas/catalog.json`, format `adhy.catalog/1`): a title, the time it was built, and per course its
id, title, summary, tags, lessons written and planned, estimated hours (`app/core/estimate.js`, the same number as the
course preview), file size, `version` (the catalogue revision), `course_version` (`course.json`'s own), the course
file's `sha256` and its `content_sha256`, the file's `url` (relative to the catalogue), the oldest app version that
reads it (`min_app`), the day the revision was published, a `whats_new` line and its counts (lessons added, improved,
removed; "New course" the first time). Problem lists (`lists`) and the last revision of courses taken out of the
catalogue (`retired`) are listed too. That is all the app reads, and all the file holds.

**The build state** (`schemas/build-state.json`, format `adhy.build-state/1`): `build-state.json`, published next to
`catalog.json` on the same site, holds what only the next build needs: per course its revision, content checksum and a
per-lesson fingerprint (`lesson_index`) to compare against. It grows with every lesson, so it is kept out of the file
every learner downloads. The app never reads it. Catalogues built before it existed carry `lesson_index` in each
course; the schema still accepts it there and the app drops it.

**The revision rule** (`bridge/catalog.mjs` `nextRevision`, tested in `tests/core/catalog.test.js`). The build reads
the catalogue that is live now. A course not in it starts at its `course.json` version (or one past its `retired`
revision); a course whose content checksum is unchanged keeps its revision, date and what's new; a course whose content
changed gets `max(live revision + 1, course.json version)`, even when `course.json` kept its version. A rebuild with a
newer app (which only changes the file's generator note) is not an update. The build reads the live
`build-state.json` too (next to `--previous`, or `--previous-state`), and the what's-new counts compare against its
fingerprints, used only when its entry has the same revision and content checksum as the live catalogue entry (Pages
caches the two files separately, so one can briefly be older). When it is not there yet (404) the build takes the
fingerprints from the live catalogue's own `lesson_index`; when neither has them, a changed course still gets its new
revision and the line says only "Updated", never a guessed count. The build refuses to run when either live file can't
be read for any reason other than a 404, so a network blip can never restart revisions or produce wrong counts.
Nothing is committed back: the live site is the state.

**The client** (`bridge/catalog.mjs` `createCatalogReader`, `bridge/packs.mjs`): the default address is
`https://samir-giripunje.github.io/adhyayan-courses/catalog.json` (`ADHY_CATALOG` overrides it for tests and local
previews; Settings → Advanced for a learner). It reads the network once when the app opens and at most once a day after
that, whatever the screens ask; **Check for updates** in the Library always reads. The last good catalogue is kept in
`~/Adhyayan/cache/catalog.json` with the response's `ETag` and `Last-Modified`, and used offline (marked as such); with
nothing cached the screens say plainly to try again. Each read sends those back (`If-None-Match`,
`If-Modified-Since`), so an unchanged catalogue costs a 304 and no download: the cached copy is reused and counts as
checked now. A missing or unreadable cache, or one for another address, sends nothing and reads in full. Only https is accepted, every redirect included (plain http only to 127.0.0.1 with `ADHY_ALLOW_LOCAL_HTTP=1`,
for tests). A course is **Update available** when the catalogue's revision is above the installed one
(`~/Adhyayan/library/.courses.json` records the revision and content checksum at install) and the content differs. A
course folder that is a course repository checkout (it has `published.json`) is a working copy: the catalogue never
overwrites it and Remove is refused there.

**What a course file is.** A zip (`bridge/zip.mjs`, written and read by the app itself) with `pack.json`
(`schemas/pack.json`: format `adhy.pack/1`, course id, title, version, created, a generator note, the oldest app version
that reads it, the course's topic ids, its entries for `courses/index.json`, and every file with its size and SHA-256),
the course folder (`courses/<id>/`) and every topic it places (`atlas/topics/<topic>/`). Only JSON of the kinds a course
holds is packed. It never contains anything from `me/` (progress, notes, doubts), change requests (`changes/`, which can
point at your uploaded files), uploads, build records other than the one the app reads, sections that
`courses/index.json` does not list, or question-bank sets whose questions are not the course's own to share: sets taken
from your own files (`kind: own-file`), and sets from a third-party publisher (`kind: public`: a sample paper, a prep
site) unless their source says `redistribute: true` because the publisher's licence or written permission allows it. A
link and attribution are not permission, so such sets stay where they were added and the manifest counts them under
"third-party question sets"; `adhy publish` applies the same rule and says what it left out. The same course always
gives the same bytes (fixed timestamps, files in order, `created` from the course's own dates).

**Sections kept on this computer.** A course folder may have a `courses/index.local.json` (gitignored in the course
repository) with the same `sections` map as `courses/index.json`: `{ "sections": { "<course>": ["<section id>", …] } }`.
The app (`app/course-loader.js`) and the command-line tools (`tools/node.mjs` `readCourseIndex`, `loadCourseBundle`,
`adhy validate`, section registration) add those sections to the course's own, so papers you may not share (put the
section file in the gitignore too) work in development like any other section. Course files and the catalogue never
read it. A mock exam whose `mock.from` names a bank that is not there skips it and draws from the rest.

**Installing and updating** (`bridge/install.mjs`). Every install shows what it will do first: a new course, or an
update with the lessons added, changed and removed. Your progress is keyed by course and lesson ids and lives in `me/`,
which no install touches. A lesson you wrote on this computer is kept when the new version only has it unwritten;
explanations you added to a lesson that sat on a part the new lesson no longer has move to the nearest part that
survives (`courses/<id>/reanchor.json`). A lesson id another installed course also uses with different content is
refused, naming that course. Every course file is treated as untrusted: each file's SHA-256 and size must match
`pack.json`, nothing unlisted is accepted, unsafe paths and special files are refused, the archive is capped (128 MB,
5000 files, 256 MB unpacked, 32 MB a file, 200× compression), every JSON file is checked against its schema, and the
files are swapped in with renames (rolled back if one fails).

**For authors, from a terminal** (`tools/pack.mjs`, `tools/publish.mjs`):

```bash
node tools/adhy.mjs pack export --course python-decorators --root ../adhyayan-courses   # → python-decorators-v1.adhy (validated first)
node tools/adhy.mjs pack import <file|https-url> [--dry-run] [--force] [--root <dir> | --library]
node tools/publish.mjs --root ../adhyayan-courses --out site [--previous <url|file>]      # the catalogue site, as CI builds it
#   (--previous-state <url|file> when build-state.json is not next to the previous catalogue)
```

Bridge endpoints (same token, Origin and Host checks as the rest; no request names a path on disk): `GET /library`,
`POST /library/catalog {url?, force?}` (the catalogue with each course's state: get, update, current, or here),
`POST /library/get {course, url?}` → `{ id, preview, entry }` (downloaded and checked, not installed),
`POST /library/list {list, url?}` (a problem list), `POST /library/import` (a course file's bytes, from Settings →
Advanced) → `{ id, preview }`, `GET /library/staged?id=`, `POST /library/apply {id, force}`, `POST /library/cancel
{id}`, `POST /library/remove {course}`.
