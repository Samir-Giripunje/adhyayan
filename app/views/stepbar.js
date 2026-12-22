// The bottom step bar on learning screens (lesson, practice, Try it, Lab): Previous · the current unit's steps as
// dots with their state shapes · Ask Diya · Next, naming where it goes. On a phone the dots become "Unit step 3 of 7"
// and the doubt button lives here, so the floating one never covers the content.
// It only shows where things are. What Next does is the page's call (a lesson's practice, #/next, …); with no call
// from the page it opens the next step on the path. It never redirects anywhere by itself.
import { html, cx, Icon } from '../lib.js';
import { useStore } from '../store.js';
import { stepBar, SHAPE_LABEL, nextLabel } from '../core/steps.js';
import { useJustDone } from './moments.js';
import { sectionsOf } from '../core/sections.js';
import { onwardFrom, nextFor, go } from '../learner.js';
import { openTutor, useCheckMode, TutorAvatar, askWords } from './tutor.js';
import { Button } from './kit.js';

export const formatOfFor = (content, courseId) => {
  const byId = Object.fromEntries(sectionsOf(content, courseId).map((s) => [s.id, s]));
  return (id) => byId[id]?.tryit?.format || byId[id]?.brief?.format || null;
};

// What "what's next" for the course is called and where it goes (the same words as the result screens' Next link).
// `after`: the lessons just left; when those are ahead of the plan, `plan` is the way back to it.
export function courseNext(courseId, after = null) {
  const { n, ahead } = onwardFrom(courseId, after);
  if (ahead) return { label: ahead.label, href: ahead.href, n, plan: { label: `Back to your plan: ${n.copy.title}`, href: `#/next/${courseId}` } };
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

// While a step bar is on screen the floating doubt button hides and the page keeps room for the bar. That is pure
// CSS (body:has(.stepbar)), so it holds from the first paint, with no class to add or forget.
// here: { type: 'lesson' | 'activity', id } or { type: 'lab', unit }. next: { label, href?, onClick?, testid?, primary? }.
export function StepBar({ courseId, here, next = null, where = null }) {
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
      ${m.prev ? html`<${Button} variant="ghost" class="sb-prev" href=${m.prev.href} onClick=${(e) => open(e, m.prev.href)} title=${`${m.prev.tag} · ${m.prev.title}`} data-testid="step-prev"><${Icon} name="chevl" size=${16} /><span class="sb-word">Previous</span></${Button}>` : html`<span class="sb-prev sb-none"></span>`}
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
