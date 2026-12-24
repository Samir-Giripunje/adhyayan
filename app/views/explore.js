import { html, Icon } from '../lib.js';
import { useStore } from '../store.js';
import { withDepth } from '../core/diffs.js';
import { levelsOf } from '../core/next.js';
import { handsOnCount, writtenLessons } from '../core/steps.js';
import { useSketchSource } from '../sketch-source.js';
import { weeksFor, hoursFor, goalLineOf } from './preview.js';
import { Card, Skeleton, SkeletonText, useEnter, enterStyle } from './kit.js';
import { cx } from '../lib.js';

const SAMPLE_DAILY = 60;
export const shortTitle = (title) => title.split(':')[0].trim();
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
export function briefGoal(course) {
  const last = course.outcomes[course.outcomes.length - 1]?.text;
  return last ? `By the end, you can ${lower(last.split(/:\s| via | — /)[0].trim())}.` : goalLineOf(course);
}
export const unstarted = (content, started) => (content.courses.ids || []).filter((id) => !started.includes(id));

// What a course holds, by step type, so catalogue cards can be compared: lessons, practice questions, hands-on tasks
// (Try its and Lab exercises, respecting the course's practice profile: core/steps.js handsOnCount) and unit tests.
export function courseCounts(content, courseId, route, course) {
  const c = content.courses.courses[courseId];
  const items = content.courses.atlas.items;
  const practice = route.reduce((a, t) => a + (items[t] || []).filter((x) => x.kind !== 'code').length, 0);
  const handsOn = handsOnCount(c);
  const tests = new Set(route.map((t) => course.placements[t]?.unit).filter(Boolean)).size;
  const projects = [...new Set(route.map((t) => course.placements[t]?.unit).filter(Boolean))].filter((u) => c?.units?.[u]?.capstone?.prompt_md).length;
  return { lessons: route.length, practice, projects, handsOn, tests };
}

export function cardFacts(src, atlas, content = null, courseId = null) {
  const { course, architect } = src;
  const depth = course.goal.depth;
  const { ids: route, hours: lessonTime } = writtenLessons(atlas, withDepth(course, depth).committed_route.topics);
  const stubs = Object.fromEntries(architect.flatMap((p) => p.topics.map((t) => [t.id, t])));
  const first = route[0];
  const lesson = first && atlas[first];
  return {
    title: shortTitle(course.title),
    goal: briefGoal(course),
    levels: levelsOf({ stages: course.stages, unitOrder: course.stages.flatMap((s) => s.units), target: course.goal.target }).map((l) => l.name),
    topics: route.length,
    weeks: weeksFor(src, depth, SAMPLE_DAILY),
    hours: lessonTime ?? hoursFor(src, depth),
    lessonTime: lessonTime != null,
    counts: content ? courseCounts(content, courseId, route, course) : null,
    first: first ? { id: first, title: stubs[first]?.title || lesson?.title || first, ready: !!lesson && lesson.status !== 'stub' } : null,
  };
}

// A course's emblem: a ring and its initials in one of six tints, so courses stop looking identical.
const SMALL = new Set(['and', 'for', 'the', 'of', 'a', 'an', 'to', 'in', 'with']);
export function initials(title) {
  const words = shortTitle(title).replace(/\(.*?\)/g, '').split(/\s+/).filter(Boolean);
  const caps = words.find((w) => /^[A-Z0-9]{2,4}$/.test(w));
  if (caps) return caps;
  return words.filter((w) => !SMALL.has(w.toLowerCase())).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}
export const tintOf = (index) => ((index % 6) + 6) % 6;
export function Emblem({ title, index = 0, size = 48 }) {
  return html`<span class=${`emblem tint-${tintOf(index)}`} style=${`--em-size:${size}px`} aria-hidden="true">
    <svg viewBox="0 0 48 48"><circle class="em-ring" cx="24" cy="24" r="21" /><circle class="em-arc" cx="24" cy="24" r="21" pathLength="100" /></svg>
    <span class="em-glyph" data-glyph=${initials(title)}></span></span>`;
}

const plural = (n, w, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;

// Kept for the build card's art (a course still being made has no facts yet).
export const COVERS = [
  html`<svg viewBox="0 0 320 88" preserveAspectRatio="xMidYMid slice"><g class="cv-line"><path d="M40 60 L112 30 L186 54 L262 22 L300 48" /><path d="M112 30 L150 76" /><path d="M186 54 L226 80" /></g><g class="cv-node"><circle cx="40" cy="60" r="5" /><circle cx="112" cy="30" r="6" /><circle cx="186" cy="54" r="5" /><circle cx="262" cy="22" r="6" /><circle cx="300" cy="48" r="4" /><circle cx="150" cy="76" r="3.5" /><circle cx="226" cy="80" r="3.5" /></g></svg>`,
  html`<svg viewBox="0 0 320 88" preserveAspectRatio="xMidYMid slice"><g class="cv-dot">${Array.from({ length: 40 }, (_, i) => html`<circle cx=${18 + (i % 10) * 32} cy=${14 + Math.floor(i / 10) * 20} r="2" />`)}</g><g class="cv-line"><path d="M210 74 L274 18" /><path d="M210 74 L292 54" /></g><g class="cv-node"><circle cx="274" cy="18" r="5" /><circle cx="292" cy="54" r="5" /><circle cx="210" cy="74" r="3.5" /></g></svg>`,
  html`<svg viewBox="0 0 320 88" preserveAspectRatio="xMidYMid slice"><g class="cv-line"><rect x="196" y="10" width="108" height="68" rx="14" /><rect x="214" y="22" width="72" height="44" rx="10" /><rect x="232" y="34" width="36" height="20" rx="6" /></g><g class="cv-node"><circle cx="250" cy="44" r="4" /></g><g class="cv-dot"><circle cx="40" cy="30" r="2" /><circle cx="64" cy="58" r="2" /><circle cx="96" cy="26" r="2" /></g></svg>`,
];

// A catalogue card: the kit's interactive Card (it lifts under a pointer). The title is the card's one link and it
// stretches over the whole card; the sample-lesson link sits above it. data-vt: its title morphs into the preview's.
export function ExploreCard({ courseId, index, testid = 'explore-card', style = null, enter = null }) {
  const { content } = useStore();
  const src = useSketchSource(courseId);
  const title = content.courses.courses[courseId].course.title;
  const st = [style, enter != null && enterStyle(enter)].filter(Boolean).join(';') || null;
  const ec = cx(`explore-card tint-${tintOf(index)}`, enter != null && 'enter-item');
  if (!src || src.error) return html`<${Card} as="article" class=${cx(ec, 'loading')} style=${st} data-course=${courseId} aria-busy="true"><div class="ec-top"><${Emblem} title=${title} index=${index} /><${Skeleton} w="56px" /></div><h3 class="ec-title">${shortTitle(title)}</h3><${SkeletonText} lines=${2} /><${Skeleton} w="40%" /></${Card}>`;
  const f = cardFacts(src, content.courses.atlas.topics, content, courseId);
  const href = `#/preview/${courseId}`;
  const k = f.counts;
  return html`<${Card} variant="interactive" as="article" class=${ec} style=${st} data-testid=${testid} data-course=${courseId} data-vt-scope>
    <div class="ec-top"><${Emblem} title=${title} index=${index} /><span class="ec-kind">Course</span></div>
    <h3 class="ec-title" data-vt=${`course:${courseId}`}><a class="ec-open stretch" href=${href} data-testid="explore-open">${f.title}</a></h3>
    <p class="ec-goal">${f.goal}</p>
    ${k && html`<ul class="ec-counts" aria-label="What is in it">
      ${k.practice > 0 && html`<li title="Practice questions"><${Icon} name="target" size=${14} /><b>${k.practice}</b> practice</li>`}
      ${k.projects > 0 && html`<li title="Projects you build on your own"><${Icon} name="trophy" size=${14} /><b>${k.projects}</b> ${k.projects === 1 ? 'project' : 'projects'}</li>`}
      ${k.handsOn > 0 && html`<li title="Hands-on tasks"><${Icon} name="terminal" size=${14} /><b>${k.handsOn}</b> hands-on</li>`}
      ${k.tests > 0 && html`<li title="Unit tests"><${Icon} name="shield" size=${14} /><b>${k.tests}</b> ${k.tests === 1 ? 'test' : 'tests'}</li>`}
    </ul>`}
    <ol class="ec-levels" aria-label="Levels">${f.levels.map((l) => html`<li>${l}</li>`)}</ol>
    <p class="ec-meta small" data-testid="explore-meta">${plural(f.topics, 'lesson')} · about ${`${f.hours} h${f.lessonTime ? ' of lessons' : ''}`}</p>
    ${f.first && html`<p class="ec-first small"><span>First lesson</span><b>${f.first.title}</b></p>`}
    ${f.first?.ready && html`<a class="ec-sample" href=${`#/sample/${courseId}/${f.first.id}`} data-testid="sample-lesson">See a sample lesson <${Icon} name="arrow" size=${13} /></a>`}
  </${Card}>`;
}

// A grid with no holes: 3 columns when the count divides by 3, 2 when it divides by 2, and otherwise the last card
// stretches over what is left of its row.
export function gridCols(n) { return n <= 1 ? 1 : n % 3 === 0 ? 3 : n % 2 === 0 ? 2 : 3; }
export function spanOf(i, n, cols) {
  const rest = n % cols;
  return rest && i === n - 1 ? `--span: ${cols - rest + 1}` : null;
}

export function ExploreRow({ ids }) {
  const { content } = useStore();
  if (!ids.length) return null;
  const cols = gridCols(ids.length);
  const enter = useEnter();
  return html`<section class="explore" data-testid="explore" aria-labelledby="explore-h">
    <div class="section-h"><h2 class="h-sm" id="explore-h">Ready to start</h2><span class="small muted">${plural(ids.length, 'course')} on this computer</span></div>
    <div class=${cx(`explore-grid cols-${cols}`, enter && 'enter-on')}>${ids.map((id, i) => html`<${ExploreCard} key=${id} courseId=${id} index=${content.courses.ids.indexOf(id)} style=${spanOf(i, ids.length, cols)} enter=${i} />`)}</div>
  </section>`;
}
