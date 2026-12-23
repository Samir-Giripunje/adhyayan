// The frame of a lesson on the new page, with stand-in words and code, for the builder of the lesson page (developer
// mode only: #/dev/frame). Top bar, two panels with a seam that can be pulled, the foot with Back, the next key and
// Diya's place, and her light over the panels. Where she stands and which key is lit come from app/core/where.js.
// Nothing here names a colour or a font.
import { html, useState, useEffect, useRef, cx } from '../lib.js';
import { where, litKey } from '../core/where.js';
import { useLight, Ic, Defs, Diya, SunKey } from '../looks/house/common.js';
import { viewOf } from '../looks/index.js';
import { useStore } from '../store.js';

const LINES = ['print("Ticket time report")', 'print("Total minutes:")', 'print(450 + 510 + 390)'];

export function FramePage() {
  const { content, state: saved } = useStore();
  const course = content.courses.ids.find((c) => c === 'python');
  const Nook = viewOf('Nook', saved.settings);
  const root = useRef();
  const desk = useRef();
  const th = useLight();
  const [guess, setGuess] = useState(null);
  const [state, setState] = useState('ready'); // ready · running · done
  const [cut, setCut] = useState({ w: 42.5, h: 50 });
  const page = { running: state === 'running', done: state === 'done', guess: !guess && state === 'ready', ready: true };
  const spot = where(page), lit = litKey(page);
  useEffect(() => { if (state !== 'running') return undefined; const t = setTimeout(() => setState('done'), 1200); return () => clearTimeout(t); }, [state]);
  const run = () => setState(state === 'running' ? 'done' : 'running');
  const pull = (side) => (e) => {
    const el = e.currentTarget, box = (side === 'w' ? desk.current : desk.current.querySelector('.lk-right')).getBoundingClientRect();
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (m) => {
      const q = side === 'w' ? (m.clientX - box.left) / box.width : (m.clientY - box.top) / box.height;
      setCut((c) => ({ ...c, [side]: Math.max(side === 'w' ? 28 : 24, Math.min(side === 'w' ? 62 : 80, q * 100)) }));
    };
    el.onpointerup = () => { el.onpointermove = el.onpointerup = null; };
  };
  const keys = (side) => (e) => {
    const d = { ArrowLeft: -2, ArrowUp: -2, ArrowRight: 2, ArrowDown: 2 }[e.key];
    if (d) { e.preventDefault(); setCut((c) => ({ ...c, [side]: Math.max(28, Math.min(70, c[side] + d)) })); }
  };
  const perch = (at) => spot === at && html`<i class="lk-perch" data-perch></i>`;
  return html`<div class="fr-page" data-testid="frame" data-where=${spot} ref=${root}>
    <${Defs} />
    <div class="lk-bar fr-bar"><button type="button" class="lk-word"><${Ic} n="left" />The room</button><span class="lk-title">A lesson page, stand-in words</span><div class="lk-wicks fr-wicks" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map((i) => html`<i key=${i} class=${cx(i < 2 && 'on', i === 2 && 'here')}></i>`)}</div><span class="lk-push"></span><button type="button" class="lk-word">Ask Diya</button><${SunKey} /></div>
    <div class="lk-desk fr-desk" ref=${desk} style=${`--words:${cut.w}%`}>
      <section class="lk-panel lk-words"><i class="lk-rim"></i><div class="lk-face"><i class="lk-glow"></i>
        <div class="lk-scroll">
          <h1>A heading for the words</h1>
          <p>Words go here, on the left. The program stands on the right and nothing on either side moves.</p>
          <div class="lk-ask">${perch('ask')}<h2>A guess, before you run it</h2>${['It prints three lines', 'It prints an error'].map((t, i) => html`<button type="button" key=${t} class=${cx('lk-opt', guess === i && 'on')} aria-pressed=${guess === i} onClick=${() => { setGuess(i); setState('ready'); }}><i></i><span>${t}</span></button>`)}</div>
          <ol class="lk-steps"><li class=${cx(state === 'done' && 'on')}>Press Run, and compare.</li><li>Change one line.</li></ol>
        </div>
        <div class="lk-foot"><button type="button" class="lk-word"><${Ic} n="left" />Back</button>${perch('next')}<button type="button" class=${cx('lk-key', lit === 'next' && 'lit')} data-testid="next">Next <${Ic} n="right" /></button></div>
      </div></section>
      <div class="lk-seam v" role="separator" aria-orientation="vertical" aria-label="Move the seam" tabindex="0" onPointerDown=${pull('w')} onKeyDown=${keys('w')}></div>
      <div class="lk-right" style=${`--ed:${cut.h}%`}>
        <section class="lk-panel"><i class="lk-rim"></i><div class="lk-face"><i class="lk-glow"></i>
          <div class="lk-head lk-tabs" role="tablist"><button type="button" role="tab" aria-selected="true" class="lk-tab on">report.py <small>yours</small></button><button type="button" role="tab" aria-selected="false" class="lk-tab">try it <small>practice</small></button></div>
          <div class="lk-code">${LINES.map((l, i) => html`<div key=${i} class=${cx('lk-ln', state === 'done' && 'on', state === 'running' && i === 1 && 'now')}><span class="lk-no">${i + 1}</span><i class="lk-wk"></i><span class="lk-tx">${l}</span></div>`)}${perch('edit')}${perch('line')}</div>
          <div class="lk-runbar">${perch('run')}<button type="button" class=${cx('lk-key', state === 'running' && 'halt', lit === 'run' && 'lit')} data-testid="run" onClick=${run}>${state === 'running' ? 'Stop' : 'Run'}</button><span class="lk-saved"><${Ic} n="tick" />Saved</span></div>
        </div></section>
        <div class="lk-seam h" role="separator" aria-orientation="horizontal" aria-label="Move the seam" tabindex="0" onPointerDown=${pull('h')} onKeyDown=${keys('h')}></div>
        <section class="lk-panel"><i class="lk-rim"></i><div class="lk-face"><i class="lk-glow"></i>
          <div class="lk-head"><b>Result</b></div>
          <div class="lk-scroll fr-res">
            ${state === 'done' ? html`<div class="lk-verdict ok"><span class="lk-mk"><${Ic} n="tick" /></span><div><h2>It ran to the end</h2><p>Three lines, as expected.</p></div></div><div class="lk-paper">Ticket time report\nTotal minutes:\n1350</div>${course && html`<div class="fr-nook"><${Nook} courseId=${course} topicId="py-running-python" /></div>`}` : html`<p>${state === 'running' ? 'Running…' : 'Press Run to see what Python prints.'}</p>`}
          </div>
        </div></section>
      </div>
    </div>
    <${Diya} root=${root} deps=${[spot, th, cut.w, cut.h]} />
  </div>`;
}
