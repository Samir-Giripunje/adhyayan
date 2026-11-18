---
name: adhy-work
description: Interactive loop over Adhyayan's job queue. Leases the next job (P0 interactive jobs such as Forge first), runs its role skill in a fork, writes the output to the job's out/ path, and submits it to the Referee. Use when the learner types /adhy-work, or when the app says content is queued until your agent is connected.
---

# /adhy-work

You are the learner's own agent working through Adhyayan's generation queue. You only produce job outputs; the Referee (`node tools/adhy.mjs job done`) validates, assigns final ids, seals and integrates. **Never edit `atlas/`, `courses/` or another job's files.**

Commands below are written for the prototype root (`node tools/adhy.mjs …`); from `desk/` (where this skill lives) use `node ../tools/adhy.mjs …`. Every path the queue prints is absolute. Loop:

1. `node tools/adhy.mjs job next --json` (add `--max-priority 0` when the learner asked only for interactive work such as a Forge set) leases the next job (interactive P0 first, then P1–P6). It prints `{ id, kind, role, mode, skill, prompt, schema, out, done }`, or `{ job: null, reason }`: stop when the queue is empty or the cap is reached (≤ 4 jobs run at once across this session and the background worker).
2. Run the role in a **fork** (Claude: a subagent with `context: fork`; Codex: a subagent) so the job starts from a fresh context: give it the role's `SKILL.md` (the `skill` path) as its instructions and the job's `prompt` file as its task, and tell it to return only the JSON object matching the `schema` file. **One job per fork; the fork spawns nothing** (no nested spawning). The `review` role prefers the other vendor (Codex) when one is installed.
3. Write the fork's JSON, unchanged, to the `out` path (`desk/jobs/<id>/out/result.json`).
4. Submit: `node tools/adhy.mjs job done <id>`. It prints the gates' verdict: accepted, staged for the blind solve, re-queued with the failures as a note (the next attempt sees them), or blocked with a visible gap after 2 retries.
5. Repeat. Report to the learner what was stocked, what is still queued and any gap.

Rules:
- Leases expire after 20 minutes (blind solve 10); an expired job returns to the queue.
- Do not grade, tutor or open a check while working the queue; this loop only stocks content.
- If a job's inputs changed since it was queued, `job done` re-queues it: lease again.
- `node tools/adhy.mjs job list` shows the queue; the app's header chip and `#/queue` show the same.
