// A picture of our own (an SVG of a course) that takes its colours from the look. One that writes them as CSS variables
// (var(--ink), var(--soft), …) or as currentColor is set into the page, inside its own shadow root: its styles and ids
// stay its own, and the variables come from the place it stands in (app/css/svg-picture.css, AUTHORING.md). Its own
// `:root { … }` colours match nothing in there; they are for the file opened by itself. Any other picture stays an <img>.
import { html, useEffect, useRef, useState } from '../lib.js';

const files = new Map();                                    // src → what was read of it
const read = (src) => {
  if (!files.has(src)) files.set(src, fetch(src).then((r) => (r.ok ? r.text() : '')).catch(() => ''));
  return files.get(src);
};
// (a style that reaches out of the file, and the picture stays an <img>, where the browser lets it fetch nothing)
export const themed = (text) => /var\(--|currentColor/.test(text) && !/@import|url\(\s*['"]?(?!#)/.test(text);
const clean = (text) => window.DOMPurify.sanitize(text, { USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ['a', 'image', 'foreignObject'], FORCE_BODY: true });

function set(host, text) {
  const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>svg{display:block;width:100%;height:auto;color:inherit}</style>${clean(text)}`;
  const svg = root.querySelector('svg');
  if (!svg) return;
  svg.setAttribute('aria-hidden', 'true');                   // the host says what it shows
  // its own sheet of paper, as large as the picture: the pane's ground, light and all, shows through instead
  const [, , w, h] = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  for (const r of svg.querySelectorAll(':scope > rect')) {
    if (/var\(--paper/.test(r.getAttribute('fill') || '') && +r.getAttribute('width') >= w && +r.getAttribute('height') >= h) r.style.fill = 'none';
  }
}

export function SvgPicture({ src, alt, width, height }) {
  const [text, setText] = useState(null);
  const host = useRef();
  useEffect(() => { let on = true; setText(null); read(src).then((t) => { if (on) setText(t); }); return () => { on = false; }; }, [src]);
  const inline = !!text && themed(text) && !!window.DOMPurify;
  useEffect(() => { if (inline) set(host.current, text); }, [text, inline]);
  if (text != null && !inline) return html`<img class="dg-img" src=${src} alt=${alt} width=${width} height=${height} decoding="async" />`;
  return html`<div key="own" class="dg-img dg-own" ref=${host} role="img" aria-label=${alt} data-src=${src} style=${`width:100%;${width ? `max-width:${width}px` : ''}`}></div>`;
}
