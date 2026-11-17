import { html, useState, useEffect, useRef, Md, cx, Icon, gradeRubric } from '../lib.js';
import { emit, useStore, getDraft, setDraft } from '../store.js';
import { XP } from '../core/rules.js';
import { Diff, Bar, pct } from './ui.js';
import { setCtx } from './tutor.js';

const TIERS = [
  ['screening', 'Screening', 'Recruiter or first call: definitions, said simply and correctly'],
  ['core', 'Core', 'Technical round: trade-offs and how you would actually do it'],
  ['deep', 'Deep dive', 'Senior round: internals, knobs and failure modes'],
  ['design', 'System design', 'Put it all together under real constraints'],
];

export function Interview({ topic }) {
  const { derived } = useStore();
  const qs = topic.interview.questions;
  const [open, setOpen] = useState(null);
  useEffect(() => setCtx({ section: 'Interview room', beat: null, beatTitle: '' }), []);
  const ready = qs.filter((q) => (derived.interview[q.id]?.best || 0) >= 0.7).length;
  return html`<div class="layer">
    <section class="layer-intro s-interview">
      <div class="layer-kicker">Layer 5 of 6 · Interview room</div>
      <h2 class="display">Say it like you'd say it in the room</h2>
      <${Md} src=${topic.interview.intro_md} />
      <div class="layer-stats"><span>${ready}/${qs.length} answered at ≥ 70% rubric coverage</span><${Bar} frac=${ready / qs.length} /></div>
    </section>
    ${TIERS.map(([tier, name, blurb]) => {
      const list = qs.filter((q) => q.tier === tier);
      if (!list.length) return null;
      return html`<section class="tier">
        <header class="tier-head"><h3>${name}</h3><span class="small muted">${blurb}</span></header>
        ${list.map((q) => html`<${IQ} key=${q.id} q=${q} topic=${topic} open=${open === q.id} onToggle=${() => setOpen(open === q.id ? null : q.id)} />`)}
      </section>`;
    })}
  </div>`;
}

function useTimer(active) {
  const [s, setS] = useState(0);
  useEffect(() => { if (!active) return; const t = setInterval(() => setS((x) => x + 1), 1000); return () => clearInterval(t); }, [active]);
  return [s, () => setS(0)];
}

function IQ({ q, topic, open, onToggle }) {
  const { derived } = useStore();
  const st = derived.interview[q.id];
  const key = `iv:${q.id}`;
  const [text, setText] = useState(() => getDraft(key) || '');
  const [res, setRes] = useState(null);
  const [tab, setTab] = useState('model');
  const [timing, setTiming] = useState(false);
  const [secs, resetTimer] = useTimer(timing);
  const [fuText, setFuText] = useState('');
  const [fuRes, setFuRes] = useState(null);
  const target = (q.est_minutes || 3) * 60;
  const check = () => {
    const r = gradeRubric(text, q.rubric);
    setRes(r); setTiming(false);
    emit('interview', { iq: q.id, coverage: r.coverage, covered: r.results.filter((x) => x.covered).map((x) => x.id), difficulty: q.difficulty, kcs: q.kcs, topic: topic.id });
    setFuText(''); setFuRes(null);
    setTab('followup');
  };
  const missed = res ? res.results.filter((x) => !x.covered) : [];
  const fu = res ? (q.follow_ups.find((f) => f.trigger.startsWith('missed:') && missed.some((m) => `missed:${m.id}` === f.trigger)) || q.follow_ups.find((f) => f.trigger === 'always') || q.follow_ups[0]) : null;
  const checkFu = () => {
    const r = gradeRubric(fuText, [{ point: 'key idea', weight: 1, signals: fu.signals }]);
    setFuRes(r);
    emit('followup', { iq: q.id, fu: fu.id, covered: r.coverage > 0, topic: topic.id });
  };
  const notes = res ? mockNote(res, q) : null;
  return html`<article class=${cx('iq', open && 'open')}>
    <button class="iq-head" onClick=${onToggle} aria-expanded=${open}>
      <${Diff} n=${q.difficulty} />
      <span class="iq-prompt">${q.prompt}</span>
      ${st ? html`<span class=${cx('iq-best', st.best >= 0.7 ? 'ok' : 'mid')}>${pct(st.best)}</span>` : html`<span class="iq-best none">new</span>`}
    </button>
    ${open && html`<div class="iq-body">
      <div class="iq-input">
        <div class="iq-bar">
          <span class="small muted"><${Icon} name="mic" size=${13} /> Type it the way you'd say it. Aim for about ${q.est_minutes || 3} min.</span>
          <span class="grow"></span>
          <button class=${cx('chip', timing && 'on')} onClick=${() => { if (!timing) resetTimer(); setTiming(!timing); }}><${Icon} name="clock" size=${12} /> ${timing || secs ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : 'Start timer'}</button>
        </div>
        <textarea rows="6" class=${cx(secs > target && 'over')} placeholder="Your answer…" value=${text} onInput=${(e) => { setText(e.target.value); setDraft(key, e.target.value); if (!timing && !secs && e.target.value.length === 1) setTiming(true); }}></textarea>
        <div class="btn-row"><button class="btn primary sm" disabled=${text.trim().length < 20} onClick=${check}>Get feedback</button>${text.trim().length < 20 && html`<span class="small muted">Write at least a couple of sentences.</span>`}</div>
      </div>
      ${res && html`<div class="iq-feedback">
        <div class="cov"><b>${pct(res.coverage)}</b> rubric coverage <${Bar} frac=${res.coverage} cls=${res.coverage >= 0.7 ? 'ok' : res.coverage >= 0.5 ? 'mid' : 'bad'} /><span class="small muted">${res.coverage >= 0.5 ? `+XP up to ${XP.interviewBase[q.difficulty]} × coverage (improvements pay the difference)` : 'Below 50%: no XP yet. Read the model answer, then retry.'}</span></div>
        <ul class="rubric big">${res.results.map((r) => html`<li class=${r.covered ? 'ok' : 'miss'}><${Icon} name=${r.covered ? 'check' : 'x'} size=${14} /><div><b>${r.point}</b>${r.covered ? html`<q>${r.quote}</q>` : html`<span class="small muted">not found in your answer</span>`}</div><span class="w">×${r.weight}</span></li>`)}</ul>
        <div class="mock-note"><div class="mock-tag"><${Icon} name="terminal" size=${12} /> MOCKED AI INTERVIEWER · offline rubric matcher. Your Claude Code or Codex replaces this and quotes the sentences it credits</div><${Md} src=${notes} /></div>
        <div class="tabs"><button class=${cx(tab === 'followup' && 'on')} onClick=${() => setTab('followup')}>Follow-up</button><button class=${cx(tab === 'model' && 'on')} onClick=${() => setTab('model')}>Model answer</button><button class=${cx(tab === 'wrong' && 'on')} onClick=${() => setTab('wrong')}>Common wrong answers</button><button class=${cx(tab === 'probe' && 'on')} onClick=${() => setTab('probe')}>What they're probing</button></div>
        ${tab === 'model' && html`<div class="tab-body"><${Md} src=${q.model_answer_md} /></div>`}
        ${tab === 'probe' && html`<div class="tab-body"><${Md} src=${q.probing_md} /></div>`}
        ${tab === 'wrong' && html`<div class="tab-body">${q.wrong_answers.map((w) => html`<div class="wrong-ans"><q>${w.answer}</q><${Md} src=${w.why_md} /></div>`)}</div>`}
        ${tab === 'followup' && fu && html`<div class="tab-body followup">
          <div class="interviewer"><span class="avatar">IV</span><div><span class="small muted">${fu.trigger.startsWith('missed:') ? 'They noticed what you skipped:' : 'They dig deeper:'}</span><p><b>${fu.q}</b></p></div></div>
          <textarea rows="3" placeholder="Answer the follow-up…" value=${fuText} onInput=${(e) => setFuText(e.target.value)} disabled=${!!fuRes}></textarea>
          ${!fuRes ? html`<button class="btn sm" disabled=${fuText.trim().length < 10} onClick=${checkFu}>Answer</button>` : html`<div class=${cx('verdict', fuRes.coverage > 0 ? 'ok' : 'bad')}><b>${fuRes.coverage > 0 ? 'You hit the key idea.' : 'Missed the key idea.'}</b> A strong answer: <${Md} src=${fu.answer_md} /></div>`}
          <details class="more-fu"><summary>All follow-ups for this question (${q.follow_ups.length})</summary>${q.follow_ups.map((f) => html`<div class="fu-item"><b>${f.q}</b><${Md} src=${f.answer_md} /></div>`)}</details>
        </div>`}
      </div>`}
    </div>`}
  </article>`;
}

function mockNote(res, q) {
  const got = res.results.filter((r) => r.covered);
  const miss = res.results.filter((r) => !r.covered).sort((a, b) => b.weight - a.weight);
  const lines = [];
  if (res.coverage >= 0.85) lines.push('Strong answer: it covers the points I would expect at this level.');
  else if (res.coverage >= 0.6) lines.push('Solid foundation, with a gap I would probe.');
  else lines.push('This would not pass yet. The core idea is missing or unclear.');
  if (got.length) lines.push(`You credibly covered: ${got.map((g) => `*${g.point.toLowerCase()}*`).join(', ')}.`);
  if (miss.length) lines.push(`Biggest gap: **${miss[0].point}**. In a real loop I'd ask about that next. See the follow-up tab.`);
  return lines.join(' ');
}
