// The lesson page. One stop of the lesson at a time: the words on the left, and on the right what the screen works with.
// One page for both looks (app/looks/README.md). The page itself, with its bar, its light and its guide, stays while the
// stops change, so nothing jumps and Diya flies from one screen into the next; so does the talk at >>>.
//
//   #/c/<course>/t/<topic>/<stop>        a lesson of a unit whose file says "page": "desk" (app/views/topic.js)
//   ?dev=1#/dev/desk/<topic>/<stop>      any lesson with screens on this page
//   ?dev=1#/dev/desk/<screen>/<trial>    Python's first lesson, with another program in it (TRIALS)
import { html, useState, useEffect, useLayoutEffect, useRef, useMemo } from '../../lib.js';
import { useStore, getContent } from '../../store.js';
import { warmUp } from '../../py.js';
import { openCourse } from '../../py-open.js';
import { lessonLayout } from '../../core/lesson.js';
import { carriedTurns, carriedText } from '../../core/screens.js';
import { useCourseStory } from '../../looks/data.js';
import { useLight } from '../../looks/theme.js';
import { useLook } from '../../looks/kit.js';
import { setCtx, inCheck } from '../tutor.js';
import { useLesson } from './use-lesson.js';
import { usePrompt } from './use-prompt.js';
import { useStage, turnTo } from './stage.js';
import { Bar } from './bar.js';
import { Block } from './words.js';
import { LessonScreen } from './screen.js';
import { TurnRound } from './turns-round.js';
import { TRIALS } from './trials.js';

const NONE = [];

// wanted: the stop in the address, if there is one. base: the address of the lesson without it.
// finish(): the learner has come to the end and says so. keep: his answers are kept (not in the sample, not with a trial).
export function LessonDesk({ courseId, courseTitle, topicId, topic, L, wanted, base, trial = null, sample = false, bridges = NONE, orphans = NONE, notes = null, finish, finished = false }) {
  const look = useLook();
  const light = useLight();
  const root = useRef();
  const api = useRef(null);
  const les = useLesson({ courseId, topicId, L, finished, keep: !sample && !trial });
  const { stops } = les;
  const [first] = useState(() => les.open(wanted));
  const found = wanted == null ? first : stops.findIndex((x) => x.at === String(wanted));
  const at = found < 0 ? first : found;
  const stop = stops[at];
  const prompt = usePrompt();
  const stage = useStage(root, { look, light });
  const came = useRef(null); // the stop he came from, on this page

  useEffect(() => { openCourse(getContent().courses, courseId).then(() => warmUp()); return () => { openCourse(getContent().courses, null); }; }, []);
  useEffect(() => { const was = document.title; return () => { document.title = was; }; }, []);
  // the address says where he is, so Back in the browser goes one screen back, and a reload stays here
  useEffect(() => { if (wanted == null || found < 0) history.replaceState(history.state, '', `${location.pathname}${location.search}${base}/${stop.at}`); }, [wanted]);
  useEffect(() => {
    les.visit(stop);
    setCtx({ beat: L.beat?.id || null, beatTitle: L.beat?.title || '', section: stop.s ? stop.s.title : topic.title, selection: '', block: null, blockIndex: -1 });
    document.title = `${stop.title} · ${topic.title}`;
  }, [at]);
  // a new screen is read from its beginning, also by a screen reader
  useLayoutEffect(() => { if (came.current != null && came.current !== at) root.current.querySelector('.d-read')?.focus({ preventScroll: true }); came.current = at; }, [at]);
  const before = came.current;

  const to = (i) => (stops[i] ? `${base}/${stops[i].at}` : null);
  const next = stops[at + 1];
  const onward = !next ? { words: look.voice.end, sign: look.voice.endSign, onClick: () => finish?.() }
    : { href: to(at + 1), words: stop.kind === 'part' ? look.voice.next(stop.next.title || `Part ${stop.next.n}`) : look.voice.next(next.kind === 'keep' && !L.recap ? 'The end' : next.title) };

  const { story } = useCourseStory(courseId);
  const unit = story.units.find((u) => u.lessons.some((l) => l.id === topicId));
  const ctx = useMemo(() => ({ beat: L.beat, topic, bridges }), [L, topic, bridges]);
  const tutor = sample || inCheck() ? null : { packet: { course: { id: courseId, title: courseTitle || courseId }, topic: { title: topic.title } } };

  // coming back to a later part of the lesson: what it was about, once, over its first screen
  const s = stop.s;
  const sit = s && L.sittings.find((x) => x.from === s.i && x.n > 1);
  const back = sit && (sit.recap_md || carriedTurns(topic).length) && !(before != null && Math.abs(before - at) <= 1);
  const carried = back ? carriedTurns(topic).filter((c) => c.screen < sit.from).map((c) => ({ id: c.turn.id, label: c.label, where: L.steps[c.screen].title, text: carriedText(c.turn, les.turn(L.steps[c.screen], c.then)) })) : [];
  const lead = html`${s?.n === 1 && notes && html`<div class="d-block d-notes">${notes}</div>`}
    ${back && html`<div class="d-block d-last-time" data-testid="last-time"><h2>Last time</h2>${sit.recap_md && html`<${Block} block=${{ type: 'prose', md: sit.recap_md }} />`}
      ${carried.length > 0 && (sit.hideRecord == null ? html`<${Block} block=${{ type: 'carried', title: 'What you worked out' }} rows=${carried} />` : null)}</div>`}`;

  const shared = { les, L, topic, ctx, stage, root, back: to(at - 1), onward, sample };
  return html`<main class="d-page" ref=${root} data-desk data-time=${light} data-testid="desk" data-topic=${topicId} data-stop=${stop.at} data-kind=${stop.kind}>
    <i class="d-ground" aria-hidden="true"><i data-light></i></i>
    <${Bar} stops=${stops} at=${at} done=${(x) => (x.kind === 'screen' ? les.isDone(x.s) : x.kind === 'recall' ? les.st.recallDone : false)} to=${to} up=${{ href: unit ? `#/c/${courseId}/u/${unit.id}` : `#/c/${courseId}`, unit: unit ? unit.title.split(':')[0] : story.title, n: unit?.n }}
      lesson=${{ title: topic.title, n: unit ? unit.lessons.findIndex((l) => l.id === topicId) + 1 : null }} look=${look} courseId=${courseId} topicId=${topicId} ask=${!sample}
      onLook=${(id) => turnTo(id, { host: root.current, editor: api.current, from: stage.flameOf(id) })} />
    ${s ? html`<${LessonScreen} key=${`${s.key}/${trial?.id || ''}`} s=${s} ...${shared} trial=${trial} prompt=${prompt} look=${look} light=${light} lead=${lead} tutor=${tutor} apiRef=${api} />`
    : html`<${TurnRound} key=${stop.at} stop=${stop} ...${shared} courseId=${courseId} orphans=${orphans} away=${unit ? `#/c/${courseId}/u/${unit.id}` : `#/c/${courseId}`} />`}
    <div class="d-guide" aria-hidden="true">${look.guide && html`<${look.guide.Drawn} />`}</div>
  </main>`;
}

export function DeskPage({ at, trial }) {
  const { content } = useStore();
  const byNumber = !at || /^\d+$/.test(at);
  const topicId = byNumber ? 'py-running-python' : at;
  const courseId = content.courses.ids?.find((id) => content.courses.courses[id]?.course.placements[topicId]) || 'python';
  const topic = content.courses.atlas.topics[topicId];
  const L = useMemo(() => (topic?.screens ? lessonLayout(topic) : null), [topic]);
  const program = byNumber && TRIALS[trial] ? { id: trial, ...TRIALS[trial] } : null;
  if (!L) return html`<p>This lesson is not in the course folder, or it has no screens.</p>`;
  return html`<${LessonDesk} key=${`${topicId}/${program?.id || ''}`} courseId=${courseId} topicId=${topicId} topic=${topic} L=${L} trial=${program}
    wanted=${byNumber ? at || '8' : trial} base=${byNumber ? '#/dev/desk' : `#/dev/desk/${topicId}`} finish=${() => { location.hash = `#/lamp/${courseId}/${topicId}`; }} finished=${false} />`;
}
