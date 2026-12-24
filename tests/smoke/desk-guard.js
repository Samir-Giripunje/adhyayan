// The guard of the lesson desk (tests/smoke/desk.test.js). It looks at a page in one look and says what is wrong; it
// runs inside the page, so it uses nothing from outside. Three questions:
//
//   drawn    Does this look draw every part? A part is any element whose class begins with d-. Its name is taken away
//            for a moment; when nothing that can be seen changes, nobody has drawn it. The same for every fact that
//            stands on a part (data-is, data-done, data-lit …) and for the marks on the lines of the program.
//   said     Can every word be read? Only what is marked data-extra (or hidden from everyone) may be left out by a look.
//   holds    Does the page hold? Run and the result inside the window, nothing cut off at the side, one lit key at most,
//            and it can be clicked; after an error the line that matters and Python's last line are both in view.
//
// Where a part stands does not count as drawing: an undrawn table also stands somewhere.
export function guard({ plain }) {
  const page = document.querySelector('.d-page');
  const all = (q, root = page) => [...root.querySelectorAll(q)];
  const out = [];
  const bad = (what) => { if (!out.includes(what)) out.push(what); };

  // Taking a name away can roll a part back to its top: afterwards it stands where the learner had it.
  const rolled = all('*').filter((el) => el.scrollTop > 0).map((el) => [el, el.scrollTop]);

  // ── drawn ──
  const SEEN = ['display', 'color', 'background-color', 'background-image', 'box-shadow', 'border-top-width', 'border-left-width', 'border-bottom-width', 'border-top-color', 'border-top-left-radius', 'padding-left', 'padding-top', 'margin-bottom',
    'font-family', 'font-size', 'font-weight', 'line-height', 'text-decoration-line', 'text-decoration-style', 'opacity', 'mask-image', 'clip-path', 'stroke', 'stroke-width', 'stroke-dasharray', 'fill', 'animation-name', 'gap'];
  const one = (el, pseudo) => { const s = getComputedStyle(el, pseudo); if (pseudo && (s.content === 'none' || s.content === 'normal')) return ''; return (pseudo ? [...SEEN, 'content', 'width', 'height'] : SEEN).map((p) => s.getPropertyValue(p)).join('|'); };
  // the part and what is in it, so far as the part's own name may reach (a few levels, the first of many alike)
  const picture = (el, deep = 5) => [one(el), one(el, '::before'), one(el, '::after'), ...(deep ? [...el.children].slice(0, 12).map((c) => picture(c, deep - 1)) : [])].join('\n');
  const still = document.head.appendChild(document.createElement('style')); // nothing on its way from one look of a part to the next
  still.textContent = '.d-page *, .d-page *::before, .d-page *::after { transition: none !important; animation-duration: 0s !important; animation-delay: 0s !important; }';
  const seen = (el) => { if (getComputedStyle(el).display === 'contents') return [...el.children].some(seen); const r = el.getBoundingClientRect(); return getComputedStyle(el).display !== 'none' && r.width > 0 && r.height > 0; };
  const ALLOWED = 'data-extra'; // may be left out by a look
  const mayGo = (el) => el.closest(`[${ALLOWED}], [aria-hidden="true"], [hidden]`); // (hidden: it stands behind another tab)
  const parts = new Map();
  for (const el of all('*')) for (const c of el.classList) if (c.startsWith('d-') && !plain.includes(c) && (!parts.has(c) || (!seen(parts.get(c)) && seen(el)))) parts.set(c, el);
  for (const [name, el] of parts) {
    if (!seen(el)) { if (!mayGo(el) && el.textContent.trim()) bad(`.${name} is not shown, and it is not marked ${ALLOWED}`); continue; }
    const before = picture(el);
    el.classList.remove(name);
    const after = picture(el);
    el.classList.add(name);
    if (before === after) bad(`.${name} is not drawn`);
  }
  const FACTS = ['data-is', 'data-done', 'data-lit', 'data-going', 'data-asked', 'data-closed', 'data-old', 'data-type', 'data-tail'];
  const USUAL = ['ahead', 'past', 'yours', 'practice', 'idle', 'now', 'run', 'never', 'prompt', 'file', 'example', 'picture', 'guess', 'turn', 'tip', 'thing', 'open', 'given', 'number', 'production', 'history', 'analogy']; // a part may simply look like this, or has a sign of its own for it
  const told = new Set(); // (a part with a mark in front says it with the mark, or with its number)
  for (const fact of FACTS) for (const el of all(`[${fact}]`)) {
    const value = el.getAttribute(fact);
    const key = `${[...el.classList].find((c) => c.startsWith('d-')) || el.parentElement.className || el.tagName}[${fact}="${value}"]`;
    if (told.has(key) || !seen(el) || el.matches('.d-sentence, .d-verdict, tr') || el.querySelector(':scope > .d-mark, :scope > .d-num') || (['data-is', 'data-type'].includes(fact) && USUAL.includes(value))) continue;
    told.add(key);
    const before = picture(el);
    el.removeAttribute(fact);
    const after = picture(el);
    el.setAttribute(fact, value);
    if (before === after) bad(`${key} looks like the part without it`);
  }
  for (const mark of ['is-ran', 'is-now', 'is-stop', 'is-from', 'is-never']) {
    const el = all(`.CodeMirror .${mark}`)[0];
    if (!el) continue;
    const before = picture(el);
    el.classList.remove(mark);
    const after = picture(el);
    el.classList.add(mark);
    if (before === after) bad(`a line that ${mark.replace('-', ' ')} is not drawn`);
  }

  for (const [el, top] of rolled) el.scrollTop = top;

  // ── said ──
  const names = all('.d-named').filter(seen).map((el) => el.textContent.trim()); // the name over a thing may be its caption, once
  const words = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  while (words.nextNode()) {
    const el = words.currentNode.parentElement;
    if (names.includes(el.closest('figcaption')?.textContent.trim())) continue;
    if (!words.currentNode.data.trim() || mayGo(el) || el.closest('.CodeMirror, option, script, style, svg')) continue;
    if (!seen(el)) bad(`these words cannot be seen: “${words.currentNode.data.trim().slice(0, 40)}”`);
  }

  // ── holds ──
  const inside = (el, box) => { const a = el.getBoundingClientRect(); const b = box.getBoundingClientRect(); return a.height > 0 && a.top >= b.top - 1.5 && a.bottom <= b.bottom + 1.5 && a.left >= b.left - 1.5 && a.right <= b.right + 1.5; };
  const get = (q) => page.querySelector(q);
  for (const q of ['.d-run', '.d-said', '.d-onward', '.d-bar', '.d-ask', '.d-looks']) { const el = get(q); if (el && !el.closest('[hidden]') && !inside(el, page)) bad(`${q} leaves the page`); }
  if (get('.d-said .d-printed') && seen(get('.d-said .d-printed')) && get('.d-said').clientHeight < 90) bad('the result has no room');
  if (page.scrollWidth > innerWidth || page.scrollHeight > innerHeight) bad('the page is larger than the window');
  for (const el of all('.d-read, .d-said, .d-printed, .d-bar, .d-foot, .CodeMirror-scroll')) if (el.scrollWidth > el.clientWidth + 1) bad(`.${el.className.split(' ')[0]} is cut off at the side by ${el.scrollWidth - el.clientWidth}px`);
  const bar = [...(get('.d-bar')?.children || [])].filter(seen).map((el) => el.getBoundingClientRect()).sort((a, b) => a.left - b.left);
  bar.forEach((r, i) => { if (i && r.left < bar[i - 1].right - 1) bad('two parts of the bar lie on each other'); });
  const lit = all('.d-key[data-lit]').filter(seen);
  if (lit.length > 1) bad(`${lit.length} keys are lit`);
  for (const el of lit) {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!el.contains(top)) bad(`the lit key “${el.textContent}” cannot be clicked: ${top ? `.${top.getAttribute('class')} lies on it` : 'it is out of sight'}`);
  }
  if (page.dataset.end === 'error') {
    const line = get('.is-stop');
    const last = get('.d-trace-end');
    if (!line || !inside(line, get('.CodeMirror'))) bad('the line Python stopped at is not in view');
    if (!last || !inside(last, get('.d-said'))) bad('Python’s last line is not in view');
  }
  for (const w of all('.d-word')) { // a word stands on its line, and not on the code
    const r = w.querySelector('b').getBoundingClientRect();
    const line = all('.CodeMirror-code > div.has-word').find((l) => { const b = l.getBoundingClientRect(); return r.top >= b.top - 3 && r.bottom <= b.bottom + 3; });
    if (!line) { bad(`“${w.textContent}” stands on no line of its own`); continue; }
    const text = document.createRange();
    text.selectNodeContents(line.querySelector('.CodeMirror-line'));
    if ([...text.getClientRects()].some((t) => t.right > r.left && t.left < r.right && t.bottom > r.top + 2 && t.top < r.bottom - 2)) bad(`“${w.textContent}” lies on the code`);
  }
  still.remove();
  return out;
}

// What a page shows, to compare the two looks: the words, one string for each part that may not be left out.
export function saidIn() {
  const words = document.createTreeWalker(document.querySelector('.d-page'), NodeFilter.SHOW_TEXT);
  const out = [];
  while (words.nextNode()) {
    const el = words.currentNode.parentElement;
    const text = words.currentNode.data.trim();
    if (text && !el.closest('[data-extra], [aria-hidden="true"], .d-up, .d-onward, .d-loop-say, .d-sentence p, .CodeMirror')) out.push(text);
  }
  return out.join(' · ');
}
