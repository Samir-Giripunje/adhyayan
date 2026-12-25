// The chart of a run, under the sentence of the result and over what was printed (app/core/run-chart.js). The run before
// stays behind it, faint, so that what a change did is seen. It is drawn as the lessons' given charts are
// (app/views/diagram.js ChartSvg, with their colours: the wrapper is a `.d-drawing`).
import { html, useState, useEffect, useLayoutEffect, useMemo, useRef, cx } from '../../lib.js';
import { layoutDiagram } from '../../core/diagram-layout.js';
import { drawn, sameRun } from '../../core/run-chart.js';
import { ChartSvg, measure, useFonts } from '../diagram.js';

const STILL = { lit: new Set(), past: new Set(), veil: new Set(), stepOf: () => null, hover: () => {} };
const heightNow = () => (innerHeight < 860 ? 148 : 188);

// Its width is the room it stands in; its height follows the window's, never the data, so the place kept for it before it
// comes is the place it takes.
function useRoom() {
  const box = useRef();
  const [room, setRoom] = useState({ w: 0, h: heightNow() });
  useLayoutEffect(() => {
    const look = () => setRoom((r) => {
      const next = { w: Math.floor(box.current?.clientWidth || 0), h: heightNow() };
      return next.w === r.w && next.h === r.h ? r : next;
    });
    look();
    const sized = new ResizeObserver(look);
    sized.observe(box.current);
    window.addEventListener('resize', look);
    return () => { sized.disconnect(); window.removeEventListener('resize', look); };
  }, []);
  return [box, room];
}

// entry: { chart, before } of this run (core/run-chart.js remember), null while it runs · waiting: the chart to stand
// there, faint, while the next one is on its way.
export function RunChart({ entry, waiting = null }) {
  const chart = entry?.chart || null;
  const before = entry?.before || null;
  // its lines draw themselves once, when it arrives: not again when he comes back from another tab
  const arrives = useMemo(() => !!entry && !entry.seen, [entry]);
  useEffect(() => { if (entry) entry.seen = true; }, [entry]);
  const [box, room] = useRoom();
  const fonts = useFonts();
  const shown = chart || waiting;
  const spec = useMemo(() => shown && drawn(shown), [shown]);
  const ghost = useMemo(() => (chart && before ? drawn(before).series.filter((s) => chart.series.some((q) => q.label === s.label)) : []), [chart, before]);
  const L = useMemo(() => (spec && room.w > 0 ? layoutDiagram({ kind: 'chart', spec }, { width: room.w, height: room.h, ghost, measure: fonts ? measure : undefined }) : null), [spec, ghost, room.w, room.h, fonts]);
  const same = !!chart && sameRun(chart, before);
  // lines carry their names at their ends (ChartSvg), so a key for them is wanted only where those are left out
  const legend = spec && spec.series.length > 1 && (spec.type === 'bar' || room.w < 480);
  const alt = !chart ? '' : !before ? chart.alt : same ? `${chart.alt} It is the same as the run before.` : `${chart.alt} The run before, drawn faintly behind it: ${before.alt}`;
  return html`<figure class="d-runchart d-drawing" data-testid="desk-run-chart" data-waiting=${chart ? undefined : ''} data-before=${before ? '' : undefined} data-arrives=${arrives ? '' : undefined}>
    <figcaption>
      <strong>${shown?.title || (shown ? shown.y.label : 'A chart of this run')}</strong>
      ${legend && html`<span class="d-runchart-key" data-type=${spec.type} aria-hidden="true">${spec.series.map((s, k) => html`<span><i class=${`dg-sw s-${k % 4}`}></i>${s.label}</span>`)}</span>`}
      ${chart && before && html`<span class="d-runchart-key" aria-hidden="true">${same ? html`<span>the same as the run before</span>` : html`<span><i class="d-sw-now"></i>this run</span><span><i class="d-sw-before"></i>the run before</span>`}</span>`}
      ${waiting && !chart && html`<span class="d-runchart-key"><span>the run before</span></span>`}
    </figcaption>
    <div class="d-runchart-room" ref=${box} style=${`height:${room.h}px`}>
      ${L ? html`<svg class=${cx('dg-svg', 'dg-chart')} viewBox=${`0 0 ${L.width} ${L.height}`} width=${L.width} height=${L.height} role="img" aria-label=${chart ? alt : 'The chart of the run before'}>
        <${ChartSvg} L=${L} ctx=${STILL} spec=${spec} />
      </svg>` : !shown && html`<p class="d-soft">It comes when the run ends.</p>`}
    </div>
    ${chart && html`<details class="d-in-words"><summary>In words</summary><p>${alt}</p></details>`}
  </figure>`;
}
