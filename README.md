# Adhyayan (अध्ययन)

A local-first study platform prototype, evolved from Strata (`prototypes/opus/`) to the spec in
`council/ADHYAYAN_SPEC.md` (v0.4.1). Build progress and exit-test results: [BUILD_LOG.md](BUILD_LOG.md).

```bash
npm install                      # once: playwright, ajv, and the two tutor SDKs (pinned)
npm start                        # app + tutor bridge; open the URL it prints (http://127.0.0.1:8741/)
npm test                         # everything: test:core, then test:smoke (about 2 min)
npm run test:core                # node --test over tests/core/, files in parallel
npm run test:smoke               # one Playwright smoke test per screen, light and dark, 6 files at a time
npm run test:quick               # the short loop: core without the slow fake-CLI runs, then smoke in dark only
```

`SMOKE_THEMES=light` (or `dark`, or `light,dark`, the default) picks the themes the smoke tests run in; `test:quick` uses
dark unless it is set. The smoke tests keep the CDN libraries in a cache under the system temp folder, so only their first
run needs the network.

**The learner flow (v2):** Home ("What do you want to learn?" or Continue) → course preview → course path → lesson → practice → result → Next, with everything else under **You**. Next (`#/next/<course>`) opens the next step that can actually be done; it never points at itself or back at the screen that sent the learner there, and when the next lesson isn't written yet it shows the course with a prompt to generate it (Generate → being written → the lesson opens). Engine screens (item kinds, the generation queue, the swarm contract, the old sketch, intake and Strata pages) and the MOCK notice are dev-only: open the app with `?dev=1` (`?dev=0` to leave). See BUILD_LOG.md, "v2".

No build step: plain ES modules plus pinned CDN libraries. The first load needs the network.
Any static server still works (`python3 -m http.server 8741`), but then the tutor is offline and answers are mocked.
Progress lives in the browser's localStorage, which is per origin: keep the same host and port (`npm start -- --port N` to change it).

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
