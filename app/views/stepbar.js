// The bottom step bar on learning screens (lesson, practice, Try it, Lab): Previous · the current unit's steps as
// dots with their state shapes · Ask Diya · Next, naming where it goes. On a phone the dots become "Unit step 3 of 7"
// and the doubt button lives here, so the floating one never covers the content.
// It only shows where things are. What Next does is the page's call (a lesson's practice, #/next, …); with no call
// from the page it opens the next step on the path. It never redirects anywhere by itself.
import { html, cx, Icon, useState, useEffect, useRef } from '../lib.js';
import { useStore } from '../store.js';
import { stepBar, SHAPE_LABEL, nextLabel } from '../core/steps.js';
import { earlierWords } from '../core/next.js';
import { useJustDone } from './moments.js';
import { sectionsOf } from '../core/sections.js';
import { onwardFrom, nextFor, go } from '../learner.js';
import { quietMotion } from '../motion.js';
import { openTutor, useCheckMode, TutorAvatar, askWords } from './tutor.js';
import { Button } from './kit.js';

export const formatOfFor = (content, courseId) => {
  const byId = Object.fromEntries(sectionsOf(content, courseId).map((s) => [s.id, s]));
  return (id) => byId[id]?.tryit?.format || byId[id]?.brief?.format || null;
};

// What "what's next" for the course is called and where it goes (the same words as the result screens' Next link).
// `after`: the lessons just left; when those are ahead of the plan, `plan` is the way back to it.
export function courseNext(courseId, after = null, opts) {
  const { n, ahead } = onwardFrom(courseId, after, opts);
  if (ahead) return { label: ahead.label, href: ahead.href, n, plan: { label: earlierWords(n), href: `#/next/${courseId}` } };
  const label = n.item ? `Next: ${n.copy.title}` : n.unwritten ? 'Next lesson' : n.later ? `Next time: ${n.later.title}` : 'Back to your course';
  return { label, href: `#/next/${courseId}`, n };
}

function Dot({ s, fresh }) {
  const label = `${s.tag} · ${s.title} · ${SHAPE_LABEL[s.shape] || ''}`;
  const body = html`<span class=${cx('sb-shape', `shape-${s.shape}`, fresh && 'just-done')} aria-hidden="true"></span>`;
  return s.href && s.shape !== 'current'
    ? html`<a class="sb-dot" href=${s.href} title=${label} aria-label=${label}>${body}</a>`
    : html`<span class="sb-dot" title=${label} aria-label=${label} aria-current=${s.shape === 'current' ? 'step' : undefined} role="img">${body}</span>`;
}

// "Previous" inside a lesson goes back one screen of the lesson, not to the step before it in the unit. The lesson keeps
// every screen it has shown on the one page, so "back" is a scroll to the screen before the one being read. That is the
// screen the lesson last took the learner to (`at`, its data-part) while it is still in view, else the last one that
// starts in the top half of the window. Returns the function that goes back, or null when there is nothing before it.
const PARTS = '[data-part], [data-testid="recall"]';
export function useScreenBack(rootRef, at) {
  const cursor = useRef(null);
  const [can, setCan] = useState(false);
  const parts = () => [...(rootRef.current?.querySelectorAll(PARTS) || [])].filter((e) => !e.parentElement.closest('[data-part]'));
  const current = (list) => {
    const seen = (e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.top < innerHeight - 100 && r.bottom > 100; };
    const kept = list.indexOf(cursor.current);
    if (kept >= 0 && seen(list[kept])) return kept;
    let found = -1;
    list.forEach((e, i) => { const r = e.getBoundingClientRect(); if (r.height > 0 && r.top < innerHeight / 2) found = i; });
    return found < 0 ? 0 : found;
  };
  const check = () => { const list = parts(); setCan(list.length > 1 && current(list) > 0); };
  useEffect(() => {
    cursor.current = parts().find((e) => e.dataset.part === String(at)) || null;
    check();
  }, [at]);
  useEffect(() => {
    let id = 0;
    const later = () => { if (!id) id = requestAnimationFrame(() => { id = 0; check(); }); };
    addEventListener('scroll', later, { passive: true });
    addEventListener('resize', later);
    return () => { removeEventListener('scroll', later); removeEventListener('resize', later); cancelAnimationFrame(id); };
  }, []);
  if (!can) return null;
  return () => {
    const list = parts();
    const to = list[current(list) - 1];
    if (!to) return;
    // a finished part, or a screen that was skipped, is folded: open what hides it
    for (let d = to.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
    cursor.current = to;
    to.querySelector('[data-part-heading]')?.focus({ preventScroll: true });
    to.scrollIntoView({ behavior: quietMotion() ? 'auto' : 'smooth', block: 'start' });
    check();
  };
}

// A step by its kind and title; a test or a project with no title of its own is named once.
const placeName = (s) => (s.title === s.tag ? s.tag : s.title === 'Your project' ? s.title : `${s.tag}: ${s.title}`);

// While a step bar is on screen the floating doubt button hides and the page keeps room for the bar. That is pure
// CSS (body:has(.stepbar)), so it holds from the first paint, with no class to add or forget.
// here: { type: 'lesson' | 'activity', id } or { type: 'lab', unit }. next: { label, href?, onClick?, testid?, primary? }.
// lesson: { back } on a lesson page. back() goes to the screen before (useScreenBack); when it is null, Previous leaves
// the lesson, so it names where it goes.
export function StepBar({ courseId, here, next = null, where = null, lesson = null }) {
  const { content, derived, state } = useStore();
  const check = useCheckMode();
  const path = derived.models[courseId] ? nextFor(courseId).path : null;
  const fresh = useJustDone(courseId, path);
  if (!path) return null;
  const m = stepBar(path, courseId, here, formatOfFor(content, courseId)) || (next ? { unit: null, steps: [], index: -1, prev: null, next: null } : null);
  if (!m) return null;
  const cur = m.steps[m.index];
  // the unit's place, worded apart from a lesson's own "Part 1 of 7" so the two counters never read alike
  // (on a narrow window the bar has room for "Step 3 of 7" only)
  const count = m.index >= 0 ? html`<span class="sb-count-w">Unit step</span><span class="sb-count-n">Step</span> ${m.index + 1} of ${m.steps.length}` : m.steps.length ? `${m.steps.length} steps in this unit` : '';
  const title = where || (cur ? (cur.type === 'project' && cur.title === 'Your project' ? cur.title : `${cur.tag} · ${cur.title}`) : m.unit ? `Hands-on · ${m.unit.title}` : '');
  const nx = next || (m.next && { label: nextLabel(m.next, cur?.title), href: m.next.href });
  const ask = askWords(!!state.settings.plain);
  const open = (e, href) => { e.preventDefault(); go(courseId, href); };
  return html`<nav class="stepbar" aria-label="Steps in this unit" data-testid="stepbar">
    <div class="sb-in">
      ${lesson?.back ? html`<${Button} variant="ghost" class="sb-prev" onClick=${lesson.back} title="The screen before this one" data-testid="screen-prev"><${Icon} name="chevl" size=${16} /><span class="sb-word">Previous</span></${Button}>`
        : lesson && m.prev ? html`<${Button} variant="ghost" class="sb-prev sb-leave" href=${m.prev.href} onClick=${(e) => open(e, m.prev.href)} title=${`Leaves this lesson for ${placeName(m.prev)}`} data-testid="step-prev"><${Icon} name="chevl" size=${16} /><span class="sb-prev-label">${placeName(m.prev)}</span></${Button}>`
        : m.prev ? html`<${Button} variant="ghost" class="sb-prev" href=${m.prev.href} onClick=${(e) => open(e, m.prev.href)} title=${`${m.prev.tag} · ${m.prev.title}`} data-testid="step-prev"><${Icon} name="chevl" size=${16} /><span class="sb-word">Previous</span></${Button}>` : html`<span class="sb-prev sb-none"></span>`}
      <div class="sb-mid">
        <div class="sb-dots" role="list">${m.steps.map((s) => html`<span role="listitem" key=${s.key}><${Dot} s=${s} fresh=${fresh.has(s.key)} /></span>`)}</div>
        <div class="sb-where"><span class="sb-count" data-testid="step-count">${count}</span><span class="sb-title">${title}</span>${m.unit && html`<span class="sb-unit">Unit ${m.unit.n} · ${m.unit.title}</span>`}</div>
      </div>
      ${!check && html`<${Button} variant="ghost" class="sb-ask" data-testid="step-ask" aria-label=${ask.label} onClick=${() => openTutor()}><${TutorAvatar} size=${22} /><span class="sb-word">${ask.text}</span></${Button}>`}
      ${nx && (nx.onClick
        ? html`<${Button} variant=${nx.primary ? 'primary' : 'secondary'} class=${cx(!nx.primary && 'sb-neutral', 'sb-next')} data-testid=${nx.testid || 'step-next'} onClick=${nx.onClick} title=${nx.label} iconRight="chev"><span class="sb-next-label">${nx.label}</span></${Button}>`
        : html`<${Button} variant=${nx.primary ? 'primary' : 'secondary'} class=${cx(!nx.primary && 'sb-neutral', 'sb-next')} data-testid=${nx.testid || 'step-next'} href=${nx.href} onClick=${(e) => open(e, nx.href)} title=${nx.label} iconRight="chev"><span class="sb-next-label">${nx.label}</span></${Button}>`)}
    </div>
  </nav>`;
}
