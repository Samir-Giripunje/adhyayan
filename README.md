# Adhyayan (अध्ययन)

A local-first study platform prototype, evolved from Strata (`prototypes/opus/`) to the spec in
`council/ADHYAYAN_SPEC.md` (v0.4.1). Build progress and exit-test results: [BUILD_LOG.md](BUILD_LOG.md).

```bash
python3 -m http.server 8000      # from this folder, then open http://localhost:8000
npm install                      # once: playwright@1.48.2 (uses the cached chromium-1140)
npm run test:core                # node --test over tests/core/
npm run test:smoke               # one Playwright smoke test per screen, light and dark
```

No build step: plain ES modules plus pinned CDN libraries. The first load needs the network.

| Path | What |
|---|---|
| `app/core/` | Pure logic (no DOM, no storage): rules, grading, planners, the Strata legacy adapter. Runs in the browser and in Node. |
| `app/`, `app/views/` | Shell, store and screens (Preact + htm). |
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

Everything marked **MOCK** on screen (tutor answers, interview judging, sealing) is a prototype stand-in.
Strata's own docs (`DESIGN.md`, `AUTHORING.md`) describe the base this grew from.
