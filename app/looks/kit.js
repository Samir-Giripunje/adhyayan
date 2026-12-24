// The kit: the few parts every screen of the new pages is made of. A part says what it MEANS; how it looks is written in
// each look's sheet (app/looks/<look>/desk.css). Nothing here names a colour, a font, a size or a look.
//
// Six promises to the sheets (app/looks/README.md tells the why):
//   1  a part is named by what it means                     d-said, never d-red-box
//   2  every fact stands on its element as an attribute     data-is="stop", --lines
//   3  small parts are neighbours, wrappers hold no style   so one look sets in a row what the other stacks
//   4  every surface has an empty niche for drawing         light in one look, nothing or a strip in the other
//   5  only data-extra may be left out by a look, or a data-twin where its twin is shown
//   6  words of a look's own world come from its voice      say('idle')
import { html, cx } from '../lib.js';
import { useStore } from '../store.js';
import { lookName } from './name.js';
import { deskLook } from './desk.js';

export const on = (yes) => (yes ? '' : undefined);       // <i data-lit=${on(x)}> : the attribute is there, or it is not
export const mac = /Mac/.test(globalThis.navigator?.platform || '');

export function useLook() {
  const { state } = useStore();
  return deskLook(lookName(state.settings));
}

export const Ic = ({ n, ...rest }) => html`<i class="d-ic" data-ic=${n} aria-hidden="true" ...${rest}></i>`;

// The empty place for drawing behind a surface: an edge and a face, each with a leaf the stage's light lies on.
export const Niche = () => html`<i class="d-niche" aria-hidden="true">
  <i class="d-niche-edge"><i data-light></i></i>
  <i class="d-niche-face"><i data-light></i></i>
</i>`;

export function Surface({ name, class: klass, children, ...rest }) {
  return html`<section class=${cx(`d-${name}`, 'd-surface', klass)} ...${rest}><${Niche} />${children}</section>`;
}

// A panel of the pages (home, a unit, the finished lesson): a frame and a face, each with the leaf a guide's light may lie
// on (.lk-rim, .lk-glow; a look without a light leaves them undrawn). faceRef reaches the face, for focus.
export function Panel({ as = 'section', class: klass, faceRef, children, ...rest }) {
  return html`<${as} class=${cx('lk-panel', klass)} ...${rest}><i class="lk-rim"></i><div class="lk-face" ref=${faceRef}><i class="lk-glow"></i>${children}</div></${as}>`;
}

// A key to press. lit: it is his next move (one on the page at most). place: the guide may stand beside it.
export function Key({ name, icon, after, kbd, lit, place, href, class: klass, children, ...rest }) {
  const Tag = href ? 'a' : 'button';
  return html`<${Tag} class=${cx('d-key', name && `d-${name}`, klass)} type=${href ? undefined : 'button'} href=${href} data-lit=${on(lit)} data-place=${place} ...${rest}>
    ${icon && html`<${Ic} n=${icon} />`}<span>${children}</span>${after && html`<${Ic} n=${after} />`}${kbd && html`<kbd>${kbd}</kbd>`}
  </${Tag}>`;
}

// The small sign beside a sentence or a row. is: ok · bad · run · stop · idle · wait · ne (different) · pen (not there yet) · open
export const Mark = ({ is }) => html`<i class="d-mark" data-is=${is} aria-hidden="true"></i>`;

// A name that points at a value: day → 'Fri'
// odd: it holds something else than it should
export const Name = ({ name, repr, type, odd }) => html`<li class="d-name" data-odd=${on(odd)}>
  <b class="d-name-tag">${name}</b><i class="d-name-wire"></i><span class="d-name-value" data-type=${type === 'str' ? 'text' : 'number'}>${repr}</span>
</li>`;

// How far he is: one bead per screen. list: 'past' (done, or behind him) · 'here' · 'ahead'
export const Beads = ({ list }) => html`<ol class="d-beads" aria-hidden="true">${list.map((is, i) => html`<li key=${i} data-is=${is}></li>`)}</ol>`;

// The questions of a test by their number. done: answered (nothing says whether it is right) · here: the one he is at
export const Num = ({ n, done, here }) => html`<b class="d-num" data-done=${on(done)} data-here=${on(here)}><span>${n}</span></b>`;
export const Numbers = ({ list, label }) => html`<ol class="d-numbers" aria-label=${label} data-many=${on(list.length > 9)}>${list.map((x) => html`<li key=${x.n}><button type="button" aria-current=${x.here ? 'step' : undefined} aria-label=${`${x.title}${x.done ? ', answered' : ''}`} title=${x.title} data-testid=${`desk-number-${x.n}`} onClick=${x.onClick}><${Num} ...${x} /></button></li>`)}</ol>`;

// A drawing only one look may have. of: which picture ('unit': the unit, small · 'rest': under a
// short result · 'beside': beside words that have no program, where he is in the lesson).
export function Scene({ of, ...rest }) {
  const look = useLook();
  const Drawn = look.scenes?.[of];
  return html`<div class=${`d-scene d-scene-${of}`} data-extra aria-hidden="true">${Drawn && html`<${Drawn} ...${rest} />`}</div>`;
}
