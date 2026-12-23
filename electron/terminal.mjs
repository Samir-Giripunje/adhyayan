// The one door to a terminal (bridge/terminal.mjs): messages between the app's own window and this process. There is no
// HTTP route and no socket, so no website and no other program can reach it. A message is taken only from the top
// frame of our own window while it shows our own address, and a terminal is opened only for an official course (the
// same gate as for running Python, bridge/python.mjs). The page names a folder below <home>/python/ and a tab, never
// a program or a command.
//
// Once this app has shown a course that is not official (bridge/trust.mjs), a script hidden in it could be in the page,
// so opening a terminal or typing into one needs the learner's own yes (bridge/consent.mjs).
import { createTerminals, TerminalError } from '../bridge/terminal.mjs';

export function setupTerminals({ app, ipcMain, getWindow, sameOrigin, server, home, code, log }) {
  const python = server.python;
  if (!python) return null;
  const send = (ev) => { const w = getWindow(); if (w && !w.isDestroyed() && sameOrigin(w.webContents.getURL())) w.webContents.send('adhy:term-event', ev); };
  const terminals = createTerminals({ home, code, python: python.home, log, emit: send });
  const offered = (course) => python.enabled && typeof course === 'string' && python.official(course);
  const fromApp = (e) => { const w = getWindow(); return !!w && e.sender === w.webContents && e.senderFrame === w.webContents.mainFrame && sameOrigin(e.senderFrame.url); };

  // The one question for programs on this computer (bridge/consent.mjs), shared with Run.
  const consent = server.consent;
  const allowed = async () => { if (consent && !(await consent.allow())) throw new TerminalError('closed_by_you', 'the terminal stays closed for now'); };

  const acts = {
    offered: (a) => offered(a.course),
    open: async (a) => {
      if (!offered(a.course)) throw new TerminalError('not_offered', 'a terminal is only for a course from the app’s own catalogue');
      await allowed();
      return terminals.open({ folder: a.folder, name: a.name, shell: a.shell, cols: a.cols, rows: a.rows });
    },
    // Keys sent before the yes are dropped, never kept: what a script typed while the dialog was up does not run.
    write: (a) => {
      if (!consent?.needed()) return terminals.write(a.id, a.data);
      const no = consent.refused();
      consent.allow();
      throw new TerminalError(no ? 'closed_by_you' : 'not_yet', 'the terminal needs your yes first');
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
