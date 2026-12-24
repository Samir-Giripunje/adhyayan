// The bar over the lesson: where he is (unit, lesson, screen), the way to any screen, the look, the light, Ask Diya.
import { html } from '../../lib.js';
import { openTutor } from '../tutor.js';
import { SunKey } from '../../looks/theme.js';
import { DESK_LOOKS } from '../../looks/desk.js';
import { Beads, Ic, Niche, Scene, on } from '../../looks/kit.js';
import { useCard } from './tabs.js';

// stops: the stops of the lesson (app/core/stops.js) · at: the index of this one · done(stop) · to(i): its address
// up: { href, unit, n }   lesson: { title, n }
export function Bar({ stops, at, done, to, up, lesson, look, onLook, courseId, topicId, ask = true }) {
  const card = useCard();
  const here = stops[at];
  const screens = stops.filter((x) => x.kind === 'screen');
  const k = here.kind === 'screen' ? here.s.i : here.kind === 'recall' ? -1 : here.kind === 'part' ? here.sit.to + 0.5 : screens.length;
  const words = here.kind === 'screen' ? `${here.s.n} of ${screens.length}` : here.kind === 'part' ? `Part ${here.sit.n} done` : here.kind === 'keep' ? 'The end' : 'Warm-up';
  const is = (i) => (i === at ? 'here' : i < at ? 'past' : 'ahead');
  return html`<header class="d-bar">
    <a class="d-up" href=${up.href} data-testid="desk-up"><${Scene} of="unit" courseId=${courseId} topicId=${topicId} /><${Ic} n="left" /><span>${look.voice.up(up.unit, up.n)}</span></a>
    <p class="d-where">${lesson.n && html`<span class="d-where-no" data-extra>Lesson ${lesson.n}</span>`}<span class="d-where-name">${lesson.title}</span></p>
    <div class="d-way-place" ref=${card.box}>
      <button type="button" class="d-way" aria-haspopup="true" aria-expanded=${card.open} data-testid="desk-way" onClick=${() => card.set(!card.open)}>
        <${Beads} list=${screens.map((s) => (s.s.i === k ? 'here' : s.s.i < k || done(s) ? 'past' : 'ahead'))} /><span class="d-count">${words}</span><${Ic} n="list" data-extra />
      </button>
      ${card.open && html`<nav class="d-list d-surface" aria-label="The screens of this lesson" data-testid="desk-list"><${Niche} /><ol>${stops.map((s, i) => html`<li key=${s.at} data-is=${is(i)} data-kind=${s.kind} data-done=${on(done(s))}><a href=${to(i)} aria-current=${i === at ? 'page' : undefined} onClick=${() => card.set(false)}><span>${s.title}</span></a></li>`)}</ol></nav>`}
    </div>
    <span class="d-looks" role="radiogroup" aria-label="Look">${DESK_LOOKS.map((l) => html`<button type="button" key=${l.id} role="radio" aria-checked=${l.id === look.id} data-testid=${`look-${l.id}`} onClick=${() => l.id !== look.id && onLook(l.id)}>${l.name}</button>`)}</span>
    <span class="d-sun"><${SunKey} /></span>
    ${ask && html`<button type="button" class="d-ask" onClick=${() => openTutor()}><${Ic} n="lamp" data-extra />Ask Diya</button>`}
  </header>`;
}
