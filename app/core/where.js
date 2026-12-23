// Where Diya stands on a lesson page, and so which key is lit: one rule, from the state of the page alone (LOOK.md 6).
// The first rule that fits wins. Diya and the lit key use the same answer, so they can never disagree.
//   s.running      Python is running                      → 'run' (the Stop key)
//   s.picture      { at, steps } a stepping picture        → 'step', at its last step 'next'
//   s.prompt       { asked, done } the >>> tab is open     → 'ask' until guessed, 'type' until done, then 'next'
//   s.done         the task is done and nothing changed    → 'next'
//   s.error        the last run failed, file not changed   → 'line' (the end of that line)
//   s.wrong        the last run was not right              → 'edit'
//   s.guess        a guess is open                         → 'ask'
//   s.ready        the program is ready to run             → 'run', else 'edit'
export function where(s = {}) {
  if (s.running) return 'run';
  if (s.picture) return s.picture.at >= s.picture.steps - 1 ? 'next' : 'step';
  if (s.prompt) return s.prompt.done ? 'next' : s.prompt.asked ? 'ask' : 'type';
  if (s.done) return 'next';
  if (s.error) return 'line';
  if (s.wrong) return 'edit';
  if (s.guess) return 'ask';
  return s.ready ? 'run' : 'edit';
}

// The keys that may be lit, by place; at 'ask', 'edit', 'line' and 'type' none is.
export const LIT = new Set(['run', 'step', 'next']);
export const litKey = (s) => { const p = where(s); return s?.running ? null : LIT.has(p) ? p : null; };
