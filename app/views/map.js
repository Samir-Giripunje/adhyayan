import { html, useState, useEffect, Md, cx, Icon } from '../lib.js';
import { useStore } from '../store.js';
import { topicEvidence, EVIDENCE_LABEL, topicHealth, healthTier, LAYERS, LAYER_META, sectionProgress, kcHealth } from '../core/rules.js';
import { topicStats } from '../core/legacy.js';
import { Ring, Bar, Health, Modal } from './ui.js';
import { setCtx } from './tutor.js';
import { Button, IconButton } from './kit.js';

const EV_FRAC = { new: 0, learning: 0.25, practiced: 0.5, proven: 0.85, retained: 1 };

export function MapPage() {
  const { content, derived, now: t } = useStore();
  const [sel, setSel] = useState(null);
  const [swarm, setSwarm] = useState(null);
  useEffect(() => setCtx({ topic: null, layer: null, beat: null, beatTitle: '', section: 'Roadmap', selection: '' }), []);
  const rm = content.roadmap;
  const nodes = rm.sections.flatMap((s) => s.nodes);
  const core = nodes.filter((n) => n.tag === 'core');
  const proven = core.filter((n) => ['proven', 'retained'].includes(topicEvidence(derived, n.id))).length;
  const node = sel && nodes.find((n) => n.id === sel);
  return html`<div class="page map-page">
    <header class="map-head">
      <div><div class="kicker">Roadmap</div><h1 class="display">${rm.title}</h1><p class="small muted">${rm.source}</p></div>
      <div class="map-stats"><div><b>${proven}/${core.length}</b><span>core topics proven</span></div><div><b>${nodes.filter((n) => n.status !== 'planned').length}/${nodes.length}</b><span>topics with content</span></div></div>
    </header>
    <div class="legend">
      <span><i class="lg core"></i> core</span><span><i class="lg optional"></i> optional</span><span><i class="lg alternative"></i> alternative / pick one</span>
      <span class="sep"></span>
      <span><i class="lg-fill f0"></i> new</span><span><i class="lg-fill f1"></i> practiced</span><span><i class="lg-fill f2"></i> proven</span><span><i class="lg-fill f3"></i> retained</span><span><i class="lg-rust"></i> fading memory</span>
    </div>
    <div class="spine">
      ${rm.sections.map((s, si) => html`<section class="spine-sec">
        <div class="spine-label"><span>${si + 1}</span>${s.title}</div>
        ${s.nodes.map((n, ni) => {
          const t0 = content.topics[n.id];
          const ev = topicEvidence(derived, n.id);
          const h = t0 ? topicHealth(derived, t0, t) : null;
          const tier = healthTier(h);
          const left = n.subtopics.filter((_, i) => i % 2 === 0), right = n.subtopics.filter((_, i) => i % 2 === 1);
          const layersDone = t0?.layers ? LAYERS.filter((l) => sectionProgress(derived, t0, l)?.cleared).length : 0;
          return html`<div class=${cx('spine-row', ni % 2 && 'alt')}>
            <div class="subs left">${left.map((x) => html`<span class=${`sub t-${x.tag}`}>${x.title}</span>`)}</div>
            <button class=${cx('rnode', `t-${n.tag}`, `st-${n.status}`, `ev-${ev}`, (tier === 'fading' || tier === 'rusty') && `rust-${tier}`, sel === n.id && 'sel')} onClick=${() => setSel(n.id)}>
              <span class="rnode-fill" style=${`height:${EV_FRAC[ev] * 100}%`}></span>
              <span class="rnode-title">${n.title}</span>
              <span class="rnode-meta">${n.status === 'sample' ? html`<span class="badge sample sm">sample</span> ${layersDone}/6 layers` : n.status === 'stub' ? 'review bank only' : 'not generated'}</span>
              ${ev === 'retained' && html`<span class="rnode-ring"></span>`}
            </button>
            <div class="subs right">${right.map((x) => html`<span class=${`sub t-${x.tag}`}>${x.title}</span>`)}</div>
          </div>`;
        })}
      </section>`)}
    </div>
    ${node && html`<${Drawer} node=${node} onClose=${() => setSel(null)} onSwarm=${() => setSwarm(node)} />`}
    ${swarm && html`<${SwarmModal} node=${swarm} onClose=${() => setSwarm(null)} />`}
  </div>`;
}

function Drawer({ node, onClose, onSwarm }) {
  const { content, derived, now: t } = useStore();
  const topic = content.topics[node.id];
  const ev = topicEvidence(derived, node.id);
  const nodes = content.roadmap.sections.flatMap((s) => s.nodes);
  return html`<aside class="drawer" role="dialog" aria-label=${node.title}>
    <header><div><span class=${`tag t-${node.tag}`}>${node.tag}</span><h2>${node.title}</h2></div><${IconButton} icon="close" label="close" onClick=${onClose} /></header>
    ${node.requires?.length > 0 && html`<p class="small muted">Builds on: ${node.requires.map((r) => nodes.find((x) => x.id === r)?.title || r).join(', ')}. Prerequisites recommend; they never lock.</p>`}
    ${topic?.status === 'sample' ? html`
      <${Md} src=${topic.summary_md} />
      <div class="drawer-ev"><span class=${`badge ev-${ev}`}>${EVIDENCE_LABEL[ev]}</span><${Health} r=${topicHealth(derived, topic, t)} /></div>
      <h4>Layers</h4>
      <ul class="drawer-layers">${LAYERS.map((l) => { const p = sectionProgress(derived, topic, l); return html`<li><a href=${`#/t/${topic.id}/${l}`}><span class=${`dotl s-${l}`}></span>${LAYER_META[l].name}</a><${Bar} frac=${p?.frac} cls=${p?.cleared ? 'ok' : ''} /></li>`; })}</ul>
      <h4>Knowledge components</h4>
      <ul class="drawer-kcs">${topic.kcs.map((k) => html`<li><${Health} r=${kcHealth(derived, k.id, t)} label="" /><span>${k.statement}</span></li>`)}</ul>
      <div class="btn-row"><${Button} variant="primary" href=${`#/t/${topic.id}/basics`}>Open topic</${Button}><${Button} href="#/dpp">Today's DPP</${Button}></div>
    ` : topic?.status === 'stub' ? html`
      <${Md} src=${topic.summary_md} />
      <p>Stub: ${topic.dpp_bank.length} review items feed section C of the DPP as prerequisite refreshers. The rest of the topic hasn't been generated yet.</p>
      <${Button} onClick=${onSwarm}><${Icon} name="swarm" /> Fill the rest with the swarm</${Button}>
    ` : html`
      <p>Not generated yet. In the real product, one command sends the agent swarm to fill <code>topics/${node.id}.json</code> against <code>topic-schema.json</code>.</p>
      <div class="subs-list">${node.subtopics.map((s) => html`<span class=${`sub t-${s.tag}`}>${s.title}</span>`)}</div>
      <${Button} variant="primary" onClick=${onSwarm}><${Icon} name="swarm" /> Generate with the swarm</${Button}>
    `}
  </aside>`;
}

function SwarmModal({ node, onClose }) {
  const { content } = useStore();
  const st = topicStats(content.topics[content.primary]);
  const steps = [
    ['Planner', `drafts kcs[], misconceptions[] and the glossary for “${node.title}” from the roadmap node and its subtopics`],
    ['Layer writers ×3', 'fill basics → intermediate → advanced beats (prose, predict, worked examples, visuals, checks, checkpoint), each layer reading the one below'],
    ['Visual designer', 'writes visual blocks against the widget registry; unknown widgets ship as storyboards and queue a widget-building agent'],
    ['Exercise smith', 'writes the fading ladder; tools/check_topic.py proves every reference solution passes and every starter fails'],
    ['Interviewer', 'writes graded questions with rubrics, follow-ups that target missed points, and common wrong answers'],
    ['Field engineer', 'writes use cases, case studies with a decision point, failure modes and trade-offs, citing sources'],
    ['Drill master', 'writes the DPP bank and two sealed proof sets'],
    ['Verifier', 'checks every factual claim against a cited source and records it in provenance.verified_claims'],
    ['Validator', 'runs topic-schema.json + lint; merges only a valid file'],
  ];
  return html`<${Modal} title=${`Swarm: ${node.title}`} onClose=${onClose} wide>
    <p>The swarm isn't wired into this prototype. This is the contract it would follow (see <code>AUTHORING.md</code>):</p>
    <pre class="cmd">$ adhy swarm fill ai-engineer/${node.id} --schema topic-schema.json</pre>
    <ol class="swarm-steps">${steps.map(([who, what]) => html`<li><b>${who}</b><span>${what}</span></li>`)}</ol>
    <p class="small muted">For scale, the sample topic contains ${st.beats} beats, ${st.checks} checks, ${st.visuals} interactive visuals, ${st.exercises} exercises, ${st.interview} interview questions, ${st.cases} case studies, ${st.dpp} DPP items, ${st.proof} proof items and ${st.doubts} anticipated doubts.</p>
  </${Modal}>`;
}
