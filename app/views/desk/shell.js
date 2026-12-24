// The terminals on the desk, where the result stands on other screens: a tab for each this screen works with (and for
// one that is still open from before), and the shell itself. What a terminal knows and does is app/views/terminal.js.
import { html, useRef, useState, useEffect } from '../../lib.js';
import * as term from '../../term.js';
import { looksFailed } from '../../core/failed.js';
import { Ic, Key, Surface, on } from '../../looks/kit.js';
import { Pane, useTerminals } from '../terminal.js';

// wants: [{ name, folder, shell }] this screen's terminals, its own first · before(): done first when he opens one
// → { rows, front, api, open(w), send(line) → 'sent' | 'busy' | 'no', busy, … useTerminals }
//   busy: { name, running, text } a line was not put there, because a program is still running in that terminal
export function useShell({ courseId, wants, onEntered, before }) {
  const has = (tabs, w) => tabs.find((t) => t.name === w.name && t.folder === w.folder);
  const T = useTerminals(courseId, (tabs) => (wants[0] ? has(tabs, wants[0]) : null) || tabs.find((t) => wants.some((w) => has([t], w))) || null);
  const api = useRef(null);
  const press = useRef(false);        // he opened it himself: the keys go there
  const heard = useRef(onEntered);
  heard.current = onEntered;
  const tabs = useRef([]);
  tabs.current = T.tabs;
  // failed: what the last line entered printed reads like an error (the shell itself does not say how a command ended)
  const [failed, setFailed] = useState(false);
  const since = useRef(null);         // { id, text } of the last line entered
  useEffect(() => term.onEvent((e) => {
    if (e.type === 'entered') { since.current = { id: e.id, text: '' }; setFailed(false); const t = tabs.current.find((x) => x.id === e.id); if (t) heard.current(t, e.line); }
    if (e.type === 'data' && since.current?.id === e.id) { since.current.text = (since.current.text + e.data).slice(-4000); if (looksFailed(since.current.text)) setFailed(true); }
  }), []);

  async function open(w, byHand = true) {
    press.current = byHand;
    try { if (byHand) await before?.(); T.show((await term.open(courseId, w)).id); if (byHand) api.current?.focus(); } catch (e) { if (e.code !== 'closed_by_you') console.warn(e.message); }
  }
  // Once he has opened a terminal, the next screens open theirs with the screen. The first one waits for him: the app
  // may have to ask him first, and that question belongs to something he pressed.
  const early = useRef(false);
  useEffect(() => {
    if (!T.ready || early.current) return;
    early.current = true;
    if (T.tabs.some((t) => !t.ended) && wants[0] && !has(T.tabs, wants[0])) open(wants[0], false);
  }, [T.ready]);

  const rows = [...wants.map((w) => ({ ...w, tab: has(T.tabs, w) || null })), ...T.tabs.filter((t) => !wants.some((w) => has([t], w))).map((t) => ({ name: t.name, folder: t.folder, tab: t }))];
  return {
    ...T, rows, api, press, open, failed,
    async send(line) {
      const at = has(T.tabs, line.to);
      if (at?.busy) { T.show(at.id); return 'busy'; }
      press.current = true;
      try { const t = await term.sendLine(courseId, line.to, line.text); T.show(t.id); api.current?.focus(); return 'sent'; } catch (e) { if (e.code !== 'closed_by_you') console.warn(e.message); return 'no'; }
    },
  };
}

const Note = ({ children, ...rest }) => html`<div class="d-shell-note" role="status" ...${rest}>${children}</div>`;

// asked: his next move is in there (a line stands ready, Enter is his) · busy: useWork's, a line that could not be put there
export function Shell({ shell, asked, busy }) {
  const { rows, tab, api, press } = shell;
  const first = rows[0];
  const isOn = (r) => (tab ? r.tab?.id === tab.id : r === first);
  const step = (e, i) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    e.currentTarget.closest('[role="tablist"]').querySelectorAll('[role="tab"]')[(i + d + rows.length) % rows.length]?.focus();
  };
  return html`<${Surface} name="shell" aria-label="The terminal" data-testid="desk-shell">
    <div class="d-shell-tabs" role="tablist" aria-label="Terminals"><${Ic} n="shell" />
      ${rows.map((r, i) => html`<span class="d-shell-tab" key=${`${r.name}/${r.folder}`} data-on=${on(isOn(r))} data-closed=${on(!r.tab)}>
        <button type="button" role="tab" aria-selected=${isOn(r)} tabindex=${isOn(r) ? 0 : -1} data-testid=${`shell-tab-${r.name}`} onKeyDown=${(e) => step(e, i)} onClick=${() => (r.tab ? shell.show(r.tab.id) : shell.open(r))}>
          <b>${r.name}</b>${r.tab?.busy && html`<small class="d-shell-runs">${r.tab.running} runs</small>`}${r.tab?.ended && html`<small>ended</small>`}</button>
        ${r.tab && isOn(r) && html`<button type="button" class="d-shell-shut" aria-label=${`Close the terminal ${r.name}`} data-testid=${`shell-close-${r.name}`} onClick=${() => shell.shut(r.tab.id)}>×</button>`}</span>`)}
      <span class="d-shell-where" title=${tab?.path}>${(tab?.folder ?? first?.folder ?? '') && `python/${tab?.folder ?? first.folder}`}</span>
    </div>
    <div class="d-shell-notes">
      ${shell.asking && html`<${Note} data-testid="shell-ask"><p><b>${shell.asking.running}</b> is still running in <b>${tab.name}</b>. Closing this terminal stops it.</p><button type="button" class="d-link" data-testid="shell-ask-close" onClick=${() => shell.shut(tab.id, true)}>Stop it and close</button><button type="button" class="d-link" onClick=${shell.keep}>Keep it</button></${Note}>`}
      ${shell.closed && html`<${Note} data-testid="shell-closed"><p>${term.CLOSED}</p></${Note}>`}
      ${busy && busy.name === tab?.name && tab.busy && html`<${Note} data-testid="shell-busy"><p><b>${tab.running}</b> is still running here, so a new command would not run. Wait until the line with your folder's name comes back. To stop it instead, click into the terminal and press <kbd>Ctrl</kbd> <kbd>C</kbd>.</p></${Note}>`}
      ${tab?.notice && html`<${Note} data-testid="shell-notice"><p>${tab.notice}</p></${Note}>`}
      ${shell.held && html`<${Note} data-testid="shell-held"><p>${shell.held.message}</p><button type="button" class="d-link" onClick=${shell.heard}>OK</button></${Note}>`}
      ${tab?.ended && html`<${Note} data-testid="shell-ended"><p>This terminal has ended. Your files are as they were.</p><button type="button" class="d-link" data-testid="shell-again" onClick=${shell.again}>Open it again</button></${Note}>`}
    </div>
    ${tab ? html`<${Pane} key=${tab.id} id=${tab.id} api=${api} focus=${press.current} class="d-shell-pane" data-place=${asked ? 'type' : undefined} />`
    : html`<div class="d-shell-rest"><p class="d-shell-line">${first?.folder.split('/').pop()} $ <i aria-hidden="true"></i></p>
        <${Key} name="shell-open" icon="shell" data-testid="shell-open" onClick=${() => shell.open(first)}>Open the terminal</${Key}>
        <p class="d-soft">A real terminal, in your folder <code>${first?.folder}</code>. A line beside the words can go there with one press, and you press Enter.</p></div>`}
  </${Surface}>`;
}
