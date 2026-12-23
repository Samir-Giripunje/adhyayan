// The look of the app, House or Code, and the key that changes it: in the bar of every page and in the settings. The
// choice is a setting, so it is remembered, and index.html puts it on the page before the first paint.
import { html } from '../lib.js';
import { useStore, setSetting } from '../store.js';
import { lookName, applyLook } from './index.js';
import { DESK_LOOKS } from './desk.js';

const quiet = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion');

export function setLook(id) {
  const change = () => { applyLook({ look: id }); setSetting('look', id); };
  if (!document.startViewTransition || quiet() || document.hidden) return change();
  document.startViewTransition(change);
  return undefined;
}

// A pair of radio keys; the arrow keys move between them, as in any radio group.
export function LookSwitch({ class: klass = '', at = 'bar' }) {
  const { state } = useStore();
  const now = lookName(state.settings);
  const key = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const group = e.currentTarget.parentElement; // (gone from the event once it has been handled)
    const i = DESK_LOOKS.findIndex((l) => l.id === now), next = DESK_LOOKS[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + DESK_LOOKS.length) % DESK_LOOKS.length];
    setLook(next.id);
    requestAnimationFrame(() => group.querySelector(`[data-look-key="${next.id}"]`)?.focus());
  };
  return html`<div class=${`lk-looks ${klass}`} role="radiogroup" aria-label="The look of the app">${DESK_LOOKS.map((l) => html`<button type="button" key=${l.id} role="radio" aria-checked=${l.id === now} tabindex=${l.id === now ? 0 : -1} data-testid=${`${at}-look-${l.id}`} data-look-key=${l.id} onKeyDown=${key} onClick=${() => l.id !== now && setLook(l.id)}>${l.name}</button>`)}</div>`;
}
