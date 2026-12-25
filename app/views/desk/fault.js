// A sequence that something can go wrong in: he puts the fault at one of a few places, says what comes of it, and sees.
// The places and his answer stand among the words; the picture beside them shows where the fault sits and which messages
// then never happen (app/views/diagram.js draws it). A place he has tried keeps its end beside it, so the list becomes
// what he found out.
import { html, Md } from '../../lib.js';
import { Mark } from '../../looks/kit.js';
import { cleanPics } from '../../core/kept.js';

export const faultsOf = (block) => (block?.kind === 'sequence' ? block.spec?.faults || null : null);
const known = (f, pics, p) => !!p && (p.id === null || !f.predict || !!pics.picks[p.id]);
// He has not tried a single one yet: that is his next move on the screen.
export function faultsOpen(block, state) {
  const f = faultsOf(block);
  const pics = f && cleanPics(block, state);
  return !!f && !(f.points || []).some((p) => (f.predict ? pics.picks[p.id] : pics.fault === p.id));
}

const arrows = (e, n, go) => {
  const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!d) return;
  e.preventDefault();
  const all = [...e.currentTarget.parentElement.querySelectorAll('.d-option')];
  const i = (all.indexOf(e.currentTarget) + d + n) % n;
  go?.(i);
  all[i]?.focus();
};

export function Faults({ block, state, onState }) {
  const f = faultsOf(block);
  const pics = cleanPics(block, state);
  const places = [...(f.ok != null ? [{ id: null, label: 'Nothing goes wrong', outcome: f.ok }] : []), ...(f.points || [])];
  const p = places.find((x) => x.id === (pics.fault ?? null)) || null;
  const said = p?.id && pics.picks[p.id];
  const put = (id) => onState({ ...pics, fault: id });
  const here = Math.max(0, places.indexOf(p));
  return html`<div class="d-block d-question d-faults" data-is="turn" data-form="fault" data-testid="desk-faults" data-fault=${pics.fault ?? ''}>
    <h2 data-place=${faultsOpen(block, state) ? 'try' : undefined}><${Md} inline src=${f.prompt_md || 'Put the fault somewhere, then see what happens.'} /></h2>
    <div class="d-options" role="radiogroup" aria-label="Where it goes wrong" data-places=${places.length > 4 ? 'many' : undefined}>${places.map((x, i) => html`<button type="button" key=${x.id ?? 'none'} class="d-option d-fault" role="radio" aria-checked=${x === p} tabindex=${i === here ? 0 : -1} data-option=${x.id ?? ''}
      onClick=${() => put(x.id)} onKeyDown=${(e) => arrows(e, places.length, (k) => put(places[k].id))}><span>${x.label}</span>${known(f, pics, x) && html`<span class="d-soft d-fault-end">${x.outcome}</span>`}</button>`)}</div>
    <div class="d-reply" aria-live="polite" data-testid="desk-fault-end" data-state=${!p ? 'none' : known(f, pics, p) ? 'shown' : 'ask'}>
      ${p && !known(f, pics, p) && html`<h3 class="d-fault-asks">What comes of it?</h3>
        <div class="d-options" role="group" aria-label="What comes of it" data-chips>${f.outcomes.map((o) => html`<button type="button" key=${o} class="d-option" data-option=${o} data-testid="desk-fault-say" onClick=${() => onState({ ...pics, picks: { ...pics.picks, [p.id]: o } })}><span>${o}</span></button>`)}</div>`}
      ${p?.id && known(f, pics, p) && html`<div class="d-verdict" data-is=${!said || said === p.outcome ? 'ok' : 'wait'}><${Mark} is=${!said || said === p.outcome ? 'ok' : 'wait'} /><p><b>${!said ? `${p.outcome[0].toUpperCase()}${p.outcome.slice(1)}.` : said === p.outcome ? `As you said: ${p.outcome}.` : `You said ${said}; it is ${p.outcome}.`}</b> <${Md} inline src=${p.md} /></p></div>`}
    </div>
  </div>`;
}
