// An address that leads to no page, or to a course that is not on this shelf.
import { html, useRef } from '../../lib.js';
import { Panel } from '../../looks/kit.js';
import { Guide } from '../../looks/pages.js';
import { Ic } from '../../looks/icons.js';

export function Nowhere({ title = 'Nothing here', children = 'That address does not lead anywhere in Adhyayan.' }) {
  const root = useRef();
  return html`<div class="nowhere" ref=${root} data-testid="nowhere"><${Panel}>
      <h1>${title}</h1><p>${children}</p><div class="nowhere-at"><code>${decodeURI(location.hash || '#/')}</code></div>
      <div class="nowhere-go"><a class="lk-key lit" href="#/">Go home <${Ic} n="right" /></a><i class="lk-perch" data-perch></i></div>
    </${Panel}><${Guide} root=${root} /></div>`;
}
