// Where the tests' course content is: tests/fixtures/content/, a frozen copy of the courses, lessons, problem lists and
// generation queue the tests read (the real courses live in the course repository, Samir-Giripunje/adhyayan-courses).
// bridge/paths.mjs and tools/node.mjs use the same folder by default under `node --test`.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../', import.meta.url));
// With a trailing slash, like REPO, so `${CONTENT}atlas/…` works.
export const CONTENT = `${join(REPO, 'tests', 'fixtures', 'content')}/`;
const IN_CONTENT = /^(courses|atlas|sheets|desk\/(queue|worker)\.json)(\/|$)/;
// A repo-relative path, with course content looked up in the fixtures.
export const repoPath = (p) => (IN_CONTENT.test(p) ? join(CONTENT, p) : join(REPO, p));
