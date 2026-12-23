// Which course a page belongs to, and whether that course has programs to run. Pure: app/py-open.js acts on it.

const IN_COURSE = new Set(['c', 'sample', 'check', 'more', 'bank', 'next', 'placement', 'lamp']);
const PRACTICE_OF_COURSE = new Set(['start', 'done', 'topic', 'one', 'left']);
// pages of one set, paper or question, which do not name their course: whatever was open stays
const KEEP = new Set(['practice', 'review', 'test', 'analysis', 'revision']);

// route: the hash split at "/" (['c', 'python', 't', 'py-strings']). The course's id; null for a page outside every
// course; undefined for "leave the engine as it is" (and for the developer pages, which choose for themselves).
export function courseOfRoute([a, b, c] = []) {
  if (IN_COURSE.has(a)) return b || null;
  if (a === 'practice' && PRACTICE_OF_COURSE.has(b)) return c || null;
  if (KEEP.has(a) || (a === 'dev' && (b === 'run' || b === 'desk'))) return undefined;
  return null;
}

const hasCell = (x) => (Array.isArray(x) ? x.some(hasCell)
  : !!x && typeof x === 'object' && (x.type === 'code_cell' || Object.values(x).some(hasCell)));

const known = new WeakMap();
// shelf: what app/course-loader.js loadCourses gives (.courses and .atlas). A course has programs when a lesson has a cell
// to run, a question is to write or mend code, or a section ends in a code task. The old hands-on labs do not count: every
// course carries some, and only the old pages run them.
export function hasPrograms(shelf, courseId) {
  const c = shelf?.courses?.[courseId];
  if (!c) return false;
  if (!known.has(c)) {
    const { topics = {}, items = {} } = shelf.atlas || {};
    known.set(c, (c.sections || []).some((s) => s.tryit?.format === 'code')
      || Object.keys(c.course?.placements || {}).some((t) => (items[t] || []).some((i) => i.kind === 'code' || i.kind === 'debug') || hasCell(topics[t])));
  }
  return known.get(c);
}
