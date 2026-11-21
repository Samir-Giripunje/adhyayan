// Diya, the tutor character: a small oil-lamp flame with two dot eyes, sitting in a clay lamp. One inline SVG with
// four states, switched by data-state (CSS in app/css/screens-learn.css does the rest, so every state is in the markup):
//   idle      a gentle flicker and the odd blink
//   thinking  the flame leans and three dots rise beside it
//   pleased   the flame grows and glows, eyes curve happily
//   off       not connected: the flame is out, a grey wick, sleepy eyes on the lamp
// It never nags and never mentions streaks. Plain mode never shows it (TutorAvatar swaps in the plain icon).
// Reduced motion and plain mode stop the motion; each state still reads from its shape alone.
import { html } from '../lib.js';

let uid = 0;
export const DIYA_STATES = ['idle', 'thinking', 'pleased', 'off'];

export function Diya({ size = 32, state = 'idle', label = null }) {
  const id = `dy${++uid}`;
  const st = DIYA_STATES.includes(state) ? state : 'idle';
  return html`<svg class=${`diya${size < 28 ? ' dy-sm' : ''}`} data-state=${st} width=${size} height=${size} viewBox="0 0 32 32" focusable="false"
    role=${label ? 'img' : undefined} aria-label=${label || undefined} aria-hidden=${label ? undefined : 'true'}>
    <defs>
      <linearGradient id=${`${id}f`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#FF8F3A" /><stop offset=".42" stop-color="#FFB547" /><stop offset="1" stop-color="#FFCB6B" />
      </linearGradient>
      <radialGradient id=${`${id}g`} cx=".5" cy=".55" r=".5">
        <stop offset="0" stop-color="#FFB547" stop-opacity=".55" /><stop offset="1" stop-color="#FFB547" stop-opacity="0" />
      </radialGradient>
    </defs>
    <circle class="dy-glow" cx="16" cy="15" r="15" fill=${`url(#${id}g)`} />
    <g class="dy-flame">
      <path class="dy-outer" fill=${`url(#${id}f)`} d="M16 2.6C17.4 6.2 23.4 10.4 23.4 16.4C23.4 20.6 20.1 23.6 16 23.6C11.9 23.6 8.6 20.6 8.6 16.4C8.6 12.9 10.9 10.4 12.9 8.2C13.4 9.9 14.3 10.8 15 11.1C14.6 8.2 15 5.2 16 2.6Z" />
      <path class="dy-core" d="M16 11.4C18.6 13.9 20.3 15.9 20.3 18.5C20.3 21 18.3 22.7 16 22.7C13.7 22.7 11.7 21 11.7 18.5C11.7 15.9 13.4 13.9 16 11.4Z" />
      <g class="dy-eyes"><circle cx="13.95" cy="18.4" r="1.45" /><circle cx="18.05" cy="18.4" r="1.45" /></g>
      <g class="dy-happy"><path d="M12.55 19.1Q13.95 17.2 15.35 19.1" /><path d="M16.65 19.1Q18.05 17.2 19.45 19.1" /></g>
    </g>
    <g class="dy-dots"><circle cx="24.2" cy="6.4" r="1.15" /><circle cx="27" cy="4.2" r="1.35" /><circle cx="29.8" cy="1.9" r="1.5" /></g>
    <g class="dy-wick"><path class="dy-smoke" d="M17.2 15.6c-1.6-1.4 1.4-2.6-.1-4.2" /><path class="dy-thread" d="M16 22.6c0-1.6 1.1-2.4.6-4.3" /></g>
    <path class="dy-bowl" d="M3.6 22.2H28.4C27.8 26.5 22.8 29.5 16 29.5C9.2 29.5 4.2 26.5 3.6 22.2Z" />
    <path class="dy-rim" d="M3.6 22.2H28.4" />
    <g class="dy-dec"><circle cx="10.6" cy="25.6" r=".8" /><circle cx="16" cy="26.6" r=".8" /><circle cx="21.4" cy="25.6" r=".8" /></g>
    <g class="dy-sleep"><path d="M11.4 25.4q1.3 1.2 2.6 0" /><path d="M18 25.4q1.3 1.2 2.6 0" /></g>
  </svg>`;
}
