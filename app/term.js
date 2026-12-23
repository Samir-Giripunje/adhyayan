// The one door to the terminals, with no look in it (app/views/terminal.js draws them). Behind it is the desktop app
// (electron/terminal.mjs); in a plain browser available() is false and nothing else does anything.
//
//     if (!(await offered(course))) …show the words for the learner's own terminal instead…
//     const tab = await open(course, { name: 'shop', folder: 'dbwork' })   // { id, name, folder, path, shell, busy, running, ended, notice }
//     await sendLine(course, { name: 'shop', folder: 'dbwork' }, 'python3 serve.py')  // opens it if needed; never presses Enter
//     write(id, data)   resize(id, cols, rows)   close(id, { force })   list()   onEvent(f) → stop()
//     events: {type:'data',id,data} {type:'state',id,busy,running} {type:'exit',id,code} {type:'tabs',tabs} {type:'show',id} {type:'closed'}
// Once the app has shown a course that is not official, open, write, insert and attach wait for the learner's yes in a
// system dialog; after a no they fail with code 'closed_by_you' and CLOSED as the words (TerminalDock shows them).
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
export const write = (id, data) => call('write', { id, data });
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
}
