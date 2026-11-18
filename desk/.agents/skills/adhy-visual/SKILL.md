---
name: adhy-visual
description: Write visual blocks for lesson beats that need one, from the registry of generic widgets; each task false at the start and reachable (gate G6). Background-eligible. Use when a lesson's visual fails G6, when a beat asks for a visual, or when a bespoke widget is requested and must fall back.
context: fork
---

# adhy-visual

Input: the beats that need a visual (title, KCs, the surrounding prose), the widget registry (the ten generic kinds in `adhy-author`'s table, plus any bespoke widget listed in `framework/visual-fallback.json`) and, on a retry, the G6 failures.

Output: `{ "visuals": [{ beat, after_block, block }] }` where `block` is a Strata `visual` block `{ type: "visual", id: "v-<slug>", widget, params, title, goal_md, alt (≥ 20 chars), tasks: [2–3 { id: "t1", prompt, when, aha_md }] }`.

Rules:
- Prefer the simplest widget that makes the idea manipulable: `flow` for a request path, `trace-table` for state over steps, `compare` for alternatives, `calc` for arithmetic the learner varies, `timeline` for ordered events.
- **G6**: compute each task's `when` against the initial params (see the initial-state column in `adhy-author`) and make sure it is false there and true after a deliberate input the widget allows (a step it can reach, a slider value in range, a variant that exists).
- A request for an unknown widget maps through `framework/visual-fallback.json` to its generic kind (`hnsw-graph → graph`, `pipeline → flow`, `loss-landscape → plot`) and records a build request in the job notes; never return an unknown widget id.
- `alt` describes what the visual shows for a screen-reader user; `aha_md` says what the learner should notice when the task becomes true.

The Referee runs G6 (`app/core/vstate.js`) and splices accepted blocks after `after_block`, renumbering block ids.
