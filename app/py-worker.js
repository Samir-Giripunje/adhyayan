// Pyodide's core files come from app/vendor (npm run vendor, pinned in tools/vendor-manifest.json). A fresh clone
// without them falls back to the same pinned version on the CDN, with a console warning.
const LOCAL = new URL('vendor/pyodide-0.27.7/', self.location.href).href;
const CDN = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
const CORE = ['pyodide.js', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'];
// Python's sqlite3 module is not part of the runtime above: it is a package of its own, loaded only for a program that
// names it (below), so every other lesson starts as fast as without it.
const SQLITE = 'sqlite3-1.0.0-cp312-cp312-pyodide_2024_0_wasm32.whl';
// the run with line, print and name events (app/py.js)
importScripts('py-door.js');

async function pyodideBase() {
  const here = await Promise.all(CORE.map((f) => fetch(LOCAL + f, { method: 'HEAD' }).then((r) => r.ok, () => false)));
  if (here.every(Boolean)) return LOCAL;
  console.warn(`Adhyayan: Python (Pyodide) is missing from app/vendor (${CORE.filter((f, i) => !here[i]).join(', ')}), so it loads from the CDN (run npm run vendor to work offline).`);
  return CDN;
}

const HARNESS = `
import gc, sys, io, json, traceback, linecache, logging, warnings, os, shutil, tempfile, importlib

# stdout stays a plain StringIO: it is what checks judge, and a Python write() of ours would take a frame from every
# print (an endless recursion would end one call sooner). The error stream notes where in the output each write fell.
# The first lines a program prints are passed to the page as they are written, so that a program which never ends (and is
# then stopped from outside) still shows what it did. After those, the stream's own write takes over again.
PEEK_LINES = 20

def __adhy_peek(stream, send):
    left = [PEEK_LINES, 2000]
    plain = stream.write
    def write(s):
        n = plain(s)
        if s and getattr(stream, "learner", True) and left[0] > 0 and left[1] > 0:
            cut = s[:left[1]].splitlines(True)[:left[0]]
            send("".join(cut))
            left[0] -= sum(1 for x in cut if x.endswith(chr(10)))
            left[1] -= len(s)
            if left[0] <= 0 or left[1] <= 0:
                stream.write = plain
        return n
    stream.write = write
    return plain

class __AdhyErr(io.StringIO):
    def __init__(self, out):
        super().__init__()
        self.out = out
        self.marks = []
        self.learner = True
    def write(self, s):
        if s and self.learner:
            self.marks.append((self.out.tell(), s))
        return super().write(s)
    def writelines(self, lines):
        for s in lines:
            self.write(s)

# The two streams in the order written, as [["o" | "e", text], ...]; the last 8000 characters of it.
def __adhy_parts(text, marks):
    parts, at = [], 0
    def add(kind, s):
        if parts and parts[-1][0] == kind:
            parts[-1][1] += s
        elif s:
            parts.append([kind, s])
    for pos, s in marks:
        add("o", text[at:pos])
        add("e", s)
        at = max(at, pos)
    add("o", text[at:])
    left, kept = 8000, []
    for kind, s in reversed(parts):
        if left <= 0:
            break
        kept.append([kind, s[-left:]])
        left -= len(s)
    return kept[::-1]

# <shared with tools/stock-check.mjs, which runs this part too: no backslashes or backticks in it>
# Logging keeps its handlers and levels in the module, which outlives a run: a second run's basicConfig would do
# nothing and write to the first run's stream. Each run starts as a fresh program does.
def __adhy_log_state():
    loggers = [logging.root] + [x for x in logging.Logger.manager.loggerDict.values() if isinstance(x, logging.Logger)]
    return {x: (x.handlers[:], x.filters[:], x.level, x.propagate, x.disabled) for x in loggers}

def __adhy_log_reset(before):
    logging.captureWarnings(False)
    logging.disable(logging.NOTSET)
    for x, state in __adhy_log_state().items():
        handlers, filters, level, propagate, disabled = before.get(x, ([], [], logging.NOTSET, True, False))
        for h in x.handlers:
            if h not in handlers:
                h.close()
        x.handlers[:] = handlers
        x.filters[:] = filters
        x.setLevel(level)
        x.propagate, x.disabled = propagate, disabled

# Given files: a module or data that lies beside the learner's program (a library somebody else wrote, prices.csv), as
# [{"name", "code"}]; a name may hold one folder (stall/money.py), which is then a package. Each run finds them fresh in a folder of its own, which is the working folder and first on the
# import path while it runs; nothing of them stays afterwards. With no given files this does nothing.
class __AdhyShelf:
    def __init__(self, files):
        self.files = files or []
        self.dir = None

    def __enter__(self):
        if self.files:
            self.was, self.path, self.bytecode = os.getcwd(), sys.path[:], sys.dont_write_bytecode
            self.dir = os.path.realpath(tempfile.mkdtemp(prefix="adhy-given-"))
            sys.dont_write_bytecode = True
            os.chdir(self.dir)
            sys.path.insert(0, self.dir)
            self.lay()
        return self

    # Write them anew and forget every module loaded from them: the next import reads the file again.
    def lay(self):
        if not self.dir:
            return
        self.forget()
        for f in self.files:
            path = os.path.join(self.dir, *f["name"].split("/"))
            folder = os.path.dirname(path)
            if folder != self.dir:
                os.makedirs(folder, exist_ok=True)
                with open(os.path.join(folder, "__init__.py"), "a", encoding="utf-8"):
                    pass
            with open(path, "w", encoding="utf-8") as out:
                text = f["code"]
                out.write(text if text.endswith(chr(10)) else text + chr(10))
        importlib.invalidate_caches()

    def forget(self):
        names = {f["name"].split("/")[0].removesuffix(".py") for f in self.files if f["name"].endswith(".py")}
        inside = self.dir + os.sep
        for name, module in list(sys.modules.items()):
            if name.split(".")[0] in names or str(getattr(module, "__file__", None) or "").startswith(inside):
                del sys.modules[name]
        for path in [p for p in linecache.cache if p.startswith(inside)]:
            del linecache.cache[path]

    # Where a given program imports the learner's module, their file lies among the given ones, as part of its package: it
    # is never run as a script.
    def learner(self, name, text):
        self.files = [f for f in self.files if f["name"] != name] + [{"name": name, "code": text}]
        self.lay()

    # The given program that Run starts, ready to compile under its own name.
    def program(self, name):
        source = next(f["code"] for f in self.files if f["name"] == name)
        linecache.cache[name] = (len(source), None, source.splitlines(True), name)
        return compile(source, name, "exec")

    # A traceback and a message name a given file by its name, not by where it lay.
    def clean(self, text):
        return text.replace(self.dir + os.sep, "") if self.dir else text

    def __exit__(self, *gone):
        if self.dir:
            self.forget()
            sys.path[:] = self.path
            sys.path_importer_cache.pop(self.dir, None)
            os.chdir(self.was)
            shutil.rmtree(self.dir, ignore_errors=True)
            sys.dont_write_bytecode = self.bytecode
        return False
# </shared>

# What a run leaves open must not fail the next one: a forgotten commit holds a database locked. Its names are let go,
# and any database connection still alive is closed.
def __adhy_let_go(ns):
    ns.clear()
    gc.collect()
    sql = sys.modules.get("sqlite3")
    if sql:
        for x in gc.get_objects():
            if isinstance(x, sql.Connection):
                x.close()
    gc.collect()

# A folder of its own for a run that must leave nothing behind (practice and tests); None keeps the lesson's folder,
# where a later cell may read what an earlier one wrote.
def __adhy_clean_leave(folder, back):
    os.chdir(back)
    inside = os.path.realpath(folder) + os.sep
    for name, module in list(sys.modules.items()):
        if str(getattr(module, "__file__", None) or "").startswith(inside):
            del sys.modules[name]
    importlib.invalidate_caches()
    shutil.rmtree(folder, ignore_errors=True)

# file: the name the code runs under ("<your code>" or the item's own file for practice items, "main.py" or the cell's
# file for lesson cells). The source is put in linecache, so a traceback shows each line as Python prints it, and a
# test can read the learner's source back (linecache.getlines(__file__)); frames of this harness are left out.
# given: the given files as JSON (see __AdhyShelf); "[]" for none. run: the given program that imports the learner's
# file and is started in its place ("" when the learner's own file is the program).
def __adhy_run(prelude, code, tests, file="<your code>", depth=1000, given="[]", run="", keep=0, send=None, typed="[]"):
    sys.setrecursionlimit(depth)
    back = os.getcwd()
    folder = None if keep else os.path.realpath(tempfile.mkdtemp(prefix="adhy-run-"))
    if folder:
        os.chdir(folder)
    out = io.StringIO()
    err = __AdhyErr(out)
    if send:
        plain = __adhy_peek(out, send)
        __adhy_peek(err, send)
    ns = {"__name__": "__main__", "__file__": run or file}
    res = {"stdout": "", "error": None, "tests": []}
    said = ""
    old, old_err, old_in = sys.stdout, sys.stderr, sys.stdin
    answers = json.loads(typed)
    logs = __adhy_log_state()
    # the last line ends in a newline, as linecache itself would make it: Python 3.11+ places the error carets with the
    # line's trailing newline counted, so a last line without one got them one column late
    lines = code.splitlines(True)
    if lines and not lines[-1].endswith(chr(10)):
        lines[-1] += chr(10)
    linecache.cache[file] = (len(code), None, lines, file)
    caught = warnings.catch_warnings()
    caught.__enter__()
    try:
        sys.stdout, sys.stderr = out, err
        if answers:  # input() reads these, as if typed
            sys.stdin = io.StringIO("".join(a + chr(10) for a in answers))
        with __AdhyShelf(json.loads(given)) as shelf:
            exec(prelude, ns)
            if prelude:
                shelf.lay()  # what the reference solution did to a given file or module is not the learner's
            main, mine = run or file, file
            try:
                if run:
                    shelf.learner(file, code)
                    mine = os.path.join(shelf.dir, *file.split("/"))
                    exec(shelf.program(run), ns)
                else:
                    # a module of a package is run as python3 -m runs it (app/core/command.js)
                    if file.count("/") == 1 and file.endswith(".py"):
                        ns["__package__"] = file.split("/")[0]
                    exec(compile(code, file, "exec"), ns)
            except BaseException as e:
                frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == mine]
                line = frames[-1].lineno if frames else (e.lineno if isinstance(e, SyntaxError) and e.filename == mine else None)
                tb = e.__traceback__
                while tb is not None and tb.tb_frame.f_code.co_filename != main:
                    tb = tb.tb_next
                text = shelf.clean("".join(traceback.format_exception(type(e), e, tb)))
                res["error"] = {"type": type(e).__name__, "message": shelf.clean(str(e)), "line": line, "traceback": text[-4000:]}
            err.learner = False  # what the hidden tests write to the error stream is not the learner's
            if send:
                out.write = plain
            # the learner's own output ends here: what a test prints (and what a function it calls prints) is not theirs.
            # The stream stays the same one, so a test can still read what the program printed.
            said = out.getvalue()
            if res["error"] is None:
                if run:
                    shelf.forget()  # the tests import the module for themselves, as it is now
                for t in json.loads(tests):
                    try:
                        exec(t["code"], dict(ns))
                        res["tests"].append({"id": t["id"], "passed": True})
                    except AssertionError as e:
                        res["tests"].append({"id": t["id"], "passed": False, "message": shelf.clean(str(e)) or "assertion failed"})
                    except BaseException as e:
                        # the learner's program stopped while this check used it: which error, and on which line of theirs
                        frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == mine]
                        res["tests"].append({"id": t["id"], "passed": False, "message": shelf.clean(f"{type(e).__name__}: {e}"),
                            "raised": {"type": type(e).__name__, "message": shelf.clean(str(e)), "line": frames[-1].lineno if frames else None}})
    finally:
        sys.stdout, sys.stderr, sys.stdin = old, old_err, old_in
        caught.__exit__(None, None, None)
        __adhy_log_reset(logs)
        __adhy_let_go(ns)
        if folder:
            __adhy_clean_leave(folder, back)
    res["stdout"] = said[-6000:]
    if err.marks:
        res["parts"] = __adhy_parts(said, err.marks)
    return json.dumps(res)
`;

let pyodide = null;
let base = null;
let sqlite = null;

// Any mention of the module counts, in the prelude, the program or a test: loading it when it is not needed costs
// little, missing it breaks the program. A failed load is tried again on the next run.
const needsSqlite = (...sources) => /\bsqlite3\b/.test(sources.join('\n'));

function loadSqlite() {
  sqlite ||= (async () => {
    const local = base === LOCAL && await fetch(LOCAL + SQLITE, { method: 'HEAD' }).then((r) => r.ok, () => false);
    if (base === LOCAL && !local) console.warn('Adhyayan: SQLite is missing from app/vendor, so it loads from the CDN (run npm run vendor to work offline).');
    // by name from the folder the runtime came from, else by its CDN URL
    const done = await pyodide.loadPackage(base === LOCAL && !local ? CDN + SQLITE : 'sqlite3', { messageCallback: () => {} });
    if (!done.length && !pyodide.loadedPackages.sqlite3) throw new Error('not loaded');
  })().catch((e) => { sqlite = null; throw e; });
  return sqlite;
}
const ready = (async () => {
  try {
    base = await pyodideBase();
    importScripts(base + 'pyodide.js');
    pyodide = await loadPyodide({ indexURL: base });
    pyodide.runPython(HARNESS);
    postMessage({ type: 'ready', version: pyodide.version });
  } catch (e) {
    postMessage({ type: 'load-error', message: String(e) });
  }
})();

onmessage = async (e) => {
  if (e.data.door) { await ready; return self.doorMessage(pyodide, e.data); }
  const { id, prelude, code, tests, file, depth, given, run: program, keep, typed } = e.data;
  await ready;
  if (!pyodide) { postMessage({ type: 'result', id, result: { error: { type: 'RuntimeUnavailable', message: 'Python runtime failed to load (offline?)' }, tests: [], stdout: '' } }); return; }
  if (needsSqlite(prelude, code, ...(tests || []).map((t) => t.code), ...(given || []).map((g) => g.code))) {
    try { await loadSqlite(); }
    catch { postMessage({ type: 'result', id, result: { error: { type: 'RuntimeUnavailable', message: 'SQLite could not be loaded (offline?). Run it again to retry.' }, tests: [], stdout: '' } }); return; }
  }
  try {
    const run = pyodide.globals.get('__adhy_run');
    const json = run(prelude || '', code, JSON.stringify(tests || []), file || '<your code>', depth || 1000, JSON.stringify((given || []).map(({ name, code: c }) => ({ name, code: c }))), program || '', keep ? 1 : 0, e.data.peek ? (text) => postMessage({ type: 'out', id, text }) : undefined, JSON.stringify(typed || []));
    run.destroy();
    postMessage({ type: 'result', id, result: JSON.parse(json) });
  } catch (err) {
    postMessage({ type: 'result', id, result: { error: { type: 'HarnessError', message: String(err) }, tests: [], stdout: '' } });
  }
};
