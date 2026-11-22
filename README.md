# Adhyayan (अध्ययन)

Adhyayan is a study app that runs on your computer. You pick a course (system design, AWS Cloud Practitioner, Python
decorators, embeddings and semantic search, and more over time), and it walks you through it one step at a time:
short lessons, practice, spaced recall and tests, with your progress saved in a folder on your computer. An optional
AI tutor ("Ask Diya") answers doubts inside a lesson through your own Claude or ChatGPT subscription; no API key, no
account, nothing sent anywhere else.

- **App** (this repository): MIT licence.
- **Courses**: [Samir-Giripunje/adhyayan-courses](https://github.com/Samir-Giripunje/adhyayan-courses), CC BY-SA 4.0,
  published as a course catalogue at `https://samir-giripunje.github.io/adhyayan-courses/catalog.json`.

## Install

Download the latest build from this repository's **Releases** page (macOS `.dmg`; Windows and Linux builds are
configured but not published yet). The builds are not code-signed: on a Mac, the first time, right-click Adhyayan in
Applications → Open → Open (if macOS says the app is damaged, run `xattr -dr com.apple.quarantine
/Applications/Adhyayan.app` once). On Windows, SmartScreen shows "Windows protected your PC": More info → Run anyway.

The app ships with no courses. Open it, choose **Explore courses**, and **Get** the ones you want.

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

## Run from source

```bash
git clone https://github.com/Samir-Giripunje/adhyayan.git
git clone https://github.com/Samir-Giripunje/adhyayan-courses.git   # optional: the course content, next to the app
cd adhyayan
npm install                      # once: playwright, ajv, and the two tutor SDKs (pinned)
npm run vendor                   # once: Pyodide into app/vendor (the other libraries are committed); safe to re-run
npm start                        # app + local bridge; opens http://127.0.0.1:8741/ (--no-open or CI=1 to not open)
npm run desktop                  # the desktop app on this working tree
npm test                         # everything: test:core, test:smoke, test:desktop (about 2.5 min)
npm run test:core                # node --test over tests/core/, files in parallel
npm run test:smoke               # one Playwright smoke test per screen, light and dark, 6 files at a time
npm run test:quick               # the short loop: core without the slow fake-CLI runs, then smoke in dark only
```

**Which course folder development uses.** `npm start` and `npm run desktop` print it. In order: `npm start --
--content <dir>` or `ADHY_CONTENT=<dir>`; else the course repository checkout next to the app
(`../adhyayan-courses`), so lessons you write or generate in development land in that checkout, ready to commit there;
else `~/Adhyayan/library/`, like the installed app. The tests always use a frozen copy of the courses in
`tests/fixtures/content/` (`bridge/paths.mjs` resolves all of this in one place).

**Publishing the catalogue** is done by the course repository's GitHub Action with this app's
`tools/publish.mjs` (validate every course, pack each deterministically, write `catalog.json` with revisions that only
go up and a what's-new line). Authors can also pack one course by hand: `node tools/adhy.mjs pack export --course <id>
[--root <dir>]`. See [Courses and the catalogue](#courses-and-the-catalogue) below.

## Contributing

Issues and pull requests are welcome. Keep to plain ES modules (no build step), run `npm test` before sending a change,
and keep learner-facing words plain: the jargon lint (`app/core/jargon.js`) and the style lint
(`tests/core/style.test.js`, design tokens only) run as part of the tests. Course content changes go to the
[course repository](https://github.com/Samir-Giripunje/adhyayan-courses). The build history and design notes are in
[BUILD_LOG.md](BUILD_LOG.md), [DESIGN.md](DESIGN.md) and [AUTHORING.md](AUTHORING.md).

## How it works

`SMOKE_THEMES=light` (or `dark`, or `light,dark`, the default) picks the themes the smoke tests run in; `test:quick` uses
dark unless it is set. The smoke tests load the libraries from `app/vendor`; anything not vendored falls back to its CDN
URL, answered from the local copy or a cache under the system temp folder, so only a first run without `npm run vendor`
needs the network. Tests never touch `~/Adhyayan`: every test that saves progress uses a temp `ADHY_HOME`, and under
`node --test` the default folder is refused.

On a Mac, double-click **`Adhyayan.command`**: it runs `npm install` the first time, then `npm start -- --port 5432` (the
browser address the progress was kept under before; `ADHY_PORT` changes it). It stays for running from this folder in a
browser; the desktop app (see [The desktop app](#the-desktop-app), at the end) is the version to install.

**The learner flow (v2):** Home ("What do you want to learn?" or Continue) → course preview → course path → lesson → practice → result → Next, with everything else under **You**. Next (`#/next/<course>`) opens the next step that can actually be done; it never points at itself or back at the screen that sent the learner there, and when the next lesson isn't written yet it shows the course with a prompt to generate it (Generate → being written → the lesson opens). Engine screens (item kinds, the generation queue, the swarm contract, the old sketch, intake and Strata pages) and the MOCK notice are dev-only: open the app with `?dev=1` (`?dev=0` to leave). See BUILD_LOG.md, "v2".

No build step: plain ES modules plus pinned libraries in `app/vendor/`, so the app works offline. `npm run vendor`
(`tools/vendor.mjs`) downloads the exact versions in `tools/vendor-manifest.json` and checks each file's SHA-256; it is
idempotent (`--check` verifies without the network). Preact/htm, marked, DOMPurify, KaTeX with its woff2 fonts,
CodeMirror and Ajv (about 0.9 MB) are committed; Pyodide's core files (about 14 MB) are gitignored and downloaded.
A missing file falls back to the same pinned CDN URL with a console warning, so a fresh clone works online without
`npm run vendor`; `npm start` says once when the folder is incomplete.
Any static server still works (`python3 -m http.server 8741`), but then the tutor is offline, answers are mocked and
progress stays in the browser only.

**Progress on this computer.** With `npm start`, progress is saved in `~/Adhyayan/me/` (`ADHY_HOME` moves the whole
folder; `bridge/paths.mjs` resolves every path, including where course content lives, see [Run from source](#run-from-source)):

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
| `app/kinds/` | The course activity registry: one module per kind (question bank, mock exam, case study, projects, build task, try-it: a short skippable hands-on task after a lesson, see [AUTHORING.md §12.1](AUTHORING.md)) with its schema, renderer, writer, preview, done rule and evidence policy. Activities sit on the path after a lesson, a unit, a stage or at the end. Agents change instances at runtime; a new kind is a code change ([AUTHORING.md §12](AUTHORING.md)). |
| Lesson diagrams | Typed diagrams written as data (`{ type: "diagram", kind, title, caption_md, alt, spec }`, kinds `flow`, `architecture`, `sequence`, `chart`, `memory`, `image`; schemas in `topic-schema.json#/$defs/block_diagram`). `app/core/diagram-layout.js` lays them out (layered layout for flow and architecture), `app/views/diagram.js` draws themed SVG with Play steps, text-step sync, zoom and a text version, `app/core/diagram.js` is the gate (G6 in the Referee; the `diagram` and `visual-fit` rows of stock-check). Contract: [AUTHORING.md §0](AUTHORING.md), `desk/.agents/skills/adhy-visual/SKILL.md`. Every kind: `#/dev/kit?dev=1`, Diagrams. |
| `topics/` | The old Strata pages (dev-only screens), rendered through `app/core/legacy.js`. Stays with the app. |
| `tests/core/` | `node --test` unit tests; every `app/core` module has one. |
| `tests/smoke/` | Playwright smoke tests driven from `node --test`. |
| `schemas/` | §13 as JSON Schema 2020-12; `tests/schemas/` has a valid and an invalid fixture for each. |
| `framework/` | Kind profiles, archetypes, admission (written by the sim gate), visual fallback: engine configuration, read from the app (never from the course folder). |
| `atlas/topics/`, `courses/`, `sheets/` | Course content: in the [course repository](https://github.com/Samir-Giripunje/adhyayan-courses), installed into the course folder. `tests/fixtures/content/` holds the frozen copy the tests read. |
| `tools/adhy.mjs` | `validate [--course id] [--phase S,U,T]` (lints plus the G1 stock report) · `migrate-strata` · `compile [dir]` (deterministic: `course.json`, `sketch.json`, phase-S lints) · `architect --goal "<goal>"` (scout → course pass → stage passes → compile → critic → validate through your own `claude`/`codex` login) · `integrate desk/jobs/<job>` (Referee: stock-check, then copy into `atlas/`). |
| `tools/stock-check.mjs <dir>` | G0–G2 for one topic's files: schemas, §7.6 quotas, §5.1 lesson minimums, every derivation and code test re-run in `python3`. |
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
the page three calls: Open folder (`shell.openPath` in the main process, for the progress or backups folder only), the
first-run facts, and "welcome seen". Links that leave the app open in the default browser. A second launch focuses the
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
Windows the `.exe` and `latest.yml`). The app then checks at start-up; an unsigned Mac app cannot install updates
itself, so it offers the download page; Windows and Linux download and install on quit.

## Courses and the catalogue

**The catalogue** (`schemas/catalog.json`, format `adhy.catalog/1`): a title, the time it was built, and per course its
id, title, summary, tags, lessons written and planned, estimated hours (`app/core/estimate.js`, the same number as the
course preview), file size, `version` (the catalogue revision), `course_version` (`course.json`'s own), the course
file's `sha256` and its `content_sha256`, the file's `url` (relative to the catalogue), the oldest app version that
reads it (`min_app`), the day the revision was published, a `whats_new` line and its counts (lessons added, improved,
removed; "New course" the first time), and a per-lesson fingerprint the next build compares against. Problem lists
(`lists`) and the last revision of courses taken out of the catalogue (`retired`) are listed too.

**The revision rule** (`bridge/catalog.mjs` `nextRevision`, tested in `tests/core/catalog.test.js`). The build reads
the catalogue that is live now. A course not in it starts at its `course.json` version (or one past its `retired`
revision); a course whose content checksum is unchanged keeps its revision, date and what's new; a course whose content
changed gets `max(live revision + 1, course.json version)`, even when `course.json` kept its version. A rebuild with a
newer app (which only changes the file's generator note) is not an update. The build refuses to run when the live
catalogue can't be read for any reason other than a 404 (first publish), so a network blip can never restart
revisions. Nothing is committed back: the live catalogue is the state.

**The client** (`bridge/catalog.mjs` `createCatalogReader`, `bridge/packs.mjs`): the default address is
`https://samir-giripunje.github.io/adhyayan-courses/catalog.json` (`ADHY_CATALOG` overrides it for tests and local
previews; Settings → Advanced for a learner). It reads the network once when the app opens and at most once a day after
that, whatever the screens ask; **Check for updates** in the Library always reads. The last good catalogue is kept in
`~/Adhyayan/cache/catalog.json` and used offline (marked as such); with nothing cached the screens say plainly to try
again. Only https is accepted, every redirect included (plain http only to 127.0.0.1 with `ADHY_ALLOW_LOCAL_HTTP=1`,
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
```

Bridge endpoints (same token, Origin and Host checks as the rest; no request names a path on disk): `GET /library`,
`POST /library/catalog {url?, force?}` (the catalogue with each course's state: get, update, current, or here),
`POST /library/get {course, url?}` → `{ id, preview, entry }` (downloaded and checked, not installed),
`POST /library/list {list, url?}` (a problem list), `POST /library/import` (a course file's bytes, from Settings →
Advanced) → `{ id, preview }`, `GET /library/staged?id=`, `POST /library/apply {id, force}`, `POST /library/cancel
{id}`, `POST /library/remove {course}`.
