// The Library (#/library): the courses on this computer and where to get more. Course files (.adhy, bridge/pack.mjs)
// come in from a file (the button, a drop onto the window, or opening one with the desktop app: #/library/open/<id>)
// or from a Library source, a course list at a web address the learner sets in Settings (a raw GitHub file, for
// example). Every import shows what it would do first (new course, or an update with the lessons added, changed and
// removed) and installs only on confirmation. Remove asks first; progress stays and comes back with the course.
import { html, useState, useEffect, useRef, Icon, relTime } from '../lib.js';
import { useStore, now } from '../store.js';
import { libraryStatus, importFile, stagedImport, fetchCourse, stageBuiltIn, applyImport, cancelImport, removeCourse, remoteList, exportCourse, COURSE_FILE } from '../library-client.js';
import { refreshCourses } from './home.js';
import { Emblem, shortTitle, tintOf } from './explore.js';
import { Button, Card, Chip, EmptyState, Loading, Skeleton, SkeletonText, Modal, Tag } from './kit.js';
import { cx } from '../lib.js';

const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const plural = (n, w, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;
const SOURCE = { file: 'from a file', 'built-in': 'comes with Adhyayan', here: 'made here', download: 'downloaded' };
const sourceLine = (s) => SOURCE[s] || `from ${s}`;

export const librarySource = (settings) => String(settings.library_source || '').trim();

let lastStatus = null;
function useLibrary() {
  const [st, setSt] = useState(lastStatus);
  const [err, setErr] = useState(null);
  const load = async () => {
    try { const s = await libraryStatus(); lastStatus = s; setSt(s); setErr(null); return s; } catch (e) { setErr(e.message); return null; }
  };
  useEffect(() => { load(); }, []);
  return { st, err, load, offline: st === null && !err };
}

export function LibraryPage({ openId = null }) {
  const { state } = useStore();
  const lib = useLibrary();
  const [loaded, setLoaded] = useState(!!lastStatus);
  const [staged, setStaged] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();
  const src = librarySource(state.settings);
  useEffect(() => { lib.load().finally(() => setLoaded(true)); const d = takeDropError(); if (d) setNote({ tone: 'bad', text: d }); }, []);
  useEffect(() => {
    if (!openId) return;
    stagedImport(openId).then(setStaged, (e) => setNote({ tone: 'bad', text: e.message }));
  }, [openId]);
  const stage = async (p) => {
    setNote(null);
    setBusy(true);
    try { setStaged(await p); } catch (e) { setNote({ tone: 'bad', text: e.message, details: e.details }); } finally { setBusy(false); }
  };
  const pick = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) stage(importFile(f)); };
  const done = async (r) => {
    setStaged(null);
    if (openId) history.replaceState(null, '', '#/library');
    await refreshCourses();
    await lib.load();
    if (r) setNote({ tone: 'ok', course: r.course, text: r.changed ? `${r.title} ${r.action === 'update' ? `is updated to version ${r.version}` : 'is installed'}.${r.kept?.length ? ` ${plural(r.kept.length, 'lesson')} you had written here ${r.kept.length === 1 ? 'was' : 'were'} kept.` : ''}` : `${r.title} version ${r.version} is already installed. Nothing changed.` });
  };
  const offline = loaded && lib.st === null;
  return html`<div class="page v2-page library-page" data-testid="library">
    <header class="v2-head lib-head">
      <div><h1 class="display">Library</h1><p class="lede">Courses on this computer, and course files to add.</p></div>
      ${!offline && html`<div class="btn-row"><${Button} variant="primary" icon="upload" data-testid="import-file" disabled=${busy} loading=${busy} onClick=${() => fileRef.current.click()}>Import a file</${Button}></div>`}
      <input type="file" accept=".adhy,application/x-adhyayan-course" ref=${fileRef} style="display:none" data-testid="import-input" onChange=${pick} />
    </header>
    ${note && html`<p class=${cx('lib-note', note.tone)} role="status" data-testid="library-note">${note.text}${note.course && note.tone === 'ok' && html` <a href=${`#/preview/${note.course}`} data-testid="library-open-course">Open the course</a>`}
      ${note.details?.length > 0 && html`<details class="lib-details"><summary>Details</summary><ul class="plain-list small">${note.details.slice(0, 8).map((d) => html`<li><code>${d}</code></li>`)}</ul></details>`}</p>`}
    ${staged && html`<${ImportPreview} staged=${staged} onDone=${done} onCancel=${() => { cancelImport(staged.id).catch(() => {}); setStaged(null); if (openId) history.replaceState(null, '', '#/library'); }} />`}
    ${!loaded ? html`<${Loading} label="Loading your library" testid="page-loading"><${SkeletonText} lines=${3} /></${Loading}>`
      : offline ? html`<${EmptyState} title="The Library needs the app on this computer" testid="library-offline">Course files are installed and shared by the Adhyayan app. Open the app (or start it from its folder) and come back here.</${EmptyState}>`
      : html`
        <${Installed} st=${lib.st} src=${src} reload=${lib.load} onStage=${stage} />
        ${lib.st.removed?.length > 0 && html`<section class="lib-section" data-testid="library-builtins"><h2 class="h-sm">Courses that come with Adhyayan</h2>
          <div class="lib-list">${lib.st.removed.map((c) => html`<article class="lib-row" data-course=${c.id}><div class="lr-main"><h3>${c.title}</h3><span class="small muted">Not on this computer right now.</span></div><${Button} size="sm" data-testid="add-builtin" onClick=${() => stage(stageBuiltIn(c.id))}>Add it back</${Button}></article>`)}</div></section>`}
        <${GetMore} src=${src} st=${lib.st} onStage=${stage} onImport=${() => fileRef.current.click()} />`}
  </div>`;
}

function Installed({ st, src, reload, onStage }) {
  const [asking, setAsking] = useState(null);
  const [msg, setMsg] = useState({});
  const [check, setCheck] = useState({});
  const say = (id, m) => setMsg((x) => ({ ...x, [id]: m }));
  const doExport = async (c) => {
    say(c.id, 'Making the course file…');
    try { const r = await exportCourse(c.id); say(c.id, `Saved ${r.name} (${size(r.size)}).`); } catch (e) { say(c.id, `Could not export: ${e.message}`); }
  };
  const doCheck = async (c) => {
    if (!src) { setCheck((x) => ({ ...x, [c.id]: { none: true } })); return; }
    setCheck((x) => ({ ...x, [c.id]: { checking: true } }));
    try {
      const list = await remoteList(src);
      const best = list.packs.filter((p) => p.id === c.id).sort((a, b) => b.version - a.version)[0];
      setCheck((x) => ({ ...x, [c.id]: best && best.version > c.version ? { update: best } : { current: true } }));
    } catch (e) { setCheck((x) => ({ ...x, [c.id]: { error: e.message } })); }
  };
  const doRemove = async () => {
    const c = asking;
    setAsking(null);
    try { await removeCourse(c.id); await refreshCourses(); await reload(); } catch (e) { say(c.id, `Could not remove: ${e.message}`); }
  };
  return html`<section class="lib-section" data-testid="library-installed"><h2 class="h-sm">On this computer</h2>
    ${st.courses.length ? html`<div class="lib-list">${st.courses.map((c, i) => {
      const k = check[c.id] || {};
      return html`<article class="lib-row" data-testid="installed-course" data-course=${c.id}>
        <${Emblem} title=${c.title} index=${i} size=${40} />
        <div class="lr-main">
          <h3>${c.title}</h3>
          <p class="small muted lr-meta" data-testid="installed-meta">Version ${c.version} · ${size(c.size)} · ${c.lessons.written} of ${plural(c.lessons.total, 'lesson')} written${c.updated ? ` · updated ${relTime(Date.parse(c.updated), now())}` : ''} · ${sourceLine(c.source)}</p>
          ${msg[c.id] && html`<p class="small lr-msg" role="status" data-testid="installed-msg">${msg[c.id]}</p>`}
          ${k.checking && html`<p class="small muted lr-msg" role="status">Checking…</p>`}
          ${k.none && html`<p class="small muted lr-msg" role="status" data-testid="check-none">Set a Library source in <a href="#/you/settings">Settings</a> to check for updates.</p>`}
          ${k.current && html`<p class="small muted lr-msg" role="status" data-testid="check-current">This is the newest version in your Library source.</p>`}
          ${k.error && html`<p class="small lr-msg bad" role="status">${k.error}</p>`}
          ${k.update && html`<p class="small lr-msg" role="status" data-testid="check-update">Version ${k.update.version} is available. <${Button} variant="link" data-testid="get-update" onClick=${() => onStage(fetchCourse(k.update.url, k.update.sha256))}>See what changes</${Button}></p>`}
        </div>
        <div class="btn-row lr-actions">
          <${Button} size="sm" variant="ghost" icon="download" data-testid="export-course" onClick=${() => doExport(c)}>Export</${Button}>
          <${Button} size="sm" variant="ghost" icon="loop" data-testid="check-course" onClick=${() => doCheck(c)}>Check for update</${Button}>
          ${!(st.workingCopy && c.builtIn) && html`<${Button} size="sm" variant="ghost" class="danger" data-testid="remove-course" onClick=${() => setAsking(c)}>Remove</${Button}>`}
        </div>
      </article>`; })}</div>`
      : html`<${EmptyState} compact title="No courses here yet" testid="library-empty">Import a course file, or get one from your Library source below.</${EmptyState}>`}
    ${asking && html`<${Modal} title=${`Remove ${shortTitle(asking.title)}?`} onClose=${() => setAsking(null)}>
      <p>Its lessons and questions are deleted from this computer. Your progress, notes and doubts stay, and come back if you add the course again.</p>
      <div class="btn-row"><${Button} variant="danger" data-testid="confirm-remove" onClick=${doRemove}>Remove</${Button}><${Button} variant="ghost" onClick=${() => setAsking(null)}>Cancel</${Button}></div></${Modal}>`}
  </section>`;
}

const ACTION = { install: 'New course', update: 'Update', same: 'Already installed', older: 'Older version' };
function ImportPreview({ staged, onDone, onCancel }) {
  const p = staged.preview;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const go = async (force = false) => {
    setBusy(true);
    setErr(null);
    try { onDone(await applyImport(staged.id, force)); } catch (e) { setErr(e.message); setBusy(false); }
  };
  const L = p.lessons;
  const left = Object.entries(p.left_out || {}).filter(([k]) => !['build records', 'other files'].includes(k));
  const List = ({ title, items, testid }) => (items.length ? html`<details class="lib-changes" data-testid=${testid}><summary><b>${items.length}</b> ${title}</summary><ul class="plain-list small">${items.slice(0, 60).map((x) => html`<li>${x.title}</li>`)}${items.length > 60 ? html`<li class="muted">and ${items.length - 60} more</li>` : ''}</ul></details>` : null);
  return html`<${Card} as="section" class="lib-preview" data-testid="import-preview" data-action=${p.action} aria-label="Course file to add">
    <div class="lp-top"><${Emblem} title=${p.title} index=${p.course.length} size=${48} />
      <div><${Tag} tone=${p.action === 'update' ? 'next' : undefined}>${ACTION[p.action]}</${Tag}><h2 class="lp-title">${p.title}</h2>
        <p class="small muted">Version ${p.version}${p.from != null ? ` (you have version ${p.from})` : ''} · ${plural(p.topics, 'lesson')}, ${p.written} written · ${size(p.size)}</p></div></div>
    ${p.summary && html`<p class="lp-summary">${p.summary}</p>`}
    ${p.action === 'update' && html`<div class="lp-diff" data-testid="update-preview">
      <p>What changes: <span data-testid="diff-counts">${L.added.length} added, ${L.changed.length} changed, ${L.removed.length} removed</span>.</p>
      <${List} title="lessons added" items=${L.added} testid="diff-added" /><${List} title="lessons changed" items=${L.changed} testid="diff-changed" /><${List} title="lessons removed (they stop showing; your progress on them is kept)" items=${L.removed} testid="diff-removed" />
      ${p.kept.length > 0 && html`<${List} title="lessons you wrote here are kept (the new version has them unwritten)" items=${p.kept} testid="diff-kept" />`}
      <p class="small muted">Your progress, notes and doubts are kept. Explanations you added to a lesson stay with it, moved to the nearest spot if that part of the lesson changed.</p></div>`}
    ${p.action === 'same' && html`<p data-testid="same-version">You already have this version. Nothing needs to change.</p>`}
    ${p.action === 'older' && html`<p data-testid="older-version">This file is older than the course you have (version ${p.from}). Installing it replaces the newer lessons.</p>`}
    ${p.conflicts.length > 0 && html`<p class="lib-note bad" data-testid="import-conflict">This course shares ${plural(p.conflicts.length, 'lesson')} with ${[...new Set(p.conflicts.flatMap((c) => c.courses))].join(', ')}, but with different content (${p.conflicts.slice(0, 3).map((c) => c.title).join(', ')}). It can’t be added next to that course: remove that course first, or ask for a version of this one with its own lessons.</p>`}
    ${left.length > 0 && html`<p class="small muted" data-testid="left-out">Left out when it was shared: ${left.map(([k, n]) => `${n} × ${k}`).join(', ')}.</p>`}
    ${err && html`<p class="lib-note bad" role="alert" data-testid="import-error">${err}</p>`}
    <div class="btn-row lp-actions">
      ${!p.conflicts.length && p.action === 'install' && html`<${Button} variant="primary" data-testid="confirm-import" loading=${busy} disabled=${busy} onClick=${() => go()}>Install</${Button}>`}
      ${!p.conflicts.length && p.action === 'update' && html`<${Button} variant="primary" data-testid="confirm-import" loading=${busy} disabled=${busy} onClick=${() => go()}>Update</${Button}>`}
      ${!p.conflicts.length && p.action === 'older' && html`<${Button} variant="danger" data-testid="confirm-import" loading=${busy} disabled=${busy} onClick=${() => go(true)}>Install the older version</${Button}>`}
      <${Button} variant="ghost" data-testid="cancel-import" disabled=${busy} onClick=${onCancel}>${p.action === 'same' || p.conflicts.length ? 'Close' : 'Cancel'}</${Button}>
    </div>
  </${Card}>`;
}

function GetMore({ src, st, onStage, onImport }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    if (!src) return;
    setList(null); setErr(null);
    remoteList(src).then(setList, (e) => setErr(e));
  }, [src, st.courses.map((c) => `${c.id}@${c.version}`).join(',')]);
  return html`<section class="lib-section" data-testid="library-more"><h2 class="h-sm">Get more courses</h2>
    ${!src ? html`<div class="lib-explain" data-testid="library-no-source">
        <p>Courses come as course files (<code>.adhy</code>). A friend can send you one, or you can keep a list of them online, for example in a GitHub repository you control, and add its address in <a href="#/you/settings" data-testid="library-settings-link">Settings → Library source</a>. Then the courses in it show up here.</p>
        <div class="btn-row"><${Button} icon="upload" data-testid="import-file-2" onClick=${onImport}>Import a file</${Button}><${Button} variant="ghost" href="#/you/settings">Set a Library source</${Button}></div></div>`
      : err ? html`<p class="lib-note bad" role="status" data-testid="remote-error">Could not read your Library source: ${err.message}</p>`
      : !list ? html`<${Loading} label="Reading your Library source" testid="remote-loading"><div class="explore-grid cols-3"><${Skeleton} h="180px" /><${Skeleton} h="180px" /><${Skeleton} h="180px" /></div></${Loading}>`
      : !list.packs.length ? html`<${EmptyState} compact title="Nothing in your Library source yet" testid="remote-empty">Its course list has no courses in it.</${EmptyState}>`
      : html`<div class=${`explore-grid cols-${list.packs.length % 3 === 0 ? 3 : list.packs.length % 2 === 0 ? 2 : 3}`}>${list.packs.map((p, i) => html`<${RemoteCard} key=${`${p.id}@${p.version}`} p=${p} index=${i} onGet=${() => onStage(fetchCourse(p.url, p.sha256))} />`)}</div>`}
  </section>`;
}

const STATUS = { installed: 'On this computer', update: 'Update available', older: 'You have a newer version' };
function RemoteCard({ p, index, onGet }) {
  const [busy, setBusy] = useState(false);
  const get = async () => { setBusy(true); try { await onGet(); } finally { setBusy(false); } };
  return html`<${Card} as="article" class=${`explore-card remote-card tint-${tintOf(index)}`} data-testid="remote-card" data-course=${p.id} data-status=${p.status}>
    <div class="ec-top"><${Emblem} title=${p.title} index=${index} /><span class="ec-kind">${STATUS[p.status] || 'Course file'}</span></div>
    <h3 class="ec-title">${shortTitle(p.title)}</h3>
    ${p.summary && html`<p class="ec-goal">${p.summary}</p>`}
    ${p.tags?.length > 0 && html`<div class="rc-tags">${p.tags.map((t) => html`<${Chip}>${t}</${Chip}>`)}</div>`}
    <p class="ec-meta small" data-testid="remote-meta">Version ${p.version}${p.lessons ? ` · ${plural(p.lessons.total, 'lesson')}, ${p.lessons.written} written` : ''} · ${size(p.size)}</p>
    <div class="rc-actions">${p.status === 'new' ? html`<${Button} size="sm" icon="download" data-testid="remote-get" loading=${busy} disabled=${busy} onClick=${get}>Download and install</${Button}>`
      : p.status === 'update' ? html`<${Button} size="sm" icon="download" data-testid="remote-get" loading=${busy} disabled=${busy} onClick=${get}>Download the update</${Button}>`
      : html`<span class="small muted"><${Icon} name="check" size=${13} /> ${p.status === 'installed' ? 'Installed' : 'Newer one installed'}</span>`}</div>
  </${Card}>`;
}

// Dropping a course file onto the window (any screen): it is read and its preview opens in the Library.
export function useCourseFileDrop() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    // Files dragged over the page, not onto a field that takes files itself.
    const isFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files') && !e.target?.closest?.('input, textarea, [data-own-drop]');
    let depth = 0;
    const enter = (e) => { if (!isFiles(e)) return; e.preventDefault(); depth++; setOver(true); };
    const leave = (e) => { if (!isFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) setOver(false); };
    const overFn = (e) => { if (isFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } };
    const drop = async (e) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      const f = [...(e.dataTransfer.files || [])].find((x) => COURSE_FILE.test(x.name));
      if (!f) return;
      try { const r = await importFile(f); location.hash = `#/library/open/${r.id}`; } catch (err) { lastDropError = err.message; location.hash = '#/library'; }
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', overFn);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragenter', enter); window.removeEventListener('dragleave', leave); window.removeEventListener('dragover', overFn); window.removeEventListener('drop', drop); };
  }, []);
  return over;
}
let lastDropError = null;
export const takeDropError = () => { const e = lastDropError; lastDropError = null; return e; };

export function DropHint({ on }) {
  if (!on) return null;
  return html`<div class="drop-hint" data-testid="drop-hint" aria-hidden="true"><div class="dh-card"><${Icon} name="upload" size=${22} /><b>Drop a course file to add it</b><span class="small muted">Adhyayan course files end in .adhy</span></div></div>`;
}
