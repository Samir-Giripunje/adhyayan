// Words on a button, a row that moves, a gap's choices.
import { html, mdToHtml } from '../../lib.js';

// Text inside a choice (a button, a row that moves, a sort item): formatting only. Links and glossary terms become
// plain text, so there is never a control inside a control.
const plainCache = new Map();
// Code in a choice breaks at its spaces. A piece with no space that is short enough to have a line to itself keeps none of
// the other places to break at (`breakable`, core/codehtml.js), so it goes to the next line whole and never as `zones.` / `txt`.
const WHOLE_PIECE = 36;
function spacesFirst(code) {
  let piece = '', breaks = [], dashed = [];
  const end = () => {
    if (piece.length <= WHOLE_PIECE) {
      for (const w of breaks) w.remove();
      for (const [node, part] of dashed) whole(node, part);
    }
    piece = ''; breaks = []; dashed = [];
  };
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeName === 'WBR') breaks.push(child);
      else if (child.nodeType !== Node.TEXT_NODE) walk(child);
      else for (const part of child.textContent.split(/(\s+)/)) { if (/^\s+$/.test(part)) end(); else { piece += part; if (/-./.test(part)) dashed.push([child, part]); } }
    }
  };
  walk(code);
  end();
}
// a hyphen is a place to break too: the word round it stays together
function whole(node, part) {
  const text = [...node.parentNode.childNodes].flatMap((n) => (n.nodeType === Node.TEXT_NODE ? [n] : [])).find((n) => n.textContent.includes(part) && !n.parentElement.classList.contains('fl-whole'));
  if (!text) return;
  const rest = text.splitText(text.textContent.indexOf(part));
  rest.splitText(part.length);
  const span = document.createElement('span');
  span.className = 'fl-whole';
  rest.replaceWith(span);
  span.append(rest);
}
function choiceHtml(src) {
  const key = String(src ?? '');
  if (plainCache.has(key)) return plainCache.get(key);
  const t = document.createElement('template');
  t.innerHTML = mdToHtml(key, true);
  for (const el of t.content.querySelectorAll('a, button, input, select, textarea, label, details, summary, [tabindex], [href]')) {
    const span = document.createElement('span');
    if (el.classList.contains('term')) span.className = 'term-text';
    span.append(...el.childNodes);
    el.replaceWith(span);
  }
  // a block of code as a choice is the code alone: no head with its language and Copy
  for (const bar of t.content.querySelectorAll('.code-block > .code-bar')) bar.remove();
  for (const code of t.content.querySelectorAll('code')) spacesFirst(code);
  const out = t.innerHTML;
  plainCache.set(key, out);
  return out;
}
export const ChoiceMd = ({ src }) => html`<span class="md-inline fl-choice-md" dangerouslySetInnerHTML=${{ __html: choiceHtml(src) }}></span>`;
