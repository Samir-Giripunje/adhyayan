// The terminal on a page. mountTerminal(element, { id }) puts one tab's pane into an element and keeps it fitted;
// useTerminals(course) is what every page with terminals has to know and do (which are open, which is in front, what one
// has to say, the asking before a running program is ended); TerminalDock draws it in the plainest way (#/dev/terminal),
// app/views/desk/shell.js in the looks. All colour and type come from the --term-* roles (app/css/tokens.css).
import { html, useState, useEffect, useRef } from '../lib.js';
import * as term from '../term.js';
import { Button } from './kit.js';

const VENDOR = 'app/vendor/xterm-6.0.0';
let libs = null;
const script = (src) => new Promise((done, fail) => { const s = document.createElement('script'); s.src = src; s.onload = done; s.onerror = () => fail(new Error(`${src} did not load`)); document.head.appendChild(s); });
// xterm is read the first time a terminal is shown, not with the page.
export function loadXterm() {
  libs ||= (async () => {
    const css = document.createElement('style');
    css.textContent = `@import url('${new URL(`${VENDOR}/xterm.css`, document.baseURI).href}') layer(vendor);`;
    document.head.appendChild(css);
    await script(`${VENDOR}/xterm.js`);
    await script(`${VENDOR}/addon-fit.js`);
    await document.fonts?.load?.('14px "JetBrains Mono"').catch(() => {});
  })().catch((e) => { libs = null; throw e; });
  return libs;
}

export const ANSI = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
export const TERM_ROLES = ['bg', 'fg', 'cursor', 'cursor-ink', 'selection', ...ANSI, ...ANSI.map((c) => `bright-${c}`), 'font', 'size'];

// The roles as they are on this element now (read through a probe, so a role may be var() of another).
function theme(el) {
  const probe = document.createElement('i');
  probe.hidden = true;
  el.appendChild(probe);
  const colour = (role) => { probe.style.color = `var(--term-${role})`; return getComputedStyle(probe).color; };
  const out = { background: colour('bg'), foreground: colour('fg'), cursor: colour('cursor'), cursorAccent: colour('cursor-ink'), selectionBackground: colour('selection') };
  Object.assign(out, { scrollbarSliderBackground: colour('selection'), scrollbarSliderHoverBackground: colour('selection'), scrollbarSliderActiveBackground: colour('selection') });
  for (const c of ANSI) { out[c] = colour(c); out[`bright${c[0].toUpperCase()}${c.slice(1)}`] = colour(`bright-${c}`); }
  const css = getComputedStyle(el);
  const font = css.getPropertyValue('--term-font').trim() || 'monospace';
  const size = parseFloat(css.getPropertyValue('--term-size')) || 14;
  probe.remove();
  return { colours: out, font, size };
}

// Addresses on this computer and on the web that a program prints can be pressed. Only http and https, and only on a
// press; the desktop app opens them in the learner's browser.
const URL_RE = /\bhttps?:\/\/[^\s"'<>`]+[^\s"'<>`.,;:!?)\]}]/g;
const openLink = (url) => { try { const u = new URL(url); if (u.protocol === 'http:' || u.protocol === 'https:') window.open(u.href, '_blank', 'noopener'); } catch { /* not an address */ } };
function linkAddresses(x) {
  x.registerLinkProvider({
    provideLinks(y, done) {
      const line = x.buffer.active.getLine(y - 1)?.translateToString(true) || '';
      done([...line.matchAll(URL_RE)].map((m) => ({ text: m[0], range: { start: { x: m.index + 1, y }, end: { x: m.index + m[0].length, y } }, activate: () => openLink(m[0]) })));
    },
  });
}

export function mountTerminal(el, { id, focus = true } = {}) {
  let x = null, fit = null, gone = false, replaying = true, stop = () => {}, watcher = null, themes = null, media = null;
  const early = [];
  const mac = window.adhyDesktop?.platform === 'darwin';
  const put = (data) => x.write(data, () => term.ack(id, data.length).catch(() => {}));
  stop = term.onEvent((e) => { if (e.type === 'data' && e.id === id && !gone) { if (x) put(e.data); else early.push(e.data); } });

  // the line the cursor stands on, whole also when it is wider than the window
  const lineNow = () => {
    const b = x.buffer.active;
    let y = b.baseY + b.cursorY;
    let text = b.getLine(y)?.translateToString(true) || '';
    while (y > 0 && b.getLine(y)?.isWrapped) text = `${b.getLine(--y).translateToString(false)}${text}`;
    return text;
  };
  const refit = () => {
    if (!x || gone || !el.clientWidth || !el.clientHeight) return;
    try { fit.fit(); } catch { /* not laid out yet */ }
  };
  const dress = () => {
    if (!x || gone) return;
    const t = theme(el);
    x.options.theme = t.colours;
    x.options.fontFamily = t.font;
    x.options.fontSize = t.size;
    refit();
  };

  const ready = (async () => {
    await loadXterm();
    if (gone) return;
    const t = theme(el);
    x = new window.Terminal({ theme: t.colours, fontFamily: t.font, fontSize: t.size, lineHeight: 1.25, cursorBlink: true, scrollback: 5000, allowProposedApi: false, macOptionIsMeta: false, linkHandler: { activate: (_e, uri) => openLink(uri) } });
    fit = new window.FitAddon.FitAddon();
    x.loadAddon(fit);
    x.open(el);
    linkAddresses(x);
    x.onData((d) => { if (!replaying) term.write(id, d, { line: lineNow }).catch(() => {}); });
    const sized = () => term.resize(id, x.cols, x.rows).catch(() => {});
    x.onResize(() => { if (!replaying) sized(); });
    x.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown') return true;
      if (mac && e.metaKey && e.key === 'k') { x.clear(); e.preventDefault(); return false; }
      // Windows and Linux: Ctrl+C copies when something is selected, and is Ctrl+C otherwise
      if (!mac && e.ctrlKey && (e.key === 'c' || e.key === 'C') && x.hasSelection()) return false;
      if (!mac && e.ctrlKey && (e.key === 'v' || e.key === 'V')) return false;
      return true;
    });
    refit();
    const had = await term.attach(id);
    if (gone) return;
    early.length = 0; // what came before the answer is in the backlog
    // What it showed before was written for the width it had then, so it is shown at that width and then fitted. And it
    // may ask the terminal questions; its answers must not be typed into the shell again.
    if (had.cols) x.resize(had.cols, x.rows);
    x.write(had.backlog, () => { if (gone) return; replaying = false; refit(); sized(); watcher = new ResizeObserver(refit); watcher.observe(el); });
    themes = new MutationObserver(dress);
    themes.observe(document.documentElement, { attributes: true });
    media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', dress);
    if (focus) x.focus();
  })();

  return {
    ready,
    focus: () => x?.focus(),
    fit: refit,
    // what stands on the screen, as text (tests and screen readers)
    text: () => { if (!x) return ''; const b = x.buffer.active; const out = []; for (let i = 0; i < b.length; i++) { const l = b.getLine(i); if (l.isWrapped && out.length) out[out.length - 1] += l.translateToString(true); else out.push(l.translateToString(true)); } return out.join('\n').replace(/\n+$/, ''); },
    destroy() {
      if (gone) return;
      gone = true;
      stop();
      watcher?.disconnect();
      themes?.disconnect();
      media?.removeEventListener('change', dress);
      term.detach(id).catch(() => {});
      x?.dispose();
    },
  };
}

// focus: the keys go to it as soon as it stands (not when the page opened it by itself). api: a ref to the mounted pane
export function Pane({ id, focus = true, api, class: klass = 'term-pane', ...rest }) {
  const box = useRef(null);
  useEffect(() => {
    const pane = mountTerminal(box.current, { id, focus });
    pane.ready.catch(() => {}); // refused: the page says so
    box.current.terminalPane = pane;
    if (api) api.current = pane;
    return () => { pane.destroy(); if (api?.current === pane) api.current = null; };
  }, [id]);
  return html`<div class=${klass} data-testid="term-pane" ref=${box} ...${rest}></div>`;
}

// → { tabs, tab, show(id), asking, shut(id, force), keep(), again(), closed, held, heard(), ready }
//   tab: the one in front · asking: { id, running } closing it would end a program · closed: the learner said no to the
//   app's question · held: an Enter that was not sent, and why
// front(tabs, shown): which one stands in front when none was chosen (the newest)
export function useTerminals(course, front = (tabs) => tabs.at(-1)) {
  const [tabs, setTabs] = useState([]);
  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState(null);
  const [asking, setAsking] = useState(null);
  const [closed, setClosed] = useState(term.closedByYou());
  const [held, setHeld] = useState(null);
  useEffect(() => {
    const stop = term.onEvent((e) => {
      if (e.type === 'held') setHeld(e);
      else if (e.type === 'entered') setHeld(null);
      else if (e.type === 'tabs') setTabs(e.tabs);
      else if (e.type === 'show') setShown(e.id);
      else if (e.type === 'closed') setClosed(true);
      else if (e.type === 'state') setTabs((ts) => ts.map((t) => (t.id === e.id ? { ...t, busy: e.busy, running: e.running } : t)));
      else if (e.type === 'exit') setTabs((ts) => ts.map((t) => (t.id === e.id ? { ...t, ended: true, busy: false, code: e.code } : t)));
    });
    term.list().then((l) => { setTabs(l); setReady(true); }).catch(() => {});
    return stop;
  }, []);
  const tab = tabs.find((t) => t.id === shown) || front(tabs) || null;
  const shut = async (id, force) => {
    const r = await term.close(id, { force }).catch(() => ({ closed: true }));
    setAsking(r.closed ? null : { id, running: r.running });
  };
  return {
    tabs, tab, ready, closed,
    asking: asking?.id === tab?.id ? asking : null,
    held: held && held.id === tab?.id ? held : null,
    show: (id) => { setShown(id); setAsking(null); },
    shut: (id, force = false) => { setShown(id); return shut(id, force); },
    keep: () => setAsking(null),
    heard: () => setHeld(null),
    again: async () => { try { setShown((await term.open(course, { name: tab.name, folder: tab.folder })).id); } catch (e) { console.warn(e.message); } },
  };
}

// The terminals that are open, one tab each. `course` is needed to start one again after its shell has ended.
export function TerminalDock({ course }) {
  const T = useTerminals(course);
  const { tabs, tab } = T;
  const shutNote = T.closed && html`<div class="term-note" data-testid="term-closed">${term.CLOSED}</div>`;
  if (!tab) return shutNote ? html`<div class="term-dock" data-testid="term-dock">${shutNote}</div>` : null;
  return html`<div class="term-dock" data-testid="term-dock">
    <div class="term-tabs" role="tablist">
      ${tabs.map((t) => html`<span class=${`term-tab ${t.id === tab.id ? 'is-on' : ''}`} key=${t.id}>
        <button type="button" role="tab" aria-selected=${t.id === tab.id} data-testid=${`term-tab-${t.name}`} onClick=${() => T.show(t.id)}>
          <span class=${`term-dot ${t.busy ? 'is-busy' : ''}`} aria-hidden="true"></span>${t.name}${t.busy && html`<span class="term-running">${t.running} is running</span>`}${t.ended && html`<span class="term-running">ended</span>`}
        </button>
        <button type="button" class="term-shut" aria-label=${`Close ${t.name}`} data-testid=${`term-close-${t.name}`} onClick=${() => T.shut(t.id)}>×</button>
      </span>`)}
      <span class="term-where" data-testid="term-where">${tab.path}</span>
    </div>
    ${T.asking && html`<div class="term-note" role="alertdialog" data-testid="term-ask">
      <span><b>${T.asking.running}</b> is still running in <b>${tab.name}</b>. Closing this terminal stops it.</span>
      <${Button} size="sm" data-testid="term-ask-close" onClick=${() => T.shut(tab.id, true)}>Stop it and close<//>
      <${Button} size="sm" variant="ghost" onClick=${T.keep}>Keep it<//>
    </div>`}
    ${shutNote}
    ${tab.notice && html`<div class="term-note" data-testid="term-notice">${tab.notice}</div>`}
    ${T.held && html`<div class="term-note" role="status" data-testid="term-held"><span>${T.held.message}</span><${Button} size="sm" variant="ghost" onClick=${T.heard}>OK<//></div>`}
    <${Pane} key=${tab.id} id=${tab.id} />
    ${tab.ended && html`<div class="term-note" data-testid="term-ended"><span>This terminal has ended. Your files are as they were.</span><${Button} size="sm" onClick=${T.again}>Open it again<//></div>`}
  </div>`;
}
