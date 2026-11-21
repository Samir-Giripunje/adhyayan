import { html, useEffect, useState, useRef, Icon, cx } from '../lib.js';
import { Chip } from './kit.js';
import { WIDGETS } from '../widgets.js';
import { evalPredicate } from '../core/predicate.js';
import { useStore } from '../store.js';
import { ItemCard, KIND_LABEL } from './items.js';
import { registered } from '../core/items.js';
import { setCtx } from './tutor.js';

export function pickByKind(items, profiles) {
  const all = Object.values(items).flat().filter((x) => x.seal === 'public').sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return Object.keys(profiles.kinds).map((kind) => ({ kind, item: all.find((x) => x.kind === kind && x.use === 'set') || all.find((x) => x.kind === kind) || null }));
}

export function KindsPage() {
  const { content } = useStore();
  useEffect(() => setCtx({ topic: null, layer: null, beat: null, beatTitle: '', section: 'Item kinds', selection: '' }), []);
  const profiles = content.courses.profiles;
  const picks = pickByKind(content.courses.atlas.items, profiles);
  const have = picks.filter((p) => p.item).length;
  const alien = { id: 'demo/unregistered-1', kind: 'hologram', level: 1, prompt_md: 'An item whose kind has no registered renderer.', hints: ['', ''] };
  return html`<div class="page kinds-page">
    <header class="page-head"><div class="kicker">Format axis · Appendix F.1</div><h1 class="display">Item kinds and renderers</h1>
      <p class="lede">${have} of ${picks.length} kinds have a stocked public item. Each card below is a real item from the atlas, drawn by one of the 8 renderers and graded by its kind's rule.</p></header>
    <ol class="kind-gallery">${picks.map(({ kind, item }) => html`<li class="kind-slot" data-kind-slot=${kind}>
      <div class="kind-meta"><b>${KIND_LABEL[kind]}</b><${Chip} class="mono">${kind}</${Chip}><${Chip}>${profiles.kinds[kind].class} · ${profiles.kinds[kind].renderer}</${Chip}><${Chip}>graded by ${profiles.kinds[kind].match}</${Chip}>${item && html`<a class="small" href=${`#/c/${courseFor(content, item.topic)}/t/${item.topic}`}>${item.topic}</a>`}</div>
      ${item ? html`<${ItemCard} item=${item} profiles=${profiles} />` : html`<p class="small muted">No stocked item of this kind yet.</p>`}</li>`)}
      <li class="kind-slot" data-kind-slot="unregistered"><div class="kind-meta"><b>Unregistered kind</b><${Chip} class="mono">hologram</${Chip}><${Chip} class="warn">${registered('hologram', profiles) ? 'registered' : 'no renderer'}</${Chip}></div>
        <${ItemCard} item=${alien} profiles=${profiles} /><p class="small muted">Gate G0 (lint L23) rejects such an item before it is stocked; the renderer refuses it too.</p></li></ol>
    ${content.courses.visualSamples && html`<header class="page-head vis-head"><div class="kicker">Spec §5.3 · generic, data-driven</div><h2 class="display">Generic visuals</h2>
      <p class="small muted">The ten kinds generated lessons use. Each task is a predicate over the widget's state, false at the start and reachable by one deliberate input (G6). Demo only: no XP.</p></header>
      <div class="vis-gallery">${Object.entries(content.courses.visualSamples.samples).map(([kind, s]) => html`<${DemoVisual} key=${kind} kind=${kind} sample=${s} />`)}</div>`}
  </div>`;
}

function DemoVisual({ kind, sample }) {
  const W = WIDGETS[kind];
  const [done, setDone] = useState(false);
  const [atStart, setAtStart] = useState(null);
  const onState = (vars, user) => {
    if (!user) { if (atStart == null) setAtStart(evalPredicate(sample.task.when, vars)); return; }
    if (evalPredicate(sample.task.when, vars)) setDone(true);
  };
  return html`<figure class="visual demo-visual" data-visual-kind=${kind} data-true-at-start=${String(!!atStart)}><div class="visual-head"><span class="visual-kicker"><${Icon} name="spark" size=${13} /> ${kind}</span></div>
    <div class="visual-stage">${W ? html`<${W.Component} params=${sample.params} onState=${onState} />` : html`<p class="bad-text">not registered</p>`}</div>
    <ol class="vtasks"><li class=${cx(done ? 'done' : 'current')}><span class="vt-mark">${done ? html`<${Icon} name="check" size=${13} />` : 1}</span><div class="vt-prompt">${sample.task.prompt}</div></li></ol></figure>`;
}

function courseFor(content, topic) {
  return Object.values(content.courses.courses).find((c) => c.course.placements[topic])?.course.id;
}
