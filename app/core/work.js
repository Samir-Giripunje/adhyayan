// A lesson screen that is worked on in real files and in a terminal (its `files` and `terminal`): what of its words is a
// step, which lines can be put into which terminal, which box is the text of a file that stands open beside it, and what
// comes next. Pure; tests/core/work.test.js.
import { paragraphs } from './project-steps.js';
import { variantFor } from './screens.js';

// ── the steps ──
// They are written as numbers in bold at the head of a paragraph: "**2. Free the port.** If a server of yours …".
const STEP = /^\*\*(\d+)\.\s+((?:[^*]|\*(?!\*))+?)\*\*\s*/;
const SHORT = 64;

// The name of a step and the words under it. A name that goes on after the bold ("**Start this one** in `dbwork`.")
// takes the rest of its sentence with it when that is short; otherwise the sentence stands whole under the name.
function named(p) {
  const [all, , bold] = STEP.exec(p);
  const name = bold.replace(/[.:,]\s*$/, '').trim();
  const rest = p.slice(all.length);
  if (!rest || !/^[a-z,(]/.test(rest)) return { title: name, md: rest.trim() };
  const end = /[.:](?=\s|$)/.exec(rest);
  const more = end ? rest.slice(0, end.index) : rest;
  if (name.length + more.length + 1 <= SHORT && !more.includes('\n')) return { title: `${name}${more.startsWith(',') ? '' : ' '}${more}`, md: rest.slice(more.length + 1).trim() };
  return { title: name, md: `${name} ${rest}`.trim() };
}

// parts: [{ id, block }] the words and blocks of a screen in their order → { lead: [part], steps: [{ title, parts }] }
// A text that holds the end of one step and the beginning of the next is cut there; each piece keeps its id.
export function workSteps(parts) {
  const found = parts.flatMap(({ block }) => (block.type === 'prose' ? paragraphs(block.md).map((p) => Number(STEP.exec(p)?.[1])).filter(Boolean) : []));
  if (found.length < 2 || found.some((n, i) => n !== i + 1)) return { lead: parts, steps: [] };
  const lead = [];
  const steps = [];
  for (const part of parts) {
    if (part.block.type !== 'prose') { (steps.at(-1)?.parts || lead).push(part); continue; }
    let now = [];
    const put = () => { if (now.length) (steps.at(-1)?.parts || lead).push({ id: part.id, block: { ...part.block, md: now.join('\n\n') } }); now = []; };
    for (const p of paragraphs(part.block.md)) {
      if (!STEP.test(p)) { now.push(p); continue; }
      put();
      const { title, md } = named(p);
      steps.push({ title, parts: [] });
      if (md) now.push(md);
    }
    put();
  }
  return { lead, steps };
}

// ── which page ──
// Is a screen drawn as one worked on in files and a terminal (views/desk/work-screen.js)? One with a program or a picture
// is an ordinary screen: its check belongs to that program, and its files, terminal and send buttons are not drawn.
export const sendsLines = (b) => (b?.type === 'code' && b.send === true) || (b?.type === 'systems' && (b.variants || []).some((v) => (v.blocks || []).some((x) => x.send === true)));
export const hasProgram = (blocks) => (blocks || []).some((b) => b?.type === 'code_cell' || b?.type === 'diagram');
export const isWorkScreen = (screen, blocks) => !!(screen.files?.length || screen.terminal || (blocks || []).some(sendsLines)) && !hasProgram(blocks);

// ── the lines ──
const nameOf = (t) => t.name || t.folder.split('/').pop();
const place = (t, shell) => ({ name: nameOf(t), folder: t.folder, ...(t.shell || shell ? { shell: t.shell || shell } : {}) });
const split = (code) => String(code ?? '').split('\n').map((l) => l.trimEnd()).filter(Boolean);

// The boxes of a block whose lines go to a terminal, for this learner's computer. Only the Mac and Linux box says so
// (`send`); the one for Windows at the same place holds the same work in that shell's words.
function boxes(block, system) {
  if (block.type === 'code') return block.send ? [{ block, to: block.terminal }] : [];
  if (block.type !== 'systems') return [];
  const mine = variantFor(block, system);
  const says = block.variants.find((v) => (v.blocks || []).some((b) => b.send));
  if (!mine || !says) return [];
  return (mine.blocks || []).flatMap((b, i) => (b.type === 'code' && (b.send || says.blocks[i]?.send) ? [{ block: b, to: (b.send ? b : says.blocks[i]).terminal, after: (b.send ? b : says.blocks[i]).after_guess }] : []));
}

// → [{ id, text, to: { name, folder, shell }, block, late }] in the order of the page.
//   late: this one would give the guess away (`after_guess` on its box), so it waits until the guess is made
export function workLines(screen, blocks, system) {
  const shell = system === 'windows-cmd' ? 'cmd' : null;
  const twice = new Map();
  return blocks.flatMap((b) => boxes(b, system)).flatMap(({ block, to, after }) => {
    const t = to || screen.terminal;
    if (!t?.folder) return [];
    return split(block.code).map((text) => {
      const key = `${nameOf(t)}:${text}`;
      const n = twice.get(key) || 0;
      twice.set(key, n + 1);
      return { id: n ? `${key}#${n + 1}` : key, text, to: place(t, shell), block, late: !!(block.after_guess || after) && !!screen.guess };
    });
  });
}
// The terminals a screen works with: its own first, then those its boxes name.
export function terminalsOf(screen, lines, system) {
  const all = [...(screen.terminal ? [place(screen.terminal, system === 'windows-cmd' ? 'cmd' : null)] : []), ...lines.map((l) => l.to)];
  return all.filter((t, i) => all.findIndex((o) => o.name === t.name) === i);
}

// What stands on the shell's line when he presses Enter ("dbwork $ python3 serve.py") → the line of the page it is, or
// null. The first one still to do, so a command that comes twice is ticked once at a time.
export function lineRun(lines, name, shown, ran = {}) {
  const have = String(shown || '').replace(/\s+/g, ' ').trimEnd();
  const same = lines.filter((l) => l.to.name === name && (have === l.text.replace(/\s+/g, ' ') || have.endsWith(` ${l.text.replace(/\s+/g, ' ')}`)));
  return same.find((l) => !ran[l.id]) || same[0] || null;
}

// ── a box and a tab ──
const plain = (code) => String(code ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').trim();
// The tab that already holds this very text; the box is one line then.
export const tabFor = (block, tabs) => (block.type === 'code' && plain(block.code) ? tabs.find((t) => t.code != null && plain(t.code) === plain(block.code)) || null : null);

// What a tab is called: the file's own name, and its folder only where two would be called the same.
export function tabNames(tabs) {
  const base = (t) => t.name.split('/').pop();
  return tabs.map((t) => (tabs.some((o) => o !== t && base(o) === base(t)) ? `${t.name.includes('/') ? t.name.split('/').slice(-2).join('/') : `${t.folder}/${t.name}`}` : base(t)));
}

// ── what comes next ──
// f: sent      a line stands in the terminal and waits for his Enter
//    line      there is a line still to be put there (in the open step, when there are steps)
//    step      a step is open, and only he knows when it is done
//    question  'open' | 'ready' | 'wrong' | null: the question that is asked now
//    late      a line that waited for the guess
//    after     a second question, once the first is answered
//    work      the words ask for work in his files or the terminal, and he has done nothing here yet
// → 'type' (Enter, in the terminal) | 'run' (a line's own button) | 'guess' | 'answer' | 'edit' | 'next'
const ASK = { open: 'guess', ready: 'answer', wrong: 'answer' };
export function workMove(f) {
  if (f.sent) return 'type';
  if (f.line) return 'run';
  if (f.step) return 'answer';
  if (ASK[f.question]) return ASK[f.question];
  if (f.late) return 'run';
  if (ASK[f.after]) return ASK[f.after];
  return f.work ? 'edit' : 'next';
}
