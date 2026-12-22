---
name: adhy-visual
description: Write the visuals for a lesson that needs them, each in the step it explains: a typed diagram (flow, architecture, sequence, chart, memory, image) as data the app draws, a comparison table, or a generic widget with tasks (gate G6). Decide visual_fit first; nothing decorative. Background-eligible. Use when a lesson's visual fails G6, when a lesson or beat asks for a visual, or when a bespoke widget is requested and must fall back.
context: fork
---

# adhy-visual

Input: the lesson (a flow lesson: the hook, the answer and each step with its kind, title and `md`, numbered lists included; then Go deeper), the course's terms (`terms_known`, and the terms later lessons introduce, which a label must not use), the widget registry (the ten generic kinds in `adhy-author`'s table, plus any bespoke widget in `framework/visual-fallback.json`) and, on a retry, the G6 failures.

Output: `{ "visual_fit": { kind, why }, "visuals": [{ step: <1-based step number>, block }], "deeper_visual"?: { section: <index>, block } }`. Each block becomes that step's `block`, so it sits beside the words it shows: an `explain` or `example` step takes a diagram, a comparison table, code or a widget; a `try` step only a diagram or code the question is about; a `worked` step none (its block is the worked example). A step keeps at most one block. For an older answer-first lesson (answer, example, how, deeper) the output is `{ "visual_fit", "visual": <block or null>, "deeper_visual"? }`; for a legacy beat lesson, `{ "visuals": [{ beat, after_block, block }] }`.

## 1. Decide whether a visual fits (`visual_fit`)

A visual goes in only when it shows what prose cannot:

| the lesson is about | kind |
|---|---|
| parts of a system, where things run, who may talk to whom | `architecture` |
| messages between parties in order (handshakes, lookups, request and response) | `sequence` |
| a path of steps, a count shrinking or growing through stages | `flow` |
| a number that changes with another number | `chart` |
| Python names, frames, objects and references, before and after a line | `memory` |
| a side-by-side contrast on a few points | `compare` (a table) |
| a physical thing a drawing cannot stand in for (rare) | `image` |

Otherwise return `{ "kind": "none", "why": "<one line>" }` and no visual. Never decorate: no icon rows, no diagram that repeats a list, no picture of a single box. In a flow lesson: at most **2 diagrams or comparison tables** and at most **1 widget** across the steps, each in the step it explains, and optionally one diagram in one Go deeper section. `visual_fit` names the kind of the main one, which must be a kind a step shows.

## 2. Write a diagram as data

`{ "type": "diagram", "id": "dg-<slug>", "kind", "title", "caption_md"?, "alt", "spec" }`. The app lays it out (layered layout for flow and architecture, lanes for sequences, scales for charts, frames and objects for memory), draws it in the lesson's theme, turns it vertical on a phone, plays it step by step, zooms it, and writes a text version from the spec. Never write SVG, coordinates, colours or sizes.

Shared rules (G6, checked by the Referee before the lesson is saved; `app/core/diagram.js` `diagramIssues`):
- **Small.** At most 9 nodes / participants / frames plus objects per step; at most 10 edges / messages / references. Split or cut detail the prose already carries.
- **Short labels in the lesson's own words.** At most 4 words per label (notes, `detail` and memory step labels: 12). Never a term a later lesson introduces; use the words the lesson text defines.
- **`alt`, always:** 20–400 characters saying what the diagram shows, for someone who cannot see it.
- **Charts carry units** on both axes (bars: categories on x, a unit on y), and only numbers the lesson states or that follow from them by arithmetic.
- **Steps line up with the text.** Tag an element `step: n` to tie it to the numbered step `n.` in the text beside the diagram: in a flow lesson, the numbered list in **the `md` of the step that holds the diagram** (or of its Go deeper section). Hovering either lights the other, and Play steps lights the text step too. Only tag steps that text has; a step with no numbered list takes no step tags.
- **It must lay out:** no overlapping boxes or labels at 680 px or at 358 px, and legible on a phone without shrinking below about 60%. Shorter labels fix most failures.

### `flow`: steps along a path

```json
{ "type": "diagram", "id": "dg-filter-starvation", "kind": "flow", "title": "Filtering after search starves the results",
  "alt": "A query wants 10 results. The search returns 40 candidates; a filter keeps 10%, so about 4 come back.",
  "spec": { "nodes": [{ "id": "q", "label": "Query", "sub": "wants k = 10", "shape": "pill" }, { "id": "s", "label": "Search", "sub": "40 candidates" },
      { "id": "f", "label": "Filter", "sub": "keeps 10%" }, { "id": "r", "label": "About 4 results", "shape": "pill" }],
    "edges": [{ "from": "q", "to": "s" }, { "from": "s", "to": "f", "label": "40 candidates", "step": 1 }, { "from": "f", "to": "r", "label": "~4 survive", "step": 2, "detail": "40 × 10% = 4" }] } }
```
Edges are in order (Play steps walks them; `detail` is the caption while playing). `groups: [{ label, nodes }]` boxes steps that belong together. `direction: "TB"` only when the steps read top to bottom by nature.

### `architecture`: the parts of a system

```json
{ "type": "diagram", "id": "dg-three-tier", "kind": "architecture", "title": "Only the app talks to the database",
  "alt": "The browser sends requests to three app servers and gets responses; the app servers query the database and get rows.",
  "spec": { "nodes": [{ "id": "ui", "type": "client", "label": "Browser or app", "sub": "presentation", "step": 1 },
      { "id": "app", "type": "server", "label": "App servers", "count": 3, "step": 2 }, { "id": "db", "type": "db", "label": "Database", "step": 3 }],
    "edges": [{ "from": "ui", "to": "app", "label": "request" }, { "from": "app", "to": "ui", "label": "response" },
      { "from": "app", "to": "db", "label": "query" }, { "from": "db", "to": "app", "label": "rows" }],
    "zones": [] } }
```
Types: `user client server lb cache db queue cdn dns service store external` (each has a line icon). A pair of opposite edges draws as two parallel arrows. `async: true` dashes a fire-and-forget edge; `dir: "both"` for a two-way link; `zones` for places ("Cloud (AWS)", "Bank's data center"); `count` stacks replicas.

### `sequence`: messages over time

```json
{ "type": "diagram", "id": "dg-tcp-handshake", "kind": "sequence", "title": "TCP shakes hands first",
  "alt": "The client sends SYN, the server answers SYN-ACK, and the client replies ACK and sends its request one round trip later.",
  "spec": { "participants": [{ "id": "c", "label": "Client" }, { "id": "s", "label": "Server", "sub": "port 443" }],
    "messages": [{ "from": "c", "to": "s", "label": "SYN", "step": 1 }, { "from": "s", "to": "c", "kind": "reply", "label": "SYN-ACK", "step": 1 },
      { "from": "c", "to": "s", "label": "ACK, then GET /", "step": 2, "detail": "One round trip before the request." },
      { "from": "s", "kind": "note", "label": "can read the request now" }],
    "frames": [{ "kind": "group", "label": "handshake", "from": 1, "to": 3 }] } }
```
`kind`: `sync` (default, solid, filled head), `async` (open head), `reply` (dashed), `note` (over `from`, or `from` to `to`). Frames count messages from 1: `loop`, `alt`, `group`.

### `chart`: numbers that change

```json
{ "type": "diagram", "id": "dg-littles-law", "kind": "chart", "title": "In flight = throughput × latency",
  "alt": "Requests in flight against throughput from 0 to 500 per second: 25 at 50 ms each, 50 at 100 ms each.",
  "spec": { "type": "line", "x": { "label": "Throughput", "unit": "requests/s", "min": 0, "max": 500 }, "y": { "label": "In flight", "unit": "requests", "min": 0, "max": 50 },
    "series": [{ "label": "100 ms each", "points": [[0, 0], [500, 50]] }, { "label": "50 ms each", "points": [[0, 0], [500, 25]] }],
    "annotations": [{ "x": 200, "y": 10, "label": "200/s × 0.05 s = 10", "step": 3 }] } }
```
`type`: `line`, `area` or `bar` (bars: `x.categories` and `values` per series). One axis only; up to 4 series of 24 points; label the one point the text talks about.

### `memory`: Python program state

```json
{ "type": "diagram", "id": "dg-closure-cell", "kind": "memory", "title": "The cell outlives the call",
  "alt": "make_multiplier(3) keeps n in a cell; multiply holds the cell; after the call returns, triple still reaches n = 3.",
  "spec": { "code": "def make_multiplier(n):\n    def multiply(x):\n        return x * n\n    return multiply\n\ntriple = make_multiplier(3)",
    "steps": [
      { "step": 1, "line": 6, "run": "make_multiplier(3)", "label": "The call keeps n = 3 in a cell",
        "frames": [{ "name": "global", "vars": [{ "name": "make_multiplier", "ref": "mm" }] }, { "name": "make_multiplier(3)", "vars": [{ "name": "n", "ref": "cell" }] }],
        "objects": [{ "id": "mm", "type": "function", "label": "make_multiplier" }, { "id": "cell", "type": "cell", "label": "n", "fields": [{ "name": "value", "value": "3" }] }] },
      { "step": 2, "line": 6, "run": "triple = make_multiplier(3)", "label": "The frame is gone; the cell lives on",
        "frames": [{ "name": "global", "vars": [{ "name": "make_multiplier", "ref": "mm" }, { "name": "triple", "ref": "mul" }] }],
        "objects": [{ "id": "mm", "type": "function", "label": "make_multiplier" }, { "id": "cell", "type": "cell", "label": "n", "fields": [{ "name": "value", "value": "3" }] },
          { "id": "mul", "type": "function", "label": "multiply", "fields": [{ "name": "__closure__", "ref": "cell" }] }] } ] } }
```
The picture says **Names** over the frames and **Values** over the objects, and shows the module's frame (`global`) as **your script**; a function's frame keeps its own name (`average(counts)`). Set `labels: { names?, values?, module? }` (≤ 24 characters each) only when the lesson uses other words for them. Each step is the whole state *after* its line: every frame on the stack (global first) with its variables (`value` for a short literal, `ref` to an object id), every live object, and `output` (all lines printed so far). Keep an object's `id` the same across steps so it stays in place; the app lights what changed. Up to 8 steps and 16 lines of code. Show only the objects the idea needs.

**Which box stands where.** Values are placed by where the arrows to them start. When the order says something (a parent class above its child, the child above the object), give `spec.order`, the object ids from top to bottom: `"order": ["invoice", "retainer", "r"]`. Objects you leave out follow. An object's small type word over its box (TUPLE, OBJECT) can be left out with `"hide_type": true` on that object, in every step where it appears.

### `image`: a real picture (rare)

`{ "kind": "image", "spec": { "src": "atlas/assets/<file>.png", "credit": "…", "licence": "CC BY 4.0", "width": 960, "height": 540 } }`. The file must be in the repo under `atlas/assets/`; remote links are refused. It travels in the course file and is installed with the course: a `.png`, `.jpg`, `.webp` or `.svg` of at most 2 MB, named with letters, digits, `- _ .` (start it with the lesson id), and an SVG that only draws (no script, event handler, foreignObject or outside link). See AUTHORING.md §0b, "A picture of the course's own".

## 3. Widgets (interactive, with tasks)

A widget earns its place only when moving it produces the insight. Write a Strata `visual` block `{ type: "visual", id: "v-<slug>", widget, params, title, goal_md, alt (≥ 20 chars), tasks: [2–3 { id: "t1", prompt, when, aha_md }] }`, prefer the simplest generic widget (`calc` for arithmetic the learner varies, `trace-table` for state over steps, `plot` for a curve with sliders), and check **G6**: compute each task's `when` against the initial params (see the initial-state column in `adhy-author`); it must be false there and true after a deliberate input the widget allows. A request for an unknown widget maps through `framework/visual-fallback.json` to its generic kind and records a build request in the job notes; never return an unknown widget id.

The Referee runs both gates (`app/core/vstate.js` for widgets, `app/core/diagram.js` for diagrams) and the flow lesson's G1 rows (`visual-fit` counts the pictures per step, `rhythm` counts a picture as a break between runs of prose). In a flow lesson every block id comes from the step order (`flowParts`), so a learner's saved tutor explanations whose block disappears are re-anchored rather than landing on new content. In an older answer-first lesson the Referee keeps diagrams after every other block, so adding one never renumbers what a learner's notes and tutor explanations are anchored to.
