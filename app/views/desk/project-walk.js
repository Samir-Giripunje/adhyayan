// A project of words, step by step (core/project-steps.js, wordSteps): as with a good teacher across the table. On the
// left one step's questions, on the right his page for that step, saved as he types; Compare lays this step's good answer
// under his words, with the questions still in view. Nobody is forced: any step can be opened, written or left; what the
// project is about ("What you know") is one press away from every step; at the end his whole answer stands in one piece.
// He comes back to the step he left. Nobody checks anything, and nothing waits for it.
import { html, Md, useState, useEffect, useLayoutEffect, useRef, useMemo } from '../../lib.js';
import { emit, getDraft, setDraft, flush } from '../../store.js';
import { Ic, Key, Surface } from '../../looks/kit.js';
import { useCourseStory } from '../../looks/data.js';
import { projectKey, projectState, projectText } from '../../core/project.js';
import { go } from '../../learner.js';
import { setCtx } from '../tutor.js';
import { useDesk, Frame } from './frame.js';
import { Words } from './words.js';
import { Seam, useFacts } from './task.js';
import { Text, LastPage } from './project.js';

const ENOUGH = 60; // letters: from here on Compare is offered as his next move

// What is asked in a step's text: its first numbered list, with a short line that leads into it; where it has none, its
// last paragraph. The scene stands above it.
function asksOf(box) {
  const text = box?.querySelector('[data-step-text]');
  if (!text) return null;
  const list = [...text.querySelectorAll('ol')].find((el) => !el.parentElement.closest('ol'));
  if (!list) return text.querySelector('.md')?.lastElementChild || text;
  const lead = list.previousElementSibling;
  return lead?.tagName === 'P' && lead.textContent.length < 80 ? lead : list;
}
const whole = (box, el) => { const last = box.querySelector('[data-step-text]'); return !el || (last.getBoundingClientRect().bottom <= box.getBoundingClientRect().bottom - 16 && el.getBoundingClientRect().top >= box.getBoundingClientRect().top); };
const toAsks = (box, smooth) => {
  const el = asksOf(box);
  if (el) box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 18, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
};

// Where he is: 'know' (the scene), a step's number, or 'end'.
function Way({ steps, at, notes, compared, onGo }) {
  const says = (s) => [`Step ${s.n}: ${s.title}`, (notes[s.n] || '').trim() && 'written', compared[s.n] && 'compared'].filter(Boolean).join(', ');
  const end = (id, words, ic) => html`<button type="button" class="d-route-end" aria-current=${at === id ? 'step' : undefined} data-testid=${`project-way-${id}`} onClick=${() => onGo(id)}><${Ic} n=${ic} /><span>${words}</span></button>`;
  return html`<nav class="d-route" aria-label="The steps" data-many=${steps.length > 8 ? '' : undefined}>${end('know', 'What you know', 'box')}
    <ol>${steps.map((s) => html`<li key=${s.n}><button type="button" aria-current=${at === s.n ? 'step' : undefined} aria-label=${says(s)} title=${s.title.replace(/`/g, '')} data-written=${(notes[s.n] || '').trim() ? '' : undefined} data-compared=${compared[s.n] ? '' : undefined} data-testid=${`project-way-${s.n}`} onClick=${() => onGo(s.n)}><b>${s.n}</b></button></li>`)}</ol>
    ${end('end', 'All of it', 'tick')}</nav>`;
}

function Copy({ text }) {
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); } catch { /* the words can still be selected */ } };
  return html`<button type="button" class="d-quiet d-copy-all" data-testid="project-copy" onClick=${copy}>${done ? 'Copied' : 'Copy it all'}</button>`;
}

const Good = ({ step, onFold }) => html`<section class="d-good" data-testid="project-compare-open" data-content>
  <header><h3>A good answer for step ${step.n}</h3>${onFold && html`<button type="button" class="d-quiet" data-testid="project-fold" onClick=${onFold}>Fold it away</button>`}</header>
  <p class="d-soft">One good way, not the only one. Look for what yours does differently, and why.</p><${Text} md=${step.answer} /></section>`;

export function ProjectWalk({ courseId, unitId, c, model, E, walk, onOver }) {
  const desk = useDesk(courseId);
  const unit = c.units[unitId];
  const { capstone } = unit;
  const { story } = useCourseStory(courseId);
  const u = story.units.find((x) => x.id === unitId);
  const key = projectKey(courseId, unitId);
  const [work, setWork] = useState(() => ({ text: '', open: false, checks: {}, notes: {}, compared: {}, at: null, ...(getDraft(key) || {}) }));
  const latest = useRef(work);
  const save = (patch) => { const next = { ...latest.current, ...patch }; latest.current = next; setWork(next); setDraft(key, next); };
  useEffect(() => () => flush(), []);
  const { title } = useMemo(() => projectText(capstone, unit.title), [capstone]);
  const { steps } = walk;
  const finished = projectState(E, courseId, unitId) === 'done';
  const stepOf = (n) => steps.find((s) => s.n === n);
  const [peek, setPeek] = useState(false); // he looks at what he knows, and has not left his step
  const [ending, setEnding] = useState(finished); // a finished project opens at its end, until he goes elsewhere
  const [before, setBefore] = useState(false); // the one long page of before is shown
  const [folded, setFolded] = useState({});
  const here = stepOf(work.at); // the step he is at, whatever he looks at
  const at = peek ? 'know' : ending || work.at === 'end' ? 'end' : here ? here.n : 'know';
  const step = stepOf(at);
  const page = step || here || steps[0]; // whose page stands on the right
  const i = steps.indexOf(page);
  const next = steps[i + 1];
  const list = capstone.checklist || [];
  const words = (n) => (work.notes[n] || '').trim();
  const old = (work.text || '').trim();
  const room = `#/c/${courseId}/u/${unitId}`;

  const goTo = (to) => {
    setEnding(false); setPeek(false); setBefore(false);
    if (to === 'know' && work.at != null) { setPeek(true); return; }
    if (to !== 'know') save({ at: to });
  };
  // comparing brings the questions beside the answer, not the scene
  const bring = useRef(false);
  const compare = (n) => { bring.current = at === n; save({ open: true, compared: { ...latest.current.compared, [n]: true } }); setFolded((f) => ({ ...f, [n]: false })); setBefore(false); };
  const compareAll = () => save({ open: true, compared: Object.fromEntries(steps.map((s) => [s.n, true])) });
  const finish = () => { emit('project.finish', { course: courseId, unit: unitId, title }); onOver(); };
  const later = () => { emit('project.later', { course: courseId, unit: unitId, on: true }); go(courseId, room); };

  const compared = !!(step && work.compared[step.n]);
  const written = step ? words(step.n).length >= ENOUGH : false;
  const move = at === 'know' || at === 'end' || compared || written ? 'next' : 'guess';
  useFacts(desk, move, { 'data-done': finished, 'data-at': String(at) });
  useEffect(() => { document.title = title; }, []);
  useEffect(() => { setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: step?.title || '', section: `Project · ${title}${step ? `, step ${step.n}` : ''}`, selection: '' }); }, [at]);
  const box = useRef();
  const side = useRef();
  // each step's words stay where he left them, over a look elsewhere and over the next evening
  const [below, setBelow] = useState(false); // the questions are not all in view
  const look = () => { const el = asksOf(box.current); setBelow(!!el && !whole(box.current, el) && el.getBoundingClientRect().top > box.current.getBoundingClientRect().top + 30); };
  useLayoutEffect(() => {
    const el = box.current;
    el.scrollTo({ top: latest.current.scroll?.[at] || 0 });
    side.current?.scrollTo({ top: 0 });
    look();
    let timer;
    const moved = () => {
      look();
      latest.current = { ...latest.current, scroll: { ...latest.current.scroll, [at]: Math.round(el.scrollTop) } };
      clearTimeout(timer);
      timer = setTimeout(() => setDraft(key, latest.current), 300);
    };
    el.addEventListener('scroll', moved, { passive: true });
    window.addEventListener('resize', look);
    return () => { el.removeEventListener('scroll', moved); window.removeEventListener('resize', look); clearTimeout(timer); setDraft(key, latest.current); };
  }, [at, page.n]);
  useLayoutEffect(() => { if (bring.current) { bring.current = false; toAsks(box.current, true); } });

  const onward = at === 'know' ? { words: here ? `Back to step ${here.n}` : `Begin with step ${steps[0].n}`, onClick: () => goTo(here ? here.n : steps[0].n), testid: 'project-begin' }
    : at === 'end' ? (finished ? { words: desk.look.voice.back(story, u), href: room, testid: 'project-room' }
      : !work.open ? { words: 'Compare with a good answer', onClick: compareAll, testid: 'project-compare' } : { ...desk.look.voice.project(courseId), onClick: finish, testid: 'project-finish' })
    : compared ? (next ? { words: `On to step ${next.n}`, onClick: () => goTo(next.n), testid: 'project-next-step' } : { words: 'Read it all through', onClick: () => goTo('end'), testid: 'project-next-step' })
    : { words: 'Compare with a good answer', onClick: () => compare(step.n), no: !words(step.n), testid: 'project-compare' };
  const skip = step && !compared && (next ? { words: `Step ${next.n}`, to: next.n } : { words: 'All of it', to: 'end' });
  // at a step the row holds the two ways on, and no more: it can be left from here as from any page, by the room's name
  const left = skip ? html`<button type="button" class="d-quiet" data-testid="project-skip" onClick=${() => goTo(skip.to)}>${skip.words}<${Ic} n="right" /></button>`
    : finished ? html`<${LastPage} courseId=${courseId} unitId=${unitId} capstone=${capstone} />` : html`<button type="button" class="d-quiet d-back" data-testid="project-later" onClick=${later}>Leave it for later</button>`;
  const bar = { courseId, topicId: model.units[unitId].route.at(-1), ask: true, place: { no: null, name: 'The project of this unit' }, up: { href: room, unit: unit.title.split(':')[0], n: u?.n } };
  const ownLink = old && html`<p class="d-block d-more-ways"><button type="button" class="d-link" data-testid="project-earlier-link" onClick=${() => setBefore(true)}>What you wrote on one long page before is kept: read it</button></p>`;

  const header = at === 'end' ? { title: 'Look at yours once more', kicker: title }
    : at === 'know' ? { title, kicker: 'What you know' } : { title: html`<${Md} inline src=${step.title} />`, kicker: `Step ${step.n} of ${steps.at(-1).n}` };

  const all = steps.map((s) => `${`Step ${s.n}. ${s.title}`}\n\n${words(s.n) || '(nothing written)'}`).concat(old ? [`What I wrote on one long page\n\n${old}`] : []).join('\n\n\n');
  const paper = at === 'end' ? html`
      <h2 class="d-answers-name"><${Ic} n="pen" />Your answer, all of it<${Copy} text=${all} /></h2>
      <div class="d-write" data-beside ref=${side} data-testid="project-whole">
        ${steps.map((s) => html`<section class="d-whole" key=${s.n}><div class="d-own"><h3>Step ${s.n}. <${Md} inline src=${s.title} /></h3>
          ${words(s.n) ? html`<p>${work.notes[s.n]}</p>` : html`<p class="d-soft">Nothing written yet. <button type="button" class="d-link" data-testid=${`project-write-${s.n}`} onClick=${() => goTo(s.n)}>Write it</button></p>`}</div>
          ${work.compared[s.n] ? html`<${Good} step=${s} />` : html`<button type="button" class="d-quiet" data-testid=${`project-compare-${s.n}`} onClick=${() => compare(s.n)}><${Ic} n="hint" />Compare step ${s.n}</button>`}</section>`)}
        ${work.open && steps.every((s) => work.compared[s.n]) && (walk.answerLead || walk.answerAfter) && html`<div class="d-good" data-content><${Text} md=${[walk.answerLead, walk.answerAfter].filter(Boolean).join('\n\n')} /></div>`}
        ${old && html`<div class="d-own" data-testid="project-old"><h3>What you wrote on one long page</h3><p>${work.text}</p></div>`}
      </div>` : html`
      <h2 class="d-answers-name"><${Ic} n="pen" />${before ? 'What you wrote before' : `Your page for step ${page.n}`}
        ${old ? html`<button type="button" class="d-quiet d-earlier" aria-pressed=${before} data-testid="project-earlier" onClick=${() => setBefore(!before)}>${before ? `Back to step ${page.n}` : 'Earlier page'}</button>` : ''}
        <span class="d-soft" data-testid="project-saved">${(before ? old : words(page.n)) ? 'saved as you type' : 'saved as you type, step by step'}</span></h2>
      <div class="d-write d-pages" data-compares=${!before && work.compared[page.n] && !folded[page.n] ? '' : undefined}>
        ${before ? html`<textarea class="d-lines" key="old" aria-label="What you wrote before" data-testid="project-old-text" value=${work.text} onInput=${(e) => save({ text: e.target.value })}></textarea>`
        : html`<textarea class="d-lines" key=${page.n} aria-label=${`Your answer to step ${page.n}`} data-testid="project-answer" placeholder="Write as you think. Short lines and rough numbers are fine; the drawing stays on paper." value=${work.notes[page.n] || ''} onInput=${(e) => save({ notes: { ...latest.current.notes, [page.n]: e.target.value } })}></textarea>
          ${work.compared[page.n] && (folded[page.n] ? html`<p class="d-fold-row"><button type="button" class="d-quiet" data-testid="project-unfold" onClick=${() => setFolded({ ...folded, [page.n]: false })}><${Ic} n="hint" />Show the good answer again</button></p>`
            : html`<div class="d-good-in" key=${`g${page.n}`} ref=${side} tabindex="-1"><${Good} step=${page} onFold=${() => setFolded({ ...folded, [page.n]: true })} /></div>`)}`}
      </div>`;

  return html`<${Frame} desk=${desk} bar=${bar} testid="project" facts=${{ 'data-page': 'project', 'data-unit': unitId, 'data-words': '', 'data-walk': '' }}>
    <${Words} ...${header} label="The project" ways="Go on" askable=${false} box=${box} asked=${move === 'guess'} lit=${move === 'next' && !finished} onward=${onward} left=${left}
      under=${step && below && html`<p class="d-to-asks"><button type="button" class="d-quiet" data-testid="project-asks" onClick=${() => toAsks(box.current, true)}><${Ic} n="down" />The questions</button></p>`}
      top=${html`<${Way} steps=${steps} at=${at} notes=${work.notes} compared=${work.compared} onGo=${goTo} />`}>
      ${at === 'know' && html`<div data-content><${Text} md=${walk.lead} /></div>${ownLink}`}
      ${step && html`<div data-content data-step-text><${Text} md=${step.md} /></div>
        ${!compared && html`<p class="d-block d-more-ways"><button type="button" class="d-link" data-testid="project-peek" onClick=${() => compare(step.n)}>Did it on paper, or stuck? See a good answer for this step</button></p>`}
        ${!work.compared[step.n] && !work.at && ownLink}`}
      ${at === 'end' && html`<p class="d-block">Read your answer through, on the right. It is yours to keep: copy it whenever you like.</p>
        ${list.length > 0 && work.open && html`<fieldset class="d-block d-points" data-testid="project-checklist"><legend>${finished ? 'What you looked at' : 'Now look at yours, and tick what is so'}</legend>
          ${list.map((line, n) => html`<label key=${n}><input type="checkbox" checked=${!!work.checks[n]} onChange=${(e) => save({ checks: { ...latest.current.checks, [n]: e.target.checked } })} /><span><${Md} inline src=${line} /></span></label>`)}</fieldset>`}
        ${walk.after && html`<div data-content><${Text} md=${walk.after} /></div>`}`}
    </${Words}><${Seam} />
    <div class="d-desk" data-shows="writing"><${Surface} name="answers" aria-label="Your answer">${paper}</${Surface}></div>
  </${Frame}>`;
}
