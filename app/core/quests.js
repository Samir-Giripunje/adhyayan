import { dueKcs, proofAvailability, LAYERS, LAYER_META, sectionProgress, dayIndex } from './rules.js';

export function todayQuests(derived, content, t, day) {
  const out = [];
  const topic = content.topics[content.primary];
  const sheet = derived.dpp[day];
  const due = dueKcs(derived, t).length;
  if (!sheet?.submitted) out.push({ icon: 'sheet', title: "Clear today's DPP", why: due ? `${due} knowledge component${due > 1 ? 's are' : ' is'} due for review, mixed with today's topic` : 'Mixed practice on what you studied most recently, warm-up to challenge', href: '#/dpp', cta: sheet ? 'Continue sheet' : 'Open sheet' });
  const proof = proofAvailability(derived, topic.id, t);
  if (proof.open) out.push({ icon: 'shield', title: proof.set === 1 ? 'Take the proof check' : 'Take the retained check', why: proof.reason, href: `#/proof/${topic.id}/${proof.set}`, cta: 'Start check', hot: true });
  const redeem = (topic.hands_on?.exercises || []).find((e) => { const s = derived.ex[e.id]; return s && (s.status === 'assisted' || s.status === 'revealed-passed') && dayIndex(t) - dayIndex(s.passT) >= 2; });
  if (redeem) out.push({ icon: 'undo', title: `Redeem “${redeem.title}”`, why: 'You passed it with help 2+ days ago. Solve it alone now to earn the deferred XP.', href: `#/t/${topic.id}/hands-on`, cta: 'Redo it' });
  const nextLayer = LAYERS.find((l) => !sectionProgress(derived, topic, l)?.cleared);
  if (nextLayer) {
    const L = topic.layers[nextLayer];
    const seen = derived.seen[topic.id] || new Set();
    const nb = L?.beats.find((b) => !seen.has(b.id));
    out.push({ icon: 'layers', title: `${LAYER_META[nextLayer].name}${nb ? `: ${nb.title}` : ''}`, why: `Next layer up the stack for ${topic.title}`, href: `#/t/${topic.id}/${nextLayer}`, cta: 'Continue' });
  }
  const open = derived.doubts.filter((d) => d.status === 'open');
  if (open.length) out.push({ icon: 'doubt', title: `Resolve a doubt: “${(open[0].text || 'highlighted text').slice(0, 48)}”`, why: 'Open doubts become bridges, and a bridge that holds becomes a review item', href: '#/notebook/doubts', cta: 'Open' });
  return out.slice(0, 3);
}
