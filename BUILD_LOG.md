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

## Spec interpretations

- **S0-1 · Smoke runner.** The spec pins Playwright; `@playwright/test`'s runner hangs at load in this environment (even `--list`, under Node 24 and Node 22), while the `playwright@1.48.2` library launches the cached Chromium 130 (revision 1140) fine. Smoke tests therefore drive the pinned library from `node --test`; the test file starts and stops its own `python3 -m http.server` on a free port, so nothing is left running.
- **S0-2 · "Rename".** Step 0 renames everything user-visible. The localStorage key stays `strata.progress.v1` until step 1's store migration, which §15.3 defines.
- **S0-3 · Warn colour.** Kintsugi's warn token is gold; §5.6 reserves gold for verified states, so warn uses the rust token.

## Spec issues

None yet.
