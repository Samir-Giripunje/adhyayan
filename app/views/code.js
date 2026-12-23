// Code that is only read: Python coloured by CodeMirror's runMode (quiet colours, --hl-* in css/tokens.css).
import { html, useLayoutEffect, useRef, cx } from '../lib.js';
import { showsWhitespace, LEADING_WS } from '../core/cell.js';

// Writes `code` into `el`: Python coloured (when runMode loaded), anything else literal. With `ws`
// (show_whitespace: true or line numbers from 1), each marked line's leading spaces go in a span.ws-lead the stylesheet
// dots, one dot per space; the text is still the code's own spaces, so a selection copies the code unchanged.
export function paintCode(el, code, lang, ws = null) {
  el.textContent = '';
  const tokens = [];
  if (window.CodeMirror?.runMode && lang === 'python') window.CodeMirror.runMode(code, 'python', (text, style) => tokens.push([text, style || null]));
  else tokens.push([code, null]);
  let line = 1, atStart = true, lead = null;
  const put = (text, style) => {
    if (!text) return;
    if (!style) { el.appendChild(document.createTextNode(text)); return; }
    const span = document.createElement('span');
    span.className = `cm-${style.trim().replace(/ +/g, ' cm-')}`;
    span.textContent = text;
    el.appendChild(span);
  };
  for (const [text, style] of tokens) {
    String(text).split('\n').forEach((part, k) => {
      if (k > 0) { el.appendChild(document.createTextNode('\n')); line++; atStart = true; lead = null; }
      let rest = part;
      if (atStart && ws && showsWhitespace(ws, line)) {
        const m = LEADING_WS.exec(rest)?.[0] || '';
        if (m) {
          if (!lead) { lead = document.createElement('span'); lead.className = 'ws-lead'; lead.dataset.n = '0'; el.appendChild(lead); }
          lead.textContent += m;
          lead.dataset.n = String(lead.textContent.length);
          rest = rest.slice(m.length);
        }
      }
      if (rest) atStart = false;
      put(rest, style);
    });
  }
}

// A plain <pre> of Python: a question's program, a cell's solution. Its content is set here only, never as a Preact child.
// lines typed into a terminal are not coloured as if they were Python
export const isCommands = (code) => /^\s*(\$ |python3? |pip3? |git |source |cd )/.test(String(code));

export function PyPre({ code, class: klass, ...rest }) {
  const ref = useRef();
  useLayoutEffect(() => { if (ref.current) paintCode(ref.current, code, isCommands(code) ? 'shell' : 'python'); }, [code]);
  return html`<pre class=${cx(klass, 'cm-s-read')} ...${rest}><code ref=${ref}></code></pre>`;
}
