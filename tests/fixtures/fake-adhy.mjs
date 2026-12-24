#!/usr/bin/env node
// A fake `node tools/adhy.mjs` for the course-builder tests: same arguments, same progress lines, files in ADHY_ROOT.
import { mkdirSync, writeFileSync, readFileSync, existsSync, cpSync, appendFileSync, renameSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { architectVendor } from '../../tools/architect.mjs';
import { firstLesson } from '../../bridge/build.mjs';

const root = process.env.ADHY_ROOT;
const copyFrom = process.env.FAKE_COURSE_FROM;
const mode = process.env.FAKE_BUILD || 'ok';
const [cmd, ...rest] = process.argv.slice(2);
const flag = (k) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const step = mode === 'slow' ? 60e3 : +(process.env.FAKE_STEP_MS || 40);
// FAKE_GATE: where a test needs to see a state for as long as it likes, the fake holds there until the test creates
// desk/fake-release (see the smoke tests' fakeBridge release()); without it, it waits `step` ms.
const gate = process.env.FAKE_GATE ? join(root, 'desk', 'fake-release') : null;
const hold = async () => { if (!gate) return sleep(step); while (!existsSync(gate) && !stopping) await sleep(20); };
// Written whole, like the real CLI's writeAtomic: a reader never sees half a file.
const wj = (p, x) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(`${p}.${process.pid}.tmp`, `${JSON.stringify(x, null, 2)}\n`); renameSync(`${p}.${process.pid}.tmp`, p); };
mkdirSync(join(root, 'desk'), { recursive: true });
appendFileSync(join(root, 'desk', 'fake-adhy-args.jsonl'), `${JSON.stringify([cmd, ...rest])}\n`);
let stopping = false;
process.on('SIGTERM', () => { stopping = true; if (cmd !== 'worker') process.exit(143); });

if (cmd === 'architect') {
  const id = flag('id');
  const v = architectVendor(flag('vendor') || 'claude');
  console.log(`architect · author on ${v.vendor}${v.fallback ? ` (picked ${v.picked}: ${v.fallback})` : ''}`);
  const once = join(root, 'desk', 'fake-quota-once');
  if (mode === 'quota' || (mode === 'quota-once' && !existsSync(once))) {
    if (mode === 'quota-once') wj(once, { at: Date.now() });
    console.log(`Background generation unavailable for ${v.vendor}: Claude AI usage limit reached|${Math.floor(Date.now() / 1000) + 3600}`);
    process.exit(2);
  }
  console.log(`probe · ${v.vendor} headless ok (fake-model)`);
  console.log(`architect · "${flag('goal')}" → ${id}`);
  console.log('1 scout');
  await hold();
  console.log('2 course pass');
  await sleep(step);
  if (mode === 'fail') { console.log('GAP (lints): L13 every outcome needs a must topic'); process.exit(1); }
  console.log('3 stage passes');
  console.log('4 compile: 0 blocking ()');
  if (copyFrom) cpSync(join(copyFrom, 'courses', id), join(root, 'courses', id), { recursive: true });
  else wj(join(root, 'courses', id, 'course.json'), { id, stages: [{ id: 'p1', units: ['u1'] }], committed_route: { topics: ['t-a', 't-b'] }, placements: { 't-b': { unit: 'u1', order: 2 }, 't-a': { unit: 'u1', order: 1 } } });
  wj(join(root, 'atlas', 'topics', firstLesson(root, id).topic, 'topic.json'), { id: firstLesson(root, id).topic, status: 'stub' });
  const idx = join(root, 'courses', 'index.json');
  const list = existsSync(idx) ? JSON.parse(readFileSync(idx, 'utf8')) : { courses: [] };
  wj(idx, { ...list, courses: [...list.courses, id] });
  if (mode === 'early' || mode === 'early-bounded') {
    console.log(`outline ready: ${id} · the plan is final; the last critic round runs alongside the first lesson and only records findings`);
    console.log('5 critic (codex) · last round: its findings are recorded, not applied');
    // FAKE_HOLD_CRITIC: the last critic round goes on until the test has seen what it wants and creates desk/fake-critic-done,
    // so what happens "while the architect is still running" does not depend on how fast the machine is.
    if (process.env.FAKE_HOLD_CRITIC) while (!existsSync(join(root, 'desk', 'fake-critic-done')) && !stopping) await sleep(20);
    else await sleep(25 * step);
    appendFileSync(join(root, 'desk', 'fake-adhy-args.jsonl'), `${JSON.stringify(['architect-exit'])}\n`);
  }
  console.log(`\nadhy architect · ${id}: 1 stages, 1 units, 2 topics (2/0/0), route 2, scope field`);
  console.log('tokens: in 10 + cache read 20 + cache write 30, out 40 · 0.1 min · 5 calls');
  if (mode === 'critic-gap') { console.log('GAP (critic):'); console.log('  f1 t-a: a serves link is not needed'); process.exit(1); }
  process.exit(0);
}
if (cmd === 'stock') {
  console.log(`+ outline-u1 (P1) · unit outline: bench, concept map, capstone`);
  process.exit(0);
}
if (cmd === 'worker' && !rest.includes('--requested')) {
  console.log('worker · probe ok (fake-model): headless use allowed under your login');
  const topic = firstLesson(root, flag('course')).topic;
  console.log(`▶ lesson-${topic} (P1, adhy-author)`);
  await sleep(mode === 'slow-worker' ? 60e3 : 2 * step);
  if (mode === 'worker-quota') {
    console.log(`  ⏸ quota-out: the worker pauses until ${new Date(Date.now() + 1800e3).toISOString()}`);
    process.exit(0);
  }
  const p = join(root, 'atlas', 'topics', topic, 'topic.json');
  wj(p, { ...JSON.parse(readFileSync(p, 'utf8')), status: 'drafted' });
  console.log(`  lesson-${topic}: returned · in 2 + cache 100/50 · out 70 · 1 s`);
  console.log(`  ✓ lesson-${topic}: ${topic}: drafted, 1 beats, 6 blocks`);
  if (mode === 'early-bounded') {
    await sleep(150);
    const job = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore' });
    wj(join(root, 'desk', 'fake-next-job.json'), { pid: job.pid });
    console.log(`▶ stock-${topic} (P1, adhy-setter)`);
    await new Promise((r) => job.on('exit', r));
  }
  for (let i = 0; i < (mode === 'early-bounded' ? 50 : 3) && !stopping; i++) await sleep(60);
  console.log(stopping ? 'worker · stopping: finishing running jobs' : 'worker · done · 1 job(s) started');
  process.exit(0);
}
if (cmd === 'generate') {
  const course = flag('course');
  const topics = flag('topics').split(',');
  const sp = join(root, 'desk', 'signal.json');
  const sig = existsSync(sp) ? JSON.parse(readFileSync(sp, 'utf8')) : {};
  sig[course] = { ...(sig[course] || {}), adopted: true, requested: [...new Set([...(sig[course]?.requested || []), ...topics])] };
  wj(sp, sig);
  const qp = join(root, 'desk', 'queue.json');
  const q = existsSync(qp) ? JSON.parse(readFileSync(qp, 'utf8')) : { jobs: [] };
  for (const t of topics) {
    const row = q.jobs.find((j) => j.id === `lesson-${t}`);
    if (row && row.state === 'blocked' && rest.includes('--retry')) { row.state = 'queued'; console.log(`retry ${row.id}`); }
    else if (!row) { q.jobs.push({ id: `lesson-${t}`, kind: 'lesson', course, unit: null, topic: t, state: 'queued' }); console.log(`+ lesson-${t} (P1) · stub → drafted: the lesson`); }
  }
  wj(qp, q);
  console.log(`generate: ${topics.join(',')}`);
  process.exit(0);
}
if (cmd === 'worker' && rest.includes('--requested')) {
  const course = flag('course');
  const qp = join(root, 'desk', 'queue.json');
  const wp = join(root, 'desk', 'worker.json');
  const beat = (state, extra = {}) => wj(wp, { state, pid: process.pid, heartbeat: Date.now(), ...extra });
  const failOnce = join(root, 'desk', 'fake-fail-once');
  for (;;) {
    const q = JSON.parse(readFileSync(qp, 'utf8'));
    const row = q.jobs.find((j) => j.course === course && j.state === 'queued');
    if (!row || stopping) break;
    if (mode === 'worker-quota') { beat('paused', { until: Date.now() + 1800e3 }); console.log(`  ⏸ quota-out: the worker pauses until ${new Date(Date.now() + 1800e3).toISOString()}`); process.exit(4); }
    row.state = 'leased';
    wj(qp, q);
    beat('on');
    console.log(`▶ ${row.id} (P1, adhy-author, claude high)`);
    // With FAKE_GATE a lesson that will be written stays "being written" until the test releases it, so a test sees
    // every state it asserts however busy the machine is. Otherwise (and for the attempt lesson-fail-once fails) a job
    // takes FAKE_STEP_MS.
    const failing = mode === 'lesson-fail-once' && !existsSync(failOnce);
    if (gate && !failing) for (let i = 0; !existsSync(gate) && !stopping; i++) { await sleep(20); if (i % 10 === 0) beat('on'); }
    else for (let i = 0; i < 4; i++) { await sleep(step / 4); beat('on'); }
    if (gate && stopping) break;
    const q2 = JSON.parse(readFileSync(qp, 'utf8'));
    const r2 = q2.jobs.find((j) => j.id === row.id);
    if (failing) { wj(failOnce, { at: Date.now() }); r2.state = 'blocked'; wj(qp, q2); console.log(`  ✗ ${row.id}: gap after 3 attempts`); continue; }
    const p = join(root, 'atlas', 'topics', row.topic, 'topic.json');
    const stub = JSON.parse(readFileSync(p, 'utf8'));
    const from = JSON.parse(readFileSync(join(copyFrom, 'atlas', 'topics', process.env.FAKE_LESSON_FROM, 'topic.json'), 'utf8'));
    wj(p, { ...from, id: stub.id, title: stub.title, status: 'drafted' });
    r2.state = 'accepted';
    wj(qp, q2);
    console.log(`  ${row.id}: returned · in 2 + cache 100/50 · out 70 · 1 s`);
  }
  beat('off');
  console.log('worker · done');
  process.exit(0);
}
console.log(`fake adhy: unknown command ${cmd}`);
process.exit(1);
