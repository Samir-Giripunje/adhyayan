// The living style guide (dev only: #/dev/kit with ?dev=1). Every design token (colours with their contrast ratios,
// the type scale, space, radius, elevation, motion, layers) and every kit component in each variant and state, in
// either theme. It is the reference for building screens: if a screen needs something that is not here, add it here
// first (app/css/tokens.css, app/css/components.css, app/views/kit.js).
import { html, useState, useEffect, useRef, cx, Icon } from '../lib.js';
import { Button, IconButton, Tag, Chip, Card, Field, Input, Textarea, Select, Segmented, Tabs, NavTabs, Progress, Segments, StateNode, STATE_WORDS, Meter, Toast, Tooltip, Modal, Drawer, Sheet, Menu, Switch, RadioCards, Popover, Skeleton, SkeletonText, Loading, EmptyState, useEnter, enterStyle } from './kit.js';
import { Tick } from './ui.js';
import { Ring, Diff, Health } from './ui.js';
import { Diya } from './diya.js';
import { UpdateCard } from './desktop.js';
import { DiagramCard, CompareCard } from './diagram.js';
import { TurnBlock, GuessCard, RecapCard, freshTurn } from './turns.js';
import { CodeCell } from './cell.js';
import { CELL_FIX, CELL_TESTS, CELL_RUN, CELL_TRACEBACK, CELL_TYPE_ERROR, CELL_AVERAGE, PICTURE } from '../core/demo-lesson.js';
import { answerOfTurn } from '../core/turn.js';
import { MEM_TABLE, MEM_GRID, MEM_DEFAULT, TRACEBACK, TRACEBACK_LINES, FAULTS, QUEUE, RING } from '../core/demo-pictures.js';
import { GENERIC } from '../visuals.js';
import { SCREENS, SYSTEMS_TTL, PLAN, MISS_THEN_HIT } from '../core/demo-screens.js';
import { SystemsBlock } from './systems.js';

const SWATCHES = [
  ['Surfaces', ['--bg-0', '--bg-1', '--bg-2', '--bg-3', '--line', '--line-2', '--line-strong']],
  ['Text', ['--text', '--text-2', '--text-3', '--link', '--accent-text']],
  ['Lamp (your move)', ['--accent', '--accent-hover', '--accent-edge', '--on-accent', '--focus']],
  ['States', ['--st-new', '--st-current', '--st-done', '--st-review', '--st-skipped']],
  ['Feedback', ['--success', '--warning', '--danger']],
  ['Course tints', ['--tint-0', '--tint-1', '--tint-2', '--tint-3', '--tint-4', '--tint-5']],
  ['Editor (dark in both themes)', ['--code-bg', '--code-panel', '--code-line', '--code-ink', '--code-comment', '--code-keyword', '--code-string', '--code-number', '--code-fn']],
];
// Text / UI pairs that must pass WCAG AA: 4.5 for text, 3 for large text and UI parts.
const PAIRS = [
  ['--text', '--bg-0', 4.5], ['--text', '--bg-2', 4.5], ['--text-2', '--bg-0', 4.5], ['--text-2', '--bg-2', 4.5], ['--text-3', '--bg-0', 4.5], ['--text-3', '--bg-2', 4.5], ['--text-3', '--bg-3', 4.5],
  ['--link', '--bg-0', 4.5], ['--link', '--bg-2', 4.5], ['--accent-text', '--bg-0', 4.5], ['--accent-text', '--bg-2', 4.5], ['--on-accent', '--accent', 4.5],
  ['--st-done', '--bg-2', 3], ['--st-review', '--bg-2', 3], ['--st-new', '--bg-2', 3], ['--warning', '--bg-2', 4.5], ['--danger', '--bg-2', 4.5], ['--success', '--bg-2', 4.5],
  ['--line-strong', '--bg-2', 3], ['--line-strong', '--bg-1', 3], ['--line-strong', '--bg-0', 3], ['--focus', '--bg-0', 3], ['--code-ink', '--code-bg', 4.5], ['--code-comment', '--code-bg', 4.5], ['--code-comment', '--code-panel', 4.5],
];
const TYPE = [['--fs-display', 'Scores'], ['--fs-5xl', 'Hero'], ['--fs-4xl', 'Lesson title'], ['--fs-3xl', 'Page title'], ['--fs-2xl', 'Section'], ['--fs-xl', 'Sub-section'], ['--fs-lg', 'Lesson prose · card title'], ['--fs-base', 'Body'], ['--fs-md', 'UI · buttons'], ['--fs-sm', 'Meta'], ['--fs-xs', 'Fine print'], ['--fs-2xs', 'Tags · caps']];
const SPACE = ['0_5', '1', '1_5', '2', '2_5', '3', '4', '5', '6', '8', '10', '12', '16', '20', '24'];
const RADII = ['--r-2xs', '--r-xs', '--r-sm', '--r-md', '--r-lg', '--r-pill'];
const SHADOWS = [['--e1', 'cards'], ['--e2', 'popovers, drawers'], ['--e3', 'modals'], ['--e-up', 'the step bar'], ['--glow-current', 'the current step'], ['--glow-node', 'the current map node'], ['--halo-accent', 'a selected mark'], ['--ring-accent', 'a picked chip']];
const DURS = [['--dur-1', 'hover, press'], ['--dur-2', 'drawers, menus, page changes'], ['--dur-3', '“step done”, a fill'], ['--dur-4', 'counting up'], ['--dur-stagger', 'between list items (8 at most)']];
const EASES = [['--ease-standard', 'most movement'], ['--ease-emphasized', 'entering overlays'], ['--ease-emphasized-exit', 'overlays leaving'], ['--ease-out', 'one-shot reveals'], ['--ease-in', 'leaving'], ['--ease-spring', 'a gentle overshoot']];
const LAYERS = ['--z-below', '--z-base', '--z-raised', '--z-sticky', '--z-topbar', '--z-popover', '--z-stepbar', '--z-fab', '--z-drawer', '--z-modal', '--z-moment', '--z-toast', '--z-tooltip'];

// colour maths for the contrast table (sRGB relative luminance, WCAG 2)
function rgbOf(token) {
  const probe = document.createElement('i');
  probe.style.color = `var(${token})`;
  document.body.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  const m = c.match(/[\d.]+/g) || ['0', '0', '0'];
  return m.slice(0, 3).map(Number);
}
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(rgbOf(a)), lum(rgbOf(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const cssVal = (t) => getComputedStyle(document.documentElement).getPropertyValue(t).trim();

function Section({ id, title, children, note }) {
  return html`<section class="sg-sec" id=${`sg-${id}`}><h2 class="sg-h">${title}</h2>${note && html`<p class="small muted sg-note">${note}</p>`}${children}</section>`;
}
const Row = ({ label, children }) => html`<div class="sg-row"><span class="sg-label">${label}</span><div class="sg-items">${children}</div></div>`;

function Tokens({ theme }) {
  const [, force] = useState(0);
  useEffect(() => { const t = setTimeout(() => force((n) => n + 1), 30); return () => clearTimeout(t); }, [theme]);
  return html`
    <${Section} id="colour" title="Colour" note="Lamplight. Marigold means “you are here / your move” and nothing else. States never rely on colour alone: each has a shape and words.">
      ${SWATCHES.map(([group, list]) => html`<h3 class="sg-sub">${group}</h3><div class="sg-swatches">${list.map((t) => html`<div class="sg-swatch"><span class="sg-chip" style=${`background:var(${t})`}></span><code>${t}</code><span class="small muted">${cssVal(t)}</span></div>`)}</div>`)}
      <h3 class="sg-sub">Contrast (WCAG AA)</h3>
      <table class="sg-table"><thead><tr><th>Text / part</th><th>On</th><th>Sample</th><th>Ratio</th><th>Needs</th></tr></thead><tbody>
        ${PAIRS.map(([fg, bg, need]) => { const r = ratio(fg, bg); return html`<tr><td><code>${fg}</code></td><td><code>${bg}</code></td><td><span class="sg-sample" style=${`color:var(${fg});background:var(${bg})`}>Aa 123</span></td><td class="tnum"><b class=${r >= need ? 'ok-text' : 'bad-text'}>${r.toFixed(2)}</b></td><td class="tnum">${need}${r >= need ? ' ✓' : ' ✗'}</td></tr>`; })}
      </tbody></table>
    </${Section}>
    <${Section} id="type" title="Type" note="Headings: Bricolage Grotesque. Body and UI: Figtree. Code, tags and counters: JetBrains Mono. Self-hosted, with metric-matched fallbacks. Numbers that change or line up use tabular figures (.tnum).">
      <div class="sg-type">${TYPE.map(([t, use]) => html`<div class="sg-type-row"><code>${t}</code><span class="small muted">${use} · ${cssVal(t)}</span><span class=${cx('sg-type-sample', /4xl|5xl|3xl|2xl|display/.test(t) && 'display')} style=${`font-size:var(${t});line-height:var(${t.replace('fs', 'lh')})`}>${/2xs/.test(t) ? 'LESSON · TRY IT · CODE' : 'How a cache decides what to forget'}</span></div>`)}</div>
      <div class="sg-fonts">
        <div><span class="kicker">Display</span><p class="display sg-big">Aa Bb 0123</p></div>
        <div><span class="kicker">Body</span><p class="sg-big" style="font-family:var(--sans)">Aa Bb 0123</p></div>
        <div><span class="kicker">Mono</span><p class="sg-big" style="font-family:var(--mono)">Aa {} =&gt; 0O 1lI</p></div>
        <div><span class="kicker">Tabular numbers</span><p class="sg-big tnum">1,240 · 12:05 · 86%</p></div>
      </div>
    </${Section}>
    <${Section} id="space" title="Space" note="A 4 px base, half steps below 12. Page gutter: 16 on a phone, 32 on a desktop.">
      <div class="sg-space">${SPACE.map((s) => html`<div class="sg-space-row"><code>--sp-${s}</code><span class="sg-bar" style=${`width:var(--sp-${s})`}></span><span class="small muted">${cssVal(`--sp-${s}`)}</span></div>`)}</div>
    </${Section}>
    <${Section} id="radius" title="Radius" note="6 tags · 10 buttons and inputs · 14 cards · 20 drawers and sheets · pills for chips and state nodes.">
      <div class="sg-swatches">${RADII.map((r) => html`<div class="sg-swatch"><span class="sg-radius" style=${`border-radius:var(${r})`}></span><code>${r}</code><span class="small muted">${cssVal(r)}</span></div>`)}</div>
    </${Section}>
    <${Section} id="elevation" title="Elevation and effects" note="Dark: layer colour plus a 1 px top highlight. Light: two soft shadows. Glow is for the current step only.">
      <div class="sg-elev">${SHADOWS.map(([s, use]) => html`<div class="sg-elev-box" style=${`box-shadow:var(${s})`}><code>${s}</code><span class="small muted">${use}</span></div>`)}</div>
    </${Section}>
    <${Section} id="motion" title="Motion" note="Off under reduced motion and in plain mode. Press a row to play it.">
      <${MotionDemos} />
    </${Section}>
    <${Section} id="layers" title="Layers (z-index)">
      <ol class="sg-layers">${LAYERS.map((z) => html`<li><code>${z}</code><span class="small muted tnum">${cssVal(z)}</span></li>`)}</ol>
    </${Section}>`;
}

function MotionDemos() {
  const [run, setRun] = useState(null);
  const play = (k) => { setRun(null); requestAnimationFrame(() => setRun(k)); };
  return html`<div class="sg-motion">
    ${DURS.map(([d, use]) => html`<button type="button" class="sg-motion-row" onClick=${() => play(d)}><code>${d}</code><span class="small muted">${use} · ${cssVal(d)}</span><span class="sg-track"><i class=${cx('sg-dot', run === d && 'go')} style=${`transition-duration:var(${d})`}></i></span></button>`)}
    ${EASES.map(([e, use]) => html`<button type="button" class="sg-motion-row" onClick=${() => play(e)}><code>${e}</code><span class="small muted">${use}</span><span class="sg-track"><i class=${cx('sg-dot', run === e && 'go')} style=${`transition-timing-function:var(${e});transition-duration:var(--dur-4)`}></i></span></button>`)}
    <div class="sg-row"><span class="sg-label">Step done</span><div class="sg-items"><${StepDone} /></div></div>
    <div class="sg-row"><span class="sg-label">List enter</span><div class="sg-items"><${EnterDemo} /></div></div>
    <div class="sg-row"><span class="sg-label">Answer</span><div class="sg-items"><${AnswerDemo} /></div></div>
    <div class="sg-row"><span class="sg-label">Progress fill</span><div class="sg-items"><${FillDemo} /></div></div>
    <p class="small muted sg-note">Page changes cross-fade with a 6 px rise in 200 ms (View Transitions, app/motion.js); a course or lesson title on both pages morphs into place. Never inside a test, check or practice run, and never under reduced motion or in plain mode.</p>
  </div>`;
}

function EnterDemo() {
  const [k, setK] = useState(0);
  return html`<${EnterList} key=${k} /><${Button} size="sm" variant="ghost" icon="undo" onClick=${() => setK(k + 1)}>Replay</${Button}>`;
}
function EnterList() {
  const on = useEnter();
  return html`<span class=${cx('sg-enter', on && 'enter-on')}>${[0, 1, 2, 3, 4, 5].map((i) => html`<span class="sg-enter-i enter-item" style=${enterStyle(i)}></span>`)}</span>`;
}
function AnswerDemo() {
  const [k, setK] = useState(0);
  return html`<span key=${k} class="sg-answer"><span class="q is-fresh is-right"><span class="opt right"><span class="opt-mark"><${Tick} /></span></span></span>
    <span class="q is-fresh is-wrong"><span class="verdict bad"><b>Not yet</b></span></span></span><${Button} size="sm" variant="ghost" icon="undo" onClick=${() => setK(k + 1)}>Replay</${Button}>`;
}
function FillDemo() {
  const [n, setN] = useState(2);
  return html`<${Segments} total=${6} done=${n} now=${n} label=${`Step ${n + 1} of 6`} class="sg-segs" /><${Button} size="sm" onClick=${() => setN((n + 1) % 7)}>Next step</${Button}>`;
}

function StepDone() {
  const [k, setK] = useState(0);
  return html`<span key=${k}><${StateNode} state="done" size=${22} fresh /></span><${Button} size="sm" variant="ghost" icon="undo" onClick=${() => setK(k + 1)}>Replay</${Button}>`;
}

// One example of every diagram kind (app/core/diagram.js): the author writes this data, the app draws it.
const DG_EXAMPLES = [
  { type: 'diagram', id: 'dg-kit-flow', kind: 'flow', title: 'Flow: steps along a path', alt: 'A request goes from a browser to a cache; on a miss the cache asks the server, and the answer comes back through the cache.', caption_md: 'Edges are in order: **Play steps** walks them. A node or edge tagged `step: n` lights up with step n of the lesson text.',
    spec: { nodes: [{ id: 'b', label: 'Browser', shape: 'pill' }, { id: 'c', label: 'Cache', sub: 'keeps 60 s' }, { id: 's', label: 'Server', sub: 'slow' }], edges: [{ from: 'b', to: 'c', label: 'request', step: 1 }, { from: 'c', to: 's', label: 'on a miss', step: 2 }, { from: 's', to: 'c', label: 'answer', step: 3 }] } },
  { type: 'diagram', id: 'dg-kit-arch', kind: 'architecture', title: 'Architecture: parts of a system', alt: 'Users reach a CDN and a load balancer, which spreads requests over three app servers. The servers read a cache and a database, and put jobs on a queue for a worker.', caption_md: 'Twelve part types, each with a line icon: user, client, server, lb, cache, db, queue, cdn, dns, service, store, external. Zones group parts by place.',
    spec: { nodes: [{ id: 'u', type: 'user', label: 'Users' }, { id: 'lb', type: 'lb', label: 'Load balancer' }, { id: 'app', type: 'server', label: 'App servers', count: 3 }, { id: 'cache', type: 'cache', label: 'Cache' }, { id: 'db', type: 'db', label: 'Database' }, { id: 'q', type: 'queue', label: 'Job queue' }],
      edges: [{ from: 'u', to: 'lb', label: 'HTTPS' }, { from: 'lb', to: 'app' }, { from: 'app', to: 'cache', label: 'read' }, { from: 'app', to: 'db', label: 'read, write' }, { from: 'app', to: 'q', label: 'enqueue', async: true }], zones: [{ label: 'Region A', nodes: ['app', 'cache', 'db', 'q'] }] } },
  { type: 'diagram', id: 'dg-kit-seq', kind: 'sequence', title: 'Sequence: messages over time', alt: 'A client asks a server for a page; the server reads the database, which replies; the server returns 200 OK. A note says the server caches the result. In a loop, the client polls for updates.',
    spec: { participants: [{ id: 'c', label: 'Client' }, { id: 's', label: 'Server' }, { id: 'd', label: 'Database' }], messages: [{ from: 'c', to: 's', label: 'GET /page' }, { from: 's', to: 'd', label: 'SELECT …' }, { from: 'd', to: 's', kind: 'reply', label: 'rows' }, { from: 's', kind: 'note', label: 'caches the result' }, { from: 's', to: 'c', kind: 'reply', label: '200 OK' }, { from: 'c', to: 's', kind: 'async', label: 'poll' }], frames: [{ kind: 'loop', label: 'every 30 s', from: 6, to: 6 }] } },
  { type: 'diagram', id: 'dg-kit-chart', kind: 'chart', title: 'Chart: numbers that change', alt: 'A line chart of response time against load. Response time stays near 20 ms up to 600 requests per second, then climbs to 180 ms at 1,000.', caption_md: 'Units on both axes are required. Small data only: up to 4 series of 24 points.',
    spec: { type: 'area', x: { label: 'Load', unit: 'requests/s', min: 0, max: 1000 }, y: { label: 'Response time', unit: 'ms', min: 0 }, series: [{ label: 'p50', points: [[0, 18], [200, 19], [400, 21], [600, 26], [800, 60], [1000, 180]] }], annotations: [{ x: 800, y: 60, label: 'queues start to build' }] } },
  { type: 'diagram', id: 'dg-kit-mem', kind: 'memory', title: 'Memory: Python program state', alt: 'After a = [1, 2], the name a points to a list. After b = a, b points to the same list. After b.append(3), the one list holds 1, 2, 3, seen through both names.',
    spec: { code: 'a = [1, 2]\nb = a\nb.append(3)', steps: [
      { line: 1, run: 'a = [1, 2]', label: 'a names a new list', frames: [{ name: 'global', vars: [{ name: 'a', ref: 'l' }] }], objects: [{ id: 'l', type: 'list', label: 'list', fields: [{ name: '0', value: '1' }, { name: '1', value: '2' }] }] },
      { line: 2, run: 'b = a', label: 'b names the same list: no copy', frames: [{ name: 'global', vars: [{ name: 'a', ref: 'l' }, { name: 'b', ref: 'l' }] }], objects: [{ id: 'l', type: 'list', label: 'list', fields: [{ name: '0', value: '1' }, { name: '1', value: '2' }] }] },
      { line: 3, run: 'b.append(3)', label: 'Changing it through b changes what a sees', frames: [{ name: 'global', vars: [{ name: 'a', ref: 'l' }, { name: 'b', ref: 'l' }] }], objects: [{ id: 'l', type: 'list', label: 'list', fields: [{ name: '0', value: '1' }, { name: '1', value: '2' }, { name: '2', value: '3' }] }], output: [] },
    ] } },
  { type: 'diagram', id: 'dg-kit-image', kind: 'image', title: 'Image: a real picture, rarely', alt: 'A drawing of three server racks with status lights.', caption_md: 'Local files only (`app/assets/` or `atlas/assets/`), with a credit and a licence. Never a link to another site.',
    spec: { src: 'app/assets/server-rack.svg', credit: 'Drawn for Adhyayan', licence: 'CC0', width: 480, height: 240 } },
];
// One turn of every form (app/core/turn.js), as a flow lesson would carry them.
const T = (id, form, prompt_md, spec, explain_md) => ({ type: 'turn', id: `tn-kit-${id}`, form, prompt_md, spec, ...(explain_md ? { explain_md } : {}) });
const TURNS = [
  ['pick · list', T('list', 'pick', 'A cache answers 90 reads out of 100. What is its hit ratio?', { options: [
    { id: 'a', md: '90%', correct: true, why_md: 'Hits over all reads: 90 ÷ 100.' }, { id: 'b', md: '10%', why_md: 'That is the miss ratio: the reads it passes on.' }, { id: 'c', md: '9 to 1', why_md: 'That compares hits with misses, not with all reads.' }] })],
  ['pick · chips', T('chips', 'pick', 'Tap every read that misses.', { multi: true, layout: 'chips', options: [
    { id: 'a', md: 'A', correct: true }, { id: 'b', md: 'B', correct: true }, { id: 'c', md: 'A' }, { id: 'd', md: 'C', correct: true }, { id: 'e', md: 'B' }, { id: 'f', md: 'A' }] }, 'The first read of each key misses; every later one hits.')],
  ['number', T('number', 'number', 'How many reads a second reach the database at a 95% hit ratio and 20,000 reads a second?', { min: 0, max: 4000, step: 100, unit: 'reads/s', start: 2000, answer: 1000 }, '5% of 20,000 is 1,000.')],
  ['order', T('order', 'order', 'Put a cache miss in order.', { items: [{ id: 'a', md: 'The app asks the cache' }, { id: 'b', md: 'The cache has no copy' }, { id: 'c', md: 'The app reads the database' }, { id: 'd', md: 'The app stores a copy' }] }, 'Ask, miss, read the source, keep a copy for next time.')],
  ['sort', T('sort', 'sort', 'Which reads touch the database?', { buckets: [{ id: 'h', label: 'Hit' }, { id: 'm', label: 'Miss' }], items: [
    { id: 'a', md: 'The first read of a key', bucket: 'm' }, { id: 'b', md: 'A key read a second ago', bucket: 'h', why_md: 'Its copy is still in the cache.' }, { id: 'c', md: 'A key after it expired', bucket: 'm' }, { id: 'd', md: 'A popular key, warm cache', bucket: 'h' }] })],
  ['fill · menu', T('fill', 'fill', 'Finish it.', { text: 'Going from 90% to 99% cuts database reads by a factor of {{1}}.', blanks: [{ id: '1', options: ['1.1', '9', '10'], answer: '10' }] }, '2,000 ÷ 200 = 10.')],
  ['fill · code', T('fillcode', 'fill', 'Complete the hit ratio.', { code: true, text: 'ratio = hits / ({{1}} + {{2}})', blanks: [{ id: '1', answer: 'hits' }, { id: '2', answer: 'misses' }] }, 'All reads: the hits and the misses.')],
  ['output · choices', T('out', 'output', 'What does this print?', { lang: 'python', code: 'hits, misses = 9, 1\nprint(hits / (hits + misses))', answer: '0.9', options: ['0.9', '90', '9'] }, 'Python divides to a float: 9 ÷ 10 = 0.9.')],
  ['output · typed', T('outtext', 'output', 'What does this print?', { lang: 'python', code: 'cache = {}\nfor k in "ABA":\n    print(k in cache)\n    cache[k] = 1', answer: 'False\nFalse\nTrue' }, 'A and B are new; the second A finds its copy.')],
];
const GUESS = T('guess', 'number', 'What is the average time of a read?', { min: 0.5, max: 10.5, step: 0.1, unit: 'ms', start: 5, answer: 1.5, tolerance: 0.3 }, 'Nine reads take 0.5 ms and one takes 10.5 ms: 15 ms over 10 reads, 1.5 ms each.');
const RECAP = { type: 'remember', ask: 'Why is the average read so close to the fast number?', points: ['A hit is answered from memory. A miss pays for the cache and the database.', 'Hit ratio = hits ÷ (hits + misses), over a window of reads.'], pitfall: '90% to 99% looks small. The database sees ten times fewer reads.', formula: 'hit ratio = hits ÷ (hits + misses)' };

function FlowKit() {
  const [g1, setG1] = useState(null);
  const [g2, setG2] = useState({ v: 3, s: 'locked' });
  const [shown, setShown] = useState(false);
  const chips = TURNS[1][1];
  return html`
    <h3 class="sg-sub">The guess (idle · locked in)</h3>
    <div class="sg-flow-grid"><${GuessCard} block=${GUESS} rec=${g1} onChange=${setG1} lead /><${GuessCard} block=${GUESS} rec=${g2} onChange=${setG2} /></div>
    <h3 class="sg-sub">Turns, one of every form</h3>
    <div class="sg-flow-grid">${TURNS.map(([label, b]) => html`<div class="sg-flow-item"><span class="sg-label">${label}</span><${TurnBlock} key=${b.id} block=${b} /></div>`)}</div>
    <h3 class="sg-sub">Turn states (wrong · right · shown)</h3>
    <div class="sg-flow-grid">
      <div class="sg-flow-item"><span class="sg-label">wrong</span><${TurnBlock} block=${chips} initial=${{ v: ['a', 'c'], s: 'wrong', n: 2 }} /></div>
      <div class="sg-flow-item"><span class="sg-label">right</span><${TurnBlock} block=${TURNS[0][1]} initial=${{ v: 'a', s: 'right', n: 0 }} /></div>
      <div class="sg-flow-item"><span class="sg-label">shown</span><${TurnBlock} block=${TURNS[3][1]} initial=${{ ...freshTurn(TURNS[3][1]), v: ['a', 'b', 'c', 'd'], s: 'shown', n: 2 }} /></div>
      ${[['number', 2], ['order', 3], ['sort', 4], ['output', 7]].map(([label, i]) => html`<div class="sg-flow-item"><span class="sg-label">${label} · right</span><${TurnBlock} block=${TURNS[i][1]} initial=${{ v: answerOfTurn(TURNS[i][1]), s: 'right', n: 1 }} /></div>`)}
    </div>
    <h3 class="sg-sub">The recap (asked · open)</h3>
    <div class="sg-flow-grid"><${RecapCard} block=${RECAP} answer="A **cache hit** is a read the cache answers from memory." shown=${shown} onShow=${() => setShown(true)} /><${RecapCard} block=${RECAP} answer="A **cache hit** is a read the cache answers from memory." /></div>`;
}

// Code cells and stepped pictures (app/views/cell.js, app/views/diagram.js), from the demo lesson
// (app/core/demo-lesson.js). Python starts on the first Run.
function CellKit() {
  return html`
    <h3 class="sg-sub">Code cell · only line 2 can change; a check on the output and on two other data sets; two hints</h3>
    <div class="sg-cell" data-testid="sg-cell-output"><${CodeCell} block=${CELL_FIX} /></div>
    <h3 class="sg-sub">Code cell · the given data locked; checked against the solution on three weeks (450 is not 450.0)</h3>
    <div class="sg-cell" data-testid="sg-cell-average"><${CodeCell} block=${CELL_AVERAGE} /></div>
    <h3 class="sg-sub">Code cell · tests, as practice code items use</h3>
    <div class="sg-cell" data-testid="sg-cell-tests"><${CodeCell} block=${CELL_TESTS} /></div>
    <h3 class="sg-sub">Run-only examples · one prints, two end in a traceback</h3>
    <div class="sg-flow-grid">
      <div class="sg-flow-item" data-testid="sg-cell-run"><${CodeCell} block=${CELL_RUN} /></div>
      <div class="sg-flow-item" data-testid="sg-cell-traceback"><${CodeCell} block=${CELL_TRACEBACK} /></div>
      <div class="sg-flow-item" data-testid="sg-cell-type-error"><${CodeCell} block=${CELL_TYPE_ERROR} /></div>
    </div>
    <h3 class="sg-sub">A memory picture that opens at line 1 and stops twice (a guess, then a marked question)</h3>
    <div class="sg-cell" data-testid="sg-stepped"><${DiagramCard} block=${PICTURE} testid="stepped-diagram" /></div>`;
}

// Pictures and widgets for the redesigned lessons (app/core/demo-pictures.js): memory pictures with lists in lists and
// a function's default list, tracebacks beside their source, fault toggles, the queue simulator and the hash ring.
function WidgetDemo({ block }) {
  const W = GENERIC[block.widget];
  return html`<figure class="visual" id=${block.id}>
    <div class="visual-head"><span class="visual-kicker"><${Icon} name="spark" size=${13} /> Interactive</span><h4>${block.title}</h4></div>
    <div class="visual-stage" aria-label=${block.alt}><${W.Component} params=${block.params} /></div>
  </figure>`;
}
function PictureKit() {
  return html`
    <h3 class="sg-sub">Memory · a copied table: two outer lists, three shared rows (plain words: Names, Values, and "your script" for the module's frame; spec.labels overrides them)</h3>
    <div class="sg-cell" data-testid="sg-mem-table"><${DiagramCard} block=${MEM_TABLE} testid="sg-pic" /></div>
    <h3 class="sg-sub">Memory · [[0] * 3] * 3: three slots, one row</h3>
    <div class="sg-cell" data-testid="sg-mem-grid"><${DiagramCard} block=${MEM_GRID} testid="sg-pic" /></div>
    <h3 class="sg-sub">Memory · the function made at def keeps its default list; frames come and go per call (opens at line 1, a guess before the second call)</h3>
    <div class="sg-cell" data-testid="sg-mem-default"><${DiagramCard} block=${MEM_DEFAULT} testid="sg-pic" /></div>
    <h3 class="sg-sub">Traceback · beside its numbered source, gutter labels, tap the entry</h3>
    <div class="sg-cell" data-testid="sg-traceback"><${DiagramCard} block=${TRACEBACK} testid="sg-pic" /></div>
    <h3 class="sg-sub">Traceback · two files, a ~ marker; tap a line of the program</h3>
    <div class="sg-cell" data-testid="sg-traceback-lines"><${DiagramCard} block=${TRACEBACK_LINES} testid="sg-pic" /></div>
    <h3 class="sg-sub">Sequence · fault toggles: a crash, a slow step, a lost ack; predict, then see</h3>
    <div class="sg-cell" data-testid="sg-faults"><${DiagramCard} block=${FAULTS} testid="sg-pic" /></div>
    <h3 class="sg-sub">Queue simulator · a sale peak, workers to size</h3>
    <div class="sg-cell" data-testid="sg-queue"><${WidgetDemo} block=${QUEUE} /></div>
    <h3 class="sg-sub">Hash ring · add or remove a server, see which keys move</h3>
    <div class="sg-cell" data-testid="sg-ring"><${WidgetDemo} block=${RING} /></div>`;
}

// The pieces a screen lesson adds (app/core/demo-screens.js, the demo screen lesson): typed numbers and typed blanks,
// an open answer with its rubric, system tabs and a stepped picture that stops with a note.
const RATIO = SCREENS.find((x) => x.id === 's-hit-ratio').turn;
const WORDS = SCREENS.find((x) => x.id === 's-ratio-words').turn;
const COST = SCREENS.find((x) => x.id === 's-hit-or-miss');
const SIT_RECAP = { type: 'remember', ...SCREENS[0].sitting.recap };
const OPEN_DONE = { v: { text: 'Cache the product record by id for 60 seconds. Delete the key when the price changes.', again: 'Checkout reads the price from the database.', ticks: { what: true, change: true } }, s: 'review', n: 0 };
function ScreenKit() {
  return html`
    <h3 class="sg-sub">Typed number · with a unit (idle · a common wrong answer)</h3>
    <div class="sg-flow-grid">
      <div class="sg-flow-item"><span class="sg-label">idle</span><${TurnBlock} block=${RATIO} /></div>
      <div class="sg-flow-item"><span class="sg-label">wrong · 25</span><${TurnBlock} block=${RATIO} initial=${{ v: '25', s: 'wrong', n: 1 }} /></div>
    </div>
    <h3 class="sg-sub">Typed blanks · any listed wording is accepted</h3>
    <div class="sg-cell"><${TurnBlock} block=${WORDS} /></div>
    <h3 class="sg-sub">Open answer · write it · checked against the rubric (two of four ticked)</h3>
    <div class="sg-flow-grid">
      <div class="sg-flow-item"><span class="sg-label">idle</span><${TurnBlock} block=${PLAN} /></div>
      <div class="sg-flow-item"><span class="sg-label">review</span><${TurnBlock} block=${PLAN} initial=${OPEN_DONE} /></div>
    </div>
    <h3 class="sg-sub">A second turn · “Now this” opens under the first once that is answered, with its own reveal (then)</h3>
    <div class="sg-cell sg-then" data-testid="sg-then">
      <${TurnBlock} block=${COST.turn} initial=${{ v: 'b', s: 'right', n: 1 }} kicker="Your turn" />
      <${TurnBlock} block=${COST.then.turn} kicker="Now this" />
    </div>
    <h3 class="sg-sub">The end of a sitting · its own points to remember (asked · shown); the lesson's recap closes the last</h3>
    <div class="sg-flow-grid" data-testid="sg-sitting-recap">
      <div class="sg-flow-item"><span class="sg-label">asked</span><${RecapCard} block=${SIT_RECAP} testid="sg-sit-recap" kicker="Remember from part 1" shown=${false} onShow=${() => {}} /></div>
      <div class="sg-flow-item"><span class="sg-label">shown</span><${RecapCard} block=${SIT_RECAP} testid="sg-sit-recap" kicker="Remember from part 1" /></div>
    </div>
    <h3 class="sg-sub">System tabs · open on the learner's system; a switch is remembered</h3>
    <div class="sg-cell" data-testid="sg-systems"><${SystemsBlock} block=${SYSTEMS_TTL} /></div>
    <h3 class="sg-sub">A sequence that opens at message 1 and stops once with a note before message 6</h3>
    <div class="sg-cell" data-testid="sg-note-pause"><${DiagramCard} block=${MISS_THEN_HIT} testid="sg-pic" /></div>`;
}

const CMP_EXAMPLE = { type: 'compare', title: 'Compare: a grid when the values are few', columns: ['Layer', 'Option A', 'Option B'], rows: [['Code', 'You', 'You'], ['Servers', 'You', 'Provider'], ['Hardware', 'Provider', 'Provider']] };

function Components() {
  const [seg, setSeg] = useState('map');
  const [tab, setTab] = useState('ask');
  const [chip, setChip] = useState(true);
  const [ov, setOv] = useState(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(false);
  const [sel, setSel] = useState('');
  const [sw, setSw] = useState(true);
  const [prov, setProv] = useState('claude');
  const [effort, setEffort] = useState('medium');
  const [pop, setPop] = useState(null);
  const [bar, setBar] = useState(null);
  const popRef = useRef();
  const barRef = useRef();
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(false), 2600); return () => clearTimeout(t); }, [toast]);
  const variants = [['primary', 'Next: Practice'], ['secondary', 'Ask Diya'], ['ghost', 'Previous'], ['danger', 'Remove'], ['run', 'Run checks']];
  return html`
    <${Section} id="button" title="Button" note="One marigold primary per screen. Disabled is low-contrast text on the card colour, never a faded accent. The primary's 2 px bottom edge flattens on press.">
      ${variants.map(([v, l]) => html`<${Row} label=${v}>
        <${Button} variant=${v}>${l}</${Button}>
        <${Button} variant=${v} class="sg-hover">Hover</${Button}>
        <${Button} variant=${v} class="sg-press">Pressed</${Button}>
        <${Button} variant=${v} class="sg-focus">Focus</${Button}>
        <${Button} variant=${v} disabled>Disabled</${Button}>
        <${Button} variant=${v} loading>Loading</${Button}>
      </${Row}>`)}
      <${Row} label="sizes"><${Button} variant="primary" size="sm">Small</${Button}><${Button} variant="primary">Medium</${Button}><${Button} variant="primary" size="lg">Large</${Button}><${Button} icon="play" variant="run" size="sm">With icon</${Button}><${Button} iconRight="chev">Icon right</${Button}></${Row}>
      <${Row} label="quiet · link"><${Button} variant="quiet">See every lesson</${Button}><${Button} variant="link" icon="arrow">Open the lesson</${Button}><${Button} variant="quiet" disabled>Disabled</${Button}></${Row}>
      <${Row} label="icon"><${IconButton} icon="close" label="Close" /><${IconButton} icon="more" label="More" class="sg-hover" /><${IconButton} icon="gear" label="Settings" disabled /><${Button} variant="primary" class="icon" icon="send" aria-label="Send" /></${Row}>
      <${Row} label="try it"><${Button} variant="primary" loading=${loading} onClick=${() => { setLoading(true); setTimeout(() => setLoading(false), 1500); }}>Save</${Button}><${Button} href="#/dev/kit">A link that looks like a button</${Button}></${Row}>
    </${Section}>
    <${Section} id="tag" title="Tag (type tag)" note="What a step is, in mono caps.">
      <${Row} label="tones"><${Tag}>Lesson</${Tag}><${Tag}>Practice</${Tag}><${Tag} tone="task">Try it · code</${Tag}><${Tag} tone="test">Unit test</${Tag}><${Tag} tone="recall">Recall</${Tag}><${Tag} tone="done">Done</${Tag}><${Tag} tone="current">Lesson</${Tag}></${Row}>
      <${Row} label="small pills"><span class="xp-chip">+20 XP</span><span class="done-pill"><${Icon} name="check" size=${12} />Passed</span><span class="status-dot"></span><span class="status-dot resolved"></span></${Row}>
    </${Section}>
    <${Section} id="chip" title="Chip" note="A choice, a filter or a suggestion. Pills only for chips and state nodes.">
      <${Row} label="states"><${Chip}>Static</${Chip}><${Chip} onClick=${() => {}}>Interactive</${Chip}><${Chip} onClick=${() => {}} class="sg-hover">Hover</${Chip}><${Chip} on=${chip} onClick=${() => setChip(!chip)}>Toggle me</${Chip}><${Chip} onClick=${() => {}} disabled>Disabled</${Chip}><${Chip} href="#/dev/kit" icon="book">A link</${Chip}></${Row}>
      <${Row} label="tones"><${Chip} tone="warn">Offline</${Chip}><${Chip} tone="review">Not yet</${Chip}><${Chip} tone="ok">Remembered</${Chip}><${Chip} class="archetype">Make a new one</${Chip}></${Row}>
    </${Section}>
    <${Section} id="card" title="Card / Panel">
      <div class="sg-grid">
        <${Card}><h3>Raised</h3><p class="small muted">The default: a card on the page.</p></${Card}>
        <${Card} variant="flat"><h3>Flat</h3><p class="small muted">Inside another surface.</p></${Card}>
        <${Card} variant="inset"><h3>Inset</h3><p class="small muted">A well: notes, hints, output.</p></${Card}>
        <${Card} href="#/dev/kit"><h3>Interactive</h3><p class="small muted">Lifts on hover, presses on click.</p></${Card}>
      </div>
    </${Section}>
    <${Section} id="field" title="Field">
      <div class="sg-grid">
        <${Field} label="Your answer" hint="Numbers only">${(p) => html`<${Input} placeholder="e.g. 0.8" inputmode="decimal" ...${p} />`}</${Field}>
        <${Field} label="With an error" error="That is not a number">${(p) => html`<${Input} value="eight" ...${p} />`}</${Field}>
        <${Field} label="Disabled">${(p) => html`<${Input} value="Locked after checking" disabled ...${p} />`}</${Field}>
        <${Field} label="Pick one">${(p) => html`<${Select} options=${[['a', 'Claude'], ['b', 'Codex']]} ...${p} />`}</${Field}>
        <${Field} label="In your own words" class="sg-wide">${(p) => html`<${Textarea} rows="3" placeholder="What is confusing you?" ...${p} />`}</${Field}>
        <label class="slider wide">Daily time <input type="range" min="10" max="120" value="45" /></label>
      </div>
      <${Row} label="select"><${Select} aria-label="Model" value=${sel} onChange=${(e) => setSel(e.target.value)} options=${[['', 'Default · Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']]} /><${Select} aria-label="Disabled select" disabled options=${[['a', 'Disabled']]} /></${Row}>
    </${Section}>
    <${Section} id="switch" title="Switch · RadioCard" note="A switch is an on/off setting that takes effect at once (Space toggles it). RadioCards are a few rich choices: arrow keys move and pick, Tab enters on the checked one.">
      <${Row} label="switch"><${Switch} checked=${sw} onChange=${setSw} label="Plain mode" /><${Switch} checked=${false} disabled label="Disabled" /></${Row}>
      <${Row} label="radio card"><${RadioCards} label="Tutor provider" value=${prov} onChange=${setProv} options=${[{ value: 'claude', title: 'Claude', sub: 'you@example.com · Claude Code' }, { value: 'codex', title: 'ChatGPT', sub: 'you@example.com · Codex' }, { value: 'off', title: 'Not connected', sub: 'Start the app to connect', disabled: true }]} /></${Row}>
    </${Section}>
    <${Section} id="segmented" title="Segmented control · Tabs">
      <${Row} label="segmented"><${Segmented} label="Show the course as" size="lg" value=${seg} onChange=${setSeg} options=${[['map', 'Map', 'map'], ['outline', 'Outline', 'list']]} /><${Segmented} label="Confidence" value=${seg === 'map' ? 'sure' : 'guess'} onChange=${() => {}} options=${[['sure', 'Sure'], ['think', 'Think so'], ['guess', 'Guessing']]} /></${Row}>
      <${Row} label="segmented · radio"><${Segmented} radio label="Effort" value=${effort} onChange=${setEffort} options=${[['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]} /></${Row}>
      <${Row} label="tabs"><${Tabs} label="Doubt window" value=${tab} onChange=${setTab} tabs=${[['ask', 'Ask'], ['history', 'History', null, 3], ['notes', 'Notes']]} /></${Row}>
      <${Row} label="nav tabs"><${NavTabs} label="You" value="progress" tabs=${[['courses', 'My courses', '#/dev/kit'], ['progress', 'Progress', '#/dev/kit'], ['settings', 'Settings', '#/dev/kit']]} /></${Row}>
    </${Section}>
    <${Section} id="menu" title="Menu · Popover" note="A menu: the button opens a list; Up / Down / Home / End move, Escape closes and returns focus, Tab or a click outside closes. A popover is pinned to a point: the selection toolbar and a glossary definition.">
      <${Row} label="menu"><${Menu} label="Course tools" testid="sg-menu" items=${[{ label: 'Practice anything', hint: 'Any topic you have read', icon: 'target', onSelect: () => {} }, { label: 'Problem list', hint: 'Problems you saved', icon: 'list', href: '#/dev/kit' }, { label: 'Change this course', hint: 'Skip parts, add a deadline', icon: 'pen', onSelect: () => {} }]}
        button=${{ class: 'btn sm', children: html`<${Icon} name="more" size=${16} /> Course tools` }} /></${Row}>
      <${Row} label="popover"><span ref=${popRef}><${Button} size="sm" aria-expanded=${pop ? 'true' : 'false'} onClick=${() => setPop(pop ? null : popRef.current.getBoundingClientRect())}>Show a definition</${Button}></span>
        <${Button} size="sm" ref=${barRef} onClick=${(e) => setBar(bar ? null : e.currentTarget.getBoundingClientRect())}>Show the selection toolbar</${Button}></${Row}>
      ${pop && html`<${Popover} class="term-pop" label="Embedding" anchor=${pop} returnTo=${popRef.current?.querySelector('button')} onClose=${() => setPop(null)}><b>Embedding</b><span>A list of numbers that stands for a piece of text, so close meanings sit close together.</span><div class="term-foot">glossary · Esc or a click outside closes it</div></${Popover}>`}
      ${bar && html`<${Popover} tone="toolbar" role="toolbar" label="Selected text" placement="above" anchor=${bar} onClose=${() => setBar(null)}><button type="button" class="pop-act" onClick=${() => setBar(null)}><${Icon} name="doubt" size=${14} /> Ask tutor</button><button type="button" class="pop-act" onClick=${() => setBar(null)}><${Icon} name="note" size=${14} /> Note</button></${Popover}>`}
    </${Section}>
    <${Section} id="progress" title="Progress · Meter">
      <${Row} label="bar"><${Progress} value=${0.35} label="Course progress" /><span class="small muted tnum">6 of 16 topics</span></${Row}>
      <${Row} label="segmented"><${Segments} total=${7} done=${3} now=${3} label="Question 4 of 7" /></${Row}>
      <${Row} label="meter"><${Meter} legend results=${['right', 'right', 'miss', 'right', 'right', 'miss', 'right']} /></${Row}>
      <${Row} label="ring · health · difficulty"><${Ring} frac=${0.62} size=${48} stroke=${5}><b>7</b></${Ring}><${Health} r=${0.95} /><${Health} r=${0.85} /><${Health} r=${0.6} /><${Diff} n=${3} /></${Row}>
    </${Section}>
    <${Section} id="state" title="StateNode" note="Five shapes, each with words: new = hollow ring, current = marigold dot with a glow, done = jade check, review = violet half ring, skipped = dashed ring (and waiting = dotted).">
      <${Row} label="shapes">${['new', 'current', 'done', 'review', 'skipped', 'waiting'].map((s) => html`<span class="sg-state"><${StateNode} state=${s} size=${18} /><span class="small">${STATE_WORDS[s]}</span></span>`)}</${Row}>
      <${Row} label="Diya">${['idle', 'thinking', 'pleased', 'off'].map((s) => html`<span class="sg-state"><${Diya} size=${32} state=${s} /><span class="small">${s}</span></span>`)}</${Row}>
    </${Section}>
    <${Section} id="feedback" title="Toast · Tooltip">
      <${Row} label="toast"><${Toast} tone="xp" title="+20 XP">Practice done</${Toast}><${Toast} tone="warn" title="Offline">Saved on this device</${Toast}><${Button} size="sm" onClick=${() => setToast(true)}>Show a toast</${Button}></${Row}>
      <${Row} label="tooltip"><${Tooltip} text="Zoom in"><${IconButton} icon="plus" label="Zoom in" /></${Tooltip}><${Tooltip} text="Fit the level you are in" below><${Button} size="sm" icon="fit">Fit</${Button}></${Tooltip}><span class="small muted">Hover, or Tab to the control</span></${Row}>
    </${Section}>
    <${Section} id="app-update" title="App update" note="Desktop app only, fixed at the bottom right on every screen while an update needs the learner: above Ask Diya, above the step bar where there is one. Later hides it until the next start. When this copy cannot update itself (run from the disk image, a folder it cannot write), the button opens the download page instead.">
      <div class="sg-grid">${[['available', { status: 'available', version: '0.2.2' }], ['downloading', { status: 'downloading', version: '0.2.2', percent: 43 }], ['ready', { status: 'ready', version: '0.2.2' }], ['cannot update itself', { status: 'available', version: '0.2.2', manual: true }]].map(([label, st]) => html`<div class="sg-flow-item" data-testid="sg-app-update"><span class="sg-label">${label}</span><${UpdateCard} class="inline" state=${{ current: '0.2.1', ...st }} onAct=${() => {}} onLater=${() => {}} /></div>`)}</div>
    </${Section}>
    <${Section} id="diagram" title="Diagrams" note="Typed lesson diagrams: the author writes data, the app lays it out and draws themed SVG. Each card has a title, the diagram, a caption and a text version; flow, sequence and memory diagrams can be played step by step (arrow keys work). Marigold marks only the step you are on. Expand opens a full-screen view.">
      <div class="sg-diagrams">${DG_EXAMPLES.map((b) => html`<${DiagramCard} key=${b.id} block=${b} testid="sg-diagram" />`)}<${CompareCard} block=${CMP_EXAMPLE} /></div>
    </${Section}>
    <${Section} id="flow" title="Lesson flow" note="A flow lesson's pieces (app/views/turns.js): the guess that opens it, a turn of every form and the points that close it. Never scored: a miss gets the reason and another go, two misses offer Show me. Ticks and crosses always come with a word; not yet is violet, never red.">
      <${FlowKit} />
    </${Section}>
    <${Section} id="cells" title="Code cells · stepped pictures" note="Runnable cells in a lesson step: Run (and check), Reset, hints one at a time, the solution after a pass or after the last hint and one more miss. The output shows what was printed and the traceback as Python prints it, its last line emphasised. A stepped picture opens at its first step; Next step stops for a question where the lesson asks one.">
      <${CellKit} />
    </${Section}>
    <${Section} id="pictures" title="Pictures and widgets" note="Memory pictures with lists inside lists and a function's own default list (a call's frame that has just gone stays as a dashed outline for one step). A traceback exactly as Python prints it, each entry tied to its line in the program beside it; a question can be answered by tapping a part or a line, or from the list. Fault toggles move a crash, a slow step or a cut link between the places the author marks, and the outcome follows. The queue simulator and the hash ring are widgets with tasks.">
      <${PictureKit} />
    </${Section}>
    <${Section} id="screens" title="Screen lessons" note="The pieces a screen lesson adds (app/views/screens.js, the demo in app/core/demo-screens.js). One screen at a time in a 700px column; wide screens and side-by-side blocks use up to 1100px. Typed numbers read 2k, 2,000 and 75 %; text they cannot read says so before Check. An open answer is never marked: the learner ticks the rubric, and the tutor can check it when it is running. System tabs open on the learner's system. A screen may ask a second question (then) once the first is answered, and each sitting but the last may end with its own points to remember.">
      <${ScreenKit} />
    </${Section}>
    <${Section} id="empty" title="EmptyState · Skeleton" note="Empty: Diya (an icon in plain mode), a title, the words and one action. Skeleton: the shape of what is loading, quietly shimmering; never a bare “Loading…” line.">
      <div class="sg-grid">
        <${Card}><${EmptyState} title="Nothing due today" action=${html`<${Button} size="sm">Practice anyway</${Button}>`}>Recall questions come back here when they are due.</${EmptyState}></${Card}>
        <${Card}><${EmptyState} compact mood="pleased">Nothing yet. Questions you miss land here.</${EmptyState}></${Card}>
        <${Card}><${Loading} label="Loading the course"><${Skeleton} class="skel-title" /><${SkeletonText} lines=${3} /><${Skeleton} w="40%" /></${Loading}></${Card}>
        <${Card}><${Loading} label="Loading"><div class="sg-skel-row"><${Skeleton} w="44px" h="44px" round /><${SkeletonText} lines=${2} /></div></${Loading}></${Card}>
      </div>
    </${Section}>
    <${Section} id="overlay" title="Overlay · Modal · Drawer · Sheet" note="One primitive. Modal and sheet trap focus and lock the page; a drawer leaves the page usable beside it. Escape closes the top one, focus goes back to the button, and the exit plays before it goes.">
      <${Row} label="open"><${Button} onClick=${() => setOv('modal')}>Modal</${Button}><${Button} onClick=${() => setOv('drawer')}>Drawer</${Button}><${Button} onClick=${() => setOv('sheet')}>Sheet</${Button}></${Row}>
    </${Section}>
    ${ov === 'modal' && html`<${Modal} title="Next lesson" onClose=${() => setOv(null)} foot=${html`<${Button} variant="ghost" onClick=${() => setOv(null)}>Not now</${Button}><${Button} variant="primary" onClick=${() => setOv(null)}>Write it</${Button}>`}><p>Your next lesson isn’t written yet. Write it now? It takes about a minute.</p><${Field} label="Anything to focus on?">${(p) => html`<${Input} placeholder="Optional" ...${p} />`}</${Field}></${Modal}>`}
    <${Drawer} open=${ov === 'drawer'} onClose=${() => setOv(null)} label="Drawer"><div class="sg-ov-body"><div class="sg-ov-head"><${Tag}>Lesson</${Tag}><${IconButton} icon="close" label="Close" onClick=${() => setOv(null)} /></div><h3 class="display">A side drawer</h3><p class="small muted">On a phone it becomes a sheet. Tab moves through it; the page stays usable beside it.</p><${Button} variant="primary" onClick=${() => setOv(null)}>Open lesson</${Button}></div></${Drawer}>
    <${Sheet} open=${ov === 'sheet'} onClose=${() => setOv(null)} label="Sheet"><div class="sg-ov-body"><h3 class="display">A bottom sheet</h3><p class="small muted">Rises from the bottom, with a grab handle and a backdrop.</p><${Button} onClick=${() => setOv(null)}>Done</${Button}></div></${Sheet}>
    ${toast && html`<div class="toasts"><${Toast} tone="xp" title="+20 XP">Practice done</${Toast}></div>`}`;
}

export function StyleGuidePage() {
  const root = document.documentElement;
  const start = useRef(root.getAttribute('data-theme'));
  const [theme, setTheme] = useState(start.current || 'system');
  useEffect(() => () => { if (start.current) root.setAttribute('data-theme', start.current); else root.removeAttribute('data-theme'); }, []);
  const pick = (t) => { setTheme(t); if (t === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', t); };
  const nav = [['colour', 'Colour'], ['type', 'Type'], ['space', 'Space'], ['radius', 'Radius'], ['elevation', 'Elevation'], ['motion', 'Motion'], ['layers', 'Layers'], ['button', 'Button'], ['tag', 'Tag'], ['chip', 'Chip'], ['card', 'Card'], ['field', 'Field'], ['switch', 'Switch · RadioCard'], ['segmented', 'Segmented · Tabs'], ['menu', 'Menu · Popover'], ['progress', 'Progress'], ['state', 'StateNode'], ['feedback', 'Toast · Tooltip'], ['app-update', 'App update'], ['diagram', 'Diagrams'], ['flow', 'Lesson flow'], ['cells', 'Code cells'], ['pictures', 'Pictures · widgets'], ['screens', 'Screen lessons'], ['empty', 'Empty · Skeleton'], ['overlay', 'Overlay']];
  return html`<div class="page sg-page" data-testid="style-guide">
    <header class="sg-top">
      <div><span class="kicker">Design system · dev</span><h1 class="display">Lamplight kit</h1><p class="lede">Tokens and components in every variant and state. Build screens from these.</p></div>
      <${Segmented} label="Theme" size="lg" value=${theme} onChange=${pick} options=${[['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'System']]} />
    </header>
    <nav class="sg-nav" aria-label="Sections">${nav.map(([id, l]) => html`<a href=${`#/dev/kit`} onClick=${(e) => { e.preventDefault(); document.getElementById(`sg-${id}`)?.scrollIntoView({ behavior: 'smooth' }); }}>${l}</a>`)}</nav>
    <${Tokens} theme=${theme} />
    <${Components} />
  </div>`;
}
