// A project's task as the desk shows it: a few words first, then its steps one after the other, each to be marked as
// done by the learner, and the files it works with. The task is written as one text (the unit file's
// capstone.prompt_md); its bold headings say where a step begins. Pure; tests/core/project-steps.test.js.
import { validPath, folderList, lessonPath } from './files.js';
import { fenceWords } from './codekind.js';
import { parseFlowchart, diagramWords } from './mermaid.js';
import { projectText } from './project.js';

// The paragraphs of a text. A fence is never cut, whatever stands in it; one that begins at the margin is a paragraph of
// its own, with or without an empty line around it.
export function paragraphs(md) {
  const out = [];
  let now = [];
  let fence = null;
  const end = () => { if (now.length) out.push(now.join('\n')); now = []; };
  for (const line of String(md || '').replace(/\r\n?/g, '\n').split('\n')) {
    const [, before, mark] = /^(\s*)(`{3,}|~{3,})/.exec(line) || [];
    if (fence) {
      now.push(line);
      if (mark && mark[0] === fence.mark[0] && mark.length >= fence.mark.length) { if (fence.own) end(); fence = null; }
      continue;
    }
    if (mark) { fence = { mark, own: !before }; if (fence.own) end(); now.push(line); continue; }
    if (line.trim()) now.push(line); else end();
  }
  end();
  return out;
}

const STEP = /^\*\*Step (\d+)\.\s*([^*]*?)\*\*\s*/;
// Something to do before step 1 or after the last one is a step too; what only explains stays with the words.
const DO = /^\*\*(Set up|First, see it|Before you finish|Afterwards|Now make it yours)\b([^*]*)\*\*\s*/;
const OPTIONAL = /^(\*|_)*If you (like|took|want)\b/;
const bare = (s) => s.replace(/[.:,]\s*$/, '').trim();

// "**Step 3.** `print(track)` shows the title: …" has no name of its own: a short first sentence is taken for one.
function named(rest) {
  const first = /^([^\n]*?[^\s.])\.(?=\s|$)/.exec(rest)?.[1];
  return first && first.length <= 64 && !/\be\.g$/.test(first) ? { title: first, rest: rest.slice(first.length + 1).trim() } : null;
}

// A task written as one numbered list ("1. Write a decorator …  2. Put …"): each line of it is a step.
const ITEM = /^(\d+)\.\s+/;
function numbered(p) {
  const lines = p.split('\n');
  if (!ITEM.test(p) || lines.filter((l) => ITEM.test(l)).length < 3) return [p];
  const out = [];
  for (const l of lines) {
    const n = ITEM.exec(l);
    if (!n) { out[out.length - 1] += `\n${l}`; continue; }
    const rest = l.slice(n[0].length), name = /^\*\*([^*]+)\*\*\s*/.exec(rest);
    out.push(name ? `**Step ${n[1]}. ${name[1]}** ${rest.slice(name[0].length)}` : `**Step ${n[1]}.** ${rest}`);
  }
  return out;
}

// → { lead, steps: [{ title, md, group? }], after }
//   lead: the words before the first step · group: a heading that stands over some steps · after: what is not part of it
export function projectSteps(md) {
  let parts = paragraphs(md);
  if (!parts.some((p) => STEP.test(p))) parts = parts.flatMap(numbered);
  const lead = [];
  const steps = [];
  const after = [];
  let group = null;
  let over = false; // past the last step: files to copy, extras
  const last = parts.findLastIndex((p) => STEP.test(p) || DO.test(p));
  parts.forEach((p, i) => {
    const step = STEP.exec(p);
    const heads = /^\*\*[^*`]+\*\*$/.test(p) && STEP.test(parts[i + 1] || ''); // a heading over the steps that follow
    const extra = !step && !heads && DO.exec(p);
    if (step || (extra && (steps.length || /^(Set up|First, see it)/.test(extra[1])))) {
      const rest = p.slice((step || extra)[0].length).trim();
      const own = bare(step ? step[2] : extra[1] + extra[2]);
      const first = own ? null : named(rest);
      const title = own || first?.title || `Step ${step[1]}`;
      const text = first ? first.rest : rest;
      steps.push({ title, md: [text && /^[a-z]/.test(text) && extra ? text[0].toUpperCase() + text.slice(1) : text].filter(Boolean), ...(group ? { group } : {}) });
      group = null;
    } else if (!steps.length) lead.push(p);
    else if (heads) group = bare(p.slice(2, -2));
    else if (over || (i > last && (/^\*\*/.test(p) || OPTIONAL.test(p)))) { over = true; after.push(p); } else steps.at(-1).md.push(p);
  });
  return { lead: lead.join('\n\n'), steps: steps.map((s) => ({ ...s, md: s.md.join('\n\n') })), after: after.join('\n\n') };
}

// A text in the parts the desk draws: words, and every fence as a piece of code of its own. A fence inside a list
// belongs to its line and stays with it.
// terminal: the page's own (capstone.terminal), for commands that go to it. Boxes for one system after another stand as
// one, and he sees his. A flowchart written as text (```mermaid) stands as the picture it means; one that cannot be read
// stays what it is.
function drawing(src) {
  try {
    const { direction, nodes, edges } = parseFlowchart(src);
    const name = (id) => nodes.find((n) => n.id === id).label;
    return { type: 'diagram', kind: 'flow', alt: edges.map((e) => `${name(e.from)} → ${name(e.to)}${e.label ? `: ${e.label}` : ''}`).join('. '), spec: { direction: /^(LR|RL)$/.test(direction) ? 'LR' : 'TB', nodes, edges: edges.map(({ from, to, label, both }) => ({ from, to, ...(label ? { label } : {}), ...(both ? { dir: 'both' } : {}) })) } };
  } catch { return null; }
}
export function mdBlocks(md, terminal = null) {
  const out = [];
  for (const p of paragraphs(md)) {
    const f = /^(`{3,}|~{3,})([^\n`]*)\n([\s\S]*?)\n?\1`*\s*$/.exec(p);
    if (f) {
      const { lang, name, send, system, tab } = fenceWords(f[2]);
      const drawn = lang === 'mermaid' && drawing(f[3]);
      if (drawn) { out.push(drawn); continue; }
      if (lang === 'mermaid') { out.push({ type: 'prose', md: ['The diagram, in words:', '', ...diagramWords(f[3]).map((l) => `- ${l}`)].join('\n') }); continue; }
      const above = out.at(-1);
      const file = /^\*\*`([^`]+)`\*\*$/.exec(above?.md || '')?.[1]; // its name, on a line of its own, goes onto the box
      if (file) out.pop();
      const box = { type: 'code', lang: lang || 'text', code: f[3], ...(file || name ? { name: file || name } : {}), ...(send && terminal ? { send } : {}), ...(send && tab && terminal ? { terminal: { name: tab, folder: terminal.folder } } : {}) };
      if (!system) { out.push(box); continue; }
      const same = above?.type === 'systems' ? above.variants : null;
      if (same?.at(-1).system === system) same.at(-1).blocks.push(box);
      else if (same && !same.some((v) => v.system === system)) same.push({ system, blocks: [box] });
      else out.push({ type: 'systems', variants: [{ system, blocks: [box] }] });
    } else if (out.at(-1)?.type === 'prose' && !/^\*\*`[^`]+`\*\*$/.test(p)) out.at(-1).md += `\n\n${p}`;
    else out.push({ type: 'prose', md: p });
  }
  return out;
}

// The files on the desk: [{ folder, name, code, open, look }].
//   the unit file may name them (capstone.files, the shape a lesson's screen has, and `look: true` for one that is only
//   looked at, or `look: 'if-there'` with `from` for one he may not have: project.js shows it only when it exists); otherwise they are read from the task: the program he writes, the files it gives him to start from, and
//   a file "in the tab beside it".
// code: the course is one of programs, so there is a file even where the task names none (undefined: its words decide)
export function projectFiles(capstone, code) {
  const md = String(capstone?.prompt_md || '');
  const good = (f) => { try { folderList(f.folder); return validPath(f.name); } catch { return false; } };
  if (Array.isArray(capstone?.files) && capstone.files.length) {
    return capstone.files.flatMap((f) => { try { return [{ ...lessonPath(f.path, [capstone.terminal?.folder]), code: f.code ?? null, open: !!f.open, look: f.look === 'if-there' ? f.look : !!f.look, ...(f.from ? { from: f.from } : {}) }]; } catch { return []; } });
  }
  const folder = /\bnew folder `([\w-]+)`/i.exec(md)?.[1] || 'reports';
  const starters = [...md.matchAll(/^\*\*`([\w-]+\.\w+)`\*\*\s*\n+```\w*\n([\s\S]*?)\n```/gm)].map((m) => ({ name: m[1], code: `${m[2]}\n` }));
  const beside = [...md.matchAll(/`([\w-]+\.py)` in the tab beside it/g)].map((m) => m[1]);
  const own = [/(?:write it in|program is|Write one new file,|Keep your program,) `([\w-]+\.py)`/i, /\bIn `([\w-]+\.py)`/, /`([\w-]+\.py)`/].map((re) => re.exec(md)?.[1]).find((n) => n && !beside.includes(n)) || (code ?? /\bPython\b|\bscript\b|\bprogram\b/.test(md) ? 'project.py' : null);
  const list = [...(own && !starters.some((s) => s.name === own) ? [{ name: own, code: null }] : []), ...starters, ...beside.map((name) => ({ name, code: null, look: true }))];
  return list.map((f, i) => ({ folder, name: f.name, code: f.code, open: f.name === own || (!own && !i), look: !!f.look })).filter(good);
}

// A step that asks for words of his own gets a place to write them.
export const asksWords = (step) => /\b(few sentences|in a sentence|in one sentence|write down|answer each)\b/i.test(`${step.title} ${step.md}`);

// ── how far he is ──
// kept: what the draft holds, { steps: { 0: true } }
export const stepsDone = (steps, kept) => steps.map((_, i) => !!kept?.steps?.[i]);
// The step in front: the first that is not done.
export const stepNow = (done) => { const i = done.indexOf(false); return i < 0 ? null : i; };

// His next move. f: the program's facts (own-files.js), and
//   all: every step is done · ran: the program has run to its end since this step was opened · empty: nothing is written
// and, where the app has a terminal and the project asks for it (shell), nothing runs here: he runs it there.
//   sent: a line stands there and waits for his Enter · line: the open step has a line still to be put there
//   ran: an Enter went to the terminal since this step was opened
export function projectMove(f) {
  if (f.shell) return f.sent ? 'type' : f.all ? 'next' : f.line ? 'run' : f.empty || !f.ran ? 'edit' : 'answer';
  if (f.waiting) return 'type';
  if (f.running) return 'run';
  if (f.how === 'error' && f.fresh && !f.stale) return 'line';
  if (f.all) return 'next';
  if (f.how === 'error' && !f.stale) return 'line';
  if (f.empty) return 'edit';
  if (f.how && !f.stale && f.how !== 'broken') return f.ran ? 'answer' : 'edit';
  return 'run';
}

// ── a project of words ── (a design, answered on paper and in the box beside the task: no file and no terminal)
export const isWordProject = (capstone, code) => !capstone?.terminal && !projectFiles(capstone, code).length;
// Its text with the name of every part as a heading: "**Part 2. The move.** The front door …" → [{ head, md }]
export function partsOf(md) {
  const out = [];
  for (const p of paragraphs(md)) {
    const m = /^\*\*([^*\n]{3,70})\*\*(?=\s|$)/.exec(p);
    const named = m && !/^`/.test(m[1]);
    if (named || !out.length) out.push({ head: named ? bare(m[1]) : null, md: [named ? p.slice(m[0].length).trim() : p] }); else out.at(-1).md.push(p);
  }
  return out.map((x) => ({ ...x, md: x.md.filter((p) => p && p !== '---').join('\n\n') }));
}

// How the task numbers its own parts ("Part 1", "Step 1"), for the first line of the answer page; null when it does not.
export const firstPartName = (parts) => parts.map((p) => /^(Part|Step|Task|Stage)\s+\d+/i.exec(p.head || '')?.[0]).find(Boolean) || null;

// A project of words goes step by step when its task and its good answer are both cut at the same headings,
// **Step N. Title** or **Part N. Title**: he writes under one step, compares with that step's answer only, and goes on.
const WORD_STEP = /^\*\*(?:Step|Part) (\d+)(?![\d\w])[.:]?\s*([^*\n]*?)\*\*\s*/;
const EXTRA = /^\*\*If (you|there)\b/; // "If you have time": not a step's, it stands at the end

// → { lead, chunks: [{ n, title, md }], after }
function cutWords(md) {
  const parts = paragraphs(md).filter((p) => p !== '---');
  const lead = [];
  const chunks = [];
  const after = [];
  for (const p of parts) {
    const head = WORD_STEP.exec(p);
    if (head && !after.length) {
      const rest = p.slice(head[0].length).trim();
      const first = head[2] ? null : named(rest);
      chunks.push({ n: Number(head[1]), title: bare(head[2]) || first?.title || `Step ${head[1]}`, own: first ? first.rest : rest, head: p, md: [first ? first.rest : rest].filter(Boolean) });
    } else if (after.length || (chunks.length && EXTRA.test(p))) after.push(p);
    else if (chunks.length) chunks.at(-1).md.push(p);
    else lead.push(p);
  }
  return { lead: lead.join('\n\n'), chunks, after: after.join('\n\n') };
}

// → { steps: [{ n, title, md, answer }], lead, after, answerLead, answerAfter } or null: the page has one answer for it all.
// missing: the numbers of the steps that have no answer of their own (only when the task is cut in steps and there is one).
export function wordSteps(capstone) {
  const task = cutWords(projectText(capstone).task);
  const numbers = task.chunks.map((c) => c.n);
  if (task.chunks.length < 2 || numbers.some((n, i) => i && n <= numbers[i - 1]) || !String(capstone?.answer_md || '').trim()) return null;
  const answer = cutWords(capstone.answer_md);
  const of = new Map(answer.chunks.map((c) => [c.n, c]));
  const missing = numbers.filter((n) => !of.has(n));
  const sound = !missing.length && answer.chunks.map((c) => c.n).join() === numbers.join();
  if (!sound) return { missing: missing.length ? missing : numbers, steps: null };
  return {
    missing: [],
    lead: task.lead, after: task.after, answerLead: answer.lead, answerAfter: answer.after,
    steps: task.chunks.map((c) => {
      const good = of.get(c.n);
      // (a heading with words of its own behind it stays as it is written; a line that only names the step goes)
      return { n: c.n, title: c.title, md: c.md.join('\n\n'), answer: [...(good.own ? [good.head] : []), ...good.md.slice(good.own ? 1 : 0)].join('\n\n') };
    }),
  };
}
