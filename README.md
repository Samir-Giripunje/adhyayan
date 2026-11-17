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
| `framework/` | Kind profiles, archetypes, admission (pre-gate), visual fallback. |
| `atlas/topics/`, `courses/` | Topics with items and sealed forms; compiled courses with their compile inputs, units and migrations. |
| `tools/adhy.mjs` | `validate [--course id] [--phase S,U,T]`  · `migrate-strata` · `compile [dir]` (deterministic: `course.json`, `sketch.json`, phase-S lints) · `architect --goal "<goal>"` (scout → course pass → stage passes → compile → critic → validate through your own `claude`/`codex` login). |
| `desk/.agents/skills/` | `adhy-scout`, `adhy-architect`, `adhy-critic`, `adhy-author`, `adhy-setter` (symlinked into `desk/.claude/skills/`). Start Claude Code in `desk/` to run them interactively. |
| `tests/golden/` | Embeddings, ML and DSA compile inputs with `course.json`, `sketch.json` and `expect.json`. ML and DSA are authored from `tools/golden/{ml,dsa}.mjs` by `node tools/golden/author.mjs`. |

Everything marked **MOCK** on screen (tutor answers, interview judging, sealing) is a prototype stand-in.
Strata's own docs (`DESIGN.md`, `AUTHORING.md`) describe the base this grew from.
