// The end of a unit, sat lesson by lesson: each lesson's name above its part, its questions, then what the learner
// writes. No clock, no hand-in by itself; leaving and coming back keeps everything. The writing is tried against every
// check when the part is handed in, and a task written but never run is named first.
import { html, useState, useEffect, useRef, cx } from '../lib.js';
import { useStore, getDraft, setDraft, now } from '../store.js';
import { isAnswered, emptyResponse } from '../core/items.js';
import { stepCopy } from '../core/next.js';
import { ItemBody } from './items.js';
import { CodeTask, checkCode } from './codetask.js';
import { Modal } from './ui.js';
import { setCtx } from './tutor.js';
import { RunnerHead } from './runner.js';
import { Button } from './kit.js';
import { submitPart, FlagModal } from './test.js';

export const written = (item, value) => typeof value === 'string' && value.trim() !== '' && value.trim() !== String(item.code).trim();

export function UnitRunner({ p, partNo, lookup, model }) {
  const { content } = useStore();
  const part = p.parts[partNo];
  const key = `paper:${p.attempt}:${partNo}`;
  const saved = getDraft(key) || {};
  const items = part.items.map((id) => lookup[id]).filter(Boolean);
  const [answers, setAnswers] = useState(saved.answers || {});
  const [meta, setMeta] = useState(saved.meta || {});
  const [cur, setCur] = useState(Math.min(saved.cur || 0, items.length - 1));
  const [flag, setFlag] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const enter = useRef(now());
  const it = items[cur];
  useEffect(() => { setDraft(key, { answers, meta, cur }); }, [answers, meta, cur]);
  useEffect(() => { setCtx({ topic: null, section: 'Test', beat: null, beatTitle: '', item: null, check: true }); }, []);
  const stamp = (i) => { const id = it?.id; const ms = now() - enter.current; enter.current = now(); if (id) setMeta((m) => ({ ...m, [id]: { ...(m[id] || {}), ms: (m[id]?.ms || 0) + ms, visited: true } })); setCur(i); window.scrollTo?.(0, 0); };
  const setAns = (id, v) => { setAnswers((a) => ({ ...a, [id]: v })); setMeta((m) => ({ ...m, [id]: { ...(m[id] || {}), changes: (m[id]?.changes || 0) + 1 } })); };
  const onCode = (id) => (rec) => setMeta((m) => ({ ...m, [id]: { ...(m[id] || {}), code: rec } }));
  const done = (x) => (x.class === 'code' ? written(x, answers[x.id]) : isAnswered(x, answers[x.id]));
  const unrun = items.filter((x) => x.class === 'code' && written(x, answers[x.id]) && meta[x.id]?.code?.ran !== answers[x.id]);
  const answeredN = items.filter(done).length;
  const last = cur >= items.length - 1;
  const laterParts = p.manifest.topics.length > p.parts.reduce((a, x) => a + x.topics.length, 0);
  const submit = () => (answeredN < items.length || unrun.length ? setConfirm(true) : handIn());
  const handIn = async () => {
    setConfirm(false); setBusy(true); setProblem(null);
    const records = {};
    for (const x of items.filter((y) => y.class === 'code' && written(y, answers[y.id]))) {
      const kept = meta[x.id]?.code;
      const c = kept?.ran === answers[x.id] && kept.checks ? kept : await checkCode(x, answers[x.id]);
      if (c.unavailable) { setBusy(false); setProblem('Python could not start, so your code can’t be tried yet. Nothing is lost: hand it in again in a moment.'); return; }
      records[x.id] = { correct: !!c.correct, checks: c.checks, error: c.error || null };
    }
    const m = { ...meta, [it.id]: { ...(meta[it.id] || {}), ms: (meta[it.id]?.ms || 0) + (now() - enter.current) } };
    submitPart(p, partNo, part, lookup, answers, m, { code: records });
    location.hash = `#/analysis/${p.attempt}`;
  };
  // where the learner is: which lesson of the paper, and which question of it
  const lessonNo = p.manifest.topics.findIndex((t) => t.id === it.topic);
  const entry = p.manifest.topics[lessonNo];
  const mine = items.filter((x) => x.topic === it.topic);
  const qs = mine.filter((x) => x.class !== 'code');
  const where = it.class === 'code' ? 'Now write it' : `Question ${qs.indexOf(it) + 1} of ${qs.length}`;
  // the bar counts lessons, not questions: a paper of one lesson counts what there is to do
  const many = p.manifest.topics.length > 1;
  const kind = p.kind === 'lab-check' ? 'Second try' : stepCopy({ kind: 'paper', ob: { kind: p.kind, unit: p.meta?.unit } }, model).title;
  return html`<div class=${cx('page runner-page test-page unit-page', it.class === 'code' && 'is-code')} data-testid="test-runner">
    <${RunnerHead} title=${kind} step=${many ? lessonNo + 1 : cur + 1} total=${many ? p.manifest.topics.length : items.length} noun=${many ? 'Lesson' : ''} label="Save and leave" />
    ${cur === 0 && html`<p class="test-note small muted" data-testid="test-note">No hints here, and no clock. Stop whenever you like: what you’ve done is kept.</p>`}
    <header class="part-lesson" data-testid="part-lesson">
      <h2 class="display">${model.info[it.topic]?.title}${entry?.extra ? html` <span class="small muted">(extra)</span>` : ''}</h2>
      <p class="small muted">${where}</p>
    </header>
    <article class="runner-card" data-testid="runner-card">
      <div class=${cx('q', 'item-card', 'bare', 'embedded', `k-${it.kind}`)} data-item=${it.id} data-kind=${it.kind}>
        ${it.class === 'code' ? html`<${CodeTask} key=${it.id} item=${it} exam=${{ gentle: true, value: typeof answers[it.id] === 'string' ? answers[it.id] : '', onChange: (v) => setAns(it.id, v), onResult: onCode(it.id) }} />`
          : html`<${ItemBody} key=${it.id} item=${it} profiles=${content.courses.profiles} value=${answers[it.id] ?? emptyResponse(it)} set=${(v) => setAns(it.id, v)} seed=${p.attempt} labelCtx=${{ paperKind: p.kind, ctx: 'paper' }} />`}
      </div>
      <footer class="rc-foot">
        <${Button} variant="ghost" disabled=${cur === 0 || busy} onClick=${() => stamp(cur - 1)}>Back</${Button}>
        <span class="grow"></span>
        ${last ? html`<${Button} variant="primary" data-testid="submit-test" disabled=${busy} onClick=${submit}>${busy ? 'Trying your code…' : laterParts ? 'Hand in this part' : 'Hand in'}</${Button}>` : html`<${Button} variant="primary" data-testid="test-next" onClick=${() => stamp(cur + 1)}>Next</${Button}>`}
      </footer>
      ${problem && html`<p class="bad-text small" role="alert">${problem}</p>`}
    </article>
    <${Button} class="fab flag-fab" data-testid="flag-fab" aria-label="Flag question" icon="shield" iconSize=${18} onClick=${() => setFlag(true)}><span>Flag question</span></${Button}>
    ${flag && html`<${FlagModal} attempt=${p.attempt} item=${it.id} n=${cur + 1} onClose=${() => setFlag(false)} />`}
    ${confirm && html`<${Modal} title="Hand it in now?" onClose=${() => setConfirm(false)}>
      ${unrun.length > 0 && html`<div data-testid="unrun-note">${unrun.map((x) => html`<p key=${x.id}>You wrote the task for <b>${model.info[x.topic]?.title}</b> but never ran it. A run may show something to mend. <${Button} variant="link" onClick=${() => { setConfirm(false); stamp(items.indexOf(x)); }}>Go to it</${Button}></p>`)}</div>`}
      ${answeredN < items.length && html`<p>${answeredN} of ${items.length} answered. What you leave blank counts as not answered, and comes back another time.</p>`}
      <div class="btn-row"><${Button} variant="primary" data-testid="confirm-submit" onClick=${handIn}>Hand it in</${Button}><${Button} variant="ghost" onClick=${() => setConfirm(false)}>Keep going</${Button}></div></${Modal}>`}
  </div>`;
}
