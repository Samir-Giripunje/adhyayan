# Strata: design

**Strata** is a learning framework in which every topic is a column of six layers, climbed from bedrock to surface:

```
 6  Real world    ← where it's used, how it breaks, make the call
 5  Interview     ← say it out loud, survive the follow-up
 4  Hands-on      ← build it, tests decide
 3  Advanced      ← scale, internals, production edge cases
 2  Intermediate  ← how it really works, how to use it well
 1  Basics        ← first principles, numbers you compute by hand
 ──────────────── bedrock
```

The big idea is the **Living Lesson**: when you get stuck and raise a doubt, the tutor patches your copy of the lesson with a schema-valid explanation block at the exact sentence that lost you. Then it checks that the patch held, schedules it for review, and lets you propose it upstream so the next learner never hits the same gap. The details are in § 6.

---

## 1. Learning philosophy

Five commitments, each traceable to well-established learning research, and each built into the format rather than left to authors' taste:

1. **Predict before you're told.** Every layer opens beats with a `predict` question: a guess with no penalty and no XP. Committing to an answer first makes the explanation land (the pretesting or generation effect).
2. **Concrete → visual → symbolic.** Each beat climbs the same ladder (AUTHORING § 2): need → predict → intuition → a worked example by hand → an interactive visual → the formula and code → the misconception → a check. Basics-layer numbers are small enough for pencil and paper. Rigour arrives after intuition, never before it.
3. **Assume nothing, without boring anyone.** Every term is a glossary link (hover for its definition). Prerequisites live in collapsed **Rewind** blocks, so a learner who knows vectors skips them and one who doesn't expands them in place.
4. **Fade the support.** Hands-on exercises follow a fading ladder: *worked* (read, run, tweak) → *faded* (fill the blanks) → *scratch* → *debug* → *build*. Worked examples reveal one step at a time and ask you to predict each next step first.
5. **Evidence, not activity.** Nothing pays for reading or clicking. XP comes only from graded work. Mastery is tracked per knowledge component (KC) on a forgetting curve, so what you knew last month visibly fades unless you review it. A topic is **Proven** only by unseen items on a later day.

### How a topic flows

```
Basics ──checkpoint──▶ Intermediate ──checkpoint──▶ Advanced ──checkpoint──▶ Hands-on (5 of 7 exercises)
                                                                              │
                                                     PRACTICED ◀──────────────┘
                                                         │ next calendar day
                                                     PROOF CHECK (unseen set 1) ──▶ PROVEN
                                                         │ ≥ 7 days later
                                                     RETAINED CHECK (transfer set 2) ──▶ RETAINED
Interview and Real world: open any time; they count toward their own layer progress.
DPP (daily): today's topic + spaced review of every due KC, across all topics.
Doubt → bridge → verify → spaced review: available on every page.
```

Prerequisites recommend; they never lock. Any layer can be opened at any time, because a learner who already knows the basics should not be forced through them. The rail and the plan only *suggest* the order.

## 2. Research that shaped it

- **roadmap.sh/ai-engineer.** I took the node flow (foundations → LLM basics → using models → embeddings and retrieval → context and agents → shipping) and its subtopics from the roadmap's open-source content in the `kamranahmedse/developer-roadmap` repo. The map keeps roadmap.sh's visual grammar: a vertical spine, section labels, a topic node with subtopic chips fanned left and right, and line styles for core, optional and alternative. Unlike roadmap.sh, the node fill shows **evidence**, not a self-reported checkbox.
- **boot.dev.** XP for passed lessons, levels, a Socratic AI tutor (“Boots”), streaks protected by consumables, chests and daily quests, community boss events, and the late-2025 *Training Grounds* that use spaced repetition to resurface weak concepts ([boot.dev](https://www.boot.dev/), [Beat 2024-05: chests become the reward](https://boot.dev/blog/news/bootdev-beat-2024-05), [Beat 2025-01: embers and frozen flames](https://boot.dev/blog/news/bootdev-beat-2025-01), [Beat 2025-12: leagues, Training Grounds](https://www.boot.dev/blog/news/bootdev-beat-2025-12)). I kept what ties to mastery: XP for verified work, itemized receipts, levels, celebrations, and review that resurfaces weak spots. I dropped what pays for presence: daily-streak anxiety, chests and loot, and leagues. The weekly rhythm replaces the daily streak, which matches the Cairn plan (FINAL_PLAN § 8).
- **Ground-up formats.** Explorable explanations (Bret Victor; Distill-style interactive figures) for the visuals; worked and faded examples (Sweller and Renkl) for the ladder; and **DPP sheets** from Indian coaching institutes (daily mixed, timed, sectioned, answer key and solutions after submission) for daily practice.

## 3. Screens and components

| Screen | Route | What it's for |
|---|---|---|
| **Today** | `#/` | Greeting, level, **Today's three** (planned from evidence, each with a reason), weekly rhythm, DPP status, the evidence ladder for the current topic, memory health (weakest KCs, with recall %), doubts and bridges, XP receipts, milestones |
| **Map** | `#/map` | roadmap.sh-style spine. Node fill = evidence (new → practiced → proven → retained ring). Rust stripes = fading memory. Drawer = layer progress plus KC health. Planned topics offer *Generate with the swarm* (shows the pipeline) |
| **Topic** | `#/t/<topic>/<layer>` | Header (sample badge, evidence, recall %, KC list), the **strata rail** (layers stacked bottom-up, the current layer expanded into beats with doubt counts), and the layer content |
| **DPP** | `#/dpp` | Today's sheet, styled as a printed coaching sheet |
| **Proof** | `#/proof/<topic>/<set>` | Proven and Retained checks: unseen, no hints, pass mark 75% |
| **Notebook** | `#/notebook/<tab>` | Doubts, Mistakes (grouped by misconception), Notes, Bridges (patch log), Save & sync (export/import/reset), Swarm contract (live Ajv validation, depth minimums, widget registry) |

Shared components: `Question` (mcq, multi, numeric, order and short, in instant or sheet mode, with confidence chips, hints, per-option explanations, common-wrong-number feedback and worked solutions), `VisualBlock` (widget, sequential tasks, aha reveals), `Worked`, `MathBlock` (read symbol by symbol), `Callout`, `Compare`, `Rewind`, `BridgeBlock`, `Checkpoint`, `Sheet`, `TutorPanel`, `SelectionToolbar`, glossary popovers, and celebrations (receipt toasts, level-up, evidence-change card, confetti).

Visual identity (Adhyayan today, "the House", design 5): a course is a house, a unit is a room, a finished lesson is a lamp that comes on, and Diya's flame marks the next step; night and morning themes; Eczar headings, Figtree text, JetBrains Mono code. Only one key on a page is lit: the next move. The app is for laptops. The rules of the look (colours by role, the light, motion, where Diya stands) are in `authoring/council-app/designs/final/LOOK.md` of the planning workspace; how the app builds them is in `docs/ARCHITECTURE.md`, "Looks". The text above describes Strata, the base this grew from, and its routes.

## 4. How each required section works

1. **Ground-up explanation.** Three explanation layers of 5–6 beats each, every beat following the ladder above, with glossary links and rewinds. A layer checkpoint (sheet mode, feedback after submission) clears the layer.
2. **Visuals that build understanding.** Ten registered widgets: the cosine dial, a meaning map with a draggable query, one-hot → dense, contrastive training, a chunker, IVF cells, an HNSW graph walk, RRF fusion, a RAM calculator and a pipeline stepper. Each has **tasks written as predicates over widget state** (“with nprobe = 1, make IVF miss the true neighbour”). Tasks are sequential, only count after real interaction, and pay 3 XP because the app checked the state. The authoring contract keeps visuals from being decoration.
3. **Hands-on exercises.** Real Python in a Pyodide Web Worker, with an 8 s timeout guard against infinite loops. **Run** executes the visible tests; **Submit** adds the hidden tests and is the only path to XP. Every failing test shows authored feedback and is tagged with a misconception. Hints halve the XP. Revealing the solution pays 0 now, and a clean solo redo ≥ 2 days later (redemption) pays the rest.
4. **Q&A / check your understanding.** Checks sit inside beats, with an optional confidence chip (Sure, Think so, Guessing). Every option explains itself, and numeric questions recognise the common wrong numbers (“24 is the dot product: divide by the lengths”). Being confidently wrong is flagged in the mistake log.
5. **DPP.** Generated deterministically per day and persisted. **A** warm-up (★), **B** today's topic (★★–★★★), **C** spaced review (due KCs from *any* topic, verified bridges, or prerequisite refreshers when nothing is due), **D** challenge (★★★★). It has a running clock against a target time, submit-then-solutions, an answer key, a print layout, and actual XP shown per item (review items get a spacing bonus only when they're genuinely due).
6. **Interview questions.** Four tiers (screening → core → deep → system design), each with difficulty pips. You type your answer, with an optional timer. A rubric matcher (mocked, offline) shows each point covered or missed **and quotes the sentence it credited**. The follow-up is chosen from the point you missed. Tabs hold the model answer, common wrong answers, and what the interviewer is probing. XP scales with coverage, and improvements pay the difference.
7. **Real-world usage.** Use cases mapped to the roadmap's subtopics. Case studies with a pipeline strip, back-of-envelope numbers and a **“Your call” decision point** (best, viable or trap, with production outcomes). A failure-mode catalogue (symptom → cause → detect → fix), trade-off tables and cited sources. Composite scenarios are labelled *archetype*.
8. **Help window.** See § 5.

## 5. The help window (“Raise a doubt”)

- A persistent button at the bottom right shows the count of open doubts. Highlighting any lesson text pops up **Ask tutor · Note**.
- **Context travels automatically.** It includes the topic, the layer, the beat currently in view (tracked by IntersectionObserver), the block you highlighted in, and the selection itself. All of it appears as chips in the panel, and the selection chip can be removed.
- **Answers are clearly MOCKED.** The header reads “Claude Code · local bridge · MOCK” and every answer carries a banner. The mock is grounded: it matches your doubt against the topic's `anticipated_doubts` (scored by phrase, word overlap and current beat). Otherwise it builds a fallback from the beat's KC statements and glossary terms. *Still confused* gives the `deeper_md` explanation, one level more basic.
- **Doubts are saved** as events (with their context and answer) to the doubt log in the Notebook, and feed the mistake and confusion record. A wrong answer on a bridge's verify question becomes a mistake entry.
- **In the real product** the panel talks to the learner's own Claude Code or Codex through a local bridge. The prompt is the context chips plus the beat's blocks, KCs, misconceptions and anticipated doubts. The AI's reply gets the same treatment, including the bridge action below.

## 6. The big idea: the Living Lesson (self-patching curriculum)

**Problem.** “Never skip a step” is impossible to satisfy in advance, because the step a learner is missing is personal. Static content, however good, is written for an imagined average learner. Every existing platform answers a doubt in a side chat and then forgets it, while the lesson stays exactly as confusing for the next person.

**Idea.** Treat the lesson the way pi treats its harness: as something the agent can **extend at runtime, hot-reload and roll back**. A doubt does not end in a chat reply. It ends in a **patch to your copy of the topic**:

```
highlight text ─▶ raise doubt ─▶ tutor answers (in context)
                                   │ "Patch the lesson here"
                                   ▼
                 tutor writes a `bridge` block  (same JSON schema the swarm uses)
                                   │ validate → topic-schema.json#/$defs/block_bridge  (Ajv, in browser)
                                   ▼
                 hot-insert after the exact block you were reading  (no reload; flash + scroll)
                                   │ the bridge carries its own `verify` question
                                   ▼
                 you answer it ─▶ "holds" ✓ (+10 XP, doubt resolved)   or  "didn't hold" → follow-up doubt, deeper rewind
                                   ▼
                 verified bridges re-appear in DPP section C (spaced review of *your* confusion)
                                   ▼
                 "Propose upstream" → a patch file the swarm reviews; if it helps many learners it becomes canon
```

Why it's better than anything that exists:

- **The explanation lands where the confusion happened.** You don't get a chat answer you'll never find again. You get a durable block in the lesson flow, which you'll see on every revisit and which is visibly marked as yours.
- **It's verified, not assumed.** A bridge isn't “helpful” until its verify question passes. Doubts close on evidence.
- **It's spaced.** Confusions become review items, so the thing that tripped you up is exactly what comes back on day 3.
- **The curriculum improves itself.** Every bridge is a schema-valid block anchored to `{topic, layer, beat, after_block, quote}`. Aggregated across learners, bridges are a heat map of where content fails, and the best ones can be merged upstream with no translation step. The swarm writes the content; learners' doubts *debug* it.
- **It's safe.** It uses one schema for authors, the tutor and validation. Everything is reversible (revert or re-apply in place, plus a patch log). Mocked or generated content is labelled with provenance.

**Working slice in this prototype.** Raise a doubt (via the button or a highlight) → get a mocked, grounded answer → *Patch the lesson here* → watch the pi-style log (draft → Ajv validate → patch path → hot-reload) → the bridge appears in place with a flash → answer its verify question → “holds”, +10 XP, doubt resolved → the bridge appears in the Notebook patch log with a diff, revert and re-apply, and *Propose upstream* downloads a patch file → after a day it shows up in DPP section C. Bridges survive reload, export and import.

## 7. Gamification (tied to mastery)

| Mechanic | Rule |
|---|---|
| **XP = verified work** | Check, first try: 4–6 · visual task (state-verified): 3 · layer cleared: 20 · exercise: 5 XP per estimated minute (½ with hints, 0 if revealed, the rest on a ≥ 2-day clean redo) · DPP: 3/5/8/12 by difficulty, with review items × spacing bonus `min(2, 1 + 0.25·log2(1+interval))` when due · interview: base × rubric coverage (≥ 50%), improvements pay the difference · follow-up handled: 5 · best call in a case study on the first try: 5 · bridge holds: 10 · Proven: 90 · Retained: 110. **Reading, visiting, retries, predictions and quests pay 0.** Every award has a key and pays once. |
| **Levels** | `XP(L) = 60·(L−1)^1.8` (Cairn `core@1`). Labelled “verified work”, and never decreases. |
| **Mastery that fades** | One memory card per KC, with FSRS-shaped forgetting `R(t) = (1 + 19/81 · t/S)^−0.5`. Stability grows with spaced successes and resets on misses; same-day cramming barely moves it. Health tiers are fresh (≥ 90%), fading and rusty (< 80%), shown on Today, in KC lists, and as rust stripes on the Map. |
| **Evidence states** | Learning → **Practiced** (3 checkpoints + 5 exercises) → **Proven** (unseen proof set, on a later day) → **Retained** (transfer set, ≥ 7 days after Proven). Earned states never revoke; recall is shown separately. |
| **Weekly rhythm** | A target of 3–7 study days a week (default 4). A day counts when verified work happens. The streak counts *weeks* that met the target, so a missed Tuesday never resets anything. |
| **Celebrations** | Itemized receipt toasts (batched), layer-cleared toasts, milestone toasts (first clean exercise, first bridge held, first redemption, clean sheet…), a level-up card, and a full-screen evidence-change card with confetti for Practiced, Proven and Retained. **Plain mode** hides XP, levels, streaks and confetti; evidence and recall stay. |
| **Today's three** | Deterministic planner: DPP (with its due count) → proof check or redemption → the next layer and beat → open doubts. Each item states why it's there. |

## 8. How it plugs into the engine (FINAL_PLAN / Cairn)

| Prototype | Engine |
|---|---|
| `localStorage` event log (`strata.progress/1`) folded by pure `rules.js` | `events/<device>.jsonl` in the study git repo, written only by the **Referee**. `rules.js` is the shape of `core@1`: a pure reducer, versioned (`rules: strata-core@1` on every event), and hot-swappable later |
| Export and import of the whole log | `git push` / `git pull`. Import replays from scratch, as a clone would |
| Visible + hidden tests in the JSON | Hidden tests and `proof_pool` are **sealed** by the Referee (encrypted at rest) and run host-side in the sandbox. Submissions are snapshots |
| Pyodide worker | The Referee's sandboxed runner (pytest under an OS sandbox) |
| KC memory cards (FSRS-shaped stand-in) | ts-fsrs 6.0.0 per KC, `enable_short_term: false` |
| Mock tutor + `anticipated_doubts` | The learner's Claude Code or Codex via skills and the CLI contract (`cairn hint`, etc.). Doubts are logged help, so a bridge that used help defers XP as in FINAL_PLAN § 7.6 |
| Bridges → `patches/<topic>/<id>.json` | Commits in the learner's repo. *Propose upstream* is a PR to the topic pack. Bridges are learner-specific overlays and never edit the sealed proof pool |
| `topic-schema.json` + `tools/check_topic.py` + in-app Ajv | The swarm's merge gate. Topic files map to `roadmap.yaml` nodes, KCs to FSRS cards, `proof_pool` sets 1 and 2 to the Proven and Retained checks |
| Demo clock in Settings | Not shipped. It exists only to evaluate decay, proof timing and redemptions in minutes |

## 9. What I'd build next

1. **A real tutor bridge**: a local MCP/CLI shim so the panel streams from the learner's Claude Code or Codex, with bridges generated live and validated by the same Ajv gate.
2. **Bridge analytics for the swarm**: aggregate anonymous anchor heat maps across learners, auto-propose rewrites of beats with the most held bridges, and A/B the rewritten beat.
3. **Explain-back gate**: before a layer clears, the learner explains it in their own words, graded against the KCs with quoted evidence (the FINAL_PLAN explain-back).
4. **Mock interview loop**: a timed three-question round with voice input and branching follow-ups chained across questions.
5. **Widget-building agent**: turns visual storyboards into registered widgets, with a visual-regression test per task predicate.
6. **Section bosses**: an interleaved, delayed exam over a roadmap section's weakest KCs (FINAL_PLAN § 8.8).

## 10. Known gaps in this prototype

- The tutor is mocked (anticipated-doubt matching plus a KC-based fallback). Interview grading is a keyword-signal rubric matcher, so it can be fooled by keyword stuffing. The real product uses the learner's AI with quoted evidence.
- Hidden tests and proof items ship in the same JSON as the lesson (no sealing). The learner can read them in DevTools.
- The memory model is FSRS-shaped (with fixed parameters), not ts-fsrs.
- Only one full topic exists, plus two stub topics that feed the DPP. The other 12 roadmap nodes are “not generated”.
- Pyodide, fonts and libraries load from pinned CDNs, so first load needs the network (Python ≈ 10 MB, once). After that the browser cache serves them.
- No sync between devices beyond export/import.
