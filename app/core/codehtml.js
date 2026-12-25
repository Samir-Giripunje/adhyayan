// Code as HTML, the same for Preact (app/views/code.js) and for Markdown (app/lib.js). Nothing here touches the page:
// Python is coloured when CodeMirror's runMode is there, else it is literal text.
import { ensurePythonMode, PY_MODE } from './pymode.js';
import { showsWhitespace, LEADING_WS } from './cell.js';
import { PROMPT, lastLine, kindLabel, copyText, inlineKind } from './codekind.js';

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const span = (cls, text) => (text ? (cls ? `<span class="${cls}">${esc(text)}</span>` : esc(text)) : '');
// a plain name is ink: no span for it
const cls = (style) => (style && style !== 'variable' ? `cm-${style.trim().replace(/ +/g, ' cm-')}` : '');

// [text, style][] of Python; newlines are their own tokens
export function pyTokens(code, CM = globalThis.window?.CodeMirror) {
  if (!CM?.runMode || !ensurePythonMode(CM)) return [[String(code), null]];
  const out = [];
  CM.runMode(String(code), PY_MODE, (text, style) => out.push([text, style || null]));
  return out;
}
const pyHtml = (code, CM) => pyTokens(code, CM).map(([t, s]) => span(cls(s), t)).join('');
// one HTML string per line (a program shown with line numbers)
export function pyLines(code, CM) {
  const lines = [''];
  for (const [text, style] of pyTokens(code, CM)) String(text).split('\n').forEach((part, k) => { if (k) lines.push(''); lines[lines.length - 1] += span(cls(style), part); });
  return lines;
}

// show_whitespace: each marked line's leading spaces go in a span.ws-lead the stylesheet dots, one dot per space; the
// text is still the code's own spaces, so a selection copies the code unchanged.
function withWhitespace(lines, code, ws) {
  return lines.map((htmlLine, i) => {
    const m = showsWhitespace(ws, i + 1) ? LEADING_WS.exec(String(code).split('\n')[i] || '')?.[0] : '';
    if (!m) return htmlLine;
    let left = m.length, rest = htmlLine;
    // the leading spaces are plain text or the start of a token: take them off the front of the HTML
    while (left && rest.startsWith(' ')) { rest = rest.slice(1); left--; }
    if (left && rest.startsWith('\t')) { rest = rest.slice(left); left = 0; }
    return `<span class="ws-lead" data-n="${m.length}">${m}</span>${rest}`;
  });
}

const FILE_RULES = {
  js: [['cm-comment', /\/\/.*/y], ['cm-comment', /\/\*[\s\S]*?\*\//y], ['cm-string', /"(\\.|[^"\\\n])*"|'(\\.|[^'\\\n])*'|`(\\.|[^`\\])*`/y], ['cm-keyword', /\b(async|await|break|case|catch|class|const|continue|default|delete|else|export|extends|false|finally|for|from|function|if|import|in|instanceof|let|new|null|of|return|switch|this|throw|true|try|typeof|undefined|var|while|yield)\b/y], ['cm-number', /\b\d[\d_]*(\.\d+)?\b/y], ['cm-property', /(?<=\.)[A-Za-z_$][\w$]*/y]],
  // a request or a reply: the method or the status line, the header names, and a JSON body's own colours
  http: [['cm-keyword', /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/y], ['cm-keyword', /^HTTP\/[\d.]+( \d{3}[^\n]*)?/y], ['cm-property', /^[A-Za-z][A-Za-z0-9-]*(?=:( |$))/my], ['cm-def', /"(\\.|[^"\\\n])*"(?=\s*:)/y], ['cm-string', /"(\\.|[^"\\\n])*"/y], ['cm-comment', /^#[^\n]*/y]],
  json: [['cm-def', /"(\\.|[^"\\])*"(?=\s*:)/y], ['cm-string', /"(\\.|[^"\\])*"/y], ['cm-number', /-?\d+(\.\d+)?/y], ['cm-keyword', /\b(true|false|null)\b/y]],
  toml: [['cm-comment', /#.*/y], ['cm-def', /^\[[^\]\n]*\]/y], ['cm-property', /^[\w."-]+(?=\s*=)/y], ['cm-string', /"(\\.|[^"\\\n])*"|'[^'\n]*'/y], ['cm-number', /\b\d[\d_.]*\b/y], ['cm-keyword', /\b(true|false)\b/y]],
  sql: [['cm-comment', /--.*/y], ['cm-string', /'(''|[^'])*'/y], ['cm-keyword', /\b(select|from|where|insert|into|values|update|set|delete|create|table|index|order|group|by|and|or|not|null|join|on|as|limit|count|sum|primary|key|integer|text|real)\b/iy], ['cm-number', /\b\d+(\.\d+)?\b/y]],
  html: [['cm-comment', /<!--[\s\S]*?-->/y], ['cm-keyword', /<\/?[a-zA-Z][\w-]*|\/?>/y], ['cm-string', /"[^"]*"/y]],
};
FILE_RULES.ini = FILE_RULES.yaml = FILE_RULES.toml;
function ruled(code, rules) {
  let out = '', plain = '', at = 0;
  const lineStart = () => at === 0 || code[at - 1] === '\n';
  while (at < code.length) {
    let hit = null;
    for (const [name, re] of rules) {
      if (re.source.startsWith('^') && !lineStart()) continue;
      const sticky = new RegExp(re.source.replace(/^\^/, ''), re.flags);
      sticky.lastIndex = at;
      const m = sticky.exec(code);
      if (m) { hit = [name, m[0]]; break; }
    }
    if (hit) { out += esc(plain) + span(hit[0], hit[1]); plain = ''; at += hit[1].length; } else {
      const word = /^\w+/.exec(code.slice(at, at + 80))?.[0] || code[at];
      plain += word; at += word.length;
    }
  }
  return out + esc(plain);
}

// The inside of a box's <code>, by kind ({ kind, format }).
export function codeHtml(code, k, { ws = null, CM } = {}) {
  const text = String(code);
  switch (k?.kind) {
    case 'python': {
      if (!ws) return pyHtml(text, CM);
      return withWhitespace(pyLines(text, CM), text, ws).join('\n');
    }
    case 'shell':
    case 'session': {
      const py = k.kind === 'session' && /^>>>/m.test(text);
      return text.split('\n').map((line) => {
        const m = PROMPT.exec(line) || (py ? /^\.\.\.( |$)/.exec(line) : null);
        if (m) {
          const rest = line.slice(m[0].length);
          return span('cm-prompt', m[0]) + (py && /^(>>>|\.\.\.)/.test(m[0]) ? pyHtml(rest, CM) : span('cm-typed', rest));
        }
        if (k.kind === 'shell') return /^\s*(#|::)/.test(line) ? span('cm-comment', line) : span('cm-typed', line);
        return span('cm-said', line);
      }).join('\n');
    }
    case 'error': {
      const last = lastLine(text);
      const lines = text.split('\n');
      const at = lines.map((l) => l.trimEnd()).lastIndexOf(last);
      return lines.map((l, i) => (i === at ? `<b class="code-err-last">${esc(l)}</b>` : esc(l))).join('\n');
    }
    case 'file':
      // a table's first line is its column names
      if (k.format === 'csv') { const at = text.indexOf('\n'); return span('cm-property', at < 0 ? text : text.slice(0, at)) + esc(at < 0 ? '' : text.slice(at)); }
      return FILE_RULES[k.format] ? ruled(text, FILE_RULES[k.format]) : esc(text);
    default: return esc(text);
  }
}

// A whole box as HTML, for code inside Markdown (solutions, answers, questions). Its Copy button is answered by one
// listener on the page (app/views/code.js).
export function boxHtml(code, k, opts = {}) {
  const copy = copyText(code, k.kind) == null ? '' : '<button type="button" class="code-copy" data-code-copy>Copy</button>';
  return `<figure class="code-block in-md is-${k.kind}" data-kind="${k.kind}"><div class="code-bar"><span class="code-label">${esc(kindLabel(k, code))}</span><span class="code-actions">${copy}</span></div><pre class="cm-s-read" tabindex="0"><code>${codeHtml(code, k, opts)}</code></pre></figure>`;
}

// Code in a sentence: the text between the ticks, and the author's mark after them ('py' | 'text' | null).
// A long piece of code in a narrow place goes on in the next line after a space (that is the browser's own), a dot, a
// slash, a bracket or a comma; only a piece without any of these is cut (the sheets: overflow-wrap). html: painted or escaped code.
export const breakable = (html) => String(html).replace(/(<[^>]*>|&[a-z#0-9]+;)|([./(,\\])(?=[^\s<])/g, (m, whole) => (whole ? m : `${m}<wbr>`)).replace(/(\d\.)<wbr>(?=\d)/g, '$1');

export function inlineHtml(text, mark = null, CM) {
  const python = mark ? mark === 'py' : inlineKind(text).kind === 'python';
  return python ? { python, html: pyHtml(text, CM) } : { python, html: esc(text) };
}
