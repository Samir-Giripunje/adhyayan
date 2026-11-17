const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
importScripts(PYODIDE + 'pyodide.js');

const HARNESS = `
import sys, io, json, traceback

def __strata_run(prelude, code, tests):
    out = io.StringIO()
    ns = {"__name__": "__main__"}
    res = {"stdout": "", "error": None, "tests": []}
    old = sys.stdout
    sys.stdout = out
    try:
        exec(prelude, ns)
        try:
            exec(compile(code, "<your code>", "exec"), ns)
        except BaseException as e:
            frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == "<your code>"]
            line = frames[-1].lineno if frames else None
            res["error"] = {"type": type(e).__name__, "message": str(e), "line": line}
        if res["error"] is None:
            for t in json.loads(tests):
                try:
                    exec(t["code"], dict(ns))
                    res["tests"].append({"id": t["id"], "passed": True})
                except AssertionError as e:
                    res["tests"].append({"id": t["id"], "passed": False, "message": str(e) or "assertion failed"})
                except BaseException as e:
                    res["tests"].append({"id": t["id"], "passed": False, "message": f"{type(e).__name__}: {e}"})
    finally:
        sys.stdout = old
    res["stdout"] = out.getvalue()[-6000:]
    return json.dumps(res)
`;

let pyodide = null;
const ready = (async () => {
  try {
    pyodide = await loadPyodide({ indexURL: PYODIDE });
    pyodide.runPython(HARNESS);
    postMessage({ type: 'ready', version: pyodide.version });
  } catch (e) {
    postMessage({ type: 'load-error', message: String(e) });
  }
})();

onmessage = async (e) => {
  const { id, prelude, code, tests } = e.data;
  await ready;
  if (!pyodide) { postMessage({ type: 'result', id, result: { error: { type: 'RuntimeUnavailable', message: 'Python runtime failed to load (offline?)' }, tests: [], stdout: '' } }); return; }
  try {
    const run = pyodide.globals.get('__strata_run');
    const json = run(prelude || '', code, JSON.stringify(tests || []));
    run.destroy();
    postMessage({ type: 'result', id, result: JSON.parse(json) });
  } catch (err) {
    postMessage({ type: 'result', id, result: { error: { type: 'HarnessError', message: String(err) }, tests: [], stdout: '' } });
  }
};
