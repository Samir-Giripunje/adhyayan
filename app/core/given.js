// Given files: code and data that lie beside the learner's program in a code cell or a code item, written by somebody
// else: a library, a module of their own from earlier, the file a program reads. The learner reads them and never edits
// them. { name, code, note_md: one sentence on what the file is }. The page shows them above the editor
// (app/views/given.js); app/py-worker.js and tools/stock-check.mjs lay them fresh beside the program for every run.
// Pure.
import { words, mdText } from './lesson.js';

export const GIVEN_MAX = { files: 3, chars: 6000, lines: 120, note: 30 };
// a .py file is imported by its name, so the name is a plain module name; a data file is only opened
// either may stand in one folder, which is then a package (stall/money.py)
const PY_NAME = /^([a-z][a-z0-9_]{0,30}\/)?[a-z][a-z0-9_]{0,30}\.py$/;
const DATA_NAME = /^([a-z][a-z0-9_]{0,30}\/)?[A-Za-z0-9][A-Za-z0-9_-]{0,40}\.(csv|json|txt)$/;
// Python 3.12's standard modules (sys.stdlib_module_names), the built-in ones and Pyodide's own. A given file of one of
// these names would not be what `import` finds, or would break what Python itself imports.
const STANDARD = new Set(`abc aifc antigravity argparse array ast asyncio atexit audioop base64 bdb binascii bisect builtins bz2 cProfile
  calendar cgi cgitb chunk cmath cmd code codecs codeop collections colorsys compileall concurrent configparser contextlib
  contextvars copy copyreg crypt csv ctypes curses dataclasses datetime dbm decimal difflib dis doctest email encodings
  ensurepip enum errno faulthandler fcntl filecmp fileinput fnmatch fractions ftplib functools gc genericpath getopt getpass
  gettext glob graphlib grp gzip hashlib heapq hmac html http idlelib imaplib imghdr importlib inspect io ipaddress
  itertools json keyword lib2to3 linecache locale logging lzma mailbox mailcap marshal math mimetypes mmap modulefinder
  msilib msvcrt multiprocessing netrc nis nntplib nt ntpath nturl2path numbers opcode operator optparse os ossaudiodev
  pathlib pdb pickle pickletools pipes pkgutil platform plistlib poplib posix posixpath pprint profile pstats pty pwd
  py_compile pyclbr pydoc pydoc_data pyexpat queue quopri random re readline reprlib resource rlcompleter runpy sched
  secrets select selectors shelve shlex shutil signal site smtplib sndhdr socket socketserver spwd sqlite3 sre_compile
  sre_constants sre_parse ssl stat statistics string stringprep struct subprocess sunau symtable sys sysconfig syslog
  tabnanny tarfile telnetlib tempfile termios test textwrap this threading time timeit tkinter token tokenize tomllib
  trace traceback tracemalloc tty turtle turtledemo types typing unicodedata unittest urllib uu uuid venv warnings wave
  weakref webbrowser winreg winsound wsgiref xdrlib xml xmlrpc xxsubtype zipapp zipfile zipimport zlib zoneinfo
  js pyodide pyodide_js main`.split(/\s+/));

export const givenOf = (x) => (Array.isArray(x?.given) ? x.given.filter((g) => typeof g?.name === 'string' && typeof g?.code === 'string') : []);
export const givenLines = (code) => String(code ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').length;

// What is wrong with `given` (empty: nothing). `file`: the name the learner's own program runs under.
export function givenIssues(given, { file = 'main.py', run, where = 'given' } = {}) {
  const out = [];
  const bad = (m) => out.push(`${where}: ${m}`);
  // `run`: the given program that imports the learner's file. A file in a folder is never run as a script, so it needs one.
  if (run != null && !(Array.isArray(given) && given.some((g) => g?.name === run && /^[a-z][a-z0-9_]{0,30}\.py$/.test(run)))) bad(`run "${run}" names a given .py file outside any folder: the program Run starts`);
  if (String(file).includes('/') && run == null) bad(`${file} stands in a folder, so it needs run: the given program that imports it`);
  if (given == null) return out;
  if (!Array.isArray(given) || !given.length || given.length > GIVEN_MAX.files) { bad(`given is a list of 1 to ${GIVEN_MAX.files} files ({ name, code, note_md })`); return out; }
  const seen = new Set();
  given.forEach((g, i) => {
    const name = String(g?.name || '');
    const at = name ? `given file ${name}` : `given file ${i + 1}`;
    if (!PY_NAME.test(name) && !DATA_NAME.test(name)) bad(`${at}: the name is a plain file name ending in .py, .csv, .json or .txt (requests.py, prices.csv); a module's is lower-case`);
    else if (name.endsWith('.py') || name.includes('/')) {
      // the name `import` would be given: the folder, or a module outside any
      const top = name.split('/')[0].replace(/\.py$/, '');
      if (STANDARD.has(top)) bad(`${at}: "${top}" is ${top === 'main' ? "the learner's own program" : "a module of Python's own"}: choose another name`);
    }
    if (name.toLowerCase() === String(file).toLowerCase()) bad(`${at}: the learner's own program runs under this name`);
    if (seen.has(name.toLowerCase())) bad(`${at}: two given files have this name`);
    seen.add(name.toLowerCase());
    if (typeof g?.code !== 'string' || !g.code.trim()) bad(`${at}: no code`);
    else {
      if (g.code.length > GIVEN_MAX.chars) bad(`${at}: ${g.code.length} characters (at most ${GIVEN_MAX.chars})`);
      if (givenLines(g.code) > GIVEN_MAX.lines) bad(`${at}: ${givenLines(g.code)} lines (at most ${GIVEN_MAX.lines})`);
    }
    const note = mdText(g?.note_md).trim();
    if (!note) bad(`${at}: note_md is one sentence that says what the file is`);
    else if (words(note) > GIVEN_MAX.note) bad(`${at}: note_md is ${words(note)} words (at most ${GIVEN_MAX.note}): one sentence`);
    for (const k of Object.keys(g || {})) if (!['name', 'code', 'note_md'].includes(k)) bad(`${at}: unknown key "${k}"`);
  });
  return out;
}

// What the tutor, the critic and a review reads: each file's name, what it is, and its code.
export const givenText = (x) => givenOf(x).map((g) => `Given file ${g.name} (the learner reads it and cannot edit it): ${mdText(g.note_md)}\n\`\`\`${g.name.endsWith('.py') ? 'python' : 'text'}\n${g.code.replace(/\n+$/, '')}\n\`\`\``);
