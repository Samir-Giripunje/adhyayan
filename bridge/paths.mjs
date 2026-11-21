// Where everything lives on disk, in one place. The learner's home folder is ~/Adhyayan (ADHY_HOME overrides it):
//
//   ~/Adhyayan/
//     me/                      the learner's own data (bridge/me.mjs)
//       progress.json          small state: revision, per-device log lengths, settings, notes, drafts
//       events/<device>.jsonl  the event log, append-only, one file per browser (answers, tests, doubts, lesson patches…)
//       backups/               one copy a day for the last 14 days, the browser's original copy, copies before a restore
//     library/                 only in the installed desktop app (bridge/library.mjs): the writable copy of the
//                              built-in courses, which the app bundle cannot hold because it is read-only
//       courses/ atlas/ framework/ sheets/   copied from the app on first run, refreshed when the app is updated
//       desk/                  the generation queue, worker state, job folders, uploads, change and build records
//       .library.json          which built-in files were copied, with their hashes (an update never overwrites a file
//                              the learner's own generating changed)
//       .courses.json          course files installed from where (bridge/install.mjs), and the built-in courses the
//                              learner removed (an app update does not bring those back)
//
// Two roots:
//   code     where the app's code is: index.html, app/, bridge/, tools/, schemas/, topic-schema.json, and the built-in
//            course library. The repo for `npm start` and `npm run desktop`; the app bundle (read-only) when installed.
//   content  where course content is read and written (courses/, atlas/, framework/, sheets/, desk/), and where course
//            files (.adhy) are installed: <home>/library/ in the installed app; in development the repo, so `npm start`
//            writes exactly where it always has, unless ADHY_CONTENT (or `npm start -- --content <dir>`) names another
//            folder (tests use a temp one; the shared framework/ is copied into it on first use). The static server
//            serves the content folders from it, and tools/adhy.mjs gets it as ADHY_ROOT (tools/node.mjs).
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../', import.meta.url));
// The folders that hold course content (served from `content`, everything else from `code`).
export const CONTENT_DIRS = ['courses', 'atlas', 'framework', 'sheets', 'desk'];
// The built-in library the installed app copies into <home>/library/.
export const LIBRARY_DIRS = ['courses', 'atlas', 'framework', 'sheets'];

export function adhyHome(env = process.env) {
  if (env.ADHY_HOME) return resolve(env.ADHY_HOME);
  // node --test sets NODE_TEST_CONTEXT in every test process: a test that forgot ADHY_HOME must never reach the real folder.
  if (env.NODE_TEST_CONTEXT) throw new Error('tests must set ADHY_HOME to a temp folder; refusing to use ~/Adhyayan');
  return join(homedir(), 'Adhyayan');
}

// Where course content lives when not packaged: `content`, else ADHY_CONTENT, else the code folder.
export function contentRoot({ packaged = false, home, code = REPO, content = null, env = process.env } = {}) {
  if (packaged) return join(home, 'library');
  if (content) return resolve(content);
  if (env.ADHY_CONTENT) return resolve(env.ADHY_CONTENT);
  return code;
}

// `packaged`: the installed desktop app, whose code folder is read-only. `code` overrides where the code is (tests);
// `content` where course content is (development only; see contentRoot).
export function layout(home = adhyHome(), { packaged = false, code = REPO, content: contentDir = null, env = process.env } = {}) {
  const me = join(home, 'me');
  const library = join(home, 'library');
  const content = contentRoot({ packaged, home, code, content: contentDir, env });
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
    library: packaged ? library : null,
    courses: join(content, 'courses'),
    atlas: join(content, 'atlas'),
    desk: join(content, 'desk'),
    tutor: join(content, 'desk', 'tutor'),
  };
}
