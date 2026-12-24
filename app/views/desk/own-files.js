// The learner's own files on the desk: a tab for each, the program in front, and under it what came of the last run,
// whichever file is in front. For a page that works with his files and not with one program of its own: a unit's project
// (project.js) and a lesson screen with `files` (screen-files.js). What is asked of him, and when it is done, the page says.
import { html, useState, useEffect, useRef } from '../../lib.js';
import { keepCopy, readVersion } from '../../files.js';
import { flushAll } from '../../filedoc.js';
import { engine } from '../../py.js';
import { caughtUp } from '../../core/run-record.js';
import { useProgram, fileNews } from './use-program.js';
import { useRun } from './use-run.js';
import { useSpare } from './stage.js';
import { useFresh, useRunKeys } from './task.js';
import { Program, onAndOn } from './program.js';
import { Result } from './result.js';
import { Other } from './other.js';

const isPython = (name) => name.endsWith('.py');

// files: [{ key, folder, name, code }], the same list as long as the page stands (give the page a key when it changes)
// open: the key of the tab in front at first · runs: false when a terminal runs them (there is no Run key then)
// → { front, show(key), program (the one in front), at (its place, -1 when another tab is in front), run, start, facts, … }
//   facts: running · starting · waiting · how · fresh · unread · stale (a file was changed after that run)
//          · empty (nothing is written in the file in front, or in the first one) · runs (how many have ended)
//          · typed (he has changed a file on this page)
export function useOwnFiles({ files, open, desk, runs: canRun = true }) {
  const apis = useRef(files.map(() => ({ current: null }))).current;
  const cells = useRef(files.map((f) => ({ type: 'code_cell', mine: true, file: f.name, folder: f.folder, code: f.code ?? undefined }))).current;
  // one list for the life of the page, so the hooks are called in one order
  const programs = files.map((f, i) => useProgram({ cell: cells[i] }));
  const run = useRun();
  const { play, running } = run;
  const [front, setFront] = useState(open);
  const at = files.findIndex((f) => f.key === front);
  const seen = useRef(new Set());
  if (at >= 0) seen.current.add(at);               // an editor is made when its tab is first opened
  const [ran, setRan] = useState(-1);              // the file that ran last
  const [walk, setWalk] = useState(true);
  const [other, setOther] = useState(null);        // an earlier version, beside his file
  const [runs, setRuns] = useState(0);
  const [typed, setTyped] = useState(false);
  const [text, setText] = useState({ stale: false, own: false, empty: true });
  const texts = useRef([]);                        // what every file held when the run began
  const main = at >= 0 && isPython(files[at].name) ? at : files.findIndex((f) => isPython(f.name));
  const know = () => {
    const next = {
      stale: !!run.play && programs.some((p, i) => p.now() !== texts.current[i]),
      own: !!run.play && ran >= 0 && programs[ran].now() !== run.play.rec.code,
      empty: main < 0 || !programs[main].now().trim(),
    };
    setText((t) => (Object.keys(next).every((k) => t[k] === next[k]) ? t : next));
  };
  const ready = programs.every((p) => p.ready);
  useEffect(know, [play, ran, main, ready]);
  // (a text from outside is not a change of his: in another file than the one that ran it is what that run, or the
  // terminal, wrote there)
  programs.forEach((p, i) => p.onOther((t) => { apis[i].current?.set(t); if (i !== ran) texts.current[i] = t; know(); }));
  useEffect(() => { desk.api.current = apis[at]?.current || null; });
  useEffect(() => { setOther(null); programs[at]?.look(); }, [front]); // a tab he opens shows what is on the disk

  const end = play?.arrived ? play.rec.end : null;
  const fresh = useFresh(end);
  useEffect(() => {
    if (!end || end.how === 'broken') return;
    setRuns((n) => n + 1);
    programs.forEach((p) => p.look()); // the program may have written any of them
  }, [end]);

  async function start() {
    if (!canRun || at < 0 || !isPython(files[at].name) || run.running) return;
    // every file is on the disk first, also the ones the page only gives him to start from
    if (!(await programs[at].save())) return;
    await flushAll({ use: true }).catch(() => {});
    const { name, folder } = files[at];
    keepCopy(name, { folder }).catch(() => {});
    texts.current = programs.map((p) => p.now());
    setOther(null);
    setRan(at);
    // Python in the page has no folder: his other files are laid beside the program
    const given = engine().kind === 'pyodide' ? files.flatMap((f, i) => (i !== at && f.folder === folder && programs[i].now() ? [{ name: f.name, code: programs[i].now() }] : [])) : [];
    run.start({ file: name, folder, code: programs[at].now(), mine: true, given, steps: walk && !matchMedia('(prefers-reduced-motion: reduce)').matches && !desk.plain, ended: () => {} });
  }
  useRunKeys(start, run, canRun && at >= 0);
  useSpare(desk.root, { quiet: running, full: onAndOn(play), deps: [running, onAndOn(play), play, desk.look, desk.light, text.stale, ready, front, other] });

  const how = end ? (end.how === 'stopped' && end.why !== 'user' ? 'ended' : end.how) : null;
  return {
    files, apis, cells, programs, run, play, running, at, front, show: setFront, seen: seen.current, ran, walk, setWalk, other, setOther, start, know, text, ready, canRun,
    typed: (i, t) => { programs[i].typed(t); setTyped(true); know(); },
    program: programs[at] || null,
    // the row over the desk: his folder, and the earlier versions of the file in front
    folder: files[at]?.folder || files[0]?.folder || null,
    file: files[at]?.name || null,
    onOpen: () => programs[at]?.save(),
    onVersion: async (v, when) => { const { name, folder } = files[at]; const f = await readVersion(name, v.id, { folder }); setOther({ title: `${name}, ${when}`, text: f.text ?? f, words: 'Bring this back', take: () => programs[at].bring(v.id) }); },
    facts: { running, starting: !!play && !play.rec.began, waiting: !!play?.rec.waiting && running && caughtUp(play), how, fresh, unread: !!end?.error?.unread, stale: text.stale, empty: text.empty, runs, typed, name: ran >= 0 ? files[ran].name : null },
  };
}

// The programs, one over the other with the front one shown, and the result under them.
// row: the tabs · lit: the key that may be lit · idle: what the result says before the first run · rest: a drawing under a
// short result · lower: what stands where the result stands, when it is not the result
export function OwnFiles({ own, row, lit, idle, rest, lower, head }) {
  const { files, apis, cells, programs, play, running, run, ran, at, other, setOther, text } = own;
  const line = (n, error) => { own.show(files[ran].key); requestAnimationFrame(() => { apis[ran].current?.show(n); apis[ran].current?.goTo(n, error?.col); }); };
  const front = files[at];
  const file = ran >= 0 ? files[ran].name : (front && isPython(front.name) ? front.name : files.find((f) => isPython(f.name))?.name) || '';
  return html`${files.map((f, i) => programs[i].ready && own.seen.has(i) && html`<${Program} key=${f.key} api=${apis[i]} program=${programs[i]} cell=${cells[i]} mine text=${!isPython(f.name)} still=${!own.canRun} hidden=${i !== at}
        play=${i === ran ? play : null} running=${i === ran && running} stale=${text.own} lit=${lit} steps=${own.walk} onSteps=${() => own.setWalk(!own.walk)} onRun=${own.start} onStop=${run.stop}
        onTyped=${(t) => own.typed(i, t)} news=${fileNews(programs[i], own.canRun)}>${i === at && row}</${Program}>`)}
    ${at >= 0 && (other ? html`<${Other} ...${other} mine=${programs[at].now()} onTake=${async () => { if (await other.take()) { setOther(null); run.forget(); } }} onClose=${() => setOther(null)} />`
    : html`${head}${lower || html`<${Result} play=${play} stale=${text.stale && !text.own ? 'file' : text.stale} file=${file} idle=${idle} want=${null} cell=${cells[Math.max(0, ran)]} res=${null} onMore=${run.more} onSend=${run.send}
      onPoint=${(n) => (ran === at ? apis[ran]?.current?.point(n) : null)} onLine=${line} />`}${!lower && rest}`)}`;
}
