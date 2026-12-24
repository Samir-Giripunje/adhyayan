// Diya in the House: the clay lamp of the lesson page, with a flame that says how she is. idle: it burns · thinking: it
// leans and sways · pleased: it stands high, with light round it · off: out, a wick and a little smoke.
import { DIYA } from './common.js';
const [, halo, flame, bowl] = DIYA.match(/^(<circle class="halo"[^>]*>)(<g class="fl">.*?<\/g>)(.*)$/s);
export default {
  viewBox: '0 0 46 42', wide: 46 / 42,
  body: `<g class="dy-halo">${halo}</g>${flame}<path class="dy-smoke" d="M35.4 15.5c-2.300-2.600 2.200-4.200-.2-7.600" /><path class="dy-wick" d="M35 21.500v-4" />${bowl}`,
};
