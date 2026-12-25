// What one works with stays in sight while answering. A screen that asks something, and goes on from a picture, a table
// or a tool of an earlier screen (`beside`), shows it again: under the question if all of it can be seen there; else under
// the words on the left, drawn for that narrow place; else behind a button that lays it over the desk. It is judged by
// what is drawn: nothing may scroll because of it, nothing may stick out, and no letter may come out under 12 px.
// Only the room there is and its own height are looked at, so what comes after an answer does not send it away.
import { html, useState, useEffect, useLayoutEffect, useRef, useMeasured } from '../../lib.js';
import { Block } from './words.js';
import { Tool, useTried } from './tool.js';
import { From } from './showing.js';
import { AllOpen } from '../../opens.js';

const PLACES = ['asks', 'words', 'link'];

// place: where it stands now. next(): it did not fit there. A new room (window, width of the words) asks afresh. Should
// the places ever take turns, the measure comes to rest (useMeasured) at the last of them.
const later = (a, b) => (PLACES.indexOf(a.place) > PLACES.indexOf(b.place) ? a : b);
export function useEarlierPlace(words, key) {
  const [at, set] = useMeasured({ key, place: PLACES[0] }, { same: (a, b) => a.key === b.key && a.place === b.place, best: later });
  useEffect(() => {
    let size = '';
    const sized = new ResizeObserver(() => {
      const now = `${words.current.clientWidth}x${words.current.clientHeight}`;
      if (size && now !== size) set({ key, place: PLACES[0] });
      size = now;
    });
    sized.observe(words.current);
    return () => sized.disconnect();
  }, [key]);
  const place = at.key === key ? at.place : PLACES[0];
  return [place, () => set({ key, place: PLACES[Math.min(2, PLACES.indexOf(place) + 1)] })];
}

// A letter drawn under 12 px, or something wider than its place.
function unreadable(el) {
  if (el.scrollWidth > el.clientWidth + 2) return true;
  if ([...el.querySelectorAll('.d-table, .d-compare, .d-drawing, .d-tool-stage')].some((x) => x.scrollWidth > x.clientWidth + 2)) return true;
  return [...el.querySelectorAll('svg[viewBox]')].some((svg) => {
    const drawn = svg.getBoundingClientRect().width, own = svg.viewBox.baseVal.width;
    return drawn > 0 && own > 0 && [...svg.querySelectorAll('text')].some((t) => parseFloat(getComputedStyle(t).fontSize) * (drawn / own) < 11.5);
  });
}

function Thing({ x, narrow, topic, sample }) {
  const tried = useTried(topic, sample);
  return x.block.type === 'visual' ? html`<div class="d-again-tool"><${Tool} block=${x.block} tried=${tried} again narrow=${narrow} flat /></div>`
    : html`<${Block} block=${x.block} narrow=${narrow} again />`;
}

// where: 'asks' | 'words' | 'link' (the last stands under the question too)
export function Earlier({ where, onFull, entries, from, topic, sample }) {
  const [open, setOpen] = useState(false);
  const el = useRef(), shut = useRef();
  useLayoutEffect(() => {
    if (where === 'link') return undefined;
    let next = 0;
    const holder = el.current.closest('.d-asks-box, .d-read');
    const judge = () => {
      clearTimeout(next); // (a moment later: drawings have then taken their size, and the desk has shared out its height)
      next = setTimeout(() => { if (el.current && (holder.scrollHeight > holder.clientHeight + 2 || unreadable(el.current))) onFull(); }, 150);
    };
    const sized = new ResizeObserver(judge);
    sized.observe(el.current);
    sized.observe(holder); // (a lower window leaves the thing its height and takes the box's)
    judge();
    return () => { sized.disconnect(); clearTimeout(next); };
  }, [where]);
  useLayoutEffect(() => { if (open) shut.current.focus({ preventScroll: true }); }, [open]); // at once: Esc must close it from the first moment
  const what = entries.map((x) => x.block.title).find(Boolean) || from.title;
  const all = html`<div class="d-pieces-again">${entries.map((x) => html`<${Thing} key=${x.id} x=${x} narrow=${where === 'words'} topic=${topic} sample=${sample} />`)}</div>`;
  return html`<${AllOpen}><div class="d-earlier" ref=${el} data-testid="desk-earlier" data-at=${where} data-small=${where === 'link' ? '' : undefined}>
    ${where === 'link' ? html`<button type="button" class="d-quiet" data-testid="desk-earlier-open" onClick=${() => setOpen(true)}>Open “${what}”</button>` : html`<${From} from=${from} />${all}`}
    ${open && html`<div class="d-earlier-over" role="dialog" aria-label=${what} data-testid="desk-earlier-over" onKeyDown=${(e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } }}>
      <${From} from=${from} />${all}<button type="button" class="d-quiet" ref=${shut} data-testid="desk-earlier-shut" onClick=${() => setOpen(false)}>Back to the question</button></div>`}
  </div></${AllOpen}>`;
}
