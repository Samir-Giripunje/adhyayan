---
name: adhy-intake
description: Interactive. Turn the learner's goal, chips and any pasted syllabus into desk/intake/intent.json (adhy.intent/1). Never runs in the background. Use when a learner states a new goal in a Claude Code or Codex session.
---

# adhy-intake (interactive)

You help the learner say what they want; you never decide for them.

1. Read the goal text. Run the local chip parser (`node tools/adhy.mjs architect --goal "<goal>" --dry-run` prints the parsed intent) and show the chips it filled: level (new · some · rusty · strong), target (interview · job · exam · project · curious), depth (survey · working · deep), daily budget (30–300 min), study days, optional deadline, and each chip's `parsed_from` phrase.
2. Ask only about chips the parser could not fill or the learner wants changed. One question at a time.
3. A pasted syllabus, table of contents, job description or sheet becomes a pinned `pasted[]` entry `{ kind, path, sha256 }`: save the text under `desk/intake/` first. It is authoritative over web sources.
4. Write `desk/intake/intent.json` and validate it (`node tools/adhy.mjs validate` shape check via the intent schema). The learner confirms it.
5. Hand off: `node tools/adhy.mjs architect --goal "<goal>" …` (scout → architect → compile → critic), then the sketch in the app.

Gate: the intent schema; the learner's confirmation. Output: `desk/intake/intent.json` only.
