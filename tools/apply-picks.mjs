#!/usr/bin/env node
// Puts an author's choices for the end of a unit (which lessons end in writing, which sealed questions the unit test
// asks, and which task) into the content: "unit_test" in topic.json and "pick": true on the chosen sealed items.
//
//   node tools/apply-picks.mjs [--content <dir that holds atlas/>] <picks.json> [...]
//
// Picks file: { "<topic>": { "unit_test": "write"|"read", "A": [ids], "B": [ids], "task": { "A": id, "B": id } } }.
// Nothing else in a file changes (the text is edited in place, never re-written), and running it twice changes nothing
// the second time. A lesson's picks are the whole list: a "pick" the file no longer names is taken off. A lesson whose
// entry has "task_waits_for" gets no task. An id the content doesn't have is reported and the exit code is 1.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `"pick": true` right after the item's id, indented like it.
export function addPick(text, id) {
  const re = new RegExp(`([ \\t]*)("id"\\s*:\\s*"${esc(id)}")`);
  return text.replace(re, (_, pad, idPart) => `${pad}${idPart},${/\n[ \t]*$/.test(text.slice(0, text.search(re) + pad.length)) ? `\n${pad}` : ' '}"pick": true`);
}

export function dropPick(text, id) {
  const at = text.search(new RegExp(`"id"\\s*:\\s*"${esc(id)}"`));
  if (at < 0) return text;
  // the item's own "pick" is the first one after its id and before the next item's id
  const next = text.slice(at + 4).search(/"id"\s*:\s*"[^"]*\/[^"]*"/);
  const end = next < 0 ? text.length : at + 4 + next;
  const part = text.slice(at, end).replace(/,[ \t]*\r?\n?[ \t]*"pick"\s*:\s*(true|false)|"pick"\s*:\s*(true|false)\s*,[ \t]*\r?\n?[ \t]*/, '');
  return text.slice(0, at) + part + text.slice(end);
}

export function setUnitTest(text, value) {
  if (/"unit_test"\s*:/.test(text)) return text.replace(/("unit_test"\s*:\s*)"[^"]*"/, `$1"${value}"`);
  // beside the lesson's mode, which it goes with
  const re = /([ \t]*)("mode"\s*:\s*"[^"]*")/;
  const m = re.exec(text) || /([ \t]*)("title"\s*:\s*"(?:[^"\\]|\\.)*")/.exec(text);
  if (!m) return null;
  const own = /\n[ \t]*$/.test(text.slice(0, m.index + m[1].length));
  return `${text.slice(0, m.index)}${m[1]}${m[2]},${own ? `\n${m[1]}` : ' '}"unit_test": "${value}"${text.slice(m.index + m[0].length)}`;
}

export function chosenIds(entry, form) {
  const task = entry.task_waits_for ? null : entry.task?.[form];
  return [...(entry[form] || []), ...(task ? [task] : [])];
}

// Returns { changed: [paths], problems: [strings] }.
export function applyPicks(picks, root, { write = true } = {}) {
  const changed = [], problems = [];
  const save = (file, before, after, check) => {
    if (after === before) return;
    check(JSON.parse(after), JSON.parse(before));
    if (write) writeFileSync(file, after);
    changed.push(file);
  };
  for (const [topic, entry] of Object.entries(picks)) {
    const dir = join(root, 'atlas', 'topics', topic);
    const topicFile = join(dir, 'topic.json');
    if (!existsSync(topicFile)) { problems.push(`${topic}: no such lesson in ${root}`); continue; }
    if (entry.unit_test != null) {
      if (!['write', 'read'].includes(entry.unit_test)) problems.push(`${topic}: unit_test is "write" or "read", not ${JSON.stringify(entry.unit_test)}`);
      else {
        const before = readFileSync(topicFile, 'utf8');
        const after = setUnitTest(before, entry.unit_test);
        if (after == null) problems.push(`${topic}: topic.json has no "mode" or "title" to put unit_test beside`);
        else save(topicFile, before, after, (x, y) => { if (JSON.stringify({ ...x, unit_test: undefined }) !== JSON.stringify({ ...y, unit_test: undefined })) throw new Error(`${topicFile}: the edit would change more than unit_test`); });
      }
    }
    for (const form of ['A', 'B']) {
      const file = join(dir, 'sealed', `${form}.json`);
      const want = chosenIds(entry, form);
      if (!existsSync(file)) { if (want.length) problems.push(`${topic}: no sealed form ${form}`); continue; }
      const before = readFileSync(file, 'utf8');
      const items = JSON.parse(before);
      let after = before;
      for (const id of want) if (!items.some((x) => x.id === id)) problems.push(`${topic}: form ${form} has no item ${id}`);
      for (const it of items) {
        if (want.includes(it.id) && it.pick !== true) after = addPick(after, it.id);
        else if (!want.includes(it.id) && it.pick != null) after = dropPick(after, it.id);
      }
      save(file, before, after, (x, y) => {
        const strip = (xs) => JSON.stringify(xs.map(({ pick, ...rest }) => rest));
        if (strip(x) !== strip(y)) throw new Error(`${file}: the edit would change more than "pick"`);
        const picked = x.filter((i) => i.pick === true).map((i) => i.id).sort();
        const should = y.map((i) => i.id).filter((i) => want.includes(i)).sort();
        if (JSON.stringify(picked) !== JSON.stringify(should)) throw new Error(`${file}: the picks did not land as asked`);
      });
    }
  }
  return { changed, problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  let root = fileURLToPath(new URL('..', import.meta.url));
  const at = args.indexOf('--content');
  if (at >= 0) { root = resolve(args[at + 1]); args.splice(at, 2); }
  if (!args.length) { console.error('usage: node tools/apply-picks.mjs [--content <dir>] <picks.json> [...]'); process.exit(2); }
  let bad = 0;
  for (const f of args) {
    const r = applyPicks(JSON.parse(readFileSync(f, 'utf8')), root);
    console.log(`${f}: ${r.changed.length} file${r.changed.length === 1 ? '' : 's'} changed`);
    for (const p of r.problems) console.error(`  ${p}`);
    bad += r.problems.length;
  }
  process.exit(bad ? 1 : 0);
}
