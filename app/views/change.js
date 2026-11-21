import { html, useState, useEffect, useRef, cx, Icon } from '../lib.js';
import { getState } from '../store.js';
import { changeStatus, startChange, applyCourseChange, cancelCourseChange, getBridge } from '../tutor-client.js';
import { providerOf, effortFor, PROVIDER_IDS } from '../core/tutor.js';
import { Modal } from './ui.js';
import { Button, IconButton, Chip, Field, Input } from './kit.js';
import { pollMs } from '../core/poll.js';

const LIVE = new Set(['thinking', 'applying', 'writing', 'cancelling']);
export const BUILDING = new Set(['applying', 'writing']);
const known = {};
const subs = {};
const timers = {};
const gens = {};
let onUpdated = () => {};
export const onCourseUpdated = (f) => { onUpdated = f; };

const notify = (course) => { for (const f of subs[course] || []) f(known[course]); };

async function poll(course) {
  const gen = (gens[course] = (gens[course] || 0) + 1);
  clearTimeout(timers[course]);
  const prev = known[course];
  const c = await changeStatus(course);
  if (gen !== gens[course]) return;
  known[course] = c;
  notify(course);
  if (prev && c && ((BUILDING.has(prev.state) && !BUILDING.has(c.state)) || (prev.state === 'applying' && c.state === 'writing'))) onUpdated(course);
  if (subs[course]?.size) timers[course] = setTimeout(() => poll(course), pollMs(!!c && LIVE.has(c.state)));
}

export function useChange(course) {
  const [c, set] = useState(known[course]);
  useEffect(() => {
    if (!course) return undefined;
    (subs[course] ||= new Set()).add(set);
    poll(course);
    return () => { subs[course].delete(set); if (!subs[course].size) { gens[course] = (gens[course] || 0) + 1; clearTimeout(timers[course]); } };
  }, [course]);
  return c;
}

const setKnown = (course, c) => { known[course] = c; notify(course); poll(course); };

export const isBuilding = (c) => !!c && BUILDING.has(c.state);

export function BuildingLine({ change, testid = 'course-building' }) {
  if (!isBuilding(change)) return null;
  return html`<p class="build-line course-building" data-testid=${testid} role="status"><span class="build-dot" aria-hidden="true"></span>Being built</p>`;
}

const readFile = (f) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve({ name: f.name, type: f.type, data: String(r.result).replace(/^data:[^,]*,/, '') });
  r.onerror = () => reject(r.error);
  r.readAsDataURL(f);
});

export function settingsChoice() {
  const settings = getState().settings;
  const health = getBridge().health;
  const provider = providerOf(settings);
  const model = settings.tutor_models?.[provider] || null;
  return { provider, model, effort: effortFor(health, provider, model, settings), efforts: Object.fromEntries(PROVIDER_IDS.map((p) => [p, effortFor(health, p, null, settings)])) };
}

export function ChangeBox({ courseId }) {
  const c = useChange(courseId);
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [note, setNote] = useState(null);
  const [sending, setSending] = useState(false);
  const [asked, setAsked] = useState(false);
  const pick = useRef();
  const offline = c === undefined;
  const send = async (e) => {
    e.preventDefault();
    setNote(null);
    setSending(true);
    try {
      const body = { course: courseId, text: text.trim(), files: await Promise.all(files.map(readFile)), ...settingsChoice() };
      setKnown(courseId, await startChange(body));
      setText(''); setFiles([]);
    } catch (err) {
      setNote(err.code === 'busy' ? 'Another change is being made. One change at a time.' : err.message);
    } finally { setSending(false); }
  };
  const act = async (f) => { setAsked(true); try { setKnown(courseId, await f(courseId)); } catch (err) { setNote(err.message); } finally { setAsked(false); } };
  const state = c?.state;
  const showPreview = state === 'ready' || state === 'empty';
  return html`<section class="change-box" data-testid="change-box" data-state=${state || (offline ? 'offline' : 'idle')}>
    <h2 class="h-sm">Change this course</h2>
    ${state === 'thinking' || state === 'cancelling' ? html`<p class="build-line" data-testid="change-thinking" role="status"><span class="build-dot" aria-hidden="true"></span>${state === 'cancelling' ? 'Stopping…' : c.files?.length || c.links?.length ? 'Reading your request and your papers. This can take a few minutes.' : 'Reading your request…'} ${state === 'thinking' && html`<${Button} variant="quiet" class="small" type="submit" data-testid="change-stop" disabled=${asked} onClick=${() => act(cancelCourseChange)}>Cancel</${Button}>`}</p>`
      : BUILDING.has(state) ? html`<p class="build-line" data-testid="change-applying" role="status"><span class="build-dot" aria-hidden="true"></span>${state === 'applying' ? 'Updating your course…' : 'Updating your course. New lessons appear as they are written.'}</p>`
      : html`<form class="change-form" onSubmit=${send} data-testid="change-form">
        <div class="change-row">
          <${Field} class="change-field" id="change-input" label=${html`<span class="sr-only">What should change?</span>`}>${(p) => html`<${Input} class="change-input" data-testid="change-input" autocomplete="off" placeholder="e.g. skip IAM basics, or my exam is on 20 Dec" value=${text} disabled=${offline} onInput=${(e) => setText(e.target.value)} ...${p} />`}</${Field}>
          <${IconButton} icon="clip" size=${16} class="change-attach" data-testid="change-attach" label="Attach files" disabled=${offline} onClick=${() => pick.current?.click()} />
          <input ref=${pick} type="file" multiple hidden data-testid="change-files" accept=".pdf,.txt,.md,.html,.htm,image/*" onChange=${(e) => { setFiles([...files, ...e.target.files].slice(0, 8)); e.target.value = ''; }} />
          <${Button} type="submit" data-testid="change-send" disabled=${offline || sending || (!text.trim() && !files.length)}>${sending ? 'Sending…' : 'See the change'}</${Button}>
        </div>
        ${files.length > 0 && html`<ul class="change-files">${files.map((f, i) => html`<${Chip} as="li" icon="clip">${f.name}<${IconButton} icon="close" size=${12} class="chip-x" label=${`Remove ${f.name}`} onClick=${() => setFiles(files.filter((_, j) => j !== i))} /></${Chip}>`)}</ul>`}
        ${offline ? html`<p class="small muted" data-testid="change-offline">Changing a course needs the Adhyayan app running on your computer.</p>` : html`<p class="small muted">Say it in your own words. Attach past papers, notes or links to add them. Nothing changes until you press Apply.</p>`}
        ${state === 'failed' && html`<p class="goal-note small" data-testid="change-failed" role="status">${c.message || 'Couldn’t make that change.'}</p>`}
        ${state === 'done' && html`<p class="ok-text small" data-testid="change-done" role="status">Your course is updated.</p>`}
        ${note && html`<p class="goal-note small" role="status">${note}</p>`}
      </form>`}
    ${showPreview && html`<${ChangePreview} change=${c} asked=${asked} onApply=${() => act(applyCourseChange)} onCancel=${() => act(cancelCourseChange)} />`}
  </section>`;
}

export function ChangePreview({ change, asked, onApply, onCancel }) {
  const p = change.preview;
  const empty = change.state === 'empty' || !p?.lines?.length;
  return html`<${Modal} title=${empty ? 'Nothing to change' : 'Here’s the change'} onClose=${onCancel}>
    <div class="change-preview" data-testid="change-preview">
      ${change.reply && html`<p class="lede small" data-content>${change.reply}</p>`}
      ${!empty && html`<ul class="change-lines">${p.lines.map((l) => html`<li class=${cx('cl', `cl-${l.kind}`)} data-kind=${l.kind}><span class="cl-mark" aria-hidden="true">${{ add: '+', remove: '−', move: '↕', deadline: '◷', section: '+', revise: '✎', check: '!' }[l.kind] || '•'}</span><span data-content>${l.text}</span></li>`)}</ul>`}
      ${!empty && p.time && html`<p class="small muted" data-testid="change-time">${p.time}</p>`}
      ${(change.cannot || []).length > 0 && html`<div class="change-cannot small" data-testid="change-cannot"><p class="muted">Not changed:</p><ul>${change.cannot.map((x) => html`<li data-content>${x}</li>`)}</ul></div>`}
      ${!empty && html`<p class="kept" data-testid="change-kept"><${Icon} name="check" size=${14} /> ${p.kept}</p>`}
      <div class="btn-row">${empty ? html`<${Button} variant="primary" type="submit" data-testid="change-close" disabled=${asked} onClick=${onCancel}>OK</${Button}>`
        : html`<${Button} variant="primary" type="submit" data-testid="change-apply" disabled=${asked} onClick=${onApply}>Apply</${Button}><${Button} variant="ghost" type="submit" data-testid="change-cancel" disabled=${asked} onClick=${onCancel}>Cancel</${Button}>`}</div>
    </div>
  </${Modal}>`;
}
