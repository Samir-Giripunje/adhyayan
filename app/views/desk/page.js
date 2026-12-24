// The lesson page. One stop of the lesson at a time: the words on the left, and on the right what the screen works with.
// The page itself (frame.js) stays while the stops change; so does the talk at >>>.
//
//   #/c/<course>/t/<topic>/<stop>        a lesson of a unit whose file says "page": "desk" (app/views/topic.js)
//   ?dev=1#/dev/desk/<topic>/<stop>      any lesson with screens on this page
//   ?dev=1#/dev/desk/<screen>/<trial>    Python's first lesson, with another program in it (TRIALS)
import { html, useState, useEffect, useLayoutEffect, useRef, useMemo } from '../../lib.js';
import { useStore } from '../../store.js';
import { deskLayout } from '../../core/desk-layout.js';
import { phaseOf } from '../../core/stops.js';
import { carriedTurns, carriedText, saysLastTime } from '../../core/screens.js';
import { useCourseStory, unitOfLesson } from '../../looks/data.js';
import { setCtx, inCheck } from '../tutor.js';
import { useLesson } from './use-lesson.js';
import { usePrompt } from './use-prompt.js';
import { useDesk, Frame } from './frame.js';
import { lessonWay } from './bar.js';
import { Block } from './words.js';
import { Item } from './item.js';
import { LessonScreen } from './screen.js';
import { WorkScreen, isWork } from './work-screen.js';
import { TurnRound } from './turns-round.js';
import { TRIALS } from './trials.js';

const NONE = [];

// wanted: the stop in the address, if there is one. base: the address of the lesson without it.
// finish(): the learner has come to the end and says so. keep: his answers are kept (not in the sample, not with a trial).
export function LessonDesk({ courseId, courseTitle, topicId, topic, L, wanted, base, trial = null, sample = false, bridges = NONE, orphans = NONE, notes = null, finish, finished = false, carriedSigs = null }) {
  const desk = useDesk(courseId);
  const { look, light, root, api, stage } = desk;
  const les = useLesson({ courseId, topicId, L, finished, keep: !sample && !trial, carried: carriedSigs });
  const { stops } = les;
  const [first] = useState(() => les.open(wanted));
  const found = wanted == null ? first : stops.findIndex((x) => x.at === String(wanted));
  const at = found < 0 ? first : found;
  const stop = stops[at];
  const prompt = usePrompt();
  const came = useRef({ at, from: null }); // the stop he came from, on this page: it stays the same while he is here
  if (came.current.at !== at) came.current = { at, from: came.current.at };
  const before = came.current.from;

  // the address says where he is, so Back in the browser goes one screen back, and a reload stays here
  useEffect(() => { if (wanted == null || found < 0) history.replaceState(history.state, '', `${location.pathname}${location.search}${base}/${stop.at}`); }, [wanted]);
  useEffect(() => {
    les.visit(stop);
    setCtx({ beat: L.beat?.id || null, beatTitle: L.beat?.title || '', section: stop.s ? stop.s.title : topic.title, selection: '', block: null, blockIndex: -1 });
    document.title = `${stop.title} · ${topic.title}`;
  }, [at]);
  // Diya's answer can be added under the words he asked about: with nothing marked, that is the last thing he has read here
  const last = useRef(null);
  useEffect(() => {
    const seen = [...root.current.querySelectorAll('.d-read [data-block-index]')].map((x) => Number(x.dataset.blockIndex)).filter((i) => i >= 0).pop() ?? -1;
    if (last.current === `${at}:${seen}`) return;
    last.current = `${at}:${seen}`;
    setCtx({ blockIndex: seen });
  });
  // a new screen is read from its beginning, also by a screen reader
  useLayoutEffect(() => { if (before != null) root.current.querySelector('.d-read')?.focus({ preventScroll: true }); }, [at]);

  const to = (i) => (stops[i] ? `${base}/${stops[i].at}` : null);
  const next = stops[at + 1];
  const onward = !next ? { words: look.voice.end, sign: look.voice.endSign, onClick: () => finish?.() }
    : { href: to(at + 1), words: stop.kind === 'part' ? look.voice.next(stop.next.title || `Part ${stop.next.n}`) : look.voice.next(next.kind === 'keep' && !L.recap ? 'The end' : next.title) };

  const view = useCourseStory(courseId);
  const { story } = view;
  const unit = unitOfLesson(view, topicId);
  const ctx = useMemo(() => ({ beat: L.beat, topic, bridges }), [L, topic, bridges]);
  const tutor = sample || inCheck() ? null : { packet: { course: { id: courseId, title: courseTitle || courseId }, topic: { title: topic.title } } };

  // coming back to a later part of the lesson: what it was about, once, over its first screen
  const s = stop.s;
  const sit = s && L.sittings.find((x) => x.from === s.i && x.n > 1);
  const back = saysLastTime(sit, sit && carriedTurns(topic).length, before, at);
  const carried = back ? carriedTurns(topic).filter((c) => c.screen < sit.from).map((c) => ({ id: c.turn.id, label: c.label, where: L.steps[c.screen].title, text: carriedText(c.turn, les.turn(L.steps[c.screen], c.then)) })) : [];
  const worked = carried.filter((c) => c.text != null); // a record of what he skipped tells him nothing
  // one screen of the part may ask him for something he wrote down before: his answers come back once it is answered
  const asker = sit?.hideRecord != null ? L.steps[sit.hideRecord] : null;
  const held = !!asker && !les.isDone(asker) && !!asker.turn && phaseOf(asker.turn.block, asker.guess, les.turn(asker)) !== 'done';
  // he went on without a guess: what the first screen would have told him then stands over the second one
  const missed = L.opening && s?.n === 2 && !['locked', 'skipped'].includes(les.turn(L.steps[0])?.s) ? L.opening : null;
  const lead = html`${s?.n === 1 && notes && html`<div class="d-block d-notes">${notes}</div>`}
    ${back && (sit.recap_md || held || worked.length > 0) && html`<details class="d-block d-last-time" data-testid="last-time"><summary><h2>Last time</h2></summary>${sit.recap_md && html`<${Block} block=${{ type: 'prose', md: sit.recap_md }} />`}
      ${carried.length > 0 && held ? html`<p class="d-soft" data-testid="last-time-held">What you worked out comes back here once you have answered ${asker === s ? 'the question below' : `“${asker.title}”`}.</p>`
        : worked.length > 0 && html`<${Block} block=${{ type: 'carried', title: 'What you worked out' }} rows=${worked} />`}</details>`}
    ${missed && html`<div class="d-block d-last-time" data-testid="desk-missed"><h2>The answer, in short</h2><${Item} id=${missed.id} ...${ctx}><${Block} block=${{ type: 'prose', md: missed.md }} /></${Item}></div>`}`;

  const shared = { les, L, topic, ctx, stage, root, back: to(at - 1), onward, sample, hrefOf: (x) => `${base}/${x.n}` };
  const n = unit ? unit.lessons.findIndex((l) => l.id === topicId) + 1 : 0;
  const bar = {
    courseId, topicId, ask: !sample,
    up: { href: unit ? `#/c/${courseId}/u/${unit.id}` : `#/c/${courseId}`, unit: unit ? unit.title.split(':')[0] : story.title, n: unit?.n },
    place: { no: n ? `Lesson ${n}` : unit ? 'Extra lesson' : null, name: topic.title },
    way: lessonWay({ stops, at, to, done: (x) => (x.kind === 'screen' ? les.isDone(x.s) : x.kind === 'recall' ? les.st.recallDone : false) }),
  };
  return html`<${Frame} desk=${desk} bar=${bar} facts=${{ 'data-topic': topicId, 'data-stop': stop.at, 'data-kind': stop.kind }}>
    ${s && isWork(s) && !trial ? html`<${WorkScreen} key=${s.key} s=${s} ...${shared} look=${look} light=${light} lead=${lead} tutor=${tutor} apiRef=${api} />`
    : s ? html`<${LessonScreen} key=${`${s.key}/${trial?.id || ''}`} s=${s} ...${shared} trial=${trial} prompt=${prompt} look=${look} light=${light} lead=${lead} tutor=${tutor} apiRef=${api} />`
    : html`<${TurnRound} key=${stop.at} stop=${stop} ...${shared} courseId=${courseId} orphans=${orphans} away=${unit ? `#/c/${courseId}/u/${unit.id}` : `#/c/${courseId}`} />`}
  </${Frame}>`;
}

export function DeskPage({ at, trial }) {
  const { content } = useStore();
  const byNumber = !at || /^\d+$/.test(at);
  const topicId = byNumber ? 'py-running-python' : at;
  const courseId = content.courses.ids?.find((id) => content.courses.courses[id]?.course.placements[topicId]) || 'python';
  const topic = content.courses.atlas.topics[topicId];
  const L = useMemo(() => (topic && topic.status !== 'stub' ? deskLayout(topic) : null), [topic]);
  const program = byNumber && TRIALS[trial] ? { id: trial, ...TRIALS[trial] } : null;
  if (!L) return html`<p>This lesson is not in the course folder, or it has no screens.</p>`;
  return html`<${LessonDesk} key=${`${topicId}/${program?.id || ''}`} courseId=${courseId} topicId=${topicId} topic=${topic} L=${L} trial=${program}
    wanted=${byNumber ? at || '8' : trial} base=${byNumber ? '#/dev/desk' : `#/dev/desk/${topicId}`} finish=${() => { location.hash = `#/lamp/${courseId}/${topicId}`; }} finished=${false} />`;
}
