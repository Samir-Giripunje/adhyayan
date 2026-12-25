// The end of a unit on the desk: what the test asks, its questions one at a time, a last look over everything, and what
// came of it. He may go to and fro and change what he likes until he hands it in, so nothing here says what is right
// before that. What a part holds and how it is handed in is app/views/paper.js; what is said of it, paper-end.js.
import { html, Md, useState, useEffect, useLayoutEffect, useRef, useMemo } from '../../lib.js';
import { getContent } from '../../store.js';
import { Ic, Scene, Surface } from '../../looks/kit.js';
import { useCourseStory, unitOfLesson } from '../../looks/data.js';
import { emptyResponse, isAnswered } from '../../core/items.js';
import { programOf } from '../../core/cell.js';
import { givenOf } from '../../core/given.js';
import { caughtUp } from '../../core/run-record.js';
import { said } from '../../core/said.js';
import { pyLines } from '../../core/codehtml.js';
import { litKey } from '../../core/move.js';
import { taskFile, askedIn, rowTitles, besideOf, taskMove, headingOf } from '../../core/task.js';
import { PAPER_TITLE } from '../../core/next.js';
import { unmark } from '../../core/util.js';
import { useDesk, Frame } from './frame.js';
import { useProgram } from './use-program.js';
import { useRun } from './use-run.js';
import { useCases } from './use-cases.js';
import { Words } from './words.js';
import { Program } from './program.js';
import { Result } from './result.js';
import { Cases } from './cases.js';
import { Given } from './screen.js';
import { Tabs } from './tabs.js';
import { ItemForm, leftToDo } from './form.js';
import { Seam, useFacts, useFresh, useRunKeys, NoScript, Context } from './task.js';
import { Told, useItemBoard } from './board.js';
import { namedByChoices } from '../../core/board.js';
import { Answers } from './ending.js';

const FEW = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
export const few = (n, one, many = `${one}s`) => `${FEW[n] || n} ${n === 1 ? one : many}`;
const isCode = (x) => x.class === 'code';
export const allAnswered = (n) => (n === 1 ? 'The question is answered.' : n === 2 ? 'Both questions are answered.' : `All ${(FEW[n] || String(n)).toLowerCase()} questions are answered.`);
const same = (a, b) => String(a ?? '').replace(/\s+$/gm, '') === String(b ?? '').replace(/\s+$/gm, '');

// Something about a question is not clear: a note he finds again beside the result. The page stays out of the test.
function Unclear({ part, item }) {
  const { p } = part;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const box = useRef(null);
  useEffect(() => { if (open) { box.current?.scrollIntoView({ block: 'nearest' }); box.current?.querySelector('textarea').focus({ preventScroll: true }); } }, [open]);
  const kept = (p.flags || []).filter((f) => f.item === item.id).at(-1);
  if (!open) return html`<p class="d-block d-unclear">${kept ? html`<span class="d-soft" data-testid="note-kept">Your note is kept. You can ask Diya about it when the test is handed in.</span>` : html`<button type="button" class="d-link" data-testid="flag-fab" onClick=${() => setOpen(true)}>Is something unclear here? Leave a note</button>`}</p>`;
  const keep = () => { part.note(item.id, text); setOpen(false); };
  return html`<div class="d-block d-unclear" data-testid="flag-form" ref=${box}><label><span class="d-soft">What is unclear? You can ask Diya about it when the test is handed in.</span><textarea class="d-blank d-lines" rows="2" value=${text} onInput=${(e) => setText(e.target.value)}></textarea></label>
    <div class="d-ways"><button type="button" class="d-key" data-testid="flag-save" onClick=${keep}><span>Keep the note</span></button><button type="button" class="d-quiet" onClick=${() => setOpen(false)}>Leave it</button></div></div>`;
}

// ── a question ──
// top: words before it · children: something to say about the answer (probe.js)
export function PaperQuestion({ part, item, desk, words, scene, profiles, top, children }) {
  const { p, answers } = part;
  const { md, code, below } = useMemo(() => besideOf(item), [item]);
  const { head: heading, rest } = headingOf(md, { beside: !!code });
  const board = useItemBoard(item, rest, below, !!code);
  const v = answers[item.id] ?? emptyResponse(item);
  const ready = isAnswered(item, answers[item.id]);
  const move = ready ? 'next' : 'guess';
  return html`<${Words} ...${words} asked=${move === 'guess'} lit=${move === 'next'}
      ...${heading ? { title: html`<${Md} inline src=${heading} />`, titleIs: 'question', kicker: [words.title, words.kicker].filter(Boolean).join(' · ') } : {}}>
      ${top}<${Told} board=${namedByChoices(board, item)} />
      <div class="d-block d-asked" data-item=${item.id} data-kind=${item.kind} data-state="open">
        <${ItemForm} item=${item} profiles=${profiles} v=${v} set=${(x) => part.setAns(item.id, x)} res=${null} seed=${p.attempt} onEnter=${words.onward.onClick} />
        ${!ready && leftToDo(item) && html`<p class="d-soft d-left-to-do">${leftToDo(item)}</p>`}
      </div>${children}
      <${Unclear} part=${part} item=${item} />
    </${Words}><${Seam} />
    ${code ? html`<${Reading} code=${code} desk=${desk} move=${move} scene=${scene} />` : html`<${NoScript} desk=${desk} move=${move} scene=${scene} board=${board} />`}`;
}
// The script a question is about: to read, not to run. Running it would answer the question.
function Reading({ code, desk, move, scene }) {
  useFacts(desk, move, {});
  return html`<div class="d-desk" data-shows="script" data-reads data-no-run><${Surface} name="script" aria-label="The script"><h2 class="d-answers-name"><${Ic} n="file" />The script<span class="d-soft">to read, not to run</span></h2>
    <ol class="d-script-lines cm-s-dark cm-s-desk" tabindex="0">${pyLines(code).map((l, i) => html`<li key=${i}><code dangerouslySetInnerHTML=${{ __html: l || ' ' }}></code></li>`)}</ol></${Surface}>
    <${Scene} of="rest" ...${scene} still /></div>`;
}

// ── something to write ──
const LATER = 'Change it as often as you like. It counts when you hand it in.';
const OTHERS = 'It counts when you hand it in. Then it is tried with other values too.';
function PaperProgram({ part, item, desk, words }) {
  const { api } = desk;
  const { p, answers, meta } = part;
  const file = taskFile(item);
  const starter = String(item.code ?? '');
  const cell = useMemo(() => ({ type: 'code_cell', file, code: starter, given: item.given, run: item.run }), [item]);
  const mine = answers[item.id];
  const program = useProgram({ cell, kept: { get: () => (typeof mine === 'string' && mine.trim() ? mine : undefined), set: (code) => part.setAns(item.id, code) } });
  const run = useRun();
  const { play, running } = run;
  const cases = useCases(item, null, { seen: true });
  const [text, setText] = useState({ stale: false, changed: false });
  const know = () => { const t = program.now(); const next = { stale: !!play && t !== play.rec.code, changed: !same(t, starter) }; setText((o) => (o.stale === next.stale && o.changed === next.changed ? o : next)); };
  useEffect(know, [play, program.ready]);
  program.onOther((t) => { api.current?.set(t); know(); });
  const [walk, setWalk] = useState(true);
  const [front, setFront] = useState('file');
  const end = play?.arrived ? play.rec.end : null;
  const fresh = useFresh(end);
  useEffect(() => { if (end && end.how !== 'broken' && !(end.how === 'stopped' && end.why === 'user')) part.onCode(item.id)({ ran: play.rec.code }); }, [end]);
  const res = play && cases.res?.play === play ? cases.res : null;

  async function start() {
    if (run.running) return;
    if (!(await program.save())) return;
    run.start({ file, code: program.now(), mine: false, given: givenOf(item), starter: programOf(item) || undefined, steps: walk && !matchMedia('(prefers-reduced-motion: reduce)').matches && !desk.plain, ended: cases.look });
  }
  useRunKeys(start, run, front === 'file');

  const fits = !!res?.rows && res.rows.every((r) => r.is === 'ok');
  const ranBefore = !play && text.changed && typeof mine === 'string' && meta[item.id]?.code?.ran === mine;
  const move = taskMove({
    waiting: !!play?.rec.waiting && running && caughtUp(play), running, checking: end?.how === 'done' && (!res || res.busy),
    how: end ? (end.how === 'stopped' && end.why !== 'user' ? 'ended' : end.how) : null, fresh, stale: text.stale, changed: text.changed,
    right: ranBefore || (end?.how === 'done' && !text.stale && !!res && (fits || !res.rows)),
  });
  const lit = litKey(move, { running });
  const wanted = front !== 'file' && ['run', 'edit', 'line'].includes(move) ? 'file' : null;
  useFacts(desk, move, { 'data-running': running, 'data-end': end && !text.stale ? end.how : null, 'data-right': fits && !text.stale, 'data-ready': program.ready }, wanted ? 'tab' : move);
  const tabs = [{ id: 'file', name: file, is: 'practice' }, ...givenOf(item).map((g) => ({ id: `given-${g.name}`, name: g.name, is: 'given', g }))];
  const row = html`<${Tabs} tabs=${tabs} shown=${front} wanted=${wanted} onShow=${setFront} />`;
  const show = res?.rows?.length && end ? res : !play && cases.first;
  const now = said({ play, stale: text.stale });
  const sentence = text.stale && res?.rows ? { is: 'idle', head: now.head, more: now.more } : show?.head ? { is: res.is, head: res.head, more: fits ? OTHERS : res.lost || res.more } : { is: 'idle', head: ranBefore ? 'You have written it, and it ran' : 'Not run yet', more: ranBefore ? OTHERS : 'These are the values it will be tried with. Run tries them all.' };
  return html`<${Words} ...${words} lit=${lit === 'next'}>
      <${Md} class="d-block" src=${item.prompt_md} /><${Context} item=${item} />
      <${Unclear} part=${part} item=${item} />
    </${Words}><${Seam} />
    <div class="d-desk" data-cases data-item=${item.id} data-kind=${item.kind} data-shows=${front === 'file' ? 'file' : 'given'}>
      ${program.ready && html`<${Program} api=${api} program=${program} cell=${cell} mine=${false} play=${play} running=${running} stale=${text.stale} lit=${wanted ? null : lit} hidden=${front !== 'file'}
        steps=${walk} onSteps=${() => setWalk(!walk)} onRun=${start} onStop=${run.stop} onTyped=${(t) => { program.typed(t); know(); }} onFresh=${text.changed ? () => program.take(starter) : null}>${front === 'file' && row}</${Program}>`}
      ${front === 'file' && (show ? html`<${Cases} rows=${show.rows} file=${file} starter=${programOf(item)} sentence=${sentence} old=${text.stale && !!res?.rows} onPoint=${(n) => api.current?.point(n)} />`
      : html`<${Result} play=${play} stale=${text.stale} file=${file} idle=${ranBefore ? 'You have written it, and it ran. Run it again whenever you like.' : 'Write it in the file, then press Run.'} want=${null} cell=${cell} res=${res && { play, busy: res.busy, lost: end?.how === 'done' ? LATER : null }} onMore=${run.more} onSend=${run.send}
        onPoint=${(n) => api.current?.point(n)} onLine=${(n, error) => { api.current?.show(n); api.current?.goTo(n, error?.col); }} />`)}
      ${tabs.filter((t) => t.is === 'given' && t.id === front).map((t) => html`<${Given} key=${t.id} g=${t.g}>${row}</${Given}>`)}
    </div>`;
}

// ── a last look ── Everything in one list; what is empty, or was written and never run, is named before he hands it in.
function LookOver({ part, desk, words, model }) {
  const { items, answers, unrun, answeredN, laterParts, busy, problem } = part;
  const blank = items.filter((x) => !part.done(x));
  useFacts(desk, 'next', {});
  const go = (x) => () => part.stamp(items.indexOf(x));
  const link = (x) => html`<button type="button" class="d-link" data-testid=${`go-${items.indexOf(x) + 1}`} onClick=${go(x)}>Question ${items.indexOf(x) + 1}</button>`;
  const list = (xs) => xs.map((x, i) => html`${i ? (i === xs.length - 1 ? ' and ' : ', ') : ''}${link(x)}`);
  const say = (x) => `${part.left == null ? `${model.info[x.topic]?.title}. ` : ''}${isCode(x) ? (!part.done(x) ? 'Not written yet.' : unrun.includes(x) ? 'Written, and never run.' : 'Written, and it ran.') : part.done(x) ? 'Answered.' : 'Still empty.'}`;
  return html`<${Words} ...${words} lit>
      <p class="d-block">${blank.length ? html`${items.length > 1 ? `${answeredN} of ${items.length} questions ${answeredN === 1 ? 'is' : 'are'} answered. ` : ''}${list(blank)} ${blank.length === 1 ? 'is' : 'are'} still empty. What you leave empty counts as not answered, and comes back another time.` : allAnswered(items.length)}</p>
      ${unrun.length > 0 && html`<div class="d-block" data-testid="unrun-note">${unrun.map((x) => html`<p key=${x.id}>You wrote the program for <b>${model.info[x.topic]?.title}</b> and never ran it. A run may show something to mend: ${link(x)}.</p>`)}</div>`}
      <p class="d-block">Once it is handed in, you cannot change it any more. Then you see what was right, and why.${laterParts ? ' The lessons that are left come in the next part.' : ''}</p>
      ${problem && html`<p class="d-block d-problem" role="alert">${problem}</p>`}
    </${Words}><${Seam} />
    <${Answers} name=${busy ? 'Trying your programs …' : `Your ${few(items.length, 'question').toLowerCase()}`} rows=${items.map((x, i) => ({ id: x.id, no: { n: i + 1, done: part.done(x) }, title: rowTitles(items)[i], say: say(x), key: { words: part.done(x) ? 'Look again' : 'Go to it', onClick: go(x), testid: `over-${i + 1}` } }))} />`;
}

// part: usePart of app/views/paper.js
export function DeskPaper({ part, courseId, model }) {
  const desk = useDesk(courseId);
  const { root } = desk;
  const { p, items, cur, it, stamp, busy } = part;
  const view = useCourseStory(courseId);
  const { story } = view;
  const many = part.left != null; // over many lessons and with a clock: it belongs to no unit, and names no lesson (that would help)
  const topicId = (it || items.at(-1)).topic;
  const unit = many ? null : unitOfLesson(view, topicId);
  const name = unit ? unit.title.split(':')[0] : story.title;
  const title = part.title ? part.title : p.kind === 'retest' ? 'A few new questions' : PAPER_TITLE[p.kind] || 'Test';
  useEffect(() => { document.title = `${title} · ${name}`; }, [title, name]);
  const came = useRef(false);
  useLayoutEffect(() => { if (came.current) { const el = root.current.querySelector('.d-read'); el.scrollTop = 0; el.focus({ preventScroll: true }); } came.current = true; }, [cur]);
  const left = part.left == null ? '' : part.left < 1 ? 'less than a minute left' : `about ${Math.ceil(part.left)} min left`;
  const bar = {
    courseId, topicId, ask: false, up: { href: unit ? `#/c/${courseId}/u/${unit.id}` : `#/c/${courseId}`, unit: name, n: unit?.n }, place: { name: p.kind === 'unit' ? `${name}, unit test` : title },
    way: { label: 'The questions', words: `${it ? `${cur + 1} of ${items.length}` : 'The last look'}${left && `, ${left}`}`, left,
      ...(items.length <= 14 ? { numbers: items.map((x, i) => ({ n: i + 1, title: `Question ${i + 1}${many ? '' : `: ${model.info[x.topic]?.title}`}`, done: part.done(x), here: i === cur, onClick: () => stamp(i) })) } : {}),
      beads: items.map((x, i) => (i === cur ? 'here' : part.done(x) ? 'past' : 'ahead')),
      list: items.map((x, i) => ({ key: x.id, title: `${i + 1}. ${unmark(rowTitles(items, (y) => askedIn(y, 58))[i])}`, kind: 'screen', is: i === cur ? 'here' : i < cur ? 'past' : 'ahead', here: i === cur, done: part.done(x), onClick: () => stamp(i) })) },
  };
  const words = {
    label: 'The test', ways: 'Questions', askable: false, testid: 'desk-words', title: it ? `Question ${cur + 1}` : 'Look it over', kicker: it && !many ? model.info[it.topic]?.title : null,
    back: cur > 0 && !busy ? () => stamp(cur - 1) : null,
    onward: !it ? { words: busy ? 'Trying your programs …' : part.laterParts ? 'Hand in this part' : 'Hand it in', sign: 'tick', onClick: () => !busy && part.handIn(), no: busy, testid: 'submit-test' }
      : { words: cur + 1 < items.length ? 'Next question' : 'Look it over', onClick: () => stamp(cur + 1), testid: 'test-next' },
  };
  const scene = { courseId, topicId, test: true, at: cur, done: (i) => items[i] && part.done(items[i]), L: { of: items.length === 1 ? 'question' : 'questions', name: title, say: 'answered', steps: items.map((x, i) => ({ key: x.id, title: unmark(rowTitles(items, (y) => askedIn(y, 64))[i]) })) } };
  const shared = { part, desk, words, model, scene, profiles: getContent().courses.profiles };
  return html`<${Frame} desk=${desk} bar=${bar} testid="test-runner" facts=${{ 'data-page': 'test', 'data-item': it?.id || null }}>
    ${!it ? html`<${LookOver} ...${shared} />` : isCode(it) ? html`<${PaperProgram} key=${it.id} ...${shared} item=${it} />` : html`<${PaperQuestion} key=${it.id} ...${shared} item=${it} />`}
  </${Frame}>`;
}
