// An address that leads to no page, or to a course that is not on this shelf.
import { html, useRef } from '../../lib.js';
import { Panel } from '../../looks/kit.js';
import { World, Guide } from '../../looks/pages.js';
import { useLight } from '../../looks/theme.js';
import { Ic } from '../../looks/icons.js';

// at: the address, shown so that he can see what was asked for (null: the page speaks for itself)
export function Nowhere({ title = 'Nothing here', children = 'That address does not lead anywhere in Adhyayan.', at = location.hash || '#/' }) {
  const th = useLight();
  const root = useRef();
  return html`<div class="nowhere" ref=${root} data-testid="nowhere"><${World} of="ground" th=${th} /><${Panel}>
      <h1>${title}</h1><div class="nowhere-say">${children}</div>${at && html`<div class="nowhere-at"><code>${decodeURI(at)}</code></div>`}
      <div class="nowhere-go"><a class="lk-key lit" href="#/">Go home <${Ic} n="right" /></a><i class="lk-perch" data-perch></i></div>
    </${Panel}><${Guide} root=${root} /></div>`;
}
