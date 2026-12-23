// Code and output, wherever it is shown: one component, CodeBox. Its kind (core/codekind.js) decides how it looks and
// what Copy gives; the HTML inside is core/codehtml.js, the same that Markdown uses.
import { html, useState, useRef, useLayoutEffect, Md, Icon, cx, useOverflowX } from '../lib.js';
import { Button } from './kit.js';
import { folds, foldSummary, saysOnlyOutput } from '../core/cell.js';
import { kindOf, kindLabel, copyText } from '../core/codekind.js';
import { codeHtml } from '../core/codehtml.js';
import { ensurePythonMode } from '../core/pymode.js';

ensurePythonMode(globalThis.window?.CodeMirror);

// Writes `code` into `el`. `kind`: a kind's name or { kind, format }. ws: show_whitespace.
export function paintCode(el, code, kind, ws = null) {
  el.innerHTML = codeHtml(code, typeof kind === 'string' ? { kind } : kind, { ws });
}

const copy = (text) => navigator.clipboard?.writeText(text);
// the Copy buttons of boxes made from Markdown (core/codehtml.js boxHtml)
globalThis.document?.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-code-copy]');
  if (!b) return;
  const box = b.closest('.code-block');
  const text = copyText(box.querySelector('pre code').textContent, box.dataset.kind);
  if (text == null) return;
  copy(text);
  b.textContent = 'Copied';
  setTimeout(() => { b.textContent = 'Copy'; }, 1200);
});

// What a question shows: Python, unless it plainly is something else (a traceback, a session, commands).
export function shownKind(code) {
  const k = kindOf({ lang: 'text', code });
  return k.sure && ['error', 'session', 'shell', 'printed'].includes(k.kind) ? k : kindOf({ lang: 'python', code });
}

/**
 * code, kind: { kind, format?, name? } (kindOf). caption: markdown. ws: show_whitespace.
 * bar: the label row (false: a bare box whose Copy floats over it). noCopy: never offer Copy.
 * block: the lesson block, for folding (collapsed + summary); open/onOpen/all as the lesson page keeps them.
 * preRef/preProps: the <pre> (tabindex, data-testid, a11y). children: given instead of the painted code.
 */
export function CodeBox({ code, kind: k, caption = null, ws = null, bar = true, noCopy = false, block = null, open: kept, onOpen, all = false, class: klass, preRef, preProps = {}, children }) {
  const ref = useRef();
  const own = useRef();
  const pre = preRef || own;
  const [copied, setCopied] = useState(false);
  const [local, setLocal] = useState(false);
  const foldable = !!block && folds(block);
  const open = !foldable || all || (onOpen ? kept === true : local);
  const setOpen = (v) => (onOpen ? onOpen(v) : setLocal(v));
  const painted = children == null;
  // The code element's content is set here only, never as a Preact child: a re-render (the block turning wide in a
  // narrow column) would put the plain text back after the highlighted lines and show the code twice.
  useLayoutEffect(() => { if (painted && ref.current) paintCode(ref.current, code, k, ws); }, [code, k.kind, k.format, JSON.stringify(ws ?? null), open, painted]);
  const wide = useOverflowX(pre, [code, open, children]);
  const label = kindLabel(k, code);
  const folded = foldable ? foldSummary(block) : null;
  const sum = folded && !block.summary ? { ...folded, label } : folded;
  const said = caption && !(k.kind === 'printed' && saysOnlyOutput(caption)) ? caption : null;
  const copies = !noCopy && copyText(code, k.kind) != null;
  const copyButton = copies && html`<${Button} variant="ghost" size="sm" class="code-copy" icon=${copied ? 'check' : 'copy'} aria-live="polite" onClick=${() => { copy(copyText(code, k.kind)); setCopied(true); setTimeout(() => setCopied(false), 1200); }}>${copied ? 'Copied' : 'Copy'}</${Button}>`;
  if (!open) {
    return html`<figure class="code-block is-folded" data-folded="">
      <button type="button" class="code-fold" aria-expanded="false" data-testid="code-open" onClick=${() => setOpen(true)}>
        <${Icon} name="chev" size=${14} /><span class="code-fold-label">${sum.label}</span><span class="code-fold-n"> · ${sum.count}</span><span class="code-fold-cta">Show</span>
      </button>
      ${said && html`<figcaption><${Md} src=${said} inline /></figcaption>`}
    </figure>`;
  }
  const more = wide && html`<span class="code-more" data-testid="code-more">Scroll for more <${Icon} name="arrow" size=${12} /></span>`;
  return html`<figure class=${cx('code-block', klass, ws && 'show-ws', foldable && 'is-open', `is-${k.kind}`, !bar && 'no-bar')} data-kind=${k.kind} data-wide=${wide ? '' : undefined}>
    ${bar ? html`<div class="code-bar"><span class="code-label">${sum ? html`<span class="code-fold-label">${sum.label}</span> · ${sum.count}` : label}${ws && html`<span class="code-ws-note" data-testid="code-ws-note"> · dots mark spaces</span>`}</span>${more}<span class="code-actions">${foldable && !all && html`<${Button} variant="ghost" size="sm" aria-expanded="true" data-testid="code-fold" onClick=${() => setOpen(false)}>Fold</${Button}>`}${copyButton}</span></div>`
      : copyButton && html`<span class="code-actions">${copyButton}</span>`}
    <pre class="cm-s-read" ref=${pre} tabindex=${wide ? '0' : undefined} ...${preProps}><code ref=${painted ? ref : undefined}>${children}</code></pre>
    ${said && html`<figcaption><${Md} src=${said} inline /></figcaption>`}
  </figure>`;
}

// A lesson's `code` block. `role` is its kind, read from where it stands (core/codekind.js blockKind).
export function CodeBlock({ block, role, ...rest }) {
  const k = role || kindOf(block);
  return html`<${CodeBox} code=${block.code} kind=${k} caption=${block.caption_md} ws=${block.show_whitespace || null} block=${block} ...${rest} />`;
}
