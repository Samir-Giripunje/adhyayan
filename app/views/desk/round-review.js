// The block `round-review`, used on later screens: the learner's own minutes as a bar under the planned one, when the
// first box and the deep part came, which step each card fell into, and other people's rounds beside them. The sums are
// core/round.js; this file only draws them. Earlier rounds stay, each with its date.
import { html } from '../../lib.js';
import { review, ASK, SHOW, stepsOf, othersOf, clockText } from '../../core/round.js';
import { useKept } from './round-kept.js';

const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const when = (t, runs) => (runs.filter((x) => day(x.date) === day(t)).length > 1 ? `${day(t)}, ${new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : day(t));

// One bar. parts: [{ step, minutes }] in the order it was done. scale: the minutes a full line stands for
function Bar({ who, parts, scale, names, note, mine }) {
  return html`<div class="rd-row" data-mine=${mine ? '' : undefined} data-testid="round-bar">
    <p class="rd-who">${who}${note && html`<span>${note}</span>`}</p>
    <ol class="rd-bar">${parts.filter((p) => p.minutes > 0).map((p, i) => { const n = Math.round(p.minutes); return html`<li key=${i} data-step=${p.step} style=${`flex-basis:${(p.minutes / scale) * 100}%`} title=${`${names[p.step]}: ${n || 'under 1'} min`}><span>${p.minutes / scale > 0.035 ? n : ''}</span><em class="rd-sr">${names[p.step]} </em></li>`; })}</ol>
  </div>`;
}

const marks = (box, deep) => [box != null && `first box at minute ${box}`, deep != null && `deep part from minute ${deep}`].filter(Boolean).join(' · ');

// asks: false where an earlier review of the lesson has asked its question (core asksAgain)
export function RoundReview({ block, round, at = null, keep = true, asks = true }) {
  const [kept] = useKept(at, keep);
  const runs = kept.runs || [];
  const show = block.show || SHOW;
  const steps = stepsOf(round);
  const names = steps.map((s) => s.name);
  const scale = round.minutes;
  const ask = block.ask ?? Math.min(ASK, round.minutes - 1);
  const done = runs.map((run) => ({ run, r: review(round, run, ask) })).reverse(); // the newest first
  const mine = done[0]?.r;
  const others = steps.length ? othersOf(block) : [];
  const several = done.length > 1;
  const whose = (r) => (several ? `You, ${when(r.date, runs)}` : 'You');
  const columns = [{ name: 'Plan', minutes: steps.map((s) => s.minutes) }, ...done.slice(0, 3).map(({ r }) => ({ name: whose(r), minutes: r.perStep })), ...others];
  const bars = show.includes('steps') && steps.length > 0;

  return html`<div class="d-block rd-review" data-testid="round-review">
    ${block.title && html`<h3 class="rd-title">${block.title}</h3>`}
    ${!mine && html`<p class="rd-lead" data-testid="round-none">You haven't run this round.${bars ? ` Here is the plan${others.length ? ', and how it went for others' : ''}.` : ''}</p>`}
    ${bars && html`<ul class="rd-legend">${names.map((n, i) => html`<li key=${i} data-step=${i}>${n}</li>`)}</ul>
    <div class="rd-bars">
      <${Bar} who="The plan" scale=${scale} names=${names} parts=${steps.map((s, i) => ({ step: i, minutes: s.minutes }))} />
      ${done.map(({ r }) => html`<${Bar} key=${r.date} mine who=${whose(r)} note=${`${several ? '' : `${day(r.date)}, `}${r.minutes} min`} scale=${scale} names=${names} parts=${r.bar} />`)}
      ${others.map((o) => html`<${Bar} key=${o.name} who=${o.name} scale=${scale} names=${names} parts=${o.minutes.map((m, i) => ({ step: i, minutes: m }))} />`)}
    </div>`}
    ${done.map(({ r }, k) => html`<div class="rd-facts" key=${r.date} data-testid=${k ? 'round-earlier' : 'round-facts'}>
      ${(several || !bars) && html`<p class="rd-run-name">${day(r.date) && `${several ? when(r.date, runs) : day(r.date)}: ${r.minutes} min`}</p>`}
      ${show.includes('first-box') && (r.box != null || r.deep != null) && html`<dl class="rd-marks">
        ${r.box != null && html`<div data-testid="round-fact-box"><dt>Your first box</dt><dd>minute ${r.box}</dd></div>`}
        ${r.deep != null && html`<div data-testid="round-fact-deep"><dt>Your deep part began</dt><dd>minute ${r.deep}</dd></div>`}
      </dl>`}
      ${show.includes('steps') && asks && r.asked && html`<p class="rd-asked" data-testid="round-asked">At minute ${r.asked.at} you were in <b>${names[r.asked.step]}</b>. What were you deciding there?</p>`}
      ${show.includes('cards') && html`<ul class="rd-cards" data-testid="round-cards">${r.cards.map((c) => html`<li key=${c.at}>${c.who} spoke at minute ${c.at}${c.step == null ? '' : html`: you were in <b>${names[c.step]}</b>`}.${c.recorded != null && html` In a recording left running it is at <b>${clockText(c.recorded)}</b>.`}</li>`)}</ul>`}
      ${r.pauses.length > 0 && html`<p class="rd-paused-at" data-testid="round-pauses">The clock stood still at minute ${r.pauses.join(', ')}.</p>`}
    </div>`)}
    ${bars && html`<details class="d-in-words" data-testid="round-words"><summary>In words</summary><table class="rd-table" data-testid="round-table">
      <thead><tr><th scope="col">Minutes</th>${columns.map((c) => html`<th scope="col">${c.name}</th>`)}</tr></thead>
      <tbody>${names.map((n, i) => html`<tr><th scope="row">${n}</th>${columns.map((c) => html`<td>${c.minutes[i]}</td>`)}</tr>`)}</tbody>
    </table></details>`}
    ${show.includes('first-box') && others.some((o) => o.box != null || o.deep != null) && html`<ul class="rd-others" data-testid="round-others">${others.filter((o) => o.box != null || o.deep != null).map((o) => html`<li key=${o.name}><b>${o.name}</b> ${marks(o.box, o.deep)}</li>`)}</ul>`}
  </div>`;
}
