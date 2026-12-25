# The helper beside a learner's program (bridge/python-run.mjs). Python finds it by name at start-up, before the program,
# so the program is started exactly as `python3 report.py` starts it: its __name__, its folder on sys.path, its
# recursion limit and its error messages are Python's own. It tells the app, down a pipe of its own, which of his lines
# began, what was printed and by which line, the top-level names, and how an error looked.
#
# Rules for this file: import nothing a learner's own file could be named after (no json, no re, no threading: once
# imported here, his json.py would never be read); change nothing the program can see that it would not see without us.
import sys
import os
import _thread
import _json
import atexit


# Stepping in the debugger never walks into this file: a print, an input() or the end of the program would otherwise
# leave the learner reading the app's own code. breakpoint() and pdb start tracing with sys.settrace, so the debugger
# that asks for it is told here to skip us.
def _not_in_the_debugger():
    debugger = sys._getframe(2).f_locals.get("self")
    if any(c.__name__ == "Bdb" for c in type(debugger).__mro__):
        debugger.skip = set(debugger.skip or ()) | {__name__}


# At >>> nothing of a program is followed: the app only has to know that the next line typed answers input().
def _tell_waiting(fd):
    quote = _json.encode_basestring_ascii

    def audit(event, args):
        if event == "sys.settrace":
            _not_in_the_debugger()
        if event != "builtins.input" and event != "builtins.input/result":
            return
        prompt = args[0] if event == "builtins.input" and args else ""
        said = '{"t":"wait","p":' + quote("" if prompt is None else str(prompt)) + "}" if event == "builtins.input" else '{"t":"got"}'
        data = ("\n" + said + "\n").encode("ascii")
        try:
            while data:
                data = data[os.write(fd, data):]
        except OSError:
            os._exit(1)

    sys.addaudithook(audit)


def _setup():
    spec = os.environ.pop("ADHY_RUN", None)
    asks = os.environ.pop("ADHY_ASK", None)  # the >>> prompt: only that input() is waiting is told
    here = os.path.dirname(os.path.abspath(__file__))
    # leave no trace: the path entry and the variable that added it (the module stays in sys.modules, which Python needs)
    os.environ.pop("PYTHONPATH", None)
    sys.path[:] = [p for p in sys.path if os.path.abspath(p or ".") != here]
    sys.path_importer_cache.pop(here, None)
    if asks and not spec:
        _tell_waiting(int(asks))
    if not spec:
        return
    fd_text, trace_text, file = spec.split("\n", 2)
    fd = int(fd_text)
    target = os.path.realpath(file)
    lock = _thread.allocate_lock()
    quote = _json.encode_basestring_ascii

    def encode(v):
        if v is None:
            return "null"
        if v is True or v is False:
            return "true" if v else "false"
        if type(v) is str:
            return quote(v)
        if type(v) is int:
            return int.__repr__(v)
        if type(v) is dict:
            return "{" + ",".join(quote(k) + ":" + encode(x) for k, x in v.items()) + "}"
        return "[" + ",".join(encode(x) for x in v) + "]"

    def send(event):
        # a newline in front, so a message cut short by an interrupt cannot swallow this one
        data = ("\n" + encode(event) + "\n").encode("ascii")
        try:
            with lock:
                while data:
                    data = data[os.write(fd, data):]
        except OSError:
            os._exit(1)  # the app is gone: nothing is left running for nobody

    names_of = {}

    def mine(filename):
        is_mine = names_of.get(filename)
        if is_mine is None:
            is_mine = names_of[filename] = filename[:1] != "<" and os.path.realpath(filename) == target
        return is_mine

    state = {"events": 0, "changes": 0, "prev": None, "names": None, "seen": None, "sampling": False, "off": False, "sampler": False, "partial": False, "main": None}

    # ── what he printed ──────────────────────────────────────────────────────────────────────────────────────────
    capture = [None]  # while the error message is being printed: its text

    def where():
        frame = sys._getframe(0)  # ours are skipped below; Python's own C code may be the only caller
        while frame is not None and not mine(frame.f_code.co_filename):
            frame = frame.f_back
        if frame is None:
            return None, None
        line = frame.f_lineno
        main = state["main"]  # his file's own top level, when his file is the program: it lives as long as the run
        top = main.f_lineno if main is not None else None
        return line, (top if top != line else None)

    import io

    class Pipe(io.RawIOBase):
        def __init__(self, stream, number, name):
            self.stream, self.number, self.name = stream, number, name

        def writable(self):
            return True

        def fileno(self):
            return self.number

        def isatty(self):
            return False

        def write(self, b):
            text = bytes(b).decode("utf-8", "replace")
            if self.stream == "e" and capture[0] is not None:
                capture[0].append(text)
            elif text:
                line, outer = where()
                for at in range(0, len(text), 65536):
                    event = {"t": "out", "s": self.stream, "x": text[at:at + 65536], "l": line}
                    if outer is not None:
                        event["f"] = outer
                    send(event)
            return len(b)

    streams = []  # (name in sys, Python's own stream, ours)
    for stream, number, attr in (("o", 1, "stdout"), ("e", 2, "stderr")):
        old = getattr(sys, attr)
        if old is None:
            continue
        new = io.TextIOWrapper(Pipe(stream, number, old.name), encoding=old.encoding, errors=old.errors, newline="\n", write_through=True)
        new.mode = "w"
        streams.append((attr, old, new))

    # ours, or Python's own again; a stream the program put there itself stays
    def use(ours):
        for attr, old, new in streams:
            frm, to = (old, new) if ours else (new, old)
            for name in (attr, "__" + attr + "__"):
                if getattr(sys, name) is frm:
                    setattr(sys, name, to)

    use(True)

    # Near the recursion limit every frame of ours would end the program's recursion one call early, so we step out of
    # the way: no line events, and Python's own streams (what is printed then arrives without its line number).
    def depth_over(frame, most):
        n = 0
        while frame is not None and n < most:
            n += 1
            frame = frame.f_back
        return n >= most

    # ── input() is waiting ───────────────────────────────────────────────────────────────────────────────────────
    # An audit hook, not a replaced input(): no frame of ours ever shows in a traceback.
    def audit(event, args):
        if event == "sys.settrace":
            _not_in_the_debugger()
        elif event == "builtins.input":
            prompt = args[0] if args else ""
            send({"t": "wait", "p": "" if prompt is None else str(prompt)})
        elif event == "builtins.input/result":
            send({"t": "got"})

    sys.addaudithook(audit)

    # ── lines and names ──────────────────────────────────────────────────────────────────────────────────────────
    EXACT, CHANGES, SAMPLE = 2000, 200, 0.05
    ran = set()
    rounds = {}

    def short(v, depth=0):
        t = type(v)
        if t in (int, float, bool, type(None), complex):
            if t is int and v.bit_length() > 400:
                return "a number of about %d digits" % (v.bit_length() * 0.30103)
            return repr(v)
        if t is str or t is bytes:
            return repr(v[:90])
        if t is range:
            return repr(v)
        if t in (list, tuple, set, frozenset, dict):
            if depth > 2:
                return "..."
            parts, size = [], 0
            for item in (v.items() if t is dict else v):
                part = short(item[0], depth + 1) + ": " + short(item[1], depth + 1) if t is dict else short(item, depth + 1)
                parts.append(part)
                size += len(part) + 2
                if size > 90:
                    break
            inner = ", ".join(parts)
            if t is list:
                return "[" + inner + "]"
            if t is tuple:
                return "(" + inner + ("," if len(v) == 1 else "") + ")"
            if t is dict:
                return "{" + inner + "}"
            text = "{" + inner + "}" if v else "set()"
            return text if t is set else "frozenset(" + (text if v else "") + ")"
        return "<" + t.__name__ + ">"

    function, module = type(_setup), type(sys)

    def names(at, always=False):
        g = state["seen"]
        if g is None or (state["changes"] >= CHANGES and not always):
            return
        out = {}
        try:
            for k, v in list(g.items()):
                if type(k) is not str or k.startswith("_") or isinstance(v, (function, module, type)) or callable(v):
                    continue
                text = short(v)
                out[k] = {"type": type(v).__name__, "repr": text if len(text) <= 80 else text[:79] + "\u2026"}
                if len(out) >= 100:
                    break
        except Exception:
            return
        if out != state["names"] and (out or state["names"] is not None):
            state["names"] = out
            state["changes"] += 1
            send({"t": "names", "at": at, "values": out})

    monitoring = sys.monitoring
    TOOL = 4

    def watch(main):
        if not state["sampler"]:
            state["sampler"] = True
            _thread.start_new_thread(sample, (main,))

    def sample(main):
        import time
        while True:
            time.sleep(SAMPLE)
            top = sys._current_frames().get(main)
            if state["off"] and not depth_over(top, sys.getrecursionlimit() // 2):
                state["off"] = False
                use(True)
                monitoring.set_events(TOOL, monitoring.events.LINE)
            if state["sampling"] or state["off"]:
                frame = top
                while frame is not None and not mine(frame.f_code.co_filename):
                    frame = frame.f_back
                if frame is not None:
                    send({"t": "line", "n": frame.f_lineno})

    def on_line(code, n):
        if not mine(code.co_filename):
            return monitoring.DISABLE
        state["events"] += 1
        if not state["events"] & 7:
            limit = sys.getrecursionlimit()
            if depth_over(sys._getframe(1), limit - min(100, limit // 2)):
                state["off"] = state["partial"] = True
                monitoring.set_events(TOOL, 0)
                use(False)
                watch(_thread.get_ident())
                return None
        new = n not in ran
        if new:
            ran.add(n)
        if state["seen"] is None:
            state["seen"] = sys._getframe(1).f_globals
        if state["main"] is None and code.co_name == "<module>" and state["seen"].get("__name__") == "__main__":
            state["main"] = sys._getframe(1)
        if state["sampling"]:
            # past the exact part: each line is noted once, then costs nothing
            if new:
                send({"t": "ran", "n": n})
            return monitoring.DISABLE
        names(state["prev"])
        state["prev"] = n
        rounds[n] = rounds.get(n, 0) + 1
        send({"t": "line", "n": n, "r": rounds[n]})
        if state["events"] >= EXACT:
            state["sampling"] = True
            watch(_thread.get_ident())

    if trace_text == "1":
        monitoring.use_tool_id(TOOL, "adhyayan")
        monitoring.register_callback(TOOL, monitoring.events.LINE, on_line)
        monitoring.set_events(TOOL, monitoring.events.LINE)

    # ── a chart of the run ───────────────────────────────────────────────────────────────────────────────────────
    # sys.adhy_chart(spec): how a given file hands one over (app/core/run-chart.js). Written down here without the json
    # module (see the rules above), never raising into the program. The last one goes to the app when the program ends.
    def plain(v, depth=0):
        if depth > 8:
            raise ValueError("it holds itself, or goes too deep")
        if v is None or v is True or v is False:
            return encode(None if v is None else bool(v))
        if isinstance(v, str):
            return quote(v)
        if isinstance(v, int):
            return int.__repr__(v)
        if isinstance(v, float):
            if v - v != 0:
                raise ValueError("a number is not finite (inf or nan)")
            return float.__repr__(v)
        if isinstance(v, dict) and all(isinstance(k, str) for k in v):
            return "{" + ",".join(quote(k) + ":" + plain(x, depth + 1) for k, x in v.items()) + "}"
        if isinstance(v, (list, tuple)):
            return "[" + ",".join(plain(x, depth + 1) for x in v) + "]"
        raise ValueError("Object of type %s is not JSON serializable" % type(v).__name__)

    def adhy_chart(spec):
        try:
            text = plain(spec)
            state["chart"] = text if len(text) <= 200000 else "!it is too big to hand over: give it fewer points"
        except Exception as e:
            state["chart"] = "!" + str(e)[:200]

    sys.adhy_chart = adhy_chart

    def done():
        names(state["prev"], always=True)
        event = {"t": "done", "ran": sorted(ran), "partial": state["partial"]}
        if "chart" in state:
            event["chart"] = state["chart"]
        send(event)

    atexit.register(done)

    # ── an error that ends the program ───────────────────────────────────────────────────────────────────────────
    python_says = sys.excepthook

    def excepthook(kind, value, tb):
        use(True)
        capture[0] = []
        try:
            python_says(kind, value, tb)
        finally:
            said, capture[0] = "".join(capture[0]), None
            line = col = end = outer = None
            unread = False
            try:
                if isinstance(value, SyntaxError) and value.filename and mine(value.filename):
                    line, unread = value.lineno, not ran
                    col = value.offset - 1 if value.offset and value.offset > 0 else None
                    end = value.end_offset - 1 if value.end_offset and value.end_offset > 0 and value.end_lineno == value.lineno else None
                else:
                    step = tb
                    first = None
                    while step is not None:
                        if mine(step.tb_frame.f_code.co_filename):
                            line = step.tb_lineno
                            first = first or line
                            col = end = None
                            if step.tb_lasti >= 0:
                                pos = list(step.tb_frame.f_code.co_positions())[step.tb_lasti // 2]
                                if pos[0] == line and pos[1] == line:
                                    col, end = pos[2], pos[3]
                        step = step.tb_next
                    if first != line:
                        outer = first
            except Exception:
                pass
            try:
                message = str(value.msg if isinstance(value, SyntaxError) else value)
            except Exception:
                message = ""
            send({"t": "error", "type": kind.__name__, "message": message[:2000], "line": line, "col": col, "endCol": end, "from": outer, "round": rounds.get(line) if not (state["sampling"] or state["partial"]) else None, "unread": unread, "traceback": said[-40000:]})

    sys.excepthook = excepthook


_setup()
del _setup, _tell_waiting
