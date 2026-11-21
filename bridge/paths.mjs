// Where everything lives on disk, in one place. The learner's home folder is ~/Adhyayan (ADHY_HOME overrides it):
//
//   ~/Adhyayan/
//     me/                      the learner's own data (bridge/me.mjs)
//       progress.json          small state: revision, per-device log lengths, settings, notes, drafts
//       events/<device>.jsonl  the event log, append-only, one file per browser (answers, tests, doubts, lesson patches…)
//       backups/               one copy a day for the last 14 days, the browser's original copy, copies before a restore
//     library/                 courses downloaded from the catalogue (the installed app, and development without a
//                              course repository checkout)
//       courses/ atlas/ sheets/   installed courses, the lessons they place, and problem lists
//       desk/                  the generation queue, worker state, job folders, uploads, change and build records
//       .courses.json          which courses were installed from where, with the catalogue revision (bridge/install.mjs)
//     cache/catalog.json       the last course catalogue that was read, for offline use (bridge/catalog.mjs)
//
// Two roots:
//   code     where the app's code is: index.html, app/, bridge/, tools/, schemas/, topic-schema.json, and framework/ (the
//            engine's kind profiles, archetypes, admission and visual fallback, which belong to the code). The repo for
//            `npm start` and `npm run desktop`; the app bundle (read-only) when installed.
//   content  where course content is read and written (courses/, atlas/, sheets/, desk/), and where downloaded courses
//            are installed. The app ships with no courses: they come from the course catalogue (bridge/catalog.mjs).
//            In order:
//              1. the installed app: <home>/library/;
//              2. `npm start -- --content <dir>` (or `content` here), then ADHY_CONTENT;
//              3. under `node --test`: tests/fixtures/content/, a frozen copy of the courses the tests read;
//              4. development (`npm start`, `npm run desktop`): the sibling checkout of the course repository,
//                 ../adhyayan-courses, when it is there, so lessons written in development land in that checkout
//                 and can be committed from it;
//              5. else <home>/library/, as in the installed app.
//            The static server serves the content folders from it, and tools/adhy.mjs gets it as ADHY_ROOT
//            (tools/node.mjs resolves the same order).
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../', import.meta.url));
// The folders that hold course content (served from `content`, everything else from `code`).
export const CONTENT_DIRS = ['courses', 'atlas', 'sheets', 'desk'];
// The course repository's folder name, next to this one in development.
export const COURSES_CHECKOUT = 'adhyayan-courses';
export const TEST_CONTENT = join(REPO, 'tests', 'fixtures', 'content');

export function adhyHome(env = process.env) {
  if (env.ADHY_HOME) return resolve(env.ADHY_HOME);
  // node --test sets NODE_TEST_CONTEXT in every test process: a test that forgot ADHY_HOME must never reach the real folder.
  if (env.NODE_TEST_CONTEXT) throw new Error('tests must set ADHY_HOME to a temp folder; refusing to use ~/Adhyayan');
  return join(homedir(), 'Adhyayan');
}

// Where course content lives, and why (the order above). `home` is a folder or a function returning one (only called
// when the library is the answer, so a test without ADHY_HOME never reaches ~/Adhyayan).
const homeOf = (home) => (typeof home === 'function' ? home() : home);
export function contentSource({ packaged = false, home = () => adhyHome(), code = REPO, content = null, env = process.env, exists = existsSync } = {}) {
  if (packaged) return { root: join(homeOf(home), 'library'), why: 'library' };
  if (content) return { root: resolve(content), why: 'option' };
  if (env.ADHY_CONTENT) return { root: resolve(env.ADHY_CONTENT), why: 'ADHY_CONTENT' };
  if (env.NODE_TEST_CONTEXT) return { root: join(code, 'tests', 'fixtures', 'content'), why: 'tests' };
  const checkout = resolve(code, '..', COURSES_CHECKOUT);
  if (exists(join(checkout, 'courses'))) return { root: checkout, why: 'checkout' };
  return { root: join(homeOf(home), 'library'), why: 'library' };
}
export const contentRoot = (opts) => contentSource(opts).root;

// One line for the console: which content folder this launch uses.
export function contentLine({ root, why }) {
  const how = { library: 'downloaded courses', option: 'from --content', ADHY_CONTENT: 'from ADHY_CONTENT', tests: 'test fixtures', checkout: 'the course repository checkout next to the app: lessons you write here land in it' }[why] || why;
  return `${root} (${how})`;
}

// `packaged`: the installed desktop app, whose code folder is read-only. `code` overrides where the code is (tests);
// `content` where course content is (development only; see contentRoot).
export function layout(home = adhyHome(), { packaged = false, code = REPO, content: contentDir = null, env = process.env } = {}) {
  const me = join(home, 'me');
  const library = join(home, 'library');
  const source = contentSource({ packaged, home, code, content: contentDir, env });
  const content = source.root;
  return {
    home,
    me,
    progress: join(me, 'progress.json'),
    events: join(me, 'events'),
    backups: join(me, 'backups'),
    lock: join(me, '.lock'),
    packaged,
    code,
    content,
    source: source.why,
    library: content === library ? library : null,
    courses: join(content, 'courses'),
    atlas: join(content, 'atlas'),
    desk: join(content, 'desk'),
    tutor: join(content, 'desk', 'tutor'),
  };
}
