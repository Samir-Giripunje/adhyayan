// Gives a page of the test app what the desktop app has. The files are the page's own store under the name of a disk; the
// shell behind the bridge is a small one that only knows how to answer. Real shells: tests/core/terminal.test.js.
// A folder on the disk and a terminal, as the desktop app has them.
export const likeTheApp = ({ shell }) => async (page) => page.evaluate(async (withShell) => {
  const files = await import('./app/files.js');
  files.useStore({ ...files.browserStore(), kind: 'disk', dir: '/home/ravi/Adhyayan/python' });
  if (!withShell) return;
  const on = new Set();
  const tell = (e) => { for (const f of on) f(e); };
  const tabs = [];
  const typed = (window.__typed = []);
  const out = (t, data) => { t.backlog += data; tell({ type: 'data', id: t.id, data }); };
  const prompt = (t) => `${t.folder} $ `;
  const state = (t, running) => { Object.assign(t, { busy: !!running, running: running || null }); tell({ type: 'state', id: t.id, busy: t.busy, running: t.running }); };
  const seen = ({ backlog, line, ...t }) => t;
  const by = (id) => tabs.find((t) => t.id === id);
  const acts = {
    offered: () => true,
    list: () => tabs.map(seen),
    open: ({ name, folder }) => {
      const had = tabs.find((t) => t.name === name && t.folder === folder && !t.ended);
      if (had) return { ...seen(had), reused: true };
      const t = { id: `t${tabs.length + 1}`, name, folder, path: `/home/ravi/Adhyayan/python/${folder}`, shell: 'zsh', busy: false, running: null, ended: false, notice: null, line: '', backlog: '' };
      t.backlog = prompt(t);
      tabs.push(t);
      tell({ type: 'tabs', tabs: tabs.map(seen) });
      return seen(t);
    },
    attach: ({ id }) => ({ backlog: by(id).backlog }),
    insert: ({ id, text }) => { const t = by(id); t.line += text; out(t, text); },
    write: ({ id, data }) => {
      const t = by(id);
      if (data === '\x03') { out(t, `^C\r\n${prompt(t)}`); state(t, null); return; }
      if (!/\r/.test(data)) { t.line += data; out(t, data); return; }
      typed.push(`${t.name}: ${t.line}`);
      const { line } = t;
      t.line = '';
      if (/serve/.test(line)) { out(t, '\r\nListening on port 8791\r\n'); state(t, 'serve.py'); } else if (line === 'exit') { t.ended = true; tell({ type: 'exit', id, code: 0 }); } else out(t, `\r\nsaid ${line.split(' ').length} words\r\n${prompt(t)}`);
    },
    close: ({ id, force }) => {
      const t = by(id);
      if (t.busy && !force) return { closed: false, running: t.running };
      tabs.splice(tabs.indexOf(t), 1);
      tell({ type: 'tabs', tabs: tabs.map(seen) });
      return { closed: true };
    },
    resize: () => {}, detach: () => {}, ack: () => {},
  };
  window.adhyDesktop = { platform: 'darwin', terminal: { call: async (act, a) => ({ ok: await acts[act](a || {}) }), on: (f) => { on.add(f); return () => on.delete(f); } } };
}, shell);
