// A lesson screen that is worked on in real files and in a terminal (its `files` and `terminal`): the words on the left,
// their steps as cards; on the right his files, and under them the terminal, where the result stands on other screens.
// Where the app has no terminal (a browser) the lines are for his own one, and where it has no folder on the disk the
// words stand alone, whole. What is a step, a line, a box: app/core/work.js.
import { html, Md, useState, useEffect, useRef, useMemo } from '../../lib.js';
import { useStore } from '../../store.js';
import { Scene } from '../../looks/kit.js';
import { litKey } from '../../core/move.js';
import { phaseOf } from '../../core/stops.js';
import { screenFolders } from '../../core/files.js';
import { stepNow } from '../../core/project-steps.js';
import { workSteps, workLines, terminalsOf, lineRun, tabFor, tabNames, workMove } from '../../core/work.js';
import { blockKind, joinsAbove } from '../../core/codekind.js';
import { filesWhere } from '../../files.js';
import { offered } from '../../term.js';
import { hashOf } from '../turns.js';
import { mySystem } from '../systems.js';
import { guessSystem } from '../../core/screens.js';
import { screenTabs } from '../files.js';
import { Item } from '../flow.js';
import { Words, Block } from './words.js';
import { Board, Told, useBoard } from './board.js';
import { Question } from './question.js';
import { Stages, bringStep } from './stages.js';
import { Seam, useFacts } from './task.js';
import { Tabs } from './tabs.js';
import { useOwnFiles, OwnFiles } from './own-files.js';
import { useShell, Shell } from './shell.js';

const NONE = [];
// The computer the app's own terminal runs on: known, not chosen. On Windows PowerShell, unless he has said Command Prompt.
const thisSystem = (mine) => { const s = guessSystem(); return s.startsWith('windows') ? (mine === 'windows-cmd' ? mine : 'windows-ps') : s; };
const plain = (t) => String(t ?? '').replace(/\s+$/gm, '').trim();

// Is this a screen of that kind? One with a program of its own is an ordinary screen: its check belongs to that program.
export const isWork = (s) => !!(s.screen.files?.length || s.screen.terminal) && !s.blocks.some((x) => x.block.type === 'code_cell' || x.block.type === 'diagram');

// What this computer has: a folder on the disk for his files, and a terminal in the app. Asked again for every screen;
// the answer of the last one is used meanwhile, so nothing is drawn twice.
const known = new Map();
function usePlace(courseId, sample) {
  const [place, setPlace] = useState(() => (sample ? { files: false, shell: false } : known.get(courseId) || null));
  useEffect(() => {
    if (sample) return undefined;
    let live = true;
    Promise.all([filesWhere().catch(() => null), offered(courseId)]).then(([where, shell]) => {
      const now = { files: where?.kind === 'disk', shell };
      const was = known.get(courseId);
      known.set(courseId, now);
      if (live && !(was && was.files === now.files && was.shell === now.shell)) setPlace(now);
    });
    return () => { live = false; };
  }, []);
  return place;
}

export function WorkScreen(props) {
  const place = usePlace(props.les.courseId, props.sample);
  return place && html`<${OnIt} key=${`${place.files}/${place.shell}`} ...${props} place=${place} />`;
}

function OnIt({ s, les, L, topic, ctx, stage, root, look, light, back, onward, lead: before, tutor, apiRef, sample, place }) {
  const { state } = useStore();
  const system = place.shell ? thisSystem(state.settings?.system) : mySystem(state.settings);
  const { courseId } = les;

  // ── what the screen is made of ──
  const parts = useMemo(() => [...(s.text ? [{ id: s.text.id, block: { type: 'prose', md: s.text.md } }] : []), ...s.blocks], [s]);
  const { lead, steps } = useMemo(() => workSteps(parts), [parts]);
  const blocks = useMemo(() => parts.map((p) => p.block), [parts]);
  const lines = useMemo(() => workLines(s.screen, blocks, system), [s, blocks, system]);
  const wants = useMemo(() => terminalsOf(s.screen, lines, system), [s, lines, system]);
  const alone = !place.files && !place.shell; // (a browser: the words, and beside them what they are about)
  const board = useBoard(alone && !steps.length && !lines.length ? parts : [], [parts, alone]);
  const sig = useMemo(() => hashOf([steps.map((x) => x.title), workLines(s.screen, blocks, 'mac').map((l) => l.id)]), [s]);
  const kept = les.work(s, sig);
  const save = (patch) => les.setWork(s, { ...les.work(s, sig), ...patch });
  const done = steps.map((_, i) => !!kept.steps[i]);
  const all = done.every(Boolean);
  const isDone = les.isDone(s);

  // ── his files ──
  const files = useMemo(() => (place.files ? screenTabs(s.screen.files, screenFolders(s.screen)) : NONE), [s]);
  const names = useMemo(() => tabNames(files), [files]);
  const own = useOwnFiles({ files, open: (files.find((f) => f.open) || files[0])?.key, desk: { api: apiRef, root, look, light, plain: !!state.settings.plain }, runs: !place.shell });
  // a box is one line only while his file really holds that text as he comes; a file of his own is another one
  const [same, setSame] = useState(NONE);
  useEffect(() => { if (own.ready) setSame(files.filter((f, i) => plain(own.programs[i].now()) === plain(f.code))); }, [own.ready]);

  // ── the terminal ──
  const [sent, setSent] = useState(null);       // the line that stands there and waits for Enter
  const [busy, setBusy] = useState(null);
  const [entered, setEntered] = useState(false);
  const shell = useShell({ courseId, wants, onEntered(tab, text) {
    const l = lineRun(lines, tab.name, text, les.work(s, sig).ran) || (sent?.to.name === tab.name ? sent : null);
    setEntered(true);
    setBusy(null);
    if (l) save({ ran: { ...les.work(s, sig).ran, [l.id]: true } });
    if (sent?.to.name === tab.name) setSent(null);
  } });
  const send = async (l) => {
    setBusy(null);
    const how = await shell.send(l);
    if (how === 'sent') setSent(l);
    if (how === 'busy') setBusy(l.to);
  };

  // ── the questions ──
  const turn = s.turn?.block || null;
  const then = s.then?.block || null;
  const phase = turn ? phaseOf(turn, !!s.guess, les.turn(s)) : null;
  const answered = !turn || phase === 'done';
  const thenPhase = then && answered ? phaseOf(then, !!s.then.guess, les.turn(s, true)) : null;

  // ── his next move ──
  const [open, setOpen] = useState(() => stepNow(done));
  const inStep = open != null && !all ? new Set(steps[open].parts.map((p) => p.block)) : null;
  const mayHold = (b, box) => b === box || (b.type === 'systems' && b.variants.some((v) => v.blocks?.includes(box)));
  const here = (l) => (steps.length && !all ? !!inStep && [...inStep].some((b) => mayHold(b, l.block)) : true);
  // a step brings its own things to the front: the file its box stands for, and the terminal its lines go to
  const openAt = (i) => {
    setOpen(i);
    setBusy(null);
    if (i == null) return;
    const has = steps[i].parts.map((p) => p.block);
    const file = has.map((b) => tabFor(b, same)).find(Boolean);
    if (file) own.show(file.key);
    const to = lines.find((l) => has.some((b) => mayHold(b, l.block)))?.to;
    const tab = to && shell.tabs.find((t) => t.name === to.name);
    if (tab) shell.show(tab.id);
  };
  const todo = place.shell && !isDone ? lines.filter((l) => !kept.ran[l.id] && here(l)) : NONE;
  const next = todo.find((l) => !l.late || answered) || null;
  const nextTab = next && shell.tabs.find((t) => t.name === next.to.name);
  const { facts } = own;
  const move = facts.running ? 'run' : facts.how === 'error' && facts.fresh && !facts.stale ? 'line'
    : workMove({
      sent: !!sent || (!!nextTab?.busy && !next.late),   // what runs there has to end, or be stopped, before the next line
      line: !!next && !next.late, late: !!next,
      step: !all, question: phase, after: thenPhase,
      work: !isDone && !steps.length && !lines.length && (place.shell || files.length > 0) && !entered && !facts.typed && !facts.runs,
    });
  const lit = litKey(move, facts);
  useEffect(() => { if (move === 'next') les.setDone(s); }, [move]);
  useFacts({ root, stage }, move, { 'data-running': facts.running, 'data-end': facts.how && !facts.stale ? facts.how : null, 'data-done': isDone, 'data-ready': own.ready, 'data-words-only': !files.length && !place.shell && !board.pieces.length });

  // ── the words ──
  const box = useRef();
  const mark = (i, yes) => {
    save({ steps: { ...les.work(s, sig).steps, [i]: yes } });
    if (!yes) return;
    const at = stepNow(steps.map((_, k) => k === i || done[k]));
    openAt(at);
    requestAnimationFrame(() => bringStep(box.current, box.current?.querySelector(at == null ? '.d-stages ~ .block-wrap' : `[data-testid="work-step-${at + 1}"]`)));
  };
  const work = {
    send, system: place.shell ? system : null,
    tab: (b) => { const f = tabFor(b, same); return f && { name: names[files.indexOf(f)], show: () => own.show(f.key) }; },
    lines: (b) => (place.shell ? lines.filter((l) => l.block === b).map((l) => ({ ...l, is: sent?.id === l.id ? 'sent' : kept.ran[l.id] ? 'ran' : 'todo', lit: lit === 'run' && next?.id === l.id, waits: l.late && !answered })) : null),
  };
  const firstBox = !place.shell && lines.length ? blocks.find((b) => mayHold(b, lines[0].block)) : null;
  const draw = (list) => list.map((p, i) => {
    const near = list.map((x) => x.block);
    return html`<${Item} key=${`${p.id}/${i}`} id=${p.id} ...${ctx}>
      ${p.block === firstBox && html`<div class="d-block d-own-shell" data-testid="own-shell">Type these in your own computer’s terminal (Terminal on a Mac or Linux, Command Prompt on Windows), in the folder named.</div>`}
      <${Block} block=${p.block} work=${work} role=${p.block.type === 'code' ? blockKind(near, i) : undefined} joins=${joinsAbove(near, i)} ...${p.block.type === 'code' && s.blocks.includes(p) ? { opened: les.opened(p), onOpen: (v) => les.setOpened(p, v) } : {}} /></${Item}>`;
  });
  const ask = (b, second) => html`<${Question} block=${b} rec=${les.turn(s, second)} guess=${!!(second ? s.then.guess : s.guess)} onChange=${(r) => les.setTurn(s, second, r)} asked=${move === 'guess'} lit=${lit === 'answer' && all} tutor=${tutor && { packet: { ...tutor.packet, section: s.title } }} />`;
  const after = (x, id) => html`<${Item} id=${x.id} ...${ctx}><div class="d-block d-after" data-testid=${id}><${Md} src=${x.md} /></div></${Item}>`;

  const row = files.length > 0 && html`<${Tabs} tabs=${files.map((f, i) => ({ id: f.key, name: names[i], is: 'yours', bare: files.length > 1 }))} shown=${own.front} onShow=${own.show} folder=${own.folder} file=${own.file} onOpen=${own.onOpen} onVersion=${own.onVersion} />`;
  const dock = place.shell && html`<${Shell} shell=${shell} asked=${move === 'type'} busy=${busy} />`;
  const scene = { courseId, topicId: topic.id, L, at: s.i, done: (i) => les.isDone(L.steps[i]) };
  return html`<${Words} title=${s.title} back=${back} onward=${onward} lit=${lit === 'next'} box=${box} beat=${ctx.beat}>
      ${before}
      ${board.pieces.length ? html`<${Told} board=${board} ctx=${ctx} />` : draw(lead)}
      ${steps.length > 0 && html`<${Stages} name="work" steps=${steps} done=${done} open=${open} onOpen=${openAt} onDone=${mark} lit=${lit === 'answer' && !all} body=${(i) => draw(steps[i].parts)} />`}
      ${turn && all && html`<${Item} id=${s.turn.id} ...${ctx}>${ask(turn, false)}</${Item}>`}
      ${turn && all && s.after && answered && after(s.after, 'desk-after')}
      ${then && all && answered && html`<${Item} id=${s.then.id} ...${ctx}>${ask(then, true)}</${Item}>`}
      ${then && all && s.then.after && thenPhase === 'done' && after(s.then.after)}
    </${Words}>
    <${Seam} />
    ${files.length || dock ? html`<div class="d-desk" data-shows=${files.length ? 'work' : 'shell'} data-shell=${dock ? '' : undefined}>
      ${files.length ? html`<${OwnFiles} own=${own} row=${row} lit=${lit} idle=${null} lower=${dock || null} />` : dock}
    </div>` : board.pieces.length ? html`<${Board} board=${board} ctx=${ctx} askable=${!sample} scene=${scene} />` : html`<${Scene} of="beside" ...${scene} />`}`;
}
