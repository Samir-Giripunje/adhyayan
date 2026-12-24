// The guard of the pages (home, a unit, the finished lesson, the street: app/views/pages), the same three questions as
// the desk's (tests/smoke/desk-guard.js), asked of the shared parts. It runs inside the page and uses nothing from
// outside. What stands in a look's world (.pg-world) is that look's own and is not asked about.
//
//   drawn    Does this look draw every part? A part is any element whose class begins with pg-. Its name is taken away
//            for a moment; when nothing that can be seen changes, nobody has drawn it. The same for every fact on a part
//            (data-is, data-kind, data-mark).
//   said     Can every word be read? Only what is marked data-extra (or hidden from everyone) may be left out.
//   holds    One next thing: one lit key, in sight and clickable. Nothing runs off the side of the window.
export function pagesGuard({ plain }) {
  const page = document.querySelector('.pg-page');
  if (!page) return ['there is no page'];
  const out = [];
  const bad = (what) => { if (!out.includes(what)) out.push(what); };
  const own = (el) => !el.closest('.pg-world');
  const all = (q) => [...page.querySelectorAll(q)].filter(own);

  // ── drawn ──
  const SEEN = ['display', 'color', 'background-color', 'background-image', 'box-shadow', 'border-top-width', 'border-left-width', 'border-bottom-width', 'border-top-color', 'border-top-left-radius', 'padding-left', 'padding-top', 'margin-bottom',
    'font-family', 'font-size', 'font-weight', 'line-height', 'text-decoration-line', 'opacity', 'clip-path', 'animation-name', 'gap', 'grid-template-columns', 'flex-direction', 'position', 'width', 'max-width', 'height', 'overflow-y'];
  const one = (el, pseudo) => { const s = getComputedStyle(el, pseudo); if (pseudo && (s.content === 'none' || s.content === 'normal')) return ''; return (pseudo ? [...SEEN, 'content', 'height'] : SEEN).map((p) => s.getPropertyValue(p)).join('|'); };
  const picture = (el, deep = 4) => [one(el), one(el, '::before'), one(el, '::after'), ...(deep ? [...el.children].slice(0, 12).map((c) => picture(c, deep - 1)) : [])].join('\n');
  const still = document.head.appendChild(document.createElement('style'));
  still.textContent = '.pg-page *, .pg-page *::before, .pg-page *::after { transition: none !important; animation-duration: 0s !important; animation-delay: 0s !important; }';
  const seen = (el) => { if (getComputedStyle(el).display === 'contents') return [...el.children].some(seen); const r = el.getBoundingClientRect(); return getComputedStyle(el).display !== 'none' && r.width > 0 && r.height > 0; };
  const mayGo = (el) => el.closest('[data-extra], [aria-hidden="true"]');
  const parts = new Map();
  for (const el of [page, ...all('*')]) for (const c of el.classList) if (c.startsWith('pg-') && !plain.includes(c) && (!parts.has(c) || (!seen(parts.get(c)) && seen(el)))) parts.set(c, el);
  for (const [name, el] of parts) {
    if (!seen(el)) { if (!mayGo(el) && el.textContent.trim()) bad(`.${name} is not shown, and it is not marked data-extra`); continue; }
    if (mayGo(el) || [...el.classList].some((c) => c.startsWith('lk-'))) continue; // a part of the kit is drawn by the kit
    const before = picture(el);
    el.classList.remove(name);
    const after = picture(el);
    el.classList.add(name);
    if (before === after) bad(`.${name} is not drawn`);
  }
  // a part may simply look like this; the card's kind is said by its kicker in words
  const USUAL = ['todo', 'closed', 'dark', 'lesson', 'next', 'start', 'resume', 'where'];
  const told = new Set();
  const named = (el) => [...el.classList].some((c) => c.startsWith('pg-') || c.startsWith('lk-'));
  for (const fact of ['data-is', 'data-kind', 'data-mark']) for (const el of all(`[${fact}]`).filter(named)) {
    const value = el.getAttribute(fact);
    const key = `${[...el.classList].find((c) => c.startsWith('pg-') || c.startsWith('lk-')) || el.tagName.toLowerCase()}[${fact}="${value}"]`;
    if (told.has(key) || !seen(el) || mayGo(el) || USUAL.includes(value) || fact === 'data-mark') continue; // a mark is said in words already
    told.add(key);
    const before = picture(el);
    el.removeAttribute(fact);
    const after = picture(el);
    el.setAttribute(fact, value);
    if (before === after) bad(`${key} looks like the part without it`);
  }

  // ── said ──
  const words = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  while (words.nextNode()) {
    const el = words.currentNode.parentElement;
    if (!words.currentNode.data.trim() || !own(el) || mayGo(el) || el.closest('.pg-unseen, svg, script, style')) continue;
    if (el.closest('[data-mark]')?.dataset.mark === words.currentNode.data.trim()) continue; // a look may draw a mark from data-mark instead
    if (!seen(el)) bad(`these words cannot be seen: “${words.currentNode.data.trim().slice(0, 40)}”`);
  }

  // ── holds ──
  if (document.documentElement.scrollWidth > innerWidth + 1) bad(`the page is wider than the window by ${document.documentElement.scrollWidth - innerWidth}px`);
  // the next thing is the lit key, or on a unit the row where he stands
  // (a lit key inside that row is the row's own sign, not a second next thing)
  const next = [...page.querySelectorAll('.lk-key.lit, .lk-row[aria-current="step"]')].filter(seen).filter((el) => !el.parentElement.closest('.lk-row[aria-current="step"]'));
  if (next.length !== 1) bad(`${next.length} next things on the page: ${next.map((el) => `“${el.textContent.trim()}”`).join(', ')}`);
  for (const el of next) {
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) { bad(`the next thing “${el.textContent.trim()}” is out of sight`); continue; }
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!el.contains(at)) bad(`the next thing “${el.textContent.trim()}” cannot be clicked: ${at?.className || at?.tagName} lies on it`);
  }
  still.remove();
  return out;
}

// The parts a page is made of and the facts on them, outside the looks' worlds: one set of parts means both looks
// give the same list.
export function partsIn() {
  const page = document.querySelector('.pg-page');
  const got = new Set();
  for (const el of [page, ...page.querySelectorAll('*')]) {
    if (el.closest('.pg-world')) continue;
    const name = [...el.classList].filter((c) => c.startsWith('pg-')).join('.');
    if (!name) continue;
    got.add(name + ['data-is', 'data-kind', 'data-mark', 'data-testid'].map((f) => (el.hasAttribute(f) ? `[${f}=${el.getAttribute(f)}]` : '')).join(''));
  }
  return [...got].sort();
}
