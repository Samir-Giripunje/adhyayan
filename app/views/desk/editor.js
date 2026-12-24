// The learner's program: the app's own editor (CodeMirror 5) with the run drawn on it.
//
// What stands ON a line is a class of that line (is-ran, is-now, is-stop, is-from, is-never): CodeMirror keeps it with
// the line, also when the line wraps. What stands BESIDE the lines (the words "stopped here", the bead, the loop, the
// place where the guide stands) lies in one layer that CodeMirror scrolls with the text, placed from measured lines.
//
// One rule keeps old marks from ever standing in a wrong place: the marks belong to the text that ran. The moment the
// text is another one they are all taken off, in the same step as the edit, and come back only if the text does.
import { html, render, useRef, useEffect, useLayoutEffect } from '../../lib.js';
import { ensurePythonMode, PY_MODE } from '../../core/pymode.js';

const WORDS = { stop: 'stopped here', unread: 'cannot be read', from: 'called from here', never: 'never ran' };

// Which lines get a word: where it stopped, who called it, and the first line it never reached (not all of them).
export function chipsOf(fates, unread) {
  const out = [];
  let stop = null;
  for (const [n, is] of fates) if (is === 'stop') stop = n;
  if (stop) out.push({ n: stop, is: 'stop', word: unread ? WORDS.unread : WORDS.stop });
  let far = null;
  for (const [n, is] of fates) {
    if (is === 'from') out.push({ n, is, word: WORDS.from });
    if (is === 'never' && n > stop && (far === null || n < far)) far = n;
  }
  if (far) out.push({ n: far, is: 'never', word: WORDS.never });
  return out;
}

// The leading spaces of every line, drawn as dots while he types (a lesson about spaces asks for it).
const SPACES = { name: 'leading-spaces', token(t) { if (t.sol() && t.match(/^[ \t]+/)) return 'ws-lead'; t.skipToEnd(); return null; } };

// readonly: an example, to run and to read. spaces: show the leading spaces. locked: text → the lines (from 0) that are
// given and cannot be changed, or null when one of them is gone (app/core/cell.js lockedAt). mode: Python, or null for a text.
export function createEditor(host, { value, label, onChange, onCaret, readonly = false, spaces = false, locked = null, mode = PY_MODE }) {
  const CM = window.CodeMirror;
  ensurePythonMode(CM);
  const cm = CM(host, {
    value, mode, theme: 'dark desk', lineNumbers: true, indentUnit: 4, tabSize: 4, matchBrackets: true,
    // every line is in the page, so every mark has its line; long lines wrap, so no mark is ever off to the right
    viewportMargin: Infinity, lineWrapping: true, screenReaderLabel: label, scrollbarStyle: 'native', cursorScrollMargin: 30,
    readOnly: readonly,
    extraKeys: {
      Tab: (c) => c.execCommand(c.somethingSelected() ? 'indentMore' : 'insertSoftTab'),
      'Shift-Tab': 'indentLess',
      Esc: (c) => c.getInputField().blur(),
    },
  });
  const layer = document.createElement('div');
  layer.className = 'd-beside';
  cm.display.sizer.appendChild(layer); // where CodeMirror itself puts its widgets: it scrolls with the text

  let has = [];          // line index → the fate drawn on it
  let chipped = [];      // lines that keep room at their end for a word
  let slip = null;       // the underlined place
  let caret = null;
  let scene = { fates: new Map(), chips: [] };
  let goesOn = [];       // the wrapped lines: { y, x } where the second row begins
  let pointed = null;    // the line a printed line points at

  if (spaces) cm.addOverlay(SPACES);
  // A wrapped line goes on under its own beginning, two letters further in, not at the margin.
  cm.on('renderLine', (_, line, el) => {
    const n = CM.countColumn(line.text, null, 4);
    el.style.setProperty('--in', n + 2);
  });

  // Given lines: grey, and they cannot be changed. He can write lines between them.
  let locks = [];
  function lock() {
    locks.forEach((m) => m.clear());
    locks = [];
    const at = locked?.(cm.getValue()) || [];
    cm.operation(() => {
      for (let i = 0; i < cm.lineCount(); i++) cm.removeLineClass(i, 'wrap', 'is-given');
      const last = cm.lineCount() - 1;
      for (let k = 0; k < at.length; k++) {
        const from = at[k];
        while (at[k + 1] === at[k] + 1) k++;
        const to = at[k];
        const end = to === last;
        locks.push(cm.markText({ line: from, ch: 0 }, end ? { line: to, ch: cm.getLine(to).length } : { line: to + 1, ch: 0 }, { readOnly: true, inclusiveLeft: true, inclusiveRight: end }));
        for (let i = from; i <= to; i++) cm.addLineClass(i, 'wrap', 'is-given');
      }
    });
  }
  lock();

  function wipe() {
    has.forEach((is, i) => is && cm.removeLineClass(i, 'wrap', `is-${is}`));
    for (const i of chipped) cm.removeLineClass(i, 'wrap', 'has-word');
    slip?.clear();
    has = [];
    chipped = [];
    slip = null;
    scene = { fates: new Map(), chips: [] };
  }

  cm.on('beforeChange', () => cm.operation(wipe)); // while the line numbers are still the old ones
  cm.on('change', (_, ch) => { point(null); findWraps(); beside(); onChange(cm.getValue(), ch.origin); });
  cm.on('cursorActivity', () => {
    const line = cm.getCursor().line;
    if (caret === line) return;
    cm.operation(() => {
      if (caret !== null && caret < cm.lineCount()) cm.removeLineClass(caret, 'wrap', 'is-caret');
      cm.addLineClass(line, 'wrap', 'is-caret');
    });
    caret = line;
    onCaret?.(line + 1);
  });

  // where a line stands inside the layer: { top, bottom, right }: its height, and the end of its last row of text
  function box(n) {
    const i = Math.max(0, Math.min(cm.lineCount() - 1, n - 1));
    const end = cm.charCoords({ line: i, ch: cm.getLine(i).length }, 'local');
    const start = cm.charCoords({ line: i, ch: 0 }, 'local');
    return { top: start.top, bottom: end.bottom, first: start.bottom, last: end.top, right: end.left };
  }

  function findWraps() {
    const lh = cm.defaultTextHeight();
    goesOn = [];
    cm.eachLine((l) => {
      if (l.height < lh * 1.6) return;
      const i = l.lineNo();
      const at = cm.charCoords({ line: i, ch: Math.max(0, l.text.search(/\S/)) }, 'local');
      goesOn.push({ x: at.left, y: at.bottom });
    });
  }

  // Draws a moment of the run. Only what differs from the last moment is touched.
  function draw(next) {
    const { fates, chips, error } = next;
    cm.operation(() => {
      for (let i = 0; i < Math.max(has.length, cm.lineCount()); i++) {
        const is = fates.get(i + 1);
        if (has[i] === is || i >= cm.lineCount()) continue;
        if (has[i]) cm.removeLineClass(i, 'wrap', `is-${has[i]}`);
        if (is) cm.addLineClass(i, 'wrap', `is-${is}`);
        has[i] = is;
      }
      const want = chips.map((c) => c.n - 1);
      for (const i of chipped) if (!want.includes(i)) cm.removeLineClass(i, 'wrap', 'has-word');
      for (const i of want) if (!chipped.includes(i)) cm.addLineClass(i, 'wrap', 'has-word');
      chipped = want;
      if (slip && !error) { slip.clear(); slip = null; }
      if (!slip && error?.line && error.col != null && error.line <= cm.lineCount()) {
        const line = error.line - 1;
        const to = Math.max(error.col + 1, error.endCol ?? cm.getLine(line).length);
        const word = /^\w+$/.test(cm.getLine(line).slice(error.col, to)); // one word Python does not know
        slip = cm.markText({ line, ch: error.col }, { line, ch: to }, { className: word ? 'd-slip d-slip-word' : 'd-slip' });
      }
    });
    scene = next;
    beside();
  }

  // A printed line points at the line that printed it: that one is lit, the others fall back.
  function point(n) {
    if (n === pointed) return;
    cm.operation(() => {
      if (pointed && pointed <= cm.lineCount()) cm.removeLineClass(pointed - 1, 'wrap', 'is-pointed');
      if (n && n <= cm.lineCount()) cm.addLineClass(n - 1, 'wrap', 'is-pointed');
    });
    pointed = n;
    cm.getWrapperElement().classList.toggle('has-point', !!n);
  }

  // Scrolling comes to rest on a whole line: never half a line at the top.
  const scroller = cm.getScrollerElement();
  const rest = () => {
    const s = cm.getScrollInfo();
    if (s.top < 1 || s.top + s.clientHeight >= s.height - 1) return;
    const line = cm.lineAtHeight(s.top, 'local');
    const [a, b] = [cm.heightAtLine(line, 'local'), cm.heightAtLine(line + 1, 'local')];
    const to = s.top - a < b - s.top ? a : b;
    if (Math.abs(to - s.top) >= 1) scroller.scrollTo({ top: to, behavior: 'smooth' });
  };
  scroller.addEventListener('scrollend', rest);

  // The layer beside the lines.
  function beside() {
    const { fates, chips, loop, at, ended, look } = scene;
    const y = at ? box(at) : null;
    let ring = null;
    if (loop && look && loop.to <= cm.lineCount()) {
      const boxes = [];
      for (let n = loop.from; n <= loop.to; n++) boxes.push(box(n));
      const top = boxes[0];
      const low = boxes.at(-1);
      ring = {
        ...look.loop({
          x: Math.max(...boxes.map((b) => b.right)),
          x0: top.right, x1: low.right, y0: (top.last + top.bottom) / 2, y1: (low.last + low.bottom) / 2,
          gutter: 0,
        }),
        ...loop,
        middle: (top.top + low.bottom) / 2,
      };
    }
    const bottom = cm.lineCount() ? box(cm.lineCount()).bottom : 0;
    render(html`
      ${goesOn.map((g) => html`<i key=${`on${g.y}`} class="d-goes-on" style=${`left:${g.x}px;top:${g.y}px`}>↳</i>`)}
      ${y && html`<i class="d-bead" data-extra data-is=${fates.get(at) === 'stop' ? 'stop' : 'now'} data-going=${ring?.live ? '' : undefined} style=${`--y:${ring ? ring.middle : (y.top + y.first) / 2}px`}></i>`}
      ${ended && html`<i class="d-bead" data-extra data-is="end" style=${`--y:${bottom + 11}px`}></i><p class="d-ending" data-extra style=${`top:${bottom}px`}>ran to the end</p>`}
      ${chips.map((c) => { const b = box(c.n); return html`<span key=${c.is} class="d-word" data-is=${c.is} style=${`top:${b.top}px;height:${b.first - b.top}px`}><b>${c.word}</b></span>`; })}
      ${chips.filter((c) => c.is === 'stop').map((c) => { const b = box(c.n); return html`<i key="place" class="d-spot" data-place="line" style=${`left:0;width:${Math.max(...[-1, 0, 1].map((k) => (c.n + k > 0 && c.n + k <= cm.lineCount() ? box(c.n + k).right : 0)))}px;top:${b.last}px;height:${b.bottom - b.last}px`}></i>`; })}
      ${ring && html`<div key="loop" class="d-loop" data-live=${ring.live ? '' : undefined} style=${`--round:${ring.ms}ms;--from:${ring.y0 ?? 0}`}>
        <svg><path class="d-loop-arc" d=${ring.arc} /><path class="d-loop-tip" d=${ring.tip} />${ring.down && html`<path class="d-loop-down" d=${ring.down} />`}</svg>
        ${ring.live && html`<i class="d-rider" style=${`offset-path:path("${ring.ride}")`}></i>`}
        <p class="d-loop-say" style=${`left:${ring.say.x}px;top:${ring.say.y}px`}>${ring.words}</p>
      </div>`}
    `, layer);
    host.closest('[data-desk]')?.style.setProperty('--text-h', `${Math.ceil(bottom)}px`);
    tall();
  }

  // A program too long for its share of the height (data-long on the desk; the looks): until it has run it has the
  // whole height, and Run stands over it, where no result can move it from under the pointer. Once said of a program it
  // stays said, so nothing moves back while he reads or types.
  const desk = host.closest('.d-desk');
  desk?.removeAttribute('data-long');
  function tall() {
    if (!desk || desk.hasAttribute('data-long') || !host.clientHeight || host.closest('[data-desk]')?.matches('[data-end], [data-running]')) return;
    const s = cm.getScrollInfo();
    if (s.height > s.clientHeight + 6) desk.setAttribute('data-long', '');
  }

  findWraps();
  return {
    cm, draw, box, point,
    // Brings a line into view with two lines round it. Never moves when it is there already.
    show(n) {
      const line = Math.max(0, Math.min(cm.lineCount() - 1, n - 1));
      const s = cm.getScrollInfo();
      const b = box(line + 1);
      if (scene.ended && line === cm.lineCount() - 1) b.bottom += 18;
      const room = Math.min(56, (s.clientHeight - (b.bottom - b.top)) / 2);
      const most = Math.max(0, box(cm.lineCount()).bottom + (scene.ended ? 26 : 8) - s.clientHeight); // no further than the text goes, and the word under its end
      const whole = (y) => { const l = cm.lineAtHeight(Math.max(0, y), 'local'); const h = cm.heightAtLine(l, 'local'); return h < y - 1 ? cm.heightAtLine(l + 1, 'local') : h; };
      if (b.top - room < s.top) cm.scrollTo(null, line < 2 ? 0 : whole(b.top - room));
      else if (b.bottom + room > s.top + s.clientHeight) cm.scrollTo(null, Math.min(most, whole(b.bottom + room - s.clientHeight)));
    },
    // Puts a line in the middle of the view, unless it is there already. The cursor stays where it is.
    peek(n) {
      const line = Math.max(0, Math.min(cm.lineCount() - 1, n - 1));
      const s = cm.getScrollInfo();
      const b = box(line + 1);
      if (b.top >= s.top && b.bottom + 40 <= s.top + s.clientHeight) return;
      const most = Math.max(0, s.height - s.clientHeight);
      const l = cm.lineAtHeight(Math.max(0, b.top - s.clientHeight / 2), 'local');
      cm.scrollTo(null, Math.min(most, cm.heightAtLine(l, 'local')));
    },
    // His cursor goes to where Python stopped.
    goTo(n, col = 0) {
      cm.focus();
      cm.setCursor({ line: n - 1, ch: col ?? 0 });
    },
    // Another text comes in from outside. It is an edit like any other, so Undo brings back what stood here.
    set(text) { locks.forEach((m) => m.clear()); cm.replaceRange(text, { line: 0, ch: 0 }, { line: cm.lineCount(), ch: 0 }, 'outside'); lock(); },
    // After letters or widths have changed: measure again, and lay the marks where the lines are now.
    measure() { cm.refresh(); findWraps(); beside(); tall(); },
    destroy() { render(null, layer); host.textContent = ''; },
  };
}

// api: a ref that gets the editor. The rest is createEditor's. moment: { fates, chips, error, loop, at, ended, look } (see draw above).
export function ProgramText({ api, value, label, onChange, moment, readonly, spaces, locked, mode }) {
  const host = useRef();
  const told = useRef(onChange);
  told.current = onChange;
  useLayoutEffect(() => {
    const ed = createEditor(host.current, { value, label, readonly, spaces, locked, mode, onChange: (...a) => told.current(...a) });
    api.current = ed;
    const sized = new ResizeObserver(() => ed.measure());
    sized.observe(host.current);
    return () => { sized.disconnect(); ed.destroy(); api.current = null; };
  }, []);
  useLayoutEffect(() => { api.current?.draw(moment); }, [moment]);
  useEffect(() => { document.fonts?.ready.then(() => api.current?.measure()); }, []);
  return html`<div class="d-editor" ref=${host} data-testid="desk-editor"></div>`;
}
