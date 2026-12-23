// The street: each course is a house of its own. The learner's progress lights its windows.
import { html, useRef } from '../../lib.js';
import { go } from '../../learner.js';
import { useStore } from '../../store.js';
import { storyFor } from '../data.js';
import { Building } from '../plain/building.js';
import { houseBody, houseState, drawable } from './home.js';
import { Picture } from './pictures.js';
import { useLight, Ic, Defs, Diya, skyBody } from './common.js';

export function StreetView({ ids, started, heading = 'Your courses', children, first }) {
  const { content, derived } = useStore();
  const th = useLight();
  const root = useRef();
  // The learner's own houses come first, and among them a drawn one.
  const rank = (h) => (h.open ? 2 : 0) + (drawable(h.id, h.story) ? 1 : 0);
  const houses = ids.map((id) => ({ id, ...storyFor(content, derived, id), open: started.includes(id) })).sort((a, b) => rank(b) - rank(a));
  return html`<div class=${`hs-page hs-street ${first ? 'home first' : ''}`} data-testid=${first ? 'home-first' : 'street'} ref=${root}>
    <${Defs} />
    <${Picture} name=${`sky|${th}|street`} viewBox="0 0 1440 900" par="xMidYMax slice" draw=${() => skyBody(th, { village: false })} cls="hs-sky" />
    <div class="hs-over">
      ${heading && html`<h1>${heading}</h1>`}
      ${first && children?.top}
      <ul class="hs-houses">${houses.map((h, i) => {
        const href = h.open ? '#/' : `#/preview/${h.id}`;
        const enter = (e) => { e?.preventDefault(); go(h.id, href); };
        const st = h.story;
        return html`<li key=${h.id} data-course=${h.id} data-testid="house" class=${drawable(h.id, st) ? 'big' : ''}>
          <div class="hs-front">${drawable(h.id, st) ? html`<${Picture} name=${`house|${th}|street|${h.id}|${st.lit}|${st.units.map((u) => u.lit + u.half * 0.5).join()}`} viewBox="-40 -872 900 900" draw=${() => { const s = houseState(st, false); return houseBody(th, s.lamps, s.exams); }} />` : html`<${Building} story=${st} />`}
            <button type="button" class="hs-frontdoor" aria-label=${`${st.title}: go in`} onClick=${enter}></button></div>
          <div class="hs-sign"><h2>${st.title}</h2><p>${st.units.length} ${st.units.length === 1 ? 'unit' : 'units'}. ${st.lit ? `${st.lit} of ${st.total} lessons done.` : st.started ? 'Begun.' : 'Not begun.'}</p>
            <div><a class=${`lk-key ${i === 0 ? 'lit' : ''}`} href=${href} onClick=${enter}>${h.open ? 'Go in' : 'Look inside'} <${Ic} n="right" /></a>${i === 0 && html`<i class="lk-perch" data-perch></i>`}</div></div></li>`;
      })}</ul>
      ${first ? children?.bottom : children?.bottom ?? children}
    </div>
    <${Diya} root=${root} deps=${[th, ids.length]} />
  </div>`;
}
