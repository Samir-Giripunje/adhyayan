import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from './harness.js';
import { createBridge, listen } from '../../bridge/server.mjs';
import { createLessons } from '../../bridge/lessons.mjs';

const FAKE = fileURLToPath(new URL('../fixtures/fake-adhy.mjs', import.meta.url));
const TOKEN = 'smoke-generate-token-0123456789';
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const wj = (p, x) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, JSON.stringify(x)); };

// A real bridge over a temp copy of one course, with the fake CLI writing its lessons (no provider is ever called).
// `from` is the written lesson the fake copies; `open` collects what closeBridges shuts down.
export async function fakeBridge(app, open, id, { mode = 'ok', from, step = 3500, ready = [], blocked = [] } = {}) {
  const course = rj(join(ROOT, 'courses', id, 'course.json'));
  const statusOf = (t) => rj(join(ROOT, 'atlas', 'topics', t, 'topic.json')).status;
  const root = mkdtempSync(join(tmpdir(), 'adhy-smoke-gen-'));
  wj(join(root, 'courses', 'index.json'), { courses: [id] });
  cpSync(join(ROOT, 'courses', id, 'course.json'), join(root, 'courses', id, 'course.json'));
  for (const t of Object.keys(course.placements)) {
    const topic = rj(join(ROOT, 'atlas', 'topics', t, 'topic.json'));
    wj(join(root, 'atlas', 'topics', t, 'topic.json'), ready.includes(t) ? { ...rj(join(ROOT, 'atlas', 'topics', from, 'topic.json')), id: t, title: topic.title, status: 'drafted' } : topic);
  }
  wj(join(root, 'desk', 'queue.json'), { jobs: blocked.map((t) => ({ id: `lesson-${t}`, kind: 'lesson', course: id, unit: null, topic: t, state: 'blocked' })) });
  const lessons = createLessons({ root, cli: [process.execPath, FAKE], env: { ...process.env, ADHY_ROOT: root, FAKE_BUILD: mode, FAKE_COURSE_FROM: ROOT, FAKE_LESSON_FROM: from, FAKE_STEP_MS: String(step) }, pollMs: 50 });
  const calls = [];
  const spy = { ...lessons, start: (b) => { calls.push(b); return lessons.start(b); } };
  const providers = { claude: { detect: async () => ({ connected: true, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const server = createBridge({ providers, token: TOKEN, origins: [app.base], healthTtl: 0, lessons: spy });
  open.push({ server, lessons });
  const url = `http://127.0.0.1:${await listen(server, 0)}`;
  const setup = async (context) => {
    await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url, token: TOKEN } }));
    await context.route('**/atlas/topics/*/topic.json', (route) => {
      const t = route.request().url().split('/').at(-2);
      const p = join(root, 'atlas', 'topics', t, 'topic.json');
      return existsSync(p) && rj(p).status !== 'stub' && statusOf(t) === 'stub' ? route.fulfill({ json: rj(p) }) : route.fallback();
    });
  };
  return { root, calls, setup };
}

export const closeBridges = (open) => Promise.all(open.map(async ({ server, lessons }) => { await lessons.close(); await new Promise((r) => { server.closeAllConnections(); server.close(r); }); }));
