// Page changes with the View Transitions API. On a route change the old page cross-fades into the new one with a
// small rise (CSS in app/css/base.css, 200 ms in all). Where the same thing is on both pages, it morphs: an element
// marked data-vt="<key>" on the old page (the one the learner clicked, or the page's own title) and the element with
// the same key on the new page share one view-transition-name for that one change. Keys used: course:<id> (a course
// card or row → the course or preview title) and lesson:<id> (a map node, an outline row or the topic drawer → the
// lesson title). A data-vt-scope container (a card, a row, the drawer) lends its data-vt to any click inside it.
//
// Never: inside a test, check or practice run (focus and speed matter there), while a dialog or sheet is up,
// under reduced motion, in plain mode, or in a browser without the API (it just switches at once). Nothing waits on it: input is never held for longer
// than the page takes to render, and a safety timeout releases it.
import { getState } from './store.js';

const SAFETY_MS = 300;
const WATCHDOG_MS = 700;
let committed = null;
let current = null;
let picked = null;

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    const scope = t.closest('[data-vt-scope]');
    const el = t.closest('[data-vt]') || scope?.querySelector('[data-vt]');
    picked = el ? { el, at: performance.now() } : null;
  }, true);
}

export function quietMotion() {
  if (getState()?.settings?.plain || document.body.classList.contains('plain-mode')) return true;
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

const partsOf = (hash) => hash.replace(/^#\/?/, '').split('/').filter(Boolean);

// A unit's room: it is drawn from a picture kept ready, and going in must cost nothing (the way in is the house's own zoom).
export const isRoom = (parts) => parts.length === 4 && parts[0] === 'c' && parts[2] === 'u';

// A run: a test, a quick check, a practice set, recall, a placement check. Focus and speed matter there.
export function isRun(parts) {
  const [a, b, c, , e] = parts;
  if (a === 'test') return b !== 'start';
  if (a === 'analysis') return c === 'retry';
  if (a === 'practice') return !['start', 'done'].includes(b);
  if (a === 'bank') return e !== 'result';
  return ['check', 'review', 'more', 'placement'].includes(a);
}

const onScreen = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
};

function heroSource() {
  const recent = picked && performance.now() - picked.at < 1500 && picked.el.isConnected ? picked.el : null;
  picked = null;
  const el = recent || document.querySelector('.app-body h1[data-vt]');
  return el && onScreen(el) ? el : null;
}

// The page has rendered the new route (App calls this from a layout effect, after scrolling to the top).
export function routeCommitted() {
  const f = committed;
  committed = null;
  f?.();
}

// Switch to `hash` by calling apply(hash); with a view transition when it is allowed.
export function changeRoute(hash, apply) {
  const prev = current;
  current = hash;
  const from = prev == null ? null : partsOf(prev);
  const to = partsOf(hash);
  const same = from && from.join('/') === to.join('/');
  // A dialog, a sheet or a layer that is still leaving means the change comes from inside it: switch at once, so the
  // layer and the page never animate against each other. (An open side drawer is fine: its title morphs.)
  const layered = !!document.querySelector('.ov[data-modal="true"], .ov[data-state="closing"]');
  if (!from || same || layered || typeof document.startViewTransition !== 'function' || document.visibilityState !== 'visible' || quietMotion() || isRun(from) || isRun(to) || isRoom(to)) {
    committed = null;
    apply(hash);
    return null;
  }
  const src = heroSource();
  const key = src?.dataset.vt;
  if (src) src.style.viewTransitionName = 'vt-hero';
  let dst = null;
  // While the new page is waiting for its first frame (a frame or so), <html data-route-pending> says so: the old page
  // is still in the DOM until then (tests wait on it; nothing in the app reads it).
  const root = document.documentElement;
  root.dataset.routePending = '';
  const vt = document.startViewTransition(() => new Promise((resolve) => {
    const t = setTimeout(resolve, SAFETY_MS);
    committed = () => { clearTimeout(t); resolve(); };
    apply(hash);
  }).then(() => {
    delete root.dataset.routePending;
    if (!key) return;
    if (src) src.style.viewTransitionName = '';
    dst = [...document.querySelectorAll(`[data-vt="${CSS.escape(key)}"]`)].find(onScreen) || null;
    if (dst) dst.style.viewTransitionName = 'vt-hero';
  }));
  // A watchdog: a page change never holds the page for long. If the transition has not finished shortly after its
  // planned 200 ms (a stalled animation, a busy tab), it is skipped, which shows the new page at once.
  const watchdog = setTimeout(() => { try { vt.skipTransition(); } catch { /* already done */ } }, WATCHDOG_MS);
  vt.finished.catch(() => {}).finally(() => clearTimeout(watchdog));
  vt.updateCallbackDone.catch(() => {}).finally(() => { delete root.dataset.routePending; });
  vt.ready.catch(() => {});
  vt.finished.catch(() => {}).finally(() => { if (src) src.style.viewTransitionName = ''; if (dst) dst.style.viewTransitionName = ''; });
  return vt;
}

// Set the starting route without a transition (boot).
export function initRoute(hash) { current = hash; }
