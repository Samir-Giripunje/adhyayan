// The lesson looks at a run: is what was printed what the screen asked for, do its small checks pass, and does the
// program also work with other values? The run on the page is the one that counts for what was printed; the checks ask
// Python once more, on their own (app/py.js check), while the run is still being shown.
import { useState, useRef } from '../../lib.js';
import * as py from '../../py.js';
import { gradeCell, cellRun, variantsOf, withVariant, variantLines, valuesOnly, lockedLines, lockedAt, hasCheck, programOf, partDone } from '../../core/cell.js';
import { givenOf } from '../../core/given.js';
import { ownRows } from '../../core/run-record.js';
import { normOutput } from '../../core/turn.js';

// What the program printed, as one text (what went to the error stream is not its answer).
export const printedOf = (rec) => { const t = ownRows(rec).map((r) => r.text); return t.length ? `${t.join('\n')}\n` : ''; };

export const checks = (cell) => !!cell && !cell.readonly && hasCheck(cell);

export function useCheck() {
  const [res, setRes] = useState(null);
  const turn = useRef(0);

  // play: a run Python has ended. typed: the answers given to input() in it.
  async function look(play, { cell, typed = [], steps = [], held = [] }) {
    const me = ++turn.current;
    const put = (x) => { if (me === turn.current) setRes({ play, busy: false, g: null, tests: {}, ...x }); };
    const { rec } = play;
    const { end, code } = rec;
    if (!checks(cell)) return put({});
    const stdout = printedOf(rec);
    if (end.how === 'error') return put({ g: gradeCell(cell, { stdout, error: end.error, tests: [] }) });
    if (end.how !== 'done') return put({ failed: true });
    const ask = (x) => py.check({ file: rec.file, code: x.code, prelude: x.prelude || '', tests: x.tests || [], given: givenOf(cell), starter: programOf(cell) || undefined, typed });
    const more = { locked: lockedLines(cell).length && !lockedAt(cell, code) ? false : undefined, spare: held };
    const plan = cellRun(cell, code);
    const vs = variantsOf(cell);
    let run = { stdout, error: null, tests: [] };
    if (more.locked !== false && (plan.tests.length || vs.length)) {
      put({ busy: true });
      if (plan.tests.length) {
        const r = await ask(plan);
        if (r.error?.type === 'RuntimeUnavailable') return put({ lost: r.error.message, failed: true });
        // it ended well a moment ago: a second run that does not (it asks for an answer, or takes long) judges nothing it printed
        run = { stdout, error: null, tests: r.tests?.length ? r.tests : r.error ? cell.check.tests.map((t) => ({ id: t.id, passed: false, message: '' })) : [] };
      }
      if (vs.length) {
        const values = valuesOnly(cell);
        if (cell.check.output == null && !values) more.expected = (await ask({ code: cell.solution })).stdout;
        if (gradeCell(cell, run, more).passed) {
          more.variants = [];
          for (const v of vs) {
            const mine = await ask(cellRun(cell, code, v));
            const ours = values ? null : await ask({ code: withVariant(cell, cell.solution, v) });
            more.variants.push({ run: mine, expected: ours?.stdout ?? '', lines: variantLines(v) });
          }
        }
      }
    }
    const g = gradeCell(cell, run, more);
    if (g.passed === false && !g.error && !g.diff && !g.variant && partDone(steps, run.tests, g.failed, held)) g.part = true;
    return put({ g, tests: Object.fromEntries(run.tests.map((t) => [t.id, !!t.passed])) });
  }
  return { res, look };
}

// Does the learner's own file still print what this screen starts from? Asked quietly, and only of a Python that is
// awake already: opening a screen never starts one. → true (the same), false, or null (cannot be said)
export async function sameStart({ file, text, start, want }) {
  if (text.trimEnd() === start.trimEnd()) return true;
  if (py.engine().state !== 'ready' || /\binput\s*\(/.test(text)) return null;
  const run = (code) => py.check({ file, code });
  const [mine, ours] = [await run(text), await run(start)];
  if (mine.error?.type === 'RuntimeUnavailable' || ours.error?.type === 'RuntimeUnavailable') return null;
  const [a, b] = [normOutput(mine.stdout), normOutput(ours.stdout)];
  const kind = (r) => r.error?.type || '';
  return (a === b && kind(mine) === kind(ours)) || (want != null && !mine.error && a === normOutput(want));
}
