// Diya, the tutor: a lamp whose flame says how she is. Each look draws its own (app/looks/<look>/lamp.js), and its sheet
// (chrome.css) moves the flame by data-state, so every state can be told from its shape alone:
//   idle · thinking (an answer is on its way) · pleased (something came out right) · off (not connected)
// She never nags. The quiet mode never shows her (TutorAvatar puts a plain sign there).
import { html } from '../lib.js';
import { useStore } from '../store.js';
import { lampOf } from '../looks/lamp.js';

export const DIYA_STATES = ['idle', 'thinking', 'pleased', 'off'];

export function Diya({ size = 32, state = 'idle', label = null }) {
  const { state: app } = useStore();
  const lamp = lampOf(app?.settings);
  return html`<svg class="diya" data-state=${DIYA_STATES.includes(state) ? state : 'idle'} width=${Math.round(size * lamp.wide)} height=${size} viewBox=${lamp.viewBox} focusable="false"
    role=${label ? 'img' : undefined} aria-label=${label || undefined} aria-hidden=${label ? undefined : 'true'} dangerouslySetInnerHTML=${{ __html: lamp.body }}></svg>`;
}
