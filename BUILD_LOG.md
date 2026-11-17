# Adhyayan build log

Spec: `council/ADHYAYAN_SPEC.md` v0.4.1, §16. Base: `prototypes/opus/` (Strata), copied unchanged in the first commit.
Phase A covers steps 0–2 and Phase B steps 3–4. Commands run from `prototypes/adhyayan/`.

## Step 0 · Seams

| Exit test (§16) | Command | Result | Notes |
|---|---|---|---|
| No literal `embeddings` in `app/` | `grep -rnil embeddings app/` (also `tests/core/core-modules.test.js`) | **pass** | Case-insensitive, stricter than the spec. Topic ids, titles and crumbs now come from `content.primary` and the roadmap. |
| ≥ 1 core test per module | `npm run test:core` | **pass** (24/24) | 9 modules in `app/core/`; a meta-test fails if a module lacks `tests/core/<module>.test.js` or touches `window`/`document`/`localStorage`/`location`. |
| Smoke passes light and dark | `npm run test:smoke` | **pass** (36/36) | 18 screens × 2 colour schemes. Each test asserts the brand, the MOCK banner, the theme's body background token (`#eceeea` / `#0b1424`) and zero page or console errors. |
| Strata content renders via a legacy adapter | covered by smoke + `tests/core/legacy.test.js` | **pass** | `app/core/legacy.js` (`adaptStrata`, `primaryTopicId`, `crumbsFor`) turns `strata.topic/1` files into the content the views read. |

Build items: navy/gold tokens (Appendix F.4, Kintsugi's light values, bluer dark theme); gold only on verified states (Proven/Retained badges, Retained rings, map fills); navy primary buttons and action fills; L1–L6 navy ramp readable as text (AA) in both themes; Devanagari wordmark अध्ययन with a Noto Serif Devanagari fallback; MOCK banner on every screen. Pure logic moved to `app/core/`: `util`, `rules`, `algos`, `grade`, `predicate`, `legacy`, `dpp`, `quests`, `doubt`.

## Step 1 · Schemas, validator, migration

| Exit test (§16) | Command | Result | Notes |
|---|---|---|---|
| Embeddings validates (0 blocking lints for its phase) | `node tools/adhy.mjs validate` · `tests/core/lint.test.js` | **pass** | 62/62 files match their schemas; 0 blocking. Phases: S on the course, U on the 3 drafted units, T pending (no topic is stocked until step 4). Output equals Appendix D.1: L4 100% × 3; L10 max 36 min; L11 5/6/6 topics, 12/14/14 KCs; L13 `o1 ← 1.2, 1.3; o2 ← 1.4, 1.5, 2.2, 2.3, 2.5, 2.6; o3 ← 1.1 (via 3.5), 2.4, 3.1, 3.3, 3.5; o4 ← 3.6`; L14 none generated-only; L16 pending (once stocked); L22 26, 32, 28. The browser runs the same `lint.js` (Notebook › Swarm contract; smoke asserts "0 blocking"). |
| F7 | `tests/core/migrate.test.js` | **pass** | Strata progress → `adhy.progress/1`: XP, receipts and exposure identical; legacy `q:q-cp1-cos` and `ex:ex-cosine-faded` mark `quiz:emb-cosine:1` and `first-pass:emb-cosine` paid, so they pay 0; the input is not mutated; idempotent. The browser import is smoke-tested: the original key is untouched and a reload does not duplicate events. |
| F8 | `tests/core/migrate.test.js` | **pass** | (embeddings, intermediate, b-metrics, after_block 3) → (emb-metrics, `blk-emb-metrics-04`); the bridge sits right after that block, disappears on revert, returns on reapply, and keeps its position after a revision appends blocks. |
| All 40 KCs and old item ids present | `tests/core/migrate.test.js` | **pass** | 2 identical + 15 narrowed + 23 new = 40 (12/14/14 per unit). All 126 old ids present (29 checks, 5 predicts, 11 visuals, 14 checkpoint, 33 DPP, 14 proof, 7 exercises, 9 interview, 4 cases). Topic minutes reproduce D.1 (366 total). |
| Each schema has a valid and an invalid fixture | `tests/core/lint.test.js` over `tests/schemas/` | **pass** | 28 schemas × 2 fixtures; each invalid fixture breaks exactly one rule. |

Also: core 69/69, smoke 38/38 (adds the store import and in-browser validation). Built: `schemas/` (§13 as JSON Schema 2020-12, closed, status variants by `oneOf`), `framework/` (profiles from §9.2/F.1, the five §3.4 archetypes, pre-gate admission, visual fallback), `app/core/lint.js` (Ajv shape + L1–L23 by phase), `app/core/contracts.js`, `app/core/migrate.js`, `app/core/compile.js` (Kahn order, the §4.3 tier rule and sections-first units, which the migration needs to build the course; step 2 completes it), `tools/adhy.mjs validate | migrate-strata`, the store migration, and the migrated course in `atlas/` and `courses/embeddings-semantic-search/`.

## Step 2 · Compiler and golden fixtures

| Exit test (§16) | Command | Result | Notes |
|---|---|---|---|
| Each golden `course.json` reproduced byte for byte, twice | `tests/core/golden.test.js` · `node tools/adhy.mjs compile tests/golden/<case>` | **pass** | embeddings, ML, DSA. Recompiling leaves every golden file unchanged; `sketch.json` also reproduces and validates. |
| `expect.json` matches §14, including each topic's order and each unit's `halfway_after` | `tests/core/golden.test.js` | **pass** | Order, units, halfway points, tiers per stage, route KCs, modes, the P2a/P2b split, P4's 30 stubs against an estimate of 28, and both recall projections match §14 and Appendix D exactly (spec values are transcribed in the test, not read back from the compiler). Closed-form components match §14 exactly except the per-paper unit-test rounding (I4) and two DSA learning-side figures (I5, I6); every printed week figure is within 0.2 (table below). |
| Every aggregate equals its topic-level sum; a micro code topic fails L10 | `tests/core/golden.test.js`, `tests/core/lint.test.js` | **pass** | Unit KCs, stage route KCs, modes (also DSA per stage), lesson and review minutes are re-summed from the stubs. A micro topic with `mode_hint: code` fails L10. |
| Each phase-S lint has a failing fixture | `tests/core/lint.test.js` | **pass** | 16 fixtures (L1, L2, L3, L5, L6, L9–L15, L17, L19–L21), each one targeted mutation of the compiled embeddings golden; a meta-test fails if a phase-S lint lacks one. |
| An oversized section is DP-split and a 2-topic section merges | `tests/core/compile.test.js` | **pass** | 11 topics → 5 + 6 (tie broken to the smaller cut vector); 2 topics merge into the smaller neighbour (ties to the earlier); 8 topics × 4 KCs (> 25) splits 4 + 4; a ≤ 2-topic course is one unit. |

Closed form against §14 (s = 0.40 unless stated; weeks include the +1 for the final's gap):

| Case | Tests · total (§14) | Weeks (§14) | Binding |
|---|---|---|---|
| Embeddings 4 × 60 | 365 · 1,025 (365 · 1,025) | 6.02 (≈ 6) · s 0.30: 6.07 (≈ 6.1) · 4 × 120: 3.44 (≈ 3.4) | time · tests · time |
| ML 4 × 90 | 2,483 · 6,656 (2,467 · 6,640) | 22.33 (≈ 22.3) · s 0.30: 23.99 (≈ 23.8) · 4 × 120: 16.85 (≈ 16.8) · 4 × 180: 11.47 (≈ 11.4) | time · tests · time · time |
| DSA 5 × 90 | 3,716 · 6,959 (3,702 · 7,362) | 21.64 (≈ 21.6) · s 0.30: 28.53 (≈ 28.4) · 5 × 120: 16.48 (≈ 16.4) | tests throughout |

Also: core 109/109 (14 golden), smoke 38/38. Built: `app/core/compile.js` (Kahn order, tiers, merges, DP split with tie-break, stages from passes, halfway, sketch), `app/core/closedform.js` (§14 arithmetic, recall projection, the 9 G1 cells), `adhy compile`, `tools/golden/` (ML and DSA tables plus the author script), `tests/golden/{embeddings,ml,dsa}`. `migrate-strata` now compiles through `compile.js`, and the live embeddings course equals the golden plus `resolution.written`.

## Step 3 · First real architect run (skeleton only)

| Exit test (§16) | Command | Result | Notes |
|---|---|---|---|
| Each run yields a skeleton with 0 blocking phase-S lints, or a gap list naming the lints | `node tools/adhy.mjs architect --goal "System design (interview-focused)" --daily 90 --days mon,tue,wed,thu,fri --level some --depth working` · `node tools/adhy.mjs validate --course system-design` | **pass**: 0 blocking phase-S lints, 312/312 files schema-valid | Every phase-S lint passes on the first compile (L20: 4 sources). The architect exits 1 because the critic still had 9 blocking findings after its 2 rounds (17 → 9). Per §4.2 they are a visible gap, in `courses/system-design/findings/2.json` and the run report. |
| ″ on "Machine Learning" | `node tools/adhy.mjs architect --goal "Machine Learning" --id machine-learning --out tests/architect/machine-learning --target job --daily 90 --days mon,tue,thu,sat` | **pass**: 0 blocking phase-S lints | L20 warns (2 sources < 3 for field scope). Critic 12 → 8 blocking, kept as a gap list. Saved outside `courses/` as evidence and never shown in the app. Shape: 8 stages, 24 units, 115 topics (81 must / 17 recommended / 17 optional), route 98, ≈ 25.9 weeks estimated at 90 × 4. The §14.2 golden has 7 stages, 19 units, 112 topics and ≈ 22.3 weeks; the run is not expected to reproduce it. |
| Tokens vs §11.5 | the run report `runs/architect-1.json` (per call: model, tokens, seconds) | **measured** (table below) | System design: 2.09M input (117k fresh + 461k cache read + 1.51M cache write) and 425k output over 20 calls in 63 min. ML: 0.71M input and 259k output over 19 calls in 41 min. F.3's 30k + 10k per stage pass holds for ML's inputs (36k), but System design's stage passes take 121k each: the source digest, one source being a 248-section book, rides along with every call. |
| Edge precision on 20 hand-labelled edges | `courses/system-design/runs/edge-labels.json` · `tests/core/architect-run.test.js` | **0.85** (17/20) | A deterministic sample: every 7.4th of 148 `requires` edges. The 3 false edges should be `suggests`: sagas → payment case, partitioning basics → event streaming, NoSQL/BASE → key-value stores. The critic independently flagged the first. Labels are mine (remove-and-ask, §4.4), for the user to re-label. |
| The user's skeleton saved for steps 8 and 11 | `courses/system-design/` · `atlas/topics/sd-*` (134 stubs) · `courses/index.json` | **pass** | Intent, sources, candidates, course pass, 8 stage passes, course, sketch, 29 unit stubs, 2 findings files, the run report and the edge labels. `tests/core/architect-run.test.js` re-validates it, re-compiles it byte for byte, and checks each stub. |

**How it ran: headless.** The probe (`claude -p --safe-mode --tools "" --no-session-persistence --output-format json --json-schema …` on a tiny job) succeeded under the user's own login: no API key, model claude-opus-5-5. Each skill's SKILL.md is the system prompt (`--system-prompt`), the job inputs go on stdin, and the bundled job schema forces the output's shape, which Ajv then re-checks; an invalid reply is retried with its errors, up to 3 times. The critic runs on the other vendor, as §4.2 asks: `codex exec --sandbox read-only --ephemeral --skip-git-repo-check --json --output-schema … -o …` with reasoning effort high (gpt-6.1-sol). Every flag above exists in the installed CLIs (claude 2.1.325, codex-cli 0.167.1). The first System design attempt died at the course pass: my schema bundler had stripped properties named `title`, making the schema unsatisfiable, and the CLI's structured output refused it. That was fixed, a regression test added, and the run redone. The committed run is the second attempt.

| Role (System design) | Calls | Input | Output | Time | F.3 estimate |
|---|---|---|---|---|---|
| scout · propose + map | 2 | 41k | 56k | 6.6 min | intake + scout 15 + 4k |
| architect · course pass | 1 | 18k | 4k | 40 s | 12 + 4k |
| architect · stage passes | 8 | 970k | 202k | 32 min | 8 × (30 + 10k) with the critic |
| architect · repairs (critic round 1) | 7 | 944k | 136k | 15 min | (re-runs of stage passes) |
| critic (codex) | 2 | 117k | 27k | 8.8 min | included above |

**System design (interview-focused): the shape.** The course is "System Design for Interviews": archetype `field`, field scope, target interview, Working depth, 90 min × 5 days.

- **Fork:** *Interview core* (60–80 h) was chosen over *Fast track* (30–42 h) and *Senior/staff depth* (95–125 h).
- **Outcomes:** o1 estimate capacity · o2 scope a vague prompt · o3 choose and justify storage · o4 scale the request path · o5 find failure modes and specify reliability · o6 run a full interview under time.
- **Exclusions (7):** OO/low-level design, auth protocols in depth, the full cloud-patterns catalogue, storage hardware, containers and Kubernetes, ML system design, and vendor configuration.
- **Sources (4, all fetched and hashed):** roadmap.sh/system-design (27 sections, 147 entries), the System Design Primer, Karan Pratap Singh's *System Design* (248 sections) and awesome-system-design-resources. 187 candidates.
- **Totals:** 134 topics (5 micro, 113 standard, 16 big), 361 KCs, 3,440 lesson minutes. 81 must, 9 recommended, 44 optional, so a route of 90.
- **Cadence:** mocks end + every 2 stages; an interview round on each non-foundation stage. Forecast ≈ 20.1 weeks (p90 26.1), time binds, a model estimate.

| Stage | Title | Topics · KCs | Must / rec / opt | Modes q/p/c | Units (topics) |
|---|---|---|---|---|---|
| sd-p1 (foundations, claimable) | How a request travels the web | 11 · 30 | 5 / 1 / 5 | 9/2/0 | U0 request path (6), U1 speed and APIs (5) |
| sd-p2 | The interview framework and estimation | 12 · 29 | 11 / 0 / 1 | 7/5/0 | U2 framework (4), U3 estimation (5), U4 design flow (3) |
| sd-p3 | Scaling the request path | 16 · 39 | 10 / 2 / 4 | 11/3/2 | U5 scale out (7), U6 edge and gateway (4), U7 protect and assemble (5) |
| sd-p4 | Caching | 11 · 29 | 7 / 0 / 4 | 7/2/2 | U8 fundamentals (4), U9 write strategies (4), U10 scaling caches (3) |
| sd-p5 | Data storage and distribution | 24 · 62 | 18 / 1 / 5 | 18/4/2 | U11 relational (4), U12 NoSQL (7), U13 replication (4), U14 consistency (3), U15 partitioning (6) |
| sd-p6 | Asynchronism, messaging and real-time delivery | 17 · 42 | 10 / 2 / 5 | 12/4/1 | U16 messaging (6), U17 delivery (4), U18 real-time (4), U19 data flow (3) |
| sd-p7 | Reliability, availability and coordination | 21 · 53 | 9 / 3 / 9 | 14/5/2 | U20 availability (6), U21 resilience (4), U22 coordination (5), U23 operations (6) |
| sd-p8 | Case studies and mock interviews | 22 · 77 | 11 / 0 / 11 | 15/4/3 | U24 core cases (6), U25 social and real-time (3), U26 media and location (4), U27 reliable money (3), U28 mocks (6) |

The remaining critic gap (9 blocking), unresolved after its second round:

- **4 tier and edge judgements:**
  - DNS and push/pull CDN serving o4;
  - API gateway and consistent hashing serving o6;
  - three hard prerequisites (SPOF ← availability arithmetic, WebSockets ← polling, payment case ← sagas).
- **5 precision points:**
  - "invalidate before acknowledging" is not enough for read-your-writes;
  - "delivered to exactly one consumer" ignores redelivery;
  - "no acknowledged write is lost" needs durable acknowledgement and a safe failover;
  - the mocks allot 40 minutes while their KC asks for 45;
  - the URL-shortener mock asks for non-guessable codes that the key-generation lesson never teaches.

These are stubs, not lessons. The author's novice simulation and the critic (G4) re-check every KC before a lesson is written (steps 10–11), and step 8's diffs let the learner accept or reject the tier links.

Built:
- **Skills:** `desk/.agents/skills/{adhy-scout, adhy-architect, adhy-critic, adhy-author, adhy-setter}/SKILL.md`, symlinked into `desk/.claude/skills/`. The architect skill covers the course pass, stage passes and repairs, and spells out every phase-S lint as a rule.
- **Pure modules:** `app/core/intake.js` (the chip parser, step 8's intake reuses it) and `app/core/scout.js` (roadmap.sh JSON and Markdown TOC importers, spine, candidate normalisation, citation checks).
- **Tools:** `tools/agent.mjs` (headless runner: probe, schema bundling, retries, token accounting, output cache) and `tools/architect.mjs`. The orchestrator runs scout → course pass → stage passes (one after another) → compile → prechecks → lint repair → critic → critic repair → validate. It then writes the course, unit stubs, atlas stubs and findings.
- **Compiler fix:** spine falls back to cited roadmap entries (S3-12), and `adhy compile --units` rewrites compiler-owned stub units.
- **Tests:** `tests/core/{intake, scout, architect, architect-run}.test.js`. The orchestrator is tested with fake agents: the lint-repair loop, critic routing, the gap list and the files written.

Tests at this step: core 128/128 (19 new), smoke 38/38. The Notebook contract smoke test now requires "0 blocking" for every course in `courses/index.json`.

## Step 4 · Course layer and renderers

| Exit test (§16) | Command | Result | Notes |
|---|---|---|---|
| Map shows 3 units and 17 topics | `npm run test:smoke` (`tests/smoke/course.test.js`, "Embeddings map shows 3 units and 17 topics…") | **pass**, light and dark | 3 unit brackets, 17 topic chips, 14 of them must (navy). A chip opens its why drawer ("Must: o1 …"); the Topics zoom lists 17 rows. The System design map is checked the same way against its own `course.json`. |
| One item of every kind renders and grades (smoke, both themes) | `tests/smoke/course.test.js`, "One item of every kind renders and grades…" | **pass**, light and dark | `#/kinds` draws one real public U1 item per kind (17/17) through the 8 renderers. The test answers each through the UI with its key and asserts "correct". `code` and `debug` run the reference solution in Pyodide against visible plus held-out tests; `design` and `explain` get the MOCK rubric judge and never count toward proof. |
| G0 rejects an unregistered kind | `tests/core/stock.test.js` ("G0: …") · smoke (same test) | **pass** | An item of kind `hologram` fails the item schema (Kind enum), the stock rules ("no registered renderer") and lint L23 (a failing fixture on a stocked topic). The renderer refuses it on screen. `app/core/items.js` maps all 17 kinds to the 8 renderers. |
| U1 meets §7.6 with ≥ 6 kinds | `node tools/adhy.mjs validate` · `tests/core/stock.test.js` ("step 4 exit: …") | **pass** | G1: 5/5 topics meet every §7.6 quota and §5.1 lesson minimum. U1 uses all **17 kinds** (practice alone: 5, 5, 7, 6 and 7 kinds per topic). Table below. |
| Lints that switch on for stocked topics and units | `node tools/adhy.mjs validate` | **pass**, 0 blocking | Phase T: L7 pass (5 stocked topics), L8 pass, L18 pass (96 anchors), L23 pass (17 kinds). Phase U: L16 pass (1 stocked unit: forms A and B disjoint, each holding its full contract), L4 100% × 3, L22 26, 32, 28. Phase S unchanged. |
| G2 (beyond the exit tests): every key reproduces | `node tools/stock-check.mjs atlas/topics/<t>` · `tests/core/stock.test.js` | **pass** | 55 Python runs: every numeric, predict_output, trace and estimate derivation reproduces its key; every code item's reference passes its visible and held-out tests; every starter fails one. |
| G3 (beyond the exit tests): blind solve | a fresh-context solver agent over 126 gradable U1 items, scored with `gradeItem` | **126/126** agree with the keys | It flagged 4 items (2 migrated, 2 new) and a position bias (58 of 67 single-answer keys were option "a"). All fixed: interpretations S4-9 and S4-10. |

U1 after the top-up (status `stocked`; Lab checks `emb-cosine/lab-a` and `lab-b`):

| Topic | Size · mode | Parts · beats · blocks | Doubts | Practice (L1/L2/L3) | Exit | Form A · B | Transfer | Items (migrated) |
|---|---|---|---|---|---|---|---|---|
| 1.1 emb-keyword-gap | micro · quiz | 1 · 1 · 8 | 2 | 6 (2/2/2) | 2 | 2 · 2 | 2 | 14 (2) |
| 1.2 emb-features | std-2 · quiz | 1 · 2 · 13 | 5 | 11 (3/4/4) | 3 | 4 · 4 | 4 | 26 (0) |
| 1.3 emb-cosine | big · code | 2 · 4 · 33 | 11 | 14 (4/5/5) | 4 | 6 · 6 (5 predicts + 1 Lab check each) | 6 (5 + 1 code) | 36 (9) |
| 1.4 emb-model | std-3 · quiz | 1 · 3 · 18 | 6 | 12 (3/5/4) | 3 | 6 · 6 | 6 | 33 (2) |
| 1.5 emb-search | std-2 · prediction | 1 · 2 · 14 | 5 | 11 (3/4/3) | 3 | 4 · 3 | 3 | 24 (4) |
| **U1** | | 6 parts · 12 beats · 86 blocks | 29 | 54 | 15 | 22 · 21 | 21 | **133 (17 migrated, 116 new)** |

E.4 plans ≈ 130 items with ≈ 114 new; U1 has 133 with 116 new. The extras are 2 judged items (`design`, `explain`) and 1 extra practice item per std-2 topic. The 7 new KCs got their own beats: 1.2 one, 1.3 three (and a second part), 1.4 two, 1.5 one. 1.1 and 1.4 gained the worked examples L7 asks for. New blocks are appended after the migrated ones. Old block ids never move, and `tests/core/migrate.test.js` now asserts this: drafted topics still equal the migration output exactly, and stocked topics keep every migrated block (id, content, order) and every migrated item (only a derivation added, or a revised version).

How the top-up ran: five fresh-context subagents, one topic each, each acting as `adhy-author` then `adhy-setter` from the step-3 SKILL.md files. Each wrote only to `desk/jobs/u1-<topic>/out/` and iterated until `tools/stock-check.mjs` passed. I acted as the Referee: `node tools/adhy.mjs integrate desk/jobs/u1-<topic>` re-checks, overwrites `est_seconds` from the profiles and copies into `atlas/`. Then came the blind solve (G3) and the fixes. Harness-measured subagent tokens (input + output over every turn, so not comparable with F.3's per-call figures): 190k, 247k, 264k, 227k and 250k = 1.18M for the five topics; the solver used 100k.

Built:
- `app/course-loader.js`: `loadCourses()` reads every course in `courses/index.json`, its units, Labs, sketch, architect passes and migration, plus each placed topic's `topic.json` and public `items.json`. Sealed forms are never loaded by the UI.
- `app/views/course.js`: the Courses index (`#/c`) and the Course map (`#/c/<course>`). The map has stage bands (dashed when provisional, collapsed for a one-stage course), unit brackets with a halfway marker and an exam diamond, and tier chips: must is solid navy, recommended is navy at 55%, optional is dashed. It also has evidence glyphs, a why drawer (tier rule, outcome and `via` path or score terms with the lens reason, requires with reasons, KCs, sources), three zooms (Stages · Units · Topics), the budget, the outcomes and the forecast labelled "estimate".
- `app/views/unit.js`: the Unit page (`#/c/<course>/u/<unit>`). It shows the concept map, bench, capstone (L4 coverage), topics with tiers, sizes, modes and status, the halfway-check row, the unit-test paper computed from the contracts, the Lab, and Interview and Field counts.
- `app/views/topic.js`: the Lesson (`#/c/<course>/t/<topic>`), with:
  - a sticky parts rail;
  - parts and beats, every block wrapped with `data-block-id`;
  - bridges placed after their anchor block, through `placeBridges`;
  - an exit ticket of real items that retries a wrong slot with an unseen L1–L2 practice item;
  - a recap card, Go deeper (depth-thread stubs say "Queued until your agent is connected: run /adhy-work"), "Practise this now" (extra practice, no XP), and previous/next.
  - A stub topic says it is queued and shows the architect's stub honestly.
- `app/views/items.js` and `app/core/items.js`: the 8 renderers (`choice`, `value`, `order`, `match`, `grid`, `parts`, `code`, `text`) and graders for all 17 kinds:
  - keys, tolerances and `common_wrong`, string outputs, and big-O pairs (factor order ignored);
  - partial credit for match, trace and passage;
  - code graded by visible tests on Run and held-out tests on Submit, in Pyodide;
  - judged kinds through the MOCK keyword judge, with quotes;
  - rung pips, confidence chips, and logged L2 and L3 hints.
- `app/visuals.js`: the 10 generic visual kinds (`calc`, `flow`, `trace-table`, `array`, `tree`, `compare`, `graph`, `matrix`, `plot`, `timeline`), data-driven and registered next to Strata's 11 widgets. Each exposes state variables for task predicates. `app/core/expr.js` is the safe expression evaluator behind `calc` and `plot`. `#/kinds` shows one sample of each (`framework/visual-samples.json`), and the smoke test asserts each task is false at the start and true after one deliberate input (G6).
- `app/core/mermaid.js`: parses the Mermaid flowchart subset the units use, generates a map for stub units from in-unit `requires`, and lays it out by longest path. Concept maps render as navy SVG with tier styling, and the source is one click away.
- `app/core/stock.js` and `tools/stock-check.mjs`: G1 (§7.6 quotas, §5.1 lesson minimums) and the item well-formedness rules; G2 re-runs derivations and code tests in `python3`.
- `adhy integrate` (Referee merge), and the G1 report in `adhy validate`.
- The tutor understands atlas topics: doubts match their anticipated doubts, and a patched bridge carries `{topic, block}`.
- Header: Today · Course · Practice · Items · Notebook.

Tests: core 145/145 (17 new since step 3, and 3 Phase A tests updated for a stocked U1: lint expectations, migration append-only, the phase-T fixture moved to a drafted topic). Smoke 56/56: 38 Phase A screens plus 18 course-layer tests (9 per theme). The course-layer tests cover the courses index (both courses), the Embeddings map, the System design map (8 stages, 29 units, 134 topics), Unit 1, the lesson, bridges by block id and F8, a stub lesson, every item kind, and the 10 generic visuals. The item-kind test needs the network once for Pyodide (≈ 10–15 s per theme).

## Step 5 · Day planner, ledger, Abhyas

| Exit test (§16) | Command | Result | Notes |
|---|---|---|---|
| F1, F2, F11, F14, F16, F18, F21, F23, F24, F25, F27, F28, F29, F30, F32, F36, F37, F38, F41 | `node --test tests/core/planner.test.js` | **pass** (21/21, incl. the pace line and K lookup) | Pure planner over synthetic models (`tests/core/synth.js`), the live embeddings course (F24, F25, F29) and the ML golden (F2). Every fixture asserts the spec's numbers: F1 b − h = 15; F2 38 + 14 ≤ 69 and 7.3 stopped by the ceiling (and by time at K 8); F36 R_day 15, 25 deferred, one-topic contract ≤ 13, Σ ≤ 30; F37 2 + 7 + 8 + 13 = 30; F38 1.353; F41 h 12 → 0 with surplus 40, and 6 not 9 after a short paper day. |
| F6 | `node --test tests/core/assemble.test.js` | **pass** | Frozen manifest validates against `adhy.set/1`; a reload reads the manifest, not a re-draw (same items, versions, seed); a newly studied topic goes to a new set. |
| F10 | `node --test tests/core/ladder.test.js` | **pass** | Faded `code` at L1 under pattern-track and `assert_reason` at L4 both pass `kindAllowed` and the item schema; independent code at L1 and assert–reason at L1 do not. |
| F31 | `node --test tests/core/walk.test.js` | **pass** | A real walk of embeddings at 30 × 4: U1 opens by the floor ("evidence 111.5 > 96; tests 0%"), Σ e(U2) = 128.7, 1.3 (e 60.5) admitted inside the opened unit, U2 opens by the floor only after U1's test is sat, at a trailing share ≤ 0.40. |
| Demo clock walks U1 at D = 60 and at D = 30 | `tests/core/walk.test.js` (two tests) | **pass** | `app/core/walk.js` drives the real planner, assembler, blueprint and evidence day by day with a scripted learner over U1's real stock: lessons → sets → halfway check → unit test (one 26-minute part at D 60; 1.3 is Lab-checked first at D 30) → Lab check → weekly recall. All five U1 topics end with full proof on a later day than Practiced; `proof-code:emb-cosine` pays 7 × 16 − 35 = 77; no key pays twice. |
| No plan exceeds D_day | `tests/core/walk.test.js`, `planner.test.js` | **pass** | Both walks and F31 assert `plan.total ≤ D_day` every study day; F1, F24, F25, F29, F36, F37 assert their own totals. Every event the walker emits validates against `schemas/event.json`; every set manifest against `set.json`. |
| UI (smoke, both themes) | `npm run test:smoke` (`tests/smoke/plan.test.js`) | **pass** | Today: a why on every plan line, pace line, hands-on time, a budget chip rebuilding the plan within D_day (`budget.change` + a new `plan.day`). A real lesson through the UI (checks → "Done with this beat" → exit ticket) and a Session Set from Abhyas make 1.1 Practiced, with the receipt. Abhyas: ladder pips, scope chips, Forge, "Log what I studied" → `study.claim`. A 13-day absence: welcome-back, one test offer, Review more re-plans reviews. |

Built:
- **`app/core/fsrs.js`**: a port of ts-fsrs 6.0.0's FSRS-6 long-term scheduler (`enable_short_term: false`, no fuzz), so the browser needs no bundler. Checked against the library on 36,000 random transitions: stability, difficulty, due, interval, lapses and retrievability identical. Fixtures 3/14/57/196/586, 2/4/9/15, 8/66/397 and the next-day 7.3153 are in `tests/core/fsrs.test.js`.
- **`app/core/evidence.js`** (the ledger reducer, `adhy-core@1`): study ledger (beats, parts, studied), one rating per KC per day (lowest wins), Practiced (a)(b)(c), Proven (concept/prediction, code), Retained by qualification, kept claims, exposure, sets, papers, trailing day stats, and the §8.5 keys (`quiz`, `first-pass`, `redeem`, `proof`, `proof-code`, `retained`, `retained-code`, `review`) with the 12-new-KC daily cap. Legacy `strata-core@1` receipts stay; their keys mark the mapped adhy keys paid (F7).
- **`app/core/planner.js`**: §6.1 budget (R_day, P, S, h with trailing surplus), §6.2 one reservation pass (FIXED → S1 loop → repairs → unfinished → admission → sets → leftover), §6.3 admission (first-topic rule, ceiling, 14-day review forecast on the FSRS Good path, unit-grain guard with floor and trailing share), §6.5 caps (one long + one short paper, room-class waits ≤ 14 days then proof path, long-paper day rule, debt rule, welcome-back), sittings, Keep going, the longer-day offer, and the §6.3 pace line.
- **`app/core/obligations.js`**: §6.4 obligations and triggers (started-paper parts, held weekly recall, retests, unit tests incl. stuck and claimed topics, Lab checks, recall/stage/final with merging and the C counter, mocks), Retained eligibility and the hold (§8.4).
- **`app/core/assemble.js`**: Session Set manifests (§7.2: c_t, rung targets, unseen first, ≥ 2 kinds, coverage, interleave a–d, stretch, S cut keeping coverage, order), the halfway check (§7.3), review items (§8.3), Forge (§7.7), the "Log what I studied" matcher.
- **`app/core/ladder.js`** (§7.4–7.5), **`app/core/model.js`** (plan model from course + atlas), **`app/core/cal.js`** (local days from 04:00, weekdays, slots), **`app/core/walk.js`** (the deterministic learner walk; step 7's gate can reuse it).
- **Screens:** Today (`#/`): day plan with chips for today's budget and the sitting, a why on every line, status from the ledger, Keep going, Review more, the longer-day offer, Coming up, the pace line, hands-on time, evidence strip, receipts. Abhyas (`#/practice`): scope chips, Session Sets (`#/practice/<set>`) with rung pips, doubt-as-help, early exit, ladder overrides, the halfway check, repairs, Forge, "Log what I studied". Reviews (`#/review`). Lab (`#/c/<c>/u/<u>/lab`): practice code items, Lab exercises, a hands-on logger. Settings gains the study budget (D, days, R, s, slot). The lesson records beats (`lesson.beat`, `study.encounter`) and exit-ticket slots (`graded`).
- Removed: the Strata DPP (`core/dpp.js`, `views/dpp.js`), its quests and the Strata proof check. `#/dpp` opens Abhyas; `#/proof` says proof moved to unit tests. The header reads Today · Course · **Abhyas** · Items · Notebook.

Tests at this step: core 199/199 (56 new: planner 21, walk 4, evidence 5, assemble 5, ladder 4, fsrs 4, cal 2, model 2, obligations 3, blueprint 4, analysis 2; the DPP and quests tests were removed with their modules). Smoke 64/64 (8 new: 4 per theme).

## Step 6 · Exams and analysis

| Exit test (§16) | Command | Result | Notes |
|---|---|---|---|
| F3, F4, F5, F12, F13, F15, F17, F19, F20, F22, F26, F33, F34, F35, F39, F40, F42 | `node --test tests/core/exams.test.js` | **pass** (16/16) | F5 + F12, F19 + F35 and F34 + F42 share walks over synthetic courses (`synthStock`) driven to completion by the real walker. F42 also has its own exact share test: 75 ÷ 240 = 31% → "Next unit waits: tests took 31% of the last 14 days, limit 30%", then 62 ÷ 240 = 26% on the same weekday 14 days later. F15: 480 → 192; 82 + 59 = 141 runs; the 85-minute mock waits and runs as proof path after 14 days; a due unit test runs regardless. F20: retained-code pays the code award minus the concept award; no key twice. |
| F9 | `exams.test.js` (core) · `npm run test:smoke` (`tests/smoke/exam.test.js`, both themes) | **pass** | Core: `buildContext` throws on item data while a check is open. Smoke: in the hall "Raise a doubt" is gone and "Flag this question" records `paper.flag` locally. The mocked tutor transport log carries no item id. Flags reappear on the analysis page as doubts with an "Ask about it" button. |
| Demo clock: U1 test proves 4, fails 1 → repair → retest → Today changes; 1.3's Lab check gives Proven | `tests/core/walk.test.js` ("step 6 demo clock") · `tests/smoke/exam.test.js` | **pass** | Core: the walker's learner fails 1.4 on form A. The analysis proposes a repair, Today plans it, the form-B retest falls due ≥ 1 study day after the repair and proves 1.4, and 1.3 is Proven (code) through its Lab check. Smoke: the real U1 paper is sat through the UI (20 items, palette, mark for review, a flag). The analysis shows 4 "→ Proven" and 1.4 "not proven: retest after repair". The review pass runs before solutions, one cause is confirmed with a tap, and after "Accept and update Today" Today shows the repair. |
| No negative marking | `grade`/`analyse` (+1 / 0 per item) · smoke ("marks (+1 / 0, never negative)") | **holds** | Blanks score 0, and time-outs are classed "time". Evidence uses per-item correctness only. Every paper header says "no negative marking". |

Built:
- **`app/core/blueprint.js`** builds the eight blueprints as `adhy.blueprint/1` objects: unit-test, retest, lab-check, weekly, recall, stage, final and mock.
  - **Contracts.** Each full contract comes from form A, or from form B for retests and Lab-check retries. Retained contracts come from the transfer pool: concept 2 MCQs a KC or n + 1 predicts, code its transfer code item. Audits use an unseen L2 item. Recall-class papers sample transfer contexts first.
  - **Selection.** Unseen items only; static > frozen > generated. A topic with no unseen full contract becomes "fresh assessment pending".
  - **Order.** Sections run A mcq → B predict → C, easy → hard. Answer order is shuffled per attempt.
- **`app/core/analysis.js`** produces the report: score, accuracy n/N, attempt rate and time; the topic table; results by rung and by kind; coverage; and a trend over the last 3 papers of that kind. Each lost item gets a suggested cause in precedence order. It proposes ≤ 3 actions ranked by marks lost × tier weight. A failed topic always gets a repair → retest, and actions over 30 minutes arrive as diffs. A labelled MOCK narrative closes the report.
- **Exam hall.**
  - `#/test/start/<obligation>` fetches the sealed forms for its topics on demand, assembles the paper, then freezes it with `paper.created` and `paper.meta`.
  - `#/test/<attempt>` runs one part. Its exposure is recorded on `paper.started`, and later parts run on consecutive study days.
  - The hall has the CBT palette (5 states), section tabs, a timer that submits at time-out, time per item, answer changes, mark for review, blanks, and confidence defaulting to "think so".
  - **Flag this question** replaces the doubt button. **Get help** ends the attempt as assisted.
  - A part left open on a later day is closed and graded.
- **Analysis** (`#/analysis/<attempt>`) runs the review pass before showing solutions, then the report. A cause is confirmed with one tap. A disputed key voids the item. Flags show as doubts. Actions over 30 minutes show accept/reject (`plan.diff`). **Accept and update Today** rebuilds the plan. There is also a revision sheet page (`#/revision/<obligation>`).
- **Evidence.**
  - Proven (concept/prediction) needs a later day than Practiced, no help, the full contract, every KC correct (not "guess"), and ≤ 1 wrong (0 when the contract has ≤ 2 items).
  - Proven (code) comes from the Lab check, before or after the prediction proof.
  - Retained is earned per qualification. Kept or un-claimed claims come from the audit, failed contracts lead to retests, and voids are recorded.
  - XP: `proof`, `proof-code`, `retained`, `retained-code` and `review`. Paper wrappers, audits and failures pay 0.

Tests at this step: core 215/215 (16 new in `exams.test.js`). Smoke 66/66 (2 new: the exam hall in both themes). Two store changes came with the smoke tests: saves are now throttled to every 120 ms, where a constant re-render used to keep postponing them, and save failures show as page errors in the smoke harness.

## Notes for steps 7–9

- **The sim gate can reuse the walker.**
  - `makeWalker({ model, items, sealed, learner, admission, extra })` in `app/core/walk.js` drives the real planner, assembler, blueprint, analysis and evidence day by day. `courseComplete()` gives completion.
  - The learner hook is `learner.answer({ ctx, item, topic, day, attempt }) → { correct, confidence, seconds, assisted, blank }`. Step 7 needs a stochastic version built on `ASSUME`, with per-seed skips, second sittings and the 12-day break.
  - `tests/core/synth.js` has `synthCourse` and `synthStock`, unlimited per-mode pools for any model. Point them at the ML and DSA goldens.
- **What the gate reads per day.**
  - `plan.binding`, `deferredMin`, `h`, `K`, `R_day` and `notes` (guard, floor, waits).
  - Per day in `E.days[d]`: `studiedMin`, `testMin` and `handsOnMin`.
  - The planner reads K through `kFor(admission, D, R)`: D below 60 uses K(60); between grid points it takes the next lower D; R snaps to its class. Today already passes `framework/admission.json`.
- **Performance.** A synthetic 8-topic course walks to completion in ≈ 10–40 ms. Embeddings U1 at D 60 takes ≈ 120 ms cold. The hot path is `reviewForecast`, run once per admission candidate. With 94 route topics × 400 seeds × cells, cache each card's Good path per day and run seeds in worker threads.
- **The pace line is §6.3 arithmetic** (`paceLine`, labelled an estimate). Step 7 should feed it from `adhy forecast`.
- **Step 8 hooks.**
  - Placement claims are `placement.result {result: "claimed"}` events. Their audits already ride weekly@1 step 0 (F13, F39, F40).
  - The probe pool's placement items should become the audit items; the audit currently uses an unseen L2 practice item.
  - Analysis diffs emit `plan.diff`. Structural diffs (`courses/<c>/diffs/<n>.json`, Rewind topics) are not built.
- **Step 9 hooks.**
  - Pattern-track unit tests need Part A plus Part B on the next study day. `contracts.unitPapers` has both shapes, but `obligations` only emits the single paper.
  - `labels_hidden` is a blueprint flag; nothing hides labels or scores recognition yet.
  - Sheets and the tracker are untouched. Curated problems would join hands-on time after the Lab (§10.3).
- **Not built, by design or deferred.**
  - Retests run as their own paper rather than riding as a section of the day's long paper (§6.4 merge b).
  - "Not ready" postponement (§6.5) and Coach reordering are missing.
  - Welcome-back does not pick an *easy* first review.
  - Sittings are display slices of the day plan.
  - Mocks and interview rounds have no stock (fixtures use item-less mock papers).
  - The Lab-check UI path runs held-out tests in Pyodide and is not smoke-tested; the walker covers its evidence.

## Notes for steps 5–6 (written at step 4; steps 5 and 6 above address them)

- **Where stock lives.**
  - `items.json` is public: `set` and `exit`.
  - `sealed/A.json` and `sealed/B.json` hold the unit-test forms (`test`, plus `lab-check` for code topics).
  - `sealed/transfer.json` holds the Retained contracts.
  - `held-out.json` holds the code tests.
  - The UI loader (`loadCourses`) loads only public items. The exam hall must fetch sealed forms on demand and record exposure; the Node `loadCourseBundle` loads every `sealed/*.json`.
- **Grading is pure and ready.** `app/core/items.js` provides `gradeItem(item, response, { code })` for all 17 kinds, `isAnswered`, `emptyResponse`, and `countsTowardProof` (false for judged kinds). Code items need runner results `{ visible, held, submitted }`; `ItemCard` produces them through Pyodide. Papers should seed the option shuffle per attempt, not per item (S4-9).
- **Exit tickets and evidence.** Exit-ticket answers are Strata `answer` events with `ctx: "exit"` (S4-7). The step-5 evidence reducer should turn them, and Session Set first attempts, into Practiced (§8.1), pay `quiz:<b>:<slot>` and `first-pass:<b>`, and retire `strata-core@1`'s DPP and checkpoint payouts.
- **U1 is fully stocked; U2 and U3 are drafted.**
  - U1's unit test is 12 MCQs + 8 predicts → 26 min. Its Lab checks are `emb-cosine/lab-a` and `lab-b`.
  - U2 and U3 have migrated items only, below quota, so the planner should label them "partly stocked" (E.4). Step 10 stocks U2 for real.
  - Micro and std-2 topics rely on one-set-ahead restocks for their second set (§7.6 note). With no agent, Forge must say "queued".
  - The halfway check (§7.3) can draw on U1's remaining L2–L3 practice items.
- **System design is a skeleton.** Every topic is a stub and every unit status `stub`, so phase-U and phase-T lints stay pending. `resolution.units_cut_for` is stage 1. Stage 1 (`sd-p1`) is a claimable foundations stage, and units start at U0. A planner admitting System design topics must show the queued state, not a lesson. Its forecast is a model estimate (≈ 20.1 weeks at 90 × 5; step 7 replaces it).
- **Open critic findings.** System design has 9, in `courses/system-design/findings/2.json`. They should surface in step 8's sketch as proposed diffs: the tier links and edges for the learner to accept or reject, and the KC wording fixes for the author.
- **Architect costs before step 11.** Slice the source digest per stage, or pass only candidates (I13). Run repairs in parallel; they are independent given the earlier-stage topic list.
- **Bridges.** Lessons in the course layer anchor bridges by block id, carried as `anchor` on `bridge_applied`; legacy bridges re-anchor through `migrations/1.json`. The doubt window works on atlas topics.
- **Two practice routes for now.** `#/dpp` (header "Practice") is still the Strata DPP until step 5's Session Sets. "Practise this now" on a lesson is extra practice and pays nothing.

## Spec interpretations

- **S0-1 · Smoke runner.** The spec pins Playwright; `@playwright/test`'s runner hangs at load in this environment (even `--list`, under Node 24 and Node 22), while the `playwright@1.48.2` library launches the cached Chromium 130 (revision 1140) fine. Smoke tests therefore drive the pinned library from `node --test`; the test file starts and stops its own `python3 -m http.server` on a free port, so nothing is left running.
- **S0-2 · "Rename".** Step 0 renames everything user-visible. The localStorage key stays `strata.progress.v1` until step 1's store migration, which §15.3 defines.
- **S0-3 · Warn colour.** Kintsugi's warn token is gold; §5.6 reserves gold for verified states, so warn uses the rust token.
- **S1-1 · Drafted stock.** A drafted topic's `exit_ticket` may hold 0–4 items (the migrated pool is 14 checkpoint items for 17 topics, E.2); the stocked variant requires 2–4 and G1 quotas apply at stocking.
- **S1-2 · Derivations.** Item `derivation` is optional in the schema and required by L8 at phase T (presence). Reproducing the key needs Python, which is gate G2 (step 4/10). Migrated numeric items have none yet.
- **S1-3 · Migrated hints.** Items require `hints: [l2, l3]`. Strata items have none, so the migration derives l2 from `hint_md` or the item's KC statement and l3 from the first sentence of its solution. Real hints arrive with stocking.
- **S1-4 · Prototype store.** `Progress.settings` also carries `weekly_target`, `tutor` and `reduced_motion`, and `Progress` keeps `notes`, `drafts`, `seq` and `created`, which the running app needs. Strata events keep their shape inside the §13.10 envelope (a legacy event variant) until the step-5/6 reducer replaces `strata-core@1`.
- **S1-5 · Migration item map.** `use_new` adds `lab`, `interview`, `case` and `visual` for the non-item material E.2 lists; the 5 in-lesson predict blocks map as `check`; case studies carry no KCs, so they appear in unit files, not the KC-tagged item map.
- **S1-6 · Unit ids and halfway.** The compiler names units `<prefix>-u<n>-<section id>` (a split section adds `-1`, `-2`). `Unit.halfway_after` is a position among route topics (U3: 3 = 3.3, the 3rd of 5 route topics); `Expect.halfway_after` is the topic id.
- **S1-7 · L19 norm.** "Size-class norm" is read as 10 min per KC (micro 10, standard 20/30, big 40), the rate §3.2's ranges imply; warn outside ±25%.
- **S1-8 · Display numbers** (L13 details, "1.3") come from the unit number in the unit id, so ML and DSA can start at U0.
- **S1-9 · Compile inputs live with the course.** `courses/<c>/intent.json` stores the intent a course was compiled from (`desk/intake/intent.json` stays the live intake file).
- **S1-10 · Source hashes.** The Strata pack is hashed by file bytes; web sources are hashed over the pinned `{ref, sections}` record (nothing is fetched in the prototype).
- **S1-11 · Profiles.** §9.2 gives no minutes for judged kinds; `explain` = 3 and `design` = 8 (they never enter proof papers). Each kind also stores F.1's minimum rung and band.
- **S1-12 · Pick-one members.** A non-default pick-one member is optional until picked, whatever its score; a generated-only topic is capped at optional (`llm-only-cap`) unless it is must, where it stays must with `sourcing_gap`.
- **S1-13 · Foundations for L2/L6.** Terms in a stage pass's `assumes` count as claimed-foundation terms (D.1's "dot product", "token").
- **S1-14 · Exposure** in the prototype is the set of item ids answered, served in a DPP sheet, or graded in a proof check.
- **S1-15 · Files the browser needs.** `courses/index.json` lists courses, and every atlas topic has `sealed/A.json` and `sealed/B.json` (empty when unstocked), so nothing is probed by 404.

- **S2-1 · Golden inputs.** Each case also carries `sources.json` and `candidates.json`: the tier score's spine and support terms (§4.3) and `Course.sources` hashes need them.
- **S2-2 · Foundation stages.** `CoursePass.stages[].foundation` marks the claimable Stage 0 (ML and DSA P0). A foundation stage gets no interview round, does not count toward "every second non-foundation stage" mocks, and has no recognition section in a pattern-track Part A.
- **S2-3 · Recognition items** per pattern-track Part A = route topics + 1, none in a foundation stage. This is the only rule that gives both U5's 6 and §14's 102.
- **S2-4 · Rounding.** Unit-test minutes are summed per paper (ceil, then round-half-up analysis), as §9.2 and §14.1 do; the other components use §14's aggregate formulas. Tests compare components exactly where the rules agree, unit tests and retests within 2.5%, and weeks within 0.2.
- **S2-5 · Mocks.** 60 minutes for target interview, otherwise 90 (§14 prices ML at 90, DSA at 60); "end + every 2 stages" = ⌈non-foundation stages ÷ 2⌉ mocks.
- **S2-6 · Recall projection.** C resets at every trigger, merged or not (this reproduces D.3's 33 at U21). Each entry's `merged_into` is the stage whose exam carries it, the last stage meaning the final; the final's absorption of the remainder is the last entry.
- **S2-7 · ML and DSA stubs** are expanded from `tools/golden/{ml,dsa}.mjs` by `tools/golden/author.mjs`. Titles, sizes, tiers, modes, minutes and edges are authored to §14 and Appendix D. Outside the sample units (U7, U5), KC statements and ML problem ideas are templated from the topic title: they are compiler fixtures, and real content comes from the architect in step 3. DSA problem ideas are real LeetCode problems per unit.
- **S2-8 · Edges.** Within a unit, each topic requires the nearest earlier must topic; a unit's first must topic requires the last must topic of its prerequisite units (D.3's inferred requires; D.2's two P2a → P2b edges; U7's requires verbatim). ML P0–P1 topics are must through requires-closure, not `serves`, so L13 traces them "via" each outcome's first server.
- **S2-9 · Golden lint output** is the phase-S report (what `adhy compile` produces). D.2 and D.3 also list phase-U results, which need unit outlines (bench, capstone) that are not compile inputs; they arrive with step 3's unit-outline job. U7's 44-minute paper and U5's 25 + 36 are asserted directly from the contracts.
- **S2-10 · Resolution.** The compiler cuts every stage's units (the sketch and `expect.json` need them); stages after the first are `provisional`, and `units_cut_for` names the first stage.
- **S2-11 · Sketch forecast before step 7** = the closed form at the course's own D, days and s, labelled `estimate`; p90 = 1.30 × median (G6's bound); `by_month` stays empty until the gate measures it.
- **S2-12 · `resolution.written`** lists the units whose files are drafted or stocked, so `adhy compile` on a live course never loses them.
- **S2-13 · Interview rounds** are 32 minutes on each non-foundation stage when target = interview and scope = field.
- **S2-14 · `Expect.units[].kcs`** counts every topic in the unit (L11's measure); `stages[].route_kcs` counts route topics.
- **S2-15 · Not built:** the k-best DP retry for L4 coherence belongs to the unit-outline job (pipeline step 7), not the compiler.

- **S3-1 · Default chips for System design.** Interview is parsed from the goal text; level some, depth Working, 90 min × 5 days (Mon–Fri) were chosen to mirror the DSA interview golden. Step 8's intake lets the learner change them, and a recompile is a script, not a model call.
- **S3-2 · The fork comes from the course pass.** The architect returns 2–4 cards with stage lists and effort, and picks the card the goal already asks for. That choice is stored in `intent.fork` and `course.goal.fork`. Step 8 shows the cards for the learner to choose.
- **S3-3 · Only fetched sources count.** The scout proposes URLs (raw Markdown). The importer fetches them and pins the sha256 of their bytes, keeping only what parses. Nothing from model memory is labelled a source, and a `model-prior` entry appears only when nothing could be fetched. Citations take the form `entry: "<section>/<entry>"`.
- **S3-4 · The roadmap.sh importer.** `topic` nodes become sections, each citable as a solid spine entry; `subtopic` nodes become dashed side entries. Subtopics are assigned by edge where one exists, else by geometry (section boxes and stacked columns, to the nearest topic). Spine weights are exact. The section grouping is approximate: some cache-strategy subtopics land next to "Idempotent operations".
- **S3-5 · The Markdown TOC importer.** H2s become sections (each citable as itself), and H3/H4 headings and link bullets become entries. Meta sections (contributing, courses, books, …), "Source(s) and further reading" blocks and in-page anchors are skipped.
- **S3-6 · Stage passes run one after another**, each given the earlier stages' topics (id, title, introduces). Cross-stage `requires` and terms then resolve without a merge step. The cost is wall time (8 × 2–5 min).
- **S3-7 · Deterministic prechecks before the critic**: id prefixes, duplicate topic and KC ids, dangling cross-stage `requires`, `provides` terms nobody introduces, and citations that do not resolve.
  - Precheck and blocking-lint failures route to the stage that owns their target. An outcome-level failure (L13) goes to the stages serving that outcome; an L9 failure would return to the course pass.
  - Up to 2 consecutive lint-repair rounds, then the critic. Up to 2 critic rounds, then a visible gap: the run report, `findings/<n>.json`, exit code 1.
- **S3-8 · The critic** sees outcomes, exclusions, the fork, every stub (KCs, serves, requires with reasons, terms, tier) and the non-passing lints, but not the sources. Its schema is flat (Codex structured output is strict). The CLI maps it to `adhy.findings/1`, normalising targets to ids.
- **S3-9 · The output cache** (`desk/cache/`, gitignored) is keyed by vendor, skill text, mode, input and schema, so an interrupted run resumes without paying again. Cached calls are marked and carry no tokens.
- **S3-10 · Atlas stubs** are written for every placed topic of a course in `courses/`: status `stub`, empty `items.json`, empty forms. An `--out` run (the ML evidence) writes none and leaves `courses/index.json` alone.
- **S3-11 · Edge labels** are the builder's own remove-and-ask judgement, stored per edge with a note. The user should re-label in step 8.
- **S3-12 · Spine for architect-built courses.** §4.3's spine is a candidate's, but stage-pass topics carry no candidate id (I12). The compiler now uses the candidate with the same id if there is one (all three goldens, unchanged), else the best roadmap edge kind among the topic's own citations. The System design course was recompiled after the run, which moved its tiers from 81/1/52 to 81/9/44. `runs/architect-1.json` keeps the run's original figures.
- **S3-13 · `courses/index.json` lists `migrated` courses**, so the loaders fetch `migrations/1.json` only where one exists. No 404 is probed, which S1-15 requires.
- **S4-1 · Item answers.** `answer.value` may be a string (a `predict_output` that prints text; compared after trimming and collapsing spaces). `form` is required only for `use` test and lab-check; the transfer pool is sealed but belongs to no form (`sealed/transfer.json`).
- **S4-2 · Item encodings the schema leaves open.**
  - `match`: both columns live in `options`, left rows `l<n>` and right choices `r<n>`.
  - `trace`: `context_md` holds a Markdown table whose `?` cells are the blanks, keyed `"row,col"` (0-based body rows).
  - `code` and `debug`: visible tests are in `tests.visible`. Held-out tests are in `atlas/topics/<t>/held-out.json`, referenced as `held-out.json#<item id>`. The reference solution is a `python` fence in `solution_md`.
  - `complexity`: two selects from the standard classes plus the item's own answers.
- **S4-3 · Concept maps.** `unit.concept_map` stays Mermaid text. The app renders the flowchart subset (nodes, `-->`, `-.->`, edge labels) with its own parser and layered SVG, rather than the 2.5 MB Mermaid bundle: offline after first load, themed with the palette tokens, and no console noise. Stub units get a generated map from in-unit `requires`.
- **S4-4 · Judged kinds** (`design`, `explain`) are graded by a MOCK keyword-overlap judge that quotes the learner's sentence per covered criterion. They never count toward proof (§8.1).
- **S4-5 · §5.1 "checks in beats".** The lower bound binds (G1). The upper bound is soft (+2), because migrated beats already carry their Strata checks.
- **S4-6 · Topic minutes belong to the compile.** A stocking job may not change `est_min` (it feeds D.1's totals and the forecast). One agent raised 1.1 from 8 to 11 minutes; it was restored.
- **S4-7 · Exit tickets in step 4** emit the Strata `answer` event with `ctx: "exit"`, so KCs are rated and mistakes logged, but no `quiz:<b>:<slot>` XP is paid. Practiced, XP and receipts arrive with the step-5 evidence reducer. A wrong slot retries with an unseen L1–L2 practice item that shares a KC.
- **S4-8 · Bridge anchors.** A bridge patched on a course lesson records `{topic, block}` in its `bridge_applied` event. The `block_bridge` itself keeps Strata's anchor (layer = part id) so it stays schema-valid. Legacy Strata bridges re-anchor through `migrations/1.json` (F8), and both kinds render after their block.
- **S4-9 · Option order.** Choice options show in a deterministic per-item shuffle (seed `opts:<item id>`) with letters by display position. `assert_reason` keeps its fixed a–d. Keys stay as authored. The blind solve found the authors had put the right answer first 58 times in 67.
- **S4-10 · Revising a migrated item** keeps its id and bumps `version` (`q-dpp-b1`, `q-dpp-b7` → v2, after the G3 flags). The migration test accepts a revised item if its KCs are unchanged. `provenance` is closed, so the reason is recorded here: b1's correct pair shared words ("insurance quote"), and b7's "always the same number of dimensions" ignored configurable output sizes.
- **S4-11 · The bench has no data yet.** "25-article help centre with real vectors" exists only as a description, so lessons and items use small toy vectors labelled as such, with plausible article titles. A bench file (titles, vectors, 10 labelled queries) belongs to the unit-outline job.
- **S4-12 · Lab checks for 1.3** are `classify_pair` (A) and `normalize` plus `cosine_via_unit` (B), not §8.2's example `cosine_sim`, which is the practice code item. That keeps sealed families out of practice (§7.6).
- **S4-13 · Big-topic markers.** §5.1's mid-topic check is the last check of part 1, and its micro-exercise is a runnable `code` block. Neither has a schema field (I10).
- **S4-14 · Navigation.** The header is Today · Course · Practice (the legacy DPP until step 5) · Items · Notebook. The legacy roadmap and Strata topic screens stay at their URLs, so the Phase A smoke tests and Today keep working.

- **S5-1 · FSRS without a bundler.** `app/core/fsrs.js` ports ts-fsrs 6.0.0's FSRS-6 long-term path line for line (8-decimal rounding, the `calculateScheduleDays` ordering, UTC calendar-day elapsed days). The library itself needs `@open-spaced-repetition/srs-kit` and a build step. The port matched it on 36,000 random transitions.
- **S5-2 · Ratings.** One rating per KC per local day, lowest wins, applied at the time of that day's first rating. Practice items rate a KC only if it is due or has no card yet. A new KC's first practice starts its card, so its first review lands ≈ 3 days out, which is the forecast's assumption. Interleaved "extra practice" never rates.
- **S5-3 · Practiced (b).** ≥ 70% and ≥ 1 correct at L2+ are checked over the last 6 non-revealed first attempts (at least 3). "Every KC ≥ 1 correct" is checked over all the topic's Session Set first attempts, because a 6-item window cannot always span a 4-KC topic (I17).
- **S5-4 · Rung pointer.** It starts at L2: the exit ticket already covers L1 recognition, and with §7.6's stock (std-3 3/5/4) a first set at L1 would run out of L1 items. Promotions and demotions come from first attempts in the fold. `ladder.move` records learner overrides and early exits.
- **S5-5 · Partial lessons.** The first-topic rule cuts at whole beats, and "KCs met" means the KCs of completed beats. If not even the first beat fits b − h, that beat runs truncated with no set (F29: 1.3's first beat is 11 min against 10, I15). Step 4 continues a lesson at whole beats against b, since carried work may use h. It adds the set for the KCs it completes when that set fits b and S; otherwise the set carries over.
- **S5-6 · Sets ≤ S.** Admitting a topic requires every set topic's 3-item minimum (5 min) to fit S. Over S, a set is cut to ≥ 5 minutes a topic, and the cut never drops a topic's only item on a KC.
- **S5-7 · Step-4 work.** Step 4 carries three kinds of work. It retries an unpassed exit ticket. Once (a) and (b) hold, it plans the code topic's practice code item ("Lab practice", 15 min). For a studied but unpractised topic it plans one more set (c_t 4), only while that topic has unseen stock. With no stock, a drafted topic waits instead of getting empty sets.
- **S5-8 · Freezing the day plan.** `plan.day` is the ledger record, and Today caches the full plan for the day. The plan is rebuilt when D_day changes, Review more is pressed, a paper part is submitted or [Later] is chosen. A rebuild plans only the minutes left (D_day − finished items) and is again a pure function of the ledger at that moment.
- **S5-9 · Order of admission checks.** Debt → guard → forecast → first-topic → ceiling → set cap → time. A topic that fails both the ceiling and time therefore reports the ceiling (F2, I14).
- **S5-10 · Binding.** `plan.day.binding` names the constraint that stopped admission. A floor opening is written on the learn item's why ("opened by the guard floor (evidence 111.5 > 96; tests 0% ≤ 40% …)").
- **S5-11 · Trailing windows.** The test share is Σ paper + analysis minutes over the 14 local days ending today, divided by Σ D_day of the earlier studied days in the window plus today's D_day. h's surplus uses the previous 13 days. Studied minutes are the minutes of finished work: lessons by beat minutes, sets, papers, analyses, revision and hands-on.
- **S5-12 · Hands-on.** Whatever step 6 leaves becomes one hands-on block (floor + spare). It opens the Lab page of the latest opened unit, which has Lab exercises, practice code items and a minutes logger. Hands-on minutes come from `handson.done` and from passing Lab-exercise submits.
- **S5-13 · Event vocabulary.** §13.10 types are emitted closed (no `t`/`rules`). The app's other events use the open envelope with `rules: "adhy-core@1"`: `graded`, `lesson.beat`, `lesson.slice`, `revision.done`, `paper.cut {attempt, part, topics, minutes, items}`, `paper.meta`, `paper.assist`, `analysis.done`, `repair.done`, `handson.done`, `day.closed`, `later`, `void`. The walk tests validate every emitted event.
- **S5-14 · Legacy.** Only imported events (`strata-core@1`) pay through the Strata reducer. The new reducer owns everything emitted since. The Strata lesson screens (`#/t/…`) still render through the adapter, but their checks pay nothing now.
- **S5-15 · Halfway sets** are recognised by their items' slot (`halfway`), because `adhy.set/1` is closed and has no unit field.
- **S5-16 · Review items.** In quiz mode a review shows the least-recently-seen MCQ on the KC. In prediction and code modes it shows a predict-class practice or exit item, since no template engine exists yet. Either mode falls back to the other class.
- **S5-17 · Forge without an agent** serves unseen stock at the requested level and kind. Otherwise it says "No unseen items at this level; queued".
- **S5-18 · "Log what I studied"** uses a local stem-overlap matcher over topic titles and KC statements. Confirmed topics go to `study.claim` and to Abhyas' Pick scope, and are never evidence.
- **S5-19 · The header's Practice** reads "Abhyas" (title "Practice (Abhyas)") and opens `#/practice`.
- **S5-20 · Stage exams** need a sat unit test in the stage, so an all-claimed stage gets none (the ML golden's P0–P1 in F2).
- **S5-21 · Welcome-back** is active from the first study day after a > 10-day gap until a study day's last plan has nothing deferred. During it, only one test is offered.

- **S6-1 · Frozen manifest, daily parts (I16).** Topics, qualifications, items and order freeze at `paper.created`. `partition` holds the planned first part, and later parts are recorded by `paper.cut` as they are cut against the day's M. Contracts are chosen at creation. Eligibility only grows with d, so a contract never becomes ineligible before its part.
- **S6-2 · Part minutes** are ceil(Σ item minutes ÷ 0.85) over the frozen items: MCQ 1, predict 1.25, passage part 1.25, code 15.
- **S6-3 · Lab check.** One held-out code item passes when all its held-out tests pass within ≤ 3 submits. A failure retries with form B's item on the next study day, and after two failures the check shows "fresh item pending".
- **S6-4 · Retests** fall due ≥ 1 study day after the repair action is done. A stuck topic's retest falls due the study day after it becomes Practiced, once its unit has been tested. Form B is used first; with both forms exposed, the retest shows "fresh assessment pending".
- **S6-5 · Audits** use an unseen L2 practice item, falling back to a form item. Step 8's placement pool replaces this.
- **S6-6 · Weekly recall** falls due on the slot if the slot has a held topic, an eligible topic or an audit. A missed protected paper returns its KCs to review. If it is still due, it runs later as room class.
- **S6-7 · Merged recall.** A due recall (C ≥ K with ≤ 1 unstarted unit in the current stage) is carried by that stage's exam, or by the final in the last stage. The carrying paper is marked `meta.recall` and resets C when sat.
- **S6-8 · Final.** It falls due on the first study day ≥ 7 days after the last unit test (or after the last audit when no unit was tested). It holds the audits, the eligible Retained contracts, and 1 sampled item for every other route topic, with one entry per topic.
- **S6-9** A topic already inside an open paper is not offered again by another recall-class paper (F19: weekly slots during the final's parts).
- **S6-10 · Split papers.** A paper that needs ≥ 3 parts at today's M gets the longer-day offer, which proposes paper + debrief + reviews + revision (I22).
- **S6-11 · Causes.** "silly" is suggested when the review pass is right and needs the learner's one-tap confirmation. "forgot" uses the KC's recall at analysis time (< 0.75) for topics proven before the paper.
- **S6-12 · Actions.** A failed topic gets `repair` (12 min, always auto-accepted, followed by its retest). Other actions are grouped by cause: time and silly once per paper, misconception and concept gap per topic. When the total passes 30 minutes, the non-retest actions arrive as diffs, which the learner accepts or rejects (`plan.diff`).
- **S6-13 · Pauses.** Answers are saved as a draft per part. A part left open into a later day is closed and graded, with blanks classed "time".
- **S6-14 · Mocks in the fixtures** (F15, F34) are injected obligations whose papers carry sampled topics but no items. Real mocks need stock from steps 9 and 11.
- **S6-15 · Paper XP.**
  - Proof pays `proof:<b>` at Proven (concept/prediction) and `proof-code:<b>` minus what `proof` paid.
  - Retained pays `retained:<b>`, then `retained-code:<b>` (code minus concept, ≥ 0).
  - `review:<kc>:<due>` pays for due KCs recalled in papers.
  - Wrappers, audits and failures pay 0.
  - Marks are +1 / 0 per item, never negative.

## Spec issues

- **I1 · `Block & { id }` cannot validate (§13.6).** Strata's block definitions are closed (`additionalProperties: false`) and visual blocks already own an `id` (the widget instance). Kept Strata's `Block` byte-identical and wrapped it: `{ "id": "blk-<topic>-<nn>", "block": Block }`.
- **I2 · Event payload `id` collides with the envelope `id` (§13.10).** `plan.diff { id }` and `migration.applied { id }` are renamed `plan.diff { diff }` and `migration.applied { migration }`.
- **I3 · No compile input carries the course's identity.** `Course` requires `id`, `title` and `archetype`, but `Intent`, `CoursePass` and `Architect` have no such fields (and the architect, not the learner, picks the archetype, §3.4). `CoursePass` gains `course: { id, title, archetype, unit_prefix, first_unit? }`.
- **I4 · §14 rounds unit tests two ways.** The embeddings column sums planned papers (26 + 7, 32 + 8, 28 + 7 = 108); ML and DSA use the aggregate Σ contract ÷ 0.85 + 25% (607, 547). No single rule reproduces both. Implemented per paper, which is what the planner will schedule: ML 620, DSA 558; every printed week figure stays within 0.2 (ML at s 0.30: 23.99 vs 23.8).
- **I5 · DSA halfway checks (§14, 593).** The figure counts a halfway check for all 22 units, but §4.5 and §7.3 give none to units with fewer than 3 route topics (U18 and U20 have 2). The rules give 577.
- **I6 · DSA first sets (§14, 1,020)** cannot come from §7.2's m_set (micro 5, std-2 8, std-3 9 over 21 + 62 + 2 route topics = 619). It may include the pattern-track variant item, but nothing defines that. Used 619. Tests bind for DSA, so no week figure changes.
- **I12 · Stage-pass topics have no link to their candidate (§13.3, §4.3).** The tier score's `spine` term comes from candidates, but an architect topic only cites source entries, so for any course whose topic ids differ from candidate ids the spine silently read 0. Worked around by S3-12; a `candidate` field on stage-pass topics would make the join explicit.
- **I13 · F.3's stage-pass budget (30k input) assumes a compact source digest.** With a 248-section book among the sources, the digest alone is ≈ 100k tokens, and every stage pass and repair pays it. The spec has no rule for slicing sources per stage.
- **I7 · `Item.answer.value` has no type (§13.7)**, and `predict_output` needs text keys. It now accepts number or string (S4-1).
- **I8 · Transfer pools cannot satisfy "sealed ⇒ form" (§13.7, §8.2).** The pool is sealed and serves recall papers, not forms A and B. `form` is now required only for test and lab-check items.
- **I9 · §13.7 has no fields for a match item's two columns or a trace item's grid.** Encoded through option ids and `context_md` (S4-2).
- **I10 · §5.1's big-topic "mid-topic check" and "micro-exercise" have no schema marker**, so G1 cannot check them mechanically (S4-13).
- **I11 · `provenance` is closed**, so a revised item cannot record why it changed (S4-10).
- **I14 · F2 and §6.3's numbering.** §6.3 lists time as condition 1, but F2 says 7.3 "fails the ceiling (7 > 6)". At K 6 it also fails time (68 + 23 > 69). The fixture only holds if the ceiling is checked first (S5-9).
- **I15 · F29 cannot fit a whole beat.** 1.3's first beat is 11 minutes against b − h = 10, so "beats in order up to 10" needs a truncated beat (S5-5).
- **I16 · No schema home for part contents.** `paper.started {attempt, part}` and `paper.created.manifest.partition` cannot say which topics a part holds when parts are "sized daily" (F19). The manifest freezes topics, qualifications, items and order at creation. An open `paper.cut` event records each part as it is cut.
- **I17 · Practiced (b) on big topics.** "Every KC ≥ 1 correct" over a 6-attempt window cannot always hold for a 4-KC topic once coverage rotates (S5-3).
- **I18 · Progress settings are closed (§13.23).** The learner's D, days, R, s and weekly slot (§2.1) have nowhere to live. `settings.course` and `settings.budgets[course]` were added to `schemas/progress.json`.
- **I19 · §6.3's month-1 row at D 60.** The table says 0.8, but the stated formula gives 0.9 (51 ÷ 56.95). The line's "≈ −0.1 at D = 60" guard effect is applied, and the pace line is labelled an estimate.
- **I20 · F40 vs §7.3.** F40 says an all-placed course has "no unit test, no halfway check". Once its audit un-claims a topic, §7.3 gives that topic's unit a halfway check over it. §7.3 is implemented; the fixture's "no halfway" holds while every topic is claimed.
- **I21 · F22 "kept claims … 0 XP".** The claim itself pays nothing. Its KCs can still earn `review:` XP when due and recalled in a test (§8.5). These are read as consistent.
- **I22 · The longer-day offer has no figure** for split papers (F19, §6.4 "≥ 3 parts"). It proposes paper + debrief + reviews + revision (S6-10).
- **I23 · F34's "starts the next study day"**, when the mock does not wait, is read as "the first study day it is due".
- **I24 · "Flags become doubts with context" (§8.7) has no event.** Flags are listed on the analysis page, where "Ask about it" opens the tutor with the item, which is allowed after submit.
