# Strata: a prototype study platform (opus)

```bash
cd prototypes/opus && python3 -m http.server 8000   # then open http://localhost:8000
```

There's no build step. It's plain ES modules, plus pinned CDN libraries (Preact+htm, marked, DOMPurify, KaTeX, CodeMirror 5, Ajv, Pyodide 0.27.7). The first load needs the network; Python (≈ 10 MB) downloads once, the first time you open Hands-on. Opening `index.html` straight from disk won't work, because browsers block `fetch()` on `file://`.

## A 10-minute tour

1. **Today**: the plan with reasons, level, weekly rhythm, and memory health.
2. **Map**: a roadmap.sh-style spine for the AI Engineer path. Click *Embeddings & semantic search* (the sample topic).
3. **Topic → Basics**: answer the *Predict first* question, drag the **cosine dial** until the vectors are perpendicular, and watch a task tick and a receipt pop.
4. **Highlight any sentence → Ask tutor**, or use **Raise a doubt** at the bottom right. Ask *“why cosine and not euclidean?”*, then press **Patch the lesson here**. A bridge block validates against the schema and is inserted where you were reading. Answer its check to see “holds”.
5. Pass the **Basics checkpoint** (end of the layer).
6. **Hands-on**: run real Python, then Submit to run the hidden tests.
7. **Interview**: type an answer and get rubric feedback that quotes you, then face the follow-up aimed at what you missed.
8. **Real world**: make the call in a case study.
9. **DPP**: today's sheet (warm-up, today's topic, spaced review, challenge), with solutions after you submit.
10. **Settings ⚙ → Demo clock +7 days**: memory fades, reviews come due, and proof checks unlock. **Notebook → Save & sync** exports and imports your whole progress file.

The AI tutor and interview grading are **mocked**, and labelled that way everywhere.

## Files

| Path | What |
|---|---|
| `index.html`, `app/` | The app: `main.js` (shell, router, celebrations), `store.js` (event log + persistence), `rules.js` (XP, levels, memory, evidence: a pure reducer), `content.js` (loader + Ajv), `widgets.js` + `algos.js` (10 interactive visuals), `runner.js` + `py-worker.js` (Pyodide), `views/*` |
| `topic-schema.json` | **The swarm contract**: JSON Schema 2020-12 for one topic file, covering every section type plus the runtime `bridge` block |
| `AUTHORING.md` | Rules for agents: what “ground-up” means, minimum depth per layer, how to write visuals, questions, interview follow-ups and case studies, and the merge checklist |
| `topics/embeddings.json` | The sample topic, filled: 17 beats, 113 questions, 11 visuals, 7 exercises, 9 interview questions, 4 case studies, 18 anticipated doubts |
| `topics/roadmap.json`, `topics/vectors-basics.json`, `topics/tokens.json` | Roadmap nodes, plus two stub topics that feed the DPP's spaced review |
| `tools/check_topic.py` | Swarm CI: runs every exercise's reference solution (must pass) and starter (must fail) against its tests, and lints all references |
| `DESIGN.md` | Philosophy, screens, every section, gamification, help window, the big idea, the engine mapping, and next steps |

```bash
python3 tools/check_topic.py topics/embeddings.json   # swarm CI for a topic file
```
