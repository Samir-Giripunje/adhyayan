// The stage: what needs the page to be measured. Where the guide stands and how she flies there, the light on every
// surface, how much room is left under a short result, the seam, and the turn from one look into the other.
// A part says "his next move could be here" (data-place="run"); the stage finds the one that is on the screen, and the
// look says how its guide stands beside it. No look is named here.
import { useRef, useLayoutEffect, question } from '../../lib.js';
import { settler } from '../../core/settle.js';
import { applyLook } from '../../looks/index.js';
import { deskLook } from '../../looks/desk.js';
import { setSetting } from '../../store.js';
import { quietMotion } from '../../motion.js';

const all = (root, q) => [...root.querySelectorAll(q)];

// The first place of that name that can be seen: not scrolled out of its box, not behind the edge of the page.
function findPlace(root, name) {
  for (const el of all(root, `[data-place~="${name}"]`)) {
    const r = el.getBoundingClientRect();
    if (!r.height || !el.getClientRects().length) continue;
    const box = el.closest('.CodeMirror-scroll, .d-read, .d-asks-box, .d-picture-asks, .d-said')?.getBoundingClientRect();
    const y = r.top + r.height / 2;
    if (box && (y < box.top + 4 || y > box.bottom - 4)) continue;
    return { el, r, right: box?.right ?? innerWidth };
  }
  return null;
}

// She never stands on a word or on something he can press. What lies under her box, given in px of the window:
const KEYS = 'button, a[href], input, select, textarea, summary, [role="radio"], [role="slider"]';
function lies(root, box) {
  const over = (r, by = 0) => r.width > 1 && r.height > 1 && r.left < box.right - by && r.right > box.left + by && r.top < box.bottom - by && r.bottom > box.top + by;
  for (const el of all(root, KEYS)) if (over(el.getBoundingClientRect(), 1)) return true;
  // only the words of the boxes that she touches are looked at
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeType === 3 ? (n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT)
    : n.matches('.d-guide, [data-light], .d-scene, script, style') || n.hidden || (n.getClientRects().length && getComputedStyle(n).display !== 'contents' && !over(n.getBoundingClientRect()) && getComputedStyle(n).overflow !== 'visible') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP) });
  const range = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) { range.selectNodeContents(n); for (const r of range.getClientRects()) if (over(r, 1)) return true; }
  return false;
}

// Where she may stand instead, best first: on the upper edge of the surface, from its right end to its left; then inside
// its right edge, beside the place. Never across an edge of a surface.
function* elsewhere(p, size, r, el) {
  const top = el.closest('.d-surface')?.getBoundingClientRect();
  if (top) for (let x = top.right - size.w * p.s - 14; x > Math.max(top.left, top.right - 420); x -= 22) yield { ...p, x, y: top.top - size.h * p.s + 6 };
  yield { ...p, x: (top?.right ?? innerWidth) - size.w * p.s * 0.8 - 6, y: r.top + r.height / 2 - size.h * p.s / 2, s: p.s * 0.8 };
}

// The guide stays while the screens of a lesson change, so she flies from the last screen's Next to the new screen's
// first move. follow(move): called by the screen after every drawing.
export function useStage(root, { look, light }) {
  const at = useRef(null);       // { x, y, s, name } where the guide stands now
  const move = useRef(null);     // his next move (app/core/move.js)

  // Where a look's guide stands for that move, or null when the place is out of sight
  function spot(G, name) {
    const found = G?.stand[name] && findPlace(root.current, name);
    if (!found) return null;
    const p = G.stand[name](found.r, found.right);
    const size = G.size;
    if (!size) return { ...p, name };
    const free = (q) => !lies(root.current, { left: q.x + 2 * q.s, top: q.y + 4 * q.s, right: q.x + (size.w - 2) * q.s, bottom: q.y + size.h * q.s });
    if (free(p)) return { ...p, name };
    for (const q of elsewhere(p, size, found.r, found.el)) if (free(q)) return { ...q, name };
    // no room by this move: she waits at the way on, where she always has her place
    const home = name !== 'next' && spot(G, 'next');
    return home ? { ...home, name } : null;
  }
  function stand({ jump = false } = {}) {
    const host = root.current;
    const guide = host?.querySelector('.d-guide');
    if (!guide) return;
    const { guide: G } = look;
    const to = spot(G, move.current);
    guide.toggleAttribute('data-here', !!to);
    if (!to) { at.current = null; return; }
    const from = at.current;
    const flame = (p) => ({ x: p.x + G.flame.x * p.s, y: p.y + G.flame.y * p.s });
    const lamps = all(host, '[data-light]').map((el) => ({ el, r: el.parentElement.getBoundingClientRect() }));
    const put = (p) => `translate(${p.x}px, ${p.y}px) scale(${p.s})`;
    const lay = (p, r) => { const f = flame(p); return `translate(${f.x - r.left}px, ${f.y - r.top}px)`; };
    guide.style.transform = put(to);
    for (const l of lamps) l.el.style.transform = lay(to, l.r);
    at.current = to;
    if (!from || Math.hypot(to.x - from.x, to.y - from.y) < 1) return;
    // a place that only moved (he scrolled, a panel grew) takes her along; another place is a flight
    if (jump || from.name === to.name || quietMotion()) return;
    const { path, ms } = G.fly(from, to);
    guide.animate(path.map((p) => ({ transform: put(p) })), { duration: ms });
    for (const l of lamps) l.el.animate(path.map((p) => ({ transform: lay(p, l.r) })), { duration: ms });
  }

  const now = useRef(stand);
  now.current = stand;
  const sized = useRef(null);
  useLayoutEffect(() => { at.current = null; stand({ jump: true }); }, [look, light]);
  useLayoutEffect(() => {
    let frame = 0;
    const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => now.current({ jump: true })); };
    const host = root.current;
    host.addEventListener('scroll', later, true);
    sized.current = new ResizeObserver(later);
    for (const el of all(host, '.d-surface')) sized.current.observe(el);
    document.fonts?.ready.then(later);
    return () => { cancelAnimationFrame(frame); host.removeEventListener('scroll', later, true); sized.current.disconnect(); };
  }, []);
  return {
    follow(name) {
      move.current = name;
      if (sized.current) for (const el of all(root.current, '.d-surface')) sized.current.observe(el);
      now.current();
    },
    // where the light of a look would burn now: the turn into that look opens there
    flameOf(id) {
      const G = deskLook(id).guide;
      const p = spot(G, move.current) || spot(G, 'run') || spot(G, 'next');
      return p && { x: p.x + G.flame.x * p.s, y: p.y + G.flame.y * p.s };
    },
  };
}

// Room left over under a short result: a look may show something there (data-spare on the desk). Measured only when the
// result has come to rest, so nothing jumps while a program runs.
// full: it prints on and on, so all the room is for the print.
export function useSpare(root, { quiet, full, deps }) {
  useLayoutEffect(() => {
    const desk = root.current?.querySelector('.d-desk');
    if (desk && full) desk.removeAttribute('data-spare');
    if (!desk || quiet) return;
    const settle = settler({ best: () => false });
    const look = () => {
      const said = desk.querySelector('.d-said');
      const program = desk.querySelector('.d-program');
      if (!said || !program) return;
      const css = getComputedStyle(said);
      const need = [...said.children].reduce((h, el) => h + (el.matches('.d-printed') && getComputedStyle(el).display !== 'none' ? el.scrollHeight : el.offsetHeight) + parseFloat(getComputedStyle(el).marginBottom) + parseFloat(getComputedStyle(el).marginTop), 0) + parseFloat(css.paddingTop) + parseFloat(css.paddingBottom);
      const above = said.getBoundingClientRect().top - desk.getBoundingClientRect().top;
      desk.toggleAttribute('data-spare', settle(desk.hasAttribute('data-spare'), desk.clientHeight - above - need > 170, question()));
    };
    look();
    const sized = new ResizeObserver(look);
    sized.observe(desk);
    return () => sized.disconnect();
  }, deps);
}

// ── the seam ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Pulls the width of the words; both looks lay their page out with the one number. Two clicks put it back.
const cut = (x) => document.documentElement.style.setProperty('--words', `${Math.max(28, Math.min(60, (x / innerWidth) * 100))}vw`);
export const seam = {
  onPointerDown(e) {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (m) => cut(m.clientX);
    el.onpointerup = () => { el.onpointermove = el.onpointerup = null; };
  },
  onDblClick() { document.documentElement.style.removeProperty('--words'); },
  onKeyDown(e) {
    const d = { ArrowLeft: -24, ArrowRight: 24 }[e.key];
    if (d) { e.preventDefault(); cut(e.currentTarget.getBoundingClientRect().left + d); }
  },
};

// ── the turn ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Words break differently in the two looks, so what is held is what he is reading: the paragraph at the top of the
// words, the line at the top of the program, and how far the result was scrolled.
function keepPlace(host, editor) {
  const words = host.querySelector('.d-read');
  const top = words.getBoundingClientRect().top;
  const block = words.scrollTop > 4 && all(words, 'p, li, h1, h2, pre, tr, .d-block').find((el) => el.getBoundingClientRect().bottom > top + 8);
  const r = block && block.getBoundingClientRect();
  const into = block && (top - r.top) / r.height;
  const cm = editor?.cm;
  const line = cm && cm.lineAtHeight(cm.getScrollInfo().top, 'local');
  const said = host.querySelector('.d-printed');
  const down = said && said.scrollHeight - said.scrollTop - said.clientHeight < 4;
  const deep = said && said.scrollTop / Math.max(1, said.scrollHeight - said.clientHeight);
  return () => {
    editor?.measure();
    if (cm) cm.scrollTo(null, line ? cm.heightAtLine(line, 'local') : 0);
    if (block) { const q = block.getBoundingClientRect(); words.scrollTop += q.top - top + into * q.height; }
    if (said) said.scrollTop = down ? said.scrollHeight : deep * (said.scrollHeight - said.clientHeight);
  };
}

// Changes the look: one attribute on the page, and the words that belong to a look. No part is made anew, so the text,
// the cursor, Undo, a program that is running and what he was reading all stay.
export function turnTo(id, { host, editor, from }) {
  const change = async () => {
    const back = keepPlace(host, editor);
    applyLook({ look: id });
    setSetting('look', id);
    await Promise.resolve();                 // the words of the look are drawn
    back();
  };
  if (!document.startViewTransition || quietMotion() || document.hidden) return change();
  const root = document.documentElement;
  root.dataset.turning = '';
  const view = document.startViewTransition(change);
  view.ready.then(() => {
    const t = deskLook(id).turn(from || { x: innerWidth / 2, y: 40 });
    root.animate(t.frames, { duration: t.ms, easing: t.ease, pseudoElement: '::view-transition-new(root)' });
  }).catch(() => {});
  return view.finished.finally(() => { delete root.dataset.turning; });
}
