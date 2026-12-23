// The one door to a terminal (bridge/terminal.mjs): messages between the app's own window and this process. There is no
// HTTP route and no socket, so no website and no other program can reach it. A message is taken only from the top
// frame of our own window while it shows our own address, and a terminal is opened only for an official course (the
// same gate as for running Python, bridge/python.mjs). The page names a folder below <home>/python/ and a tab, never
// a program or a command.
//
// Once this app has shown a course that is not official (bridge/trust.mjs), a script hidden in it could be in the page,
// so opening a terminal or typing into one needs the learner's own yes, in a dialog of the system that no page can
// answer. Asked once per launch; No keeps it closed until the next.
import { createTerminals, TerminalError } from '../bridge/terminal.mjs';

// The words of the dialog. `why`: what the app saw (bridge/trust.mjs).
export function consentBox(why) {
  const saw = why.kind === 'file' ? 'a course file that was opened by hand'
    : why.kind === 'catalogue' ? 'courses from another catalogue address'
      : 'course files that did not come, as they are, from its own catalogue (a course from a file or one built here, or a file changed on this computer)';
  return {
    type: 'warning', buttons: ['Keep it closed', 'Open the terminal'], defaultId: 0, cancelId: 0, noLink: true,
    message: 'Let Adhyayan open a terminal?',
    detail: `${why.before ? 'At an earlier start, this' : 'This'} app showed ${saw}.\n\nA terminal can do anything on this computer that you can. A course made by someone else could hold hidden instructions that type into it.\n\nSay yes only if you trust where your courses came from. You will be asked again the next time you start Adhyayan.`,
  };
}

export function setupTerminals({ app, ipcMain, getWindow, sameOrigin, server, home, code, log, ask }) {
  const python = server.python;
  if (!python) return null;
  const send = (ev) => { const w = getWindow(); if (w && !w.isDestroyed() && sameOrigin(w.webContents.getURL())) w.webContents.send('adhy:term-event', ev); };
  const terminals = createTerminals({ home, code, python: python.home, log, emit: send });
  const offered = (course) => python.enabled && typeof course === 'string' && python.official(course);
  const fromApp = (e) => { const w = getWindow(); return !!w && e.sender === w.webContents && e.senderFrame === w.webContents.mainFrame && sameOrigin(e.senderFrame.url); };

  // ask(why) → true for yes. Without it (or without a window) the answer is no.
  const trust = server.trust;
  let answer = null, asking = null;
  const needsYes = () => !!trust?.exposed() && answer !== true;
  const consent = () => {
    if (!needsYes()) return Promise.resolve(true);
    if (answer === false) return Promise.resolve(false);
    asking ||= Promise.resolve().then(() => ask(trust.exposed())).then((yes) => (answer = yes === true), (e) => { log(`[terminal] asking: ${e?.message || e}`); return false; })
      .finally(() => { asking = null; });
    return asking;
  };
  const allowed = async () => { if (!(await consent())) throw new TerminalError('closed_by_you', 'the terminal stays closed for now'); };

  const acts = {
    offered: (a) => offered(a.course),
    open: async (a) => {
      if (!offered(a.course)) throw new TerminalError('not_offered', 'a terminal is only for a course from the app’s own catalogue');
      await allowed();
      return terminals.open({ folder: a.folder, name: a.name, shell: a.shell, cols: a.cols, rows: a.rows });
    },
    // Keys sent before the yes are dropped, never kept: what a script typed while the dialog was up does not run.
    write: (a) => {
      if (!needsYes()) return terminals.write(a.id, a.data);
      const before = answer;
      consent();
      throw new TerminalError(before === false ? 'closed_by_you' : 'not_yet', 'the terminal needs your yes first');
    },
    insert: async (a) => { await allowed(); return terminals.insert(a.id, a.text); },
    resize: (a) => terminals.resize(a.id, a.cols, a.rows),
    close: (a) => terminals.close(a.id, { force: a.force === true }),
    list: () => terminals.list(),
    attach: async (a) => { await allowed(); return terminals.attach(a.id); },
    detach: (a) => terminals.detach(a.id),
    ack: (a) => terminals.ack(a.id, a.n),
  };
  ipcMain.handle('adhy:term', async (e, act, args) => {
    if (!fromApp(e) || !Object.hasOwn(acts, act)) return { error: { code: 'refused', message: 'refused' } };
    try { return { ok: await acts[act](args && typeof args === 'object' ? args : {}) }; } catch (err) {
      if (!err.code) log(`[terminal] ${act}: ${err.stack || err}`);
      return { error: { code: err.code || 'error', message: String(err.message || err) } };
    }
  });
  // a page that is reloading or going elsewhere is not watching any more
  app.on('web-contents-created', (_e, contents) => contents.on('did-start-loading', () => terminals.detachAll()));
  getWindow()?.webContents.on('did-start-loading', () => terminals.detachAll());
  return terminals;
}
