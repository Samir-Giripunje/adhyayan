// The settings, one tab of "You": the look, his time for each course, the tutor, where his progress is kept, and the app
// itself. Each group is a panel of its own; a row says what it is, what it does, and has its key at the right.
import { html, useState, useRef, Icon, download } from '../lib.js';
import { useStore, setSetting, exportProgress, importProgress, resetProgress } from '../store.js';
import { reviewAllowance } from '../core/model.js';
import { handsOnOn } from '../core/sections.js';
import { startedCourses } from '../learner.js';
import { applyTheme } from '../looks/theme.js';
import { LookSwitch } from '../looks/switch.js';
import { Group, Row } from './pages/group.js';
import { TutorSettings } from './tutor-settings.js';
import { Modal } from './ui.js';
import { Button, Segmented, Switch, Input } from './kit.js';
import { useDisk, openFolder } from '../disk.js';
import { BrowserCopyHow, AppVersionRow } from './desktop.js';
import { stageCourseFile, COURSE_FILE } from '../library-client.js';
import { DEFAULT_CATALOG, useCatalog, loadCatalog } from './catalog.js';

const DAILY = [[30, '30 min'], [60, '1 h'], [90, '90 min'], [120, '2 h']];

export function Settings() {
  const { state, derived } = useStore();
  const s = state.settings;
  const setDaily = (id, x) => setSetting('budgets', { ...(s.budgets || {}), [id]: { ...(s.budgets?.[id] || {}), daily_min: x, review_min: reviewAllowance(x) } });
  const ids = startedCourses();
  return html`<div class="pg-settings" data-testid="settings">
    <${Group} name="How it looks">
      <${Row} data-testid="look-setting" name="Look" says="House: the course is a house, lit lesson by lesson. Code: the course is a program, line by line. The app works the same in both."><${LookSwitch} at="set" /></${Row}>
      <${Row} name="Light" says="By day, by night, or as your computer has it"><${Segmented} label="Theme" value=${s.theme} onChange=${(th) => { setSetting('theme', th); applyTheme(th); }} options=${[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} /></${Row}>
      <${Row} data-testid="plain-switch" name="Plain mode" says="Hides XP, the streak and Diya, and stops the motion. Your progress is kept either way."><${Switch} checked=${!!s.plain} onChange=${(v) => setSetting('plain', v)} label="Plain mode" hideLabel /></${Row}>
    </${Group}>
    ${ids.map((id) => { const { title, budget } = derived.models[id], on = handsOnOn(s, id); return html`<${Group} key=${id} name=${html`<span data-content>${title}</span>`}>
      <${Row} data-testid="daily-time" name="Time per day" says="How much the plan for a day holds"><${Segmented} label=${`Time per day for ${title}`} value=${budget.D} onChange=${(x) => setDaily(id, x)} options=${DAILY} /></${Row}>
      <${Row} data-testid="handson-switch" data-course=${id} name="Hands-on tasks" says="Short tasks to write code, explain or design. Off takes them out of what comes next."><${Switch} checked=${on} onChange=${(v) => setSetting('handson', { ...(s.handson || {}), [id]: v })} label=${`Hands-on tasks for ${title}`} hideLabel /></${Row}>
    </${Group}>`; })}
    <${TutorSettings} />
    <${Backup} />
    <${Group} name="The app"><${AppVersionRow} /><${Advanced} /></${Group}>
  </div>`;
}

// Settings → Advanced: where the course catalogue is read from (empty: the published one), and installing a course
// from a file (for a course file someone gave you, or no internet). Neither is needed to get courses.
const okSource = (v) => !v || /^https:\/\/\S+$/i.test(v) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(v);
function Advanced() {
  const { state } = useStore();
  const { cat } = useCatalog();
  const saved = String(state.settings.catalog_url || '');
  const [v, setV] = useState(saved);
  const [msg, setMsg] = useState('');
  const [fileMsg, setFileMsg] = useState('');
  const fileRef = useRef();
  const save = (e) => {
    e.preventDefault();
    const x = v.trim();
    if (!okSource(x)) { setMsg('Use an address that starts with https://'); return; }
    setSetting('catalog_url', x);
    setMsg(x ? 'Saved. Courses come from this address now.' : 'Saved. Courses come from the usual catalogue.');
    setTimeout(() => loadCatalog({ force: true }), 0);
  };
  const reset = () => { setV(''); setSetting('catalog_url', ''); setMsg('Back to the usual catalogue.'); setTimeout(() => loadCatalog({ force: true }), 0); };
  const pick = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setFileMsg('');
    if (!COURSE_FILE.test(f.name)) { setFileMsg('That is not an Adhyayan course file (it ends in .adhy).'); return; }
    try { location.hash = `#/library/open/${(await stageCourseFile(f)).id}`; } catch (err) { setFileMsg(err.code === 'offline' ? 'Installing a file needs the Adhyayan app on this computer.' : `That file can’t be installed: ${err.message}`); }
  };
  return html`<details class="pg-advanced" data-testid="advanced"><summary>Where courses come from, and a course from a file</summary>
    <form class="pg-adv" data-testid="catalog-source" onSubmit=${save}><b>Course catalogue</b>
      <p>Where Adhyayan finds courses to get and their updates. Leave it empty for the usual one.</p>
      <div class="goal-row"><${Input} class="lib-source-input" type="url" inputmode="url" aria-label="Course catalogue address" placeholder=${cat?.defaultUrl || DEFAULT_CATALOG} value=${v} data-testid="catalog-source-input" onInput=${(e) => { setV(e.target.value); setMsg(''); }} />
        <${Button} type="submit" data-testid="catalog-source-save" disabled=${v.trim() === saved}>Save</${Button}>${saved && html`<${Button} variant="ghost" data-testid="catalog-source-reset" onClick=${reset}>Use the usual one</${Button}>`}</div>
      ${msg && html`<p role="status" data-testid="catalog-source-msg">${msg}</p>`}
    </form>
    <div class="pg-adv" data-testid="install-file"><b>Install from a file</b>
      <p>For a course file (.adhy) someone gave you, or when there is no internet. You see what it holds before anything is installed.</p>
      <div class="btn-row"><${Button} size="sm" icon="upload" data-testid="install-file-pick" onClick=${() => fileRef.current.click()}>Choose a course file</${Button}></div>
      <input type="file" accept=".adhy,application/x-adhyayan-course" ref=${fileRef} style="display:none" data-testid="install-file-input" onChange=${pick} />
      ${fileMsg && html`<p role="status" data-testid="install-file-msg">${fileMsg}</p>`}
    </div>
  </details>`;
}

// Where the progress files are, when the local app saves them (app/disk.js); else the browser-only line.
function SavedHere() {
  const disk = useDisk();
  const [copied, setCopied] = useState('');
  const [opened, setOpened] = useState('');
  if (!disk.on) return html`<p data-testid="saved-in-browser">Your progress lives in this browser. Save a copy to move it or keep it safe.</p>`;
  const path = disk.info?.me;
  const copy = async () => {
    try { await navigator.clipboard.writeText(path); setCopied('Copied.'); } catch { setCopied('Select the folder name above and copy it.'); }
  };
  const open = async () => setOpened((await openFolder('me')) ? '' : 'The folder could not be opened from here. Copy its name instead.');
  const state = { saving: 'Saving…', offline: 'Not saved yet: the app on this computer is not answering. Your progress is safe in this browser meanwhile.', error: 'The last change could not be saved to this computer. It is safe in this browser and will be tried again.' }[disk.status];
  return html`<div class="saved-here" data-testid="saved-on-disk">
    <p>Your progress is saved on this computer, and kept in this browser too. A copy from each of the last ${disk.info?.keep || 14} days is kept in the backups folder.</p>
    ${path && html`<div class="saved-path"><code data-testid="progress-folder">${path}</code></div>`}
    <div class="btn-row">
      <${Button} size="sm" onClick=${open} disabled=${!path} data-testid="open-folder"><${Icon} name="folder" size=${14} /> Open folder</${Button}>
      <${Button} size="sm" variant="ghost" onClick=${copy} disabled=${!path} data-testid="copy-path"><${Icon} name="copy" size=${14} /> Copy path</${Button}>
      ${(copied || opened) && html`<span role="status">${opened || copied}</span>`}
    </div>
    ${state && html`<p role="status" data-testid="disk-status">${state}</p>`}
  </div>`;
}

function Backup() {
  const disk = useDisk();
  const fileRef = useRef();
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(false);
  const doImport = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { importProgress(await f.text()); setMsg('Progress restored from the file.'); } catch (err) { setMsg(`That file could not be read: ${err.message}`); }
    e.target.value = '';
  };
  return html`<${Group} name="Your progress" testid="backup">
    <${SavedHere} />
    <${BrowserCopyHow} />
    <div class="btn-row"><${Button} onClick=${() => download(`adhyayan-progress-${new Date().toISOString().slice(0, 10)}.json`, exportProgress())}><${Icon} name="download" size=${14} /> Save a copy</${Button}>
      <${Button} variant="ghost" onClick=${() => fileRef.current.click()}><${Icon} name="upload" size=${14} /> Restore from a file</${Button}>
      <input type="file" accept="application/json,.json" ref=${fileRef} style="display:none" data-testid="restore-file" onChange=${doImport} />
      <${Button} variant="ghost" class="danger" onClick=${() => setConfirm(true)}>Start over</${Button}></div>
    ${msg && html`<p role="status">${msg}</p>`}
    ${confirm && html`<${Modal} title="Start over?" onClose=${() => setConfirm(false)}><p>${disk.on ? 'This clears your courses, answers and notes in this browser and on this computer. A copy of them is kept in the backups folder.' : 'This clears your courses, answers and notes in this browser. Save a copy first if you want to keep them.'}</p><div class="btn-row"><${Button} variant="danger" onClick=${() => { resetProgress(); setConfirm(false); setMsg('Everything was cleared.'); }}>Start over</${Button}><${Button} variant="ghost" onClick=${() => setConfirm(false)}>Cancel</${Button}></div></${Modal}>`}
  </${Group}>`;
}
