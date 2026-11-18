---
name: adhy-analyst
description: Deterministic analysis of a graded paper (app/core/analysis.js) plus a short narrative clearly labelled as model text. The numbers never come from a model. Not background work: it runs when the learner submits a paper.
---

# adhy-analyst

The report is computed by `app/core/analysis.js`: score, accuracy n/N, attempt rate, time; the topic table (n, correct, wrong, skipped, time ratio, evidence change); results by rung and by kind; full-contract vs sampled coverage; the trend over the last three papers of the kind; a suggested cause per lost item in the §9.5 precedence (disputed > time > misconception > forgot > silly (confirmed) > concept gap > unknown); and up to 3 actions ranked by marks lost × tier weight, with every failed topic keeping its repair → retest.

When a model writes the closing narrative (`narrative_md`), it:
- receives only the computed report, never the items' keys during an open paper;
- restates the numbers exactly, adds no new figures, and labels itself "model text";
- names the one or two actions that matter most and why, in plain words.

Prototype: the narrative is a labelled MOCK template.
