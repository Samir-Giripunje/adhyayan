// The Library (#/library): the courses on this computer, each up to date or with an update waiting, then what there is
// still to get, and the problem lists. An update, and a course from a file (#/library/open/<id>: Settings → Advanced →
// Install from a file, or opened with the desktop app), is shown before it is put in: what changes, and that his progress
// is kept. Remove asks first; progress stays and comes back with the course.
import { html, useState, useEffect, useRef, relTime } from '../../lib.js';
import { now } from '../../store.js';
import { libraryStatus, stagedCourse, applyCourse, cancelCourse, removeCourse, getCourse } from '../../library-client.js';
import { refreshCourses } from '../../course-builder.js';
import { useCatalog, loadCatalog, catalogUrl, size } from '../../catalogue.js';
import { usePages, World, Guide } from '../../looks/pages.js';
import { useLight } from '../../looks/theme.js';
import { Panel } from '../../looks/kit.js';
import { Ic } from '../../looks/icons.js';
import { shortTitle } from '../course-facts.js';
import { useStory } from './plots.js';
import { Catalogue, CatalogTrouble, ListRows, Notice, plural } from './catalogue.js';
import { EmptyState, Loading, SkeletonText, Modal, Button } from '../kit.js';

const SOURCE = { file: 'from a file', catalogue: 'from the course catalogue', here: 'made on this computer', download: 'downloaded' };
const sourceLine = (s) => SOURCE[s] || `from ${s}`;

let lastStatus = null;
function useLibrary() {
  const [st, setSt] = useState(lastStatus);
  const load = async () => { try { const s = await libraryStatus(); lastStatus = s; setSt(s); return s; } catch { return null; } };
  return { st, load };
}

export function LibraryPage({ openId = null }) {
  const { voice } = usePages();
  const th = useLight();
  const root = useRef();
  const lib = useLibrary();
  const { cat, jobs } = useCatalog();
  const [loaded, setLoaded] = useState(!!lastStatus);
  const [staged, setStaged] = useState(null);
  const [note, setNote] = useState(null);
  const [checking, setChecking] = useState(false);
  const [all, setAll] = useState(null);
  useEffect(() => { lib.load().finally(() => setLoaded(true)); }, []);
  // A course got from this page (or anywhere) changes the catalogue's answer: the list here follows.
  useEffect(() => { if (loaded) lib.load(); }, [cat]);
  useEffect(() => { if (openId) stagedCourse(openId).then(setStaged, (e) => setNote({ is: 'bad', text: e.message })); }, [openId]);
  const stage = async (p) => { setNote(null); try { setStaged(await p); scrollTo({ top: 0 }); } catch (e) { setNote({ is: 'bad', text: e.message, details: e.details }); } };
  const leaveOpen = () => { setStaged(null); if (openId) history.replaceState(null, '', '#/library'); };
  const done = async (r) => {
    leaveOpen();
    await refreshCourses();
    await Promise.all([lib.load(), loadCatalog()]);
    if (!r) return;
    const kept = r.kept?.length ? ` ${plural(r.kept.length, 'lesson')} you had written here ${r.kept.length === 1 ? 'was' : 'were'} kept.` : '';
    setNote({ is: 'ok', course: r.course, text: r.changed ? `${r.title} ${r.action === 'update' ? 'is up to date. Your progress is kept.' : 'is installed.'}${kept}` : `${r.title} is already on this computer. Nothing changed.` });
  };
  const check = async () => { setChecking(true); try { await loadCatalog({ force: true }); } finally { setChecking(false); } };
  const states = Object.fromEntries((cat?.ok ? cat.courses : []).map((c) => [c.id, c]));
  const waiting = (lib.st?.courses || []).filter((c) => states[c.id]?.state === 'update');
  const updateAll = async () => {
    const list = waiting.slice(), failed = [];
    setAll({ total: list.length, done: 0 });
    for (const [i, c] of list.entries()) {
      try {
        const r = await getCourse(c.id, catalogUrl());
        if (r.preview.conflicts?.length) throw new Error('it shares lessons with another course');
        await applyCourse(r.id);
      } catch (e) { failed.push(`${shortTitle(c.title)}: ${e.message}`); }
      setAll({ total: list.length, done: i + 1 });
    }
    setAll(null);
    await refreshCourses();
    await Promise.all([lib.load(), loadCatalog()]);
    setNote(failed.length ? { is: 'bad', text: 'Some courses couldn’t be updated.', details: failed } : { is: 'ok', text: `${plural(list.length, 'course')} updated. Your progress is kept.` });
  };
  const offline = loaded && lib.st === null, busy = all && !all.asking;
  const lists = cat?.ok ? cat.lists || [] : [];
  const many = waiting.length > 1 && !lib.st?.workingCopy;
  return html`<div class="pg-page pg-library" data-long data-testid="library" ref=${root}>
    <${World} of="ground" th=${th} />
    <header class="pg-top"><h1>Library</h1><p class="pg-lead">${voice.library}</p>
      ${loaded && !offline && html`<div class="pg-tools">
        ${waiting.length > 0 && !lib.st?.workingCopy && html`<button type="button" class=${`lk-key ${many && !staged ? 'lit' : ''}`} data-testid="update-all" disabled=${!!all} onClick=${() => setAll({ asking: true })}>Update all</button>${many && !staged && html`<i class="lk-perch" data-perch></i>`}`}
        <button type="button" class="lk-key lk-quiet" data-testid="check-updates" disabled=${checking} aria-busy=${checking} onClick=${check}><${Ic} n="again" />${checking ? 'Checking…' : 'Check for updates'}</button></div>`}
    </header>
    ${busy && html`<${Notice} data-testid="update-all-progress"><p>Updating ${Math.min(all.done + 1, all.total)} of ${all.total}…</p></${Notice}>`}
    ${note && html`<${Notice} is=${note.is} data-testid="library-note"><p>${note.text}${note.course && html` <a href=${`#/preview/${note.course}`} data-testid="library-open-course">Open the course</a>`}</p>
      ${note.details?.length > 0 && html`<details><summary>Details</summary><ul>${note.details.slice(0, 8).map((d) => html`<li><code>${d}</code></li>`)}</ul></details>`}</${Notice}>`}
    ${staged && html`<${Arriving} staged=${staged} onDone=${done} onCancel=${() => { cancelCourse(staged.id).catch(() => {}); leaveOpen(); }} />`}
    ${!loaded ? html`<${Loading} label="Loading your library" testid="page-loading"><${SkeletonText} lines=${3} /></${Loading}>`
      : offline ? html`<${Panel} class="pg-empty"><${EmptyState} title="The Library needs the app on this computer" testid="library-offline">Courses are downloaded and kept up to date by the Adhyayan app. Open the app (or start it from its folder) and come back here.</${EmptyState}></${Panel}>`
      : html`
        <${Installed} st=${lib.st} cat=${cat} states=${states} reload=${lib.load} lit=${waiting.length === 1 && !staged} onUpdate=${(id) => stage(getCourse(id, catalogUrl()))} />
        <section class="pg-part" data-testid="library-more"><header class="pg-part-head"><h2>Get more courses</h2>${cat?.ok && html`<p><a href="#/explore" data-testid="library-explore">Explore all courses</a></p>`}</header>
          <${Catalogue} filter=${(c) => c.state === 'get'} testid="library-catalog" empty=${html`<p class="pg-part-note" data-testid="library-all-here">You have every course in the catalogue.</p>`} /></section>
        ${lists.length > 0 && html`<section class="pg-part" data-testid="library-lists"><header class="pg-part-head"><h2>Problem lists</h2></header><${ListRows} lists=${lists} running=${jobs} /></section>`}`}
    ${all?.asking && html`<${Modal} title=${`Update ${plural(waiting.length, 'course')}?`} onClose=${() => setAll(null)}>
      <ul class="pg-asked" data-testid="update-all-list">${waiting.map((c) => html`<li><b>${shortTitle(c.title)}</b> · ${states[c.id].whats_new}</li>`)}</ul>
      <p>Your progress, notes and doubts are kept.</p>
      <div class="btn-row"><${Button} variant="primary" data-testid="confirm-update-all" onClick=${updateAll}>Update all</${Button}><${Button} variant="ghost" onClick=${() => setAll(null)}>Cancel</${Button}></div></${Modal}>`}
    <${Guide} root=${root} deps=${[th, loaded, cat, staged, waiting.length, note]} />
  </div>`;
}

function Installed({ st, cat, states, reload, lit, onUpdate }) {
  const [asking, setAsking] = useState(null);
  const [msg, setMsg] = useState({});
  const remove = async () => {
    const c = asking;
    setAsking(null);
    try { await removeCourse(c.id); await refreshCourses(); await reload(); await loadCatalog(); } catch (e) { setMsg((x) => ({ ...x, [c.id]: `Could not remove: ${e.message}` })); }
  };
  return html`<section class="pg-part" data-testid="library-installed"><header class="pg-part-head"><h2>On this computer</h2></header>
    ${cat && !cat.ok && html`<${CatalogTrouble} cat=${cat} onRetry=${() => loadCatalog({ force: true })} />`}
    ${st.courses.length ? html`<${Panel} as="div" class="pg-shelf"><ul class="pg-rows">${st.courses.map((c) => html`<${Owns} key=${c.id} c=${c} entry=${states[c.id]} cat=${cat} own=${st.workingCopy} msg=${msg[c.id]} lit=${lit} onUpdate=${onUpdate} onRemove=${() => setAsking(c)} />`)}</ul></${Panel}>`
      : html`<${Panel} class="pg-empty"><${EmptyState} compact title="No courses here yet" testid="library-empty" action=${html`<a class="lk-key" href="#/explore">Explore courses</a>`}>Get one from the course catalogue below.</${EmptyState}></${Panel}>`}
    ${asking && html`<${Modal} title=${`Remove ${shortTitle(asking.title)}?`} onClose=${() => setAsking(null)}>
      <p>Its lessons and questions are deleted from this computer. Your progress, notes and doubts stay, and come back if you get the course again.</p>
      <div class="btn-row"><${Button} variant="danger" data-testid="confirm-remove" onClick=${remove}>Remove</${Button}><${Button} variant="ghost" onClick=${() => setAsking(null)}>Cancel</${Button}></div></${Modal}>`}
  </section>`;
}

// One course that is his: its drawing, small, where it came from, and whether there is a newer one.
function Owns({ c, entry, cat, own, msg, lit, onUpdate, onRemove }) {
  const th = useLight();
  const story = useStory(c.id);
  const [busy, setBusy] = useState(false);
  const update = async () => { setBusy(true); try { await onUpdate(c.id); } finally { setBusy(false); } };
  const is = own ? 'here' : !cat?.ok ? null : !entry ? 'none' : entry.state === 'update' ? 'update' : 'current';
  const v = c.revision ?? c.version;
  return html`<li class="pg-owns" data-testid="installed-course" data-course=${c.id} data-state=${is === 'update' ? 'update' : undefined}>
    <${World} of="spine" id=${c.id} title=${c.title} version=${v} story=${story} lessons=${c.lessons.total} th=${th} />
    <div class="pg-owns-say"><h3 data-content>${c.title}</h3>
      <p class="pg-owns-facts" data-testid="installed-meta">Version ${v} · ${size(c.size)} · ${c.lessons.written} of ${plural(c.lessons.total, 'lesson')} written${c.updated ? ` · updated ${relTime(Date.parse(c.updated), now())}` : ''} · ${sourceLine(c.source)}</p>
      ${msg && html`<p class="pg-plot-bad" role="status" data-testid="installed-msg">${msg}</p>`}</div>
    <div class="pg-owns-keys">
      ${is && html`<span class="pg-owns-state" data-testid="course-status" data-state=${is}>${is === 'here' ? 'Your working copy: changes come from the course repository.' : is === 'none' ? 'Not in the course catalogue.' : is === 'current' ? html`<${Ic} n="tick" />Up to date` : html`<b>Update available</b> <span data-testid="whats-new">${entry.whats_new}</span>`}</span>`}
      ${is === 'update' && html`<button type="button" class=${`lk-key ${lit ? 'lit' : ''}`} data-testid="update-course" disabled=${busy} aria-busy=${busy} onClick=${update}>Update</button>${lit && html`<i class="lk-perch" data-perch></i>`}`}
      ${!own && html`<button type="button" class="lk-word pg-remove" data-testid="remove-course" onClick=${onRemove}>Remove</button>`}</div>
  </li>`;
}

// What putting in a course that has arrived would do: a new course, or an update with the lessons added, changed and
// removed.
const ACTION = { install: 'New course', update: 'Update', same: 'Already on this computer', older: 'Older version' };
const Diff = ({ kind, title, items, testid }) => (items.length ? html`<details class="pg-diff" data-kind=${kind} data-testid=${testid}><summary><b>${items.length}</b> ${title}</summary><ul data-content>${items.slice(0, 60).map((x) => html`<li>${x.title}</li>`)}${items.length > 60 ? html`<li>and ${items.length - 60} more</li>` : ''}</ul></details>` : null);

function Arriving({ staged, onDone, onCancel }) {
  const p = staged.preview, L = p.lessons, clash = p.conflicts.length > 0;
  const th = useLight();
  const story = useStory(p.course);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const go = async (force = false) => { setBusy(true); setErr(null); try { onDone(await applyCourse(staged.id, force)); } catch (e) { setErr(e.message); setBusy(false); } };
  const left = Object.entries(p.left_out || {}).filter(([k]) => !['build records', 'other files'].includes(k));
  const key = { install: ['confirm-install', 'Install'], update: ['confirm-update', 'Update'], older: ['confirm-older', 'Install the older version'] }[p.action];
  return html`<${Panel} class="pg-arriving" data-testid="course-preview" data-action=${p.action} aria-label=${p.action === 'update' ? 'Course update' : 'Course to add'}>
    <${World} of="spine" id=${p.course} title=${p.title} version=${p.version} story=${story} lessons=${p.topics} th=${th} />
    <div class="pg-arriving-say">
      <p class="pg-kicker">${ACTION[p.action]}</p><h2 data-content>${p.title}</h2>
      <p class="pg-owns-facts">Version ${p.version}${p.from != null ? ` (you have version ${p.from})` : ''} · ${plural(p.topics, 'lesson')}, ${p.written} written · ${size(p.size)}</p>
      ${p.action === 'update' ? html`${p.whats_new && html`<p data-testid="preview-whats-new"><b>What’s new:</b> ${p.whats_new}</p>`}
        <div data-testid="update-preview"><p>What changes: <span data-testid="diff-counts">${L.added.length} added, ${L.changed.length} changed, ${L.removed.length} removed</span>.</p>
          <${Diff} kind="add" title="lessons added" items=${L.added} testid="diff-added" /><${Diff} kind="change" title="lessons changed" items=${L.changed} testid="diff-changed" /><${Diff} kind="gone" title="lessons removed (they stop showing; your progress on them is kept)" items=${L.removed} testid="diff-removed" /><${Diff} kind="kept" title="lessons you wrote here are kept (the new version has them unwritten)" items=${p.kept} testid="diff-kept" />
          <p data-testid="progress-kept"><b>Your progress is kept</b>, with your notes and doubts. Explanations you added to a lesson stay with it, moved to the nearest spot if that part of the lesson changed.</p></div>` : p.summary && html`<p data-content>${p.summary}</p>`}
      ${p.action === 'same' && html`<p data-testid="same-version">You already have this version. Nothing needs to change.</p>`}
      ${p.action === 'older' && html`<p data-testid="older-version">This file is older than the course you have (version ${p.from}). Installing it replaces the newer lessons.</p>`}
      ${clash && html`<p class="pg-plot-bad" data-testid="course-conflict">This course shares ${plural(p.conflicts.length, 'lesson')} with ${[...new Set(p.conflicts.flatMap((c) => c.courses))].join(', ')}, but with different content (${p.conflicts.slice(0, 3).map((c) => c.title).join(', ')}). It can’t be added next to that course: remove that course first, or ask for a version of this one with its own lessons.</p>`}
      ${left.length > 0 && html`<p class="pg-owns-facts" data-testid="left-out">Left out when it was shared: ${left.map(([k, n]) => `${n} × ${k}`).join(', ')}.</p>`}
      ${err && html`<p class="pg-plot-bad" role="alert" data-testid="course-error">${err}</p>`}
      <div class="pg-go">${!clash && key && html`<button type="button" class="lk-key lit" data-testid=${key[0]} disabled=${busy} aria-busy=${busy} onClick=${() => go(p.action === 'older')}>${key[1]}</button><i class="lk-perch" data-perch></i>`}
        <button type="button" class="lk-key lk-quiet" data-testid="cancel-preview" disabled=${busy} onClick=${onCancel}>${p.action === 'same' || clash ? 'Close' : 'Cancel'}</button></div>
    </div>
  </${Panel}>`;
}
