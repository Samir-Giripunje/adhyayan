const P = window.htmPreact;
export const { html, render, h, useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect, createContext, useContext } = P;
export * from './core/util.js';
import { mermaidHtml } from './core/mermaid-html.js';
import { keepNumbered } from './core/util.js';
import { boxHtml, inlineHtml, breakable } from './core/codehtml.js';
import { kindOf, fenceWords } from './core/codekind.js';
import { settler } from './core/settle.js';

export const cx = (...xs) => xs.filter(Boolean).join(' ');
export const uid = (p = 'x') => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

let glossaryIndex = new Map();
export function setGlossary(entries) {
  glossaryIndex = new Map();
  for (const g of entries || []) {
    glossaryIndex.set(g.term.toLowerCase(), g);
    for (const a of g.aliases || []) glossaryIndex.set(a.toLowerCase(), g);
  }
}
export const lookupTerm = (t) => glossaryIndex.get(String(t).toLowerCase());

function katexHtml(tex, display) {
  try { return window.katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html' }); }
  catch { return `<code>${escapeHtml(tex)}</code>`; }
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const mdCache = new Map();
export const INLINE_CODE_WHOLE = 28; // characters: longer inline code may wrap, so it never widens a phone's column
// Bare addresses in lesson text ("www.example.com", "api.example.com/v1") stay text: they are examples, not links.
// Written links ([text](url) and <https://…>) still link.
let mdReady = false;
function readyMarked() {
  if (mdReady || !window.marked?.use) return;
  // (returning false would fall back to marked's own autolinker; returning nothing means "not a link")
  window.marked.use({ tokenizer: { url() { return undefined; } } });
  mdReady = true;
}
export function mdToHtml(src, inline = false, cache = true) {
  if (src == null) return '';
  readyMarked();
  if (Array.isArray(src)) src = src.join('\n\n');
  const key = (inline ? 'i:' : 'b:') + src;
  if (cache && mdCache.has(key)) return mdCache.get(key);
  if (!inline) src = keepNumbered(src);
  const slots = [];
  const put = (htmlStr) => `\uE000${slots.push(htmlStr) - 1}\uE001`;
  const prose = (t) => {
    let s = t.replace(/\\\$/g, () => put('$'));
    // short inline code (`total = total + 5`) never breaks across lines: the line breaks around it instead
    // (spaces at both edges are kept: markdown would drop one of each, and in `  hi  ` they are the point)
    // A mark straight after the closing tick overrules what the span reads as: `2 h 25 min`<!--text--> or <!--py-->.
    s = s.replace(/(`[^`\n]*`)(?:<!--(py|text)-->)?/g, (_, m, mark) => {
      let inner = m.slice(1, -1);
      // markdown drops one space at each edge; in `  hi  ` they are the point, and both stay
      if (!/^ +[^ ].*[^ ] +$|^ +[^ ] +$/.test(inner) && /^ [\s\S]* $/.test(inner) && inner.trim()) inner = inner.slice(1, -1);
      const short = m.length - 2 <= INLINE_CODE_WHOLE;
      const { python, html: painted } = inlineHtml(inner, mark);
      const names = [short && 'nw', python && 'cm-s-read'].filter(Boolean).join(' ');
      return put(`<code${names ? ` class="${names}"` : ''}>${short ? painted : breakable(painted)}</code>`);
    });
    // a line that is only "9." is a number, not the start of a list
    s = s.replace(/^([ \t]*\d+)([.)])[ \t]*$/gm, '$1\\$2');
    // __main__ and __init__ are names, not bold
    s = s.replace(/(?<!\w)__[a-z][a-z0-9_]*__(?!\w)/g, (m) => put(m));
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, x) => put(katexHtml(x, true)));
    // A closing $ straight before a digit is a price, not the end of maths: "from $20 to $15" stays text.
    s = s.replace(/\$([^$\n]+?)\$(?!\d)/g, (_, x) => put(katexHtml(x, false)));
    return s.replace(/\[\[([^\]]+)\]\]/g, (_, x) => put(`<button type="button" class="term" data-term="${escapeHtml(x)}">${escapeHtml(x)}</button>`));
  };
  // (a fence may be indented, as inside a list item: its code is left alone too)
  // Every fenced block becomes a CodeBox of its kind (core/codekind.js). The words above it and the block before it
  // help to read a `text` block; a fence inside a list or a quote keeps the plain look.
  const parts = src.split(/(^[ \t]*```[^\n]*\n[\s\S]*?^[ \t]*```[ \t]*$)/m);
  let before = null;
  const s = parts.map((part, i) => {
    if (!(i % 2)) return prose(part);
    const m = /^([ \t]*)```([\w+-]*)[ \t]*([^\n]*)\n([\s\S]*?)\n?[ \t]*```[ \t]*$/.exec(part);
    if (!m) { before = null; return part; }
    if (m[2] === 'mermaid') { before = null; return `\n${m[1]}${put(mermaidHtml(m[4]))}\n`; }
    const [, indent, lang, name, raw] = m;
    const code = indent ? raw.split('\n').map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l.replace(/^[ \t]+/, ''))).join('\n') : raw;
    const lead = parts[i - 1].trim().split(/\n\s*\n/).at(-1) || '';
    const k = kindOf({ lang: lang || 'text', code, name: fenceWords(`${lang} ${name}`).name || null }, { before: parts[i - 1].trim() ? null : before, lead });
    before = k.kind;
    return `\n${indent}${put(boxHtml(code, k))}\n`;
  }).join('');
  // a code block inside a line (in a choice) keeps its lines
  let out = inline && !/^[ \t]*```/m.test(src) ? window.marked.parseInline(s) : window.marked.parse(s);
  out = out.replace(/<p>(\uE000\d+\uE001)<\/p>/g, (m, slot) => (slots[+slot.slice(1, -1)].startsWith('<figure') ? slot : m));
  out = out.replace(/\uE000(\d+)\uE001/g, (_, i) => slots[+i]);
  out = window.DOMPurify.sanitize(out, { USE_PROFILES: { html: true, mathMl: true, svg: true }, ADD_ATTR: ['data-term', 'target'] });
  // in a table a long name may go on in the next line, between its words: NoFee|Post|Invoice
  out = out.replace(/<t[dh]\b[^>]*>[\s\S]*?<\/t[dh]>/g, (cell) => cell.replace(/[A-Za-z]{12,}(?![^<]*>)/g, (name) => name.replace(/([a-z])(?=[A-Z][a-z])/g, '$1<wbr>')));
  // a list that goes on after a box: "3. …" says so to the sheets, which draw the numbers themselves
  out = out.replace(/<ol start="(\d{1,3})"/g, (m, n) => `${m} style="--from: ${n - 1}"`);
  out = out.replace(/<a /g, '<a target="_blank" rel="noopener" ');
  if (cache) mdCache.set(key, out);
  return out;
}

export function Md({ src, inline, class: klass, nocache }) {
  const Tag = inline ? 'span' : 'div';
  return h(Tag, { class: cx(inline ? 'md-inline' : 'md', klass), dangerouslySetInnerHTML: { __html: mdToHtml(src, inline, !nocache) } });
}

export function download(filename, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

export function Icon({ name, size = 16 }) {
  const paths = ICONS[name] || ICONS.dot;
  return html`<svg class="icon" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: paths }}></svg>`;
}

const ICONS = {
  dot: '<circle cx="12" cy="12" r="3"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>',
  sheet: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13 9 5 9-5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14"/><path d="M12 17.5h.01"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  unlink: '<path d="M10 14 8 16a3 3 0 0 1-4-4l2-2M14 10l2-2a3 3 0 0 1 4 4l-2 2M8 4v3M4 8h3M16 20v-3M20 16h-3"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  x: '<path d="M7 7l10 10M17 7 7 17"/>',
  play: '<path d="M7 5v14l11-7z"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7-7-1z"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  flame: '<path d="M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-6 6-6 9-1-1-2-2-2-4-2 2-2 5-2 7 0 4 4 7 8 7z"/>',
  note: '<path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5M8 13h8M8 17h5"/>',
  bridge: '<path d="M3 17h18M5 17V9M19 17V9"/><path d="M3 9c3 4 15 4 18 0"/><path d="M9 17v-4M15 17v-4M12 17v-3"/>',
  doubt: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.3A8 8 0 1 1 21 12z"/><path d="M10 10a2 2 0 1 1 2.8 1.8c-.5.2-.8.7-.8 1.2"/><path d="M12 15.5h.01"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 20h16"/>',
  clip: '<path d="M20.5 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  code: '<path d="m8 8-5 4 5 4M16 8l5 4-5 4M14 4l-4 16"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  rewind: '<path d="M11 19 2 12l9-7v14zM22 19l-9-7 9-7v14z"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3a3 3 0 0 1-3 4M7 5H4a3 3 0 0 0 3 4"/>',
  swarm: '<circle cx="6" cy="7" r="2"/><circle cx="18" cy="7" r="2"/><circle cx="12" cy="17" r="2"/><circle cx="12" cy="9" r="1.5"/><path d="M7.7 8.2 10.8 9M16.3 8.2 13.2 9M12 10.5V15"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  boxes: '<rect x="3" y="4" width="7" height="6" rx="1.5"/><rect x="14" y="14" width="7" height="6" rx="1.5"/><path d="M6.5 10v4a3 3 0 0 0 3 3H14"/>',
  loop: '<path d="M4 12a8 8 0 0 1 13.7-5.7L20 8.5"/><path d="M20 4v4.5h-4.5"/><path d="M20 12a8 8 0 0 1-13.7 5.7L4 15.5"/><path d="M4 20v-4.5h4.5"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  locate: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  chevl: '<path d="m15 6-6 6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  grip: '<circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/>',
  expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
  // system parts for architecture and sequence diagrams (app/views/diagram.js), in the same 1.8 px line style
  client: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
  server: '<rect x="4" y="4" width="16" height="7" rx="1.5"/><rect x="4" y="13" width="16" height="7" rx="1.5"/><path d="M8 7.5h.01M8 16.5h.01M12 7.5h4M12 16.5h4"/>',
  lb: '<circle cx="12" cy="5" r="2.2"/><path d="M12 7.2V12M5 17.5V15a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v2.5M12 12v5.5"/><circle cx="5" cy="19.5" r="1.6"/><circle cx="12" cy="19.5" r="1.6"/><circle cx="19" cy="19.5" r="1.6"/>',
  cache: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M13 7.5 9.5 12.5h4L11 16.5"/>',
  db: '<ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6"/><path d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"/>',
  queue: '<rect x="3" y="8" width="4" height="8" rx="1"/><rect x="10" y="8" width="4" height="8" rx="1"/><rect x="17" y="8" width="4" height="8" rx="1"/><path d="M3 4.5h18"/>',
  cdn: '<circle cx="12" cy="12" r="5"/><path d="M7 12h10M12 7c1.6 1.6 1.6 8.4 0 10M12 7c-1.6 1.6-1.6 8.4 0 10"/><circle cx="4" cy="4.5" r="1.6"/><circle cx="20" cy="4.5" r="1.6"/><circle cx="12" cy="21" r="1.4"/><path d="M5.3 5.8 8.2 8.6M18.7 5.8 15.8 8.6M12 17v2.6"/>',
  dns: '<path d="M12 3v18"/><path d="M5 5.5h11l3 2.5-3 2.5H5z"/><path d="M19 13H8l-3 2.5L8 18h11z"/>',
  service: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  store: '<path d="M4 7h16l-1.5 11.5A2.5 2.5 0 0 1 16 20.7H8a2.5 2.5 0 0 1-2.5-2.2z"/><ellipse cx="12" cy="7" rx="8" ry="2.5"/>',
  external: '<path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 11.4 3.3 3.3 0 0 0 7 18z"/>',
};
export const iconPaths = (name) => ICONS[name] || ICONS.dot;

// ── measuring the page ──────────────────────────────────────────────────────────────────────────────────────────────
// How many times the person has done something: a loop of measures can't make this grow (core/settle.js).
let turns = 0;
if (typeof window !== 'undefined') for (const t of ['keydown', 'pointerdown', 'wheel']) window.addEventListener(t, () => { turns++; }, { capture: true, passive: true });
export const question = () => `${turns}|${window.innerWidth}x${window.innerHeight}|${document.documentElement.style.getPropertyValue('--words')}`;

// State that a measure of the page sets. Every such measure goes through here (never a plain useState), so that one that
// disagrees with itself stops at the best it had instead of going round for ever. opts: same, best (core/settle.js).
// -> [value, offer(next)]
export function useMeasured(initial, opts) {
  const [value, set] = useState(initial);
  const kept = useRef(value);
  const offer = useMemo(() => {
    const settle = settler(opts);
    return (next) => {
      const got = settle(kept.current, next, question());
      if (got === kept.current) return;
      kept.current = got;
      set(() => got);
    };
  }, []);
  return [value, offer];
}

// True while the element is wider than its box (it scrolls sideways): the page then says "Scroll for more".
export function useOverflowX(ref, deps = []) {
  const [wide, setWide] = useMeasured(false, { best: () => true });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setWide(el.scrollWidth > el.clientWidth + 1);
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, deps);
  return wide;
}

