// A unit's project on the desk its lessons have: what is made on the left, one step after the other, and his own real
// file on the right, with a terminal under it when the project asks for one (capstone.terminal) and the app has one. Nobody checks it: he says himself when a step is done. When all of them are, he goes through a short
// list, lays a good answer beside his own, and finishes. Nothing waits for it: it can be left at any moment, and the file
// and the marks stay.
import { html, Md, useState, useEffect, useLayoutEffect, useRef, useMemo } from '../../lib.js';
import { useStore, emit, getDraft, setDraft, flush, todayIndex } from '../../store.js';
import { Ic, Scene } from '../../looks/kit.js';
import { useCourseStory } from '../../looks/data.js';
import { unitTestState, testLine, needWords } from '../../core/unittest.js';
import { projectKey, projectState, projectText, isCodeProject, answerSeen, closingHref, closingText } from '../../core/project.js';
import { projectSteps, wordSteps, isWordProject, paragraphs, projectFiles, mdBlocks, stepsDone, stepNow, projectMove, asksWords, partsOf } from '../../core/project-steps.js';
import { litKey } from '../../core/move.js';
import { workLines, terminalsOf, tabFor, tabNames } from '../../core/work.js';
import { readFile, watchFile } from '../../files.js';
import { go, courseNext, testHrefFor } from '../../learner.js';
import { setCtx } from '../tutor.js';
import { mySystem } from '../../core/screens.js';
import { useDesk, Frame } from './frame.js';
import { Words, Blocks } from './words.js';
import { Tabs } from './tabs.js';
import { Prompt } from './prompt.js';
import { usePrompt } from './use-prompt.js';
import { Given } from './screen.js';
import { Seam, Sides, useFacts } from './task.js';
import { useOwnFiles, OwnFiles } from './own-files.js';
import { Ending } from './ending.js';
import { Stages, bringStep } from './stages.js';
import { Shell } from './shell.js';
import { ProjectPaper } from './project-paper.js';
import { ProjectWalk } from './project-walk.js';
import { usePlace, useLines, thisSystem, mayHold } from './use-lines.js';

const PROUD = 'That is a program of your own. Nobody gave you the numbers, and nobody gave you the lines.';

const codeCourse = (capstone, model) => isCodeProject(capstone, Object.values(model.info).map((i) => i.mode));

export const Text = ({ md }) => { const list = useMemo(() => mdBlocks(md), [md]); return html`<${Blocks} list=${list} />`; };

// A file of his from a lesson, only to look at: what is in it now.
function LookAt({ folder, name, look, from, children }) {
  const [file, setFile] = useState(undefined);
  useEffect(() => {
    let stop;
    let live = true;
    readFile(name, { folder }).then((f) => { if (!live) return; setFile(f); stop = watchFile(name, f?.hash ?? null, setFile, { folder }); }, () => live && setFile(null));
    return () => { live = false; stop?.(); };
  }, [name]);
  if (file === undefined) return html`<section class="d-given d-surface" aria-label=${name}>${children}</section>`;
  const whose = look !== 'if-there' ? 'Your file from the lessons' : from ? `This is ${from}` : 'Your file from an earlier project';
  const g = file?.text?.trim() || look === 'if-there' ? { name, code: file?.text || '', note_md: `${whose}, as it is now. Here it is only to look at.` } : { name, code: '# nothing here yet', note_md: `There is no \`${name}\` in your folder \`${folder}\` yet. You write it in the lessons of this unit; you can do the project without it.` };
  return html`<${Given} g=${g}>${children}</${Given}>`;
}

export function DeskProject(props) {
  const [over, setOver] = useState(false); // finished just now: the end page
  const place = usePlace(props.courseId, !props.c.units[props.unitId].capstone.terminal);
  const { capstone } = props.c.units[props.unitId];
  if (!over && isWordProject(capstone, codeCourse(capstone, props.model))) {
    const walk = wordSteps(capstone);
    const Page = walk?.steps ? ProjectWalk : ProjectPaper;
    return html`<${Page} ...${props} walk=${walk} onOver=${() => setOver(true)} />`;
  }
  return over ? html`<${ProjectEnd} ...${props} />` : place && html`<${Work} key=${String(place.shell)} ...${props} inApp=${place.shell} onOver=${() => setOver(true)} />`;
}

// The files that have a tab: all of them, save those with look 'if-there' that are not on his computer. Only read.
// again: looked for anew when it changes (a tab is opened, a run has ended)
function useThere(files, again) {
  const [there, setThere] = useState([]);
  useEffect(() => {
    let live = true;
    const ask = () => Promise.all(files.filter((f) => f.look === 'if-there').map((f) => readFile(f.name, { folder: f.folder }).then((x) => x && f.key, () => null))).then((keys) => live && setThere((was) => (was.join() === keys.join() ? was : keys)));
    ask();
    window.addEventListener('focus', ask);
    return () => { live = false; window.removeEventListener('focus', ask); };
  }, [files, again]);
  return useMemo(() => files.filter((f) => f.look !== 'if-there' || there.includes(f.key)), [files, there]);
}

// inApp: the project's commands go to a terminal on this page
function Work({ courseId, unitId, c, model, E, inApp, onOver }) {
  const { state } = useStore();
  const desk = useDesk(courseId);
  const { look } = desk;
  const unit = c.units[unitId];
  const { capstone } = unit;
  const { story } = useCourseStory(courseId);
  const u = story.units.find((x) => x.id === unitId);
  const key = projectKey(courseId, unitId);
  const [work, setWork] = useState(() => ({ text: '', open: false, checks: {}, steps: {}, notes: {}, ran: {}, ...(getDraft(key) || {}) }));
  const latest = useRef(work);
  const save = (patch) => { const next = { ...latest.current, ...patch }; latest.current = next; setWork(next); setDraft(key, next); };
  useEffect(() => () => flush(), []);

  const { title, task } = useMemo(() => projectText(capstone, unit.title), [capstone]);
  const code = codeCourse(capstone, model);
  const parts = useMemo(() => projectSteps(task), [task]);
  const files = useMemo(() => projectFiles({ ...capstone, prompt_md: task }, code).map((f) => ({ ...f, key: `${f.folder}/${f.name}` })), [capstone]);
  const mine = useMemo(() => files.filter((f) => !f.look), [files]);
  const text = useMemo(() => { const of = (md) => mdBlocks(md, capstone.terminal);
    // A long opening shows what the project is, its first paragraph; the rest is one press away, so step 1 is in sight
    const [first = '', ...rest] = paragraphs(parts.lead);
    const long = rest.join('').length > 200 && !first.endsWith(':');
    return { lead: of(long ? first : parts.lead), rest: long ? of(rest.join('\n\n')) : [], steps: parts.steps.map((s) => of(s.md)), after: of(parts.after) }; }, [parts]);
  const system = inApp ? thisSystem(state.settings?.system) : null;
  const blocks = useMemo(() => [...text.lead, ...text.rest, ...text.steps.flat(), ...text.after], [text]);
  const lines = useMemo(() => workLines(capstone, blocks, system || mySystem(state.settings)), [blocks, system]);
  const wants = useMemo(() => (inApp ? terminalsOf(capstone, lines, system) : []), [lines]);
  const finished = projectState(E, courseId, unitId) === 'done';
  const marks = stepsDone(parts.steps, work);
  const done = finished ? marks.map(() => true) : marks;
  const all = done.every(Boolean);
  const [open, setFront] = useState(() => stepNow(done));
  const [side, setSide] = useState('project');
  const [more, setMore] = useState(false);
  const [told, setTold] = useState(!marks.some(Boolean) && !finished); // the first words stand open until a step is done

  const own = useOwnFiles({ files: mine, open: (mine.find((f) => f.open) || mine[0])?.key, desk, runs: !inApp });
  const at = useLines({ courseId, lines, wants, own, names: useMemo(() => tabNames(mine), [mine]), system, ran: () => latest.current.ran || {}, onRan: (id) => save({ ran: { ...latest.current.ran, [id]: true } }) });
  const standing = useThere(files, `${own.front} ${own.facts.runs}`);
  const prompt = usePrompt();
  const count = inApp ? at.entered : own.facts.runs;
  const since = useRef(0); // the runs there had been when this step was opened
  const setOpen = (i) => {
    since.current = count;
    at.clear();
    setFront(i);
    // a step brings its own things to the front: the file its box stands for, and the terminal its lines go to
    const file = i != null && text.steps[i].map((b) => tabFor(b, at.same)).find(Boolean);
    if (file) own.show(file.key);
    const to = i != null && inApp && lines.find((l) => text.steps[i].some((b) => mayHold(b, l.block)))?.to;
    const tab = to && at.shell.tabs.find((t) => t.name === to.name);
    if (tab) at.shell.show(tab.id);
  };
  const next = inApp && !all && open != null ? lines.find((l) => !(work.ran || {})[l.id] && text.steps[open].some((b) => mayHold(b, l.block))) || null : null;
  const nextTab = next && at.shell.tabs.find((t) => t.name === next.to.name);
  const move = projectMove({ ...own.facts, all, ran: open != null && count > since.current, shell: inApp, sent: !!at.sent || !!nextTab?.busy, line: !!next });
  const lit = side === 'project' || all ? litKey(move, own.facts) : null;
  const wanted = !inApp && own.at < 0 && ['run', 'edit', 'line'].includes(move) && !own.running ? (own.ran >= 0 ? mine[own.ran] : mine[0])?.key : null;
  useFacts(desk, move, { 'data-running': own.running, 'data-end': own.facts.how && !own.facts.stale ? own.facts.how : null, 'data-done': all, 'data-ready': own.ready }, wanted ? 'tab' : move);
  useEffect(() => { setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: `Project · ${title}`, selection: '' }); document.title = title; }, []);

  const box = useRef();
  useLayoutEffect(() => { box.current?.scrollTo({ top: 0 }); }, [side]);
  const mark = (i, yes) => {
    const steps = { ...latest.current.steps, [i]: yes };
    save({ steps });
    if (!yes) return;
    const to = stepNow(stepsDone(parts.steps, { steps }));
    setTold(false);
    setOpen(to);
    // the step that comes next is brought to the top of the words, in one go with the card that closes
    requestAnimationFrame(() => { const el = box.current?.querySelector(to == null ? '.d-proud' : `[data-testid="project-step-${to + 1}"]`); bringStep(box.current, el, to == null ? 200 : 90); });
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
    : { ...look.voice.project(courseId), onClick: finish, testid: 'project-finish' };
  const bar = { courseId, topicId, ask: true, place: { no: null, name: 'The project of this unit' }, up: { href: room, unit: unit.title.split(':')[0], n: u?.n } };

  // ── the right side ──
  const names = tabNames(standing); // (many files: whose they are is said only where one of them is not his)
  const tabs = [...standing.map((f, i) => ({ id: f.key, name: names[i], is: f.look ? 'look' : 'yours', bare: standing.length > 2 && !f.look })), ...(mine.length ? [{ id: 'prompt', name: '>>>', is: 'prompt' }] : [])];
  const row = html`<${Tabs} tabs=${tabs} shown=${own.front} wanted=${wanted} onShow=${own.show} folder=${own.folder} file=${own.at >= 0 ? own.file : null} onOpen=${own.onOpen} onVersion=${own.onVersion} />`;
  const look_ = standing.find((f) => f.look && f.key === own.front);
  const boxes = at.work(lit === 'run' ? next : null, () => false);
  // where the app has no terminal the commands are for his own one: said once, before the first of them
  const ownShell = !inApp && lines.length > 0 && html`<div class="d-block d-own-shell" data-testid="own-shell">Type these in your own computer’s terminal (Terminal on a Mac or Linux, Command Prompt on Windows), in the folder <code>${lines[0].to.folder}</code>.</div>`;
  const firstBox = ownShell && blocks.find((b) => mayHold(b, lines[0].block));
  const draw = (list) => { const i = list.indexOf(firstBox); return i < 0 ? html`<${Blocks} list=${list} work=${boxes} />` : html`<${Blocks} list=${list.slice(0, i)} work=${boxes} />${ownShell}<${Blocks} list=${list.slice(i)} work=${boxes} />`; };
  const dock = inApp && html`<${Shell} shell=${at.shell} asked=${move === 'type'} busy=${at.busy} />`;
  const scene = { courseId, topicId, at: open ?? parts.steps.length, done: (i) => done[i], L: { of: 'steps', name: 'The project', steps: parts.steps.map((s, i) => ({ key: i, title: s.title })) } };

  return html`<${Frame} desk=${desk} bar=${bar} testid="project" facts=${{ 'data-page': 'project', 'data-unit': unitId }}>
    <${Words} title=${side === 'answer' ? 'A good answer' : title} label="The project" ways="Go on" askable=${false} box=${box} lit=${lit === 'next' && !finished} onward=${onward}
      left=${finished ? html`<${LastPage} courseId=${courseId} unitId=${unitId} capstone=${capstone} />` : html`<button type="button" class="d-quiet d-back" data-testid="project-later" onClick=${later}>Leave it for later</button>`}
      top=${html`<${Sides} list=${sides} shown=${side} onShow=${setSide} />`}>
      ${side === 'answer' ? html`<p class="d-block">One good way, not the only one. Look for what yours does differently, and why.</p><${Text} md=${answer} />`
      : html`${told ? html`${draw(text.lead)}${text.rest.length > 0 && (more ? draw(text.rest) : html`<p class="d-block d-lead-shut"><button type="button" class="d-quiet" aria-expanded="false" data-testid="project-more" onClick=${() => setMore(true)}><${Ic} n="down" />More about the project</button></p>`)}` : html`<p class="d-block d-lead-shut"><button type="button" class="d-quiet" aria-expanded="false" data-testid="project-lead" onClick=${() => { setTold(true); setMore(true); }}><${Ic} n="down" />What you are making</button></p>`}
        <${Stages} name="project" steps=${parts.steps} done=${done} open=${open} onOpen=${setOpen} onDone=${mark} lit=${lit === 'answer'} body=${(i) => html`${draw(text.steps[i])}
          ${asksWords(parts.steps[i]) && html`<textarea class="d-blank d-lines" rows="4" aria-label="Your words" placeholder="Your words, saved as you type" data-testid="project-note" value=${work.notes[i] || ''} onInput=${(e) => save({ notes: { ...latest.current.notes, [i]: e.target.value } })}></textarea>`}`} />
        ${all && html`<div class="d-block d-proud" data-testid="project-all"><${Md} src=${capstone.done_md || PROUD} /></div>
          ${checklist.length > 0 && html`<fieldset class="d-block d-points" data-testid="project-checklist"><legend>${finished ? 'What you looked at' : 'Look at yours once more, and tick what is so'}</legend>
            ${checklist.map((line, i) => html`<label key=${i}><input type="checkbox" checked=${!!work.checks[i]} onChange=${(e) => save({ checks: { ...latest.current.checks, [i]: e.target.checked } })} /><span><${Md} inline src=${line} /></span></label>`)}</fieldset>`}
          ${parts.after && draw(text.after)}`}
        ${work.text?.trim() && html`<div class="d-block d-own"><h3>What you wrote here before</h3><p>${work.text}</p></div>`}
        ${!all && answer && !work.open && html`<p class="d-block d-more-ways"><button type="button" class="d-link" data-testid="project-peek" onClick=${compare}>Stuck? See a good answer</button></p>`}`}
    </${Words}><${Seam} />
    ${mine.length ? html`<div class="d-desk" data-shows=${own.at >= 0 ? 'file' : look_ ? 'given' : 'prompt'} data-shell=${dock && own.at >= 0 ? '' : undefined}>
      <${OwnFiles} own=${own} row=${row} lit=${wanted || lit === 'next' || lit === 'answer' ? null : lit} lower=${dock || null} idle=${open === 0 && own.facts.empty ? 'Write your first line in the file, then press Run.' : 'Press Run whenever you want to see what it does.'} rest=${html`<${Scene} of="rest" ...${scene} play=${own.play?.arrived && !own.facts.stale ? own.play : null} />`} />
      ${look_ && html`<${LookAt} key=${look_.key} ...${look_}>${row}</${LookAt}>`}
      ${own.front === 'prompt' && html`<${Prompt} prompt=${prompt}>${row}</${Prompt}>`}
    </div>` : dock ? html`<div class="d-desk" data-shows="shell" data-shell>${dock}</div>` : html`<${Scene} of="beside" ...${scene} />`}
  </${Frame}>`;
}

// It is finished: what he has now, and the ways on.
function ProjectEnd({ courseId, unitId, c, model, E }) {
  const { state } = useStore();
  const { capstone } = c.units[unitId];
  const { title, task } = projectText(capstone, c.units[unitId].title);
  const words = isWordProject(capstone, codeCourse(capstone, model));
  const steps = words ? wordSteps(capstone)?.steps || partsOf(task).filter((p) => p.head).map((p) => ({ title: p.head.replace(/^Part \d+[.:]\s*/, '') })) : projectSteps(task).steps;
  const own = projectFiles({ ...capstone, prompt_md: task }, codeCourse(capstone, model)).find((f) => !f.look);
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
    onward=${ways[0]} others=${ways.slice(1)} scene=${{ steps: steps.map((s, i) => ({ key: i, title: s.title.replace(/`/g, '') })), end: 'end of the project', made: own && { name: own.name, folder: own.folder } }} />`;
}

// The way to it from a project that is finished, whenever he opens it again.
export const LastPage = ({ courseId, unitId, capstone }) => (capstone.closing_md && answerSeen(capstone, getDraft(projectKey(courseId, unitId)))
  ? html`<a class="d-quiet d-back" href=${closingHref(courseId, unitId)} data-testid="project-last">Read the last page</a>` : html`<span></span>`);

// The last page of a course's last project: a few words, and the way back.
export function DeskLastPage({ courseId, unitId, c, model }) {
  const { title, body } = closingText(c.units[unitId].capstone);
  return html`<${Ending} courseId=${courseId} topicId=${model.units[unitId].route.at(-1)} testid="project-last-page" place=${{ no: null, name: 'The last page' }} title=${title || 'The last page'} says=${[html`<${Text} md=${body} />`]}
    onward=${{ words: 'Back to your course', href: `#/c/${courseId}` }} others=${[{ words: 'Back to your project', href: `#/c/${courseId}/u/${unitId}/project` }]} scene=${{ steps: [], end: 'the end' }} />`;
}
