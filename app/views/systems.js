// System tabs (a screen lesson's `systems` block): commands that differ by system, one tab per variant. The learner's
// system is picked once: the app guesses it from the platform (guessSystem), and choosing a tab remembers it in
// settings for every lesson, so each systems block opens on theirs. The other systems are one tap away.
// Styles: app/css/screen-lesson.css (.sys-*).
import { html, Md, cx } from '../lib.js';
import { useStore, setSetting } from '../store.js';
import { SYSTEMS, LEARNER_SYSTEMS, covers, variantFor, guessSystem } from '../core/screens.js';
import { Callout } from './lesson.js';
import { CodeBlock } from './code.js';
import { blockKind } from '../core/codekind.js';

export const mySystem = (settings) => (LEARNER_SYSTEMS.includes(settings?.system) ? settings.system : guessSystem());

export function SystemsBlock({ block }) {
  const { state } = useStore();
  const mine = mySystem(state.settings);
  const vs = block.variants || [];
  const cur = variantFor(block, mine);
  // a tab that covers the learner's system keeps it; another tab becomes their system (its first learner system)
  const pick = (v) => { if (!covers(v.system, mine)) setSetting('system', LEARNER_SYSTEMS.find((m) => covers(v.system, m)) || mine); };
  const id = (v) => `sys-${block.title ? block.title.replace(/\W+/g, '-').toLowerCase() : 'b'}-${v.system}`;
  const keys = (e, i) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = vs[(i + d + vs.length) % vs.length];
    pick(next);
    requestAnimationFrame(() => e.currentTarget?.parentElement?.querySelector(`[data-system="${next.system}"]`)?.focus());
  };
  return html`<figure class="sys" data-testid="systems" data-system=${cur?.system}>
    ${block.title && html`<figcaption class="sys-title">${block.title}</figcaption>`}
    <div class="sys-tabs" role="tablist" aria-label="Your system">${vs.map((v, i) => {
      const on = v === cur;
      return html`<button type="button" role="tab" key=${v.system} id=${`${id(v)}-tab`} class=${cx('sys-tab', on && 'on')} aria-selected=${String(on)} tabindex=${on ? '0' : '-1'}
        aria-controls=${`${id(v)}-panel`} data-system=${v.system} data-testid="system-tab" onClick=${() => pick(v)} onKeyDown=${(e) => keys(e, i)}>${SYSTEMS[v.system] || v.system}</button>`;
    })}</div>
    ${cur && html`<div class="sys-panel" role="tabpanel" id=${`${id(cur)}-panel`} aria-labelledby=${`${id(cur)}-tab`} data-testid="system-panel">
      ${cur.md && html`<${Md} src=${cur.md} class="sys-md" />`}
      ${(cur.blocks || []).map((x, i) => (x.type === 'code' ? html`<${CodeBlock} key=${i} block=${x} role=${blockKind(cur.blocks, i)} />` : html`<${Callout} key=${i} block=${x} />`))}
    </div>`}
  </figure>`;
}
