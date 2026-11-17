# Sim gate report (§6.6)

Report `a40a076508d60de3` · 35.56 min wall on 7 workers · seeds per cell 400 (chosen rows confirmed at 1000), G7 1000 × 26 weeks of the stream, extended to 4000 when a margin is under 4 SE, stream reports 101 × 52 weeks. Learner model and seeds from the engine's `sim/sim.mjs` (`ASSUME`, `mulberry`), run through the real planner, assembler, blueprint, analysis and evidence modules.

## Chosen rows (`framework/admission.json`)

| D | R | s | K | Lifted from | Validated |
|---|---|---|---|---|---|
| 60 | 15 | 0.3 | 3 |  | **unvalidated** |
| 120 | 15 | 0.3 | 3 |  | **unvalidated** |
| 180 | 15 | 0.3 | 3 |  | **unvalidated** |
| 60 | 25% | 0.3 | 3 |  | **unvalidated** |
| 120 | 25% | 0.4 | 12 |  | yes |
| 180 | 25% | 0.4 | 12 |  | yes |

Validated: **false**.

## Every evaluated cell

`·` = not evaluated; `(✓)` = passed on the courses that ran before the lazy ladder stopped at a failing course. G7 runs only after G2–G6 pass on all three courses. G1 is reported, not gated: median completion ÷ the closed form A.

| D | Sit | R | s | K | Seeds | G1 (emb · ml · dsa) | G2 | G3 | G4 | G5 | G6 | G7 | Binding m1 / sustained (ML) | Why it failed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 60 | 1 | 25% | 0.4 | 12 | 400 | emb 1.163 · ml 1.466 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / time | ml G2: deferral 7.9% of study days, age p95 1; ml G6: stall10 26 |
| 60 | 1 | 25% | 0.4 | 10 | 400 | emb 1.163 · ml 1.466 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / time | ml G2: deferral 7.9% of study days, age p95 1; ml G6: stall10 26 |
| 60 | 1 | 25% | 0.4 | 8 | 400 | emb 1.163 · ml 1.466 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / time | ml G2: deferral 7.9% of study days, age p95 1; ml G6: stall10 26 |
| 60 | 1 | 25% | 0.4 | 6 | 400 | emb 1.163 · ml 1.466 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / time | ml G2: deferral 7.9% of study days, age p95 1; ml G6: stall10 26 |
| 60 | 1 | 25% | 0.35 | 12 | 400 | emb 1.163 · ml 1.47 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / time | ml G2: deferral 7.9% of study days, age p95 1; ml G6: stall10 32 |
| 60 | 1 | 25% | 0.35 | 10 | 400 | emb 1.163 · ml 1.47 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / time | ml G2: deferral 7.9% of study days, age p95 1; ml G6: stall10 32 |
| 60 | 1 | 25% | 0.35 | 8 | 400 | emb 1.163 · ml 1.47 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / time | ml G2: deferral 7.9% of study days, age p95 1; ml G6: stall10 32 |
| 60 | 1 | 25% | 0.35 | 6 | 400 | emb 1.163 · ml 1.47 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / time | ml G2: deferral 7.9% of study days, age p95 1; ml G6: stall10 32 |
| 60 | 1 | 25% | 0.3 | 12 | 400 | emb 1.153 · ml 1.409 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / time | ml G2: deferral 7.8% of study days, age p95 1; ml G6: stall10 12 |
| 60 | 1 | 25% | 0.3 | 10 | 400 | emb 1.153 · ml 1.409 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / time | ml G2: deferral 7.8% of study days, age p95 1; ml G6: stall10 12 |
| 60 | 1 | 25% | 0.3 | 8 | 400 | emb 1.153 · ml 1.409 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / time | ml G2: deferral 7.8% of study days, age p95 1; ml G6: stall10 12 |
| 60 | 1 | 25% | 0.3 | 6 | 400 | emb 1.153 · ml 1.409 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / time | ml G2: deferral 7.8% of study days, age p95 1; ml G6: stall10 12 |
| 60 | 1 | 25% | 0.3 | 3 | 400 | emb 1.153 · ml 1.409 | ✗ | (✓) | (✓) | (✓) | ✗ | · | ceiling / time | ml G2: deferral 7.9% of study days, age p95 1; ml G6: stall10 24 |
| 60 | 2 | 25% | 0.3 | 3 | 400 | emb 1.366 · ml 1.554 | ✗ | (✓) | (✓) | (✓) | ✗ | · | ceiling / time | ml G2: deferral 6.0% of study days, age p95 1; ml G6: stall10 9 |
| 120 | 1 | 15 | 0.4 | 12 | 400 | emb 1.163 · ml 2.001 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / reviews | ml G2: deferral 12.5% of study days, age p95 1; ml G6: stall10 150 |
| 120 | 1 | 15 | 0.4 | 10 | 400 | emb 1.163 · ml 2.001 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / reviews | ml G2: deferral 12.5% of study days, age p95 1; ml G6: stall10 150 |
| 120 | 1 | 15 | 0.4 | 8 | 400 | emb 1.163 · ml 2.001 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / reviews | ml G2: deferral 12.5% of study days, age p95 1; ml G6: stall10 150 |
| 120 | 1 | 15 | 0.4 | 6 | 400 | emb 1.247 · ml 2.026 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / reviews | ml G2: deferral 12.6% of study days, age p95 1; ml G6: stall10 115 |
| 120 | 1 | 15 | 0.35 | 12 | 400 | emb 1.163 · ml 2.009 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / reviews | ml G2: deferral 12.7% of study days, age p95 1; ml G6: stall10 130 |
| 120 | 1 | 15 | 0.35 | 10 | 400 | emb 1.163 · ml 2.009 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / reviews | ml G2: deferral 12.7% of study days, age p95 1; ml G6: stall10 130 |
| 120 | 1 | 15 | 0.35 | 8 | 400 | emb 1.163 · ml 2.009 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / reviews | ml G2: deferral 12.7% of study days, age p95 1; ml G6: stall10 130 |
| 120 | 1 | 15 | 0.35 | 6 | 400 | emb 1.247 · ml 2.026 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / reviews | ml G2: deferral 12.6% of study days, age p95 1; ml G6: stall10 118 |
| 120 | 1 | 15 | 0.3 | 12 | 400 | emb 1.133 · ml 1.872 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / reviews | ml G2: deferral 12.7% of study days, age p95 1; ml G6: stall10 128 |
| 120 | 1 | 15 | 0.3 | 10 | 400 | emb 1.133 · ml 1.872 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / reviews | ml G2: deferral 12.7% of study days, age p95 1; ml G6: stall10 128 |
| 120 | 1 | 15 | 0.3 | 8 | 400 | emb 1.133 · ml 1.872 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / reviews | ml G2: deferral 12.7% of study days, age p95 1; ml G6: stall10 127 |
| 120 | 1 | 15 | 0.3 | 6 | 400 | emb 1.215 · ml 1.888 | ✗ | (✓) | (✓) | (✓) | ✗ | · | time / reviews | ml G2: deferral 12.5% of study days, age p95 1; ml G6: stall10 141 |
| 120 | 1 | 15 | 0.3 | 3 | 400 | emb 1.499 · ml 2.13 | ✗ | (✓) | (✓) | (✓) | ✗ | · | ceiling / reviews | ml G2: deferral 10.1% of study days, age p95 1; ml G6: stall10 137 |
| 120 | 2 | 15 | 0.3 | 3 | 400 | emb 1.538 · ml 2.24 | ✗ | (✓) | (✓) | (✓) | ✗ | · | ceiling / reviews | ml G2: deferral 9.6% of study days, age p95 1; ml G6: stall10 64 |
| 120 | 1 | 25% | 0.4 | 12 | 400 | emb 1.163 · ml 1.348 · dsa 1.214 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | time / time |  |
| 120 | 2 | 25% | 0.4 | 12 | 400 | emb 1.288 · ml 1.484 · dsa 1.334 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | time / time |  |
| 180 | 1 | 15 | 0.4 | 12 | 400 | emb 1.368 · ml 2.778 | ✗ | (✓) | (✓) | (✓) | ✗ | · | tests / reviews | ml G2: deferral 14.7% of study days, age p95 1; ml G6: stall10 185, 86 seeds incomplete at 3A, p90/median Infinity |
| 180 | 1 | 15 | 0.4 | 10 | 400 | emb 1.421 · ml 2.802 | ✗ | (✓) | (✓) | (✓) | ✗ | · | tests / reviews | ml G2: deferral 15.0% of study days, age p95 1; ml G6: stall10 177, 98 seeds incomplete at 3A, p90/median Infinity |
| 180 | 1 | 15 | 0.4 | 8 | 400 | emb 1.479 · ml 2.802 | ✗ | (✓) | (✓) | (✓) | ✗ | · | tests / reviews | ml G2: deferral 14.8% of study days, age p95 1; ml G6: stall10 184, 93 seeds incomplete at 3A, p90/median Infinity |
| 180 | 1 | 15 | 0.4 | 6 | 400 | emb 1.586 · ml 2.877 | ✗ | (✓) | (✓) | (✓) | ✗ | · | tests / reviews | ml G2: deferral 14.4% of study days, age p95 1; ml G6: stall10 151, 130 seeds incomplete at 3A, p90/median Infinity |
| 180 | 1 | 15 | 0.35 | 12 | 400 | emb 1.368 · ml 2.778 | ✗ | (✓) | (✓) | (✓) | ✗ | · | tests / reviews | ml G2: deferral 14.7% of study days, age p95 1; ml G6: stall10 185, 86 seeds incomplete at 3A, p90/median Infinity |
| 180 | 1 | 15 | 0.35 | 10 | 400 | emb 1.421 · ml 2.802 | ✗ | (✓) | (✓) | (✓) | ✗ | · | tests / reviews | ml G2: deferral 15.0% of study days, age p95 1; ml G6: stall10 177, 98 seeds incomplete at 3A, p90/median Infinity |
| 180 | 1 | 15 | 0.35 | 8 | 400 | emb 1.479 · ml 2.802 | ✗ | (✓) | (✓) | (✓) | ✗ | · | tests / reviews | ml G2: deferral 14.8% of study days, age p95 1; ml G6: stall10 184, 93 seeds incomplete at 3A, p90/median Infinity |
| 180 | 1 | 15 | 0.35 | 6 | 400 | emb 1.586 · ml 2.877 | ✗ | (✓) | (✓) | (✓) | ✗ | · | tests / reviews | ml G2: deferral 14.4% of study days, age p95 1; ml G6: stall10 151, 130 seeds incomplete at 3A, p90/median Infinity |
| 180 | 1 | 15 | 0.3 | 12 | 400 | emb 1.327 · ml 2.549 | ✗ | (✓) | (✓) | (✓) | ✗ | · | tests / reviews | ml G2: deferral 14.4% of study days, age p95 1; ml G6: stall10 205, 20 seeds incomplete at 3A |
| 180 | 1 | 15 | 0.3 | 10 | 400 | emb 1.379 · ml 2.571 | ✗ | (✓) | (✓) | (✓) | ✗ | · | tests / reviews | ml G2: deferral 14.6% of study days, age p95 1; ml G6: stall10 199, 27 seeds incomplete at 3A |
| 180 | 1 | 15 | 0.3 | 8 | 400 | emb 1.435 · ml 2.571 | ✗ | (✓) | (✓) | (✓) | ✗ | · | tests / reviews | ml G2: deferral 14.5% of study days, age p95 1; ml G6: stall10 200, 26 seeds incomplete at 3A |
| 180 | 1 | 15 | 0.3 | 6 | 400 | emb 1.539 · ml 2.64 | ✗ | (✓) | (✓) | (✓) | ✗ | · | tests / reviews | ml G2: deferral 14.1% of study days, age p95 1; ml G6: stall10 166, 42 seeds incomplete at 3A, p90/median Infinity |
| 180 | 1 | 15 | 0.3 | 3 | 400 | emb 1.967 · ml ∞ | ✗ | (✓) | (✓) | (✓) | ✗ | · | ceiling / reviews | ml G2: deferral 10.9% of study days, age p95 1; ml G6: stall10 76, 242 seeds incomplete at 3A |
| 180 | 2 | 15 | 0.3 | 3 | 400 | emb 1.967 · ml ∞ | ✗ | (✓) | (✓) | (✓) | ✗ | · | ceiling / reviews | ml G2: deferral 10.8% of study days, age p95 1; ml G6: stall10 101, 258 seeds incomplete at 3A |
| 180 | 1 | 25% | 0.4 | 12 | 400 | emb 1.368 · ml 1.682 · dsa 1.48 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | tests / tests |  |
| 180 | 2 | 25% | 0.4 | 12 | 400 | emb 1.479 · ml 1.769 · dsa 1.562 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | tests / tests |  |
| 120 | 1 | 25% | 0.4 | 12 | 1000 | emb 1.163 · ml 1.357 · dsa 1.222 | ✓ | ✓ | ✓ | ✓ | ✓ | · | time / time |  |
| 120 | 2 | 25% | 0.4 | 12 | 1000 | emb 1.288 · ml 1.484 · dsa 1.334 | ✓ | ✓ | ✓ | ✓ | ✓ | · | time / time |  |
| 180 | 1 | 25% | 0.4 | 12 | 1000 | emb 1.368 · ml 1.656 · dsa 1.48 | ✓ | ✓ | ✓ | ✓ | ✓ | · | tests / tests |  |
| 180 | 2 | 25% | 0.4 | 12 | 1000 | emb 1.479 · ml 1.769 · dsa 1.573 | ✓ | ✓ | ✓ | ✓ | ✓ | · | tests / tests |  |

## Controls (K 3, R 15, s 0.30; printed, not gated)

| D | Sit | G1 (emb · ml · dsa) | G2 | G3 | G4 | G5 | G6 | Notes |
|---|---|---|---|---|---|---|---|---|
| 60 | 1 | emb 1.153 · ml 1.409 · dsa 1.005 | ✗ | ✓ | ✗ | ✓ | ✗ | ml G2: deferral 7.9% of study days, age p95 1; ml G6: stall10 24; dsa G2: deferral 5.6% of study days, age p95 1; dsa G4: share mean 0.28, p95 0.43, unit wait 0/1, budget wait 13 |
| 60 | 2 | emb 1.366 · ml 1.554 · dsa 1.105 | ✗ | ✓ | ✗ | ✓ | ✗ | ml G2: deferral 6.0% of study days, age p95 1; ml G6: stall10 9; dsa G2: deferral 5.1% of study days, age p95 1; dsa G4: share mean 0.258, p95 0.405, unit wait 0/1, budget wait 13 |
| 120 | 1 | emb 1.499 · ml 2.13 · dsa 1.236 | ✗ | ✓ | ✓ | ✓ | ✗ | ml G2: deferral 10.1% of study days, age p95 1; ml G6: stall10 137; dsa G2: deferral 5.9% of study days, age p95 1; dsa G6: stall10 29 |
| 120 | 2 | emb 1.538 · ml 2.24 · dsa 1.3 | ✗ | ✓ | ✓ | ✓ | ✗ | ml G2: deferral 9.6% of study days, age p95 1; ml G6: stall10 64; dsa G2: deferral 5.2% of study days, age p95 1; dsa G6: stall10 12 |
| 180 | 1 | emb 1.967 · ml ∞ · dsa 1.711 | ✗ | ✓ | ✓ | ✓ | ✗ | ml G2: deferral 10.9% of study days, age p95 1; ml G6: stall10 76, 242 seeds incomplete at 3A; dsa G2: deferral 6.8% of study days, age p95 1; dsa G6: stall10 64 |
| 180 | 2 | emb 1.967 · ml ∞ · dsa 1.742 | ✗ | ✓ | ✓ | ✓ | ✗ | ml G2: deferral 10.8% of study days, age p95 1; ml G6: stall10 101, 258 seeds incomplete at 3A; dsa G2: deferral 6.3% of study days, age p95 1; dsa G6: stall10 13 |

## Progress cell (D 30, 1 sitting, R 15, the chosen s and K(60); G6 progress clauses only)

s 0.3, K 3: **fail**. embeddings: median 14.29 weeks (A 11.68), p90/median 1.12, incomplete 0, 10-day stalls 0, 3-day closures 0 · ml: median 100.71 weeks (A 70.33), p90/median 1.048, incomplete 0, 10-day stalls 6, 3-day closures 0

## Pace (the 52-week reference stream, one 12-day break in weeks 10–40)

| D | R | s | K | Topics/study day, month 1 | Sustained (months 4+) | Binding m1 / sustained | Deferral w14–26 | w40–52 |
|---|---|---|---|---|---|---|---|---|
| 60 | 25% | 0.3 | 3 | 0.77 | 0.48 | ceiling / reviews | 11.1% | 19.8% |
| 120 | 15 | 0.3 | 3 | 1.04 | 0.48 | ceiling / reviews | 14.8% | 22.8% |
| 120 | 25% | 0.4 | 12 | 1.59 | 1.06 | time / time | 4.0% | 13.5% |
| 180 | 15 | 0.3 | 3 | 1.04 | 0.48 | ceiling / reviews | 14.4% | 23.8% |
| 180 | 25% | 0.4 | 12 | 1.86 | 1.44 | tests / tests | 1.9% | 5.5% |

FP §9.3 reported 1.8% / 8.4% deferral with catch-up on; the gate runs catch-up off.

## Findings

- D 60, R 25%: no (s, K) on the ladder passed; fallback K = 3 at s = 0.30 is UNVALIDATED (one card per topic, R1, is not built).
- D 120, R 15: no (s, K) on the ladder passed; fallback K = 3 at s = 0.30 is UNVALIDATED (one card per topic, R1, is not built).
- D 180, R 15: no (s, K) on the ladder passed; fallback K = 3 at s = 0.30 is UNVALIDATED (one card per topic, R1, is not built).
- The progress cell (D 30) fails G6’s progress clauses.

