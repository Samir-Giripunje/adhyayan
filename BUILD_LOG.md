# Adhyayan build log

Spec: `council/ADHYAYAN_SPEC.md` v0.4.1, §16. Base: `prototypes/opus/` (Strata), copied unchanged in the first commit.
Phase A covers steps 0–2 and Phase B steps 3–4 (step 4 in progress). Commands run from `prototypes/adhyayan/`.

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

## Spec issues

- **I1 · `Block & { id }` cannot validate (§13.6).** Strata's block definitions are closed (`additionalProperties: false`) and visual blocks already own an `id` (the widget instance). Kept Strata's `Block` byte-identical and wrapped it: `{ "id": "blk-<topic>-<nn>", "block": Block }`.
- **I2 · Event payload `id` collides with the envelope `id` (§13.10).** `plan.diff { id }` and `migration.applied { id }` are renamed `plan.diff { diff }` and `migration.applied { migration }`.
- **I3 · No compile input carries the course's identity.** `Course` requires `id`, `title` and `archetype`, but `Intent`, `CoursePass` and `Architect` have no such fields (and the architect, not the learner, picks the archetype, §3.4). `CoursePass` gains `course: { id, title, archetype, unit_prefix, first_unit? }`.
- **I4 · §14 rounds unit tests two ways.** The embeddings column sums planned papers (26 + 7, 32 + 8, 28 + 7 = 108); ML and DSA use the aggregate Σ contract ÷ 0.85 + 25% (607, 547). No single rule reproduces both. Implemented per paper, which is what the planner will schedule: ML 620, DSA 558; every printed week figure stays within 0.2 (ML at s 0.30: 23.99 vs 23.8).
- **I5 · DSA halfway checks (§14, 593).** The figure counts a halfway check for all 22 units, but §4.5 and §7.3 give none to units with fewer than 3 route topics (U18 and U20 have 2). The rules give 577.
- **I6 · DSA first sets (§14, 1,020)** cannot come from §7.2's m_set (micro 5, std-2 8, std-3 9 over 21 + 62 + 2 route topics = 619). It may include the pattern-track variant item, but nothing defines that. Used 619. Tests bind for DSA, so no week figure changes.
- **I12 · Stage-pass topics have no link to their candidate (§13.3, §4.3).** The tier score's `spine` term comes from candidates, but an architect topic only cites source entries, so for any course whose topic ids differ from candidate ids the spine silently read 0. Worked around by S3-12; a `candidate` field on stage-pass topics would make the join explicit.
- **I13 · F.3's stage-pass budget (30k input) assumes a compact source digest.** With a 248-section book among the sources, the digest alone is ≈ 100k tokens, and every stage pass and repair pays it. The spec has no rule for slicing sources per stage.
