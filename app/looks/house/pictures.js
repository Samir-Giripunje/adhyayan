// Finished drawings kept as pictures. A room or the house is hundreds of shapes and masks: painting that on every
// frame is what makes a slow laptop slow. So each drawing is painted once into a canvas at the size shown, kept, and
// afterwards only copied.
import { html, useRef, useLayoutEffect, useState } from '../../lib.js';
import { LIGHTDEFS } from './art.js';

const cache = new Map();
const KEEP = 64;
let fontStyle = null;

// Text inside a drawing uses the code font; a picture cannot reach the page's fonts, so the font goes inside it.
async function fontFace() {
  if (fontStyle != null) return fontStyle;
  try {
    const r = await fetch('app/fonts/jetbrains-mono-latin-wght-normal.woff2');
    const bytes = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    fontStyle = `<style>@font-face{font-family:'JetBrains Mono';src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2')}</style>`;
  } catch { fontStyle = ''; }
  return fontStyle;
}

async function paint(body, { viewBox, par = 'xMidYMid meet', w, h }) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * dpr)}" height="${Math.round(h * dpr)}" viewBox="${viewBox}" preserveAspectRatio="${par}"><defs>${LIGHTDEFS}</defs>${await fontFace()}${body}</svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    // the load, not decode(): decode() also fails when the page is being left, and then says the picture is broken
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('a drawing could not be read')); img.src = url; });
    const c = document.createElement('canvas');
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    c.getContext('2d').drawImage(img, 0, 0);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

// The same key, the same picture. `draw` makes the inside of the <svg>, only when the picture is not kept yet.
export function picture(key, box, draw) {
  const k = `${key}|${box.viewBox}|${box.w}x${box.h}`;
  let p = cache.get(k);
  if (!p) {
    p = paint(draw(), box).catch((e) => { cache.delete(k); throw e; });
    cache.set(k, p);
    if (cache.size > KEEP) cache.delete(cache.keys().next().value);
  }
  return p;
}

export function useSize(ref) {
  const [size, set] = useState(null);
  // Before the first paint, so that a picture that is kept is there with the page.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => { const w = el.clientWidth, h = el.clientHeight; if (w && h) set((s) => (s && s.w === w && s.h === h ? s : { w, h })); };
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return size;
}

// A canvas that fills its box with the drawing of `name`. `over`: fades in on top once painted.
export function Picture({ name, viewBox, par, draw, cls, over, delay = 0, onDone }) {
  const ref = useRef();
  const size = useSize(ref);
  useLayoutEffect(() => {
    if (!size) return undefined;
    let live = true;
    picture(name, { viewBox, par, w: size.w, h: size.h }, draw).then((img) => {
      const c = ref.current;
      if (!live || !c) return;
      c.width = img.width;
      c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      c.dataset.painted = name;
      if (over) setTimeout(() => c.classList.add('on'), delay);
      onDone?.();
    }).catch((e) => console.error(e));
    return () => { live = false; };
  }, [name, viewBox, size?.w, size?.h]);
  return html`<canvas ref=${ref} class=${`hs-pic ${cls || ''}${over ? ' hs-over' : ''}`} aria-hidden="true"></canvas>`;
}
