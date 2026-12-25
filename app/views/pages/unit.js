// A unit, written once for every look: its lessons, practice, project and test in one list, where he stands, and the
// look's own world of the unit (the House: its room with a lamp for each lesson; Code: his report.py as it grows).
import { html, useRef, useState, Md } from '../../lib.js';
import { useCourseStory, unitLinks } from '../../looks/data.js';
import { Rows, rowsOf } from '../../looks/rows.js';
import { usePages, World, Guide } from '../../looks/pages.js';
import { useLight } from '../../looks/theme.js';
import { Panel } from '../../looks/kit.js';
import { Ic } from '../../looks/icons.js';
import { useLessons } from '../generate.js';
import { Nowhere } from '../chrome/nowhere.js';
import { MixedLine } from '../practise-again.js';
import { MoreLine } from '../more.js';
import { AboutStep } from './about.js';
import { opener, useOwnFiles } from './parts.js';

export function UnitView({ courseId, unitId }) {
  const view = useCourseStory(courseId);
  const { story } = view;
  const { voice } = usePages();
  const th = useLight();
  const root = useRef();
  const files = useOwnFiles(courseId);
  const lessons = useLessons(courseId);
  const [asked, setAsked] = useState(null);
  const unit = story.byId[unitId];
  if (!unit) return html`<${Nowhere} title="This unit is not here">The course has no unit at this address. It may have been changed since.</${Nowhere}>`;
  const links = unitLinks(view, unit);
  const rows = rowsOf(view, unit, links, voice, { extras: true });
  const current = rows.some((r) => r.cur);
  const here = story.byId[story.stands?.unit];
  const away = !current && here && here.id !== unit.id;
  const open = opener(courseId);
  const stage = story.stages.find((s) => s.units.includes(unit));
  const report = files.find((f) => f.name === 'report.py');
  const about = view.course?.units?.[unit.id]?.outcome;
  // The unit's opening (bench.description) is read once, before the first lesson: it goes when the unit is begun. One
  // that speaks of "the learner" is a note for whoever writes the unit, and may give a mock question away.
  const bench = view.course?.units?.[unit.id]?.bench?.description;
  const fresh = !unit.lit && !unit.half && unit.extras.every((x) => !x.lamp);
  const opening = fresh && bench && !/\bthe learner\b/i.test(bench) ? bench : null;
  const waiting = view.n.model.waiting.filter((id) => view.n.model.info[id]?.unit === unit.id);
  return html`<div class="pg-page pg-unit" data-testid="room" data-unit=${unitId} data-is=${unit.done ? 'done' : unit.lit || unit.half ? 'begun' : 'todo'} ref=${root}>
    <${World} of="unit" view=${view} unit=${unit} rows=${rows} file=${report?.text ?? null} th=${th} />
    ${opening && html`<section class="pg-opening lk-scroll" data-testid="unit-opening" aria-label="Before you start" tabindex="0"><h2>Before you start</h2><${Md} src=${opening} /></section>`}
    <${Panel} as="aside" class=${voice.short(view, unit) ? 'pg-side short' : 'pg-side'} aria-label=${`Unit ${unit.n}: ${unit.title}`}>
      <div class="pg-in">
        <nav class="pg-trail"><a class="lk-word pg-back" href="#/" onClick=${open('#/')}><${Ic} n="house" />${voice.home(view)}</a>${stage && html`<span class="pg-stage" data-extra>${stage.title ? `Stage ${stage.n} · ${stage.title}` : `Stage ${stage.n}`}</span>`}<a class="lk-word pg-whole" href=${`#/c/${courseId}`} onClick=${open(`#/c/${courseId}`)}>All lessons</a></nav>
        <h1><span class="pg-n" data-extra>Unit ${unit.n} · </span>${unit.title}</h1>
        <p class="pg-lead">${voice.unitLead(unit, story, courseId)}</p>
        ${about && html`<p class="pg-about" data-extra><span>By its end you can</span> <${Md} src=${about[0].toLowerCase() + about.slice(1)} inline /></p>`}
      </div>
      <${Rows} view=${view} rows=${rows} onAsk=${() => setAsked(`test:${unit.id}`)} />
      <${MixedLine} courseId=${courseId} model=${view.n.model} unit=${unit.id} />
      ${waiting.length > 0 && html`<${MoreLine} courseId=${courseId} unit=${unit.id} ids=${waiting} lessons=${lessons} />`}
      ${away && html`<div class="pg-ahead"><p>${voice.away(here)}</p><div><a class="lk-key lit" href=${`#/c/${courseId}/u/${here.id}`} onClick=${open(`#/c/${courseId}/u/${here.id}`)}>${voice.awayKey} <${Ic} n="right" /></a><i class="lk-perch" data-perch></i></div></div>`}
    </${Panel}>
    <${AboutStep} courseId=${courseId} view=${view} n=${view.n} step=${asked} lessons=${lessons} onClose=${(o = {}) => { setAsked(null); if (!o.keepFocus) requestAnimationFrame(() => root.current?.querySelector('[data-row="test"]')?.focus()); }} />
    <${Guide} root=${root} deps=${[unitId, th, rows.length, files.length]} />
  </div>`;
}
