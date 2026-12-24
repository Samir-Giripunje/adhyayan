// The numbered steps among the words and the parts of the picture beside them belong together: pointing at the one lights
// the other, both ways, and a picture he walks through lights its step in the text.
import { useState, useEffect, useMemo } from '../../lib.js';
import { stepTargets, stepOfKey } from '../../core/diagram.js';

// step: the step the picture stands at, if he walks through it. → what the drawing (diagram.js Body) wants
export function useLinked(block, box, { step = null, shown = true } = {}) {
  const targets = useMemo(() => stepTargets(block), [block]);
  const [text, setText] = useState(null);
  const [key, setKey] = useState(null);
  const from = key ? stepOfKey(block, key) : null;
  const lit = shown ? text ?? from ?? step : null;
  const items = () => [...(box.current?.closest('.d-page')?.querySelector('.d-read .md ol')?.children || [])].filter((x) => x.tagName === 'LI');
  useEffect(() => {
    if (!targets.size || !shown) return undefined;
    const list = items();
    if (!list.length) return undefined;
    list.forEach((li, i) => { if (targets.has(i + 1)) { li.dataset.step = String(i + 1); li.tabIndex = 0; } });
    const ol = list[0].parentElement;
    const at = (e) => { const li = e.target.closest?.('li[data-step]'); return li && ol.contains(li) ? li : null; };
    const over = (e) => { const li = at(e); if (li) setText(+li.dataset.step); };
    const out = (e) => { const li = at(e); if (li && !li.contains(e.relatedTarget)) setText(null); };
    const on = [['mouseover', over], ['focusin', over], ['mouseout', out], ['focusout', out]];
    on.forEach(([n, f]) => ol.addEventListener(n, f));
    return () => { on.forEach(([n, f]) => ol.removeEventListener(n, f)); list.forEach((li) => { delete li.dataset.step; delete li.dataset.lit; li.removeAttribute('tabindex'); }); };
  }, [targets, shown]);
  useEffect(() => { if (targets.size) for (const li of items()) li.toggleAttribute('data-lit', li.dataset.step != null && +li.dataset.step === lit); }, [lit, targets]);
  return { hotKeys: text != null ? targets.get(text) || [] : from != null ? targets.get(from) || [] : [], onHover: targets.size ? setKey : undefined };
}
