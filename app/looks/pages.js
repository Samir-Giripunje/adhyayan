// What a look brings to the pages (home, a unit, the finished lesson, the street) beside its sheet: its world, its guide,
// its words. This file is the only place of the pages that knows which looks there are; a page asks for "the look" and
// gets one of these. Each look's module (app/looks/<look>/pages.js) exports:
//   worlds  { home, unit, finished, course }   its own drawing of the course, the unit, the lesson just done, a course
//   Mark    its sign beside the app's name (null: the name is enough)
//   Passed  its picture of a unit whose test is passed
//   Guide   who shows the way, standing at [data-perch] (null: the lit key is enough)
//   voice   the words that belong to its world (lamps and rooms, or lines and programs)
import { html } from '../lib.js';
import { useStore } from '../store.js';
import { lookName } from './name.js';
import * as house from './house/pages.js';
import * as code from './code/pages.js';

const PAGES = { house, code };
export const pagesOf = (id) => PAGES[id] || house;

export function usePages() {
  const { state } = useStore();
  return pagesOf(lookName(state.settings));
}

// A look's own world for a page. It is not data-extra: every look draws one, each in its own way. The holder has no
// drawing (promise 3), so a sheet may set the world beside the words, behind them or under them.
export function World({ of, ...rest }) {
  const look = usePages();
  const Drawn = look.worlds[of];
  return html`<div class="pg-world" data-world=${of}>${Drawn && html`<${Drawn} ...${rest} />`}</div>`;
}

// The guide of the look, if it has one.
export function Guide(props) {
  const { Guide: G } = usePages();
  const { state } = useStore();
  return G && !state.settings.plain ? html`<${G} ...${props} />` : null;
}

export function BrandMark() {
  const { Mark } = usePages();
  return Mark ? html`<${Mark} />` : null;
}
export function Passed(props) {
  const look = usePages();
  return html`<${look.Passed} ...${props} />`;
}
