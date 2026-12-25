// The worker's side of app/py.js (app/py-pyodide.js speaks to it): runs app/py-door.py in the worker's Python and posts
// what happens. Loaded into app/py-worker.js, whose Python and helpers it uses.
let doorLoaded = null;

function loadDoor(pyodide) {
  doorLoaded ||= fetch('py-door.py').then((r) => { if (!r.ok) throw new Error(`py-door.py: ${r.status}`); return r.text(); })
    .then((src) => { pyodide.runPython(src); }).catch((e) => { doorLoaded = null; throw e; });
  return doorLoaded;
}

// Output is gathered until a line is whole (or something else happens), so print("a", "b") is one message.
function doorSink(id) {
  let held = null;
  const post = (ev) => postMessage({ type: 'door', id, kind: 'ev', ev });
  const flush = () => { if (held) { post(held); held = null; } };
  const same = (a, b) => a.stream === b.stream && a.line === b.line && a.from === b.from;
  return {
    flush,
    line: (n, round) => { flush(); post({ type: 'line', n, round }); },
    out: (text, stream, line, from) => {
      const ev = { type: 'out', text, stream, line: line ?? null, ...(from ? { from } : {}) };
      if (held && !same(held, ev)) flush();
      if (held) held.text += text; else held = ev;
      if (held.text.endsWith('\n') || held.text.length > 2000) flush();
    },
    names: (at, json) => { flush(); post({ type: 'names', at, values: JSON.parse(json) }); },
    flood: () => { flush(); postMessage({ type: 'door', id, kind: 'flood' }); },
  };
}

self.doorMessage = async (pyodide, m) => {
  const { id, door } = m;
  const post = (kind, extra) => postMessage({ type: 'door', id, kind, ...extra });
  if (!pyodide) return post('failed', { unavailable: true, message: 'Python could not be loaded. Check the connection and try again.' });
  const sink = doorSink(id);
  try {
    await loadDoor(pyodide);
    if (door === 'run') {
      const r = m.req;
      if (/\bsqlite3\b/.test([r.code, ...(r.given || []).map((g) => g.code)].join('\n'))) await loadSqlite();
      post('begin');
      const run = pyodide.globals.get('__adhy_door');
      const json = run(r.code, r.file, JSON.stringify((r.given || []).map(({ name, code }) => ({ name, code }))), r.starter || '', r.trace !== false, r.depth, JSON.stringify(r.typed || []), sink);
      run.destroy();
      sink.flush();
      return post('end', { result: JSON.parse(json) });
    }
    if (door === 'prompt-open') {
      pyodide.globals.get('__adhy_prompt_open')();
      return post('ready');
    }
    if (door === 'prompt-cancel') {
      pyodide.runPython('__adhy_console.resetbuffer()');
      return post('pushed', { state: 'ready' });
    }
    if (door === 'prompt-line') {
      if (/\bsqlite3\b/.test(m.line)) await loadSqlite();
      post('begin');
      const push = pyodide.globals.get('__adhy_prompt_push');
      const state = push(m.line, sink);
      push.destroy();
      sink.flush();
      return post('pushed', { state });
    }
  } catch (e) {
    sink.flush();
    post('failed', { message: String(e) });
  }
};
