// The Library (#/library): the courses on this computer, each "Up to date" or "Update available" against the course
// catalogue (app/views/catalog.js), with Update (a preview first: what changes, and that your progress is kept) and
// Update all; then the courses still to get, and the problem lists. #/library/open/<id> shows the preview of a course
// file chosen in Settings → Advanced → Install from a file (or opened with the desktop app) before it is installed.
// Remove asks first; progress stays and comes back with the course.
import { html, useState, useEffect, Icon, relTime } from '../lib.js';
import { now } from '../store.js';
import { libraryStatus, stagedCourse, applyCourse, cancelCourse, removeCourse, getCourse } from '../library-client.js';
import { refreshCourses } from './home.js';
import { Emblem, shortTitle } from './explore.js';
import { useCatalog, loadCatalog, CatalogGrid, CatalogTrouble, ListRows, catalogUrl, size } from './catalog.js';
import { Button, Card, EmptyState, Loading, SkeletonText, Modal, Tag } from './kit.js';
import { cx } from '../lib.js';

const plural = (n, w, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;
const SOURCE = { file: 'from a file', catalogue: 'from the course catalogue', here: 'made on this computer', download: 'downloaded' };
const sourceLine = (s) => SOURCE[s] || `from ${s}`;

let lastStatus = null;
function useLibrary() {
  const [st, setSt] = useState(lastStatus);
  const [err, setErr] = useState(null);
  const load = async () => {
    try { const s = await libraryStatus(); lastStatus = s; setSt(s); setErr(null); return s; } catch (e) { setErr(e.message); return null; }
  };
  return { st, err, load };
}

export function LibraryPage({ openId = null }) {
  const lib = useLibrary();
  const { cat, jobs } = useCatalog();
  const [loaded, setLoaded] = useState(!!lastStatus);
  const [staged, setStaged] = useState(null);
  const [note, setNote] = useState(null);
  const [checking, setChecking] = useState(false);
  const [all, setAll] = useState(null);
  useEffect(() => { lib.load().finally(() => setLoaded(true)); }, []);
  // A course got from a card on this page (or anywhere) changes the catalogue's answer: the list here follows.
  useEffect(() => { if (loaded) lib.load(); }, [cat]);
  useEffect(() => {
    if (!openId) return;
    stagedCourse(openId).then(setStaged, (e) => setNote({ tone: 'bad', text: e.message }));
  }, [openId]);
  const stage = async (p) => {
    setNote(null);
    try { setStaged(await p); } catch (e) { setNote({ tone: 'bad', text: e.message, details: e.details }); }
  };
  const done = async (r) => {
    setStaged(null);
    if (openId) history.replaceState(null, '', '#/library');
    await refreshCourses();
    await Promise.all([lib.load(), loadCatalog()]);
    if (r) setNote({ tone: 'ok', course: r.course, text: r.changed ? `${r.title} ${r.action === 'update' ? 'is up to date' : 'is installed'}.${r.action === 'update' ? ' Your progress is kept.' : ''}${r.kept?.length ? ` ${plural(r.kept.length, 'lesson')} you had written here ${r.kept.length === 1 ? 'was' : 'were'} kept.` : ''}` : `${r.title} is already on this computer. Nothing changed.` });
  };
  const check = async () => { setChecking(true); try { await loadCatalog({ force: true }); } finally { setChecking(false); } };
  const states = Object.fromEntries((cat?.ok ? cat.courses : []).map((c) => [c.id, c]));
  const waiting = (lib.st?.courses || []).filter((c) => states[c.id]?.state === 'update');
  const updateAll = async () => {
    const list = waiting.slice();
    setAll({ total: list.length, done: 0, failed: [] });
    const failed = [];
    for (const [i, c] of list.entries()) {
      try {
        const r = await getCourse(c.id, catalogUrl());
        if (r.preview.conflicts?.length) throw new Error('it shares lessons with another course');
        await applyCourse(r.id);
      } catch (e) { failed.push(`${shortTitle(c.title)}: ${e.message}`); }
      setAll({ total: list.length, done: i + 1, failed });
    }
    setAll(null);
    await refreshCourses();
    await Promise.all([lib.load(), loadCatalog()]);
    setNote(failed.length ? { tone: 'bad', text: `Some courses couldn’t be updated.`, details: failed } : { tone: 'ok', text: `${plural(list.length, 'course')} updated. Your progress is kept.` });
  };
  const offline = loaded && lib.st === null;
  const lists = cat?.ok ? cat.lists || [] : [];
  return html`<div class="page v2-page library-page" data-testid="library">
    <header class="v2-head lib-head">
      <div><h1 class="display">Library</h1><p class="lede">Courses on this computer, kept up to date from the course catalogue.</p></div>
      ${!offline && html`<div class="btn-row">
        ${waiting.length > 0 && !lib.st?.workingCopy && html`<${Button} variant="primary" icon="download" data-testid="update-all" disabled=${!!all} loading=${!!all} onClick=${() => setAll({ asking: true })}>Update all</${Button}>`}
        <${Button} variant="ghost" icon="loop" data-testid="check-updates" disabled=${checking} loading=${checking} onClick=${check}>Check for updates</${Button}></div>`}
    </header>
    ${all && !all.asking && html`<p class="lib-note" role="status" data-testid="update-all-progress">Updating ${Math.min(all.done + 1, all.total)} of ${all.total}…</p>`}
    ${note && html`<p class=${cx('lib-note', note.tone)} role="status" data-testid="library-note">${note.text}${note.course && note.tone === 'ok' && html` <a href=${`#/preview/${note.course}`} data-testid="library-open-course">Open the course</a>`}
      ${note.details?.length > 0 && html`<details class="lib-details"><summary>Details</summary><ul class="plain-list small">${note.details.slice(0, 8).map((d) => html`<li><code>${d}</code></li>`)}</ul></details>`}</p>`}
    ${staged && html`<${CoursePreview} staged=${staged} onDone=${done} onCancel=${() => { cancelCourse(staged.id).catch(() => {}); setStaged(null); if (openId) history.replaceState(null, '', '#/library'); }} />`}
    ${!loaded ? html`<${Loading} label="Loading your library" testid="page-loading"><${SkeletonText} lines=${3} /></${Loading}>`
      : offline ? html`<${EmptyState} title="The Library needs the app on this computer" testid="library-offline">Courses are downloaded and kept up to date by the Adhyayan app. Open the app (or start it from its folder) and come back here.</${EmptyState}>`
      : html`
        <${Installed} st=${lib.st} cat=${cat} states=${states} jobs=${jobs} reload=${lib.load} onUpdate=${(id) => stage(getCourse(id, catalogUrl()))} />
        <section class="lib-section" data-testid="library-more"><h2 class="h-sm">Get more courses</h2>
          <${CatalogGrid} filter=${(c) => c.state === 'get'} testid="library-catalog" empty=${html`<p class="small muted" data-testid="library-all-here">You have every course in the catalogue.</p>`} />
          ${cat?.ok && html`<p class="small"><a href="#/explore" data-testid="library-explore">Explore all courses</a></p>`}</section>
        ${lists.length > 0 && html`<section class="lib-section" data-testid="library-lists"><h2 class="h-sm">Problem lists</h2><${ListRows} lists=${lists} running=${jobs} /></section>`}`}
    ${all?.asking && html`<${Modal} title=${`Update ${plural(waiting.length, 'course')}?`} onClose=${() => setAll(null)}>
      <ul class="plain-list small" data-testid="update-all-list">${waiting.map((c) => html`<li><b>${shortTitle(c.title)}</b> · ${states[c.id].whats_new}</li>`)}</ul>
      <p>Your progress, notes and doubts are kept.</p>
      <div class="btn-row"><${Button} variant="primary" data-testid="confirm-update-all" onClick=${updateAll}>Update all</${Button}><${Button} variant="ghost" onClick=${() => setAll(null)}>Cancel</${Button}></div></${Modal}>`}
  </div>`;
}

function Status({ c, entry, cat, workingCopy, onUpdate }) {
  const [busy, setBusy] = useState(false);
  if (workingCopy) return html`<p class="small muted lr-msg" data-testid="course-status" data-state="here">Your working copy: changes come from the course repository.</p>`;
  if (!cat?.ok || !entry) return cat?.ok ? html`<p class="small muted lr-msg" data-testid="course-status" data-state="none">Not in the course catalogue.</p>` : null;
  if (entry.state === 'update') {
    return html`<p class="small lr-msg" data-testid="course-status" data-state="update"><${Tag} tone="next">Update available</${Tag}> <span data-testid="whats-new">${entry.whats_new}</span>
      <${Button} size="sm" class="lr-update" data-testid="update-course" loading=${busy} disabled=${busy} onClick=${async () => { setBusy(true); try { await onUpdate(c.id); } finally { setBusy(false); } }}>Update</${Button}></p>`;
  }
  return html`<p class="small muted lr-msg" data-testid="course-status" data-state="current"><${Icon} name="check" size=${13} /> Up to date</p>`;
}

function Installed({ st, cat, states, reload, onUpdate }) {
  const [asking, setAsking] = useState(null);
  const [msg, setMsg] = useState({});
  const doRemove = async () => {
    const c = asking;
    setAsking(null);
    try { await removeCourse(c.id); await refreshCourses(); await reload(); await loadCatalog(); } catch (e) { setMsg((x) => ({ ...x, [c.id]: `Could not remove: ${e.message}` })); }
  };
  return html`<section class="lib-section" data-testid="library-installed"><h2 class="h-sm">On this computer</h2>
    ${cat && !cat.ok && html`<${CatalogTrouble} cat=${cat} onRetry=${() => loadCatalog({ force: true })} />`}
    ${st.courses.length ? html`<div class="lib-list">${st.courses.map((c, i) => html`<article class="lib-row" data-testid="installed-course" data-course=${c.id}>
        <${Emblem} title=${c.title} index=${i} size=${40} />
        <div class="lr-main">
          <h3>${c.title}</h3>
          <p class="small muted lr-meta" data-testid="installed-meta">Version ${c.revision ?? c.version} · ${size(c.size)} · ${c.lessons.written} of ${plural(c.lessons.total, 'lesson')} written${c.updated ? ` · updated ${relTime(Date.parse(c.updated), now())}` : ''} · ${sourceLine(c.source)}</p>
          <${Status} c=${c} entry=${states[c.id]} cat=${cat} workingCopy=${st.workingCopy} onUpdate=${onUpdate} />
          ${msg[c.id] && html`<p class="small lr-msg" role="status" data-testid="installed-msg">${msg[c.id]}</p>`}
        </div>
        ${!st.workingCopy && html`<div class="btn-row lr-actions"><${Button} size="sm" variant="ghost" class="danger" data-testid="remove-course" onClick=${() => setAsking(c)}>Remove</${Button}></div>`}
      </article>`)}</div>`
      : html`<${EmptyState} compact title="No courses here yet" testid="library-empty" action=${html`<${Button} variant="primary" href="#/explore">Explore courses</${Button}>`}>Get one from the course catalogue below.</${EmptyState}>`}
    ${asking && html`<${Modal} title=${`Remove ${shortTitle(asking.title)}?`} onClose=${() => setAsking(null)}>
      <p>Its lessons and questions are deleted from this computer. Your progress, notes and doubts stay, and come back if you get the course again.</p>
      <div class="btn-row"><${Button} variant="danger" data-testid="confirm-remove" onClick=${doRemove}>Remove</${Button}><${Button} variant="ghost" onClick=${() => setAsking(null)}>Cancel</${Button}></div></${Modal}>`}
  </section>`;
}

// What installing a staged course would do: a new course, or an update with the lessons added, changed and removed.
const ACTION = { install: 'New course', update: 'Update', same: 'Already on this computer', older: 'Older version' };
function CoursePreview({ staged, onDone, onCancel }) {
  const p = staged.preview;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const go = async (force = false) => {
    setBusy(true);
    setErr(null);
    try { onDone(await applyCourse(staged.id, force)); } catch (e) { setErr(e.message); setBusy(false); }
  };
  const L = p.lessons;
  const left = Object.entries(p.left_out || {}).filter(([k]) => !['build records', 'other files'].includes(k));
  const List = ({ title, items, testid }) => (items.length ? html`<details class="lib-changes" data-testid=${testid}><summary><b>${items.length}</b> ${title}</summary><ul class="plain-list small">${items.slice(0, 60).map((x) => html`<li>${x.title}</li>`)}${items.length > 60 ? html`<li class="muted">and ${items.length - 60} more</li>` : ''}</ul></details>` : null);
  return html`<${Card} as="section" class="lib-preview" data-testid="course-preview" data-action=${p.action} aria-label=${p.action === 'update' ? 'Course update' : 'Course to add'}>
    <div class="lp-top"><${Emblem} title=${p.title} index=${p.course.length} size=${48} />
      <div><${Tag} tone=${p.action === 'update' ? 'next' : undefined}>${ACTION[p.action]}</${Tag}><h2 class="lp-title">${p.title}</h2>
        <p class="small muted">Version ${p.version}${p.from != null ? ` (you have version ${p.from})` : ''} · ${plural(p.topics, 'lesson')}, ${p.written} written · ${size(p.size)}</p></div></div>
    ${p.whats_new && p.action === 'update' && html`<p class="lp-summary" data-testid="preview-whats-new"><b>What’s new:</b> ${p.whats_new}</p>`}
    ${p.summary && p.action !== 'update' && html`<p class="lp-summary">${p.summary}</p>`}
    ${p.action === 'update' && html`<div class="lp-diff" data-testid="update-preview">
      <p>What changes: <span data-testid="diff-counts">${L.added.length} added, ${L.changed.length} changed, ${L.removed.length} removed</span>.</p>
      <${List} title="lessons added" items=${L.added} testid="diff-added" /><${List} title="lessons changed" items=${L.changed} testid="diff-changed" /><${List} title="lessons removed (they stop showing; your progress on them is kept)" items=${L.removed} testid="diff-removed" />
      ${p.kept.length > 0 && html`<${List} title="lessons you wrote here are kept (the new version has them unwritten)" items=${p.kept} testid="diff-kept" />`}
      <p class="small" data-testid="progress-kept"><b>Your progress is kept</b>, with your notes and doubts. Explanations you added to a lesson stay with it, moved to the nearest spot if that part of the lesson changed.</p></div>`}
    ${p.action === 'same' && html`<p data-testid="same-version">You already have this version. Nothing needs to change.</p>`}
    ${p.action === 'older' && html`<p data-testid="older-version">This file is older than the course you have (version ${p.from}). Installing it replaces the newer lessons.</p>`}
    ${p.conflicts.length > 0 && html`<p class="lib-note bad" data-testid="course-conflict">This course shares ${plural(p.conflicts.length, 'lesson')} with ${[...new Set(p.conflicts.flatMap((c) => c.courses))].join(', ')}, but with different content (${p.conflicts.slice(0, 3).map((c) => c.title).join(', ')}). It can’t be added next to that course: remove that course first, or ask for a version of this one with its own lessons.</p>`}
    ${left.length > 0 && html`<p class="small muted" data-testid="left-out">Left out when it was shared: ${left.map(([k, n]) => `${n} × ${k}`).join(', ')}.</p>`}
    ${err && html`<p class="lib-note bad" role="alert" data-testid="course-error">${err}</p>`}
    <div class="btn-row lp-actions">
      ${!p.conflicts.length && p.action === 'install' && html`<${Button} variant="primary" data-testid="confirm-install" loading=${busy} disabled=${busy} onClick=${() => go()}>Install</${Button}>`}
      ${!p.conflicts.length && p.action === 'update' && html`<${Button} variant="primary" data-testid="confirm-update" loading=${busy} disabled=${busy} onClick=${() => go()}>Update</${Button}>`}
      ${!p.conflicts.length && p.action === 'older' && html`<${Button} variant="danger" data-testid="confirm-older" loading=${busy} disabled=${busy} onClick=${() => go(true)}>Install the older version</${Button}>`}
      <${Button} variant="ghost" data-testid="cancel-preview" disabled=${busy} onClick=${onCancel}>${p.action === 'same' || p.conflicts.length ? 'Close' : 'Cancel'}</${Button}>
    </div>
  </${Card}>`;
}
