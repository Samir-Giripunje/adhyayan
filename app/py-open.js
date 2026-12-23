// The one place that decides which engine stands behind app/py.js. A course with programs on a computer with our Python
// gets the real one (app/py-real.js connect, which also begins unpacking it); anything else is Python in the browser.
// Leaving the course, or opening another, sets it back first: a course never gets an engine it was not asked about.
import { useEngine, engine } from './py.js';
import * as real from './py-real.js';
import { hasPrograms } from './core/py-course.js';

let open = null;   // the course whose engine is in place or on its way
let turn = 0;
let ready = Promise.resolve('pyodide');

// -> the kind in place when it is decided ('pyodide' | 'real'). A page about to run awaits pyReady() first, so that its
// first Run is not answered by the browser's Python while the computer's is still being asked.
export function openCourse(shelf, courseId) {
  const id = courseId && hasPrograms(shelf, courseId) ? courseId : null;
  if (id === open) return ready;
  open = id;
  const mine = ++turn;
  useEngine(null);
  ready = !id || real.closedByYou() ? Promise.resolve('pyodide') : real.connect(id).then((yes) => {
    if (mine === turn && yes) useEngine(real);
    return engine().kind;
  });
  return ready;
}
export const pyReady = () => ready;
