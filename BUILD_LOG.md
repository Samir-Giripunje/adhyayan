# Adhyayan build log

Spec: `council/ADHYAYAN_SPEC.md` v0.4.1, §16. Base: `prototypes/opus/` (Strata), copied unchanged in the first commit.
Phase A covers steps 0–2. Commands run from `prototypes/adhyayan/`.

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

## Spec issues

- **I1 · `Block & { id }` cannot validate (§13.6).** Strata's block definitions are closed (`additionalProperties: false`) and visual blocks already own an `id` (the widget instance). Kept Strata's `Block` byte-identical and wrapped it: `{ "id": "blk-<topic>-<nn>", "block": Block }`.
- **I2 · Event payload `id` collides with the envelope `id` (§13.10).** `plan.diff { id }` and `migration.applied { id }` are renamed `plan.diff { diff }` and `migration.applied { migration }`.
- **I3 · No compile input carries the course's identity.** `Course` requires `id`, `title` and `archetype`, but `Intent`, `CoursePass` and `Architect` have no such fields (and the architect, not the learner, picks the archetype, §3.4). `CoursePass` gains `course: { id, title, archetype, unit_prefix, first_unit? }`.
- **I4 · §14 rounds unit tests two ways.** The embeddings column sums planned papers (26 + 7, 32 + 8, 28 + 7 = 108); ML and DSA use the aggregate Σ contract ÷ 0.85 + 25% (607, 547). No single rule reproduces both. Implemented per paper, which is what the planner will schedule: ML 620, DSA 558; every printed week figure stays within 0.2 (ML at s 0.30: 23.99 vs 23.8).
- **I5 · DSA halfway checks (§14, 593).** The figure counts a halfway check for all 22 units, but §4.5 and §7.3 give none to units with fewer than 3 route topics (U18 and U20 have 2). The rules give 577.
- **I6 · DSA first sets (§14, 1,020)** cannot come from §7.2's m_set (micro 5, std-2 8, std-3 9 over 21 + 62 + 2 route topics = 619). It may include the pattern-track variant item, but nothing defines that. Used 619. Tests bind for DSA, so no week figure changes.

