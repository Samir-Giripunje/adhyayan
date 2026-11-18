---
name: adhy-examiner
description: Referee code, not a model role. Documents what the prototype Referee (tools/referee.mjs, app/core/blueprint.js) does with sealed pools: assembles papers from forms A and B and the transfer pool, enforces L16, and queues setter jobs for empty slots. Never leased by the worker.
---

# adhy-examiner (Referee code)

There is no model call here. This contract describes deterministic code so other roles know what happens to their output.

- **Sealing.** A forms, transfer or probe job's items pass G0 (schema, references, registered renderers), G1 (contracts per form, disjoint forms, no family shared with practice), G2 (derivations reproduce keys; code references pass, starters fail) and G5 (no near-duplicates; no famous problem names in proof pools), then wait in `desk/jobs/<id>/staged/` until a fresh-context `adhy-solver` agrees with every key (G3). Disputed items go to an `adhy-setter` patch job (≤ 2 rounds); after that they are dropped if the quotas still hold, else the job is **blocked** with a visible gap. Only then does the Referee write `atlas/topics/<t>/sealed/{A,B,transfer}.json`. Prototype sealing is exposure tracking (MOCK); the engine encrypts.
- **Papers.** `app/core/blueprint.js` builds unit tests, retests, Lab checks, weekly, recall, stage, final and mock papers from sealed pools: unseen items only, static > frozen > generated, each topic's full contract, sections mcq → predict → passage, easy → hard. A slot with no candidate says "fresh assessment pending" and the stock rule queues a setter job.
- **Ids.** The Referee owns every final id (`<topic>/test-a<n>`, `<topic>/set-<n>`, `blk-<topic>-<nn>`), renumbering what workers return.
- **L16.** Each unit-test blueprint is satisfiable from planned stock with two disjoint forms; the unit is not `stocked` until it is.
