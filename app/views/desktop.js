// The desktop app's own bits of the page (electron/preload.cjs exposes window.adhyDesktop; in a browser none of this
// shows): the first-run welcome (it leads to Explore courses when there are none yet), the line in Settings → Back up
// my progress on bringing progress over from the browser version, the plain-words help when the learner's
// `claude` or `codex` CLI cannot be found, and app updates: the small control at the bottom right (Update to x.y.z →
// Downloading update… → Restart to update) and the "Adhyayan x.y.z" row in Settings (electron/updater.mjs sends the
// state through window.adhyDesktop.update).
import { html, useState, useEffect, Md, Icon } from '../lib.js';
import { useStore } from '../store.js';
import { hasProgress } from '../core/progress-sync.js';
import { PROVIDERS, PROVIDER_IDS } from '../core/tutor.js';
import { useTutorBridge, refreshTutor } from '../tutor-client.js';
import { useDisk, openFolder } from '../disk.js';
import { Button, IconButton, Modal, Progress } from './kit.js';

export const desktop = () => (typeof window !== 'undefined' && window.adhyDesktop?.desktop ? window.adhyDesktop : null);

// What to do when a provider's CLI is not on this computer (the bridge's /health says installed: false).
export const INSTALL = {
  claude: 'Claude Code isn’t installed on this computer, or Adhyayan can’t find it. Install it: in Terminal, run `curl -fsSL https://claude.ai/install.sh | bash` (or see claude.com/claude-code). Then run `claude` once and type `/login`, and press Check again. If it is already installed, quit Adhyayan and open it again.',
  codex: 'Codex isn’t installed on this computer, or Adhyayan can’t find it. Install it: in Terminal, run `brew install --cask codex` (or see github.com/openai/codex). Then run `codex login`, and press Check again. If it is already installed, quit Adhyayan and open it again.',
};

export function InstallHelp({ health }) {
  const missing = PROVIDER_IDS.filter((id) => health?.providers?.[id]?.installed === false);
  if (!missing.length) return null;
  return html`<div class="install-help" data-testid="tutor-install-help">${missing.map((id) => html`<p class="small" data-testid=${`tutor-missing-${id}`}><b>${PROVIDERS[id].product} not found.</b> <${Md} src=${INSTALL[id]} inline /></p>`)}</div>`;
}

// One line per provider for the welcome: connected, not signed in, or not installed.
function tutorLine(id, h) {
  const P = PROVIDERS[id];
  if (!h) return `${P.label}: checking…`;
  if (h.connected) return `${P.label}: connected (${h.login})`;
  if (h.installed === false) return `${P.label}: not installed`;
  return `${P.label}: installed, not signed in — ${P.hint}`;
}

export const BROWSER_COPY_HOW = 'Used Adhyayan in your browser before? Open it there once more (usually http://127.0.0.1:5432), go to **You → Settings → Save a copy**, then use **Restore from a file** here.';

// Settings → Back up my progress, in the desktop app with nothing saved yet: how to bring progress over.
export function BrowserCopyHow() {
  const { state } = useStore();
  if (!desktop() || hasProgress(state)) return null;
  return html`<div class="import-callout" data-testid="browser-copy-how"><p class="small"><${Md} src=${BROWSER_COPY_HOW} inline /></p></div>`;
}

// Once, the first time the desktop app opens: where the progress files are and whether the tutor is connected.
export function DesktopWelcome() {
  const d = desktop();
  const { content } = useStore();
  const disk = useDisk();
  const { health } = useTutorBridge();
  const [info, setInfo] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!d) return;
    d.info().then((i) => { setInfo(i); if (i?.firstRun) { setOpen(true); refreshTutor({ force: true }); } }, () => {});
  }, []);
  if (!d || !open) return null;
  const close = () => { setOpen(false); d.welcomed?.(); };
  // No courses yet: the way in is the catalogue.
  const none = !Object.keys(content.courses.courses || {}).length;
  const explore = () => { close(); location.hash = '#/explore'; };
  const where = disk.info?.me || info?.me;
  return html`<${Modal} title="Welcome to Adhyayan" onClose=${close} class="desktop-welcome">
    <div data-testid="desktop-welcome">
      <p>Everything you do here is saved on this computer${where ? ', in this folder:' : '.'}</p>
      ${where && html`<div class="saved-path"><code data-testid="welcome-folder">${where}</code></div>`}
      <div class="btn-row"><${Button} size="sm" variant="ghost" onClick=${() => openFolder('me')}><${Icon} name="folder" size=${14} /> Open folder</${Button}></div>
      <h4>AI tutor</h4>
      <ul class="welcome-tutor" data-testid="welcome-tutor">${PROVIDER_IDS.map((id) => html`<li><${Md} src=${tutorLine(id, health?.providers?.[id])} inline /></li>`)}</ul>
      <p class="small muted">It answers your doubts through your own Claude or ChatGPT subscription. You can change this any time in Settings.</p>
      ${none && html`<p data-testid="welcome-explore-line">Courses come from the course catalogue: get the ones you want, and they stay up to date.</p>`}
      <div class="btn-row welcome-go">${none ? html`<${Button} variant="primary" onClick=${explore} data-testid="welcome-explore">Explore courses</${Button}>` : html`<${Button} variant="primary" onClick=${close} data-testid="welcome-start">Start learning</${Button}>`}</div>
    </div>
  </${Modal}>`;
}

// ── App updates ────────────────────────────────────────────────────────────────────────────────────────────────────
// The state comes from the main process: { status: off | idle | checking | available | downloading | ready | error,
// current, version?, percent?, message?, manual?, notice? }. manual: this copy cannot update itself, so the action opens
// the download page. notice: an error the learner should see (it followed their own action).

// "Later" hides the control until the app starts again: kept here, in memory, never in saved progress.
let laterAt = null;
const laterSubs = new Set();
const later = (status) => { laterAt = status; for (const f of laterSubs) f(status); };

export function useAppUpdate() {
  const u = desktop()?.update;
  const [s, setS] = useState(null);
  useEffect(() => {
    if (!u) return undefined;
    let live = true;
    const off = u.onState((x) => { if (live && x) setS(x); });
    u.state().then((x) => { if (live && x) setS((cur) => cur || x); }, () => {});
    return () => { live = false; off?.(); };
  }, []);
  return u ? s : null;
}

const act = (what) => {
  const u = desktop()?.update;
  if (!u) return;
  ({ check: u.check, download: u.download, restart: u.restart, page: u.openPage })[what]?.().catch?.(() => {});
};

// What the control and the Settings row say for a state.
export function updateWords(s) {
  const v = s?.version;
  switch (s?.status) {
    case 'idle': return { line: 'You have the latest version.' };
    case 'checking': return { line: 'Checking…' };
    case 'available': return s.manual ? { line: `Version ${v} is out.`, title: `Version ${v} is out`, action: 'page', label: 'Get it' } : { line: `Version ${v} is out.`, action: 'download', label: `Update to ${v}` };
    case 'downloading': return { line: `Downloading update… ${s.percent || 0}%` };
    case 'ready': return { line: `Version ${v} is ready. It installs when you quit.`, action: 'restart', label: 'Restart to update', sub: 'or it installs when you quit' };
    case 'error': return { line: s.message || 'Something went wrong with the update.', title: s.message, action: s.manual ? 'page' : 'check', label: s.manual ? 'Get it' : 'Try again' };
    default: return { line: 'This version doesn’t check for updates.' };
  }
}

// The control itself, given a state (the style guide shows it with made-up states).
export function UpdateCard({ state: s, onAct = act, onLater = null, class: klass = '' }) {
  const w = updateWords(s);
  return html`<div class=${`app-update ${klass}`} data-testid="app-update" data-status=${s.status} role="status" aria-live="polite">
    ${s.status === 'downloading' ? html`<div class="au-text"><span data-testid="app-update-text">${w.line}</span><${Progress} value=${(s.percent || 0) / 100} label="Download" /></div>`
      : w.title ? html`<div class="au-text"><span data-testid="app-update-text">${w.title}</span></div>` : null}
    ${w.action && html`<div class="au-act"><${Button} size="sm" icon=${s.status === 'available' && !s.manual ? 'download' : undefined} data-testid="app-update-action" onClick=${() => onAct(w.action)}>${w.label}</${Button}>${w.sub && html`<span class="au-sub">${w.sub}</span>`}</div>`}
    ${onLater && html`<${IconButton} icon="close" size=${14} label="Later" class="au-later" data-testid="app-update-later" onClick=${onLater} />`}
  </div>`;
}

const SHOWN = new Set(['available', 'downloading', 'ready']);

// Fixed at the bottom right on every screen while there is something to do; nothing in a browser or when updates are off.
export function AppUpdate() {
  const s = useAppUpdate();
  const [hidden, setHidden] = useState(laterAt);
  useEffect(() => { laterSubs.add(setHidden); return () => laterSubs.delete(setHidden); }, []);
  if (!s || hidden) return null;
  if (!SHOWN.has(s.status) && !(s.status === 'error' && s.notice)) return null;
  return html`<${UpdateCard} state=${s} onLater=${() => later(s.status)} />`;
}

// Settings: "Adhyayan <version>", the state in words and Check for updates (or the next step).
export function AppVersionRow() {
  const s = useAppUpdate();
  if (!desktop()?.update || !s) return null;
  const w = updateWords(s);
  const off = s.status === 'off';
  const next = ['available', 'ready'].includes(s.status) || (s.status === 'error' && s.manual) ? w : null;
  return html`<div class="set-row" data-testid="app-version">
    <div><b>Adhyayan ${s.current}</b><span class="small muted" data-testid="app-version-state" role="status">${w.line}</span></div>
    ${!off && html`<div class="btn-row">
      ${next && html`<${Button} size="sm" data-testid="app-version-action" onClick=${() => act(next.action)}>${next.label}</${Button}>`}
      ${!next && html`<${Button} size="sm" data-testid="app-version-check" disabled=${s.status === 'checking' || s.status === 'downloading'} onClick=${() => act('check')}>Check for updates</${Button}>`}
    </div>`}
  </div>`;
}
