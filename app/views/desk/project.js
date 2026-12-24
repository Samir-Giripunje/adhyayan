// A unit's project on the desk its lessons have: what is made on the left, one step after the other, and his own real
// file on the right. Nobody checks it: he says himself when a step is done. When all of them are, he goes through a short
// list, lays a good answer beside his own, and finishes. Nothing waits for it: it can be left at any moment, and the file
// and the marks stay.
import { html, Md, useState, useEffect, useLayoutEffect, useRef, useMemo } from '../../lib.js';
import { useStore, emit, getDraft, setDraft, flush, todayIndex } from '../../store.js';
import { Ic, Key, Scene, on } from '../../looks/kit.js';
import { useCourseStory } from '../../looks/data.js';
import { unitTestState, testLine, needWords } from '../../core/unittest.js';
import { projectKey, projectState, projectText, answerSeen, closingHref, closingText } from '../../core/project.js';
import { projectSteps, projectFiles, mdBlocks, stepsDone, stepNow, projectMove, asksWords } from '../../core/project-steps.js';
import { litKey } from '../../core/move.js';
import { readFile } from '../../files.js';
import { courseNext } from '../stepbar.js';
import { testHrefFor } from '../coursemap.js';
import { go } from '../../learner.js';
import { setCtx } from '../tutor.js';
import { useDesk, Frame } from './frame.js';
import { Words, Blocks } from './words.js';
import { Tabs } from './tabs.js';
import { Prompt } from './prompt.js';
import { usePrompt } from './use-prompt.js';
import { Given } from './screen.js';
import { Seam, Sides, useFacts } from './task.js';
import { useOwnFiles, OwnFiles } from './own-files.js';
import { Ending } from './ending.js';

const PROUD = 'That is a program of your own. Nobody gave you the numbers, and nobody gave you the lines.';

const Text = ({ md }) => { const list = useMemo(() => mdBlocks(md), [md]); return html`<${Blocks} list=${list} />`; };

// A file of his from a lesson, only to look at: what is in it now.
function LookAt({ folder, name, children }) {
  const [file, setFile] = useState(undefined);
  useEffect(() => { readFile(name, { folder }).then(setFile, () => setFile(null)); }, [name]);
  if (file === undefined) return html`<section class="d-given d-surface" aria-label=${name}>${children}</section>`;
  const g = file?.text?.trim() ? { name, code: file.text, note_md: 'Your file from the lessons, as it is now. Here it is only to look at.' } : { name, code: '# nothing here yet', note_md: `There is no \`${name}\` in your folder \`${folder}\` yet. You write it in the lessons of this unit; you can do the project without it.` };
  return html`<${Given} g=${g}>${children}</${Given}>`;
}

// The steps as cards, one open at a time.
function Steps({ steps, done, open, onOpen, onDone, lit, notes, onNote, box }) {
  return html`<ol class="d-block d-stages" data-testid="project-steps">${steps.map((s, i) => html`
    ${s.group && html`<li class="d-stage-group" key=${`g${i}`}><h2><${Md} inline src=${s.group} /></h2></li>`}
    <li class="d-stage" key=${i} data-is=${done[i] ? 'done' : 'todo'} data-open=${on(open === i)} data-testid=${`project-step-${i + 1}`} style=${`--i:${i}`}>
      <h3><button type="button" class="d-stage-head" aria-expanded=${open === i} onClick=${() => onOpen(open === i ? null : i)}><b class="d-stage-no"><span>${i + 1}</span></b><span class="d-stage-title"><${Md} inline src=${s.title} /></span>${done[i] && html`<span class="sr-only">, done</span>`}</button></h3>
      ${open === i && html`<div class="d-stage-body"><${Text} md=${s.md} />
        ${asksWords(s) && html`<textarea class="d-blank d-lines" rows="4" aria-label="Your words" placeholder="Your words, saved as you type" data-testid="project-note" value=${notes[i] || ''} onInput=${(e) => onNote(i, e.target.value)}></textarea>`}
        <div class="d-ways">${done[i] ? html`<button type="button" class="d-quiet" data-testid="project-step-open" onClick=${() => onDone(i, false)}><${Ic} n="undo" />I am not done with it after all</button>`
          : html`<${Key} name="hand" lit=${lit === 'answer'} place="answer" data-testid="project-step-done" onClick=${() => onDone(i, true)}>This step is done</${Key}>`}</div></div>`}
    </li>`)}</ol>`;
}

export function DeskProject(props) {
  const [over, setOver] = useState(false); // finished just now: the end page
  return over ? html`<${ProjectEnd} ...${props} />` : html`<${Work} ...${props} onOver=${() => setOver(true)} />`;
}

function Work({ courseId, unitId, c, model, E, onOver }) {
  const desk = useDesk(courseId);
  const { look } = desk;
  const unit = c.units[unitId];
  const { capstone } = unit;
  const { story } = useCourseStory(courseId);
  const u = story.units.find((x) => x.id === unitId);
  const key = projectKey(courseId, unitId);
  const [work, setWork] = useState(() => ({ text: '', open: false, checks: {}, steps: {}, notes: {}, ...(getDraft(key) || {}) }));
  const latest = useRef(work);
  const save = (patch) => { const next = { ...latest.current, ...patch }; latest.current = next; setWork(next); setDraft(key, next); };
  useEffect(() => () => flush(), []);

  const { title, task } = useMemo(() => projectText(capstone, unit.title), [capstone]);
  const parts = useMemo(() => projectSteps(task), [task]);
  const files = useMemo(() => projectFiles({ ...capstone, prompt_md: task }).map((f) => ({ ...f, key: `${f.folder}/${f.name}` })), [capstone]);
  const mine = useMemo(() => files.filter((f) => !f.look), [files]);
  const finished = projectState(E, courseId, unitId) === 'done';
  const marks = stepsDone(parts.steps, work);
  const done = finished ? marks.map(() => true) : marks;
  const all = done.every(Boolean);
  const [open, setFront] = useState(() => stepNow(done));
  const [side, setSide] = useState('project');
  const [told, setTold] = useState(!marks.some(Boolean) && !finished); // the first words stand open until a step is done

  const own = useOwnFiles({ files: mine, open: (mine.find((f) => f.open) || mine[0])?.key, desk });
  const prompt = usePrompt();
  const since = useRef(0); // the runs there had been when this step was opened
  const setOpen = (i) => { since.current = own.facts.runs; setFront(i); };
  const move = projectMove({ ...own.facts, all, ran: open != null && own.facts.runs > since.current });
  const lit = side === 'project' || all ? litKey(move, own.facts) : null;
  const wanted = own.at < 0 && ['run', 'edit', 'line'].includes(move) && !own.running ? (own.ran >= 0 ? mine[own.ran] : mine[0])?.key : null;
  useFacts(desk, move, { 'data-running': own.running, 'data-end': own.facts.how && !own.facts.stale ? own.facts.how : null, 'data-done': all, 'data-ready': own.ready }, wanted ? 'tab' : move);
  useEffect(() => { setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: `Project · ${title}`, selection: '' }); document.title = title; }, []);

  const box = useRef();
  useLayoutEffect(() => { box.current?.scrollTo({ top: 0 }); }, [side]);
  // the key that is his next move is in view, also on a low window
  useEffect(() => {
    const el = move === 'answer' && box.current?.querySelector('[data-testid="project-step-done"]');
    if (!el) return;
    const by = el.getBoundingClientRect().bottom + 34 - box.current.getBoundingClientRect().bottom;
    if (by > 0) box.current.scrollBy({ top: by, behavior: 'smooth' });
  }, [move === 'answer', open]);
  const mark = (i, yes) => {
    const steps = { ...latest.current.steps, [i]: yes };
    save({ steps });
    if (!yes) return;
    const next = stepNow(stepsDone(parts.steps, { steps }));
    setTold(false);
    setOpen(next);
    // the step that comes next is brought to the top of the words, in one go with the card that closes
    requestAnimationFrame(() => { const el = box.current?.querySelector(next == null ? '.d-proud' : `[data-testid="project-step-${next + 1}"]`); if (el) box.current.scrollBy({ top: Math.min(el.getBoundingClientRect().top - box.current.getBoundingClientRect().top - (next == null ? 200 : 90), 1e4), behavior: 'smooth' }); });
  };

  const room = `#/c/${courseId}/u/${unitId}`;
  const seen = answerSeen(capstone, work);
  const finish = () => { emit('project.finish', { course: courseId, unit: unitId, title }); onOver(); };
  const later = () => { emit('project.later', { course: courseId, unit: unitId, on: true }); go(courseId, room); };
  const topicId = model.units[unitId].route.at(-1);

  // ── the left side ──
  const answer = capstone.answer_md || '';
  const checklist = capstone.checklist || [];
  const compare = () => { save({ open: true }); setSide('answer'); };
  const sides = work.open && answer ? [{ id: 'project', name: 'The project', ic: 'box' }, { id: 'answer', name: 'A good answer', ic: 'hint' }] : [];
  const onward = !all || finished ? { words: look.voice.back(story, u), href: room, testid: 'project-room' }
    : !seen ? { words: answer ? 'Compare with a good answer' : 'Finish the project', onClick: answer ? compare : finish, testid: answer ? 'project-compare' : 'project-finish' }
    : side === 'project' && answer && !work.compared ? { words: 'Compare with a good answer', onClick: () => { save({ compared: true }); setSide('answer'); }, testid: 'project-compare' }
    : { words: look.voice.project, sign: look.voice.projectSign, onClick: finish, testid: 'project-finish' };
  const bar = { courseId, topicId, ask: true, place: { no: null, name: 'The project of this unit' }, up: { href: room, unit: unit.title.split(':')[0], n: u?.n } };

  // ── the right side ──
  const tabs = [...files.map((f) => ({ id: f.key, name: f.name, is: f.look ? 'look' : 'yours' })), ...(mine.length ? [{ id: 'prompt', name: '>>>', is: 'prompt' }] : [])];
  const row = html`<${Tabs} tabs=${tabs} shown=${own.front} wanted=${wanted} onShow=${own.show} folder=${own.folder} file=${own.at >= 0 ? own.file : null} onOpen=${own.onOpen} onVersion=${own.onVersion} />`;
  const look_ = files.find((f) => f.look && f.key === own.front);
  const scene = { courseId, topicId, at: open ?? parts.steps.length, done: (i) => done[i], L: { steps: parts.steps.map((s, i) => ({ key: i, title: s.title })) } };

  return html`<${Frame} desk=${desk} bar=${bar} testid="project" facts=${{ 'data-page': 'project', 'data-unit': unitId }}>
    <${Words} title=${side === 'answer' ? 'A good answer' : title} label="The project" ways="Go on" askable=${false} box=${box} lit=${lit === 'next' && !finished} onward=${onward}
      left=${finished ? html`<span></span>` : html`<button type="button" class="d-quiet d-back" data-testid="project-later" onClick=${later}>Leave it for later</button>`}
      top=${html`<${Sides} list=${sides} shown=${side} onShow=${setSide} />`}>
      ${side === 'answer' ? html`<p class="d-block">One good way, not the only one. Look for what yours does differently, and why.</p><${Text} md=${answer} />`
      : html`${told ? html`<${Text} md=${parts.lead} />` : html`<p class="d-block d-lead-shut"><button type="button" class="d-quiet" aria-expanded="false" data-testid="project-lead" onClick=${() => setTold(true)}><${Ic} n="down" />What you are making</button></p>`}
        <${Steps} steps=${parts.steps} done=${done} open=${open} onOpen=${setOpen} onDone=${mark} lit=${lit} notes=${work.notes} onNote=${(i, v) => save({ notes: { ...latest.current.notes, [i]: v } })} />
        ${all && html`<div class="d-block d-proud" data-testid="project-all"><${Md} src=${capstone.done_md || PROUD} /></div>
          ${checklist.length > 0 && html`<fieldset class="d-block d-points" data-testid="project-checklist"><legend>${finished ? 'What you looked at' : 'Look at yours once more, and tick what is so'}</legend>
            ${checklist.map((line, i) => html`<label key=${i}><input type="checkbox" checked=${!!work.checks[i]} onChange=${(e) => save({ checks: { ...latest.current.checks, [i]: e.target.checked } })} /><span><${Md} inline src=${line} /></span></label>`)}</fieldset>`}
          ${parts.after && html`<${Text} md=${parts.after} />`}`}
        ${work.text?.trim() && html`<div class="d-block d-own"><h3>What you wrote here before</h3><p>${work.text}</p></div>`}
        ${!all && answer && !work.open && html`<p class="d-block d-more-ways"><button type="button" class="d-link" data-testid="project-peek" onClick=${compare}>Stuck? See a good answer</button></p>`}`}
    </${Words}><${Seam} />
    ${mine.length ? html`<div class="d-desk" data-shows=${own.at >= 0 ? 'file' : look_ ? 'given' : 'prompt'}>
      <${OwnFiles} own=${own} row=${row} lit=${wanted || lit === 'next' || lit === 'answer' ? null : lit} idle=${open === 0 && own.facts.empty ? 'Write your first line up there, then press Run.' : 'Press Run whenever you want to see what it does.'} rest=${html`<${Scene} of="rest" ...${scene} play=${own.play?.arrived && !own.facts.stale ? own.play : null} />`} />
      ${look_ && html`<${LookAt} key=${look_.key} ...${look_}>${row}</${LookAt}>`}
      ${own.front === 'prompt' && html`<${Prompt} prompt=${prompt}>${row}</${Prompt}>`}
    </div>` : html`<${Scene} of="beside" ...${scene} />`}
  </${Frame}>`;
}

// It is finished: what he has now, and the ways on.
function ProjectEnd({ courseId, unitId, c, model, E }) {
  const { state } = useStore();
  const { capstone } = c.units[unitId];
  const { title, task } = projectText(capstone, c.units[unitId].title);
  const { steps } = projectSteps(task);
  const own = projectFiles({ ...capstone, prompt_md: task }).find((f) => !f.look);
  const nx = courseNext(courseId, model.units[unitId].route);
  const test = testHrefFor(nx.n, E, courseId, unitId);
  const day = todayIndex();
  const stand = unitTestState(model, E, unitId, day);
  const to = (href) => (e) => { e?.preventDefault?.(); go(courseId, href); };
  const again = stand.status === 'missing' ? stand.missing.filter((m) => m.need === 'again') : [];
  const about = stand.status === 'missing' && stand.missing.length > 2 ? `The unit test opens when every lesson of the unit is done, with its practice: ${stand.missing.length} still wait. The next lesson is open either way.`
    : stand.status === 'missing' ? `The unit test still waits for ${stand.missing.map((m) => `**${model.info[m.id].title}** (${needWords(model, E, m.id, m.need)})`).join(', ')}. The next lesson is open either way.`
    : stand.status === 'early' ? `${testLine(stand, day)} Nothing here holds you back.` : null;
  const last = capstone.closing_md && answerSeen(capstone, getDraft(projectKey(courseId, unitId)));
  const ways = [last && { words: 'Read the last page', href: closingHref(courseId, unitId), testid: 'project-last' }, { words: nx.label, href: nx.href, onClick: to(nx.href), testid: 'project-next' },
    test && { words: stand.status === 'early' ? 'Take the unit test now' : 'Take the unit test', href: test, onClick: to(test), testid: 'project-test' },
    nx.plan && { words: nx.plan.label, href: nx.plan.href, onClick: to(nx.plan.href), testid: 'project-plan' }].filter(Boolean);
  return html`<${Ending} courseId=${courseId} topicId=${model.units[unitId].route.at(-1)} testid="project-done" place=${{ no: null, name: 'The project of this unit' }} kicker=${title} title="You built this yourself."
    says=${[`Nobody filled in blanks for you: you took a task from nothing to the end.${state.settings.plain ? '' : ' That is the real thing.'}`,
      own && `Your \`${own.name}\` stays in your \`${own.folder}\` folder. Open it whenever you like, change it, and run it again.`, about]}
    visits=${again.map((m) => ({ title: model.info[m.id].title, say: 'One more practice of it, before the test.', words: 'Practise', href: `#/practice/topic/${courseId}/${m.id}`, onClick: to(`#/practice/topic/${courseId}/${m.id}`) }))}
    onward=${ways[0]} others=${ways.slice(1)} scene=${{ steps: steps.map((s, i) => ({ key: i, title: s.title.replace(/`/g, '') })), end: 'end of the project' }} />`;
}

// The last page of a course's last project: a few words, and the way back.
export function DeskLastPage({ courseId, unitId, c, model }) {
  const { title, body } = closingText(c.units[unitId].capstone);
  return html`<${Ending} courseId=${courseId} topicId=${model.units[unitId].route.at(-1)} testid="project-last-page" place=${{ no: null, name: 'The last page' }} title=${title || 'The last page'} says=${[html`<${Text} md=${body} />`]}
    onward=${{ words: 'Back to your course', href: `#/c/${courseId}` }} others=${[{ words: 'Back to your project', href: `#/c/${courseId}/u/${unitId}/project` }]} scene=${{ steps: [], end: 'the end' }} />`;
}
