// The courses, written once for every look: each course with its own small world (the House: a house whose windows his
// progress lights; Code: the opening lines of its program), its sign, and one lit key, on the first (lit: false while he is
// writing what he wants to learn: then the key beside his words is the lit one).
import { html, useRef } from '../../lib.js';
import { go } from '../../learner.js';
import { useStore } from '../../store.js';
import { storyFor } from '../../looks/data.js';
import { usePages, World, Guide } from '../../looks/pages.js';
import { useLight } from '../../looks/theme.js';
import { Ic } from '../../looks/icons.js';

export function StreetView({ ids, started, heading = 'Your courses', children, first, lit = true }) {
  const { content, derived } = useStore();
  const { voice } = usePages();
  const th = useLight();
  const root = useRef();
  // His own courses come first, and among them the longest.
  const rank = (h) => (h.open ? 1000 : 0) + h.story.units.length;
  const courses = ids.map((id) => ({ id, ...storyFor(content, derived, id), open: started.includes(id) })).sort((a, b) => rank(b) - rank(a));
  return html`<div class="pg-page pg-street" data-first=${first ? '' : undefined} data-testid=${first ? 'home-first' : 'street'} ref=${root}>
    <${World} of="street" th=${th} first=${first} />
    <div class="pg-over">
      ${heading && html`<h1>${heading}</h1>`}
      ${first && children?.top}
      <ul class="pg-courses">${courses.map((h, i) => {
        const href = h.open ? '#/' : `#/preview/${h.id}`;
        // looking at a course that is not begun does not choose it
        const enter = (e) => { e?.preventDefault(); if (h.open) go(h.id, href); else location.hash = href; };
        const st = h.story;
        return html`<li key=${h.id} data-course=${h.id} data-testid="house" data-is=${h.open ? 'open' : 'closed'} class=${st.units.length > 8 ? 'big' : ''} data-vt-scope>
          <div class="pg-front"><${World} of="course" id=${h.id} story=${st} th=${th} />
            <button type="button" class="pg-frontdoor" aria-label=${`${st.title}: go in`} tabindex="-1" onClick=${enter}></button></div>
          <div class="pg-sign"><h2 data-vt=${`course:${h.id}`}>${st.title}</h2><p>${st.units.length} ${st.units.length === 1 ? 'unit' : 'units'}. ${st.lit ? `${st.lit} of ${st.total} lessons done.` : st.started ? 'Begun.' : 'Not begun.'}</p>
            <div><a class=${`lk-key ${lit && i === 0 ? 'lit' : ''}`} href=${href} onClick=${enter}>${h.open ? voice.goIn : 'Look inside'} <${Ic} n="right" /></a>${lit && i === 0 && html`<i class="lk-perch" data-perch></i>`}</div></div></li>`;
      })}</ul>
      ${first ? children?.bottom : children?.bottom ?? children}
    </div>
    <${Guide} root=${root} deps=${[th, ids.length, lit]} />
  </div>`;
}
