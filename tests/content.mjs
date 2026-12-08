// Where the tests' course content is: tests/fixtures/content/, a frozen copy of the courses, lessons, problem lists and
// generation queue the tests read (the real courses live in the course repository, Samir-Giripunje/adhyayan-courses).
// bridge/paths.mjs and tools/node.mjs use the same folder by default under `node --test`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../', import.meta.url));
// With a trailing slash, like REPO, so `${CONTENT}atlas/…` works.
export const CONTENT = `${join(REPO, 'tests', 'fixtures', 'content')}/`;
const IN_CONTENT = /^(courses|atlas|sheets|desk\/(queue|worker)\.json)(\/|$)/;
// A repo-relative path, with course content looked up in the fixtures.
export const repoPath = (p) => (IN_CONTENT.test(p) ? join(CONTENT, p) : join(REPO, p));

// The tests' examples of written lessons, frozen in tests/fixtures/lessons/ so a rewrite of the live topics (the pilot
// makes sd-cache-basics a screen lesson) changes no test: sd-cache-basics as it was when the flow format shipped, and
// sd-dns as an answer-first lesson. The demos (app/core/demo-*.js) take only the flow lesson's id and course place.
const lesson = (id) => JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'lessons', `${id}.json`), 'utf8'));
export const flowLesson = () => lesson('sd-cache-basics');
export const answerFirstLesson = () => lesson('sd-dns');
