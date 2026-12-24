import { html } from '../lib.js';

// The small icons every look uses (20 × 20, one hand).
const ICONS = {
  right: '<path d="M8 4.5 13.5 10 8 15.5"/>', left: '<path d="M12 4.5 6.5 10l5.5 5.5"/>', tick: '<path d="M4.5 10.7 8.3 14.3 15.5 6"/>',
  houses: '<path d="M3 16.5V8l4-3.5L11 8v8.5M11 16.5V5h6v11.5M2 16.5h16M5.8 16.5v-4h2.4v4M13 8h2M13 11h2"/>',
  play: '<path d="M6.5 4.3 15 10l-8.5 5.7z" fill="currentColor"/>',
  stop: '<rect x="5.5" y="5.5" width="9" height="9" rx="1.5" fill="currentColor"/>',
  lamp: '<path d="M6.5 3.5h7l2.3 6.3H4.2zM10 10v6.5M6.5 16.7h7"/>', list: '<path d="M7 5h10M7 10h10M7 15h10M3.2 5v.1M3.2 10v.1M3.2 15v.1"/>',
  house: '<path d="M3 17V9l7-5.7L17 9v8zM8 17v-4.5h4V17"/>', door: '<path d="M5 17.3V2.7h10v14.6M3 17.3h14M12.3 10v.6"/>',
  fire: '<path d="M10 17.5c-3.3 0-5.2-2-5.2-4.8 0-3.2 2.8-4.3 3-9.2 3 1.3 4 3.5 3.9 5.5.8-.4 1.3-1.1 1.5-2 1.3 1.500 2 3.3 2 5.5 0 3-2 5-5.200 5z"/>',
  box: '<path d="M3 6.500 10 3l7 3.500v7.500L10 17.500 3 14zM3 6.500l7 3.500 7-3.500M10 10v7.500"/>',
  file: '<path d="M5 2.700h6.500L15 6.300v11H5zM11.300 2.900v3.600h3.500"/>', star: '<path d="M10 3l2 4.600 5 .5-3.700 3.300 1 4.900-4.300-2.500-4.300 2.500 1-4.900L3 8.100l5-.5z"/>',
  street: '<path d="M2.500 16.500V8L6 5l3.500 3v8.500M11.500 16.500V4h6v12.500M2 16.500h16M14.500 7.500v.1M14.500 11v.1M6 11v.1"/>',
  find: '<circle cx="8.800" cy="8.800" r="5.300"/><path d="M12.800 12.800 17 17"/>', about: '<circle cx="10" cy="10" r="7"/><path d="M10 9.200v4.500M10 6.300v.1"/>', menu: '<path d="M4.500 10v.1M10 10v.1M15.500 10v.1" stroke-width="2.600"/>',
  get: '<path d="M10 3v9M6.500 8.700 10 12.200l3.500-3.500M4 16.500h12"/>', again: '<path d="M16 10a6 6 0 1 1-1.900-4.400M16.300 3v3.400h-3.400"/>',
  close: '<path d="M5 5l10 10M15 5 5 15"/>',
};
export const Ic = ({ n }) => html`<svg class="lk-ic" viewBox="0 0 20 20" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICONS[n] || ICONS.right }}></svg>`;
