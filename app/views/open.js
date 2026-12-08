// An open answer (a screen lesson's `open` turn, app/core/turn.js): the learner writes a few sentences; an authored
// pushback (an interviewer's follow-up), when there is one, asks for a short second answer; then the rubric and the
// model answer, and the learner ticks the points their answer meets. Never marked: it is a self-check. When the
// learner's tutor is running, "Ask the tutor to check" sends the answer and the rubric through the tutor bridge
// (POST /judge, the same check a "Try it" task uses) and shows a verdict per point and one follow-up question.
// The answer text is kept with the learner's place (rec.v), and a later screen can show it again (a carried block).
// rec: { v: { text, again, ticks }, s: idle · pushback · review, n (rewrites), tutor?: { verdicts, feedback, followup,
// provider, model } | { error } }. Styles: app/css/screen-lesson.css (.op-*).
import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { getState } from '../store.js';
import { tutorStatus, PROVIDERS } from '../core/tutor.js';
import { useTutorBridge, refreshTutor, judgeAnswer } from '../tutor-client.js';
import { Button, Textarea } from './kit.js';

const S = (b) => b?.spec || {};
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const VERDICT = { pass: 'Meets it', revise: 'Not yet', uncertain: 'Not sure' };
export const freshOpen = () => ({ v: { text: '', again: '', ticks: {} }, s: 'idle', n: 0 });

// A saved open answer as it can be shown now, or null. `ok`: the value has the right shape (validTurnValue).
export function cleanOpen(block, rec, ok) {
  if (!isObj(rec) || !['idle', 'pushback', 'review'].includes(rec.s) || !ok) return null;
  const s = S(block);
  const ids = new Set((s.rubric || []).map((r) => r.id));
  const v = { text: rec.v.text, again: rec.v.again || '', ticks: Object.fromEntries(Object.entries(rec.v.ticks || {}).filter(([k]) => ids.has(k))) };
  let st = rec.s;
  if (st !== 'idle' && !v.text.trim()) st = 'idle';
  if (st === 'pushback' && !s.pushback) st = 'review';
  if (st === 'review' && s.pushback && !v.again.trim()) st = 'pushback';
  const t = isObj(rec.tutor) && (Array.isArray(rec.tutor.verdicts) || typeof rec.tutor.error === 'string') ? rec.tutor : null;
  return { v, s: st, n: Number.isInteger(rec.n) && rec.n >= 0 ? rec.n : 0, ...(t && st === 'review' ? { tutor: t } : {}) };
}

// The answer as the tutor reads it: the first answer, and the second after the pushback.
const response = (block, v) => [v.text.trim(), S(block).pushback && v.again.trim() ? `Follow-up question: ${S(block).pushback.md}\nMy answer: ${v.again.trim()}` : null].filter(Boolean).join('\n\n');

// tutor: { packet } (the course, topic and screen the check is about) to offer "Ask the tutor to check" when the
// tutor is running, or null.
export function OpenTurn({ block, rec, onChange, lead = false, testid = 'turn', tutor = null }) {
  const r = cleanOpen(block, rec, isObj(rec?.v) && typeof rec.v.text === 'string') || freshOpen();
  const s = S(block);
  const ref = useRef();
  const seen = useRef(r.s);
  const [busy, setBusy] = useState(false);
  const { bridge, health } = useTutorBridge();
  useEffect(() => { if (tutor) refreshTutor(); }, []);
  const st = tutor ? tutorStatus({ bridge, health, settings: getState().settings, t: Date.now() }) : null;
  const set = (v) => onChange({ ...r, v: { ...r.v, ...v } });
  const submit = () => onChange({ ...r, s: s.pushback ? 'pushback' : 'review' });
  const rewrite = () => { const { tutor: _, ...rest } = r; onChange({ ...rest, s: 'idle', n: r.n + 1 }); };
  useEffect(() => {
    if (seen.current === r.s) return;
    seen.current = r.s;
    const el = ref.current;
    if (!el) return;
    const to = r.s === 'idle' ? el.querySelector('textarea') : r.s === 'pushback' ? el.querySelector('.op-pushback') : el.querySelector('.op-review');
    to?.focus({ preventScroll: true });
  }, [r.s]);

  const ask = async () => {
    if (!st?.live || busy) return;
    setBusy(true);
    try {
      const task = { format: 'written', question_md: block.prompt_md, model_md: [s.model_md, s.pushback?.model_md].filter(Boolean).join('\n\n'), rubric: (s.rubric || []).map((x) => ({ id: x.id, text: x.md })), followup: true };
      const j = await judgeAnswer({ provider: st.provider, model: st.model, effort: st.effort, packet: tutor.packet, task, response: response(block, r.v), round: r.n + 1 });
      onChange({ ...r, tutor: { verdicts: j.verdicts || [], feedback: j.feedback || '', followup: j.followup || '', provider: j.provider || st.provider, model: j.model || null } });
    } catch (e) {
      onChange({ ...r, tutor: { error: e.code === 'quota' ? 'Your AI tutor has reached its usage limit. Check your answer against the points yourself.' : 'The tutor could not check it just now. Check your answer against the points yourself.' } });
    } finally { setBusy(false); }
  };

  const lines = s.lines || 5;
  const mine = html`<div class="op-mine" data-testid="open-mine"><p class="fl-label">Your answer</p><p class="op-mine-text">${r.v.text}</p>
    ${s.pushback && r.s === 'review' && r.v.again.trim() && html`<p class="fl-label">Your answer to the follow-up</p><p class="op-mine-text">${r.v.again}</p>`}</div>`;
  const verdictOf = (id) => r.tutor?.verdicts?.find((x) => x.criterion === id) || null;
  const ticked = (s.rubric || []).filter((x) => r.v.ticks[x.id]).length;

  return html`<section class=${cx('fl-turn op', `op-s-${r.s}`)} ref=${ref} data-testid=${testid} data-form="open" data-state=${r.s} data-turn=${block.id} aria-label="Your turn: write it">
    <p class="fl-kicker"><${Icon} name="pen" size=${13} /> Your turn · write it, then check it yourself</p>
    <${Md} src=${block.prompt_md} class="fl-prompt" />
    ${r.s === 'idle' ? html`
      <${Textarea} class="op-text" rows=${lines} data-testid="open-text" aria-label="Your answer" placeholder="A few sentences in your own words" value=${r.v.text} onInput=${(e) => set({ text: e.target.value })} />
      <div class="fl-actions">
        <${Button} variant=${lead ? 'primary' : 'secondary'} disabled=${!r.v.text.trim()} data-testid="open-submit" onClick=${submit}>${s.pushback ? 'Submit' : 'Submit and compare'}</${Button}>
        ${!r.v.text.trim() && html`<span class="small muted fl-hint">Write your answer first. Nobody marks it.</span>`}
      </div>` : mine}
    ${r.s === 'pushback' && html`<div class="op-pushback" tabindex="-1" data-testid="open-pushback">
      <p class="op-pb-head"><${Icon} name="doubt" size=${15} /> <span>The interviewer asks</span></p>
      <${Md} src=${s.pushback.md} class="op-pb-md" />
      <${Textarea} class="op-text" rows=${3} data-testid="open-again" aria-label="Your answer to the follow-up" placeholder="A sentence or two" value=${r.v.again} onInput=${(e) => set({ again: e.target.value })} />
      <div class="fl-actions"><${Button} variant=${lead ? 'primary' : 'secondary'} disabled=${!r.v.again.trim()} data-testid="open-again-submit" onClick=${() => onChange({ ...r, s: 'review' })}>Submit and compare</${Button}></div>
    </div>`}
    ${r.s === 'review' && html`<div class="op-review" tabindex="-1" data-testid="open-review">
      <fieldset class="op-rubric"><legend class="fl-label">Tick what your answer does</legend>
        ${(s.rubric || []).map((x) => {
          const v = verdictOf(x.id);
          return html`<label class=${cx('op-point', r.v.ticks[x.id] && 'on')} key=${x.id} data-point=${x.id}>
            <input type="checkbox" checked=${!!r.v.ticks[x.id]} data-testid="open-tick" onChange=${(e) => set({ ticks: { ...r.v.ticks, [x.id]: e.target.checked } })} />
            <span class="op-point-md"><${Md} src=${x.md} inline /></span>
            ${v && html`<span class=${cx('op-verdict', v.verdict)} data-testid="open-verdict">${VERDICT[v.verdict] || v.verdict}</span>`}
          </label>`;
        })}
        <p class="small muted op-count" data-testid="open-count">${ticked} of ${(s.rubric || []).length} ticked</p>
      </fieldset>
      <div class="op-model" data-testid="open-model"><p class="fl-label">A model answer</p><${Md} src=${s.model_md} />
        ${s.pushback?.model_md && html`<p class="fl-label">And to the follow-up</p><${Md} src=${s.pushback.model_md} />`}</div>
      ${r.tutor && !r.tutor.error && html`<div class="op-tutor" data-testid="open-tutor">
        <p class="op-tutor-by small muted">Tutor check · ${PROVIDERS[r.tutor.provider]?.label || r.tutor.provider}${r.tutor.model ? ` ${r.tutor.model}` : ''}. It can be wrong, and it never counts toward your progress.</p>
        ${r.tutor.feedback && html`<p class="op-tutor-fb" data-testid="open-tutor-feedback">${r.tutor.feedback}</p>`}
        ${r.tutor.followup && html`<p class="op-tutor-q" data-testid="open-tutor-followup"><${Icon} name="doubt" size=${14} /> <span><b>Think about next:</b> ${r.tutor.followup}</span></p>`}
      </div>`}
      ${r.tutor?.error && html`<p class="small muted" data-testid="open-tutor-error">${r.tutor.error}</p>`}
      <div class="fl-actions">
        ${st?.live && !r.tutor && html`<${Button} variant="secondary" icon="spark" disabled=${busy} data-testid="open-ask-tutor" onClick=${ask}>${busy ? 'Checking…' : 'Ask the tutor to check'}</${Button}>`}
        <${Button} variant="ghost" icon="undo" data-testid="open-rewrite" onClick=${rewrite}>Rewrite my answer</${Button}>
      </div>
    </div>`}
  </section>`;
}
