// A written answer inside a practice run or a quick check: the task, a roomy box, then the learner's own words beside a
// good answer and the points it makes, to tick. Nobody marks it. "I'm stuck, show me" shows the same without ticking.
// The text and ticks are kept in this browser until the task is finished, so a reload brings them back.
import { html, useState, useEffect, useRef, Md, Icon, cx } from '../lib.js';
import { pointsOf, goodAnswer, selfCheck, writtenMinutes } from '../core/written.js';
import { Button, Card, Textarea } from './kit.js';
import { Dots } from './runner.js';
import { now } from '../store.js';

const KEY = 'adhy.written-draft';
const readDraft = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const writeDraft = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } };

function Verdict({ item, ticked, result, later }) {
  const all = !result.missed.length;
  return html`<div class="wr-note" data-testid="written-note" role="status">
    ${all ? html`<p><b>You said every point.</b> Nicely done.</p>` : html`
      <p><b>${result.missed.length === 1 ? 'One thing to take with you:' : 'Take these with you:'}</b></p>
      <ul class="wr-take">${result.missed.map((c) => html`<li key=${c.id}><${Md} src=${c.text} inline /></li>`)}</ul>`}
    ${!result.done && later && html`<p class="small muted" data-testid="written-later">This one comes back in a later practice, so you can say it again in your own words.</p>`}
  </div>`;
}

// later: this run brings a task back (a practice set does; a quick check does not).
export function WrittenTask({ row, item, runRef, onAnswered, onNext, last, later = true }) {
  const key = `${KEY}.${runRef}.${item.id}`;
  const [d, setD] = useState(() => { const x = readDraft(key); return x && typeof x.text === 'string' ? { text: x.text, stage: x.stage === 'compare' && x.text.trim() ? 'compare' : 'write', ticks: x.ticks || {} } : { text: '', stage: 'write', ticks: {} }; });
  const [hints, setHints] = useState(0);
  const t0 = useRef(now());
  const after = useRef(null);
  const foot = useRef(null);
  const moved = useRef(d.stage);
  const save = (next) => { setD(next); writeDraft(key, next); };
  useEffect(() => {
    if (moved.current === d.stage) return;
    moved.current = d.stage;
    // comparing: the two answers from the top; finished: the line to take away and Next, above the bar at the bottom
    after.current?.focus({ preventScroll: true });
    if (d.stage === 'compare') after.current?.scrollIntoView({ block: 'start' });
    else if (d.stage === 'done') foot.current?.scrollIntoView({ block: 'nearest' });
    else if (d.stage === 'stuck') after.current?.scrollIntoView({ block: 'start' });
  }, [d.stage]);

  const points = pointsOf(item);
  const ticked = points.filter((c) => d.ticks[c.id]).map((c) => c.id);
  const result = d.stage === 'done' ? selfCheck(item, ticked) : null;
  const finish = (stage) => {
    const stuck = stage === 'stuck';
    setD({ ...d, stage });
    writeDraft(key, null);
    onAnswered({ correct: null, written: { ticked: stuck ? [] : ticked, stuck, done: selfCheck(item, ticked, stuck).done } }, { hints, seconds: Math.round((now() - t0.current) / 1000) });
  };
  const written = d.text.trim();
  const over = d.stage === 'done' || d.stage === 'stuck';
  const more = item.hints?.length || 0;
  const good = html`<section class="wr-good" data-testid="written-good"><p class="fl-label">A good answer</p><div data-content><${Md} src=${goodAnswer(item)} /></div></section>`;
  const mine = written && html`<section class="wr-mine" data-testid="written-mine"><p class="fl-label">Your answer</p><p class="wr-mine-text" data-content>${d.text}</p></section>`;

  return html`<${Card} as="article" class="runner-card wr" data-testid="runner-card">
    <div class="rc-meta"><${Dots} level=${item.level} /><span class="small muted">Write your answer · about ${writtenMinutes(item)} min · not scored</span></div>
    <div class=${cx('q item-card bare', `k-${item.kind}`, over && 'is-judged')} data-item=${item.id} data-kind=${item.kind} data-stage=${d.stage}>
      <div data-content><${Md} src=${item.prompt_md} class="q-prompt" />
        ${item.context_md && html`<div class="q-context"><${Md} src=${item.context_md} /></div>`}</div>
      ${d.stage === 'write' ? html`
        <p class="small muted wr-how">Write it in your own words. Then you compare it with a good answer and tick what you said. Nobody else marks it.</p>
        <${Textarea} class="wr-text" rows=${10} data-testid="written-text" aria-label="Your answer" placeholder="Say it as you would to a colleague. Rough sentences are fine." value=${d.text} onInput=${(e) => save({ ...d, text: e.target.value })} />
        ${hints > 0 && html`<ol class="ct-hints" data-testid="written-hints">${item.hints.slice(0, hints).map((h, i) => html`<li><span class="fl-label">Hint ${i + 1}</span> <${Md} src=${h} inline /></li>`)}</ol>`}
        <div class="wr-actions">
          <${Button} variant="primary" data-testid="written-compare" disabled=${!written} onClick=${() => save({ ...d, stage: 'compare' })}>Compare with a good answer</${Button}>
          <${Button} variant="quiet" data-testid="written-stuck" onClick=${() => finish('stuck')}>I’m stuck, show me</${Button}>
          ${hints < more && html`<${Button} variant="quiet" data-testid="written-hint" onClick=${() => setHints(hints + 1)}>${hints ? 'Another hint' : 'A hint'}</${Button}>`}
          ${!written && html`<span class="small muted">Write something first. A rough try counts.</span>`}
        </div>`
      : html`<div class="wr-after" tabindex="-1" ref=${after}>
        ${d.stage === 'stuck' && html`<p class="wr-kind" data-testid="written-note">No problem. Read it slowly and see how it gets there.${later ? ' This one comes back in a later practice, so you can try it in your own words.' : ''}</p>`}
        <div class=${cx('wr-cols', !written && 'is-one')}>${mine}${good}</div>
        ${d.stage === 'stuck' ? html`<section class="wr-points"><p class="wr-ask">A good answer makes these points</p>
            <ul class="wr-take">${points.map((c) => html`<li key=${c.id}><${Md} src=${c.text} inline /></li>`)}</ul></section>`
          : html`<fieldset class="wr-points" disabled=${over}><legend class="wr-ask">Which of these did you say?</legend>
            ${!over && html`<p class="small muted">Tick a point if your answer says it, even in other words.</p>`}
            ${points.map((c) => html`<label class=${cx('wr-point', d.ticks[c.id] && 'on')} key=${c.id}>
              <input type="checkbox" data-testid="written-tick" checked=${!!d.ticks[c.id]} onChange=${(e) => save({ ...d, ticks: { ...d.ticks, [c.id]: e.target.checked } })} />
              <span><${Md} src=${c.text} inline /></span></label>`)}
          </fieldset>`}
        ${d.stage === 'compare' && html`<div class="wr-actions">
          <${Button} variant="primary" data-testid="written-done" onClick=${() => finish('done')}>I’ve ticked what I said</${Button}>
          <${Button} variant="quiet" data-testid="written-edit" onClick=${() => save({ ...d, stage: 'write' })}>Change my answer</${Button}>
        </div>`}
        ${result && html`<${Verdict} item=${item} ticked=${ticked} result=${result} later=${later} />`}
      </div>`}
    </div>
    ${over && html`<footer class="rc-foot wr-foot" ref=${foot}><span class="grow"></span><${Button} variant="primary" data-testid="runner-next" onClick=${onNext}>${last ? 'See result' : 'Next'}</${Button}></footer>`}
  </${Card}>`;
}
