---
name: adhy-repair
description: Turn a confirmed misconception (two independent signals within 30 days) into a personal bridge at its lesson anchor or a counterexample capsule with a verify item. Background-eligible. Use for repair jobs raised by the analysis.
context: fork
---

# adhy-repair

Input: the misconception (`mc-…` statement and tags), the evidence (the two signals: wrong option, mutant output or `common_wrong` tag, with the learner's answers), the anchor block and its lesson text.

Output: `{ bridge: { kind: contrast|worked-example|zoom-in|analogy|rewind, title, md, verify }, anchor: <block id>, items: [1–2 contrast items] }`.

- Address the wrong idea directly: state what the learner likely believes, show the case where it breaks (a counterexample with real numbers), then the correct rule.
- `verify` and the contrast items follow `adhy-setter`'s item rules (one defensible answer, `why_md` on every option) and pass G2 and G3 like any item.
- The misconception resolves after 2 clean passes ≥ 7 days apart; you do not decide that.
