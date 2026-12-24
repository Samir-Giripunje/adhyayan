// A group of settings: a panel with its name, and rows that say what they are and what they do, each with its key at the right.
import { html } from '../../lib.js';
import { Panel } from '../../looks/kit.js';

export const Group = ({ name, testid, says, children }) => html`<${Panel} class="pg-group" data-testid=${testid}><h2>${name}</h2>${says && html`<p class="pg-group-says">${says}</p>`}${children}</${Panel}>`;
export const Row = ({ name, says, children, ...rest }) => html`<div class="pg-set" ...${rest}><div class="pg-set-say"><b>${name}</b><small>${says}</small></div>${children}</div>`;
