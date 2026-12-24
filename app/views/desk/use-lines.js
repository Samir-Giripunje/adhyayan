// What a page that is worked on in files and a terminal shares, whichever it is: a lesson screen (work-screen.js) and a
// unit's project (project.js). What this computer has, the lines that can be put into a terminal, and the boxes that are
// the text of a tab. What a line, a box and a terminal are: app/core/work.js.
import { useState, useEffect } from '../../lib.js';
import { tabFor, lineRun } from '../../core/work.js';
import { guessSystem } from '../../core/screens.js';
import { filesWhere } from '../../files.js';
import { flushAll } from '../../filedoc.js';
import { offered } from '../../term.js';
import { useShell } from './shell.js';

// The computer the app's own terminal runs on: known, not chosen. On Windows PowerShell, unless he has said Command Prompt.
export const thisSystem = (mine) => { const s = guessSystem(); return s.startsWith('windows') ? (mine === 'windows-cmd' ? mine : 'windows-ps') : s; };

// What this computer has: a folder on the disk for his files, and a terminal in the app. Asked again for every page;
// the answer of the last one is used meanwhile, so nothing is drawn twice.
const known = new Map();
export function usePlace(courseId, no) {
  const [place, setPlace] = useState(() => (no ? { files: false, shell: false } : known.get(courseId) || null));
  useEffect(() => {
    if (no) return undefined;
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

const plain = (t) => String(t ?? '').replace(/\s+$/gm, '').trim();

// lines, wants: core/work.js · ran(): { <line id>: true } the lines that were run, asked for when it matters ·
// onRan(id) · own, names: his files and what their tabs are called · system: null where the app has no terminal
// → { shell, sent, busy, entered, clear(), work }   work: what the boxes among the words get (words.js Code)
//   sent: the line that stands there and waits for Enter · busy: where a line could not be put, because something runs
//   entered: how many Enters went to a terminal on this page
export function useLines({ courseId, lines, wants, ran, onRan, own, names, system }) {
  const [sent, setSent] = useState(null);
  const [busy, setBusy] = useState(null);
  const [entered, setEntered] = useState(0);
  // every file of the page is on the disk before a terminal looks into the folder
  const made = () => flushAll({ use: true }).catch(() => {});
  const shell = useShell({ courseId, wants, before: made, onEntered(tab, text) {
    const l = lineRun(lines, tab.name, text, ran()) || (sent?.to.name === tab.name ? sent : null);
    setEntered((n) => n + 1);
    setBusy(null);
    if (l) onRan(l.id);
    if (sent?.to.name === tab.name) setSent(null);
  } });
  const send = async (l) => {
    setBusy(null);
    if (own.at < 0 && own.files.length) own.show(own.files[0].key); // the terminal stands under his files
    const how = await shell.send(l);
    if (how === 'sent') setSent(l);
    if (how === 'busy') setBusy(l.to);
  };
  // a box is one line only while his file really holds that text as he comes; a file of his own is another one
  const [same, setSame] = useState([]);
  useEffect(() => { if (own.ready) setSame(own.files.filter((f, i) => plain(own.programs[i].now()) === plain(f.code))); }, [own.ready]);
  const work = (next, waits) => ({
    send, system,
    tab: (b) => { const f = tabFor(b, same); return f && { name: names[own.files.indexOf(f)], show: () => own.show(f.key) }; },
    lines: (b) => (system ? lines.filter((l) => l.block === b).map((l) => ({ ...l, is: sent?.id === l.id ? 'sent' : ran()[l.id] ? 'ran' : 'todo', lit: next?.id === l.id, waits: waits(l) })) : null),
  });
  return { shell, sent, busy, entered, same, work, clear: () => setBusy(null) };
}

// Does this block hold that box (its own, or the one for his computer)?
export const mayHold = (b, box) => b === box || (b.type === 'systems' && b.variants.some((v) => v.blocks?.includes(box)));
