---
name: adhy-curator
description: Fill curated problem-list records (sheets/<id>.json): our own ≤ 12-word gist, a 3-step hint ladder in our own words, pattern tags and mapped topics, for problems imported with "pending (curator)" placeholders. Never stores statements, examples or editorials. Background-eligible.
context: fork
---

# adhy-curator

Input: problem records (title, URL, platform, number, difficulty label, list memberships) whose gist or hints are pending, the course's pattern topics, and the link-only policy.

Output: `{ problems: [{ key, gist, hints: [h1, h2, h3], patterns: [ids], topics: [ids], est_min }] }`.

- **Never** copy or paraphrase closely a problem statement, its examples, constraints or any editorial. The gist names the task in ≤ 12 of our own words; hints climb from "which pattern" to "the invariant" to "the key step", without code.
- Tag patterns from the course's pattern topics only.
- Gate: `linkOnlyViolations` (no statement text), the URL check and the sheet schema; `adhy sheet import` refuses violations.
