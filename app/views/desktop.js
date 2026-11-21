// The desktop app's own bits of the page (electron/preload.cjs exposes window.adhyDesktop; in a browser none of this
// shows): the first-run welcome (it leads to Explore courses when there are none yet), the line in Settings → Back up
// my progress on bringing progress over from the browser version, and the plain-words help when the learner's
// `claude` or `codex` CLI cannot be found.
import { html, useState, useEffect, Md, Icon } from '../lib.js';
import { useStore } from '../store.js';
import { hasProgress } from '../core/progress-sync.js';
import { PROVIDERS, PROVIDER_IDS } from '../core/tutor.js';
import { useTutorBridge, refreshTutor } from '../tutor-client.js';
import { useDisk, openFolder } from '../disk.js';
import { Button, Modal } from './kit.js';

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
