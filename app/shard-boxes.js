// The shard-boxes widget (app/core/shards.js): boxes side by side, chips in them, a switch between named rules under
// which the chips slide to their new boxes, and questions that light their chips and draw a line from the program to
// every box it has to ask. A chip's colour says where it stood under the first rule, so that what stays together and
// what is scattered show without reading a number. It states no rule. Motion is switched off for those who ask for it
// by the two kill switches in app/css/base.css.
import { html, useState, useEffect, useRef, useMemo, cx } from './lib.js';
import { shardParams, shardState, shardVars, shardLayout, ruleOf, askKey, askedWords, placedWords, counted, boxName } from './core/shards.js';
import { Button } from './views/kit.js';
import { useOpens, Why } from './opens.js';

export function ShardBoxes({ params = {}, onState, narrow }) {
  const [P, wrong] = useMemo(() => { try { return [shardParams(params), null]; } catch (e) { return [null, e.message]; } }, [params]);
  if (!P) return html`<p class="small warn-text">These boxes cannot be drawn (${wrong}).</p>`;
  return html`<${ShardBody} P=${P} onState=${onState} narrow=${narrow} />`;
}

function ShardBody({ P, onState, narrow }) {
  const start = () => ({ rule: P.rules[0].id, ask: null, log: {}, seen: [P.rules[0].id] });
  const [s, setS] = useState(start);
  const touched = useRef(false), first = useRef(true);
  const gate = useOpens();
  const woke = (x) => (gate.woke(x) ? '' : undefined);
  const tried = s.ask ? (s.log[askKey(s.ask)] || []).length : 0;
  const vars = shardVars(P, s.rule, s.ask, tried, s.seen.length);
  useEffect(() => { onState?.(vars, touched.current && !first.current); first.current = false; }, [s.rule, askKey(s.ask), tried, s.seen.length]);
  const go = (change) => {
    touched.current = true;
    setS((was) => {
      const next = { ...was, ...change };
      const key = askKey(next.ask), had = next.log[key] || [];
      return { ...next, seen: was.seen.includes(next.rule) ? was.seen : [...was.seen, next.rule], log: key && !had.includes(next.rule) ? { ...next.log, [key]: [...had, next.rule] } : next.log };
    });
  };
  const reset = () => { touched.current = true; setS(start()); };

  const L = useMemo(() => shardLayout(P, narrow), [P, narrow]);
  const places = useMemo(() => Object.fromEntries(P.rules.map((r) => [r.id, L.at(r.id)])), [P, L]);
  const st = shardState(P, s.rule, s.ask);
  const rule = ruleOf(P, s.rule);
  const from = Object.fromEntries(P.boxes.map((b, i) => [b.id, i]));
  const asked = new Set(st.asked);
  const lit = new Set(st.lit);
  const moved = new Set(P.countMoves ? st.moved : []);
  const q = (c) => askKey(s.ask) === `c:${c}`;
  const press = (e, id) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); go({ ask: q(id) ? null : { c: id } }); } };
  const said = askedWords(P, s.rule, s.ask);
  const colours = `Each ${P.chipWord} keeps the colour of its place under “${P.rules[0].label}”.`;

  return html`<div class="gv gv-shards" data-testid="shard-boxes" data-rule=${rule.id} data-asking=${s.ask ? '' : undefined}>
    <div class="sb-rules" role="group" aria-label="Which rule places them">
      ${P.rules.map((r) => html`<button type="button" class="sb-rule" key=${r.id} data-testid="sb-rule" data-id=${r.id} aria-pressed=${r.id === rule.id} data-woke=${woke(r)} disabled=${gate.shut(r)} onClick=${() => go({ rule: r.id })}>${r.label}${gate.shut(r) && html`<${Why} why=${gate.why} />`}</button>`)}
    </div>
    <p class="sb-how">${rule.how}</p>
    ${P.questions.length > 0 && html`<div class="sb-questions" role="group" aria-label="Questions to ask"><span class="sb-ask-l">Ask for</span>
      ${P.questions.map((x) => html`<button type="button" class="sb-q" key=${x.id} data-testid="sb-question" data-id=${x.id} aria-pressed=${s.ask?.q === x.id} data-woke=${woke(x)} disabled=${gate.shut(x)} onClick=${() => go({ ask: s.ask?.q === x.id ? null : { q: x.id } })}>${x.label}${gate.shut(x) && html`<${Why} why=${gate.why} />`}</button>`)}
    </div>`}
    <svg class="sb-svg" viewBox=${`0 0 ${L.W} ${L.H}`} role="group" aria-label=${`${counted(P.chips.length, P.chipWord)} in ${counted(st.there.length, P.boxWord)}, placed ${rule.label.toLowerCase()}.`}>
      ${!narrow && html`<g class="sb-wires" aria-hidden="true">
        ${s.ask && L.boxes.filter((b) => asked.has(b.id)).map((b) => html`<path key=${`${s.rule}-${askKey(s.ask)}-${b.id}`} class="sb-wire" data-wire=${b.id} d=${`M${L.W / 2} 30C${L.W / 2} ${L.TOP - 16} ${b.mid} 34 ${b.mid} ${L.TOP}`} />`)}
        ${s.ask && html`<g class="sb-program"><rect x=${L.W / 2 - 66} y="2" width="132" height="28" rx="14" /><text x=${L.W / 2} y="16" text-anchor="middle" dominant-baseline="central">the program</text></g>`}
      </g>`}
      ${L.boxes.map((b) => {
    const here = st.there.some((x) => x.id === b.id);
    const over = here && P.limit && st.load[b.id] > P.limit;
    return html`<g key=${b.id} class="sb-box" data-testid="sb-box" data-box=${b.id} data-asked=${s.ask && asked.has(b.id) ? '' : undefined} data-off=${here ? undefined : ''} data-over=${over ? '' : undefined} aria-hidden="true">
          <rect x=${b.x + 1.5} y=${b.y} width=${b.w - 3} height=${b.h} rx="12" />
          <text class="sb-name" x=${b.mid} y=${b.y + 21} text-anchor="middle">${b.label}</text>
          <text class="sb-count" x=${b.mid} y=${b.y + b.h + 20} text-anchor="middle">${!here ? 'not there' : P.sized ? `${st.load[b.id].toLocaleString('en-US')}${over ? ' over' : ''}` : st.holds[b.id].length || 'empty'}</text>
        </g>`; })}
      ${P.chips.map((c, i) => {
    const p = places[rule.id][c.id];
    const two = c.note || (c.size == null ? '' : c.size.toLocaleString('en-US'));
    const label = `${P.chipWord} ${c.label}${c.note ? ` ${c.note}` : ''}, on ${boxName(P, rule.at[c.id])}`;
    return html`<g key=${c.id} class=${cx('sb-chip', `sb-c${from[P.rules[0].at[c.id]] % 8}`, lit.has(c.id) && 'is-lit', s.ask && !lit.has(c.id) && 'is-dim', moved.has(c.id) && 'is-moved', c.note && 'is-noted')}
          style=${`transform:translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px);transition-delay:${(i % 12) * 25}ms`} data-testid="sb-chip" data-chip=${c.id} data-box=${rule.at[c.id]} role="button" tabindex="0" aria-pressed=${q(c.id)} aria-label=${label} onClick=${() => go({ ask: q(c.id) ? null : { c: c.id } })} onKeyDown=${(e) => press(e, c.id)}>
          <rect class="sb-face" width=${L.cw} height=${L.ch} rx="7" />
          ${moved.has(c.id) && html`<rect class="sb-halo" x="-3" y="-3" width=${L.cw + 6} height=${L.ch + 6} rx="10" />`}
          <text class="sb-label" x=${L.cw / 2} y=${two ? 20 : L.ch / 2} text-anchor="middle" dominant-baseline=${two ? undefined : 'central'}>${c.label}</text>
          ${two && html`<text class="sb-note" x=${L.cw / 2} y=${L.ch - 9} text-anchor="middle">${two}</text>`}
        </g>`; })}
    </svg>
    <p class="sb-says" role="status" aria-live="polite" data-testid="sb-says">${said || html`<span class="sb-hint">${P.questions.length ? `Choose a question, or tap one ${P.chipWord}.` : `Tap one ${P.chipWord}.`}</span>`}</p>
    ${!narrow && html`<div class="sb-foot">
      <p class="sb-notes">${P.countMoves ? html`<b data-testid="sb-moved">${st.moved.length} of ${P.chips.length}</b> moved since “${P.rules[0].label}”. ` : ''}${P.limit ? `Limit of one ${P.boxWord}: ${P.limit.toLocaleString('en-US')}${P.unit ? ` ${P.unit}` : ''}. ` : P.sized && P.unit ? `Under each ${P.boxWord}: ${P.unit}. ` : ''}${colours}</p>
      <${Button} size="sm" variant="ghost" icon="undo" data-testid="sb-reset" disabled=${s.rule === P.rules[0].id && !s.ask} onClick=${reset}>Start again</${Button}>
    </div>`}
    <p class="sr-only" aria-live="polite" data-testid="sb-placed">${rule.label}. ${placedWords(P, rule.id)}</p>
  </div>`;
}
