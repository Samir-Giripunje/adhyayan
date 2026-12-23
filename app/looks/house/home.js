// Home of the House: the course as a house, a room for each unit, and beside it the one card that says where the
// learner is. Everything shown comes from the story (app/core/house.js).
import { html, useState, useEffect, useMemo, useRef, cx } from '../../lib.js';
import { go } from '../../learner.js';
import { greeting, homeLead, whereLine, roomLamps, tonight, numberWord } from '../../core/house.js';
import { useCourseStory } from '../data.js';
import { nextLine, nextButton } from '../../views/home.js';
import { useLessons, stateOf } from '../../views/generate.js';
import { useChange, BuildingLine } from '../../views/change.js';
import { ownFile } from '../../files.js';
import { FileCard } from './file.js';
import { Building } from '../plain/building.js';
import { ROOMS, house, PLACE, FH, floorTop } from './art.js';
import { Picture } from './pictures.js';
import { readyRoom } from './room.js';
import { useLight, Ic, Defs, Diya, skyBody } from './common.js';

export const drawable = (courseId, story) => courseId === 'python' && story.stages.map((s) => s.units.length).join() === '3,4,5,3,2,4';

const BOX = '-40 -872 900 900';
const stateKey = (st) => st.map((v) => v.join('')).join('.');

// The inside of the house's drawing. The names of the floors are words of the page, not of the picture (they stay
// sharp and are read aloud), so the drawing's own are left out.
export function houseBody(th, lamps, exams) {
  return house(th, { unit: (n) => lamps[n - 1], exam: (i) => exams[i], title: () => '' }).replace(/<text class="stname"[\s\S]*?<\/text>/g, '');
}

export function houseState(story, full) {
  const lamps = Array.from({ length: 21 }, (_, i) => { const u = story.units[i]; const count = ROOMS[i + 1].lamps.length; return full ? Array(count).fill(1) : roomLamps(u, count); });
  const exams = story.stages.map((s) => (full || s.passed ? 1 : 0));
  return { lamps, exams };
}

function HouseDrawing({ view, onUnit }) {
  const { story, courseId } = view;
  const th = useLight();
  const [all, setAll] = useState(false);
  const [ready, setReady] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [tip, setTip] = useState(null);
  const box = useRef();
  const now = useMemo(() => houseState(story, false), [story]);
  const full = useMemo(() => houseState(story, true), [story]);
  // The finished house is painted while nothing else happens, so that the click costs nothing.
  useEffect(() => { const t = setTimeout(() => setReady(true), 900); return () => clearTimeout(t); }, []);
  const sig = stateKey(now.lamps) + now.exams.join('');
  // The room the learner is most likely to open is painted while nothing else happens; any other when it is pointed at.
  useEffect(() => { if (!story.here) return undefined; const t = setTimeout(() => readyRoom(story.here, th), 1400); return () => clearTimeout(t); }, [story, th]);
  const point = (u) => (e) => { readyRoom(u, th); setTip({ u, r: e.currentTarget.getBoundingClientRect() }); };
  const into = (u) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !box.current) return onUnit(u);
    const H = box.current, p = PLACE[u.n], w = H.offsetWidth, side = Math.max(430, Math.min(520, innerWidth * 0.315)) + 18;
    const q = w / 900, k = (innerWidth - side) / (p.w * q), r = H.getBoundingClientRect(), fy = (p.y + 94 + 872) * q;
    setTip(null);
    setZoom(`translate(${side - (p.x + 40) * q * k - r.left}px,${innerHeight - 44 - fy * k - r.top}px) scale(${k})`);
    setTimeout(() => onUnit(u), 420);
    return undefined;
  };
  return html`<div class=${cx('hs-house', zoom && 'zoom')} ref=${box} style=${zoom ? `transform:${zoom}` : ''} role="group" aria-label=${`The house: ${story.units.length} rooms, one for each unit`}>
    <${Picture} name=${`house|${th}|${sig}`} viewBox=${BOX} draw=${() => houseBody(th, now.lamps, now.exams)} cls="hs-now" />
    ${ready && html`<${Picture} name=${`house|${th}|full`} viewBox=${BOX} draw=${() => houseBody(th, full.lamps, full.exams)} cls=${cx('hs-full', all && 'show')} />`}
    ${story.stages.map((s, i) => { const x = (i >= 4 ? 133 : -17) + 22, y = floorTop(i) - 11; return html`<span key=${s.id} class="hs-stname" style=${`left:${(x + 40) / 9}%;top:${(y + 872) / 9}%`}>${s.n}<span>${s.title}</span></span>`; })}
    ${story.units.map((u) => { const p = PLACE[u.n]; return html`<button type="button" key=${u.id} class="hs-door" data-unit=${u.id} aria-label=${`Unit ${u.n}: ${u.title}`} style=${`left:${(p.x + 40) / 9}%;top:${(p.y + 872) / 9}%;width:${p.w / 9}%;height:${FH / 9}%`}
      onClick=${() => into(u)} onPointerEnter=${point(u)} onPointerLeave=${() => setTip(null)} onFocus=${(e) => e.currentTarget.matches(':focus-visible') && point(u)(e)} onBlur=${() => setTip(null)}></button>`; })}
  </div>
  ${tip && html`<div class="hs-tip" role="status" style=${`left:${Math.max(12, Math.min(innerWidth - 312, tip.r.left + tip.r.width / 2 - 150))}px;bottom:${innerHeight - tip.r.top + 12}px`}>
    <small>Unit ${tip.u.n}</small><h3>${tip.u.title}</h3><p>${tip.u.lit ? `${tip.u.lit} of ${tip.u.total} lessons done` : `${tip.u.total} lessons`}</p></div>`}
  <div class="hs-foot">
    <button type="button" class="lk-key lk-quiet" data-testid="house-done" aria-pressed=${all} onClick=${() => { setReady(true); setAll(!all); }}><${Ic} n="lamp" /><span>${all ? `Back to ${tonight(new Date().getHours())}` : 'See the house when you are done'}</span></button>
    <button type="button" class="lk-key lk-quiet" data-testid="all-units" onClick=${() => onUnit(null)}><${Ic} n="list" />All ${story.units.length} units</button>
  </div>`;
}

// The list of all units, by stage, each with how far the learner is. Escape or a click beside it closes it.
export function AllUnits({ view, onClose }) {
  const { story, courseId } = view;
  const ref = useRef();
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    ref.current?.querySelector('button')?.focus();
    return () => window.removeEventListener('keydown', k);
  }, []);
  return html`<div class="hs-all" role="dialog" aria-modal="true" aria-label=${`All ${story.units.length} units`} data-testid="all-units-list" onClick=${(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div class="lk-panel"><div class="lk-face" ref=${ref}>
      <div class="lk-head"><b>All ${story.units.length} units</b><a class="lk-word" href=${`#/c/${courseId}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}`); }}>The whole course, step by step</a><button type="button" class="lk-iconkey" aria-label="Close" onClick=${onClose}><${Ic} n="close" /></button></div>
      <div class="hs-cols lk-scroll">${story.stages.map((s) => html`<section key=${s.id}><h3>${s.title || `Part ${s.n}`}</h3><ul>${s.units.map((u) => html`<li key=${u.id}><button type="button" data-unit=${u.id} onClick=${() => { onClose(); go(courseId, `#/c/${courseId}/u/${u.id}`); }}><span>${u.n}</span><span>${u.title}</span><span>${u.lit ? `${u.lit} of ${u.total}` : `${u.total} ${u.total === 1 ? 'lesson' : 'lessons'}`}</span></button></li>`)}</ul></section>`)}</div>
    </div></div>
  </div>`;
}

function Wicks({ unit, at }) {
  if (!unit?.lessons.length) return null;
  return html`<div class="lk-wicks" aria-hidden="true">${unit.lessons.map((l) => html`<i key=${l.id} class=${cx(l.id === at ? 'here' : l.lamp === 1 && 'on')}></i>`)}</div>`;
}

function Card({ view }) {
  const { story, n, courseId } = view;
  const lessons = useLessons(n.unwritten ? courseId : null);
  const change = useChange(courseId);
  const state = stateOf(lessons, n.upcoming);
  const unit = story.byId[story.current?.unit] || story.here;
  const href = n.unwritten && !n.practice ? `#/next/${courseId}` : n.href;
  const open = (h) => (e) => { e.preventDefault(); go(courseId, h); };
  const normal = n.item && !n.unwritten && !(n.finished && !['activity', 'project'].includes(n.item.kind));
  const lessonAt = story.current?.spot === 'lesson' ? unit?.lessons.find((l) => l.id === story.current.id) : null;
  const kicker = !normal ? (story.finished ? 'The house is yours' : 'Where you are') : n.copy.resume || lessonAt?.lamp === 0.5 ? 'Go on where you stopped' : story.started ? 'Next' : 'Start here';
  const where = [n.finished ? '' : whereLine(story, story.current), n.finished ? 'All topics done' : `Topic ${n.path.position} of ${n.path.total}`].filter(Boolean).join(' · ');
  return html`<article class="lk-panel hs-card continue-card" data-testid="continue-card" data-course=${courseId} data-vt-scope><i class="lk-rim"></i><div class="lk-face"><i class="lk-glow"></i>
    <small>${kicker}</small>
    <h2 data-testid="next-line">${normal ? html`<span class=${kicker === 'Next' ? 'hs-unseen' : 'hs-pre'}>Next: </span>${n.copy.title}${n.copy.min ? html`<span class="hs-min"> · ${n.copy.min} min</span>` : ''}` : nextLine(n, state)}</h2>
    <p class="hs-sub">${where}</p>
    <${BuildingLine} change=${change} />
    <${Wicks} unit=${unit} at=${lessonAt?.id} />
    <div class="hs-row">
      <a class="lk-key lit" data-testid="continue" href=${href} onClick=${open(href)}>${nextButton(n)} <${Ic} n="right" /></a>
      <i class="lk-perch" data-perch></i>
      ${unit && html`<a class="lk-word" href=${`#/c/${courseId}/u/${unit.id}`} onClick=${open(`#/c/${courseId}/u/${unit.id}`)}>Look into the room</a>`}
    </div>
    ${n.copy?.note && html`<p class="hs-note" data-testid="next-why">${n.copy.note}</p>`}
  </div></article>`;
}

// What the learner can also do today: the recall that is due, a project left open, the files.
function Also({ view }) {
  const { story, n, courseId } = view;
  const [files, setFiles] = useState([]);
  const [reading, setReading] = useState(null);
  useEffect(() => { let live = true; Promise.all(['report.py', 'tally.py'].map(async (name) => ({ name, text: await ownFile(name) }))).then((x) => live && setFiles(x.filter((f) => f.text != null))); return () => { live = false; }; }, [courseId]);
  // read afresh at the click: he may have changed it outside since the page was drawn
  const read = async (name) => { const text = await ownFile(name); if (text != null) setReading({ name, text }); };
  const review = n.item?.kind !== 'review' ? story.review : null;
  const waiting = story.units.filter((u) => u.done && u.project && u.project.state !== 'done' && !(n.item?.kind === 'project' && n.item.ref === u.id)).pop();
  const open = (h) => (e) => { e.preventDefault(); go(courseId, h); };
  return html`<div class="hs-also">
    ${review && html`<a class="lk-word hs-recall" data-testid="recall-due" href="#/review"><${Ic} n="star" />${review.count} recall question${review.count === 1 ? '' : 's'} due today</a>`}
    ${waiting && html`<p data-testid="project-open">Not done yet: the project <a href=${`#/c/${courseId}/u/${waiting.id}/project`} onClick=${open(`#/c/${courseId}/u/${waiting.id}/project`)}>${waiting.project.title}</a>.</p>`}
    ${files.length > 0 && html`<p class="hs-mine"><span>Your files</span>${files.map((f) => html`<button type="button" class="lk-file" key=${f.name} title="Open the file" aria-label=${`Open the file ${f.name}`} onClick=${() => read(f.name)}><${Ic} n="file" />${f.name}</button>`)}</p>`}
    ${reading && html`<${FileCard} name=${reading.name} text=${reading.text} onClose=${() => setReading(null)} />`}
    <p class="hs-ways"><a class="lk-word" href=${`#/c/${courseId}`} onClick=${open(`#/c/${courseId}`)}>View path</a><a class="lk-word" href="#/street">Your courses</a></p>
  </div>`;
}

export function HomeView({ courseId, children }) {
  const view = useCourseStory(courseId);
  const { story } = view;
  const th = useLight();
  const root = useRef();
  const [all, setAll] = useState(false);
  const hour = new Date().getHours();
  const house = drawable(courseId, story);
  const onUnit = (u) => (u ? go(courseId, `#/c/${courseId}/u/${u.id}`) : setAll(true));
  return html`<div class="hs-page home returning" data-testid="home" ref=${root}>
    <${Defs} />
    <div class="hs-hero">
      <${Picture} name=${`sky|${th}|home`} viewBox="0 0 1440 900" par="xMidYMax slice" draw=${() => skyBody(th)} cls="hs-sky" />
      <div class="hs-greet">
        <h1>${greeting(hour)}</h1>
        <p class="hs-lead">${homeLead(story)}</p>
        <${Card} view=${view} />
        <${Also} view=${view} />
      </div>
      ${house ? html`<${HouseDrawing} view=${view} onUnit=${onUnit} />` : html`<div class="hs-plain"><${Building} story=${story} onUnit=${onUnit} /><button type="button" class="lk-key lk-quiet" data-testid="all-units" onClick=${() => setAll(true)}><${Ic} n="list" />All ${numberWord(story.units.length)} units</button></div>`}
    </div>
    ${all && html`<${AllUnits} view=${view} onClose=${() => setAll(false)} />`}
    <${Diya} root=${root} deps=${[courseId, th, story.current?.id, story.current?.spot]} />
    ${children}
  </div>`;
}
