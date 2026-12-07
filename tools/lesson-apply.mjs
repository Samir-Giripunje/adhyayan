#!/usr/bin/env node
// Apply a lesson written outside the job queue (by hand, or by an agent in a chat) to one topic, through the same
// deterministic gates a lesson job runs: the flow format, G6 text diagrams, G0 schema and references, G4 revision
// (a rewrite must change the lesson), every G1 row, and G6 for widgets and typed diagrams. No model rounds and no
// network: the novice and critic rounds run later, in the queue, as for any drafted lesson.
//
//   node tools/lesson-apply.mjs --atlas <dir containing topics/> --topic <id> --from <author-output.json> [--dry]
//
// <author-output.json> is what the author skill returns in mode lesson: { "topic": { hook, answer, flow, … } } (a
// bare topic object is accepted too). On success it writes <atlas>/topics/<id>/topic.json and nothing else: status
// drafted, the version bumped when the topic already had a lesson, provenance noting a manual rewrite. --dry checks
// and prints without writing. Exit code 0 only on success (1: a gate failed, 2: bad arguments or files).
//
// When <atlas> sits next to a courses/ folder (a content root, or the courses repo's atlas/), the course that places
// the topic gives the running-example check and the later-terms check of the diagram gate their context.
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const USAGE = 'usage: node tools/lesson-apply.mjs --atlas <dir containing topics/> --topic <id> --from <author-output.json> [--dry]';

function args(argv) {
  const out = { dry: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry') out.dry = true;
    else if (['--atlas', '--topic', '--from'].includes(a)) out[a.slice(2)] = argv[++i];
    else if (a === '--help' || a === '-h') out.help = true;
    else throw new Error(`unknown argument ${a}`);
  }
  return out;
}

const fail = (msg, code = 2) => { console.error(msg); process.exit(code); };
const readJsonFile = (p, what) => {
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { return fail(`${what} ${p} is not readable JSON (${e.message})`); }
};

let opt;
try { opt = args(process.argv.slice(2)); } catch (e) { fail(`${e.message}\n${USAGE}`); }
if (opt.help) { console.log(USAGE); process.exit(0); }
if (!opt.atlas || !opt.topic || !opt.from) fail(USAGE);
if (!/^[a-z0-9][a-z0-9-]*$/.test(opt.topic)) fail(`--topic ${opt.topic} is not a topic id`);
const atlas = resolve(opt.atlas);
const file = join(atlas, 'topics', opt.topic, 'topic.json');
if (!existsSync(join(atlas, 'topics'))) fail(`${atlas} has no topics/ folder (pass the atlas folder, e.g. <content>/atlas)`);
if (!existsSync(file)) fail(`no topic ${opt.topic}: ${file} does not exist`);
if (!existsSync(resolve(opt.from))) fail(`--from ${opt.from} does not exist`);

// The content root is the atlas folder's parent: every reader below (course, unit, later topics) looks there.
process.env.ADHY_ROOT = dirname(atlas);
const { writeJson, readJson } = await import('./node.mjs');
const { lessonGates } = await import('./referee.mjs');
const { lessonCtx, courseOf } = await import('./inputs.mjs');
const { focusErrors } = await import('../app/core/referee.js');

const cur = readJsonFile(file, 'the topic');
const raw = readJsonFile(resolve(opt.from), 'the author output');
const out = raw && typeof raw === 'object' && raw.topic && typeof raw.topic === 'object' ? raw.topic : raw;
const existed = cur.status !== 'stub';
const items = existed && existsSync(join(atlas, 'topics', opt.topic, 'items.json')) ? readJson(join(atlas, 'topics', opt.topic, 'items.json')) : [];
const course = basename(atlas) === 'atlas' ? courseOf(opt.topic) : null;
const ctx = lessonCtx(opt.topic, course || undefined);
const today = new Date().toISOString().slice(0, 10);
const provenance = { origin: 'static', job: 'manual', note: `manual rewrite applied with tools/lesson-apply.mjs from ${basename(opt.from)} on ${today}` };

const r = lessonGates(cur, out, { job: 'manual', ctx, items, provenance });
const merged = r.merged;
// schema notes as the worker reports them: the real error, not the oneOf noise
const failures = [...focusErrors(r.failures.filter((f) => f.startsWith('G0 schema ')).map((f) => f.slice(10))).map((f) => `G0 schema ${f}`), ...r.failures.filter((f) => !f.startsWith('G0 schema '))];
console.log(`lesson-apply · ${opt.topic} · ${existed ? `rewrite of version ${cur.version || 1} (${cur.status})` : 'new lesson from the stub'}${course ? ` · course ${course}` : ' · no course found: running-example and later-term checks skipped'}`);
if (failures.length) {
  for (const f of failures) console.log(`  ✗ ${f}`);
  console.log(`${failures.length} gate failure(s); nothing written.`);
  process.exit(1);
}
const topic = { ...merged, version: existed ? (cur.version || 1) + 1 : cur.version || 1 };
const blocks = topic.parts.flatMap((p) => p.beats.flatMap((b) => b.blocks)).length;
if (opt.dry) {
  console.log(`  ✓ every gate passes (${topic.flow.length} steps, ${blocks} blocks); --dry: nothing written`);
  process.exit(0);
}
writeJson(file, topic);
console.log(`  ✓ every gate passes; wrote ${file} (drafted, version ${topic.version}, ${topic.flow.length} steps, ${blocks} blocks)`);
