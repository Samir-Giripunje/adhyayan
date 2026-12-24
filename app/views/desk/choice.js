// Words on a button, a row that moves, a gap's choices.
import { html, mdToHtml } from '../../lib.js';

// Text inside a choice (a button, a row that moves, a sort item): formatting only. Links and glossary terms become
// plain text, so there is never a control inside a control.
const plainCache = new Map();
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
  const out = t.innerHTML;
  plainCache.set(key, out);
  return out;
}
export const ChoiceMd = ({ src }) => html`<span class="md-inline fl-choice-md" dangerouslySetInnerHTML=${{ __html: choiceHtml(src) }}></span>`;
