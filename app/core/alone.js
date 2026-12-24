// Whether a program shown beside a question can run by itself, read from the program alone: it has no gap (???), its
// blocks are whole, what it imports is Python's own or stands beside it, and every name it uses is set somewhere in it.
// Where it cannot, Run would answer with an error that has nothing to do with the question, so none is offered; unless
// the question is about that very error.
const words = (s) => new Set(s.split(' '));
const STDLIB = words('__future__ abc aifc antigravity argparse array ast asyncio atexit audioop base64 bdb binascii bisect builtins bz2 cProfile calendar cgi cgitb chunk cmath cmd code codecs codeop collections colorsys compileall concurrent configparser contextlib contextvars copy copyreg crypt csv ctypes curses dataclasses datetime dbm decimal difflib dis doctest email encodings ensurepip enum errno faulthandler fcntl filecmp fileinput fnmatch fractions ftplib functools gc genericpath getopt getpass gettext glob graphlib grp gzip hashlib heapq hmac html http idlelib imaplib imghdr importlib inspect io ipaddress itertools json keyword lib2to3 linecache locale logging lzma mailbox mailcap marshal math mimetypes mmap modulefinder msilib msvcrt multiprocessing netrc nis nntplib nt ntpath nturl2path numbers opcode operator optparse os ossaudiodev pathlib pdb pickle pickletools pipes pkgutil platform plistlib poplib posix posixpath pprint profile pstats pty pwd py_compile pyclbr pydoc pydoc_data pyexpat queue quopri random re readline reprlib resource rlcompleter runpy sched secrets select selectors shelve shlex shutil signal site smtplib sndhdr socket socketserver spwd sqlite3 sre_compile sre_constants sre_parse ssl stat statistics string stringprep struct subprocess sunau symtable sys sysconfig syslog tabnanny tarfile telnetlib tempfile termios textwrap this threading time timeit tkinter token tokenize tomllib trace traceback tracemalloc tty turtle turtledemo types typing unicodedata unittest urllib uu uuid venv warnings wave weakref webbrowser winreg winsound wsgiref xdrlib xml xmlrpc zipapp zipfile zipimport zlib zoneinfo');
const BUILTINS = words('ArithmeticError AssertionError AttributeError BaseException BaseExceptionGroup BlockingIOError BrokenPipeError BufferError BytesWarning ChildProcessError ConnectionAbortedError ConnectionError ConnectionRefusedError ConnectionResetError DeprecationWarning EOFError Ellipsis EncodingWarning EnvironmentError Exception ExceptionGroup False FileExistsError FileNotFoundError FloatingPointError FutureWarning GeneratorExit IOError ImportError ImportWarning IndentationError IndexError InterruptedError IsADirectoryError KeyError KeyboardInterrupt LookupError MemoryError ModuleNotFoundError NameError None NotADirectoryError NotImplemented NotImplementedError OSError OverflowError PendingDeprecationWarning PermissionError ProcessLookupError RecursionError ReferenceError ResourceWarning RuntimeError RuntimeWarning StopAsyncIteration StopIteration SyntaxError SyntaxWarning SystemError SystemExit TabError TimeoutError True TypeError UnboundLocalError UnicodeDecodeError UnicodeEncodeError UnicodeError UnicodeTranslateError UnicodeWarning UserWarning ValueError Warning ZeroDivisionError __build_class__ __debug__ __doc__ __import__ __loader__ __name__ __package__ __spec__ abs aiter all anext any ascii bin bool breakpoint bytearray bytes callable chr classmethod compile complex copyright credits delattr dict dir divmod enumerate eval exec exit filter float format frozenset getattr globals hasattr hash help hex id input int isinstance issubclass iter len license list locals map max memoryview min next object oct open ord pow print property quit range repr reversed round set setattr slice sorted staticmethod str sum super tuple type vars zip __file__ __path__ __class__ __module__ __qualname__ __dict__ __annotations__ reveal_type match case');
const KEYWORDS = words('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield');

// without comments and without what stands in quotes; the names an f-string shows between { } are kept
const bare = (code) => String(code).replace(/#[^\n]*|([rRbBuUfF]{0,2})("""[\s\S]*?(?:"""|$)|\'\'\'[\s\S]*?(?:\'\'\'|$)|"(?:\\.|[^"\\\n])*"?|\'(?:\\.|[^\'\\\n])*\'?)/g, (m, prefix, str) => {
  if (str === undefined) return '';
  if (!/f/i.test(prefix)) return "''";
  return `(${[...str.matchAll(/\{([^{}!:=]+)/g)].map((x) => x[1].replace(/'[^']*'|"[^"]*"/g, "''")).join(',') || "''"})`;
});
// its statements: lines, a bracket left open taking the next ones along
function statements(text) {
  const out = [];
  let depth = 0, held = '';
  for (const line of text.split('\n')) {
    held = held ? `${held} ${line.trim()}` : line;
    for (const c of line) depth += '([{'.includes(c) ? 1 : ')]}'.includes(c) ? -1 : 0;
    if (depth < 0) return null;
    if (depth > 0 || /\\$/.test(line)) { held = held.replace(/\\$/, ''); continue; }
    if (held.trim()) out.push(held);
    held = '';
  }
  return depth ? null : out;
}
const indent = (line) => line.length - line.trimStart().length;
const NAME = /(?<![\w.])[A-Za-z_]\w*/g;
const namesIn = (s) => (s.match(NAME) || []).filter((n) => !KEYWORDS.has(n));
// what a target of = or for or as gives a name to: not x.a, not x[0]
const targets = (s) => namesIn(s.replace(/(?<![\w.])[A-Za-z_]\w*\s*(\.\s*\w+|\[[^\]]*\]|\([^()]*\))+/g, ' '));
// the parts of a statement at its own depth, cut at each =
function sides(s) {
  const out = [''];
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
    if (c === '=' && !depth && s[i + 1] !== '=' && !'=!<>+-*/%&|^:@'.includes(s[i - 1] || ' ')) out.push('');
    else { out[out.length - 1] += c; if (c === '=' && s[i + 1] === '=') { out[out.length - 1] += '='; i++; } }
  }
  return out;
}

// → null when it can run, else { why: 'gap' | 'syntax' | 'module' | 'name', what }
export function alone(code, beside = []) {
  const text = bare(code);
  if (text.includes('???')) return { why: 'gap' };
  const lines = statements(text);
  if (!lines || /^\s/.test(lines[0] || '')) return { why: 'syntax' };
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*try\s*:/.test(lines[i])) continue;
    const next = lines.slice(i + 1).find((l) => indent(l) <= indent(lines[i]));
    if (!next || !/^\s*(except\b|finally\s*:)/.test(next)) return { why: 'syntax' };
  }
  const here = new Set(beside.map((f) => String(f).split('/')[0].replace(/\.py$/, '')));
  const bound = new Set(), used = new Set();
  let star = false;
  for (const line of lines.flatMap((l) => l.split(';'))) {
    let s = line.trim().replace(/^@/, '');
    const imported = /^(?:from\s+(\.*[\w.]*)\s+)?import\s+(.+)$/.exec(s);
    if (imported) {
      const [, from, list] = imported;
      const roots = from !== undefined ? [from] : list.split(',').map((p) => p.trim().split(/\s+/)[0]);
      const missing = roots.find((m) => !STDLIB.has(m.split('.')[0]) && !here.has(m.split('.')[0]));
      if (missing !== undefined) return { why: 'module', what: missing };
      for (const p of list.replace(/[()]/g, '').split(',')) { const [name, , as] = p.trim().split(/\s+/); if (name === '*') star = true; else if (name) bound.add(as || name.split('.')[0]); }
      continue;
    }
    let m;
    if ((m = /^(?:async\s+)?def\s+(\w+)\s*(?:\[[^\]]*\])?\s*\((.*)\)\s*(?:->.*)?:/.exec(s))) {
      bound.add(m[1]);
      for (const p of m[2].split(/,(?![^([{]*[)\]}])/)) { const name = /^\s*\*{0,2}\s*(\w+)/.exec(p); if (name) bound.add(name[1]); }
    } else if ((m = /^class\s+(\w+)/.exec(s))) bound.add(m[1]);
    else if (/^(global|nonlocal)\s/.test(s)) namesIn(s).forEach((n) => bound.add(n));
    if (/^case\s.*:/.test(s)) namesIn(s).forEach((n) => bound.add(n)); // (a pattern's names are given, not asked for)
    for (const x of s.matchAll(/\bfor\s+(.+?)\s+in\b/g)) targets(x[1]).forEach((n) => bound.add(n));
    for (const x of s.matchAll(/\bas\s+(\([^)]*\)|\w+)/g)) targets(x[1]).forEach((n) => bound.add(n));
    for (const x of s.matchAll(/(\w+)\s*:=/g)) bound.add(x[1]);
    for (const x of s.matchAll(/\blambda\b([^:]*):/g)) namesIn(x[1]).forEach((n) => bound.add(n));
    const head = /^(if|elif|while|for|with|else|def|class|return|assert|except|try|match|case)\b/.test(s);
    if (!head) {
      const parts = sides(s);
      for (const left of parts.slice(0, -1)) targets(left.replace(/:[^[\](){}]*$/, '')).forEach((n) => bound.add(n));
      const note = /^([A-Za-z_]\w*)\s*:\s*\S/.exec(s);
      if (note) bound.add(note[1]);
    }
    // used: every name that is not an attribute and not the word before an argument's =
    const read = s.replace(/([(,]\s*)[A-Za-z_]\w*\s*=(?!=)/g, '$1');
    namesIn(read).forEach((n) => used.add(n));
  }
  if (star) return null;
  const what = [...used].find((n) => !bound.has(n) && !BUILTINS.has(n));
  return what ? { why: 'name', what } : null;
}

// Nothing but test_ functions, with the helpers and imports they need: run as a script it prints nothing. pytest runs those.
export function onlyTests(code) {
  const top = bare(code).split('\n').filter((l) => l.trim() && !/^[\s)\]}]/.test(l));
  return top.some((l) => /^(async\s+)?def\s+test_/.test(l)) && top.every((l) => /^(@|import\s|from\s|(async\s+)?def\s|class\s)/.test(l));
}

// Run is offered unless the program cannot run by itself and the question is not about that.
const SAID = { syntax: /SyntaxError|IndentationError/, module: /ModuleNotFoundError|ImportError/, name: /NameError|is not defined|UnboundLocalError/ };
export function canRun(code, item) {
  if (onlyTests(code)) return false;
  const no = alone(code, [...(item.given || []).map((g) => g.name || g), item.file || '']);
  return !no || !!SAID[no.why]?.test([item.prompt_md, item.solution_md, item.answer, ...(item.options || []).map((o) => `${o.md} ${o.why_md || ''}`), ...(item.accept || [])].join(' '));
}
