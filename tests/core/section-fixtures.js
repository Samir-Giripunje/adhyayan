import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const CODE = fileURLToPath(new URL('../../', import.meta.url));
const rj = (p) => JSON.parse(readFileSync(join(CODE, p), 'utf8'));
export const SD = 'system-design';

const q = (set, n, stem, opts, right, topics, extra = {}) => ({
  id: `${set}-q${n}`, set, n, kind: Array.isArray(right) ? 'multi' : 'single', stem_md: stem,
  options: opts.map((md, i) => ({ id: 'abcdefgh'[i], md, ...([].concat(right).includes('abcdefgh'[i]) ? { correct: true } : {}) })),
  explain_md: `The answer is ${[].concat(right).map((r) => opts['abcdefgh'.indexOf(r)]).join(' and ')}.`, topics, level: 2, key_from: 'source',
  check: { solved: [].concat(right), agree: true }, ...extra,
});

export function sdSections() {
  const route = rj(`courses/${SD}/course.json`).committed_route.topics;
  const [t1, t2, t3] = [route[0], route[1], route[4]];
  const created = '2026-11-18';
  const bank = {
    schema: 'adhy.section/1', id: `${SD}-asked`, course: SD, kind: 'question-bank', title: 'Asked in interviews', blurb: 'Questions candidates were asked before, grouped by round.', after: 'end', origin: 'learner', created, status: 'ready',
    sets: [
      { id: 'round-1', title: 'Phone screen questions', label: 'Example Co · 2025', kind: 'interview', minutes: 5, questions: ['round-1-q1', 'round-1-q2', 'round-1-q3'], source: { title: 'Example interview list', publisher: 'Example Co', url: 'https://example.com/interviews', kind: 'public', year: 2025, fetched: created } },
      { id: 'my-notes', title: 'My own notes', label: 'Your file', kind: 'set', minutes: 3, questions: ['my-notes-q1', 'my-notes-q2'], source: { title: 'notes.pdf', file: 'notes.pdf', kind: 'own-file', fetched: created } },
    ],
    questions: [
      q('round-1', 1, 'Which part of a URL does DNS turn into an IP address?', ['The hostname', 'The path', 'The query string', 'The scheme'], 'a', [t2]),
      q('round-1', 2, 'How many bits are in an IPv4 address?', ['16', '32', '64', '128'], 'b', [t1]),
      q('round-1', 3, 'Which two of these are HTTP methods? (Choose two.)', ['GET', 'FETCH', 'POST', 'SEND'], ['a', 'c'], [t3], { check: { solved: ['a'], agree: false, note: 'only GET looked right' } }),
      q('my-notes', 1, 'What does a DNS resolver cache?', ['Answers it already looked up', 'Every website', 'Your passwords', 'Nothing'], 'a', [t2]),
      q('my-notes', 2, 'What does IPv6 add over IPv4?', ['More addresses', 'Fewer addresses', 'No headers', 'Encryption only'], 'a', [t1]),
    ],
  };
  const mocks = { schema: 'adhy.section/1', id: `${SD}-mock-interviews`, course: SD, kind: 'mock-exam', title: 'Mock interviews', blurb: 'A timed round mixed from across the course.', after: 'end', origin: 'default', created, status: 'ready', mock: { papers: 2, questions: 6, minutes: 9, from: [`bank:${SD}-asked`, 'course'] } };
  const cases = { schema: 'adhy.section/1', id: `${SD}-cases`, course: SD, kind: 'case-study', title: 'Case studies', blurb: 'Real situations to reason through with the whole course.', after: 'end', origin: 'learner', created, status: 'ready', cases: [{ id: 'slow-site', title: 'A slow checkout page', brief_md: 'A small online shop’s checkout takes 4 seconds to load.', topics: [t2, t3], questions: ['Where would you look first?', 'What would you cache?'], minutes: 20 }] };
  const projects = { schema: 'adhy.section/1', id: `${SD}-projects`, course: SD, kind: 'projects', title: 'Projects', blurb: 'Real tasks to build with what you learned.', after: 'end', origin: 'learner', created, status: 'writing', projects: [] };
  return { bank, mocks, cases, projects, topics: [t1, t2, t3] };
}
