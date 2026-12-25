// What a screen or a question is ABOUT, when it has no program to run and no picture: a piece of code and what it
// printed, a table, a worked example, the commands to type. That stands on the right, where the program stands on other
// screens; the words that explain it stay on the left. This is the one place that decides it, by the kind of block, for
// lessons, practice and tests and for every look. Pure; tests/core/board.test.js.
import { blockKind, joinsAbove } from './codekind.js';
import { paragraphs, mdBlocks } from './project-steps.js';
import { PAPER_NAMES } from './paper.js';

const mdOf = (b) => (Array.isArray(b?.md) ? b.md.join('\n') : String(b?.md || ''));
const TABLE = /^\|.*\|[ \t]*\n\|[ :|-]+\|[ \t]*(\n|$)/;
const cells = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

// A table written in Markdown → a table block
const tableOf = (p) => { const [head, , ...rows] = p.trim().split('\n').map(cells); return { type: 'table', head, rows }; };

// The words of a block in parts: a fence or a table on its own is something to look at, also when it was written into the text
function parts(entry) {
  const md = mdOf(entry.block);
  if (entry.block.type !== 'prose' || !/^(`{3,}|~{3,}|\|)/m.test(md)) return [entry];
  const out = mdBlocks(md).flatMap((b) => {
    if (b.type !== 'prose') return [b];
    const list = [];
    for (const p of paragraphs(b.md)) {
      if (TABLE.test(p)) list.push(tableOf(p));
      else if (list.at(-1)?.type === 'prose') list.at(-1).md += `\n\n${p}`;
      else list.push({ type: 'prose', md: p });
    }
    return list;
  });
  return out.length < 2 ? [{ ...entry, block: out[0] || entry.block }] : out.map((block, k) => ({ ...entry, block, part: k }));
}

const holdsCode = (b) => (b.variants || []).some((v) => (v.blocks || []).some((x) => x.type === 'code') || /^`{3}/m.test(mdOf(v)));
export const isToLookAt = (b) => ['code', 'table', 'compare', 'worked_example', 'round', 'round-review', 'paper'].includes(b?.type) || (b?.type === 'systems' && holdsCode(b));

const NAMES = { python: 'The code', printed: 'What it prints', error: 'The error', session: 'The terminal', shell: 'The commands' };
// a text in a box, by what it is
const FILES = { sql: 'The query', http: 'The request', text: 'The text', csv: 'The file' };
const nameOf = (x) => (x.block.type === 'paper' ? PAPER_NAMES[x.block.form] : null) || ({ round: 'The round', 'round-review': 'Your minutes', table: 'The table', compare: 'The table', worked_example: 'The example', systems: 'The commands' })[x.block.type] || x.role?.name || (x.block.lang === 'text' && !x.block.kind ? 'The text' : null) || (x.role?.kind === 'file' ? FILES[x.role.format] || 'The code' : NAMES[x.role?.kind]) || 'The text';

// what a look may draw its ground by: 'python' (a program), 'words' (another text), 'table' or 'steps'
const kindIn = (x) => ({ paper: 'paper', round: 'words', 'round-review': 'table', table: 'table', compare: 'table', worked_example: 'steps', systems: 'words' })[x.block.type] || (x.role?.kind === 'python' ? 'python' : 'words');

// "It prints:" and "mypy says:" between a piece of code and what came of it: a label, not an explanation. It goes along.
const label = (b) => b?.type === 'prose' && /^[^\n]{1,40}:$/.test(mdOf(b).trim()) && mdOf(b).trim().split(/\s+/).length <= 4;

// "**Script A**" on a line of its own, right before a piece, is that piece's name: it goes with it, so that what the words
// and the choices call "Script A" is called so on the right too, whatever its place.
const NAME_LINE = /(^|\n\n)(\*\*[^*\n]{1,40}\*\*|#{2,4} [^\n]{1,40}?):?[ \t]*$/;
function named(words, piece) {
  const i = words.findIndex((x) => x.piece === piece) - 1;
  const before = words[i];
  if (before?.block?.type !== 'prose') return;
  const md = mdOf(before.block).trimEnd();
  const m = NAME_LINE.exec(md);
  if (!m) return;
  piece.title = piece.name = m[2].replace(/^#+ |\*\*|:$/g, '').trim();
  piece.own = true;
  const rest = md.slice(0, m.index).trimEnd();
  if (rest) words[i] = { ...before, block: { ...before.block, md: rest } };
  else words.splice(i, 1);
}

// A few lines of code, none wider than the words are, can stand among the words, where the sentence before introduces
// them: nothing then has to point across the page. Only when it is all the screen would put on the right, and no word of
// the screen says that it stands there.
const SHORT = { lines: 6, wide: 48 };
function standsInWords(pieces, words) {
  if (pieces.length !== 1 || !pieces[0].parts.every((x) => x.block.type === 'code')) return false;
  const lines = pieces[0].parts.flatMap((x) => String(Array.isArray(x.block.code) ? x.block.code.join('\n') : x.block.code || '').replace(/\n+$/, '').split('\n'));
  return lines.length <= SHORT.lines && lines.every((l) => l.length <= SHORT.wide) && !words.some((x) => /\b(on|to) the right\b|\bbeside\b/i.test(mdOf(x.block)));
}

// entries: [{ id, block }], a screen's text and blocks in their order
// stand: short code may stay among the words (a lesson's screen; elsewhere it keeps the right side)
// → { pieces: [{ n, name, parts: [entry] }]   what stands on the right; n: its number, when there are several
//               title: its own name, if it has one; is: python | words | table | steps
//     words:  [entry | { piece }] }           what stays on the left; { piece }: here one was taken out, and the words
//                                             show the way to it (there are several, or they end in a colon)
// An entry gets what the page needs to draw it: role and joins (core/codekind.js) and, cut out of a text, its part.
export function boardOf(entries, { stand = false } = {}) {
  const list = entries.flatMap(parts);
  const blocks = list.map((x) => x.block);
  const pieces = [];
  const words = [];
  list.forEach((entry, i) => {
    const x = entry.block.type === 'code' ? { ...entry, role: blockKind(blocks, i), joins: joinsAbove(blocks, i) } : entry;
    const said = label(blocks[i - 1]) && isToLookAt(blocks[i - 2]);
    if (label(x.block) && isToLookAt(blocks[i - 1]) && isToLookAt(blocks[i + 1])) pieces.at(-1).parts.push(x);
    else if (!isToLookAt(x.block)) words.push(x);
    else if (said || (i && isToLookAt(blocks[i - 1]))) pieces.at(-1).parts.push(x);
    else { const piece = { n: null, name: nameOf(x), title: x.block.type === 'compare' && x.block.title ? x.block.title : null, is: kindIn(x), parts: [x] }; pieces.push(piece); words.push({ piece }); }
  });
  if (stand && standsInWords(pieces, words)) {
    const own = pieces[0].parts;
    return { pieces: [], words: words.flatMap((x) => (x.piece ? own : [x])) };
  }
  if (pieces.length > 1) pieces.forEach((p, i) => { p.n = i + 1; named(words, p); });
  const led = (i) => /:[*_]*\s*$/.test(mdOf(words[i - 1]?.block));
  return { pieces, words: words.filter((x, i) => !x.piece || pieces.length > 1 || led(i)) };
}

// The same for a question of a practice or a test: its text, the code it is about, and what goes with it.
// taken: the right side already has the question's program (core/task.js besideOf), so nothing is moved out of the words:
// the message it stops with, or a table, would have nowhere to show.
export const boardOfItem = (item, md, code, taken) => {
  const list = [...(md ? [{ id: `${item.id}-text`, block: { type: 'prose', md } }] : []),
    ...(code ? [{ id: `${item.id}-code`, block: { type: 'code', lang: 'python', kind: 'python', code } }] : []),
    ...(item.context_md && item.kind !== 'trace' ? [{ id: `${item.id}-context`, block: { type: 'prose', md: item.context_md } }] : [])];
  return taken ? { pieces: [], words: list } : boardOf(list);
};

// Choices that are only the programs' names say which programs there are: no row of links to them above the choices.
const bare = (s) => String(s || '').replace(/[*`]/g, '').replace(/\.?\s*$/, '').trim();
export function namedByChoices(board, item) {
  const names = board.pieces.map((p) => bare(p.name));
  const said = (item.options || []).map((o) => bare(o.md));
  return board.pieces.length > 1 && said.length === names.length && said.every((s) => names.includes(s))
    ? { ...board, words: board.words.filter((x) => !x.piece) } : board;
}
