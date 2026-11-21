# Adhyayan (अध्ययन)

A local-first study platform prototype, evolved from Strata (`prototypes/opus/`) to the spec in
`council/ADHYAYAN_SPEC.md` (v0.4.1). Build progress and exit-test results: [BUILD_LOG.md](BUILD_LOG.md).

```bash
npm install                      # once: playwright, ajv, and the two tutor SDKs (pinned)
npm run vendor                   # once: Pyodide into app/vendor (the other libraries are committed); safe to re-run
npm start                        # app + local bridge; opens http://127.0.0.1:8741/ (--no-open or CI=1 to not open)
npm test                         # everything: test:core, then test:smoke (about 2 min)
npm run test:core                # node --test over tests/core/, files in parallel
npm run test:smoke               # one Playwright smoke test per screen, light and dark, 6 files at a time
npm run test:quick               # the short loop: core without the slow fake-CLI runs, then smoke in dark only
```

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
folder; `bridge/paths.mjs` resolves every path, including where course content lives, see [Sharing courses](#sharing-courses)):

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
| `topics/` | Strata content, rendered through `app/core/legacy.js`. |
| `tests/core/` | `node --test` unit tests; every `app/core` module has one. |
| `tests/smoke/` | Playwright smoke tests driven from `node --test`. |
| `schemas/` | §13 as JSON Schema 2020-12; `tests/schemas/` has a valid and an invalid fixture for each. |
| `framework/` | Kind profiles, archetypes, admission (written by the sim gate), visual fallback. |
| `atlas/topics/`, `courses/` | Topics with items and sealed forms; compiled courses with their compile inputs, units and migrations. |
| `tools/adhy.mjs` | `validate [--course id] [--phase S,U,T]` (lints plus the G1 stock report) · `migrate-strata` · `compile [dir]` (deterministic: `course.json`, `sketch.json`, phase-S lints) · `architect --goal "<goal>"` (scout → course pass → stage passes → compile → critic → validate through your own `claude`/`codex` login) · `integrate desk/jobs/<job>` (Referee: stock-check, then copy into `atlas/`). |
| `tools/stock-check.mjs <dir>` | G0–G2 for one topic's files: schemas, §7.6 quotas, §5.1 lesson minimums, every derivation and code test re-run in `python3`. |
| `desk/.agents/skills/` | All `adhy-*` skills (symlinked into `desk/.claude/skills/`). Start Claude Code in `desk/` and run `/adhy-work` to work the queue interactively. |
| Screens (steps 5–6) | `#/` Today: the day plan for today's budget, sittings, Keep going, Review more, pace and hands-on time · `#/practice` Abhyas: Session Sets on the L1–L5 ladder, halfway check, Forge, "Log what I studied" · `#/review` reviews · `#/test/<attempt>` exam hall · `#/analysis/<attempt>` analysis · `#/c/<course>/u/<unit>/lab` Lab. |
| `app/core/` (steps 5–6) | `planner.js` (§6), `obligations.js` (§6.4, §8.4), `evidence.js` (§8 reducer, `adhy-core@1`), `assemble.js` (§7.2–7.3, §7.7), `ladder.js` (§7.4–7.5), `blueprint.js` (§9.2), `analysis.js` (§9.5), `fsrs.js` (ts-fsrs 6.0.0 port), `walk.js` (deterministic learner walk). |
| Screens | `#/c` courses · `#/c/<course>` map (stages, units, tiers, why drawer, three zooms) · `#/c/<course>/u/<unit>` unit · `#/c/<course>/t/<topic>` lesson · `#/kinds` one item of every kind. |
| `sim/` (step 7) | The sim gate (§6.6): `node sim/gate.mjs [--seeds 400] [--confirm 1000] [--g7-first 1000] [--g7-seeds 4000] [--stream-seeds 101]` runs the real planner, assembler, blueprint, analysis and evidence over the three goldens and a reference stream in worker threads, writes `framework/admission.json` and `sim/out/{gate-report.json, GATE_REPORT.md}`. It imports `mulberry` and `ASSUME` from the engine's `../../sim/sim.mjs`, read-only. |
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
npm run dist                     # npm run vendor, then the unsigned macOS arm64 .dmg and .zip in dist/ (about 1 min)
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
browser is picked up). The installed app is read-only, so it copies the built-in courses into `~/Adhyayan/library/`
(courses/, atlas/, framework/, sheets/) on first run, and keeps the generation queue, job folders, uploads, change and
build records there too (`library/desk/`). An update copies new built-in files and replaces the ones you never changed;
lessons you generated and courses you changed are kept, and a built-in course you removed in the Library stays removed
(`bridge/library.mjs`). The four built-in courses also ship as course files (`packs/`, made by `npm run dist`), so the
Library can add one back. `.adhy` files open with the app (see [Sharing courses](#sharing-courses)). The app's own settings (window, port,
localStorage) are in `~/Library/Application Support/Adhyayan/`; with `ADHY_HOME` set, both move under that folder.

**Install it (unsigned).** Open `dist/Adhyayan-<version>-arm64.dmg` and drag Adhyayan to Applications. The first time,
macOS says it cannot check the app: right-click (or Control-click) Adhyayan in Applications → Open → Open. If macOS says
the app is damaged, run `xattr -dr com.apple.quarantine /Applications/Adhyayan.app` once. On Windows, SmartScreen
shows “Windows protected your PC”: More info → Run anyway.

**Bring your progress over.** If you used Adhyayan through `npm start` since progress moved to `~/Adhyayan/me`, the app
finds it by itself. If some progress is still only in the browser (for example at `http://127.0.0.1:5432`, never opened
since step 1), open the browser version once first (double-click `Adhyayan.command`): it uploads that progress to
`~/Adhyayan/me` on load. Or, in the browser, You → Settings → Save a copy, then in the app use **Import progress from the
browser version** (on the welcome screen, and in Settings → Back up my progress while nothing is saved yet).

**Updates.** Off unless the app was built with a release feed: `ADHY_RELEASE_REPO=<owner>/<repo> npm run dist`. To
publish a version: bump `version` in package.json, run that command, create a GitHub release tagged `v<version>` in that
repository, and upload everything in `dist/` it made (`.dmg`, `.zip`, `.zip.blockmap` and `latest-mac.yml`; on
Windows the `.exe` and `latest.yml`). The app then checks at start-up; an unsigned Mac app cannot install updates
itself, so it offers the download page; Windows and Linux download and install on quit.

## Sharing courses

A course can be saved as one **course file** (`<id>-v<version>.adhy`) and opened by anyone with Adhyayan. No server is
involved: send the file, or keep your course files on GitHub and point the app's **Library** at a list of them.

**What a course file is.** A zip (`bridge/zip.mjs`, written and read by the app itself) with `pack.json`
(`schemas/pack.json`: format `adhy.pack/1`, course id, title, version, created, a generator note, the oldest app version
that reads it, the course's topic ids, its entries for `courses/index.json`, and every file with its size and SHA-256),
the course folder (`courses/<id>/`) and every topic it places (`atlas/topics/<topic>/`). Only JSON of the kinds a course
holds is packed. It never contains anything from `me/` (progress, notes, doubts), change requests (`changes/`, which can
hold your uploaded files), uploads, build records other than the one the app reads, or question-bank sets taken from
your own files (`kind: own-file`); sets from public sources stay, with their links and attribution. The same course
always gives the same bytes (fixed timestamps, files in order, `created` from the course's own dates).

**Export.** In the app: a course's **⋯ Course tools → Export this course**, or **Library → Export**. From a terminal:

```bash
node tools/adhy.mjs pack export --course python-decorators            # → python-decorators-v1.adhy (validated first)
node tools/adhy.mjs pack export --course python-decorators --library  # from the installed app's ~/Adhyayan/library
```

Export runs `adhy validate`'s checks first and refuses a course that fails them or places a lesson that is missing.

**Install.** **Library → Import a file**, drop a `.adhy` onto the window, or double-click it (the installed app registers
the file type). Every import shows what it will do before anything is written: a new course, or an update with the
lessons added, changed and removed. From a terminal: `node tools/adhy.mjs pack import <file|https-url> [--dry-run]
[--force] [--root <dir> | --library]`.

- **Newer version** of an installed course: an update. Your progress is kept (it is keyed by course and lesson ids and
  lives in `me/`, which no import touches). A lesson you wrote on this computer is kept when the new version only has
  it unwritten; the course's change requests stay. Explanations you added to a lesson ("lesson patches") that sat on a
  part the new lesson no longer has move to the nearest part that survives (`courses/<id>/reanchor.json`). Lessons the
  new version dropped stop showing; their files stay.
- **Same version**: nothing to do. **Older version**: refused unless you confirm (`--force` on the command line).
- **A lesson id another installed course also uses, with different content**: refused, naming that course. Lesson ids
  are shared across courses and your progress is keyed by them, so the app neither renames one (that would cut it off
  from your progress) nor overwrites it (that would change the other course). Identical lessons are simply shared.

Every course file is treated as untrusted: each file's SHA-256 and size must match `pack.json`, nothing unlisted is
accepted, paths that climb out of the folder, absolute paths, symlinks and other special files are refused, the
archive is capped (128 MB, 5000 files, 256 MB unpacked, 32 MB a file, 200× compression) and each inflate stops at the
size the archive states, every JSON file is checked against its schema, and the files are written to a staging folder
inside the library and swapped in with renames (rolled back if one fails).

**Remove.** **Library → Remove** asks first, then deletes the course and the lessons only it uses. Your progress stays
and shows again if you add the course back. A course that came with the app is remembered as removed (an app update
does not bring it back) and is offered under "Courses that come with Adhyayan" to add again.

### Share a course with a friend

1. Open the course, **⋯ Course tools → Export this course**. The app saves `<course>-v<version>.adhy` (in the desktop
   app it asks where).
2. Send the file (mail, chat, a USB stick).
3. Your friend opens it with Adhyayan (double-click, drop it onto the window, or **Library → Import a file**), checks
   the preview and clicks **Install**. Their progress starts fresh; yours stays with you.

To send an update later, change the course so its version goes up (applying a course change does this), export again
and send the new file: your friend sees "Update" with what changes, and keeps their progress.

### A Library on GitHub

1. Make a repository you control (public, so the app can read it without signing in), e.g. `you/adhyayan-courses`.
2. Export the courses into a folder, then build the course list:

   ```bash
   node tools/adhy.mjs pack export --course system-design --out shelf/system-design-v1.adhy
   node tools/adhy.mjs pack index shelf --title "My courses"            # urls relative to index.json
   ```

3. Publish, either way:
   - **In the repo**: commit `shelf/` and use the raw address of the list,
     `https://raw.githubusercontent.com/you/adhyayan-courses/main/shelf/index.json` (the files sit next to it).
   - **On GitHub Releases**: create a release (say `v1`), attach the `.adhy` files, and build the list with absolute
     addresses: `node tools/adhy.mjs pack index shelf --base-url https://github.com/you/adhyayan-courses/releases/download/v1/`.
     Commit only `index.json` (or attach it too and use its release address).
4. In Adhyayan: **You → Settings → Library source**, paste the address of `index.json`, Save.
5. **Library → Get more courses** now shows a card for each course with **Download and install**; **Check for update**
   on an installed course compares it with the list. Publishing a newer version is: export, rebuild the list, commit.

The list (`schemas/pack-index.json`):

```json
{
  "format": "adhy.pack-index/1",
  "title": "My courses",
  "packs": [
    {
      "id": "system-design",
      "title": "System Design for Interviews",
      "version": 1,
      "size": 634448,
      "url": "system-design-v1.adhy",
      "sha256": "<sha256 of the .adhy file>",
      "summary": "System design (interview-focused)",
      "lessons": { "written": 9, "total": 136 },
      "tags": ["interviews"]
    }
  ]
}
```

Downloads go through the app on your computer, over https only (every redirect too), at most 128 MB, and must match the
`sha256` in the list before the file is even opened; the files inside are then checked against its `pack.json`.

**Only share what you may share.** Don't publish course files containing copyrighted material you don't have the
right to share. Lessons written by the app from public sources keep their links and attribution; public sample
questions (such as the AWS course's official sample papers) are kept with their source links and publisher; questions
made from your own files are never exported.

**Where courses live.** In the installed app: `~/Adhyayan/library/` (with `ADHY_HOME`, under that folder). With
`npm start` and `npm run desktop`: the repo, unless `ADHY_CONTENT=<dir>` or `npm start -- --content <dir>` names another
folder (the shared `framework/` and problem lists are copied in on first use); `tools/adhy.mjs` takes `--root <dir>`,
`--library` or `ADHY_ROOT`. Bridge endpoints (same token, Origin and Host checks as the rest): `GET /library`,
`GET /library/export?course=`, `POST /library/import` (the file's bytes) → `{ id, preview }`, `GET /library/staged?id=`,
`POST /library/fetch {url, sha256}`, `POST /library/builtin {course}`, `POST /library/apply {id, force}`,
`POST /library/cancel {id}`, `POST /library/remove {course}`, `POST /library/remote {url}`.
