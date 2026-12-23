// The House's world of the street: the sky over it, and each course as a house of its own, whose windows his progress
// lights. The signs and keys are the shared page's (app/views/pages/street.js).
import { html } from '../../lib.js';
import { Building } from '../plain/building.js';
import { houseBody, houseState, drawable } from './home.js';
import { Picture } from './pictures.js';
import { Defs, skyBody } from './common.js';

export function StreetWorld({ th }) {
  return html`<${Defs} /><${Picture} name=${`sky|${th}|street`} viewBox="0 0 1440 900" par="xMidYMax slice" draw=${() => skyBody(th, { village: false })} cls="hs-sky" />`;
}

export function CourseWorld({ id, story: st, th }) {
  return drawable(id, st)
    ? html`<${Picture} name=${`house|${th}|street|${id}|${st.lit}|${st.units.map((u) => u.lit + u.half * 0.5).join()}`} viewBox="-40 -872 900 900" draw=${() => { const s = houseState(st, false); return houseBody(th, s.lamps, s.exams); }} />`
    : html`<${Building} story=${st} />`;
}
