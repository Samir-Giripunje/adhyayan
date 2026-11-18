#!/usr/bin/env node
// A fake `node tools/adhy.mjs` for the course-builder tests: same arguments, same progress lines, files in ADHY_ROOT.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { architectVendor } from '../../tools/architect.mjs';

const root = process.env.ADHY_ROOT;
const mode = process.env.FAKE_BUILD || 'ok';
const [cmd, ...rest] = process.argv.slice(2);
const flag = (k) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const step = mode === 'slow' ? 60e3 : 40;
const wj = (p, x) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, `${JSON.stringify(x, null, 2)}\n`); };
let stopping = false;
process.on('SIGTERM', () => { stopping = true; if (cmd !== 'worker') process.exit(143); });

if (cmd === 'architect') {
  const id = flag('id');
  const v = architectVendor(flag('vendor') || 'claude');
  console.log(`architect · author on ${v.vendor}${v.fallback ? ` (picked ${v.picked}: ${v.fallback})` : ''}`);
  if (mode === 'quota') {
    console.log(`Background generation unavailable for ${v.vendor}: Claude AI usage limit reached|${Math.floor(Date.now() / 1000) + 3600}`);
    process.exit(2);
  }
  console.log(`probe · ${v.vendor} headless ok (fake-model)`);
  console.log(`architect · "${flag('goal')}" → ${id}`);
  console.log('1 scout');
  await sleep(step);
  console.log('2 course pass');
  await sleep(step);
  console.log('3 stage passes');
  console.log('4 compile: 0 blocking ()');
  wj(join(root, 'courses', id, 'course.json'), { id, stages: [{ id: 'p1', units: ['u1'] }], committed_route: { topics: ['t-a', 't-b'] }, placements: { 't-b': { unit: 'u1', order: 2 }, 't-a': { unit: 'u1', order: 1 } } });
  wj(join(root, 'atlas', 'topics', 't-a', 'topic.json'), { id: 't-a', status: 'stub' });
  const idx = join(root, 'courses', 'index.json');
  const list = existsSync(idx) ? JSON.parse(readFileSync(idx, 'utf8')) : { courses: [] };
  wj(idx, { ...list, courses: [...list.courses, id] });
  console.log(`\nadhy architect · ${id}: 1 stages, 1 units, 2 topics (2/0/0), route 2, scope field`);
  console.log('tokens: in 10 + cache read 20 + cache write 30, out 40 · 0.1 min · 5 calls');
  if (mode === 'critic-gap') { console.log('GAP (critic):'); console.log('  f1 t-a: a serves link is not needed'); process.exit(1); }
  process.exit(0);
}
if (cmd === 'stock') {
  console.log(`+ outline-u1 (P1) · unit outline: bench, concept map, capstone`);
  process.exit(0);
}
if (cmd === 'worker') {
  console.log('worker · probe ok (fake-model): headless use allowed under your login');
  console.log('▶ lesson-t-a (P1, adhy-author)');
  await sleep(mode === 'slow-worker' ? 60e3 : 80);
  if (mode === 'worker-quota') {
    console.log(`  ⏸ quota-out: the worker pauses until ${new Date(Date.now() + 1800e3).toISOString()}`);
    process.exit(0);
  }
  const p = join(root, 'atlas', 'topics', 't-a', 'topic.json');
  wj(p, { ...JSON.parse(readFileSync(p, 'utf8')), status: 'drafted' });
  console.log('  lesson-t-a: returned · in 2 + cache 100/50 · out 70 · 1 s');
  console.log('  ✓ lesson-t-a: t-a: drafted, 1 beats, 6 blocks');
  for (let i = 0; i < 3 && !stopping; i++) await sleep(60);
  console.log(stopping ? 'worker · stopping: finishing running jobs' : 'worker · done · 1 job(s) started');
  process.exit(0);
}
console.log(`fake adhy: unknown command ${cmd}`);
process.exit(1);
