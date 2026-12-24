// Night or morning, and the key that changes it: the same for every look.
import { html, useState, useEffect } from '../lib.js';
import { setSetting } from '../store.js';

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}

const dark = () => {
  const t = document.documentElement.getAttribute('data-theme');
  if (t) return t === 'dark';
  return !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
};

// 'night' or 'day', following the switch (and the system's setting when the switch says so).
export function useLight() {
  const read = () => (dark() ? 'night' : 'day');
  const [th, set] = useState(read);
  useEffect(() => {
    const go = () => set(read());
    const o = new MutationObserver(go);
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const m = window.matchMedia?.('(prefers-color-scheme: dark)');
    m?.addEventListener('change', go);
    go();
    return () => { o.disconnect(); m?.removeEventListener('change', go); };
  }, []);
  return th;
}

export function SunKey() {
  const th = useLight();
  const night = th === 'night';
  const name = night ? 'Morning light' : 'Lamplight';
  const flip = () => { const next = night ? 'light' : 'dark'; setSetting('theme', next); applyTheme(next); };
  return html`<button type="button" class="lk-iconkey" data-testid="sun-key" title=${name} aria-label=${`Switch to ${name.toLowerCase()}`} onClick=${flip}>
    <svg class="lk-ic" viewBox="0 0 20 20" aria-hidden="true">${night
      ? html`<circle cx="10" cy="10" r="3.5"/><path d="M10 2.3v1.9M10 15.8v1.9M2.3 10h1.9M15.8 10h1.9M4.6 4.6l1.3 1.3M14.1 14.1l1.3 1.3M4.6 15.4l1.3-1.3M14.1 5.9l1.3-1.3"/>`
      : html`<path d="M16.3 12A7 7 0 0 1 8 3.7a7 7 0 1 0 8.3 8.3z"/>`}</svg></button>`;
}
