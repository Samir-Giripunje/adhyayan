// The bar over the desk: where he is (the unit; the lesson, the practice, the test), how far, the way to any part of it,
// the look, the light, Ask Diya.
import { html, useRef, useLayoutEffect } from '../../lib.js';
import { openTutor, askWords } from '../tutor.js';
import { SunKey } from '../../looks/theme.js';
import { DESK_LOOKS } from '../../looks/desk.js';
import { Beads, Ic, Niche, Numbers, Scene, on } from '../../looks/kit.js';
import { useCard } from './tabs.js';

// up: { href, unit, n }   place: { no: 'Lesson 1', name }
// way: { beads: ['past' | 'here' | 'ahead' | …], words: '3 of 14', label, list: [{ key, title, is, kind, done, here, href | onClick }] }
export function Bar({ up, place, way, look, onLook, courseId, topicId, ask = true, plain = false }) {
  const card = useCard();
  const unit = useWhole(up.unit);
  return html`<header class="d-bar">
    <a class="d-up" ref=${unit} href=${up.href} title=${look.voice.up(up.unit, up.n)} data-testid="desk-up"><${Scene} of="unit" courseId=${courseId} topicId=${topicId} /><${Ic} n="left" /><span>${look.voice.up(up.unit, up.n)}</span></a>
    <p class="d-where" title=${[place.no, place.name].filter(Boolean).join(': ')} data-notices>${place.no && html`<span class="d-where-no" data-extra>${place.no}</span>`}<span class="d-where-name">${place.name}</span></p>
    <div class="d-way-place" ref=${card.box}>${way?.numbers && html`<${Numbers} list=${way.numbers} label=${way.label} />${way.left && html`<span class="d-count" data-testid="desk-left">${way.left}</span>`}`}${way && !way.numbers && html`<button type="button" class="d-way" aria-haspopup="true" aria-expanded=${card.open} data-testid="desk-way" onClick=${() => card.set(!card.open)}>
        <${Beads} list=${way.beads} /><span class="d-count">${way.words}</span><${Ic} n="list" data-extra />
      </button>
      ${card.open && html`<nav class="d-list d-surface" aria-label=${way.label} data-testid="desk-list"><${Niche} /><ol>${way.list.map((s) => html`<li key=${s.key} data-is=${s.is} data-kind=${s.kind} data-done=${on(s.done)}><a href=${s.href} aria-current=${s.here ? 'page' : undefined} aria-disabled=${s.href || s.onClick ? undefined : 'true'} role=${s.href ? undefined : 'button'} tabindex=${s.href || !s.onClick ? undefined : 0}
        onClick=${() => { if (!s.href && !s.onClick) return; card.set(false); s.onClick?.(); }} onKeyDown=${(e) => { if (!s.href && s.onClick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); card.set(false); s.onClick(); } }}><span title=${s.title}>${s.title}</span></a></li>`)}</ol></nav>`}`}
    </div>
    <span class="d-looks" role="radiogroup" aria-label="Look">${DESK_LOOKS.map((l) => html`<button type="button" key=${l.id} role="radio" aria-checked=${l.id === look.id} data-testid=${`look-${l.id}`} onClick=${() => l.id !== look.id && onLook(l.id)}>${l.name}</button>`)}</span>
    <span class="d-sun"><${SunKey} /></span>
    ${ask && html`<button type="button" class="d-ask" data-testid="ask-diya" aria-label=${askWords(plain).label} onClick=${() => openTutor()}>${!plain && html`<${Ic} n="lamp" data-extra />`}${askWords(plain).text}</button>`}
  </header>`;
}

// numbers: [{ n, title, here, done, onClick }] stand there instead, when every one of a few can be gone to (a test) · left: how long he still has

// Where the unit's name can't stand whole beside its little picture, the picture stands for it alone (the name is its
// tooltip, and what a screen reader says). A bar with no picture there keeps the name, cut.
function useWhole(name) {
  const ref = useRef();
  useLayoutEffect(() => {
    const a = ref.current, bar = a.parentElement;
    const look = () => {
      const words = a.querySelector(':scope > span');
      a.removeAttribute('data-bare');
      a.removeAttribute('aria-label');
      if (!words || !a.querySelector(':scope > :not(span, .d-ic)') || words.scrollWidth <= words.clientWidth + 1) return;
      a.setAttribute('data-bare', '');
      a.setAttribute('aria-label', a.title);
    };
    look();
    const sized = new ResizeObserver(look);
    sized.observe(bar);
    for (const x of bar.querySelectorAll('.d-where-name, .d-way-place')) sized.observe(x);
    document.fonts?.ready.then(() => { if (a.isConnected) look(); });
    return () => sized.disconnect();
  }, [name]);
  return ref;
}

// The way through a lesson: its stops (app/core/stops.js). at: the index of this one · done(stop) · to(i): its address
export function lessonWay({ stops, at, done, to }) {
  const here = stops[at];
  const screens = stops.filter((x) => x.kind === 'screen');
  const k = here.kind === 'screen' ? here.s.i : here.kind === 'recall' ? -1 : here.kind === 'part' ? here.sit.to + 0.5 : screens.length;
  return {
    label: 'The screens of this lesson',
    beads: screens.map((s) => (s.s.i === k ? 'here' : s.s.i < k || done(s) ? 'past' : 'ahead')),
    words: here.kind === 'screen' ? `${here.s.n} of ${screens.length}` : here.kind === 'part' ? `Part ${here.sit.n} done` : here.kind === 'keep' ? 'The end' : 'Warm-up',
    list: stops.map((s, i) => ({ key: s.at, title: s.title, kind: s.kind, is: i === at ? 'here' : i < at ? 'past' : 'ahead', here: i === at, done: done(s), href: to(i) })),
  };
}
