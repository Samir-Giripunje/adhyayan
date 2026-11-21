# Adhyayan build log

> A record of how the app was built, kept as it was written. It refers to files in the private planning workspace the
> app grew in (`council/`, `ux-review/`, `prototypes/opus/`, `sim/`), which are not part of this repository, and to
> course files that now live in [adhyayan-courses](https://github.com/Samir-Giripunje/adhyayan-courses). The latest
> step, the split into two repositories with the course catalogue, is at the end.

Spec: `council/ADHYAYAN_SPEC.md` v0.4.1, §16. Base: `prototypes/opus/` (Strata), copied unchanged in the first commit.
Phase A covers steps 0–2, Phase B steps 3–4, Phase C steps 5–6 and Phase D steps 7–9. Commands run from `prototypes/adhyayan/`.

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

## Step 7 · Sim gate and forecast

| Exit test (§16) | Command | Result | Notes |
|---|---|---|---|
| Every evaluated cell, plus the control and progress cells, reported with G1 (ratio) and G2–G7, its binding constraint and each row's chosen (s, K) | `node sim/gate.mjs --seeds 400 --confirm 1000 --g7-first 1000 --g7-seeds 4000 --stream-seeds 101` → `sim/out/GATE_REPORT.md`, `sim/out/gate-report.json` | **pass** (reported) | Report `a40a076508d60de3`, 35.6 min on 7 worker threads. 50 evaluated cells (46 on the lazy ladder at 400 seeds per course, plus 4 confirmations at 1,000), 6 controls (K 3, R 15, s 0.30) and the progress cell. Each cell lists G1 per course, G2–G7 (✓ / ✗ / partial / not evaluated), the reasons it failed, and the ML binding in month 1 and sustained. |
| The progress cell passes G6's progress clauses | same report · DSA re-run on its own (the lazy cell stopped at ML) | **fail** | D 30, 1 sitting, R 15, s 0.30, K(60) = 3. Every seed of every course completes within 3 × A, invariants hold, and p90 ÷ median is ≤ 1.12. But 10 consecutive study days without an admission, proof or Retained occur in ML 6/400 seeds and DSA 15/400 (Embeddings 0). They are slow, not stuck: an 18-minute Lab check waiting for a longer day (the simulated learner never presses [Later]), repeated failed Lab checks, closures after a deferred review, and the guard waiting while the opened unit's last topic is Practiced. Before step 7's fixes these were real deadlocks (I26, I27). |
| `admission.json` monotone and read by Today | `tests/core/gate.test.js`, `tests/core/planner.test.js` | **pass** | K by D at R 15: 3, 3, 3; at R 25%: 3, 12, 12 (no lift needed). `validated: false`. Today's planner reads K and the row's s (the learner's share is capped at it). `report_hash` pins the committed report. |
| Three `forecast.json` goldens; the sketch says "model estimate" | `node tools/adhy.mjs forecast --golden all --grid 60,90,120,180` · `tests/core/gate.test.js` · `tests/core/golden.test.js` · smoke | **pass** | 101 seeded runs each, deterministic: the embeddings forecast reproduces byte for byte in a test. `adhy compile` reads `forecast.json`, so the golden `sketch.json` files carry `source: "gate"`, and the sketch, map, course card and Today say "model estimate". The live courses got forecasts too (`--course all`). |
| Exits whatever the outcome, with findings for the user | the gate | **pass** | It exited 0 with `validated: false` and four findings (below). |

**The gate's findings**

| Row (D, R) | Chosen s, K | Why |
|---|---|---|
| 60, 15 (= 25% of 60) | 0.30, 3 · **unvalidated** | No rung passes. ML ends 6–8% of study days with a deferred review (G2 ≤ 5%; 5.1% even at 100% attendance) and has 10-study-day stalls where deferral keeps admission closed (G6). K never binds at D 60: all 13 rungs give the same ML result. |
| 120, 15 | 0.30, 3 · **unvalidated** | ML deferral 10–13%, G1 ≈ 2.0: R = 15 binds reviews at D ≥ 120, as §6.3 predicts. |
| 180, 15 | 0.30, 3 · **unvalidated** | ML deferral 11–15%; at K 3 some ML seeds do not finish within 3 × A. |
| 120, 25% (R 30) | **0.40, 12** | Passes G2–G7 at the first rung, with 1 and 2 sittings, confirmed at 1,000 seeds. |
| 180, 25% (R 45) | **0.40, 12** | Same. |

So **s = 0.40 passes where R is 25% of D and D ≥ 120, at K = 12 (the first K tried).** D = 60 passes nothing (R must be 15 there), so it falls to the spec's last resort, K 3 at s 0.30, marked unvalidated; one card per topic (R1), the step before it, is not built. Between grid points the next lower D applies, so **D = 90 also inherits K 3, s 0.30**, which makes K the binding constraint at 90 minutes.

Measured pace (the 52-week reference stream of 6-topic units, catch-up off, 95% attendance, one 12-day break):

| D, R (s, K) | Topics per study day, month 1 | Sustained (months 4+) | Binds | Deferral, weeks 14–26 · 40–52 |
|---|---|---|---|---|
| 60, 15 (0.30, 3) | 0.77 | 0.48 | ceiling, then reviews | 11.1% · 19.8% |
| 120, 15 (0.30, 3) | 1.04 | 0.48 | ceiling, then reviews | 14.8% · 22.8% |
| **120, 30 (0.40, 12)** | **1.59** | **1.06** | time | 4.0% · 13.5% |
| 180, 15 (0.30, 3) | 1.04 | 0.48 | ceiling, then reviews | 14.4% · 23.8% |
| **180, 45 (0.40, 12)** | **1.86** | **1.44** | tests | 1.9% · 5.5% |

§6.3's targets are 1.8 / 1.4 at 2 h and 2.9 / 2.1 at 3 h. Measured: 1.59 / 1.06 at 2 h and 1.86 / 1.44 at 3 h. At 2 h time binds as predicted, but each topic costs more than §6.3's 35.2 + tests minutes. At 3 h **tests** bind, through evidence latency: the unit test comes the study day after every topic is Practiced, a retest needs a repair first, the debt rule holds unit N+2 behind a pending retest of unit N, and only one long paper fits a day. FP §9.3's catch-up-on deferral was 1.8% / 8.4%; with catch-up off, R = 25% is near it, and R = 15 is not.

Forecasts against §14 (median, with p90 in brackets):

| Course, budget | Gate forecast | §14 | Closed form at the forecast's s | Binds |
|---|---|---|---|---|
| Embeddings 60 × 4 | 7.0 wk (7.9) | ≈ 6 | 6.07 (s 0.30) | ceiling (K 3) |
| ML 90 × 4 | 32.7 wk (34.4) | ≈ 22.3 | 23.99 (s 0.30) | ceiling (K 3, inherited from the D 60 row) |
| DSA 90 × 5 | 27.1 wk (28.7) | ≈ 21.6 | 28.53 (s 0.30) | tests |
| ML 4 × 120 | 22.4 wk (24.1) | ≈ 16.8 | 16.85 | time |
| ML 4 × 180 | 19.3 wk (21.0) | ≈ 11.4 | 11.47 | tests |
| DSA 5 × 120 | 19.6 wk (21.0) | ≈ 16.4 | 16.48 | tests |
| System design 90 × 5 (stubs, unlimited stock assumed) | 30.4 wk (33.6) | ≈ 20.1 (step 3's estimate) | 23.51 | ceiling |

G1 (gate ÷ closed form) at the passing cells: Embeddings 1.16–1.48, ML 1.35–1.77, DSA 1.21–1.57. Above 1.25 nearly everywhere, so per §6.6 **the closed-form constants should be corrected**. They miss lesson overruns, absences, second sittings, the latency of the evidence path and the debt rule. The gate's numbers are what the learner now sees.

Also reported:
- **G4's 14-day rule.** Room-class papers never waited more than 13 days for the test budget. Their total delay is longer, though: a mock is priority 7 and only one long paper fits a day, so mocks waited up to 31–49 days in ML and 63–118 in DSA. Stage and recall exams waited too. If "waits > 14 days" means total delay, G4 fails for ML and DSA in every row.
- **Guard and proof path.** The guard floor opened units 154–564 times per 400 DSA seeds; room-class papers ran as proof path in up to 439. ML rarely needs either.
- **G6 monotonicity.** 71,162 checks; 0 violations where both budgets plan the same papers; 44 where a larger D_day lets a room-class paper run instead (I29).
- **G7** passes everywhere it ran. Weekly XP rises (slope +12.3 to +17.3 XP a week), and the worst 4-week mean sits 0.002% below the best (margins 5.2–14.7 SD).
- **Retained coverage** (G5) is 100% of eligible topics.
- In the four cells later confirmed at 1,000 seeds, the 400-seed rows show a by-kind breakdown of late room papers that counts 1,000 seeds (the breakdown shared the cached tally). The gated values are unaffected; fixed for future runs.

**Engine bugs the gate found and fixed** (each has a failing-then-passing test in `tests/core/gate-fixes.test.js`, or a schema change):
1. A KC whose remaining stock sat three or more rungs below the pointer was never covered, so its topic was never Practiced: the walk stalled forever (I30).
2. With 4 or more failed topics in one paper, the 4th had no repair, so no retest, and the debt rule froze the course (I25).
3. A stuck topic's retest could never fall due (I26).
4. At D 30 a 12-minute repair never fit P = 10: a deadlock (I27).
5. A recall exam's 14-day wait slid with eligibility, and one waited 69 days (I28).

Harness bugs fixed on the way: the unlimited-stock flag let the planner keep scheduling an empty Lab check after the stock ran out; a once-drawn random stream clustered its code topics (S7-4); and closure detection counted forecast and ceiling stops (S7-6).

Built:
- `sim/gate.mjs` (the ladder, decision rule, controls, progress cell, streams, `admission.json`, reports); `sim/harness.mjs` (golden, course and stream sources, unlimited stock, the §6.6 learner, one seeded run through the real walker with every G6 check); `sim/criteria.mjs` (mergeable aggregates, G1–G6 evaluation, G7 with batches and margins); `sim/worker.mjs`, `sim/pool.mjs`, `sim/jobs.mjs` (worker threads and an in-process pool); `sim/forecast.mjs`; `sim/report.mjs`; `sim/engine.mjs` with the `ts-fsrs` shim.
- `adhy forecast` (goldens, courses, a 60/90/120/180 grid); `forecast.json` beside the three goldens and both live courses; `compile` folds a matching gate forecast into the sketch.
- The walker gained a learner `execute(plan)` hook (sittings, overruns, skipped items), and the learner sees the set or paper it answers.
- Today's pace line uses the gate forecast, labelled "model estimate", and the planner caps the learner's share at the row's s (`sFor`).

Tests at this step: core +13 (`gate.test.js` 9, `gate-fixes.test.js` 4). Smoke: the Today and exam assertions were updated. The pace line now names the gate's binding constraint, and Today plans every accepted repair cut to fit P, so the exam test waits for the events it checks.

## Step 8 · Intake, fork, sketch, placement

| Exit test (§16) | Command | Result | Notes |
|---|---|---|---|
| All four load with forecasts naming their constraint | `npm run test:smoke` (`tests/smoke/intake.test.js`, "all four sketches load…", both themes) | **pass** | `#/sketch/<id>` for Embeddings, ML, DSA and System design. Each shows the gate forecast (median, p90, by-month table) labelled "model estimate", and its binding constraint ("time binds", "tests bind", …). A depth or budget edit outside the forecast grid falls back to the §14 arithmetic, labelled "estimate". |
| "ML" shows 4 fork cards | `tests/smoke/intake.test.js` ("“ML” parses chips…") · `tests/core/placement.test.js` ("intake: …") | **pass**, light and dark | "ML for a job, 2 hours a day" pre-fills target job and 120 min, matches the ML sketch, and opens 4 cards (Applied ML engineer first, as default). Choosing it opens the sketch at 120 min with the gate's model estimate. |
| Placement walks probed topics only | `node --test tests/core/placement.test.js` · smoke ("Embeddings placement…") | **pass** | Probe set per §2.4: System design gives 8 topics (median-depth must topic, then its deepest must parent, per stage); Embeddings gives emb-pooling (median) and emb-model (parent). Every served item belongs to a probed topic. 2/2 unaided and not "guess" claims the topic and its ancestors; a miss probes the parent (frontier); a guess never claims; a pending probe pool is skipped, not failed. ≤ 16 items, ≤ 12 minutes. The smoke test sits the 2 emb-pooling items through the UI, saves, and the map shows the claims hollow (◌). |
| Audits keep (○✓) or un-claim (F13, F22) | `node --test tests/core/exams.test.js` (F13, F22) · `tests/core/placement.test.js` | **pass** | Placement's `placement.result` claims mint nothing (no proof, no XP) and owe one audit at the first weekly slot ≥ 3 days later (`auditsDue`, weekly@1 step 0). F13 (a wrong audit un-claims) and F22 (kept claims ○✓ count toward completion, 0 XP) still pass. |

Built:
- **Intake** (`#/new`): the goal box with live chip parsing (`parseChips`), chips for level, target, depth, daily budget, study days, sittings and an optional deadline. `matchCatalogue` maps the goal to `courses/catalogue.json` (2 live courses, 2 golden fixtures). An unmatched goal shows the exact `node tools/adhy.mjs architect …` command built from the chips (`architectCommand`); `adhy architect --dry-run` prints the intent it would run, and a core test round-trips the command through the real CLI.
- **Fork** (`#/new/fork/<id>`): the 2–4 cards from `intent.fork` (stage list, effort), default first. A card with no compiled sketch shows its own architect command.
- **Sketch** (`#/sketch/<id>`): outcomes with observables, stages and units (provisional dashed), tier counts with reasons on hover, sources, out of scope, lints, the forecast card (gate forecast or its grid at 60/90/120/180 min), budget honesty against a deadline, depth and budget edits as a learner diff (route count, lesson-minute delta, estimate), the critic's proposed edits with Accept/Reject (`plan.diff`), and **Adopt** (an `adopt` event: depth, budget, sittings, route version, accepted diffs). Fixtures (ML, DSA) cannot be adopted: they have no atlas stubs. Today shows an adopt prompt for a course that is not adopted; migrated courses count as adopted.
- **Critic findings → edits** (`app/core/diffs.js`, `adhy diffs --course system-design`): System design's 11 findings classify into 4 learner diffs (f1–f3 remove `serves` links, f4 moves 3 `requires` edges to `suggests` and adds one), 5 KC wording fixes for `adhy-author`, and 2 for the architect (f8: 55-minute mocks would break L10; f9: a completion rule). Each learner diff is recomputed by the real compiler, so it lists every tier consequence: f1 drops sd-dns **and** sd-ip-addresses to optional (route −2, ≈ −0.41 weeks). Accepted retier changes rebuild the committed route in the store (`applyAcceptedDiffs`); `withDepth` does the same for a depth change.
- **Placement** (`#/placement/<course>`, `app/core/placement.js`): one item at a time, no feedback, confidence chip, Flag this question (check mode: the doubt window is off), ≤ 16 items and 12 minutes. emb-pooling's 2-item probe pool is authored (`atlas/topics/emb-pooling/placement.json`, keys reproduced by their derivation); System design's 8 probe topics are stubs, so its placement says the probe pool is queued and offers Lesson 1.
- The course map's topic chips now show each topic's evidence glyph (they were placeholders), including ◌ for a claim.

Tests at this step: core +5 (`placement.test.js` 4, including the intake round trip through `adhy architect --dry-run`; `diffs.test.js` 1), smoke +8 (4 per theme).

## Step 9 · Tracker and DSA

| Exit test (§16) | Command | Result | Notes |
|---|---|---|---|
| Cross-list duplicates import as one record | `node --test tests/core/sheets.test.js` · smoke (`tests/smoke/sheets.test.js`) · `node tools/adhy.mjs sheet import <file> --list <id>` | **pass** | Blind 75 (25 problems) and NeetCode 150 (28) share 18 problems: 35 records after `mergeSheets`, one membership per list (Two Sum: Blind 75 · Array and NeetCode 150 · Arrays & Hashing). A pasted CSV adding Two Sum and Jump Game gives 36 records; Two Sum then has 3 memberships and keeps our gist and hints. |
| Pattern named before coding | `tests/core/tracker.test.js` · smoke | **pass**, light and dark | The attempt panel will not open the problem until a pattern and a complexity are chosen. `bank.attempt` carries `predicted {pattern, complexity}`; recognition is scored against our tags per pattern; "at a glance" = right within 60 s. |
| Revisit date shown | `tests/core/tracker.test.js` · smoke | **pass** | One FSRS card per problem (`problem:<key>`, kept in the tracker fold, never a KC card). Gave up / looked up → Again (due tomorrow); hint → Hard; clean → Good, Easy within target (15/25/40 min). The next revisit date shows after saving and on the row. Mastered = 2 clean solves ≥ 7 days apart. ≤ 3 revisits a week. |
| A blind-pattern item later hides its label | `tests/core/tracker.test.js` · smoke | **pass** | `labelVisible`: shown in first learning (exit ticket, current set items, a problem's own first attempt), hidden in interleave and stretch slots, halfway checks, revisits and weekly/recall/stage/final/mock papers. A pattern-track Session Set interleaves one blind-pattern item from an earlier topic. In the UI, a revisited problem's label is hidden again ("pattern hidden (revisit)"). |
| Self-reports never change evidence | `tests/core/tracker.test.js` · smoke (XP unchanged) | **pass** | Folding `bank.attempt` events and an external `study.claim` leaves topics, cards, ledger and XP identical. |

Built:
- `sheets/blind-75.json`, `sheets/neetcode-150.json` (`adhy.sheet/1`): personal-use subsets with public metadata only (title, LeetCode URL and number, difficulty label, list section and position), our pattern tags, topics mapped onto the DSA golden's pattern topics, a ≤ 12-word gist and a 3-step hint ladder in our own words. No statements, examples or editorials (`linkOnlyViolations` refuses them).
- `app/core/sheets.js` (keys, pasted-list parser, link-only check, merge by key), `app/core/tracker.js` (attempt fold, revisit cards, mastered, ≤ 3 weekly revisits, recognition stats, list progress, `labelVisible`).
- `#/sheets` (header: Today · Course · Abhyas · **Sheets** · …): list cards with progress, the merged record count, the at-a-glance rate; Problems (pattern hidden until named), Revisits (labels hidden), Patterns (recognition per pattern); the attempt panel (name first → open on LeetCode, timer, our hints → outcome, minutes, seen before, notes → reveal and next revisit); "Log what I studied" (a claim, never proof).
- `adhy sheet import <file> --list <id>`: CSV or pasted lines (title, URL, difficulty, section); inherits gist, hints and tags from any list that already has the key, otherwise marks them pending for the curator.
- `ItemCard` renders a `labels.pattern` chip or "pattern hidden: name it" by context.

Not built at this step: DSA U5's content (lessons and items, MOCK per §16) and the pattern-track Part A / Part B timing. Both change DSA's obligations, which the gate ran on; they belong with the next gate re-run (notes for steps 10–11).

Tests at this step: core +6 (`sheets.test.js` 2, `tracker.test.js` 4), smoke +2 (one per theme). **Totals after steps 7–9: core 239/239, smoke 76/76.**

## Step 10 · Generator contracts and worker

| Exit test (§16) | Command | Result | Notes |
|---|---|---|---|
| A unit stocked for real through the job protocol, tokens measured | `node tools/adhy.mjs stock --course system-design --adopted --level some --scope sd-u0-request-path,probe,kcfix` then `node tools/adhy.mjs worker --course system-design --port 8766` (4 passes) · `node tools/adhy.mjs job report --course system-design --write courses/system-design/runs/stock-1.json` · `tests/core/worker.test.js` ("step 10 exit…") | **pass, substituted** (S10-1, I36) | §16 names Embeddings U2 through `/adhy-work`. The user bounded this build to System design's unit 1 and probe pool, so that is what was stocked for real (step 11 below), through the background worker; `/adhy-work` ran for real on the interactive P0 Forge job. The full Embeddings U1 path (5 topics, outline, Lab, sections) is re-stocked end to end through the same protocol with a fake CLI in `tests/core/worker.test.js`, and `adhy validate` passes on the result. |
| Worker flags verified against the installed CLIs; an unknown flag reported as unknown | `node tools/adhy.mjs worker verify` · `tests/core/worker.test.js` ("an unknown flag…") | **pass** | `claude 2.1.325: -p --safe-mode --tools --no-session-persistence --output-format --json-schema --system-prompt --model` and `codex-cli 0.167.1: --sandbox --ephemeral --skip-git-repo-check --json -c --output-schema -o`, each matched in `--help`. With `--json-schema` removed from a fake CLI's help, the worker reports "unknown flag --json-schema in claude 9.9.9" and says it is not a headless refusal. |
| Worker exercised on, and with a forced refusal (session-only fallback and message) | four real passes · `tests/core/worker.test.js` (probe refusal; refusal after the probe) | **pass** | On: four passes on the real CLI (probe "headless use allowed under your login", leases ≤ 4, stocks, exits when the scoped queue drains). Refused (fake CLI answering "Invalid API key · Please run /login"): `worker.json` → `unavailable`, message "Background stocking unavailable for claude: stocking runs while /adhy-work is open", the header chip reads the same; a job refused after the probe goes back to the queue at attempt 0. |
| 4-job cap holds | `tests/core/jobs.test.js` · `tests/core/worker.test.js` ("the 4-job cap…") | **pass** | Pure: 4 leases across interactive and background, the 5th is refused with the reason. Live (fake CLI, 900 ms per call, `--concurrency 8`): with one `/adhy-work` lease held, the worker never ran more than 3 at once. Real passes: `worker.json.running` never exceeded 4. |
| A flagged item is quarantined | `tests/core/jobs.test.js` (G7) · the live Forge walk (step 11) | **pass** | One `item.flag` on a generated item removes it from every practice pool (`servableItems`): Session Sets, halfway checks, Forge, the planner's stock count. A static item is not quarantined by one flag. |

Beyond the exit tests (the carry-overs):

| Carry-over | Command | Result | Notes |
|---|---|---|---|
| I13: each stage pass gets only its slice of the sources; repairs in parallel; measure the saving | `node tools/adhy.mjs architect --measure --course system-design --stage-only sd-p4 --write courses/system-design/runs/i13.json` · `tests/core/architect.test.js` ("I13…") | **pass**, measured | Calibrated on step 3's single-attempt stage calls (0.436 tokens per prompt character), slicing cuts the 8 stage passes from ≈ 666k to ≈ 267k input tokens (−60%). One real sliced pass (sd-p4, Caching) took **40.7k input tokens against 82.4k in step 3 (−51%)**, returned 11 topics and validated on the first attempt (13.3k output, 2.0 min). Repairs now run 4 at a time from a snapshot of the earlier stages (step 3's 7 serial repairs took 15 min; ≈ 4–5 min in two waves, estimated, not re-run). |
| System design's probe-pool topics stocked as the first job at adoption | the first worker pass | **pass** | 8 topics × 2 L2 placement items, all 16 agreed with the blind solver at the first try. It waited only for the KC fix on one of its topics (`kc-ttl`, S10-6). |
| System design's 5 KC wording fixes reach the author | `node tools/adhy.mjs diffs --course system-design` → `courses/system-design/author-fixes.json` → 6 `kcfix` jobs | **pass** | The 5 findings name 6 KCs in 6 topics (f10 names two). Each statement is now v2 in the atlas, before any lesson on those topics is written. The critic's later G4 review of `sd-ip-addresses` found two more KC-level inaccuracies; they went through the same route (`kc-ipv4-ipv6` and `kc-public-private-ip` → v2). |

**How a topic is stocked** (artifacts stub → drafted → stocked, §11.2; each arrow is a job, re-planned by the stock rule after every integration):

1. `kcfix` (author) if the critic left a KC wording fix on the topic: the Referee bumps the KC version (§8.2).
2. `lesson` (author) → G0 schema and references, G1 lesson minimums (§5.1), G6 visual tasks → **drafted**. The Referee keeps the stub's identity (title, size, `est_min`, KCs), sets the mode and renumbers every block id.
3. `stock` (setter) → G0, G1 practice and exit quotas (§7.6), G2 derivations re-run in Python, G5 near-duplicates → **staged**.
4. `forms` (setter, after the stock so it can avoid practice families) → G0, G1 contracts per form, disjoint forms, no shared families, G2, G5 → **staged**.
5. `solve` (fresh-context solver, no keys) → G3. Agreed items integrate; disputed ones go to a `patch` job (≤ 2 rounds), then are dropped if the quotas still hold, else the job is **blocked** (a visible gap).
6. `novice` (critic, novice mode: prerequisite KCs + lesson + exit ticket only) → G4. A blocking assumed term or a wrong exit answer sends the lesson back with the note (≤ 2 revisions, then a gap).
7. `review` (critic on Codex) → G4. Blocking findings route to the lesson (revision), to items (patch) or to the KC itself (`kcfix`); ≤ 3 reviews, then a gap.
8. When the lesson, practice, forms, novice and review verdicts all hold for the current hashes: **stocked**. The unit is stocked when every topic is, with its Lab and its Interview and Field sections.

Built:
- **Skills (all 14 of F.2)** in `desk/.agents/skills/`, symlinked into `desk/.claude/skills/`: new `adhy-intake`, `adhy-visual`, `adhy-examiner` (Referee code), `adhy-solver`, `adhy-analyst`, `adhy-coach`, `adhy-repair`, `adhy-curator`, `adhy-work`; `adhy-author` (lesson, revise, kcfix, sections), `adhy-setter` (stock, forms, transfer, probe, forge, restock, patch, lab), `adhy-critic` (+ content and novice modes) and `adhy-architect` (+ unit outline mode) extended. `desk/.claude/settings.json` adds a `SessionStart` hook that lists pending jobs.
- **Pure modules:** `app/core/jobs.js` (states, kinds → roles, the 4-job cap, priorities, leases, retries → blocked, the worker chip, quarantine, pass rates), `app/core/stockplan.js` (§11.3: P0 Forge, P1 probe pool / KC fixes / outline / next-study-day topics / restocks, P2 transfer at first proof, P3 forms, P4 rest of the unit and its Lab and sections, P5 next unit core at ≥ 50% Practiced, P6 optional topics; plus the G3 solve requests), `app/core/referee.js` (id ownership, lesson merge, key stripping, G0 references, G3 comparison with the app's grader, G5 dedupe, null stripping, focused schema errors), `app/core/vstate.js` (G6 in Node: initial state and a bounded reachability search for the 10 generic widgets).
- **Tools:** `tools/desk.mjs` (the file queue, inputs bound by sha256, `queue.json`, `worker.json`), `tools/inputs.mjs` (what each role sees), `tools/referee.mjs` (gates, staging, patches, finalisation, gap reopen), `tools/runner.mjs` (prompts, loose output schemas, failure classes, `--help` flag checks), `tools/worker.mjs` (the worker and the localhost bridge), `tools/stock.mjs` (the stock rule → jobs), `tools/jobcli.mjs`. `adhy architect` slices sources per stage and runs repairs 4 at a time.
- **Screens:** the header chip ("Stocking · on · n running", paused, session-only, off, n queued, gap count), `#/queue` (worker toggle, counts, tokens, jobs by state with "background · id", gaps), the Settings toggle, the Forge request (bridge or the exact command), "generated · execution-validated" badges with one-flag quarantine, and a visible-gap banner on a lesson.
- **Tests:** core `jobs`, `stockplan`, `referee`, `vstate`, `worker` (fake `claude` and `codex` CLIs in `tests/fixtures/bin/` that replay the stocked Embeddings U1), plus I13 in `architect`; smoke `queue` (both themes) and the step-11 walk.

Tests at this step: core 279/279 (40 new: `jobs` 9, `stockplan` 6, `referee` 7, `vstate` 4, `worker` 13, `architect` +1; the rest updated), smoke 82/82 before the step-11 walk (6 new: `queue`, 3 per theme). The smoke harness now serves `desk/queue.json` with the bridge neutralised in every test context: an early run of the queue test reached the real running worker through the live `queue.json` and switched it off (it was switched back on within a minute; no job was lost).

## Step 11 · Live vertical slice: System design (interview-focused)

The user's goal from step 3, its skeleton adopted and validated, then stocked and studied through the user's own Claude Code login. Generation was bounded to what this step needs: unit 1 (`sd-u0-request-path`, 6 topics), the probe pool (8 topics) and the critic's KC fixes.

| Exit test (§16 step 11) | Command | Result | Notes |
|---|---|---|---|
| (a) Adopted, validated skeleton and a stocked unit 1 | `node tools/adhy.mjs validate --course system-design` · the four worker passes · `tests/smoke/slice.test.js` (adopt) | **pass, with 3 topic gaps** | 0 blocking lints, 0 schema errors, 0 G1 failures. Every U0 topic has a lesson, practice, an exit ticket and sealed forms A and B, all through G0–G3 and the novice simulation. 3 of 6 topics are `stocked`; `sd-client-server`, `sd-tcp-udp` and `sd-http` stay `drafted` with a visible G4 gap (below), so the unit itself is `drafted`. Its Lab (5 exercises) and Interview (8) and Field (3) sections are in. |
| (b) A studied day and a real Forge set | `tests/smoke/slice.test.js` · the live Forge walk (Playwright on the real app, the worker bridge, then `/adhy-work` through `claude -p`) | **pass** | Day 0: Today planned IP addresses (15 min) + a Session Set (8 min) + hands-on 64 min; lesson → beats → exit ticket → set → Practiced. Forge "Harder" found the rung empty and offered a request; the app sent it over the bridge (`forge-sd-ip-addresses`, P0). `/adhy-work` leased it, ran the setter in a fork, then the blind solve: 10/10 items agreed with the solver, integrated as `generated`. Forge then served 5 unseen items, each badged "generated · execution-validated"; one flag quarantined an item and the next Forge left it out. |
| (c) An eligible check completed | `tests/smoke/slice.test.js` | **pass** | Days 1–2 studied DNS (the big topic: "first topic today, ceiling waived: 4 > 3 KCs") and HTTP with their sets; the halfway check fell due after 0.2 and 0.4. On day 5 Today planned the revision sheet and the **unit test** (18 items, 22 min): "every route topic of The request path… is Practiced". Sat in the exam hall. |
| (d) Its analysis changes Today | `tests/smoke/slice.test.js` | **pass** | HTTP's 6 items were answered wrong on purpose. Analysis: 0.2 IP addresses 4/4 → **Proven (concept)**; 0.4 DNS 8/8 → **Proven (concept)**; 0.5 HTTP 0/6 → "not proven: retest after repair". Today then planned "Repair · HTTP 12 min: contract not passed. Restudy the named beats, then a form-B retest ≥ 1 day later" and a misconception repair (cut to fit P). |
| (e) Quota-out and an unrecoverable gap, reported honestly | the worker with a simulated CLI · the G4 gaps | **pass** | Quota-out: the real subscription cannot be driven to quota on demand, so the test fake answered with the CLI's message ("Claude AI usage limit reached\|<epoch>") against the real repo for one queued unit-2 job. The worker paused until the parsed reset (11:01), returned the job at attempt 0 ("not counted as an attempt"), and the chip and `#/queue` read "Background stocking · paused (quota) until 11:01 AM". The simulated pause and the demo job were then removed. Gap: after its initial review plus 2 repair rounds (§11.4), the Codex critic still held blocking findings on 4 topics. All four became visible gaps (`verify.json`, `queue.json`, the queue screen, a banner on the lesson with the critic's exact corrections). As the user's action I reopened each once (`adhy gap reopen`, logged in `verify.json.reopened`): `sd-https-tls` closed and is stocked; `sd-http` (2 findings), `sd-client-server` (3) and `sd-tcp-udp` (2) remain gaps. |
| (f) The worker stocks unit 2's core during unit 1 | `node tools/adhy.mjs stock --course system-design --dry-run --no-scope --assume-practiced sd-ip-addresses,sd-dns` | **shown, not run** (budget) | With 2 of U0's 3 route topics Practiced, the stock rule queues `outline sd-u1-speed-and-apis (P5)`, then that unit's lessons and stock (no forms). The run's scope (`sd-u0-request-path,probe,kcfix`, stored in `desk/signal.json`) keeps the worker from running it. |
| Tokens recorded | `node tools/adhy.mjs job report --course system-design --write courses/system-design/runs/stock-1.json` · `runs/adhy-work-1.json` · `runs/i13.json` | **recorded** | Per job and per call (vendor, model, fresh, cache read, cache write, output, seconds). Summary below. |
| Edge precision | `courses/system-design/runs/edge-labels.json` (step 3) | **0.85** (unchanged) | No skeleton edges changed in this step. |

**The four worker passes.** Pass 1 (53 jobs) stopped gracefully to load two Referee fixes: null-stripping, and a round counter that the rewrite had dropped, which let `sd-http` reach 4 critic reviews. Pass 2 (19 jobs) and pass 3 (42 jobs) ran on the fixed code; pass 4 (12 jobs) ran the reopened gaps. The worker never held more than 4 leases. Two jobs needed a retry (a `null` misconception and a `null` answer); none blocked.

**Tokens** (126 jobs, 126 calls; Claude Opus 5.5 headless, Codex `gpt-6.1-sol` for G4):

| | Claude in (fresh + cache read + cache write) | Claude out | Codex in / out | Call time |
|---|---|---|---|---|
| Background worker, 126 calls | 1.59M (206 + 267k + 1.33M) | 718k | 1.62M / 30k (25 reviews) | 106 + 20 min |
| `/adhy-work` session (Forge + solve) | 701k (24 + 559k + 142k) | 28.7k | — | 4.1 min |
| I13 confirmation (one sliced stage pass) | 40.7k | 13.3k | — | 2.0 min |

| Job kind | Jobs | Claude in / out | Codex in / out |
|---|---|---|---|
| lesson (incl. 11 revisions) | 17 | 688k / 383k | — |
| stock | 6 | 145k / 98k | — |
| forms | 6 (7 calls) | 166k / 90k | — |
| novice | 17 | 179k / 38k | — |
| patch | 15 | 205k / 31k | — |
| solve | 27 | 133k / 23k | — |
| probe pool | 1 | 11k / 17k | — |
| Interview and Field sections | 1 | 9k / 14k | — |
| Lab | 1 | 8k / 14k | — |
| kcfix (8 KCs) | 7 | 41k / 6k | — |
| unit outline | 1 | 8k / 2k | — |
| review (G4) | 25 | — | 1,622k / 30k |

| Topic | Calls | Claude in / out | Codex in / out | Status |
|---|---|---|---|---|
| sd-client-server (std-2, optional) | 18 | 191k / 74k | 149k / 4k | gap (3) |
| sd-ip-addresses (std-2, must) | 18 | 214k / 84k | 148k / 3k | stocked |
| sd-tcp-udp (std-3, optional) | 18 | 211k / 93k | 445k / 5k | gap (2) |
| sd-dns (big, must) | 16 | 319k / 178k | 326k / 3k | stocked |
| sd-http (std-3, must) | 29 | 318k / 110k | 222k / 9k | gap (2) |
| sd-https-tls (std-3, optional) | 16 | 261k / 125k | 332k / 5k | stocked |

Against F.3's ≈ 64k per standard topic (input + output), a standard topic here cost ≈ 270–430k Claude tokens (mostly cache) plus 150–450k Codex, and output alone ran 74–125k. The lesson is the dominant cost (≈ 20–40k output each, against F.3's 7k), and every G4 round re-sends the lesson. F.3 has no line for the critic, the novice or revision rounds.

**What changed because of the gates.** The KC fixes from step 3's critic reached the author first (6 KCs → v2). The G4 critic then caught real precision errors the setter, solver and novice had all passed: IPv6's chronology (designed in anticipation of exhaustion, not after it), documentation-range addresses presented as routable, "a 404 retried unchanged cannot succeed", HTTP/1.1 body framing, cookies "sent on every request", 304 with no `Location`, "TCP guarantees every byte arrives eventually", "every machine uses all OSI layers". Two of them sat in step 3's KC statements (`kc-ipv4-ipv6`, `kc-public-private-ip`); I queued them as KC fixes by hand during pass 1, and the Referee now routes KC-level findings itself (I41). The blind solver disputed 2 items (one DNS, one TCP/UDP practice item); each was patched and agreed on re-solve. The probe pool's 16 items all agreed first time. 13 patch jobs came from the critic and 11 lesson revisions from the critic and the novice.

Built in this step (beyond step 10): the step-11 walk (`tests/smoke/slice.test.js`); `adhy gap reopen`; `adhy job report`; `job next --max-priority`; Forge requests that carry concrete target rungs (`forgeLevels`), with the Referee rejecting items off them (the first live request said only "harder", and the setter wrote L2–L3 items for a learner at L4: found live, fixed, tested with the fake CLI); a gap banner on lessons; empty transfer pools written with the forms, so the exam hall never probes a 404; graceful SIGTERM for the worker.

Tests at this step: core 281/281 (2 new: Forge rungs), smoke 83/83 (the step-11 walk added).

## Real tutor · Claude Agent SDK + Codex SDK bridge

The bottom-right "Raise a doubt" window now answers through the learner's own subscription. `npm start` serves the app on 127.0.0.1:8741 (never 8000, 8031, 8080, 8090) and starts `bridge/server.mjs` on 127.0.0.1:8765 with a per-launch bearer token. Only the app's own page can read the token (`/tutor-bridge.json`: same-origin, loopback Host); the bridge checks Host, Origin and token on every request. There is no API key path: the bridge strips `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `CODEX_API_KEY`, Bedrock and Vertex variables, and treats an API-key login as "not connected".

| Piece | What |
|---|---|
| Versions (pinned) | `@anthropic-ai/claude-agent-sdk` 0.3.325 (bundles Claude Code 2.1.325, the installed CLI) · `@openai/codex-sdk` 0.170.0 (bundles codex-cli 0.170.0, the installed CLI). Verified against the installed `.d.ts` files and the docs, not guessed. |
| Claude | `query()` with `tools: []` (all built-in tools off), `settingSources: []`, `strictMcpConfig: true`, `mcpServers: {}`, `permissionMode: 'dontAsk'`, `maxTurns` 2 (4 for a patch), `includePartialMessages`, `systemPrompt` = tutor prompt, `resume` for follow-ups, `outputFormat: json_schema` for patches. Detection is free: an idle streaming-input query gives `initializationResult()` (account, 14 models with effort levels), then closes (≈ 0.3 s, no tokens). Connected = first-party subscription login. |
| Codex | `startThread`/`resumeThread` with `sandboxMode: 'read-only'`, `approvalPolicy: 'never'`, `webSearchMode: 'disabled'`, `developer_instructions` = tutor prompt, `project_doc_max_bytes = 0`, the features `shell_tool`, `unified_exec`, `apps`, `plugins`, `image_generation`, browser and computer use, `skill_search`, `tool_suggest`, `sleep_tool`, `hooks` and `memories` off, and every MCP server in `~/.codex/config.toml` disabled by name. Checked token-free with `codex debug prompt-input`: the model then sees only a JS isolate (no FS, no network), `wait` and `request_user_input`. Detection: `codex login status`, `codex debug models` (visibility `list`), default model and effort from `config.toml`. |
| One provider | Settings → **AI tutor** (`app/views/tutor-settings.js`, a self-contained `TutorSettings`): connected providers only (the other greyed with "Codex not connected — run `codex login`"), the CLI's own model list (default = the CLI default), effort when the model has levels. Stored as `settings.tutor`, `tutor_models`, `tutor_efforts`, and used for doubts, follow-ups and patches. No Auto mode and no fallback chain: not connected or out of quota → the window says so ("Tutor: Claude · Opus 5.5 · limit reached, resets 4:10 PM"), offers one-click "Switch to Codex" when Codex is connected, and answers with the labelled mock. The bridge also refuses a follow-up on another provider's thread (409). |
| Context packet | `app/core/tutor.js` `buildPacket`: course and goal, unit, topic, part, beat, the beat's blocks as text (check options without keys, nearest the focus block first, ≤ 10k chars), the highlighted text, self-reported level and topic state, KCs, the topic's open mistakes from the ledger. When no beat has scrolled into view yet, the lesson's first beat is used. |
| Exam isolation | UI: the window stays hidden in check mode, and the packet never carries `item*`, `answer`, `options`, `attempt` or `sealed`. Bridge: any request with `checkOpen`/`isolated`/`attempt` or item fields is a 403 `exam_isolation` before a provider is touched. "Flag this question" and the Session Set "Doubt (counts as help)" are unchanged. |
| Living Lesson | `POST /bridge-patch`: strict-mode JSON schema (kind, title, md[], one MCQ check with KC ids restricted to the beat's) → semantic checks (exactly one correct, 2–4 options, known KCs) → `block_bridge` assembled and validated with Ajv against `topic-schema.json` → the app validates again and inserts it with the existing anchor logic. Any failure: an error line, nothing inserted. |
| History | `doubt` (now with `mocked`, `provider`, `model`), `doubt_ask` (follow-up), `doubt_reply` (answer, provider, model, effort, tokens, latency, thread, `disagrees`). Old events read as before. Notebook → Doubts shows provider, model and tokens. An answer containing "Disagreement with the lesson:" is flagged on the doubt as a signal for the critic. |
| Rendering | Markdown through the existing marked + DOMPurify path (uncached while streaming). Mermaid `flowchart` blocks render as SVG through the app's own parser and layout (`ConceptMap`), with no mermaid.js; other diagram types show as source. |

**Found and fixed on the way:** the doubt window subscribed to the reading context after the lesson had already set it, so on a freshly opened System design lesson the context was "Anywhere" (and the mock answered from the primary course) until the learner scrolled. `useCtx`/`useCheckMode` now re-sync on mount.

**Real end-to-end check** (`node tools/tutor-e2e.mjs`, Playwright on the real app and the real bridge, lesson `#/c/system-design/t/sd-dns`, beat "Who knows where www.stubwhistle.example lives?", the CLIs' default models and effort; record: `courses/system-design/runs/tutor-e2e.json`). Doubt: *"Why does the resolver start at a root server if the root does not know the IP? Wouldn't it be faster to ask the .com server directly?"* Follow-up: *"Then how does the resolver know where the root servers are in the first place?"*

| Call | Model | Latency (first text) | Tokens: input + cache read + cache write / output | Answer (truncated) |
|---|---|---|---|---|
| Claude · doubt | claude-opus-5-5 | 11.4 s (4.9 s) | 3,271 + 0 + 3,376 / 980 | "**Short answer:** on a cold lookup, the resolver *can't* ask the `.com` server directly, because it doesn't know where the `.com` servers are. The only addresses a resolver is born knowing are those of the **root servers** … *root hints* … **Your instinct is right, though.** Once the resolver has that referral, it **remembers it** …" (plus a text diagram and an interview angle) |
| Claude · follow-up (resumed) | claude-opus-5-5 | 10.2 s (4.5 s) | 3,275 + 3,376 + 4,190 / 1,637 | "they're **written into the resolver ahead of time.** Every resolver ships with a small file called the **root hints** … The hints must contain the IP addresses, not just the names …" (priming query, interview angle) |
| Claude · patch | claude-opus-5-5 | 13.0 s | 4,394 + 0 + 5,154 / 1,199 | zoom-in "Why a cold lookup has to start at the root", 3 paragraphs + MCQ; valid, inserted after the focus block |
| Codex · doubt | gpt-6.1-sol (low) | 20.7 s (14.0 s) | 10,183 + 3,072 + 0 / 234 | "Yes—**the resolver can ask a `.com` server directly if it already knows its address.** But with an empty cache, it needs a starting point … **root hints** … the resolver starts as far down the chain as its cached information allows …" |
| Codex · follow-up (resumed) | gpt-6.1-sol (low) | 22.1 s (15.3 s) | 10,409 + 16,384 + 0 / 412 | "A resolver comes with a small, preconfigured list of **root server names and IP addresses**, called **root hints** …" (plus a text diagram) |
| Codex · patch | gpt-6.1-sol (low) | 30.1 s | 13,732 + 0 + 0 / 540 | zoom-in "How the resolver finds its starting point" + MCQ; valid, inserted |

Both providers stayed consistent with the lesson's running example (no disagreement flagged), offered a next step, and the UI showed "Tutor: Claude · Opus 5.5 · live" / "Tutor: Codex · GPT-6.1-Sol · live" with zero page errors. Total: 6 calls, ≈ 6.0k output tokens.

**SDK limitations found:**
- Claude: the tool-less session works with structured output (`tools: []` + `outputFormat` → `structured_output` in 1 call). Sessions persist under `~/.claude/projects/<desk/tutor>` (needed for resume). `usage` covers the main loop only, so tokens come from `modelUsage`. The default effort is the model's own, because `settingSources: []` also hides the user's `effortLevel`.
- Codex: there is no system-prompt option, so the prompt goes in as `developer_instructions`. Text arrives in coarse `item.updated` chunks, not token deltas: first text at 14 s of 21 s, mostly a single chunk. Each call carries ≈ 10k tokens of Codex's own base instructions, which caching only partly offsets. `input_tokens` includes cached tokens (the log subtracts them). A JS-isolate `exec` tool cannot be switched off, but with the shell and MCP gone it has nothing to call. Threads persist in `~/.codex/sessions`.
- Neither SDK exposes the quota state up front. Claude reports it in-band (`rate_limit_event` with `status: rejected` and `resetsAt`); Codex only as error text, so its reset time is parsed with the worker's `classify()`.

**Out of scope, noted:** the background stocking worker still picks its CLI by job kind (step 10). A later change could make it read the same Settings → AI tutor choice.

Tests at this step: core 309/309 (28 new: `tutor` 11, `bridge` 17 incl. both SDK adapters through fakes, plus 1 in `rules`), smoke 87/87 (4 new: `tutor`, offline and live with a fake bridge, both themes). Flaky, pre-existing: `worker.test.js` "step 10 exit" hung to its 300 s timeout in 4 of 8 runs during this work, including one on a clean export of the step-11 commit. Otherwise it passes in about 4 s, alone, beside the related files, and in the final full run. It looks like a timing race in the worker under load, and it is untouched by this change.

## v2 · Simple flow (DESIGN_V2 steps 1–7)

Binding design: `ux-review/DESIGN_V2.md`, with the wireframes and hide lists in `critic-sonnet.md` and `critic-sol.md`. Only the UI changed. The planner, evidence, FSRS, grading, the item renderers and the tutor bridge run underneath unchanged. Every learner screen reads from them.

**Task 0: the flaky worker test.** "step 10 exit" hung to its 300 s timeout in about half the runs. It was not a leaked timer. It was a livelock in the job protocol:
- In one planner round, `stockPlan` queued the `forms` job for a topic whose practice stock was staged, and the G3 `solve` of that stock, together.
- When the solve integrated the stock, it rewrote `topic.json` (the exit ticket) while the forms job was running. The forms job came back stale.
- `stale()` re-queued it still bound to the old sha256, so every re-run was stale again, forever. With a real CLI, that would have been endless token spend.

Fixes:
- The solve now waits in the round that requests the forms. This is what the existing `formsInFlight` rule intended: one solve covers both.
- Job specs keep the request they were materialised from. A stale job is re-bound to the current files and re-queued once.
- A job with no request to re-bind from is blocked as a visible gap instead of looping.

Proof: a 6-way parallel repro hung 3 of 6 before the fix and passed 18 of 18 after. `tests/core/worker.test.js` then went green 10 times in a row (15/15 each, about 43 s). New tests cover the same-round hold (`stockplan`), `unbindable` (`jobs`), and a re-bound stale job (`worker`).

| Step | What the learner sees now | Where |
|---|---|---|
| 1 Chrome | The wordmark, one `🔥 streak · XP` chip and a **You** menu. There is no nav bar, no header chips, no "No agent" chip, and no MOCK banner. `?dev=1` turns on dev mode: the MOCK notice, the generation-queue chip, dev links, and the old screens (`#/kinds`, `#/queue`, `#/notebook/*`, `#/sketch/*`, `#/new`, `#/map`, `#/t/*`, `#/sheets`); `?dev=0` turns it off. Dev routes go Home without the flag. Raise a doubt is a quiet surface pill, and pages reserve room below it. | `app/main.js`, `app/dev.js`, `app/v2.css` |
| 1 Jargon lint | `app/core/jargon.js` holds the hide list as 31 rules. The smoke harness's `assertNoJargon` walks the rendered page, skipping only content (`[data-content]`, item answers, code, the tutor's answers) and checks every learner screen, at 1440 and 390 px, in both themes. `assertLayout` checks for no sideways scroll and that the doubt button covers nothing. `primaryButtons` checks for at most one primary button per screen. | `tests/smoke/harness.js`, `tests/smoke/v2.test.js` |
| 2 Home | First visit: "What do you want to learn?" with example chips from the live catalogue, then **Make my course**. Returning: one Continue card (title, "Topic n of N", progress bar, "Next: …", **Continue**), then other courses with their own Continue, then "Learn something new". A goal that matches the catalogue goes to the preview. Any other goal goes to a plain-words build page (`#/build/<id>`). It lists the four steps, polls `courses/index.json` until the course appears, and keeps the one architect command behind "How do I start it?". The Today day-plan view is deleted. The planner still runs and records its `plan.day`. | `app/views/home.js` |
| 3 Preview | The title; "By the end, you can …" (the capstone outcome); the level path; the first lesson; "About N weeks at X a day, D days a week" (a rounded gate forecast when one exists for that time and depth, otherwise the closed-form estimate); **Time per day** (30 min, 1 h, 90 min, 2 h); **Aim for**: Understand = survey, Use at work = working, Interview = deep (it adds the optional case studies); **Start course**. Start emits `adopt` and resolves every critic diff as `rejected`, so the architect's compiled route stands. Nothing about critics is shown. Courses with no lessons yet (the ML and DSA fixtures) say so, and Start is disabled. | `app/views/preview.js` |
| 4 Path, Next | Levels map stages to Basics → Core → Advanced → Interview. Interview is the last stage of an interview course. A one-stage course maps its units instead. Done topics are ticked, and the current topic is highlighted with the one Continue. Unit tests are nodes ("After the last topic", "Passed"). Other levels are collapsed. Secondary links: Practice anything, Problem list, Studied this elsewhere?, and Know some of this already? (the placement check, reworded). "Next" (`app/core/next.js` and `app/learner.js`) picks one item per course from today's plan. Unfinished work comes first (an open practice, an open test, a submitted test's result). Then recall → practice → lesson → test → fix-up → hands-on. A practice item waits until its lesson has been read, and a test's result slot waits until the test is submitted. When the plan is done, it says "Done for today. Next time: Lesson n …" with Keep going. `#/next/<course>` resolves the step and redirects. | `app/views/path.js` |
| 5 Lesson | One column: the answer → Example → How it works (one visual) → Quick check → ▸ Go deeper (collapsed). It ends with **Practice · N problems** and Save and leave. Existing content is mapped by `app/core/lesson.js` `lessonLayout`, so every block is shown exactly once. Guess-first, callouts and every later beat go to Go deeper, never in front of the answer. Badges, KC tags, beat gates, the compare and recap cards, queue notices and the XP chips on visuals are gone. Practice records the lesson's beats and parts (`finishEvents`). | `app/views/topic.js` |
| 6 Runner, result | One screen for practice, quick checks, recall, mixed practice, fix-ups and More problems: a question card with difficulty dots (Easy ●●○○○ Hard), Check → Next, a Hint in practice only, and opening the doubt window before answering counts as help. A practice set starts with the topic's quick-check questions (the exit ticket, `ctx: exit`) and then the set items, with early exit kept. The test runner shows one question at a time with Back, Next and **Submit test**, no hints, **Flag question** bottom right, and a calm "About N min left". The result shows the score, one takeaway and **Retry missed** (practice: misses as `ctx: extra` and fresh items for quick-check slots; tests: the review pass), then **Next: …**. "More problems" (Forge) is a small link. Leaving a test result finalises the analysis and accepts its fix-ups by default. The Abhyas page is deleted. Sets, Forge, the ladder, halfway checks and repairs run underneath. | `app/views/runner.js`, `app/views/test.js` |
| 7 You | My courses; Progress (level ring, XP history in plain words, the streak, mastery, mistakes to revisit, derived from graded answers in the view); Notes and doubts; Problem list (the tracker, reworded, with its tabs at `#/you/problems/<tab>`); Settings (theme, time per day per course, show XP and streak, the existing `TutorSettings`, and "Back up my progress"; the worker toggle and demo clock are dev only). | `app/views/you.js` |
| Calm gamification | The `🔥 n · XP` chip. A "+N XP · Practice done" toast (receipts become plain reasons). A "Unit n complete" moment when a unit's route is all Proven. The daily streak (`app/core/streak.js`) freezes one missed day a week automatically. Level-up and evidence pop-ups, confetti and milestone toasts are gone: the level lives in You → Progress. | `app/main.js`, `app/core/streak.js` |

### Answer-first lesson format (schema addition)

Five optional properties on `schemas/topic.json`. When `answer` is present, the lesson page renders these fields instead of mapping `parts`. `parts`, `exit_ticket` and items are still what the engine records against.

```json
{
  "answer":  "string, ≤ 400 chars: the answer first, ≤ 40 words, terms defined where they appear",
  "example": "string: one small, real example (≤ 80 words)",
  "how":     { "md": "how it works, ≤ 150 words", "visual": "<block_visual>, optional, the one visual" },
  "check":   "<question>: the one quick check shown in the lesson",
  "deeper":  [{ "title": "string", "md": "string" }]
}
```

`deeper` holds at most 3 items, and `how` takes no other keys. `tests/core/lesson.test.js` validates a v2 DNS topic against the schema and refuses a fourth deeper item. The author contract that fills these fields (word caps, no story frames, splitting big topics) is the next phase. Lesson content was not rewritten here.

Tests at this step:
- Core 323/323: `jargon` 3, `next` 4, `streak` 3 and `lesson` 3 are new, plus the 3 regression tests from Task 0.
- Smoke: see the run below. `exam`, `plan` and most of `screens` and `course` were deleted with their screens. `v2.test.js` covers every new screen in both themes. `slice.test.js` is now the step-11 walk through the v2 flow, Home to the planned fix-up. The walk found one real bug on the way: the planner's pending-analysis slot after a scheduled test had been surfacing as "See your test result" before the test was taken. It is now fixed in `nextFor`.

Not done here:
- "Make my course" for an unknown goal cannot start the architect from the browser. Neither bridge has an endpoint for it, so the build page polls for the result and shows the command.
- Hands-on time (the planner's floor) still appears as a Next step after the day's lesson.

## Author contract v2 (DESIGN_V2 step 8, part 1)

Easy topics had been made hard: lessons opened with a story ("A fan in Berlin types www.stubwhistle.example…"), defined the thing late, put caveats up front, and DNS ran 4,160 words. The author now writes the way a good teacher answers a direct question, and the gates enforce it.

| Piece | What |
|---|---|
| Author output | `adhy-author` mode `lesson` returns `answer` (≤ 40 words, ≤ 2 sentences) → `example` (one real example, ≤ 80) → `how` (`{ md ≤ 150 words, visual? }`, plus one widget or a ```` ```text ```` diagram) → `check` (one question) → `deeper` (≤ 3 collapsed sections, ≤ 250 words each), with glossary, misconceptions, recap, 2–4 doubts and depth threads. No `parts`: the Referee derives them (`v2Parts`: one part, one beat `b-lesson` carrying every KC, beat minutes = `est_min` − the exit ticket), so the planner, evidence, tutor packet and bridges keep working unchanged. A lesson returned in the old beat format is rejected (`G1 format`). |
| Style rules | Plain 12–18-word sentences, every term defined where it first appears, real names (`google.com`, a browser) instead of an invented company, an analogy only when it makes the idea easier, no caveats in the answer, no locked guess-first question. Shape exemplar: `framework/lesson-exemplar.json` (cosine similarity, another course's subject). |
| Caps | Whole lesson, Go deeper included: micro ≤ 400, standard ≤ 800, big ≤ 1,200 words. Architect size table (and lint L10) now take the v2 minutes: micro 5–8, standard 6–12, big 12–16; L19 accepts either the v1 or the v2 norm, so existing skeletons lint as before. |
| Running example | The unit bench is now the shared scenario for the capstone, Lab and Field cases only. A unit gets `case_study: true` (new optional schema field, set by the outline job) only when it is itself a design case study; only then does the bench reach the lesson and setter inputs. |
| G1 lints (`v2Checks`, `app/core/stock.js`) | `answer` (present, ≤ 40 words, ≤ 2 sentences) · `answer-first` (names the topic, no story or scene opener) · `answer-caveats` (no "usually / unless / except / generally / can avoid / in some cases …") · `example` · `how` (≤ 150 words with a visual or diagram) · `check` · `deeper` · `words` (cap per size) · `running-example` (no bench name outside a case-study unit) · `skeleton` (parts = the derived skeleton). Items get the same running-example rule in the Referee (`G1 <item>: names the unit's running example`). `adhy validate`, the Referee's lesson gate and `finalizeTopic` all pass the unit context. |
| Novice and critic | The novice first reads only the answer and returns `restated` + `answer_clear`; `false` sends the lesson back like an assumed term. The critic's content mode adds a lesson-style check (warn, blocking only when it leaves an item unanswerable). Critic and novice see v2 lessons in reading order (`lessonText`: Answer, Example, How it works, Quick check, Go deeper). |
| Docs | `AUTHORING.md` §0 (the contract and its gate ids; §2–§3's ladder and lesson minimums marked legacy), the architect's unit mode (`bench` → shared scenario, `case_study`), setter (plain contexts), coach and tutor prompts ("the lesson's own example"), archetype `lesson_shape` → answer, example, how-it-works, check, go-deeper. |

Tests: `lesson.test.js` +4 (the exemplar passes and derives its skeleton; each lint fails on a crafted lesson; v2 merge and reading-order text; bench items refused outside a case study), `worker.test.js` +1 (an old-format lesson is rejected through the real worker and fake CLI; an answer the novice cannot restate goes back to the author), `lint.test.js` +1 (v2 minutes). The fake CLI now returns answer-first lessons, so the step-10 walk runs the new contract end to end.

## Re-author System design unit 1 (DESIGN_V2 step 8, part 2)

Every unit-1 lesson is now answer-first, in plain words, 6–10 minutes, with its depth behind Go deeper. DNS is split in three. All eight topics passed the Codex critic and the novice simulation, so the unit is `stocked` and no gap banner remains (the three old gaps, `sd-client-server`, `sd-tcp-udp` and `sd-http`, included).

| Topic | Before: words · min | After: words · min | Critic reviews to clean |
|---|---|---|---|
| Client-server | 2,516 · 20 | 542 · 8 | 6 (reopened three times) |
| IP addresses | 2,512 · 15 | 564 · 8 | 5 (reopened twice) |
| TCP vs UDP | 3,573 · 28 | 561 · 10 | 3 |
| DNS (was one big topic) | 4,160 · 38 | 604 · 8 | 3 |
| DNS records (new) | — | 377 · 6 | 2 |
| DNS routing (new) | — | 395 · 6 | 4 (reopened once) |
| HTTP | 3,781 · 28 | 589 · 10 | 3 |
| HTTPS and TLS | 3,696 · 25 | 592 · 10 | 3 |
| **Unit 1** | **20,238 · 154** | **4,224 · 66** | |

Words count everything a learner can read, Go deeper and the check's reasons included (old lessons: `lessonText`, new: `lessonWords`). Minutes are `est_min` (lesson plus exit ticket); reading alone is 4–6 minutes per lesson.

**Lessons.** Written by hand to the new contract, each from one real example checked against live sources rather than a story: `dig` on `wikipedia.org` (A `103.102.166.224`, TTL 180 s, `www` CNAME `dyna.wikimedia.org`, NS `ns0–2.wikimedia.org`), `dig +trace` (root → `.org` → `ns2.wikimedia.org`), the GeoDNS answers by client subnet (`185.15.59.224` = esams for a UK network, `103.102.166.224` = eqsin for an Australian one, confirmed by reverse DNS), `curl` on `en.wikipedia.org` (200, 404, and 301 from plain `http://`), and its TLS certificate (`*.wikipedia.org`, Let's Encrypt, TLS 1.3, AES-128-GCM). The step-11 critic corrections are kept: IPv6 designed in anticipation of exhaustion, documentation ranges not routed, idempotence as the same intended effect, PUT alone not preventing a double charge, 429 saying nothing about server health, TCP giving up on a dead network, routers working at layer 3 only, server counts rounded up, two-tier risks stated with their conditions.

**DNS split.** `sd-dns` (resolution and caching, standard), `sd-dns-records` (micro) and `sd-dns-routing` (micro), in the architect's `sd-p1` and recompiled (`adhy compile` reproduces `course.json`). The `serves o4` link moved to the topics that serve it (routing: sending users to a region; records: a CNAME to the CDN edge), so all three stay **must** and `sd-dns` is must by requires-closure; the route is 92 topics. The unit file follows the compiler: 8 topics, `halfway_after` 3 (5 route topics), the concept map and capstone `uses` updated, `case_study: false` (the Stubwhistle bench stays for the capstone, Lab and Field cases). 22 DNS items moved by KC with new ids and families (sealed forms intact per topic); 12 new items written to fill the quotas; `sd-dns/placement-2` (records) dropped and `placement-3` (resolution) added. The critic's step-3 diff `f1` targeted the old combined topic and is now a no-op (`adhy diffs` regenerated; `author-fixes.json` restored after `adhy diffs` dropped the Referee's KC fixes). Unit-1 minutes fell from 154 to 66; the forecast was re-run: 31.29 weeks at 90 min (was 30.43; the weekly topic ceiling binds, and the route has two more topics).

**Items.** 37 practice and exit items named Stubwhistle; the Referee's patch path rewrote their contexts (setter, 4 jobs), G2 re-derived every number and the G3 blind solver agreed with all 37. All 12 new DNS items, and every item whose stem or options changed during critic fixes (17 more), went through G3: 0 disagreements. Deterministic gates (schema, refs, G1 quotas and lesson checks, G2, G5, running-example) pass on all eight topics.

**Critic pass.** Codex `gpt-6.1-sol` through the existing `review` job and Referee, bounded to the eight topics, with the novice simulation (Claude) before each round. Its repair jobs were set aside and each finding was fixed by hand, then reviewed again: round 1, 17 blocking findings on all 8; round 2, 10 on 7 (`sd-dns-records` clean); round 3, `sd-dns`, `sd-tcp-udp`, `sd-http` and `sd-https-tls` clean, 3 topics left with one finding each. Those three were reopened (logged in `verify.json`, as in step 11); each further round found one new, narrower issue, and all three passed after one to three more single fixes. Typical findings: an item testing something only a later topic teaches (ClientHello, Content-Length, layer-2 frames: taught now), an over-absolute sentence ("the worst case is one TTL", "a layer-4 device sees only addresses and ports", now fixed in the KC too as `kc-osi-l4-l7` v2), and stems that did not rule out a second defensible answer. One finding was a pipeline bug: `reviewInputs` never sent an item's `code`, so the critic judged a predict-the-output item without its program; it sends `code` now.

**Tokens** (`courses/system-design/runs/reauthor-u0.json`, 62 calls): Claude 235k in / 75k out (4 patch jobs, 10 blind solves, 19 novice runs); Codex 1.13M in / 29k out (29 reviews). 35 minutes of call time. Lessons and new items were written in this session, not by the worker.

**Found on the way.**
- The lesson Markdown turned backtick pairs into inline code before parsing, so fenced blocks (the text diagrams) rendered as stray backticks. `mdToHtml` now leaves fenced blocks to `marked`; `.md pre` is styled and scrolls inside its box.
- v2 sections carry their derived block ids, so a tutor bridge lands after the right section; a bridge with no focus goes after the quick check, never inside Go deeper.
- Next offered a planned practice set as soon as *one* of its topics had been read, and practice-start bounced back to Next when it could not build the set: the step-11 walk looped on day 1 (DNS read, DNS records not yet). A set is now ready only when every topic in it has been read.
- The stage-1 placement probe moved from `sd-dns`/`sd-ip-addresses` to `sd-rest`/`sd-http` (two more must topics shift the median). Their 2-item pools do not exist yet, so placement skips stage 1 until the next worker run with the `probe` scope generates them.

Screenshots: `ux-review/v2/12-lesson-dns-v2.png`, `13-lesson-http-v2.png` (light, 1440 px). Tests: `reauthor.test.js` (+3: every unit-1 lesson passes the contract at 5–12 min; no Stubwhistle in lessons or items; the DNS split's KCs, items, route, halfway point and concept map agree), plus updates where tests read the old DNS lesson (`lesson`, `tutor`, smoke `tutor`), the critic diffs (`diffs`), the probe set (`placement`) and the half-practiced unit (`stockplan`).

## Make my course from the browser (DESIGN_V2 step 8, part 3)

Typing a new goal on Home now builds the course. The build page shows plain-words progress ("Building your course…", "Outline ready…", "First lesson ready") and then opens the preview.

| Piece | What |
|---|---|
| Endpoint | The local bridge (`bridge/server.mjs`, same Host, Origin and bearer-token checks as the tutor routes) gains `GET /build`, `POST /build { goal, provider }` (202) and `POST /build/cancel`. `bridge/build.mjs` runs `adhy architect --goal … --id … --vendor <provider>` with the intake chips the terminal command used, (an outline that keeps critic findings counts as ready: they become proposed edits on the preview, as in step 3), then `adhy stock --course <id> --adopted --scope <unit 1>,kcfix` and `adhy worker` on the same scope (`--port 0 --exit-on-quota`). The CLI children get the subscription-only environment (`subscriptionEnv`: no API keys, no nested-session variables). |
| Steps | Parsed from the CLI's own lines: `1 scout` → sources; `2 course pass` → planning; architect exit 0 with the course in `courses/index.json` → outline ready; the first route topic of unit 1 leaving `stub` → first lesson ready. The worker keeps stocking unit 1 in the background after that. Token totals come from the architect's summary line and the worker's per-job lines. |
| Provider | The page sends Settings → AI tutor's provider. The architect decides what it supports (`architectVendor`, `tools/architect.mjs`): Claude runs it; a Codex pick falls back to Claude, because Codex's strict output schema rejects the architect's course and stage schemas (checked with a real `codex exec --output-schema` call: "'required' is required to include every key in properties. Missing 'split_of'"). The CLI logs `architect · author on claude (picked codex: …)`, the bridge logs it, and the page says "Using Claude: Codex can't plan courses yet." The critic stays on the other vendor, as before. |
| Guards | One build at a time (409 `busy`), a finished course is not rebuilt (409 `exists`, the page opens it), Try again on an unfinished build resumes at the first lesson without re-planning, cancel (SIGTERM to the architect's process group; a graceful SIGTERM to the worker so running jobs finish), state in `desk/build.json` so a reloaded page picks the build up (a build whose process died reads as "interrupted"), and a usage limit read with the worker's `classify()` and shown plainly with its reset time. |
| Page | `app/views/home.js` `BuildPage`: starts the build once (a fresh goal from the box), polls every 1.5 s, three steps with ticks, Stop building, Try again, and the old terminal instructions when no bridge is running. |

**Real run: "Python decorators"** (Playwright on the real app and bridge, ports 8751/8775, the CLIs' default models; Settings left at Claude, so the architect ran on Claude and the critic on Codex).

| Attempt | What happened | Time | Tokens (in incl. cache / out) |
|---|---|---|---|
| 1 | The scout fetched PEP 318, PEP 3129, the `functools` docs and the descriptor HOWTO (all HTTP 200) but read 0 sections from each: they are reStructuredText and the TOC parser only knew `#` headings. With no source every topic was capped at optional, and lint L13 (every outcome needs a must topic) blocked. The page said "This build stopped" with Try again. | 8.9 min | Claude 91k / 71k (6 calls) |
| fixes | The scout reads underlined headings (RST and setext; the first adornment is the top level) — the four sources now give 11, 7, 1 and 4 sections, the Markdown sources are unchanged. A skeleton that fails its blocking lints is no longer added to `courses/index.json`. | | |
| 2 | 4 sources, 13 candidates, 1 stage, 4 units, 25 topics (23 must), route 23, every lint passing. The architect's 2 critic rounds left 3 findings (two `serves` links, one KC), which the CLI reports as a gap with exit 1; the bridge counted that as a failure. Fixed (critic gap = outline ready; resume) and resumed from the page. | 14.5 min | architect: Claude 113k / 70k (4 calls + 1 cached), Codex 283k / 12k (2 critic calls) |
| 2, resumed | Outline kept; unit 1 outline, then the first lesson (`pd-first-class-functions`, written to the v2 contract and through the Referee's v2 gates) **68 s** after resuming. The page showed "First lesson ready" and opened the preview: *Python Decorators: From @ Syntax to Descriptors*, Basics → Core → Advanced, first lesson "Functions are objects you can pass around", about 10 weeks at 1 h a day. Background stocking was then stopped through `POST /build/cancel` (graceful: running jobs finished) to keep the run bounded: 4 lessons, the unit outline and the Lab accepted, 7 jobs left queued for `adhy worker --course python-decorators`. | 1.1 min to the lesson | stocking: Claude 72k / 61k |

From typing the goal to the preview, without the stop to fix the bridge: about **15.6 minutes** (attempt 2). Tokens for the successful path: Claude ≈ 185k in / 131k out (architect 113k / 70k + stocking 72k / 61k up to the stop), Codex 283k / 12k (the architect's critic); attempt 1 added Claude 91k / 71k. The new course is committed as the run's record (`courses/python-decorators`, 25 atlas stubs, 4 drafted lessons).

The first lesson's answer, as written by the author: "A **first-class function** is a function you can handle like any other value, such as a number or a string. You can give it another name, store it in a dict, pass it to a function, or return it."

Tests: `build.test.js` +5 (the endpoint through a fake `adhy` at the process boundary, `tests/fixtures/fake-adhy.mjs`: steps and tokens, provider fallback logged, one at a time, existing course, reload, interrupted, cancel kills the process, quota with its reset time, a critic gap continues, resume skips the architect), `scout.test.js` +1 (RST and setext headings), smoke `build.test.js` +3 (both themes: Home → Make my course → plain-words progress → the preview, the Settings provider sent, the jargon lint; a reload picks the build up, Stop building, the usage-limit message).

## Home: explore sample courses

Home showed only the goal box, so a new visitor saw nothing of what a course looks like. The existing courses now sit under it as samples.

| Piece | What |
|---|---|
| Explore row | `app/views/explore.js`. Under the box on first-visit Home, and under "Learn something new" on returning Home: one card per course in `courses/index.json` that the learner has not started (a started course is only in Continue / Your other courses). A card shows the title (before any colon), "By the end, you can …" (the capstone outcome, cut at its first `:`, ` via ` or ` — `, two lines at most), the level path as pills, "N topics · about X weeks at 1 h/day" (`weeksFor` at 60 min, the same number the preview shows at 1 h), the first lesson, and a navy cover with a gold motif, three kinds, chosen by the course's place in the index. The whole card opens `#/preview/<id>` (stretched link); the preview already shows Start course, or Continue once started. The cards load through `useSketchSource`, so the preview opens from cache. |
| Sample lesson | "See a sample lesson" opens `#/sample/<course>/<first topic>`: `LessonPage` with `sample`. It sets `setReadOnly(true)` in the store (`emit` and `emitMany` record nothing) and check mode (no doubt window), does not pick the course, drops bridges, notes and the selection toolbar, and ends with "See the course" (the preview) and "Back home". The quick check still grades on the page. |
| Chips | One chip per existing course opens its preview. Idea chips (SQL, DSA for interviews, Machine learning) fill the box for Make my course. |
| Fix | A course with no forecast (Python decorators) no longer asks for `forecast-grid.json` (a 404 in the console): the fallback catalogue entry sets `grid` only when the course has a forecast. |

Calm motion only: a 3 px hover lift, none with reduced motion. The box stays the one primary action; the cards have no buttons. Tests: smoke `v2.test.js` +2 per theme (card → preview with Start course and the same 1 h estimate, then started: Continue card, gone from Explore, preview says Continue; the sample lesson's quick check answered, 0 events in memory and in storage, the course not picked, Home still a first visit), and the first-visit and returning Home tests now check the cards, the chips and their order. Core 339/339, smoke 56/56. Screenshots: `ux-review/v2/14-home-explore-{first,returning}-{light,dark}.png` (1440 px).

## Home: simple being-built state

How long a course takes to build depends entirely on the topic, so the build no longer shows steps, percentages, times or stage names. A course being built is just a course on Home that says so.

| Piece | What |
|---|---|
| Make my course | `startGoal` → `makeCourse` (`app/views/home.js`) posts `POST /build` from Home and stays on Home. A goal that matches a sample course still opens its preview. A second goal while one builds gets one line under the box: "Another course is being built. One course is built at a time." With no local app running, `#/build/<id>` says how to start it (`npm start`, or the one-course command in a fold); that is all that is left of the build page. |
| The card | Under **Your courses** (a new section on first-visit Home; on returning Home it replaces "Your other courses"): the goal as the title, a calm "Being built" with a slow dot (none with reduced motion), and a small Cancel. Failed or interrupted: "Couldn’t finish building this course. Try again". Usage limit: "Paused — will continue when your limit resets". Nothing else. |
| When it's ready | Home polls `GET /build` (1.5 s while building, 15 s otherwise, through one shared poller, `useBuild`). On `ready` it reloads the course list in place (`forgetCourseIndex` + `replaceCourses`; also when background writing finishes or pauses, and every minute while it runs), and the card becomes a normal course card that opens the preview with Start course. Courses you built are remembered in this browser (`adhy.mine.v1`), so they sit under Your courses, not Explore. |
| Paused really continues | The bridge (`bridge/build.mjs`) now resumes by itself at the parsed reset time plus a minute (`graceMs`): a build paused before its first lesson restarts through `start` (resuming at the lesson when the outline exists), and background writing paused after it restarts the worker. The timer is re-armed when the bridge restarts and cleared by a new start, by Cancel and by `close`. Cancel now also drops a paused or failed build (state `cancelled`). |
| Course path | A route lesson whose topic is still a stub shows greyed, unlinked, "Being written", with no minutes (`coursePath` sets `writing`). When nothing is left today and the next lesson to read (`nextTopics`, now exported) is not written, Next says "Your next lesson is being written. Meanwhile, practice what you have learned." and opens `#/practice/done/<course>`: a set over the last 3 read topics that have practice (`practiceable`); with nothing to practice it says only the first sentence. Path topic titles are marked `data-content` (course text, like item prompts): a title such as "…downtime budgets" is the course's words, not ours. |

Guards kept: one build at a time (409 `busy`), Cancel, and the state in `desk/build.json`, so a reload shows the same card.

Tests: core `build.test.js` +1 (a usage-limit pause continues by itself once the limit resets; a paused build can be dropped), `next.test.js` +1 (unwritten lessons are marked). The fake CLI (`tests/fixtures/fake-adhy.mjs`) gains `fail` and `quota-once` modes, `FAKE_STEP_MS`, and `FAKE_COURSE_FROM` (it "builds" a real course by copying it, so the browser can open the result). Smoke `build.test.js` is rewritten around it, with the real `createBuilds` and the fake CLI at the process boundary: both themes, Make my course → Home → "Being built" card (exact text: title, one line, Cancel) → normal course card → preview → Start course → greyed "Being written" lessons; a reload keeps the card, a second goal is refused, Cancel removes it; the failed and paused lines; Next on System design after its 5 written lessons offers practice; the no-app page. The jargon lint runs on each. Core 341/341, smoke 59/59. Screenshot: `ux-review/v2/15-home-being-built.png` (light, 1440 px).

## Make my course: fresh retries, better sources, gaps don't fail

A learner's own build, "AWS Certified Cloud Practitioner CLF2", failed, and every Try again failed the same way in about 0.02 min with 0 tokens ("repair clf-p1-1: cached"). Three causes, three fixes.

| Cause | Fix |
|---|---|
| **Try again replayed the failed attempt.** `makeAgent` cached every output in `desk/cache/<job>-<hash of inputs>.json`. The inputs of a retry are the inputs of the failure, so every job, repairs included, came back from the cache and the result was identical. | The cache is per course (`desk/cache/<course>/`). Each agent remembers the files it read or wrote; when an attempt fails (a real blocker, schema errors, or a thrown error that is not a usage limit or a logged-out CLI), `architect()` deletes them ("cache · dropped N saved output(s) from this failed attempt"). `--fresh` skips cache reads altogether, and the bridge passes it on Try again after `failed` (`attempt` counts up in `desk/build.json`). An interrupted build, a cancelled one, or a usage-limit pause still resumes from the saved outputs, because nothing in them was judged wrong. The effort is part of the cache key. |
| **Junk sources.** The scout pinned one source, a GitHub notes README, and read only its "Buy This … PDF", "Other AWS And Azure Certification Notes" and "Star History" sections. The README's real outline is its "Table of contents": 20 links to `./sections/*.md`, each with a comma list of subtopics. The parser skipped every section called "Table of contents". No official exam guide was proposed. | **Reading the goal:** `propose` now returns `reading` (typos and shorthand fixed, the exact syllabus or exam named), a roadmap.sh `roadmap` slug, and `authority` (`official` / `secondary`) per URL. The reading goes to `map` and the course pass. "Certified" now reads as an exam goal (`intake.js`). **Authority first** (`adhy-scout` skill): official syllabus or exam guide, official docs, roadmap.sh, then at least one reputable secondary source; examples in the skill are generic (AZ-900, PMP), not this case. **Parser** (`app/core/scout.js`): junk sections are dropped and reported (`JUNK_SECTION`: purchase and ad sections, sponsor and donation, star history, "other … notes / certifications / courses", related links, disclaimers, survey, contributors, FAQ); blocks marked out of scope are skipped; a contents list that links to the source's own documents becomes the outline (one section per link, its nested items as entries), while a contents list of `#anchors` is still skipped; short plain bullets count as entries in list-shaped sections (an exam guide's "Knowledge of" lists, a services list). **Fetching** (`readSource`, `tools/architect.mjs`): an HTML page first tries its Markdown twin (`.html` → `.md`), else its headings and lists; a short index page (under 10 sections) has its same-site Markdown sub-pages followed, up to 12. **Quality check** (`sourceQuality`): at least 2 sections and 3 entries, and no more junk sections than content sections; a rejected source is logged with its reason. **Second round:** with fewer than 2 usable sources, or none official or roadmap.sh, `propose` runs once more with `kept` and `rejected` (reasons included). |
| **A sourcing gap failed the build.** Lint L14 blocked 14 must topics ("sourcing_gap: must topic without a source"). After the two repair rounds the architect reported `GAP (lints)`, never added the course to `courses/index.json`, and the bridge said "couldn't plan a complete course". | Must topics still without a source after the repair rounds are kept: `compile` marks them `sourcing_gap: true` with the `generated-only` badge, L14 passes a marked gap ("14 must generated-only (sourcing gap recorded)") and still fails an unmarked one, and the run file records them (`accepted.generated_only`). The repair rounds still get them first (`routeFailures` routes every marked gap to its stage). Any other lint failure left after the rounds is kept and recorded too (`accepted.lints`); a prerequisite link to a topic that does not exist is dropped and recorded (`accepted.dropped_requires`). Only real blockers fail a build (`outcome: failed`): schema errors, a cycle (`compile`'s "requires cycle" is now an L1 failure that gets the repair rounds first, then fails cleanly), duplicate topic or KC ids, or no topics at all. `adhy validate` and the dev course check (`?dev=1#/notebook/contract`) read the run file and list kept items apart from blocking ones (`splitKept`), so a ready course with kept items validates while anything unrecorded still blocks. A failed attempt writes no atlas stubs. A retry that succeeds removes the stubs, unit, stage and findings files of the earlier attempt that the new plan doesn't use (`pruneStale`; only for a course not yet in the index). The learner never sees any of this: the jargon lint now hides "generated-only", "sourcing gap" and "unsourced". |

Run file (`courses/<id>/runs/architect-1.json`) gains `outcome`, `accepted`, `pruned`, `effort`, `fresh`, the scout's `reading` and, per proposed URL, `authority`, `read` (the URL actually read), `followed`, `dropped` (junk section titles), `kept`, `reason` and `round`. The CLI prints `KEPT (no source)`, `KEPT (lints)`, `KEPT (links)` and `outcome:`.

Tests (fake `claude`/`codex` at the process boundary; the fake now records each call's mode and effort, and `FAKE_ARCHITECT` scripts the architect modes): `coursebuild.test.js` +4: **junk-source rejection** (the failing README's shape is rejected as "no course content"; a notes repo is read through its contents list; plain bullets only in list-shaped sections) and, through the CLI, the scout reading the goal, rejecting a junk README, asking again and pinning an official guide via its Markdown twin with three linked pages followed; **gap proceeds** (two unsourced must topics after one repair round: ready, marked generated-only, L14 passes, recorded in the run file); **retry not cached** (a cycle fails, its 5 saved outputs are dropped, the retry makes all 5 calls again; a good attempt keeps its 4 outputs and a resume makes 0 calls; a fresh attempt makes 4). `architect.test.js`: the old "blocking lints become a visible gap" test now checks the new policy (L6 kept, a dangling prerequisite dropped, duplicate ids still fail). `build.test.js` +1: Try again after a failure passes `--fresh` (attempt 2); the first attempt and a usage-limit resume do not. `lint.test.js` +1: kept items don't block, unrecorded ones do. Found by the real run below: the smoke dev check ("every course 0 blocking") failed once the AWS course was listed, because of its kept L9; it passes now through `splitKept`.

**Real retry of the learner's build, once, through the app's own Try again** (the app and bridge started on 127.0.0.1:8752 / 8776, driven with Playwright; the learner's own running `npm start` was left alone; Settings at their defaults, so effort high for both providers):

| | |
|---|---|
| Home card | "Couldn’t finish building this course. Try again" → click → "Being built" (`attempt` 2, `fresh`) → a normal course card, "AWS Certified Cloud Practitioner (CLF-C02)", under Your courses → the preview with Start course ("By the end, you can pass the CLF-C02 exam under exam conditions", Basics 32 → Core 73 → Advanced 54 topics, about 48 weeks at 1 h a day). The jargon lint is clean on Home in all three states, the preview and the first lesson; 0 page errors. A browser that did not start the build shows the course under Explore. |
| Sources | Reading: "AWS Certified Cloud Practitioner, exam CLF-C02: …" ("CLF2" read as CLF-C02). Pinned: roadmap.sh/aws (slug proposed by the scout; 18 sections, 101 entries); the official exam guide on docs.aws.amazon.com (proposed as `.html`, read through its Markdown twin, 6 linked pages followed: the 4 domain pages, in-scope services, technologies and concepts; 44 sections, 296 entries; "Survey" dropped); the same notes README as before, now read through its contents list (20 sections, 200 entries; "Buy This …", "Other AWS And Azure Certification Notes" and "Star History" dropped). Rejected: an AWS overview whitepaper page (too thin: 1 section) and a Well-Architected URL (404). 192 candidates. |
| Plan | 9 stages, 35 units, 170 topics (159 must, 11 optional), route 159, scope field. L14 "none generated-only": every must topic cites a real source (the failed attempt had 14 unsourced). First compile: 1 item, a citation to a notes entry id that does not exist, fixed by one stage repair. Critic (Codex), round 1: 15 blocking → 7 stage repairs. After them the route was 159 topics, over L9's guideline of 150; it has no stage to route to, so it was kept and recorded (`accepted.lints`) instead of failing the build, which is exactly the old failure mode. Round 2: 9 blocking findings (for example, four services AWS lists as out of scope taught as answers, support-plan details out of date, a data-transfer pricing rule stated too absolutely), kept as proposed edits as before (`GAP (critic)`, `outcome: ready`). |
| First lesson | Unit 1's outline, then "What cloud computing is" (`clf-what-is-cloud-computing`, 8 min), accepted on its third draft after the answer-first gates rejected two (how-it-works at 152 words; a story opener). Its answer: "**Cloud computing** is renting computing power, storage and databases from a provider such as AWS over the internet. You get them within minutes of asking (**on-demand delivery**) and pay only for what you use (**pay-as-you-go pricing**)." |
| Time | Try again 12:26:21 UTC → outline ready 13:39:02 (the architect: 72.3 min, 22 calls) → first lesson ready 13:43:28: **77.1 min**. The scout's map (192 candidates, 399 s) and the nine stage passes (2–7.5 min each, one after another) dominate. |
| Tokens to ready | Architect, Claude (20 calls: propose, map, course pass, 9 stages, 8 repairs): input 62 + cache read 369,519 + cache write 896,597, output 605,429. Architect, Codex critic (2 calls): input 1,569,393 (1,321,984 of it cached), output 20,892. Writing up to the first lesson: input 18 + cache read 28,902 + cache write 53,410, output 93,554. About **720k output tokens** in all. |
| After ready | Background writing should have stopped at ready. My observer was waiting for the Your-courses card in a second browser context, where the course is not remembered as the learner's, so it ran 6.5 more minutes before `POST /build/cancel` (graceful). That added 148,161 output tokens (writing total: input 102,045 + cache read 105,029 + cache write 196,811, output 241,715): unit 1's other two lessons, stock and forms for one of them, a Codex review and a patch; 21 worker jobs in all. |
| Clean-up | The new attempt removed 61 stub topics, 23 unit files and 2 stage files from the failed attempt that the new plan does not use (`pruned`). |

The course, its 170 atlas topics, its `courses/index.json` entry and the worker's desk files are the learner's own build and are left uncommitted.

Not done here: a single bad citation still costs a whole stage repair (147 s, 21k output tokens); dropping a citation that does not resolve, when the topic has another real one, would be cheaper. Stage passes run one after another, so a nine-stage course takes over an hour to plan.

Tests at this step: core 347/347 (+6), smoke 59/59.

## Settings: real effort levels, default high

There is no "default" effort: an effort is a level the provider's harness takes for the selected model. Settings → AI tutor now shows only those levels, starts at High, and every tutor call and every Make my course job runs at the chosen level.

**What T3 Code does, and what is mirrored** (read in `pingdotgg/t3code` on main: `apps/server/src/provider/ClaudeModelCatalog.ts`, `CodexProvider.ts`, `claudeModelOptions.ts`, `orchestration-v2/Adapters/*AdapterV2.ts`, `packages/shared/src/model.ts`):

| T3 Code | Here |
|---|---|
| Effort options per model come from the harness's own report, never a fixed list: Claude from the Agent SDK's model info (`supportsEffort`, `supportedEffortLevels`), Codex from the app-server's `model/list` (`supportedReasoningEfforts`, `defaultReasoningEffort`). | Same data, already detected token-free by the bridge: Claude `initializationResult().models[].supportedEffortLevels`, Codex `codex debug models` → `supported_reasoning_levels`. `effortsOf` now also intersects them with the levels the installed SDKs accept (`EFFORTS` in `app/core/tutor.js`), so a level the SDK can't take is never offered. |
| Labels Low, Medium, High, Extra High, Max, Ultra. | `EFFORT_LABELS`: Low, Medium, High, Extra high, Max, Ultra (a radio group, `data-effort` = the level id). |
| A stored choice the selected model doesn't have falls back to that model's default option. | No default exists, so it falls back to the nearest level below (`clampEffort`); a model with no levels (Haiku 4.5) shows no effort row and sends none. |
| "ultrathink" is a prompt-injected value: T3 prefixes the prompt with `Ultrathink:` and sends no SDK effort for it. | Not offered: the Agent SDK's `EffortLevel` has no ultrathink. |
| Effort is sent with each turn (Claude: the `effort` query option; Codex: on `turn/start`, because a resume drops the pinned effort). | Claude: `effort` on every `query()`, resumes included. Codex: `modelReasoningEffort` on every `startThread`/`resumeThread`. |
| Subscriptions run through the harnesses: Agent SDK `query()` for Claude, `codex app-server` for Codex. | Unchanged: Agent SDK `query()` and `@openai/codex-sdk` (pinned, wraps `codex exec`), subscription-only env. |
| Keeps a "Default" option for Claude ("`default` is not an effort, so choosing it sends none"). | Removed, as asked. |

**Levels, verified against the installed packages, not memory.** Claude (`@anthropic-ai/claude-agent-sdk` 0.3.325 `EffortLevel`; `claude --help`: `--effort <level> (low, medium, high, xhigh, max)`): low, medium, high, xhigh, max. Per model on this login: Opus 5.5, Fable 5.2, Sonnet 5.5, Haiku 5.5, Opus 5/4.8/4.7, Sonnet 5, Fable 5.1/5 have all five; Opus 4.6 and Sonnet 4.6 lack xhigh; Haiku 4.5 has none. Codex (`@openai/codex-sdk` 0.170.0 `ModelReasoningEffort` = minimal … ultra, persistent; codex-cli 0.170.0 `debug models`): low, medium, high, xhigh, max, plus ultra on every listed model except the Luna ones. No listed model offers minimal or persistent, so they are not shown. `tests/core/tutor.test.js` reads both `.d.ts` files and fails if the lists drift.

| Piece | What |
|---|---|
| Settings | `app/views/tutor-settings.js`: the selected model's levels only, High preselected, no Default. `app/store.js` `hydrate` runs `migrateEfforts`: a saved `null`, `''` or `"default"` (what the old Default button stored) becomes `high`; new installs start at `{ claude: high, codex: high }`. |
| Tutor calls | `effortFor(health, provider, model, settings)` (saved level, clamped to the model) is what the chip status carries and what doubt, follow-up and patch send. The bridge refuses a level the provider doesn't take (400 `bad_effort`, nothing reaches the provider) and logs it (`[tutor] <kind> <provider> <model> effort <level> …`); the patch reply carries `effort`. |
| Builds | Make my course sends `efforts: { claude, codex }` (each clamped to that provider's default model, the one builds use). The bridge validates them, keeps them for a quota resume, and passes `--claude-effort` / `--codex-effort` to `adhy architect` and `adhy worker`. The architect gives each agent its vendor's level (author, critic, and the critic's Claude fallback) and logs `effort: author claude high · critic codex high`; each call in `runs/architect-1.json` records `effort`. The worker logs `worker · effort: claude high · codex critic high` and `▶ lesson-… (P1, adhy-author, claude high)`, and each job's usage records `effort`. `claude -p` now gets `--effort` (the worker checks the flag exists, like the others); Codex already got `model_reasoning_effort`. Terminal runs default to high for both (the worker's critic was medium). |

The real AWS retry above ran with these settings: both providers at high, logged per call in its run file and per job by the worker.

Tests: core `tutor.test.js` +2 (the level lists equal the installed SDK types and ultrathink is absent; clamping, hidden levels, a model with none, offline, migration of "default"), `bridge.test.js` +1 (doubt, follow-up and patch carry and log the effort; ultrathink, ultra on Claude and "default" are refused before any provider runs), `build.test.js` (the fresh-retry test also checks the efforts reach the architect and the worker, and that an unknown level is refused), `worker.test.js` step 10 (`--claude-effort xhigh --codex-effort medium` reach every CLI call and every job's usage; `--effort` is a checked flag). Smoke `tutor.test.js`: Opus shows Low and High with High selected, Haiku 4.5 shows no effort row, Sonnet shows Low and Medium with Medium chosen by clamping, and the doubt, follow-up and patch run at high; +1 per theme: saved `null` / `"default"` efforts open as High, and Codex lists Low to Ultra. Smoke `build.test.js`: Make my course sends the efforts.

Tests at this step: core 350/350 (+3), smoke 61/61 (+2), with the learner's AWS course on disk as well as without it.

## Faster course builds: parallel stages, targeted repairs, early first lesson

The AWS build took 72.7 minutes to its outline and 77.1 to its first lesson. Two causes: the nine stage passes ran one after another, because each needed the earlier stages' topics (S3-6), and one bad citation sent a whole stage back for repair (147 s, 21k output tokens). Stage passes now run in parallel against a shared plan, repairs patch only the topics that were flagged, and the first lesson starts as soon as the plan can no longer change.

| Piece | What |
|---|---|
| Stage plan | The course pass also returns `plan`: for each stage, the main topics it will introduce, with planned ids and titles. The stage's title, outcomes and terms are its existing course-pass fields `title`, `outcome` and `provides`. The job schema requires `plan`. `planErrors` rejects a plan that leaves out a stage, plans the same id twice or drops the id prefix; that counts as a schema error and is retried. The plan goes into the run file (`plan`). `course-pass.json` and the compiler's inputs are unchanged. |
| Parallel stage passes | Each stage pass gets the whole plan instead of the earlier stages' topics. They run at the same time, at most 4 (`CAP`; `--parallel` is clamped to it), largest `topic_estimate` first. The skill's stage mode (`adhy-architect`): write your planned topics, refer to other stages' topics by planned id, never require a topic from a later stage, and use an earlier stage's terms in its `provides` wording. |
| Merge and reconcile | `app/core/reconcile.js` is deterministic and runs before every compile: after the stage passes, and again after each repair round. It logs each change in the run file (`reconciled`). In order: (1) adds a missing id prefix. (2) Merges a topic two stages both wrote (same id, or same title with a matching KC) into the earlier copy, keeping its `serves`, terms and citations and rewiring references to it. A shared id with different content is renamed `-2`, with its own stage's references; duplicate KC ids are renamed. (3) Resolves `requires`, `suggests` and `confusable_with` against the real ids: exact match, then the planned title, then a near id or title (≥ 0.6 token overlap and a clear winner). (4) Fixes citations: the same entry under another section, an entry whose title matches the slug, or else the cited section itself. A citation that still doesn't resolve is dropped when the topic has another real one. (5) Aligns variant spellings to the stage's `provides` wording. (6) Makes a term used before the topic that introduces it be introduced at its first use. The prechecks and lints then run as before (S3-7), and only what is left goes back to the model. |
| Targeted repairs | New architect mode `patch`. Input: the stage context, the named topics in full, `editable`, the stage's other topics and every other stage's topics in compact form, and the failures and findings. Output: `{ topics, remove }`, only the topics that changed. It is validated (schema, editable ids only, existing sections) and applied in place (`applyPatch`). A finding on a topic or one of its KCs names that topic, and a cycle names its topics. A finding on a stage, an outcome or a group may change any topic of that stage: all of them go in, in full, and still only the changed ones come out. Only unit and stage size problems (L9, L11, L12, L17) still get the whole-stage `repair`. Patches for different stages run in parallel (≤ 4), and the round limits are unchanged. |
| Early first lesson | The last critic round only records its findings; they are never applied. So once the last repair round is done, the plan is final. At that point (`freeze`) the architect writes the course, units, atlas stubs, index entry and a provisional run file (`pending`), and logs `outline ready: <id>`. The bridge starts the first lesson on that line while the architect's last critic round is still running. The worker gets 3 slots, so with the critic's call the total stays at 4. Afterwards the architect writes only the findings file and the final run file (`early_outline`). If that last round fails, the failure is recorded (`critic_error`) and the build carries on. Nothing is published while a repair round can still change stage 1, or any other stage: tiers, the route, and so the first lesson itself depend on every stage. A build without a critic, or whose first critic round finds nothing blocking, publishes at the end as before. |
| Bridge | Tracks the architect and the worker as separate processes (`pids`). Cancel stops both, and a restart that finds neither alive reads as interrupted. `finishing` is set while the architect is still ending and counts toward one-build-at-a-time. A usage-limit resume that fires while the architect is still finishing tries again a minute later. `bound: 'first-lesson'` (measurement only): the worker gets the first topic's scope (`scopeFor` now accepts topic ids, meaning that topic's jobs plus its unit's outline) and one slot. At ready the bridge stops it, re-signalling the worker's process group every 200 ms until it exits. The first real run showed why: a single signal raced a job the worker had started milliseconds later. |

**Real runs: "SQL for data analysts"**, bounded to the outline and the first lesson. Both used the bridge's own build module (`createBuilds({ bound: 'first-lesson' })`) on an isolated data root (`desk/cache/measure-sql`, gitignored, deleted afterwards), so the learner's `courses/index.json` and desk files were never touched. Claude (claude-opus-5-5) was the author and Codex the critic, both at high effort. Run 1 is the first measurement, made before the bound fix. Run 2 is a fresh re-run with the fix and no reused outputs.

| From Make my course | Run 1 | Run 2 |
|---|---|---|
| Sources | 2.4 min: roadmap.sh/sql (16 sections, 113 entries) and a SQL cheatsheet README; three thin pages rejected | 2.6 min: roadmap.sh/sql, the cheatsheet and sqlbolt.com (two propose rounds) |
| Course pass and plan | 70 s: 6 stages, 58 topics planned | 58 s: 4 stages, 58 topics planned |
| Stage passes, ≤ 4 at once | 4.6 min (calls total 13.8 min: 108–175 s each) | 3.8 min (calls total 13.9 min: 195–229 s each) |
| First compile | 0 to fix, 0 reconcile changes | 0 to fix, 0 reconcile changes |
| Critic round 1 (Codex) | 8.9 min, 11 blocking | 3.0 min, 8 blocking, 4 warn |
| Patch round | 6 patches (4 on named topics, 2 on a stage), 15–93 s and 1.3k–12k out each, 93 s in all | 4 patches, 15–69 s and 1.7k–9.2k out each, 69 s in all |
| **Outline ready** | **18.6 min** | **11.6 min** |
| Unit outline + first lesson | 18 s + 71 s (first draft accepted) | 30 s + 80 s (first draft accepted) |
| **First lesson ready** | **20.2 min** | **13.5 min** |
| Last critic round (alongside the lesson) | 157 s, 4 blocking (recorded) | 161 s, 4 blocking, 3 warn (recorded) |
| Writing stopped | at ready, but one setter job the worker started a few milliseconds after the stop signal ran for about 25 s until it was stopped by hand; a stopped call reports no usage, so its tokens are not in the totals | 0.41 s after ready; the job leased in that window never made a call |
| Course | 6 stages, 13 units, 59 topics (48/4/7), route 52 | 4 stages, 13 units, 58 topics (52/1/5), route 53, about 15.9 weeks at 1 h a day |
| Lints | every phase-S lint passes; L20 warns (2 sources for a field course) | every phase-S lint passes (L20: 3 sources) |

Nothing was kept, generated-only or dropped in either run, and no whole-stage `repair` ran. No round-1 critic target came back in run 1's second round; in run 2 one topic did (`sql-join-aggregate`, with a different claim). Run 2's first answer: "A **relational table** stores data as **rows** and **columns**: each row is one record, such as one order, and each column is a named attribute, such as `price`. You find data by column name and row values, not cell addresses."

| Tokens to the first lesson | Architect, Claude | Architect, Codex critic | Writing (unit outline + lesson) | Output in all |
|---|---|---|---|---|
| AWS CLF-C02 (before; 9 stages, 170 topics) | in 62 + cache read 369,519 + cache write 896,597, out 605,429 (20 calls) | in 1,569,393 (1,321,984 cached), out 20,892 | out 93,554 | ≈ 720k |
| Python decorators (before; 1 stage, 25 topics) | in + cache 113k, out 70k | in 283k, out 12k | (4 lessons by the stop) | ≈ 82k to the outline |
| SQL, run 1 (6 stages, 59 topics) | in 46 + cache read 136,791 + cache write 317,566, out 145,934 (15 calls) | in 433,457 (323,200 cached), out 15,482 | in 4 + cache write 17,665, out 9,518 | ≈ 171k |
| SQL, run 2 (4 stages, 58 topics) | in 36 + cache read 89,976 + cache write 241,314, out 138,629 (14 calls) | in 429,024 (312,064 cached), out 15,398 | in 8 + cache read 8,189 + cache write 19,325, out 11,572 | ≈ 166k |

| Wall time | Outline | First lesson |
|---|---|---|
| AWS CLF-C02, before | 72.7 min | 77.1 min |
| Python decorators, before | 14.5 min | ≈ 15.6 min |
| SQL for data analysts, after | 18.6 / 11.6 min | 20.2 / 13.5 min |

What decides the time now: in run 1, Codex's first critic round alone took 8.9 of the 18.6 minutes; in run 2 the same step took 3.0. Next come the scout (about 2.5 min) and one wave of stage passes (about 4 min). Projected from the AWS run's own call times, and not measured: the scout's map (6.6 min), the course pass, nine stage passes biggest-first on 4 slots (12.7 min instead of 47), critic round 1 (4.8 min) and about 7 patches (2–3 min) would bring a course that size to its outline in about 29 min and its first lesson in about 31–34 min. That is still over 15–20 min. At that size the floor is the three waves of stage passes the 4-job cap forces, the scout's single map call, and the Codex critic.

Quality, as seen in these runs: the lints were the same (all pass, nothing kept), the critic's blocking count fell between rounds as in earlier builds (11 → 4 and 8 → 4; before: 17 → 9, 12 → 8, 15 → 9, 5 → 3), and the first lessons passed on their first draft. The trade-offs:
- A stage pass now sees only the plan, not the earlier stages' finished topics. Exact cross-stage wording therefore rests on `provides` and on reconcile. Neither real run needed a single reconcile change; those paths are covered only by the tests.
- A patch changes only what was flagged, so a fix that needs a wider restructure is left to the stage-scoped patch or to the next critic round.
- The last critic round finishes after the course is visible. Its findings were never applied, so the course is the same; only `findings/2.json` and the final run file arrive a minute or two later.
- As before, a critic finding aimed at an outcome is routed to no stage. Run 1's round-1 `o5` finding (calendar-based 7-day averages) came back in round 2 as `sql-moving-averages`. Routing such findings to the stages that serve the outcome, as lints already are, would be a small next step.

Tests: core `reconcile.test.js` +5: drifted ids (planned title, near id, unmatched left); duplicates merged with `serves`, terms and citations kept and references rewired; a clashing id renamed; two different "Review" topics kept; KC ids and citation fixes and drops; term spelling and order; plan errors, patch scope, `applyPatch` and `stageCycle`. `coursebuild.test.js` +4, through the fake CLI: parallel passes and the cap (6 stages, never more than 4 calls at once even when 8 are asked for, biggest first, each with the whole plan, results in stage order, no repair); merge and reconcile (a drifted id and a duplicate topic, no model call after the stages, the merged topic keeps `o2`, every lint passes); targeted repair (two bad citations become two parallel patches that each see only their topic, a critic finding becomes one patch on its topic, every other topic is deep-equal, no `repair`); early outline (nothing written at critic round 1; the course and the provisional run file are written after the last patch and before critic round 2; the final course equals the early one). `build.test.js` +2: early start (stock and worker start before the architect exits, with 3 slots; ready while it finishes; its totals still arrive; without the line, the old order with 4 slots) and the bounded build (topic scope, 1 slot, stops at ready, and a job started just after the stop signal is stopped too; that check fails with a single signal). Updated: `architect.test.js` (patches instead of stage repairs; duplicates merged instead of fatal; a cycle that survives its patch still fails) and `coursebuild.test.js` (plans in the scripted course passes; `patch` in the gap test). `compile.js` is unchanged: the three goldens and System design recompile byte for byte.

Two smoke runs in this step failed only because the app shell sometimes never rendered (`.topbar .brand`), on different tests each time. A page that loads its scripts from CDNs then rendered 12 times out of 12 in a separate check, and the next full smoke run passed.

Tests at this step: core 361/361 (+11), smoke 61/61.

## Change this course

A learner can now steer a course they are already studying, in their own words. The course path ends with a small **Change this course** box: a text field, an attach button and "See the change". Nothing changes until they press **Apply**.

| Piece | What |
|---|---|
| Ops | The plan-change ops of `schemas/diff.json` (`origin: learner`), produced from five request ops: `skip` → `remove` (the lesson leaves the path, its placement is `skipped`, a dated `skip` override is kept), `restore` → `retier` to must (`why.rule: learner`; a lesson that serves no goal gets its part's goal so L13 holds), `add` → `add` (a new lesson after the one it extends, in that lesson's unit and section, citing the same sources, `requires` it, `serves` its goals or its part's goal), `move` → `move` (after another lesson, possibly into its unit), `deadline` → `deadline` (`budget.deadline`). `withDepth` and `applyAcceptedDiffs` now keep `skipped` lessons off the path, so changing "Aim for" later does not bring them back. |
| Plan | New skill `adhy-change`, mode `plan`: the request, a compact outline of the course (parts → units with `room` → lessons with `on_path`/`skipped`, about 21k characters for the 170-topic AWS course) → `{ reply, ops, cannot }`. Every field is required (nullable where unused), so the schema is also valid for Codex's strict output. `planChange` (`app/core/change.js`) checks each op against the course: unknown lessons, full units (8 lessons), past or unreadable dates and kcs that don't fit the size are reported in plain words (`cannot`), never applied. New lesson ids are `<prefix>-<slug>`. |
| Safety | `adhy change propose` dry-runs the change (`applyChange` in memory, then the phase-S lints) and drops any op that would add a blocking lint failure the course did not already have, with the reason in plain words ("it would use a term before a lesson teaches it", "that part of the course would get too big", …). Apply runs the same check again, validates `course.json`, the changed stage passes, units and new atlas stubs against their schemas, refuses a preview whose course has moved on since (`base.version`), and only then writes. The learner's record (events, evidence, cards, XP) lives in the browser and is keyed by lesson ids that a change never renames or deletes. |
| Preview | `previewOf`: "Adds 1 lesson after “…”: “…”", "Brings back 2 lessons: …", "Skips 3 lessons: …", "Moves “…” to just after “…”", "Sets your exam date to 20 Dec 2026" (interview / target date for other aims), the time in weeks from the closed-form estimate ("About the same time to finish", "About 2 weeks less to finish"), "Not changed: …", and "Your progress is kept." |
| Record | `courses/<c>/changes/<n>.json` (`schemas/change.json`): the request (text, links, uploaded files with size and sha256), the base version, the model's reply, the diff, new lessons, the preview, `cannot`, per-call usage, and `applied` (version, lessons queued for writing). Status `proposed` → `accepted` / `rejected` (or `empty`). |
| CLI | `adhy change propose --course <id> --request req.json [--vendor claude|codex] [--model m] [--effort e]`, `adhy change apply|cancel --course <id> --id <n>`. Propose prints `change: <n>` and the token line; apply prints `writing: <new lesson ids>`. |
| Bridge | `bridge/change.mjs` (`createChanges`), wired into `bridge/server.mjs` and `npm start`: `GET /change?course=`, `POST /change { course, text, files: [{ name, type, data (base64) }], provider, model, effort, efforts }` (64 MB body cap, at most 8 files of 20 MB), `POST /change/apply`, `POST /change/cancel`. One change at a time (409 `busy`). States: thinking → ready / empty / failed → applying → writing → done; cancelled. Uploads go to `desk/uploads/<course>/` (gitignored), kept in full for the learner's own use. New lessons are queued with `adhy stock --adopted --scope <ids>` and written by `adhy worker` on the same scope, at the Settings efforts. A bridge without a change runner answers `GET /change` with `null`. |
| Settings | The box sends the Settings provider, its saved model (`tutor_models`) and the clamped effort. `callCodex` now passes a chosen model (`-c model=…`). |
| UI | `app/views/change.js`: `ChangeBox` (input, paperclip, file chips, one quiet "See the change" button: Continue stays the page's one primary action), "Reading your request…" with Cancel, the preview modal (Apply, Cancel), "Updating your course…", "Your course is updated.", and a disabled box with one plain line when the app isn't running. `BuildingLine` ("Being built" with the slow dot) shows on the path header, the Continue card and the course row while a change is applied or its lessons are written; the courses reload when it finishes. |

Tests: core `change.test.js` (5): a request through the real CLI and the fake Claude becomes `add`/`deadline`/`move`/`remove`/`retier` ops, the course is untouched until Apply, the preview passes the jargon lint, an unknown lesson and an unsafe move are reported in plain words; Apply over a 14-day walked learner on System design keeps every lesson's evidence state, XP and review cards identical, adds no blocking lint, passes `adhy validate`, queues the new lesson and keeps skipped lessons off the path at any depth; cancel and stale previews are refused; the plain-words checks; the bridge module (one at a time, the file stored in full, tokens tracked, cancel, apply → writing → done). Schema fixtures `change.valid/invalid.json`. Smoke `change.test.js` (4): both themes, start System design → type a request, attach a file → "Reading your request…" → the preview (Skips, Adds, the date, "Your progress is kept.", Apply as the one primary action) → Apply → "Being built" → "Your course is updated." with the path updated; Cancel changes nothing; Home's Continue card shows "Being built" while it updates; the offline box. The jargon lint and layout checks run on each screen.

## Sections: question banks, mock exams, case studies, projects

A course can now end with whole sections, not only lessons. Each kind is one schema, one renderer and one guideline.

| Kind | Schema (`schemas/section.json`, `adhy.section/1`) | Renderer (`app/views/section.js`) | Guideline (`adhy-sections` skill) |
|---|---|---|---|
| `question-bank` | `sets` (paper, set or interview round: title, label, minutes, question ids, `source`: title, publisher, url or file, `own-file` / `public`, year, fetched, sha256, and `dropped` duplicates) and `questions` (single or multi choice: stem, options with the key, explanation, 1–3 mapped lessons, level, `key_from`, and the blind-solve `check`) | One row per paper: questions, minutes, where it is from (a link for a public source, "From your file" for the learner's own), the last score, "N answers to check" when a key was disputed; **Take as a test** and Practise | Keep the source's words; map every question to lessons; explanations in our own words for public pages; answers by option text, never letter |
| `mock-exam` | `mock`: papers, questions, minutes, pass mark, and `from` (`bank:<id>` and/or `course`) | One row per mock: "Mock 1 · 30 questions · 45 min, timed · pass mark 70%", **Start** | Assembled by code, seeded per mock (the same mock is always the same paper), from the banks and the course's practice questions (never test forms) |
| `case-study` | `cases`: title, brief, lessons, open questions, minutes | Collapsed cards | Mode `cases` |
| `projects` | `projects`: title, brief, steps, done-when checks, lessons, minutes | Collapsed cards, "Being written" until filled | Mode `projects` |

| Piece | What |
|---|---|
| Where they live | `courses/<c>/sections/<id>.json`, listed in `courses/index.json` → `sections: { <course>: [ids] }` (the same pattern as `findings`, `forecast` and `probe_pools`). The browser loader and `loadCourseBundle` read them; `adhy validate` checks them against the schema. They sit after the last level on the course path (`after: "end"`; a stage id is allowed for later use). |
| Playing a paper | `#/bank/<course>/<section>/<set>/test`: the same test screen as unit tests (one question at a time, Back, Next, **Submit test**, no hints, **Flag question**, "About N min left", the draft kept across reloads). `…/practice`: the runner with Check → Next and the worked answer. The result (`…/result`): "7 of 10 right", one takeaway naming the weakest lesson ("Shaky on IAM roles. Read that lesson again, then retry what you missed." or "Its lesson is coming up on your path."), the pass mark for mocks, lessons to revisit, the disputed-key note, then **Retry missed** (a practice pass over the misses) or Back to your course. |
| Engine safety | A paper records one `bank.paper` event (course, section, set, mode, per-question result, score, minutes, flags) and extra practice a `bank.answer` event. Both are plain records: `foldEvidence` ignores them, so lesson grading, evidence, FSRS cards and XP are untouched (the smoke test checks that no `graded` event is written). |
| Banks feed practice | Each lesson lists its **Asked before** questions (up to three, with "Practise these N"), "More problems" on a lesson adds unanswered bank questions mapped to it ("Asked before"), and mocks draw from the banks. |
| Defaults | `ARCHETYPE_SECTIONS` (`app/core/sections.js`): exam syllabus → "Previous year questions and sample papers" (empty until papers are added) and "Timed mock exams" (30 questions, 45 min, pass 70%); interview target → "Asked in interviews" and "Mock interviews"; tool → "Projects"; concept and field → "Mixed practice" and "Case studies". The architect writes them for every new course; a new course's projects and case studies are written after its first lessons (`adhy section write`, run by the bridge when the build's writing finishes). |
| Change this course | New plan op `section` (`kind`, `title`) → diff op `add_section` (`schemas/diff.json` gains `add_section`, `remove_section` and a `section` field). The preview says "Adds a section at the end: “Timed mock exams”: 2 timed papers of up to 30 questions, mixed from your course." A second section of a kind the course already has is refused ("You already have “…”"). Apply writes the file and the index entry; projects and case studies are then written (`sections: <ids>` → `adhy section write --section <id>` at the Settings provider, model and effort) while the course shows "Being built". |
| CLI | `adhy section write --course <id> [--section <id>] [--vendor] [--model] [--effort]`: fills `writing` sections; lessons the model names that don't exist are dropped, and so is an item left with none. |

Tests: core `sections.test.js` (4): the schema for all four kinds and every archetype default; bank questions as gradable runner items mapped to lessons, a disputed key marked, mocks mixing banks and course practice (never test forms) and stable per seed, misses by lesson, Asked-before lookup, last attempts; duplicates and blind-solve comparison; sections through Change this course with the fake CLI (two added, a third refused, the preview lines, the index entry, `section write` filling projects and dropping unknown lessons, `adhy validate`). `coursebuild.test.js`: a new concept course gets mixed practice and case studies. `build.test.js`: the build writes sections after the first lessons. Schema fixtures `section.valid/invalid.json`. Smoke `sections.test.js` (3): both themes, every kind renders in order with no primary button and no jargon; a paper as a timed test (no Hint, Flag question) → "2 of 3 right", "Shaky on …", the disputed-key note, Retry missed with the one miss → "1 of 1 right" → the path shows "last time 1 of 1"; no `graded` events; practice mode marks only the disputed question; a mock opens with 6 questions; a lesson shows "Asked before" with 2 questions and practises them.

## Paper import

Files and links attached to "Change this course" become a question bank. `tools/papers.mjs`, called by `adhy change propose` before the plan, so the plan and the preview know what was found.

| Step | What |
|---|---|
| Read | `readAttachment`: a PDF (own file or link) through `pdftotext -layout`; a web page through the scout's `htmlToMarkdown` (main or article only: scripts, navigation and footers dropped); a text or Markdown file as is; an image (or a PDF with no text layer) goes to the model, which reads the file itself (`claude -p --tools Read --add-dir <its folder>`, `codex exec -i <image>`; `claudeArgs` in `tools/agent.mjs`). Up to 80,000 characters per source. Each source records its kind, link or file name, fetch date and sha256. |
| Extract | `adhy-sections` mode `extract`, one call per source, in parallel: every multiple-choice question in order with its printed number, the stem and options as written, the key mapped from the source's letters or numbers ("Correct Answer: 3" → `c`), an explanation in our own words for public pages (≤ 60 words, never "option C"), 1–3 lessons from the course's path, a level, and the source's title, publisher, year and kind (paper, set, interview). The schema has every field required (nullable), so Codex can run it too. |
| Clean | `normalisePaper`: option ids `a…h` in printed order, the key mapped to them, unknown lessons dropped and a question left with none dropped, KCs from the first lesson. `dedupe` (word-bag Jaccard ≥ 0.85, stem and options): repeats inside a paper, across papers and against the existing bank are dropped and listed per set (`dropped`). |
| Check | `adhy-solver` mode `solve`, one fresh-context call per paper with the keys removed. A disagreement keeps the source's key and marks the question (`check.agree: false`): the paper row says "1 answer to check", practice labels it "Check this answer", the result explains it. A question with no key in the source takes the solver's answer (`key_from: check`); one with neither is left out and reported. |
| Store | The papers join the course's question bank: the bank the plan asked for, else the existing one (`add_set`, new diff op), else a new "Previous year questions and sample papers" section (`add_section`). Mocks pick up the bank. The preview: "Adds a section at the end: “Previous year questions and sample papers”, with 2 papers and 20 questions." and, when the solve disagreed, "1 answer differs from our own check. It is marked so you can look at it." Sources that could not be read, or held nothing new, are listed under "Not changed". |
| Text policy | The learner's own files are kept in full in `desk/uploads/<course>/` (gitignored) and their questions are stored as written (`source.kind: own-file`). Questions from public pages are stored with the page's link, publisher and year (`source.kind: public`, both required by the schema) and shown with a "source" link; their explanations are written in our own words. |

**Real run 1 · a plain change** (isolated copy of the AWS course in the scratchpad through `createChanges` and the real CLI, Claude at high effort, so the learner's course was not restructured by a made-up request): "Skip IAM basics, go deeper on cost tools, and my exam is on 20 Dec." → in **28.0 s**, one call (`claude-opus-5-5`, in 2 + cache write 14,654, out 2,584): skip "IAM users and groups", bring back "Compute Optimizer: rightsizing recommendations", add "Cost Anomaly Detection, Billing Conductor and Free Tier alerts" after "Cost Explorer vs the Cost and Usage Report", exam date 20 Dec 2026, about the same time to finish; the model kept IAM policies and roles because later lessons build on them and said so under "Not changed". Apply took 1.0 s and queued the new lesson for writing (stopped there to bound the run).

**Real run 2 · two sample papers into the learner's AWS course**, end to end through the app (`bridge/start.mjs` on 127.0.0.1:8754 / 8778, the learner's own `npm start` untouched; Playwright; Settings defaults: Claude, high): the course was started, and the request typed into the box with the two links: AWS's official *AWS Certified Cloud Practitioner Sample Exam Questions* PDF (https://d1.awsstatic.com/training-and-certification/docs-cloud-practitioner/AWS-Certified-Cloud-Practitioner_Sample-Questions.pdf, 10 questions with an answer key; AWS still publishes it on the Cloud Practitioner page, but it is labelled CLF-C01 (2020): there is no public CLF-C02 sample PDF, AWS's official CLF-C02 practice set is on Skill Builder behind a sign-in, and every question is in CLF-C02 scope) and Tutorials Dojo's free *AWS Certified Cloud Practitioner CLF-C02 Sample Exam Questions* (https://tutorialsdojo.com/aws-certified-cloud-practitioner-clf-c02-sample-exam-questions/, 10 questions with answers and explanations, updated April 2026).

| | |
|---|---|
| Time | Send → preview **72.3 s** (two extractions in parallel 24.2 s and 31.9 s, plan 7.9 s, two blind solves 10.9 s and 17.1 s); Apply → done **1.8 s** (nothing to write: the bank is ready). |
| Tokens | 5 Claude calls (`claude-opus-5-5`, high): input 10 + cache read 3,176 + cache write 59,433, output **10,538**. |
| Result | A final section "Previous year questions and sample papers" with 2 papers, 10 + 10 questions (3 multiple-answer), every question mapped to 1–3 lessons (for example the DMS question → `clf-dms-sct`, the CloudFront one → `clf-edge-locations`, `clf-cloudfront`), explanations in our own words, 0 duplicates, and the blind solve agreed with all 20 keys (two at "think" confidence, with notes that the stems are loosely worded and that APN partner names have since changed). The course still validates (0 blocking; L9 was already kept by its build). |
| Played | Paper 1 as a timed test with two answers wrong: "8 of 10 right", "Shaky on Marketplace, Partner Network, Professional Services. Its lesson is coming up on your path.", Retry missed, three lessons to revisit. |

The learner's AWS files changed by the flow and left uncommitted: `courses/aws-certified-cloud-practitioner-clf2/course.json` (version 2, the change recorded), `…/changes/1.json`, `…/sections/aws-certified-cloud-practitioner-clf2-papers.json`, and `courses/index.json` (`sections`). Screenshots: `ux-review/v2/16-change-course-aws-{light,dark}.png` (the preview, re-rendered from the stored change record because the first capture caught the modal mid-fade), `17-aws-papers-{light,dark}.png` (the section), `17-aws-papers-path-light.png`, `17-aws-papers-test-light.png` and `17-aws-papers-result-{light,dark}.png`; the smoke run writes `16-change-course-{light,dark}.png` on System design.

Tests: core `papers.test.js` (3): reading a PDF link, a web page (scripts, navigation and footer gone), an own PDF and an image (sent to the model with the Read tool, and no tools otherwise); normalising keys, ids and lessons; the import through `adhy change propose` with the fake CLI and a local web server (3 sources in parallel, a repeat and a cross-paper near-duplicate dropped, a disputed key marked, a missing key taken from the solve, an unknown lesson dropped, public sources with link and attribution, the preview lines and the jargon lint, Apply storing the bank and the index entry, `adhy validate`, and the same paper again adding nothing). The fake agent answers per source (`bySource`). `change.test.js` and smoke `change.test.js`: an attached file with no questions is reported under "Not changed".

Tests at this step: core 375/375 (+25 over the three commits: change 5, sections 4, papers 3, plus schema fixtures and extended build tests), smoke 68/68 (+7: change 4, sections 3).

Not done here:
- The learner's own uploads are not yet shown anywhere in the app after import (only their questions are).
- An image import was tested with the fake CLI only; both real sources were text (a PDF and a page).
- A request for past papers without attachments makes an empty bank; nothing searches the web for papers on its own.
- Case studies and projects for existing courses are written by `adhy section write`; the mock exam's question count is a default (30 in 45 min for an exam), not the real exam's (CLF-C02: 65 in 90).

## Path: honest lesson states and Generate

Every unwritten lesson on a course path said "Being written", even with no worker running. On System design only unit 1 was written, so most of the path claimed work that wasn't happening, and the learner had no way to ask for a lesson. The path now shows each lesson's real state, read from the job queue through the bridge, and offers Generate.

| State | When (`app/core/genstate.js`, `lessonState`) | Shown |
|---|---|---|
| Ready | The topic file is no longer a stub | The normal row; it opens |
| Writing… | A `kcfix` or `lesson` job for the topic is leased, submitted or validating **and** the worker is alive (fresh heartbeat, `state: on`, its pid alive). For a lesson the learner asked for, its unit's `outline` job counts too | Slow dot + "Writing…" |
| Queued | The bridge's current run holds the topic (asked for, waiting for a build to finish, or its jobs queued), or a course build is writing that unit | "Queued" |
| Paused | The run hit a usage limit; it continues by itself at the reset | "Paused · continues when your usage limit resets" |
| Couldn't write | A job for the lesson or its unit outline is blocked after its attempts, or the run ended without writing it | "Couldn't write this lesson" + **Try again** |
| Not written yet | Anything else, including a job left in the queue with no worker to run it, or a lease held by a worker that is gone | "Not written yet" + **Generate** |

| Piece | What |
|---|---|
| Stock rule | `signal.requested` (in `desk/signal.json`): topics the learner asked for, planned in path order whatever the current unit. The unit outline comes first when the unit is a stub. Each topic then gets the existing `topicPipeline` with `verify: false`: the lesson, practice stock, and unit-test forms for route topics, then the blind solve (G3) that integrates them. The novice and critic reviews (G4) stay with the background rule, so a generated topic is `drafted`: readable, with practice. `GENERATE_KINDS` = outline, kcfix, lesson, stock, forms, solve, patch. |
| CLI | `adhy generate --course c --topics a,b [--retry]` records the request, returns leases held by dead workers to the queue, re-queues blocked jobs with fresh attempts on `--retry`, and queues the first jobs. `adhy worker --requested` re-reads `signal.requested` on every loop, so topics asked for while it runs join the same worker. `--claude-model` passes the Settings model. Jobs in one `plan()` call get created times 1 ms apart, so ties go in plan order, which is path order. |
| Bridge | `bridge/lessons.mjs` (`createLessons`): `GET /lessons?course=` returns `{ run, busy, topics: {id: {state}}, sections: {id: {state}} }`; `POST /lessons { course, topics | unit | section, retry, provider, model, efforts }`. One worker at a time, one course at a time (409 `busy`). The cap is still 4 jobs across all work. Generate waits (Queued) while a course build or a change is running, and a build that is writing a unit holds that unit's lessons as Queued (`othersOf`). A usage limit pauses the run and re-arms it at the reset; a bridge restart picks up a run that was writing. State: `desk/lessons.json` (gitignored). The author is always Claude: a Codex pick says "Using Claude: Codex can't write lessons yet.", as builds already do. |
| Path | Each unwritten row shows its state; Generate and Try again are small non-primary buttons. Each unit heading gets "Generate this unit" while any of its lessons is not written or failed. It asks for that unit's unwritten route lessons. The page polls every 1.5 s while anything is queued or writing, else every 15 s, and reloads the course once a lesson becomes ready. |
| Next | When the next lesson isn't written: "Your next lesson isn't written yet." (or is queued, being written, paused, or couldn't be written), plus "Meanwhile, practice what you have learned." when anything is practisable. Practice stays the primary button; Generate (or Try again) sits beside it, and is primary only when there is nothing to practise. Home's Continue card and course rows use the same honest line. |
| Sections | Case studies and projects that are still empty show the same states with Generate (`adhy section write`). An empty mock exam shows Generate when written lessons lack practice; that asks for their practice and forms. An empty question bank needs the learner's papers, so it keeps its line and gains **Add papers**, which scrolls to Change this course. |
| Offline | With no app running, or an old bridge without `/lessons`, Generate, Try again and Generate this unit show one line where they were pressed: "Start the app with `npm start` to write new lessons." |
| Loader fix | A unit written by Generate has its outline but no Lab yet. The browser asked for `units/<u>.lab.json` for every unit that isn't a stub, so the first generated unit caused a 404 on every page. It now asks only when the unit lists a `lab`, which the Referee sets whenever it writes one. |
| Jargon lint | "queued" is no longer a hidden word, because "Queued" is now a learner-facing state, as asked. Every state line passes the lint. |

**Real run: "Latency, throughput and bandwidth"** (System design, unit 2 `sd-u1-speed-and-apis`, which had no outline). The app and bridge ran on 127.0.0.1:8781 / 8782; the learner's own `npm start` was left alone. Playwright drove a fresh browser. Settings were at their defaults: Claude, the CLI's default model (claude-opus-5-5), high effort.

| From Generate | |
|---|---|
| +0.4 s | Queued |
| +5.0 s | The unit outline is leased (bench "Pantry: a grocery delivery app and its APIs"); the row shows Writing… at +6.5 s, on the next poll |
| +30.2 s | Outline accepted; the lesson is leased |
| +1:32 | First draft rejected by G1: "how it works 153 words (need ≤ 150)"; second attempt |
| **+3:18 (198 s)** | **Ready**: the row became a normal lesson that opens answer-first. The answer is shown first: "**Latency** is the time one request takes, such as 50 ms. **Throughput** is how many requests finish per second, and **bandwidth** is the most data per second a link can carry." Then the example, then How it works |
| +8:48 (528 s) | 15 practice and exit items and forms A and B (4 + 4) integrated after the blind solve. The run ends and the worker stops by itself: its scope was only this topic, and no other topic's jobs were touched |

| Tokens (6 calls, claude-opus-5-5, high) | Input | Cache read | Cache write | Output |
|---|---|---|---|---|
| To Ready (outline + 2 lesson drafts) | 6 | 4,817 | 23,972 | 21,227 |
| Practice, forms, solve | 6 | 0 | 47,223 | 36,546 |
| **Total** | **12** | **4,817** | **71,195** | **57,773** |

The lesson, its unit outline and the course's `resolution` entry are committed. `adhy validate --course system-design`: 0 blocking, 0 schema errors, 0 G1 failures. Screenshot: `ux-review/v2/18-path-generate.png` (light, 1440 px). The smoke test writes it with the real generated lesson Ready and a fake bridge supplying Writing…, Queued, Couldn't write and Not written yet.

Tests: core `genstate.test.js` (8): the state mapping (every state, a stale queue job and a dead worker's lease are not "writing", a build holding a unit, worker liveness, section states, every line passes the jargon lint). Through the real worker and the fake Claude: Generate one lesson (outline → lesson → stock → forms → solve, nothing else; Queued → Writing… → Ready seen through the bridge; the Settings effort on every call; the Codex pick logged as falling back), Generate this unit (one outline, the lessons in path order, at most 4 at once, no review, lab or section jobs), a lesson that fails three times shows Couldn't write and Try again writes it, a usage limit shows Paused without using an attempt, Generate waits while a build runs, sections (case studies written, an empty mock asks for practice), no runner means `null`. Smoke `generate.test.js` (8): both themes, Not written yet → Writing… → Ready with the Settings provider and efforts sent, no primary button added; mixed states and Generate this unit with the screenshot; failure → Try again; Paused; offline lines on Next, a lesson and a unit; Next's Generate; Add papers. `build.test.js` and `sections.test.js` now expect the honest states. The fake `adhy` gained `generate` and `worker --requested`; the fake agent can fail lessons (`.fake-state/fail-lesson`). In the unit test the embeddings fixture's committed forms for `emb-cosine` fail G5 (near-duplicates of its practice), so that test checks outline, lessons and practice, not forms.

Tests at this step: core 383/383 (+8), smoke 76/76 (+8).

Not done here:
- The critic reviews (G4) for generated topics run only when the background rule reaches their unit; until then they are `drafted`, not `stocked`.
- Course builds don't wait for Generate (Generate waits for them); the 4-job cap still holds across both.

## Desktop step 1: progress on disk, libraries offline

The user cannot host a website, so the plan is a local desktop app (Electron, step 2) and downloadable course packs (step 3). This step keeps the learner's data in files on disk and makes the page self-contained.

| Piece | What |
|---|---|
| Home folder | `~/Adhyayan/` (`ADHY_HOME` overrides; under `node --test` the default is refused). `me/` holds the learner's data; `bridge/paths.mjs` resolves every path, and course content stays in the repo until step 3. |
| Format | `me/events/<device>.jsonl` (append-only, one file per browser) plus `me/progress.json` (`adhy.me/1`: `rev`, `srev`, `epoch`, committed log lengths, settings, notes, drafts, cards), written temp → fsync → rename after the append, so it is the commit point. A lock file serialises writers. |
| Backups | `me/backups/progress-<day>.json` before the first save of a day (14 kept, Restore-from-a-file format), `browser-copy-<time>.json` (the browser's original, byte for byte, at the first upload), `before-<restore\|start-over>-<time>.json` (5 kept). |
| Bridge | `GET /me`, `GET /me/progress`, `POST /me/progress` (events merge by id and are never refused; fields are written against `srev`, a stale write gets 409 with the snapshot; a write from before a replace gets 409 `replaced`), `POST /me/progress/migrate`, `POST /me/progress/replace`, `POST /me/open`. Same token, Origin and Host checks; nothing in a request names a file (device ids, places and backup reasons are allow-listed). |
| Page | `app/disk.js` reconciles before the first render (at most 2.5 s): upload once with “Your progress is now saved on this computer.”, load from the files into an empty browser, or merge by event id. Then every change goes out within 400 ms; a stale write merges this tab's changed keys over the current copy and is sent again. localStorage stays the fast copy; with no local server nothing changes. Settings → Back up my progress shows the folder with Open folder and Copy path. |
| Libraries | `npm run vendor` (`tools/vendor.mjs`, `tools/vendor-manifest.json`): 36 pinned files with SHA-256, idempotent, `--check` offline. 925 KB committed (Preact/htm, marked, DOMPurify, KaTeX + 20 woff2 fonts, CodeMirror, Ajv); Pyodide's five core files (13.8 MB) gitignored and downloaded. A missing file falls back to the same pinned CDN URL with a console warning (`vendorOr` in index.html, the stylesheet check, `app/py-worker.js`). |
| Launch | `npm start` opens the browser unless `--no-open` or `CI`; it prints where progress is saved and says once when `app/vendor` is incomplete. `Adhyayan.command` (double-click on macOS) runs it on port 5432. |
| Tests | `tests/core/progress-sync.test.js` (merge by id, every migration case), `tests/core/me.test.js` (atomic write, torn append, stale writes, backups, migrate, replace, lock, auth and path traversal on every endpoint), `tests/core/vendor.test.js` (manifest, idempotent sync, hash mismatch, index.html and the worker agree with the manifest), `tests/smoke/disk.test.js` (upload, a fresh browser gets progress back from the file, two browsers at once, Settings, Start over, no server), `tests/smoke/vendor.test.js` (no `app/vendor`: CDN fallback renders, typesets and runs Python). |

## Notes for the pace phase and step 12 (written at step 11)

- **The planner, admission, evidence and FSRS modules are unchanged in steps 10–11.** The generator touches only `assemble`'s inputs: practice pools are filtered by quarantine in the view layer (`servableItems`), so the sim gate's inputs are unchanged. Re-run the gate after the pace phase, as before.
- **System design U0 has 3 visible G4 gaps** (`sd-http`, `sd-client-server`, `sd-tcp-udp`); the exact findings and the critic's corrections are in each topic's `verify.json` and on the lesson banner. `node tools/adhy.mjs gap reopen <topic>` grants one more round; or the learner reads them as errata.
- **Stocking the next unit** is one command once you want it: `node tools/adhy.mjs stock --course system-design --scope sd-u0-request-path,sd-u1-speed-and-apis,probe,kcfix` then `node tools/adhy.mjs worker`. Expect ≈ 100–180k Claude output tokens per topic at the current gate settings (lessons and their G4 revisions dominate).
- **Transfer pools (P2) are not stocked**; `sd-ip-addresses` and `sd-dns` are Proven in the walk only, not in the user's browser. The first real proof queues them.
- **Remaining step-3 critic items for the architect:** f8 (split each mock into attempt and scoring topics to fit L10) and f9 (a completion rule for case-study breadth).
- **Curator jobs** (pending sheet gists and hints) have a contract (`adhy-curator`) but no job kind yet; nothing queues them.
- **DSA U5 and Part A / Part B** are still not built (see the step-9 notes); they change test timing, so they belong with the gate re-run.

## Notes for steps 7–9 (written at step 6; steps 7–9 above address them)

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
- **S3-6 · Stage passes run one after another**, each given the earlier stages' topics (id, title, introduces). Cross-stage `requires` and terms then resolve without a merge step. The cost is wall time (8 × 2–5 min). *Superseded by "Faster course builds":* the course pass now also returns a stage plan (each stage's planned topic ids and titles), every stage pass gets the whole plan and they run in parallel (≤ 4), and a deterministic merge-and-reconcile step (`app/core/reconcile.js`) does the cross-stage resolution the sequential order used to give for free.
- **S3-7 · Deterministic prechecks before the critic**: id prefixes, duplicate topic and KC ids, dangling cross-stage `requires`, `provides` terms nobody introduces, and citations that do not resolve. *Since "Faster course builds"* they run after merge-and-reconcile, which fixes what it can first (prefixes, duplicates, drifted ids, citation slips, term spellings and order); only what is left becomes a patch for the named topics.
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

- **S7-1 · The engine import.** `sim/gate.mjs` imports `mulberry` and `ASSUME` from the engine's `sim/sim.mjs`, read-only. That module imports `ts-fsrs`, which is not installed beside it, so `sim/engine.mjs` maps `ts-fsrs` to a shim over `app/core/fsrs.js` (the port checked on 36,000 transitions) with `module.registerHooks`. Cards live in the real evidence reducer; the engine's `sched` is never used.
- **S7-2 · Unlimited stock** (`gateStock`). Per topic: practice items per KC × rung (8 at L1–L2, 4 at L3–L4), integration items, form A plus 8 fresh B contracts, 24 Lab-check items, 8 transfer contracts. Retest and Lab-check limits now come from the stock (`forms.retests`, `forms.labCheck`); real stock keeps 2. Topics run as `stocked`.
- **S7-3 · The learner model, mapped.**
  - Exit tickets and halfway checks draw from `ASSUME.quiz`; retries are right at 0.85.
  - "Practiced after the first set with p = 0.85, else the next" is scripted per topic: a failing first set gets just enough wrong first items to fail Practiced (b), so the next set passes.
  - Unit-test and retest contracts pass per topic at 0.80 / 0.85; a fail is 2 wrong items (1 when the contract has ≤ 2). Retained contracts pass at 0.80.
  - Lab checks pass at 0.72, `ASSUME.code`'s first-submit plus later-submit share; help ends a check. A practice code item passes at 0.97, assisted 0.25 of the time.
  - Reviews, sampled, audit and mock items are right with the KC's retrievability.
  - Lessons take `est_min` × LogNormal(0, 0.25); papers take planned × U(0.8, 1.0). An overrun trims hands-on first, then drops sets and lessons from the end (a dropped lesson returns unadmitted).
  - Two sittings split the plan with `sittings(plan, [D/2, D/2])`; the second is skipped at p = 0.15. Days are attended at p = 0.95.
  - Each seed starts on a uniform weekday. Study days are Mon, Tue, Thu and Sat (the engine's `studyDays`); the weekly slot is Sat.
- **S7-4 · The reference stream.** Balanced blocks of 20 topics: exactly 15/45/30/10% micro/std-2/std-3/big (2.35 KCs), 10% code, 40% quiz, 50% prediction. Units of 6, stages of 4 units with stage exams, a chain of requires. A once-drawn random stream clustered its few code topics in the same weeks for every seed and made weekly XP dip by 8%; that was composition, not the economy. The 12-day break applies to the 52-week report runs; G7 is "constant behaviour" and runs without it.
- **S7-5 · Mocks and interview rounds** are item-less sampled papers, injected when their stages' unit tests are done: ML one 90-minute mock at the end; DSA 60-minute mocks after every second non-foundation stage and at the end, and a 32-minute interview round after each non-foundation stage.
- **S7-6 · Measures.**
  - G2 pools study days from adoption to completion + 4 weeks. The age of a deferred KC is the run of consecutive study days it stays deferred.
  - G3 pools seeds by day offset and takes the peak 28-day window in which at least half the seeds are active.
  - G4 pools the trailing share over pre-completion study days. The unit wait counts study days from the test's due day to its first part. "No room-class paper waits > 14 days" is read as §6.5's wait for the test budget; the total delay (including days lost to a higher-priority long paper) is reported beside it.
  - G6's monotonicity is checked every 7th study day for seeds ≤ 40 and gated only where both budgets plan the same papers (I29); the raw count is reported.
  - The 10-day stall counts as progress any admission, concept or code proof, Lab-check pass, kept claim, Retained, or sat part of the final. The 3-day closure counts `closed`/`guard` days that plan no route work and meet none of the clause's exceptions.
- **S7-7 · G7.** 1,000 seeds first, extended to the spec's 4,000 when any margin is under 4 SE, in either direction. (a) on 2-week means in month 1, (b) on 4-week rolling means with 10 disjoint batches, (c) the slope over weeks 2–26.
- **S7-8 · The ladder.** A rung must pass both sittings. G7 runs only after both pass G2–G6 on all three courses. At D = 60 both R classes are 15, so the row is evaluated once.
- **S7-9 · Forecast.** 101 seeds on the course's own D and days, s = min(the course's s, the row's s), K from `admission.json`. The binding constraint is the most frequent month binding from month 4 on, else over the run. The sketch also carries a grid at 60/90/120/180 min (`forecast-grid.json`).
- **S7-10 · Where the forecast shows.** `adhy compile` reads `forecast.json` when its budget matches, so the sketch's forecast becomes `source: "gate"` ("model estimate"). Today's pace line takes month 1 and sustained topics per study day from it; otherwise it falls back to §6.3's arithmetic, labelled "estimate". The learner's test share is capped at the row's s.

- **S8-1 · The catalogue.** `courses/catalogue.json` maps goal text to the four sketches. A new goal becomes an architect command (the browser cannot run the CLI); a fork card without a compiled sketch becomes a run with the card's label in the goal.
- **S8-2 · Adopt** is an open-envelope `adopt {course, depth, budget, sittings, route_version, diffs}` event. A migrated course counts as adopted. The golden fixtures cannot be adopted.
- **S8-3 · Placement.** The probe set uses depth in the `requires` graph. Probe items are the topic's `use: "placement"` items first, else static L2 practice items. Placement items are graded with `ctx: "placement"`: exposure only, never a rating or proof. A probe topic with no stock is skipped.
- **S8-4 · Critic edits.** One diff per structural finding, numbered `diffs/<n>.json`, listed in `sketch.diffs`. KC wording fixes go to the author and are never the learner's call.

- **S9-1 · Sample sheets** are personal subsets (`version: "personal-subset-1"`), positioned within the subset.
- **S9-2 · Revisit cards** live in the tracker fold, not in `E.kcs`; a problem is rated once per day (the day's first attempt).
- **S9-3 · Pasted imports** inherit our gist, hints and tags by key, else carry "pending (curator)" placeholders.

- **S10-1 · The step-10 stocking exit test.** §16 names Embeddings U2 through `/adhy-work`; this build's brief bounded real generation to System design's unit 1 and probe pool. So System design U0 was stocked for real by the background worker, `/adhy-work` ran for real on the P0 Forge job, and the full protocol was proven on Embeddings U1 with fake CLIs (I36).
- **S10-2 · No dependency field in a job spec (§13.13).** The stock rule re-plans after every integration from artifact state (stub → drafted → stocked) plus staged jobs, so a stock job exists only once its lesson is drafted. Verification jobs (solve, novice, review) carry Referee-only inputs (parents, keyed items, hashes) in `inputs/referee.json`, which never reaches the agent's prompt.
- **S10-3 · Staging.** Items from stock, forms, transfer, probe, Forge and patch jobs wait in `desk/jobs/<id>/staged/` until G3. Lessons integrate as `drafted` after G0, G1 and G6 (a drafted lesson is admissible, as before). A topic is `stocked` only when the novice and the critic have passed the current lesson and content hashes.
- **S10-4 · The novice simulation needs the exit ticket**, which the setter writes, so it runs after the stock job; a failure sends the lesson back (I39).
- **S10-5 · One probe-pool job** covers all 8 probed topics, as F.3 prices it, though §11.2 says one topic per job (I40).
- **S10-6 · KC fixes before the probe pool.** The probe pool is "first at adoption", but a critic KC fix on a probed topic (`kc-ttl`) must land before items are written against it. KC fixes are contract corrections, not stocking, so they run first.
- **S10-7 · Optional topics are P6** even inside the current unit (§11.3 lists "optional topics" under P6). The step-11 scope ("the first unit") includes them, so they were stocked last.
- **S10-8 · Forms wait for the practice stock** so the setter can keep form items out of practice families (§7.6). The stock job's G5 also checks any existing forms.
- **S10-9 · Transfer pools are P2.** A topic is `stocked` without one; `stockReport` reports "transfer pool queued (P2: at first proof)" when none exists, and checks the Retained contract when one does (I38).
- **S10-10 · Retry budget.** A job gets 3 attempts (≤ 2 retries, §11.2); a G3 dispute opens a patch job for the disputed items only (≤ 2 rounds, then drop-if-quotas-hold, else blocked); lessons get ≤ 2 revisions after a G4 failure; a topic gets ≤ 3 critic reviews. After that: a visible gap in `verify.json`, `queue.json`, the queue screen and the lesson.
- **S10-11 · Reopening a gap is the user's call** (`adhy gap reopen <topic>`): one more repair round and one final review, logged in `verify.json.reopened` with who and why.
- **S10-12 · A revision that changes nothing is rejected.** Otherwise the novice's verdict on that hash would be reused and the loop would never conclude.
- **S10-13 · Null means none.** The Referee strips `null` fields before validation (structured output writes `"misconception": null`), and reports only the deepest schema error per path, so a retry's note names the real problem rather than `oneOf` noise.
- **S10-14 · The prototype bridge.** The browser cannot write to `desk/`. While the worker runs it listens on `127.0.0.1:8766` (CORS: localhost pages only) for the toggle, Forge requests and learner signals (adoption, Practiced, Proven, unseen stock), and writes `desk/worker.json` with a heartbeat. Without it, the UI shows the exact command to run. A browser only signals a course it adopted or studied.
- **S10-15 · Quota-out.** A failure matching the CLI's usage-limit message pauses the worker until the reset parsed from the message (`…|<epoch>` or "resets 3pm"; else 30 minutes) and returns the job to the queue without counting an attempt. An auth or policy refusal switches the worker to session-only.
- **S10-16 · G3 runs on every staged item**, practice included (§7.7 requires it only for proof and transfer pools): a wrong practice key teaches the wrong thing.
- **S10-17 · G4 review scope.** `sources.json` holds tables of contents, not text, so the critic checks claims on its own expertise and names the cited section (I44). It runs on Codex (`gpt-6.1-sol`, reasoning effort medium per topic).
- **S10-18 · G6 in Node** covers the 10 generic widgets; Strata's 10 bespoke widgets pass with their tasks present and stay covered by the browser smoke test. An unknown widget fails with its `visual-fallback.json` mapping.
- **S10-19 · Ids, minutes and provenance belong to the Referee:** `<topic>/<use>-<n>` (forms `test-a<n>`), slash-free families prefixed by the topic, `est_seconds` from profiles, `origin: generated` with the job id.
- **S10-20 · Exemplars.** Lesson and item jobs get a shape exemplar from the stocked Embeddings U1, labelled "copy the structure, never the subject".
- **S10-21 · The run's scope** is stored in `desk/signal.json` (`--scope sd-u0-request-path,probe,kcfix`), so a bare `node tools/adhy.mjs worker` keeps the bound; a worker leases only its own course's jobs.
- **S11-1 · Quota-out was exercised with a simulated CLI response** (the test fake's usage-limit message) against the real repo, because a real subscription cannot be driven to quota on demand. The worker's handling is the same code path as for the real CLI's message; the pause and the demo job were removed afterwards.
- **S11-2 · The step-11 study walk is a regression test** (`tests/smoke/slice.test.js`, light theme) over the committed content, with the demo clock advanced through Settings. The live parts that need an agent (the Forge request through the bridge, `/adhy-work`) ran once and are recorded in `runs/adhy-work-1.json`; their output (10 `forge-*` items) is committed.
- **S11-3 · "Stocked unit 1"** is read per topic: a topic with a visible G4 gap stays `drafted` (and so does its unit) even though its lesson, practice and forms passed G0–G3 and the novice simulation. The learner can study it; the banner names the disputed points.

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
- **I25 · "≤ 3 actions" vs "failed topics always produce a retest action" (§9.5).** With 4 or more failed topics in one paper, the 4th got no repair, so it was never retested and the debt rule froze the course. Every failed topic now keeps its repair → retest; other actions fill up to 3. `Analysis.actions` allows 8.
- **I26 · A stuck topic's retest (§6.4) could never fall due.** `stuckDay` exists only before Practiced, inside a branch that requires Practiced. A stuck topic now owes one retest once its unit has been tested, and a failed stuck retest is followed by another after its repair.
- **I27 · P = ⌊D/3⌋ is 10 at D = 30 (§6.1), but a repair is 12 minutes (§9.5).** The repair never fit, its retest never fell due, and the debt rule stopped the course: the progress cell's deadlock. A repair now runs cut to what is left under P.
- **I28 · A recall exam's 14-day wait could reset (§6.5).** Its due day was recomputed from the first currently eligible topic, which moves later whenever a weekly recall retains the earlier ones; one recall exam waited 69 days. It is now anchored to the first slot on which it was due.
- **I29 · G6's "admission(120) ⊇ admission(60) on identical state" contradicts §6.5.** The test budget's denominator includes today's D_day, so at 120 a waiting room-class paper fits and takes the day (long-paper rule), while at 60 it waits and a topic is admitted. The gate checks the invariant where both budgets plan the same papers and reports the rest.
- **I30 · §7.2's coverage rule vs nearest-rung picking.** A KC whose unseen items sit three or more rungs below the topic pointer was never covered, so the topic was never Practiced. The coverage fill now searches every rung.
- **I31 · No Diff op for prerequisite edges** (§13.22; §9.6 lists prerequisites as structural). Added `edge`.
- **I32 · `Forecast` has no p90, seeds, K or source**, although §6.6 defines the forecast as median and p90; `ByMonth` has no hands-on minutes or binding. Added as optional fields.
- **I33 · `Sheet.problems[].number` is required**, but pasted lists rarely carry it. Made optional.
- **I34 · The engine's `sim/sim.mjs` cannot be imported as is:** `ts-fsrs` is not installed beside it. Shimmed (S7-1).
- **I35 · G7's "constant behaviour" vs the stream's 12-day break.** A break lowers weekly XP by design, so G7 runs without it (S7-4).
- **I36 · Step 10's exit test vs a bounded build.** "Embeddings U2 stocked for real via /adhy-work" spends a full unit of generation on a course the learner is not studying. Substituted (S10-1).
- **I37 · §13.13 has no dependency or parent field.** Solved by re-planning from artifact state (S10-2).
- **I38 · "Stocked must pass the §7.6 quotas"** includes a transfer pool that §11.3 stocks only at first proof (P2). Read as: stocked requires transfer only once proven (S10-9).
- **I39 · §11.1's novice simulation answers the exit ticket**, but the author does not write the exit ticket; the setter does (S10-4).
- **I40 · "One topic per job" vs F.3's single probe-pool call** (S10-5).
- **I41 · Critic findings can target the KC contract itself** (step 3's KC wording). A lesson revision cannot change a KC, so such findings become `kcfix` jobs with a version bump; the KC change resets the topic's revision rounds.
- **I42 · No write path from the browser to the Referee** in a no-server prototype (S10-14). The stock rule's learner inputs (Practiced, Proven, unseen stock, G7 pass rates) depend on it.
- **I43 · G7's "pass rates outside 60–85%" needs many learners.** One learner sees each item once, so per-item rates rarely reach 5 attempts; implemented, reported, effectively inert in a single-user prototype.
- **I44 · G4's "claims checked against cited sources"** needs source text; the scout pins tables of contents only (S10-17).
- **I45 · §11.4's repair budget is per gate, the critic's appetite is not bounded.** The Codex critic found genuine precision issues on every U0 topic (cookie scope, HTTP/1.1 framing, 304, TCP not guaranteeing delivery, routers not running layer 7). Two rounds were not enough for 4 of 6 topics; each became a visible gap until the user reopened it (S10-11).
- **I46 · The worker's toggle lives in the browser (`Progress.settings.worker`) and in `desk/worker.json`.** §13.23 puts it only in Progress; the worker cannot read a browser's localStorage, so the bridge carries it.
- **I47 · Forge's level (Same · Harder · Mix, §7.7) is relative to the learner's rung**, which a setter in a fresh context cannot see. The first live request said only "harder", and the setter wrote L2–L3 items for a learner already at L4. Requests now carry concrete rungs (`forgeLevels`), and the Referee rejects items off them.
- **I48 · Interactive jobs have no token record.** `/adhy-work` runs roles in forks inside the learner's session, so the Referee sees outputs but not tokens; the session's total comes from the CLI's own result (`runs/adhy-work-1.json`).

## Two repositories and the course catalogue

The course content moved to its own repository (`Samir-Giripunje/adhyayan-courses`, CC BY-SA 4.0); this one is the app
(MIT). The app ships with no courses: it reads a course catalogue (`schemas/catalog.json`) that the course
repository's GitHub Action builds with `tools/publish.mjs` and publishes on GitHub Pages, and offers **Get** and
**Update** (bridge/catalog.mjs, bridge/packs.mjs, app/views/catalog.js, app/views/library.js). Catalogue revisions only go
up and go up whenever a course's content changes, without a commit back (the build counts from the live catalogue).
There is no "import" in the main flows any more: a course file can still be installed from Settings → Advanced, and
exporting is for authors (`adhy pack export`). In development the course folder is the `../adhyayan-courses` checkout
when it is there; the tests read a frozen copy in `tests/fixtures/content/`. `framework/` stays with the app and is
always read from it. Tests: core `catalog.test.js` (revision rule, what's new, publish, client cache and daily check,
https only, sha mismatch, Get and Update, problem lists), `estimate.test.js`, `desktop.test.js` (content folder per
mode, a packaged app with no courses); smoke `catalog.test.js` (Get → Start, Update, Update all, Advanced, offline,
first-run welcome, no "import" on the main screens); the Electron test now gets and updates a course from a local
catalogue.

## Before publishing: local-only papers, a fictional company, a self-contained sim

- **Third-party exam questions stay local.** The AWS course's two sample papers (third-party, copyrighted questions)
  are no longer in the course repository: their section file is gitignored there and registered in
  `courses/index.local.json` (also gitignored), whose `sections` the app's loader (`app/course-loader.js`), the tools
  (`tools/node.mjs` `readCourseIndex` and `loadCourseBundle`, `adhy validate`, section registration) and the lesson
  writer's view (`bridge/lessons.mjs`) add to `courses/index.json`'s (`app/core/sections.js` `withLocalSections`).
  Course files and the catalogue never read it. A mock exam whose bank is missing skips it and draws from the course.
- **Export rule** (`bridge/pack.mjs`): a course file leaves out sections `courses/index.json` does not list ("sections
  kept on this computer") and question-bank sets from a third-party publisher (`source.kind: public`) unless the source
  says `redistribute: true` ("third-party question sets"), as well as own-file sets as before. `adhy publish` reports
  what it left out. The test fixture's papers keep their structure with placeholder questions of our own.
- **Running example renamed** from a name a real company uses to **Stubwhistle**, with RFC 2606 domains
  (`www.stubwhistle.example`, `stubwhistle.cdn.example`).
- **The engine simulator is vendored** in `sim/vendor/` (`sim.mjs`, `rules.mjs`, unchanged), so a fresh clone runs the
  sim gate, `adhy forecast` and `tests/core/gate.test.js` (no longer skipped).

Tests: core `local-index.test.js` (merge rule; the browser loader with and without the local file; the tools; the AWS
course without its bank validates, publishes and mocks from the course), `packs.test.js` (export leaves out
third-party and local-only sets, keeps `redistribute: true`), `catalog.test.js` (publish leaves third-party sets out
of the catalogue and says so).
