import { mkdtempSync, mkdirSync, cpSync, symlinkSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTENT } from '../content.mjs';

export const CODE = fileURLToPath(new URL('../../', import.meta.url));
export const BIN = join(CODE, 'tests', 'fixtures', 'bin');
export const COURSE = 'embeddings-semantic-search';
export const U1 = 'emb-u1-meaning';
export const U1_TOPICS = ['emb-keyword-gap', 'emb-features', 'emb-cosine', 'emb-model', 'emb-search'];
const STUB_KEYS = ['schema', 'id', 'version', 'title', 'size', 'est_min', 'kcs', 'mode_hint', 'requires', 'suggests', 'confusable_with', 'introduces', 'uses', 'problem_ideas', 'sources'];
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const wj = (p, x) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, `${JSON.stringify(x, null, 2)}\n`); };

export function makeRoot({ stubTopics = U1_TOPICS, stubUnit = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'adhy-root-'));
  symlinkSync(join(CODE, 'framework'), join(root, 'framework'));
  symlinkSync(join(CONTENT, 'sheets'), join(root, 'sheets'));
  const course = rj(join(CONTENT, 'courses', COURSE, 'course.json'));
  const cdir = join(root, 'courses', COURSE);
  cpSync(join(CONTENT, 'courses', COURSE), cdir, { recursive: true });
  wj(join(root, 'courses', 'index.json'), { courses: [COURSE], migrated: [COURSE], probe_pools: {} });
  if (stubUnit) {
    const u = rj(join(cdir, 'units', `${U1}.json`));
    wj(join(cdir, 'units', `${U1}.json`), { schema: u.schema, id: u.id, title: u.title, topics: u.topics, halfway_after: u.halfway_after, status: 'stub' });
    rmSync(join(cdir, 'units', `${U1}.lab.json`), { force: true });
    wj(join(cdir, 'course.json'), { ...course, resolution: { ...course.resolution, written: course.resolution.written.filter((x) => x !== U1) } });
  }
  for (const t of Object.keys(course.placements)) {
    const src = join(CONTENT, 'atlas', 'topics', t);
    const dst = join(root, 'atlas', 'topics', t);
    if (!stubTopics.includes(t)) { cpSync(src, dst, { recursive: true }); continue; }
    const full = rj(join(src, 'topic.json'));
    wj(join(dst, 'topic.json'), { ...Object.fromEntries(STUB_KEYS.map((k) => [k, full[k]])), status: 'stub' });
    wj(join(dst, 'items.json'), []);
    wj(join(dst, 'sealed', 'A.json'), []);
    wj(join(dst, 'sealed', 'B.json'), []);
  }
  return root;
}

export function fakeEnv(root, extra = {}) {
  const state = join(root, '.fake-state');
  return { ...process.env, ADHY_ROOT: root, FAKE_SRC: CONTENT, FAKE_STATE: state, FAKE_COURSE: COURSE, ADHY_TEST_WORKER_POLL_MS: '100', PATH: `${BIN}${delimiter}${process.env.PATH}`, ...extra };
}

export function useFakeEnv(root, extra = {}) {
  const env = fakeEnv(root, extra);
  const prev = {};
  for (const [k, v] of Object.entries(env)) if (process.env[k] !== v) { prev[k] = process.env[k]; process.env[k] = v; }
  return () => { for (const [k, v] of Object.entries(prev)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
}

export const readRoot = (root, ...p) => rj(join(root, ...p));
export const exists = (root, ...p) => existsSync(join(root, ...p));
