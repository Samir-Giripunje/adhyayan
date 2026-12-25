# The run behind app/py.js on Pyodide: a program run with line, print and name events. Loaded into the worker's Python
# beside the harness of app/py-worker.js, whose __AdhyShelf, logging and clean-up helpers it uses.
#
# A trace must not change what the program does or prints, its error or how deep it may recurse:
#   - lines come from sys.monitoring, which does not slow the other code and is off again after the run; a hook in
#     Python slows a tight loop several times over, so after one second of running it is let go (lines still to be
#     reached for the first time are still told);
#   - our hook takes one frame of its own, so a traced run gets one more level of recursion, and the one frame the
#     program would not have reached is taken off the traceback (measured: the same count, message and traceback);
#   - the values shown are read from plain built-in types only, so no code of the learner's (a __repr__) is run.
import code as __adhy_code_module
import functools, io, itertools, json, linecache, os, shutil, sys, tempfile, time, traceback, types, warnings

_ADHY_EXACT = 2000     # line events told one by one; after that, one every 50 ms
_ADHY_EVERY = 0.05
_ADHY_NAMES = 200      # changes of names told
_ADHY_FLOOD = 5000     # printed lines
_ADHY_TRACE_S = 1.0    # after this long, counting stops: the program runs at its own speed
_ADHY_SKIP = (types.ModuleType, types.FunctionType, types.BuiltinFunctionType, types.MethodType, type, functools.partial)

class _AdhyFlood(BaseException):
    pass

# repr of a value, without calling anything the learner wrote.
def __adhy_show(v, deep=0):
    t = type(v)
    if t is bool or v is None or t is float or t is complex or t is range:
        return repr(v)
    if t is int:
        return repr(v) if v.bit_length() < 270 else "a very large number"
    if t is str or t is bytes:
        return repr(v[:81])
    if t is list or t is tuple:
        if deep > 1:
            return "[…]" if t is list else "(…)"
        inner = [__adhy_show(x, deep + 1) for x in v[:12]]
        if len(v) > 12:
            inner.append("…")
        body = ", ".join(inner)
        return "[" + body + "]" if t is list else "(" + body + ("," if len(v) == 1 else "") + ")"
    if t is dict or t is set or t is frozenset:
        if deep > 1:
            return "{…}"
        if t is dict:
            inner = [__adhy_show(k, deep + 1) + ": " + __adhy_show(x, deep + 1) for k, x in itertools.islice(v.items(), 12)]
        else:
            if not v:
                return "set()"
            inner = [__adhy_show(x, deep + 1) for x in itertools.islice(v, 12)]
        if len(v) > 12:
            inner.append("…")
        return "{" + ", ".join(inner) + "}"
    return "<" + t.__name__ + ">"

def __adhy_names(ns):
    out = {}
    for name, value in list(ns.items()):
        if not name.startswith("_") and not issubclass(type(value), _ADHY_SKIP):
            try:
                text = __adhy_show(value)
            except Exception:
                text = "<" + type(value).__name__ + ">"
            out[name] = {"type": type(value).__name__, "repr": text if len(text) <= 80 else text[:79] + "…"}
    return out

# Input the engine cannot wait for: the answers given beforehand, then the end of the file, as Python itself would say.
class __AdhyIn(io.StringIO):
    asked = False
    def readline(self, *a):
        self.asked = True
        return super().readline(*a)

# What a print writes, and which of the learner's lines wrote it. Nothing here calls Python code of ours: a helper would
# take a frame from every print.
class __AdhyDoorOut(io.StringIO):
    def __init__(self, stream, st, send, flood):
        super().__init__()
        self.stream, self.st, self.send, self.flood = stream, st, send, flood
    def write(self, s):
        n = io.StringIO.write(self, s)
        st = self.st
        if not s or st["flooded"]:
            return n
        line = frm = None
        f = sys._getframe(1)
        while f is not None:
            if f.f_code.co_filename == st["mine"]:
                if line is None:
                    line = f.f_lineno
                frm = f.f_lineno
            f = f.f_back
        over = st["lines"] + s.count("\n") - _ADHY_FLOOD
        if over >= 0:
            end = -1
            for _ in range(_ADHY_FLOOD - st["lines"]):
                end = s.index("\n", end + 1)
            s = s[:end + 1]
        st["lines"] += s.count("\n")
        st["partial"] = not s.endswith("\n") if s else st["partial"]
        if s:
            self.send(s, self.stream, line, frm if frm != line else None)
        if over >= 0:
            st["flooded"] = True
            self.flood()
            raise _AdhyFlood()
        return n
    def writelines(self, lines):
        for s in lines:
            self.write(s)

# sys.adhy_chart(spec): how a given file hands over a chart of the run (app/core/run-chart.js). It never raises into the
# program: what cannot be written down is sent as "!why". The last chart handed over is the run's.
def __adhy_chart_in(st):
    def adhy_chart(spec):
        try:
            text = json.dumps(spec, allow_nan=False)
            st["chart"] = text if len(text) <= 200000 else "!it is too big to hand over: give it fewer points"
        except Exception as e:
            st["chart"] = "!" + str(e)[:200]
    return adhy_chart

# js: an object with line(n, round), out(text, stream, line, from), names(at, json) and flood().
def __adhy_door(code, file, given, starter, trace, depth, typed, js):
    jline, jout, jnames = js.line, js.out, js.names
    monitoring = sys.monitoring
    tool = 4
    st = {"mine": file, "lines": 0, "partial": False, "flooded": False, "total": 0, "next": 0.0, "last": None, "names": {}, "changes": 0, "at": None, "ns": None, "dropped": False, "since": 0.0}
    counts = {}
    res = {"how": "done", "error": None, "exit": False}

    def look(ns):
        now = __adhy_names(ns)
        if now != st["names"]:
            st["names"] = now
            st["changes"] += 1
            jnames(st["at"], json.dumps(now))

    def on_line(co, n):
        if co.co_filename != st["mine"]:
            return monitoring.DISABLE
        frame = sys._getframe(1)
        st["last"] = frame
        if st["dropped"]:
            if n not in counts:
                counts[n] = 1
                jline(n, 1)
            return monitoring.DISABLE
        total = st["total"] = st["total"] + 1
        round_ = counts[n] = counts.get(n, 0) + 1
        if not total & 511 and time.monotonic() - st["since"] > _ADHY_TRACE_S:
            st["dropped"] = True
            try:
                sys.setrecursionlimit(depth)  # no hook, so no frame of ours to make room for
            except RecursionError:
                pass
        if total <= _ADHY_EXACT or round_ == 1:
            jline(n, round_)
        else:
            now = time.monotonic()
            if now >= st["next"]:
                st["next"] = now + _ADHY_EVERY
                jline(n, round_)
        if co.co_name == "<module>":
            st["ns"] = frame.f_globals
            if st["changes"] < _ADHY_NAMES and st["total"] <= _ADHY_EXACT and st["at"] is not None:
                look(frame.f_globals)
            st["at"] = n

    out = __AdhyDoorOut("o", st, jout, js.flood)
    err = __AdhyDoorOut("e", st, jout, js.flood)
    given = json.loads(given)
    typed = json.loads(typed)
    stdin = __AdhyIn("".join(t + "\n" for t in typed))
    back = os.getcwd()
    folder = os.path.realpath(tempfile.mkdtemp(prefix="adhy-run-"))
    os.chdir(folder)
    lines = code.splitlines(True)
    if lines and not lines[-1].endswith("\n"):
        lines[-1] += "\n"
    linecache.cache[file] = (len(code), None, lines, file)
    ns = {"__name__": "__main__", "__file__": starter or file}
    # a module of a package is run as python3 -m runs it (app/core/command.js): a neighbour imported by a dot is found
    if not starter and file.count("/") == 1 and file.endswith(".py"):
        ns["__package__"] = file.split("/")[0]
    old = sys.stdout, sys.stderr, sys.stdin
    limit_was = sys.getrecursionlimit
    logs = __adhy_log_state()
    caught = warnings.catch_warnings()
    caught.__enter__()
    traced = False
    try:
        sys.adhy_chart = __adhy_chart_in(st)
        sys.setrecursionlimit(depth + 1 if trace else depth)
        if trace:
            sys.getrecursionlimit = functools.partial(int, depth)
        sys.stdout, sys.stderr, sys.stdin = out, err, stdin
        with __AdhyShelf(given) as shelf:
            main = starter or file
            try:
                # A file Python cannot read has run nothing.
                compiled = compile(code, file, "exec")
            except BaseException as e:
                col = getattr(e, "offset", None)
                end = getattr(e, "end_offset", None)
                res["how"] = "error"
                res["error"] = {"type": type(e).__name__, "message": str(getattr(e, "msg", e)), "line": getattr(e, "lineno", None),
                    "col": col - 1 if col else None, "endCol": end - 1 if end and end > 0 else None, "unread": True,
                    "traceback": "".join(traceback.format_exception_only(type(e), e))}
            else:
                try:
                    if starter:
                        shelf.learner(file, code)
                        st["mine"] = os.path.join(shelf.dir, *file.split("/"))
                        compiled = shelf.program(starter)
                    if trace:
                        monitoring.use_tool_id(tool, "adhy")
                        traced = True
                        monitoring.register_callback(tool, monitoring.events.LINE, on_line)
                        monitoring.restart_events()
                        monitoring.set_events(tool, monitoring.events.LINE)
                        st["since"] = time.monotonic()
                    exec(compiled, ns)
                except _AdhyFlood:
                    res["how"] = "stopped"
                except SystemExit as e:
                    if isinstance(e.code, str):
                        err.write(e.code + "\n")
                    res["exit"] = e.code not in (None, 0)
                except BaseException as e:
                    if traced:
                        monitoring.set_events(tool, 0)
                    mine = st["mine"]
                    if isinstance(e, RecursionError) and traced:
                        # the frame our hook was refused, which the program alone would not have entered
                        prev = tb = e.__traceback__
                        while tb.tb_next is not None:
                            prev, tb = tb, tb.tb_next
                        f = tb.tb_frame
                        if f.f_code.co_filename == mine and f is not st["last"] and f.f_back is st["last"]:
                            prev.tb_next = None
                    frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == mine]
                    last = frames[-1] if frames else None
                    tb = e.__traceback__
                    while tb is not None and tb.tb_frame.f_code.co_filename != (mine if main == file else main):
                        tb = tb.tb_next
                    text = shelf.clean("".join(traceback.format_exception(type(e), e, tb)))
                    res["how"] = "error"
                    res["error"] = {"type": type(e).__name__, "message": shelf.clean(str(e))[:2000],
                        "line": last.lineno if last else None, "col": last.colno if last else None, "endCol": last.end_colno if last else None,
                        "from": frames[0].lineno if len(frames) > 1 and frames[0].lineno != last.lineno else None,
                        "round": counts.get(last.lineno) if last and not st["dropped"] else None,
                        "needsInput": isinstance(e, EOFError) and stdin.asked,
                        "traceback": text[-6000:]}
                if traced:
                    monitoring.set_events(tool, 0)
                    if st["ns"] is not None and st["changes"] < _ADHY_NAMES and not st["flooded"]:
                        look(st["ns"])
    finally:
        if traced:
            monitoring.set_events(tool, 0)
            monitoring.register_callback(tool, monitoring.events.LINE, None)
            monitoring.free_tool_id(tool)
        sys.stdout, sys.stderr, sys.stdin = old
        sys.__dict__.pop("adhy_chart", None)
        sys.getrecursionlimit = limit_was
        sys.setrecursionlimit(1000)
        caught.__exit__(None, None, None)
        __adhy_log_reset(logs)
        st["ns"] = st["last"] = None
        # collecting takes a tenth of a second: only when a database may be left open
        if "sqlite3" in sys.modules:
            __adhy_let_go(ns)
        else:
            ns.clear()
        __adhy_clean_leave(folder, back)
    # only a run that went to its end has a chart: after an error or a Stop there is none
    if st.get("chart") is not None and res["how"] == "done" and not res["exit"]:
        res["chart"] = st["chart"]
    res["ran"] = sorted(counts) if trace else None
    res["lines"] = st["lines"] + (1 if st["partial"] else 0)
    return json.dumps(res)

# ── the >>> prompt: Python's own code.InteractiveConsole ───────────────────────────────────────────────────────────
class __AdhyConsole(__adhy_code_module.InteractiveConsole):
    def write(self, data):
        sys.stderr.write(data)

__adhy_console = None
__adhy_console_st = None

def __adhy_prompt_open():
    global __adhy_console, __adhy_console_st
    __adhy_console = __AdhyConsole({"__name__": "__console__", "__doc__": None}, filename="<stdin>")
    __adhy_console_st = {"mine": "<stdin>", "lines": 0, "partial": False, "flooded": False}

# Returns "more" (the line is not finished), "ready" or "exit".
def __adhy_prompt_push(line, js):
    st = __adhy_console_st
    st["lines"], st["flooded"] = 0, False
    old = sys.stdout, sys.stderr, sys.stdin
    sys.stdout = __AdhyDoorOut("o", st, js.out, js.flood)
    sys.stderr = __AdhyDoorOut("e", st, js.out, js.flood)
    sys.stdin = __AdhyIn("")
    try:
        return "more" if __adhy_console.push(line) else "ready"
    except _AdhyFlood:
        return "ready"
    except SystemExit:
        return "exit"
    finally:
        sys.stdout, sys.stderr, sys.stdin = old
