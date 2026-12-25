// What `>>>` is given from the screen it stands beside: the given files to import or open, and, once the learner has
// pressed Run, their program's names as it last ran. It goes to Python as a few ordinary lines typed for the learner and
// never shown, so the in-app Python and the one on this computer take it the same way. Pure.
import { givenOf } from './given.js';

export const LOADED = '\u001eadhy-loaded:';
const CHUNK = 12000; // one line to the computer's own Python is cut at 20,000 characters

// The Python that does it. G: the names of the prompt.
const LOADER = `
def load(G, job):
    import builtins, importlib, io, linecache, os, sys, tempfile, types
    folder = os.path.realpath(tempfile.mkdtemp(prefix="adhy-prompt-"))
    before = getattr(sys, "_adhy_prompt", None)
    if before in sys.path:
        sys.path.remove(before)
    sys._adhy_prompt = folder
    sys.path.insert(0, folder)
    sys.dont_write_bytecode = True
    os.chdir(folder)
    names = set()
    for f in job["files"]:
        path = os.path.join(folder, *f["name"].split("/"))
        inside = os.path.dirname(path)
        if inside != folder:
            os.makedirs(inside, exist_ok=True)
            open(os.path.join(inside, "__init__.py"), "a").close()
        with open(path, "w", encoding="utf-8") as out:
            out.write(f["code"].rstrip(chr(10)) + chr(10))
        if f["name"].endswith(".py"):
            names.add(f["name"].split("/")[0].removesuffix(".py"))
    for name in list(sys.modules):
        if name.split(".")[0] in names:
            del sys.modules[name]
    linecache.clearcache()
    importlib.invalidate_caches()
    # a module the learner had imported is the new one now
    for key, value in list(G.items()):
        if isinstance(value, types.ModuleType) and value.__name__.split(".")[0] in names:
            try:
                G[key] = importlib.import_module(value.__name__)
            except BaseException:
                del G[key]
    program = job["program"]
    if not program:
        return "files"
    def nothing(*args):
        raise EOFError("nothing is typed for this run")
    kept = sys.stdin, sys.stdout, sys.stderr, builtins.input
    name, package = G.get("__name__"), G.get("__package__")
    sys.stdin, sys.stdout, sys.stderr, builtins.input = io.StringIO(), io.StringIO(), io.StringIO(), nothing
    G["__name__"], G["__package__"] = program["module"], program["package"]
    try:
        exec(compile(program["code"], program["file"], "exec"), G)
        return "ran"
    except BaseException:
        return "stopped"
    finally:
        sys.stdin, sys.stdout, sys.stderr, builtins.input = kept
        G["__name__"], G["__package__"] = name, package
print(chr(30) + "adhy-loaded:" + load(G, JOB))
`;

const base64 = (text) => { let bin = ''; for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b); return btoa(bin); };

// about: { file, given, run, endless } of the screen's program; code: it as it last ran, or null before any Run.
// → the job, or null when the screen has nothing to give.
export function promptJob(about, code = null) {
  if (!about) return null;
  const files = givenOf(about).map(({ name, code: c }) => ({ name, code: c }));
  const ran = code != null && !about.endless;
  if (!files.length && code == null) return null;
  const file = about.file || 'main.py';
  const dotted = file.replace(/\.py$/, '').split('/');
  if (code != null) files.push({ name: file, code });
  // with `run`, the learner's file is a module the given program imports, so it runs here as that module too
  const program = ran ? { file, code, module: about.run ? dotted.join('.') : '__main__', package: about.run && dotted.length > 1 ? dotted[0] : null } : null;
  return { files, program };
}

export function loadLines(job) {
  const b = base64(`import json\nJOB = json.loads(${JSON.stringify(JSON.stringify(job))})\n${LOADER}`);
  const chunks = [];
  for (let i = 0; i < b.length; i += CHUNK) chunks.push(b.slice(i, i + CHUNK));
  // the app loads sqlite3 only for a line that names it
  const sql = /\bsqlite3\b/.test(job.files.map((f) => f.code).join('\n')) ? '  # sqlite3' : '';
  return ['__adhy_in = []', ...chunks.map((c) => `__adhy_in.append('${c}')`),
    `exec(__import__('base64').b64decode(''.join(__adhy_in)).decode(), {'G': globals()}); del __adhy_in${sql}`];
}

const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

// The line that stands in the talk afterwards. how: 'files' | 'ran' | 'stopped' | 'slow'.
export function loadNote(about, code, how) {
  const given = givenOf(about).map((g) => g.name);
  const py = given.filter((n) => n.endsWith('.py'));
  const data = given.filter((n) => !n.endsWith('.py'));
  const out = [];
  if (py.length) out.push(`${listed(py)} can be imported here.`);
  if (data.length) out.push(`${listed(data)} can be opened here.`);
  if (how === 'ran') out.push('Your program’s names are here, as it last ran.');
  if (how === 'stopped') out.push('Your program stopped at an error here, so only the names it gave before that are here.');
  if (how === 'slow') out.push('Your program took too long here, so its names are not.');
  if (how === 'files' && code == null) out.push('After you press Run, your program’s names are here too.');
  return out.join(' ');
}
