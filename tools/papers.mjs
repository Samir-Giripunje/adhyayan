import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { htmlToMarkdown, looksHtml } from '../app/core/scout.js';
import { dedupe, compareSolve, paperMinutes } from '../app/core/sections.js';
import { slug } from '../app/core/util.js';

const MAX_TEXT = 80000;
const IMAGE = /\.(png|jpe?g|gif|webp|heic|bmp|tiff?)$/i;
const nullable = (t) => ({ type: [t, 'null'] });
export const EXTRACT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['title', 'publisher', 'year', 'kind', 'questions'],
  properties: {
    title: { type: 'string' }, publisher: nullable('string'), year: nullable('integer'), kind: { type: 'string', enum: ['paper', 'set', 'interview'] },
    questions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', 'kind', 'stem_md', 'options', 'answer', 'explain_md', 'topics', 'level'], properties: {
      n: { type: 'integer' }, kind: { type: 'string', enum: ['single', 'multi'] }, stem_md: { type: 'string' },
      options: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'md'], properties: { id: { type: 'string' }, md: { type: 'string' } } } },
      answer: { type: 'array', items: { type: 'string' } }, explain_md: nullable('string'), topics: { type: 'array', items: { type: 'string' } }, level: { type: 'integer' },
    } } },
  },
};
export const SOLVE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['answers'],
  properties: { answers: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['item', 'response', 'confidence', 'note'], properties: { item: { type: 'string' }, response: { type: 'array', items: { type: 'string' } }, confidence: { type: 'string', enum: ['sure', 'think', 'guess'] }, note: { type: 'string' } } } } },
};

const ajv = new Ajv2020({ allErrors: true, strict: false });
const checkExtract = ajv.compile(EXTRACT_SCHEMA);
const checkSolve = ajv.compile(SOLVE_SCHEMA);
export const extractErrors = (out) => (checkExtract(out) ? [] : checkExtract.errors.map((e) => `${e.instancePath || '/'} ${e.message}`));
export const solveErrors = (out) => (checkSolve(out) ? [] : checkSolve.errors.map((e) => `${e.instancePath || '/'} ${e.message}`));

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

export function pdfText(buf) {
  const dir = mkdtempSync(join(tmpdir(), 'adhy-pdf-'));
  try {
    writeFileSync(join(dir, 'in.pdf'), buf);
    return execFileSync('pdftotext', ['-layout', join(dir, 'in.pdf'), '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  } catch { return null; } finally { rmSync(dir, { recursive: true, force: true }); }
}

export async function fetchBytes(url) {
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (adhyayan paper import)' }, signal: AbortSignal.timeout(30000), redirect: 'follow' });
    return { ok: r.ok, status: r.status, type: r.headers.get('content-type') || '', buf: Buffer.from(await r.arrayBuffer()) };
  } catch (e) { return { ok: false, status: String(e.message || e).slice(0, 80), type: '', buf: Buffer.alloc(0) }; }
}

export async function readAttachment(att, { fetch: get = fetchBytes, today } = {}) {
  if (att.url) {
    const r = await get(att.url);
    if (!r.ok) return { ok: false, name: att.url, reason: `could not open the link (${r.status})` };
    const pdf = /pdf/i.test(r.type) || /\.pdf(\?|$)/i.test(att.url) || r.buf.subarray(0, 5).toString() === '%PDF-';
    const raw = pdf ? pdfText(r.buf) : r.buf.toString('utf8');
    const text = pdf ? raw : looksHtml(raw) || /html/i.test(r.type) ? htmlToMarkdown(raw) : raw;
    if (!text?.trim()) return { ok: false, name: att.url, reason: 'no readable text at that link' };
    const host = new URL(att.url).hostname.replace(/^www\./, '');
    return { ok: true, name: att.url, text: text.slice(0, MAX_TEXT), source: { title: basename(new URL(att.url).pathname) || host, publisher: host, url: att.url, kind: 'public', fetched: today, sha256: sha(r.buf) } };
  }
  const buf = readFileSync(att.path);
  const base = { title: att.name, file: att.name, kind: 'own-file', fetched: today, sha256: sha(buf) };
  if (IMAGE.test(att.name) || /^image\//.test(att.type || '')) return { ok: true, name: att.name, image: att.path, source: base };
  const pdf = /\.pdf$/i.test(att.name) || /pdf/.test(att.type || '') || buf.subarray(0, 5).toString() === '%PDF-';
  const raw = pdf ? pdfText(buf) : buf.toString('utf8');
  if (pdf && raw == null) return { ok: true, name: att.name, image: att.path, source: base };
  const text = !pdf && (looksHtml(raw) || /\.html?$/i.test(att.name)) ? htmlToMarkdown(raw) : raw;
  if (!text?.trim()) return { ok: false, name: att.name, reason: 'no readable text in the file' };
  return { ok: true, name: att.name, text: text.slice(0, MAX_TEXT), source: base };
}

export function normalisePaper(out, src, { known, kcsOf, setId }) {
  const letters = 'abcdefgh';
  const questions = [];
  for (const [i, q] of (out.questions || []).entries()) {
    const opts = (q.options || []).filter((o) => String(o.md || '').trim()).slice(0, 8);
    if (!String(q.stem_md || '').trim() || opts.length < 2) continue;
    const ids = Object.fromEntries(opts.map((o, k) => [String(o.id).toLowerCase(), letters[k]]));
    const answer = [...new Set((q.answer || []).map((a) => ids[String(a).toLowerCase()]).filter(Boolean))];
    const topics = [...new Set((q.topics || []).filter((t) => known.has(t)))].slice(0, 3);
    if (!topics.length) continue;
    const n = Number.isInteger(q.n) && q.n > 0 ? q.n : i + 1;
    questions.push({
      id: `${setId}-q${n}`, set: setId, n, kind: answer.length > 1 || q.kind === 'multi' ? 'multi' : 'single', stem_md: q.stem_md.trim(),
      options: opts.map((o, k) => ({ id: letters[k], md: String(o.md).trim(), ...(answer.includes(letters[k]) ? { correct: true } : {}) })),
      ...(q.explain_md && String(q.explain_md).trim() ? { explain_md: String(q.explain_md).trim() } : {}),
      topics, kcs: kcsOf(topics[0]), level: Math.max(1, Math.min(5, Math.round(q.level) || 2)), key_from: answer.length ? 'source' : 'check', check: { solved: [], agree: true },
    });
  }
  const seen = new Set();
  return questions.filter((q) => !seen.has(q.id) && seen.add(q.id));
}

export const asSolveItem = (q) => ({ id: q.id, kind: q.kind, prompt_md: q.stem_md, options: q.options.map((o) => ({ id: o.id, md: o.md })) });

export async function importPapers({ attachments, lessons, existing = null, agent, solver, today, log = () => {}, fetch: get = fetchBytes, kcsOf = () => [] }) {
  const known = new Set(lessons.map((l) => l.id));
  const read = await Promise.all(attachments.map((a) => readAttachment(a, { fetch: get, today })));
  const failed = read.filter((r) => !r.ok).map((r) => `“${r.name}”: ${r.reason}.`);
  const taken = new Set((existing?.sets || []).map((s) => s.id));
  const papers = [];
  await Promise.all(read.filter((r) => r.ok).map(async (r, i) => {
    const input = { source: { name: r.name, link: r.source.url || null, own_file: r.source.kind === 'own-file' }, lessons, ...(r.text ? { text: r.text } : { image: r.image }) };
    log(`  paper ${i + 1}: reading ${r.name}${r.text ? ` (${r.text.length} characters)` : ' (image)'}`);
    const out = await agent.run({ id: `extract-${sha(r.name).slice(0, 10)}`, skill: 'adhy-sections', mode: 'extract', input, schema: EXTRACT_SCHEMA, ...(r.image ? { image: r.image, note: `The source is the image file at ${r.image}: read it.` } : {}) });
    papers.push({ i, r, out });
  }));
  papers.sort((a, b) => a.i - b.i);
  const sets = [], questions = [], dropped = [];
  const prior = [...(existing?.questions || [])];
  for (const { r, out } of papers) {
    let id = slug(out.title || r.source.title || `paper-${sets.length + 1}`).slice(0, 40), k = 2;
    while (taken.has(id)) id = `${slug(out.title || 'paper').slice(0, 36)}-${k++}`;
    taken.add(id);
    const qs = normalisePaper(out, r.source, { known, kcsOf, setId: id });
    const d = dedupe(qs, [...prior, ...questions]);
    dropped.push(...d.dropped.map((x) => ({ set: id, n: x.q.n, of: x.of.id })));
    if (!d.kept.length) { failed.push(`“${r.name}”: no new questions${d.dropped.length ? ' (all were already in your papers)' : ''}.`); continue; }
    questions.push(...d.kept);
    const publisher = out.publisher || r.source.publisher;
    sets.push({
      id, title: (out.title || r.source.title).slice(0, 120), label: [publisher, out.year].filter(Boolean).join(' · ') || 'Your file', kind: out.kind || 'paper',
      minutes: paperMinutes(d.kept.length), questions: d.kept.map((q) => q.id),
      source: { ...r.source, title: (out.title || r.source.title).slice(0, 160), ...(r.source.kind === 'public' ? { publisher } : {}), ...(out.year ? { year: out.year } : {}) },
      ...(d.dropped.length ? { dropped: d.dropped.map((x) => x.q.n) } : {}),
    });
  }
  for (const set of sets) {
    const qs = questions.filter((q) => q.set === set.id);
    log(`  paper “${set.title}”: ${qs.length} question(s); checking the answers with a blind solve`);
    const out = await solver.run({ id: `solve-${set.id}`, skill: 'adhy-solver', mode: 'solve', input: { items: qs.map(asSolveItem) }, schema: SOLVE_SCHEMA, note: 'Give every `response` as an array of option ids, also for single-choice items (one id).' });
    const by = Object.fromEntries((out.answers || []).map((a) => [a.item, a]));
    for (const q of qs) {
      const a = by[q.id];
      if (q.key_from === 'check') {
        const pick = [].concat(a?.response || []).filter((x) => q.options.some((o) => o.id === x));
        q.options = q.options.map((o) => ({ ...o, ...(pick.includes(o.id) ? { correct: true } : {}) }));
        q.check = { solved: pick.sort(), agree: pick.length > 0, ...(a?.confidence ? { confidence: a.confidence } : {}), ...(a?.note ? { note: a.note } : {}) };
        if (pick.length > 1) q.kind = 'multi';
      } else q.check = compareSolve(q, a);
    }
  }
  const usable = questions.filter((q) => q.options.some((o) => o.correct));
  const unusable = questions.length - usable.length;
  for (const s of sets) s.questions = s.questions.filter((id) => usable.some((q) => q.id === id));
  return { sets: sets.filter((s) => s.questions.length), questions: usable, dropped, failed: [...failed, ...(unusable ? [`${unusable} question(s) had no answer we could confirm, so they were left out.`] : [])] };
}
