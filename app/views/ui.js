// Small things several pages share: a ring that fills, nothing here yet, and the kit's Overlay as Modal.
import { html } from '../lib.js';
import { EmptyState } from './kit.js';

export { Modal } from './kit.js';

export function Ring({ frac = 0, size = 38, stroke = 4, color = 'var(--accent)', children, track = 'var(--line)' }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return html`<span class="ring" style=${`width:${size}px;height:${size}px`}>
    <svg width=${size} height=${size} viewBox="0 0 ${size} ${size}"><circle cx=${size / 2} cy=${size / 2} r=${r} fill="none" stroke=${track} stroke-width=${stroke} />
    <circle cx=${size / 2} cy=${size / 2} r=${r} fill="none" stroke=${color} stroke-width=${stroke} stroke-linecap="round" stroke-dasharray=${`${c * Math.max(0, Math.min(1, frac))} ${c}`} transform=${`rotate(-90 ${size / 2} ${size / 2})`} /></svg>
    <span class="ring-in">${children}</span></span>`;
}

export function Empty({ icon = 'spark', title, children, action }) {
  return html`<${EmptyState} icon=${icon} title=${title} action=${action}>${children}</${EmptyState}>`;
}
