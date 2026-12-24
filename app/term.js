// The one door to the terminals, with no look in it (app/views/terminal.js draws them). Behind it is the desktop app
// (electron/terminal.mjs); in a plain browser available() is false and nothing else does anything.
//
//     if (!(await offered(course))) …show the words for the learner's own terminal instead…
//     const tab = await open(course, { name: 'shop', folder: 'dbwork' })   // { id, name, folder, path, shell, busy, running, ended, notice }
//     await sendLine(course, { name: 'shop', folder: 'dbwork' }, 'python3 serve.py')  // opens it if needed; never presses Enter
//     write(id, data)   resize(id, cols, rows)   close(id, { force })   list()   onEvent(f) → stop()
//     events: {type:'data',id,data} {type:'state',id,busy,running} {type:'exit',id,code} {type:'tabs',tabs} {type:'show',id} {type:'closed'}
//             {type:'entered',id,line}: an Enter went to the shell, and what stood on its line then (app/views/terminal.js reads it)
//             {type:'held',id,message}: an Enter was not sent, because an open file was changed outside (app/filedoc.js)
// Once the app has shown a course that is not official, open, write, insert and attach wait for the learner's yes in a
// system dialog; after a no they fail with code 'closed_by_you' and CLOSED as the words (app/views/desk/shell.js shows them).
import { flushAll } from './filedoc.js';

const bridge = () => (typeof window !== 'undefined' && window.adhyDesktop?.terminal) || null;
export const available = () => !!bridge();

// Said when the learner answered no to the app's question (electron/terminal.mjs), until the app is started again.
export const CLOSED = 'The terminal stays closed for now, as you chose. Your lessons and your files are as they were. To be asked again, quit Adhyayan and open it once more.';
let closed = false;
export const closedByYou = () => closed;

async function call(act, args) {
  const b = bridge();
  if (!b) throw Object.assign(new Error('A terminal needs the desktop app.'), { code: 'no_desktop' });
  const r = await b.call(act, args);
  if (r?.error?.code === 'closed_by_you') { closed = true; tell({ type: 'closed' }); throw Object.assign(new Error(CLOSED), { code: r.error.code }); }
  if (r?.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
  return r?.ok;
}

const listeners = new Set();
let heard = null;
const tell = (ev) => { for (const f of [...listeners]) { try { f(ev); } catch (e) { console.error(e); } } };
export function onEvent(f) {
  listeners.add(f);
  heard ||= bridge()?.on(tell) || null;
  return () => { listeners.delete(f); };
}

// A line a lesson may put on the terminal's line: one, printable, with nothing that presses a key.
export const cleanLine = (text) => {
  const line = String(text ?? '').replace(/\s+$/, '');
  return line && line.length <= 500 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(line) ? line : null;
};

export const offered = async (course) => { try { return available() && !!(await call('offered', { course })); } catch { return false; } };
export const open = (course, { name, folder, shell, cols, rows } = {}) => call('open', { course, name, folder, shell, cols, rows });
// What the learner types goes to the shell in order. An Enter waits until their open files are on disk (app/filedoc.js),
// so that `python3 serve.py` runs the text they see. If one of those files was changed outside, this Enter is held back
// once and the page is told ({ type: 'held', message }).
let writing = Promise.resolve();
// line: () → what stands on the terminal's line; asked for just before an Enter goes there, for the 'entered' event.
export const write = (id, data, { line } = {}) => {
  const next = writing.then(async () => {
    let out = data;
    if (/[\r\n]/.test(out)) {
      const held = await flushAll({ use: true }).catch(() => null);
      if (held) { tell({ type: 'held', id, message: `${held} Press Enter again to run what is on the disk.` }); out = out.split(/[\r\n]/)[0]; }
    }
    if (!out) return null;
    const shown = /[\r\n]/.test(out) ? `${line?.() ?? ''}${out.split(/[\r\n]/)[0]}` : null;
    const r = await call('write', { id, data: out });
    if (shown != null) tell({ type: 'entered', id, line: shown });
    return r;
  });
  writing = next.catch(() => {});
  return next;
};
export const insert = (id, text) => call('insert', { id, text });
export const resize = (id, cols, rows) => call('resize', { id, cols, rows });
export const close = (id, { force = false } = {}) => call('close', { id, force });
export const list = () => call('list', {});
export const attach = (id) => call('attach', { id });
export const detach = (id) => call('detach', { id });
export const ack = (id, n) => call('ack', { id, n });

// The press beside a command in a lesson: the tab is opened (or found), brought to the front, and the line is typed
// there. The learner presses Enter.
export async function sendLine(course, where, text) {
  const line = cleanLine(text);
  if (line == null) throw Object.assign(new Error('Only one line can be sent to the terminal.'), { code: 'bad_input' });
  await flushAll({ use: true }).catch(() => {});
  const tab = await open(course, where);
  tell({ type: 'show', id: tab.id });
  if (!tab.reused) await promptShown(tab.id);
  await insert(tab.id, line);
  return tab;
}

// A new shell takes a moment to print its first prompt; typed before it, the line would show twice.
async function promptShown(id, ms = 3000) {
  let stop = () => {};
  await new Promise((done) => {
    const t = setTimeout(done, ms);
    let seen = '';
    stop = onEvent((e) => { if (e.type === 'data' && e.id === id) { seen += e.data; if (/[$>] /.test(seen)) { clearTimeout(t); done(); } } });
    attach(id).then((a) => { seen += a.backlog; if (/[$>] /.test(seen)) { clearTimeout(t); done(); } }).catch(done);
  });
  stop();
  await new Promise((r) => setTimeout(r, 150)); // the prompt stands there a moment before the shell itself reads the line
}
