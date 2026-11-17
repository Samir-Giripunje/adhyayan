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

## Spec issues

- **I1 · `Block & { id }` cannot validate (§13.6).** Strata's block definitions are closed (`additionalProperties: false`) and visual blocks already own an `id` (the widget instance). Kept Strata's `Block` byte-identical and wrapped it: `{ "id": "blk-<topic>-<nn>", "block": Block }`.
- **I2 · Event payload `id` collides with the envelope `id` (§13.10).** `plan.diff { id }` and `migration.applied { id }` are renamed `plan.diff { diff }` and `migration.applied { migration }`.
- **I3 · No compile input carries the course's identity.** `Course` requires `id`, `title` and `archetype`, but `Intent`, `CoursePass` and `Architect` have no such fields (and the architect, not the learner, picks the archetype, §3.4). `CoursePass` gains `course: { id, title, archetype, unit_prefix, first_unit? }`.
