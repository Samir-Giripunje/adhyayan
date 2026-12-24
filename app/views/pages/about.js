// The panel of one step of a course: what it holds, how far it is, what a unit's test still waits for, and the key that
// opens it. The page of all lessons opens it from a step's "about", the page of a unit from its test. No "Done" key: done
// comes from checked work, never from a tick.
import { html, useLayoutEffect, useRef, cx, Md } from '../../lib.js';
import { useStore, todayIndex } from '../../store.js';
import { unitTestState, topicNeed, lessonNote, testShort, testLine, needWords, leftWords } from '../../core/unittest.js';
import { evidenceState, XP } from '../../core/evidence.js';
import { sectionsOf, formatOfFor } from '../../core/sections.js';
import { stepsOf, nodeKey, reviewTopics, openHref, openLabel, stateWords, answerLine, learnLines } from '../../core/step.js';
import { World } from '../../looks/pages.js';
import { useLight } from '../../looks/theme.js';
import { go, testHrefFor } from '../../learner.js';
import { openTutor, setCtx, TutorAvatar, askWords } from '../tutor.js';
import { LessonState, stateOf } from '../generate.js';
import { ShortTag } from '../more.js';
import { Overlay, IconButton, Tag, Button } from '../kit.js';

// step: its key (core/step.js: "lesson:<topic>", "activity:<section>", "project:<unit>", "test:<unit>"), or null: closed.
export function AboutStep({ courseId, view, n, step: asked, lessons, onClose }) {
  const step = asked && n.path.levels.some((l) => l.units.some((u) => u.nodes.some((x) => (x.type === 'test' ? `test:${u.id}` : nodeKey(x)) === asked))) ? asked : null; // an old address may name a step this course has no more
  const last = useRef(step);
  const quiet = useRef(false); // Diya takes over: the panel leaves at once
  if (step) { last.current = step; quiet.current = false; }
  if (!last.current) return null;
  return html`<${Overlay} open=${!!step} onClose=${() => onClose()} variant="drawer" exit=${!quiet.current} returnFocus=${false} initialFocus=${false}
      panelTag="aside" class="about-step" labelledby="about-title" rootProps=${{ 'data-testid': 'drawer-wrap' }} panelProps=${{ 'data-testid': 'topic-drawer', 'data-node': last.current }}>
    <${Body} courseId=${courseId} view=${view} n=${n} step=${last.current} lessons=${lessons} onClose=${(o) => { quiet.current = !!o?.keepFocus; onClose(o); }} />
  </${Overlay}>`;
}

const Block = ({ head, items, testid }) => html`<section class="ab-part" data-testid=${testid}><h3>${head}</h3><ul>${items}</ul></section>`;

function statementsOf(content, ids) {
  const all = Object.values(content.courses.atlas.topics).flatMap((t) => t.kcs || []);
  return (ids || []).map((id) => all.find((k) => k.id === id)?.statement).filter(Boolean);
}

function Body({ courseId, view, n, step, lessons, onClose }) {
  const { content, derived, state } = useStore();
  const { model } = n;
  const x = stepsOf(n.path, { formatOf: formatOfFor(content, courseId), review: reviewTopics(model, n.plan) })[step];
  const head = useRef();
  const th = useLight();
  // the title has the focus the moment the panel paints: a quick Enter then Escape still closes it
  useLayoutEffect(() => { head.current?.focus({ preventScroll: true }); }, [step]);
  if (!x) return null;
  const lesson = x.type === 'lesson';
  const topic = lesson ? content.courses.atlas.topics[x.id] : null;
  const ev = lesson ? evidenceState(derived.E, x.id, model.info[x.id]) : null;
  const section = x.type === 'activity' ? sectionsOf(content, courseId).find((s) => s.id === x.id) : null;
  const unit = n.path.levels.flatMap((l) => l.units).find((u) => u.id === x.unit);
  const day = todayIndex();
  const test = x.type === 'test' ? unitTestState(model, derived.E, x.unit, day) : null;
  const href = openHref(x, courseId, test ? testHrefFor(n, derived.E, courseId, x.unit) : null);
  const note = lesson && x.state !== 'done' ? lessonNote(model, derived.E, x.id) : null;
  const need = lesson && !x.unwritten ? topicNeed(model, derived.E, x.id) : null;
  // a test the plan has not listed but the learner may take says so; a passed or taken one says that
  const words = test ? (test.status === 'taken' ? stateWords(x) : testShort(test, day)) : note || stateWords(x, ev);
  // what a lesson concludes is for after it; before it, the headings of its screens say what comes without saying how it ends
  const read = lesson ? x.state === 'done' || derived.E.topics[x.id]?.studiedDay != null : x.state === 'done';
  const learnt = !read ? [] : lesson ? (topic ? learnLines(topic) : (model.info[x.id]?.kcStatements || [])) : x.type === 'activity' ? statementsOf(content, section?.brief?.kcs) : [];
  const inShort = read && topic && !x.unwritten ? answerLine(topic) : null;
  const heads = !read && lesson ? (topic?.screens || []).map((s) => s.title).filter(Boolean) : [];
  const after = x.anchor ? model.info[x.anchor]?.title : null;
  const xp = read ? 0 : lesson && !x.unwritten && model.info[x.id]?.n != null ? XP.firstPass(model.info[x.id]) : x.type === 'project' ? XP.project : 0;
  const ask = askWords(!!state.settings.plain);
  const askDiya = () => {
    setCtx({ topic: lesson ? x.id : x.anchor || null, course: courseId, layer: null, beat: null, beatTitle: '', section: test ? `Unit ${x.unitN} · ${x.unitTitle}` : x.title, selection: '' });
    onClose({ keepFocus: true });
    openTutor({});
  };
  const room = view.story.byId[x.unit];
  return html`${room && html`<${World} of="sign" view=${view} unit=${room} th=${th} />`}<header class="ab-head">
      <${Tag} tone=${test ? 'test' : lesson ? null : 'task'}>${x.tag}</${Tag}>${lesson && x.n ? html`<span class="ab-where">${x.n} of ${n.path.total}</span>` : ''}
      <${IconButton} icon="close" label="Close" class="ab-close" data-testid="drawer-close" onClick=${() => onClose()} />
    </header>
    <div class="ab-body">
      <h2 id="about-title" tabindex="-1" ref=${head} data-content>${test ? 'Test yourself on this unit' : x.title}</h2>
      <p class="ab-facts" data-is=${x.shape}><b data-testid="drawer-state">${words}</b>${x.short && html`<${ShortTag} />`}${x.min ? html`<span>${x.type === 'activity' ? 'about ' : ''}${x.min} min</span>` : ''}${xp > 0 && !state.settings.plain && html`<span>+${xp} XP</span>`}</p>
      ${unit && html`<p class="ab-unit">Unit ${x.unitN} · <span data-content>${unit.title}</span></p>`}
      ${x.type === 'project' && html`<p>The task you do on your own, after the lessons of this unit. Your answer is saved, and nothing is locked behind it.</p>`}
      ${inShort && html`<p class="ab-short"><small>In one line</small><span data-content>${inShort}</span></p>`}
      ${section?.blurb && html`<p data-content>${section.blurb}</p>`}
      ${after && html`<p class="ab-quiet">Comes after the lesson <span data-content>${after}</span>.</p>`}
      ${heads.length > 1 && html`<${Block} head="In this lesson" testid="drawer-ahead" items=${heads.map((h) => html`<li data-content><${Md} inline src=${h} /></li>`)} />`}
      ${learnt.length > 0 && html`<${Block} head=${x.type === 'activity' ? 'What you practised' : 'What you learnt'} items=${learnt.map((l) => html`<li data-content><${Md} inline src=${l} /></li>`)} />`}
      ${test && test.status !== 'taken' && html`<p data-testid="test-line">${testLine(test, day)}</p>`}
      ${test?.status === 'missing' && html`<${Block} head="Still to do" testid="test-missing" items=${test.missing.map((m) => html`<li><a href=${m.need === 'lesson' || m.need === 'unwritten' ? `#/c/${courseId}/t/${m.id}` : `#/practice/topic/${courseId}/${m.id}`} data-content>${model.info[m.id].title}</a>: ${needWords(model, derived.E, m.id, m.need)}</li>`)} />`}
      ${test?.shaky?.length > 0 && html`<p class="ab-quiet" data-testid="test-shaky">Still to finish: ${test.shaky.map((id, i) => html`${i > 0 ? '; ' : ''}<a href=${`#/practice/topic/${courseId}/${id}`} data-content>${model.info[id].title}</a> (${leftWords(model, derived.E, id)})`)}. The test asks about ${test.shaky.length === 1 ? 'it' : 'them'} too, so you can take it first if you like.</p>`}
      ${test && unit && test.status !== 'missing' && html`<${Block} head="What it covers" items=${unit.topics.map((t) => html`<li class=${cx(t.state === 'done' && 'done')}><span data-content>${t.title}</span></li>`)} />
        <p class="ab-quiet">No hints during a test, and questions wait until it is over. A miss costs nothing: each lesson says what to do next.</p>`}
      ${x.unwritten && html`<p class="ab-quiet">This lesson is not written yet. Generate writes it for you; it opens here as soon as it is ready.</p>`}
    </div>
    <footer class="ab-foot">
      ${x.unwritten && html`<span class="ab-make" data-testid="drawer-generate"><${LessonState} courseId=${courseId} id=${x.id} state=${stateOf(lessons, x.id)} /></span>`}
      ${href ? html`<${Button} variant="primary" size="lg" data-testid="drawer-open" href=${href} onClick=${(e) => { e.preventDefault(); go(courseId, href); }} iconRight="arrow" iconSize=${15}>${test?.status === 'early' ? 'Take it now' : test?.status === 'started' ? 'Carry on' : openLabel(x)}</${Button}>`
        : test && x.state === 'passed' ? html`<span class="ab-quiet">Passed. A recall test comes back later.</span>` : ''}
      ${['practice', 'again', 'shaky'].includes(need) && html`<${Button} size="lg" data-testid="drawer-practise" href=${`#/practice/topic/${courseId}/${x.id}`}>${need === 'practice' ? 'Practise it' : 'Finish it'}</${Button}>`}
      <${Button} size="lg" data-testid="drawer-ask" aria-label=${`${ask.label} about this`} onClick=${askDiya}><${TutorAvatar} size=${22} />${ask.text}</${Button}>
    </footer>`;
}
