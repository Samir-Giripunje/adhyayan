// The House's world of the street: the sky over it, and each course as a house of its own, whose windows his progress
// lights. The signs and keys are the shared page's (app/views/pages/street.js).
import { html } from '../../lib.js';
import { houseOf, lightOf, lightKey, drawHouse } from './houses.js';
import { Picture } from './pictures.js';
import { Defs, skyBody } from './common.js';

// On the first visit a long question stands under the middle of the sky: the moon hangs further to the right.
export function StreetWorld({ th, first }) {
  return html`<${Defs} /><${Picture} name=${`sky|${th}|${first ? 'ground' : 'street'}`} viewBox="0 0 1440 900" par="xMidYMax slice" draw=${() => skyBody(th, { village: false, moon: first ? 470 : 0 })} cls="hs-sky" />`;
}

export function CourseWorld({ id, story, th }) {
  const H = houseOf(id, story);
  if (!H) return null;
  const st = lightOf(H, story, false);
  return html`<${Picture} name=${`house|${H.key}|${th}|street|${lightKey(st)}`} viewBox=${H.viewBox} par="xMinYMax meet" draw=${() => drawHouse(H, th, st)} />`;
}
