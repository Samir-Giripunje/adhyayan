// A plain house for any course that has no drawn one (one made by the learner, System Design): a floor for each stage,
// a window for each unit, lit as its lessons are done. Built from the story alone, so it can never fail to exist.
import { html } from '../../lib.js';

const share = (u) => (u.total ? (u.lit + u.half / 2) / u.total : 0);

export function Building({ story, onUnit, label }) {
  const floors = story.stages.filter((s) => s.units.length);
  const wide = Math.max(1, ...floors.map((s) => s.units.length));
  const W = Math.max(wide * 46 + 40, 220), H = floors.length * 46 + 46, floorH = 46;
  return html`<svg class="pb" viewBox=${`0 0 ${W} ${H + 8}`} role="group" aria-label=${label || `${story.title}: ${story.total} lessons, ${story.lit} done`}>
    <path class="pb-roof" d=${`M6 ${28}L${W / 2} 4L${W - 6} ${28}Z`} />
    <rect class="pb-wall" x="14" y="26" width=${W - 28} height=${H - 26} rx="3" />
    ${floors.map((s, i) => {
      const y = H - (i + 1) * floorH + 8, gap = (W - 28 - s.units.length * 30) / (s.units.length + 1);
      return s.units.map((u, j) => {
        const x = 14 + gap + j * (30 + gap), k = share(u);
        const state = k >= 1 ? 'on' : k > 0 ? 'half' : '';
        return html`<rect key=${u.id} class=${`pb-win ${state}`} data-unit=${u.id} x=${x} y=${y} width="30" height="30" rx="4" role=${onUnit ? 'button' : undefined} tabindex=${onUnit ? 0 : undefined}
          aria-label=${`Unit ${u.n}: ${u.title}, ${u.lit} of ${u.total} lessons done`} onClick=${() => onUnit?.(u)} onKeyDown=${(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onUnit?.(u); } }}><title>${`Unit ${u.n}: ${u.title} (${u.lit} of ${u.total})`}</title></rect>`;
      });
    })}
    <rect class="pb-ground" x="0" y=${H} width=${W} height="6" rx="3" />
  </svg>`;
}
