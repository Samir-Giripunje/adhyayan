import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, symlinkSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { CODE, fakeEnv } from './desk-fixture.js';
import { readAttachment, normalisePaper, importPapers } from '../../tools/papers.mjs';
import { claudeArgs } from '../../tools/agent.mjs';
import { jargonHits } from '../../app/core/jargon.js';
import { CONTENT } from '../content.mjs';

const run = promisify(execFile);
const SD = 'system-design';
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const ADHY = join(CODE, 'tools', 'adhy.mjs');
const FIX = join(CODE, 'tests', 'fixtures', 'papers');
const hasPdf = (() => { try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })();

const HTML = `<!doctype html><html><head><title>Free practice set</title><script>var x=1</script></head><body><nav>Home · Courses</nav>
<main><h1>System design practice questions</h1><p>Updated 2026.</p>
<h2>Question 1</h2><p>Which part of a URL does DNS resolve to an IP address?</p><ul><li>The path</li><li>The hostname</li><li>The query</li></ul><p>Show me the answer!</p><p>Correct Answer: 2. DNS maps the hostname to an address.</p>
<h2>Question 2</h2><p>How many bits are in an IPv4 address?</p><ul><li>16</li><li>32</li><li>64</li></ul><p>Correct Answer: 2</p>
<h2>Question 3</h2><p>How many bits are in an IPv4 address?</p><ul><li>16</li><li>32</li><li>64</li></ul></main><footer>© Example</footer></body></html>`;

function sdRoot() {
  const root = mkdtempSync(join(tmpdir(), 'adhy-papers-'));
  symlinkSync(join(CODE, 'framework'), join(root, 'framework'));
  cpSync(join(CONTENT, 'courses', SD), join(root, 'courses', SD), { recursive: true });
  writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: [SD] }));
  for (const t of Object.keys(rj(join(CONTENT, 'courses', SD, 'course.json')).placements)) cpSync(join(CONTENT, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
  return root;
}

function site() {
  const pdf = readFileSync(join(FIX, 'sample-paper.pdf'));
  const server = createServer((req, res) => {
    if (req.url === '/practice.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(HTML); }
    if (req.url === '/sample.pdf') { res.writeHead(200, { 'content-type': 'application/pdf' }); return res.end(pdf); }
    res.writeHead(404); res.end('');
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

test('reading attachments: a PDF link, a web page and the learner’s own files become text; images go to the model; the source is recorded with its policy', { skip: !hasPdf && 'pdftotext is not installed' }, async () => {
  const { server, base } = await site();
  try {
    const page = await readAttachment({ url: `${base}/practice.html` }, { today: '2026-11-18' });
    assert.ok(page.ok);
    assert.match(page.text, /Which part of a URL does DNS resolve/);
    assert.doesNotMatch(page.text, /var x=1|Home · Courses|© Example/, 'scripts, navigation and footers are dropped');
    assert.deepEqual([page.source.kind, page.source.url, page.source.publisher], ['public', `${base}/practice.html`, '127.0.0.1']);
    const pdf = await readAttachment({ url: `${base}/sample.pdf` }, { today: '2026-11-18' });
    assert.match(pdf.text, /How many bits are in an IPv6 address\?/);
    assert.match(pdf.source.sha256, /^[a-f0-9]{64}$/);
    const own = await readAttachment({ name: 'sample-paper.pdf', path: join(FIX, 'sample-paper.pdf'), type: 'application/pdf' }, { today: '2026-11-18' });
    assert.deepEqual([own.source.kind, own.source.file, own.source.url], ['own-file', 'sample-paper.pdf', undefined]);
    const img = await readAttachment({ name: 'photo.png', path: join(FIX, 'photo.png'), type: 'image/png' }, { today: '2026-11-18' });
    assert.equal(img.image, join(FIX, 'photo.png'));
    assert.equal((await readAttachment({ url: `${base}/missing` }, { today: '2026-11-18' })).ok, false);
    const args = claudeArgs({ schema: {}, image: '/tmp/x/photo.png' });
    assert.equal(args[args.indexOf('--tools') + 1], 'Read');
    assert.deepEqual(args.slice(args.indexOf('--add-dir'), args.indexOf('--add-dir') + 2), ['--add-dir', '/tmp/x']);
    assert.equal(claudeArgs({ schema: {} })[claudeArgs({ schema: {} }).indexOf('--tools') + 1], '', 'no tools unless an image needs reading');
  } finally { server.close(); }
});

test('normalising a paper: letters and numbers become option ids, the key maps to them, unknown lessons are dropped and so is a question left with none', () => {
  const known = new Set(['sd-dns', 'sd-ip-addresses']);
  const qs = normalisePaper({ questions: [
    { n: 1, kind: 'single', stem_md: 'Q one?', options: [{ id: '1', md: 'x' }, { id: '2', md: 'y' }, { id: '3', md: 'z' }], answer: ['2'], explain_md: 'Because y.', topics: ['sd-dns', 'nope'], level: 9 },
    { n: 2, kind: 'single', stem_md: 'Q two?', options: [{ id: 'A', md: 'x' }, { id: 'B', md: 'y' }], answer: ['A', 'B'], explain_md: null, topics: ['sd-ip-addresses'], level: 2 },
    { n: 3, kind: 'single', stem_md: 'Q three?', options: [{ id: 'a', md: 'x' }, { id: 'b', md: 'y' }], answer: [], explain_md: null, topics: ['nowhere'], level: 2 },
  ] }, {}, { known, kcsOf: (t) => [`kc-${t}`], setId: 'p1' });
  assert.deepEqual(qs.map((q) => [q.id, q.kind, q.options.filter((o) => o.correct).map((o) => o.id), q.topics, q.level, q.key_from]), [['p1-q1', 'single', ['b'], ['sd-dns'], 5, 'source'], ['p1-q2', 'multi', ['a', 'b'], ['sd-ip-addresses'], 2, 'source']]);
  assert.deepEqual(qs[0].kcs, ['kc-sd-dns']);
});

const op = (o) => ({ topic: null, after: null, title: null, date: null, size: null, kind: null, format: null, kcs: [], introduces: [], uses: [], ideas: [], activity: null, anchor: null, scope: [], instruction: null, why: 'You asked for it.', ...o });
const Q = (n, stem, opts, answer, topics, explain = null) => ({ n, kind: 'single', stem_md: stem, options: opts.map((md, i) => ({ id: 'ABCD'[i], md })), answer, explain_md: explain, topics, level: 2 });

test('paper import through Change this course: questions are extracted, mapped, de-duplicated and checked by a blind solve; the preview says what is added; Apply stores the bank', { skip: !hasPdf && 'pdftotext is not installed' }, async () => {
  const root = sdRoot();
  const { server, base } = await site();
  try {
    const route = rj(join(root, 'courses', SD, 'course.json')).committed_route.topics;
    const [ip, dns] = [route[0], route[1]];
    const page = `${base}/practice.html`, pdf = `${base}/sample.pdf`;
    const script = {
      extract: { bySource: {
        [page]: { title: 'System design practice questions', publisher: 'Example Practice', year: 2026, kind: 'set', questions: [
          Q(1, 'Which part of a URL does DNS resolve to an IP address?', ['The path', 'The hostname', 'The query'], ['B'], [dns], 'DNS maps the hostname to an address.'),
          Q(2, 'How many bits are in an IPv4 address?', ['16', '32', '64'], ['B'], [ip]),
          Q(3, 'How many bits are in an IPv4 address?', ['16', '32', '64'], ['B'], [ip]),
          Q(4, 'A question about a lesson this course does not have', ['a', 'b'], ['A'], ['sd-not-here']),
        ] },
        [pdf]: { title: 'Sample exam questions', publisher: 'Example Board', year: null, kind: 'paper', questions: [
          Q(1, 'How many bits are in an IPv6 address?', ['32', '64', '128'], ['C'], [ip], 'IPv6 addresses are 128 bits.'),
          Q(2, 'Which record maps a name to an IPv4 address?', ['A', 'MX', 'TXT'], [], [dns]),
          Q(3, 'How many bits are in an IPv4 address??', ['16', '32', '64'], ['B'], [ip]),
        ] },
        'my-notes.txt': { title: 'My notes quiz', publisher: null, year: null, kind: 'set', questions: [Q(1, 'What does a resolver cache?', ['Answers it already looked up', 'Every website'], ['A'], [dns])] },
      } },
      solve: { answers: [
        { item: 'system-design-practice-questions-q1', response: ['b'], confidence: 'sure', note: '' },
        { item: 'system-design-practice-questions-q2', response: ['a'], confidence: 'think', note: 'I misread it' },
        { item: 'sample-exam-questions-q1', response: ['c'], confidence: 'sure', note: '' },
        { item: 'sample-exam-questions-q2', response: ['a'], confidence: 'sure', note: '' },
        { item: 'my-notes-quiz-q1', response: ['a'], confidence: 'sure', note: '' },
      ] },
      plan: { reply: 'I’ll add your papers as a final section.', cannot: [], ops: [op({ op: 'add_activity', anchor: 'end', kind: 'question-bank', title: 'Previous year questions and sample papers' })] },
    };
    const file = join(root, 'script.json');
    writeFileSync(file, JSON.stringify(script));
    writeFileSync(join(root, 'notes.txt'), '1. What does a resolver cache? (a) Answers it already looked up (b) Every website. Answer: a');
    const req = join(root, 'req.json');
    writeFileSync(req, JSON.stringify({ text: `Add these as previous year questions at the end: ${page} and ${pdf}`, files: [{ name: 'my-notes.txt', type: 'text/plain', bytes: 10, sha256: 'a'.repeat(64), path: join(root, 'notes.txt') }], links: [page, pdf] }));
    const env = fakeEnv(root, { ADHY_TODAY: '2026-11-18', FAKE_ARCHITECT: file });
    const { stdout } = await run(process.execPath, [ADHY, 'change', 'propose', '--course', SD, '--request', req], { env, cwd: root });
    assert.match(stdout, /checking the answers with a blind solve/);
    const rec = rj(join(root, 'courses', SD, 'changes', '1.json'));
    const bank = rec.sections[0];
    assert.equal(bank.kind, 'question-bank');
    assert.equal(bank.status, 'ready');
    assert.deepEqual(bank.sets.map((s) => [s.id, s.kind, s.questions.length, s.source.kind]), [['my-notes-quiz', 'set', 1, 'own-file'], ['system-design-practice-questions', 'set', 2, 'public'], ['sample-exam-questions', 'paper', 2, 'public']]);
    const [own, web, board] = bank.sets;
    assert.deepEqual([web.source.url, web.source.publisher, web.source.year], [page, 'Example Practice', 2026], 'public questions keep their link and attribution');
    assert.deepEqual(web.dropped, [3], 'the repeated question is dropped');
    assert.deepEqual(board.dropped, [3], 'a near-duplicate across papers is dropped too');
    assert.equal(own.source.file, 'my-notes.txt');
    const q = Object.fromEntries(bank.questions.map((x) => [x.id, x]));
    assert.deepEqual(q['system-design-practice-questions-q2'].check, { solved: ['a'], agree: false, confidence: 'think', note: 'I misread it' }, 'a key the blind solve disagrees with is flagged');
    assert.equal(q['sample-exam-questions-q2'].key_from, 'check', 'a question with no key in the source takes the checked answer');
    assert.deepEqual(q['sample-exam-questions-q2'].options.filter((o) => o.correct).map((o) => o.id), ['a']);
    assert.ok(!bank.questions.some((x) => x.topics.includes('sd-not-here')));
    const lines = rec.preview.lines.map((l) => l.text);
    assert.deepEqual(lines, ['Adds a section at the end: “Previous year questions and sample papers”, with 3 papers and 5 questions.', '1 answer differs from our own check. It is marked so you can look at it.']);
    assert.deepEqual(jargonHits([rec.reply, ...lines, ...rec.cannot].join('\n')), []);
    await run(process.execPath, [ADHY, 'change', 'apply', '--course', SD, '--id', '1'], { env, cwd: root });
    const stored = rj(join(root, 'courses', SD, 'sections', `${bank.id}.json`));
    assert.equal(stored.questions.length, 5);
    assert.deepEqual(rj(join(root, 'courses', 'index.json')).sections[SD], [bank.id]);
    const { stdout: val } = await run(process.execPath, [ADHY, 'validate', '--course', SD, '--phase', 'S'], { env, cwd: root });
    assert.doesNotMatch(val, /✗ section/);

    const more = { ...script, extract: { bySource: { [pdf]: { ...script.extract.bySource[pdf], title: 'Sample exam questions' } } }, plan: { reply: 'Adding it.', cannot: [], ops: [] } };
    writeFileSync(file, JSON.stringify(more));
    writeFileSync(req, JSON.stringify({ text: `one more: ${pdf}`, files: [], links: [pdf] }));
    await run(process.execPath, [ADHY, 'change', 'propose', '--course', SD, '--request', req], { env, cwd: root });
    const again = rj(join(root, 'courses', SD, 'changes', '2.json'));
    assert.equal(again.status, 'empty', 'the same paper again adds nothing');
    assert.ok(again.cannot.some((x) => /already in your papers/.test(x)));
  } finally { server.close(); }
});
