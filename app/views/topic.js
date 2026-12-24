// A lesson of a course: the lesson page (desk/page.js) with what this learner has of it, or the page of a lesson that is
// not written yet. sample: a look inside a course before it is taken; nothing is saved.
import { html, useEffect, useLayoutEffect, useMemo, Icon } from '../lib.js';
import { emitMany, useStore, setSetting, setNote, getState, setReadOnly } from '../store.js';
import { reanchor, reanchorBlock } from '../core/migrate.js';
import { lessonLayout, finishEvents } from '../core/lesson.js';
import { ShortTag } from './more.js';
import { useCourse } from './use-course.js';
import { setCtx, setCheckMode } from './tutor.js';
import { go } from '../learner.js';
import { Button, EmptyState } from './kit.js';
import { LessonDesk } from './desk/page.js';
import { UnwrittenDesk } from './desk/unwritten.js';
import { deskLayout } from '../core/desk-layout.js';
import { hashOf } from '../core/util.js';

export function bridgesFor(derived, topic, migration, moved = null) {
  const blocks = new Set((topic.parts || []).flatMap((p) => p.beats.flatMap((b) => b.blocks.map((x) => x.id))));
  const place = (a) => (a && !blocks.has(a.block) ? reanchorBlock(a, moved) : a);
  return Object.values(derived.bridges).map((br) => ({ ...br, id: br.block.id, anchor: place(br.anchor?.block ? br.anchor : migration ? reanchor(br.block.anchor, migration) : null) }))
    .filter((br) => br.anchor && (br.anchor.topic === topic.id || blocks.has(br.anchor.block)));
}

function useSampleMode(on) {
  useLayoutEffect(() => {
    if (!on) return undefined;
    setReadOnly(true);
    setCheckMode(true);
    return () => { setReadOnly(false); setCheckMode(false); };
  }, [on]);
}

// stop: where in the lesson the address points, for a lesson on the desk (app/views/desk/page.js)
export function LessonPage({ courseId, topicId, stop, sample = false }) {
  const c = useCourse(courseId);
  const { derived, content, state } = useStore();
  const topic = c?.atlas[topicId];
  const L = useMemo(() => (topic && topic.status !== 'stub' ? lessonLayout(topic) : null), [topic]);
  const D = useMemo(() => L && deskLayout(topic), [topic, L]);
  useSampleMode(sample);
  useEffect(() => { if (!sample && c && state.settings.course !== courseId) setSetting('course', courseId); }, [courseId]);
  // before the page's own effects: it says which screen he is on
  useLayoutEffect(() => setCtx({ topic: topicId, course: courseId, layer: null, beat: L?.beat?.id || null, beatTitle: L?.beat?.title || '', block: null, section: topic ? topic.title : topicId, selection: '', blockIndex: -1 }), [topicId]);
  useEffect(() => {
    if (sample) return undefined;
    const h = (e) => { const key = `${topicId}:${e.detail.beat}`; const prev = getState().notes[key]?.text; setNote(key, `${prev ? `${prev}\n\n` : ''}> ${e.detail.quote}`, { topic: topicId, beat: e.detail.beat, title: topic?.title }); };
    window.addEventListener('adhy:note', h);
    return () => window.removeEventListener('adhy:note', h);
  }, [topicId]);
  if (!c || !c.course.placements[topicId]) return html`<div class="page v2-page narrow"><${EmptyState} title="We couldn't find that lesson" action=${html`<${Button} href="#/">Go home</${Button}>`} /></div>`;
  const preview = `#/preview/${courseId}`;
  if (!L) {
    const t = c.model.topics[topicId];
    return html`<${UnwrittenDesk} key=${topicId} courseId=${courseId} topicId=${topicId} title=${t?.title || topicId} kcs=${t?.kcs} sample=${sample} preview=${preview} />`;
  }
  const bridges = sample ? [] : bridgesFor(derived, topic, c.migration, c.reanchor);
  const known = new Set(L.beats.flatMap((b) => b.blocks.map((x) => x.id)));
  const orphans = bridges.filter((b) => !known.has(b.anchor.block));
  const tp = derived.E.topics[topicId];
  const gap = (content.courses.queue?.summary?.gaps || []).some((g) => g.topic === topicId);
  const short = topic.edition === 'short' && html`<p class="short-note small"><${ShortTag} /> <span class="muted">The fuller lesson is being written. What you do here counts.</span></p>`;
  const notes = html`${short}${sample && html`<p class="sample-note small" data-testid="sample-note"><${Icon} name="eye" size=${14} /> A look inside this course. Nothing here is saved, and the course doesn't start until you choose to.</p>`}
    ${gap && html`<p class="heads-up small" data-testid="heads-up"><${Icon} name="shield" size=${14} /> Parts of this lesson are still being double-checked. If something looks off, raise a doubt.</p>`}`;
  const end = () => {
    if (sample) { location.hash = preview; return; }
    const evs = finishEvents(topic, { beats: tp?.beats || new Set(), parts: tp?.parts || new Set() });
    if (evs.length) emitMany(evs);
    go(courseId, `#/lamp/${courseId}/${topicId}`);
  };
  return html`<${LessonDesk} key=${`${courseId}:${topicId}:${hashOf([topic.format, topic.recall, topic.screens, topic.hook, topic.flow])}`} courseId=${courseId} courseTitle=${c.course.title} topicId=${topicId} topic=${topic} L=${D} sample=${sample} bridges=${bridges} orphans=${orphans}
    wanted=${stop} base=${sample ? `#/sample/${courseId}/${topicId}` : `#/c/${courseId}/t/${topicId}`} notes=${short || sample || gap ? notes : null} finish=${end} finished=${!!tp?.beats?.has(L.beat?.id)} carriedSigs=${c.reanchor?.cells?.[topicId]} />`;
}
