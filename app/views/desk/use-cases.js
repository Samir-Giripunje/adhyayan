// A practice task is looked at after every good run: its checks, the ones he can see and the ones with other values, and
// the cases told one by one (app/core/cases.js). All of it is one question to Python, on its own (app/py.js check), while
// the run is still being shown. There is no second key: Run is the check.
import { useState, useRef, useEffect } from '../../lib.js';
import * as py from '../../py.js';
import { onEngine, engine } from '../../py.js';
import { caseRows, casesTest, readCases } from '../../core/cases.js';
import { forFile, taskFile } from '../../core/task.js';
import { givenOf } from '../../core/given.js';
import { programOf } from '../../core/cell.js';
import { fetchHeldOut } from '../../held-out.js';

const LOST = 'The rest of the checks could not be loaded, so this does not count yet. Your program is kept: press Run again in a moment.';

// → { res, first, look(play), last }   res: { play, busy, lost, rows, right, head, more, is }
//   first: the cases before any run, with what each should print (null until Python has said it)
// seen: only the cases he may see (a test: the others are tried when he hands it in)
// A task that brings all its checks itself (item.tests.held: app/core/exercise.js) shows them before the first run too.
export function useCases(item, kept = null, { seen = false } = {}) {
  const [res, setRes] = useState(kept);
  const own = item.tests.held;
  const [first, setFirst] = useState(() => (own ? caseRows({ visible: item.tests.visible }) : null));
  const turn = useRef(0);
  const file = taskFile(item);
  const ask = (x) => py.check({ file, prelude: '', given: givenOf(item), starter: programOf(item) || undefined, ...x });

  useEffect(() => {
    if (own) return undefined;
    let live = true;
    let asked = false;
    const before = () => {
      const test = !asked && engine().state === 'ready' && casesTest(item.tests.visible, '');
      if (!test) return;
      asked = true;
      ask({ code: 'pass\n', tests: [test] }).then((r) => {
        const told = readCases(r.tests?.[0]);
        if (live && told) setFirst(caseRows({ visible: item.tests.visible, told }));
      }, () => {});
    };
    const off = onEngine(before);
    before();
    return () => { live = false; off(); turn.current++; };
  }, []);

  // play: a run Python has ended
  async function look(play) {
    const me = ++turn.current;
    const put = (x) => { if (me === turn.current) setRes({ play, busy: false, ...x }); };
    const { end, code, typed } = play.rec;
    if (end.how !== 'done') return put({ rows: null });
    const { visible } = item.tests;
    // a task may have no check at all: then there is nothing to say about a good run but what the run itself says
    const ref = item.tests.held_out_ref;
    if (!visible.length && !own?.length && (seen || !ref)) return put({ rows: null });
    put({ busy: true, rows: null });
    const held = own || (seen ? [] : await fetchHeldOut(item));
    const extra = [casesTest(visible, code), casesTest(held, code, 'adhy-cases-other')].filter(Boolean);
    const r = await ask({ code, tests: [...visible, ...held, ...extra].map(forFile), typed });
    if (r.error && !r.tests?.length) return put({ rows: null, lost: r.error.type === 'RuntimeUnavailable' ? r.error.message : `It ran, but not a second time for the checks: ${r.error.message}` });
    const told = (id) => readCases(r.tests.find((t) => t.id === id));
    const x = caseRows({ visible, held, results: r.tests, told: told('adhy-cases'), toldHeld: told('adhy-cases-other'), sure: !!own });
    // "the rest" are the ones with other values that the task says it has: a task without any has lost nothing
    return put({ ...x, right: x.right || (!own && !ref && visible.length > 0 && x.rows.every((y) => y.is === 'ok')), lost: !own && !seen && ref && !held.length && x.rows.every((y) => y.is === 'ok') ? LOST : null });
  }
  return { res, first, look };
}
