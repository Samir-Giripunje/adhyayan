// A practice task is tried with several values: its cases. The authors wrote them into the task's checks, which stop at
// the first one that fails and say so in a sentence. The desk shows all of them side by side: what was given, what it
// should print, what came, and what each name held at the end. So the check's own definitions are run here once more,
// every set of values to its end, and what came of each is told. Nothing about a task's content changes; what counts is
// still decided by the checks themselves. Pure; tests/core/cases.test.js.
//
// A check that holds data looks like this (two shapes, both in every course's items):
//   REF = '<a right program>'   DATA = [[('seconds', 59)], …]                 _same(a, b)    the values by name
//   REF = '<a right program>'   DATA = [{}, {1: 'stock = 80'}, …]   NAMES     _variant(src, lines), _same
// and ends with `if _src: for … in DATA: assert …`.

const END = /\nif _src:\n/;
export const holdsData = (test) => /\nREF = /.test(test?.code || '') && /\nDATA = /.test(test.code) && /\bdef _same\(/.test(test.code) && END.test(test.code);

const py = (s) => JSON.stringify(String(s)).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
const SIGN = 'adhy-cases:';

// Runs one program with its values put in, and tells everything about it. Lines that cannot be found are told, not raised.
const TELL = `
import io as _io, sys as _sys, json as _json, re as _re, contextlib as _cl
def _adhy_go(text):
    ns, pieces = {'__name__': '__main__'}, []
    class _W(_io.TextIOBase):
        def write(self, s):
            f, line = _sys._getframe(1), None
            while f is not None:
                if f.f_code.co_filename == '<case>':
                    line = f.f_lineno
                f = f.f_back
            if sum(len(p[0]) for p in pieces) < 20000:
                pieces.append([s, line])
            return len(s)
    error = None
    try:
        with _cl.redirect_stdout(_W()):
            exec(compile(text, '<case>', 'exec'), ns)
    except SystemExit:
        pass
    except BaseException as e:
        if isinstance(e, KeyboardInterrupt):
            raise
        tb, line = e.__traceback__, getattr(e, 'lineno', None) if isinstance(e, SyntaxError) else None
        while tb is not None:
            if tb.tb_frame.f_code.co_filename == '<case>':
                line = tb.tb_lineno
            tb = tb.tb_next
        error = {'type': type(e).__name__, 'message': str(e)[:300], 'line': line}
    names = {k: repr(v)[:80] for k, v in ns.items() if not k.startswith('_') and type(v) in (int, float, str, bool, list, tuple, dict, set, type(None))}
    return ''.join(p[0] for p in pieces), pieces, names, error
def _adhy_put(src, name, value):
    lines = src.split('\\n')
    for i, line in enumerate(lines):
        if _re.match(r'^' + _re.escape(name) + r'\\s*=(?!=)', line):
            lines[i] = name + ' = ' + value
            return '\\n'.join(lines)
    raise AssertionError('Keep the line that sets ' + name + '.')
def _adhy_first(ref, name):
    for line in ref.split('\\n'):
        m = _re.match(r'^' + _re.escape(name) + r'\\s*=(?!=)\\s*(.*?)\\s*$', line)
        if m:
            return m.group(1)
    return None
def _adhy_cases(d, src, test):
    ref, out, names = d['REF'], [], []
    data, by_line = list(d['DATA']), callable(d.get('_variant'))
    if by_line:
        lock = d.get('LOCK') or []
        start = d.get('START') or []
        if {} not in data:
            data.insert(0, {})
        for lines in data:
            given = [[p[0].strip(), p[1].strip(), n] for n, p in ((n, (dict((n, start[n - 1]) for n in lock) | lines)[n].split('=', 1)) for n in lock if '=' in start[n - 1])]
            out.append((given, lambda s, lines=lines: d['_variant'](s, lines)))
    else:
        for one in data:
            for n, v in one:
                if n not in names:
                    names.append(n)
        sets = [dict((n, repr(v)) for n, v in one) for one in data]
        if {} not in sets:
            sets.insert(0, {})
        for one in sets:
            given = [[n, one.get(n) or _adhy_first(ref, n)] for n in names]
            given = [g for g in given if g[1] is not None]
            def put(s, given=given):
                for n, v in given:
                    s = _adhy_put(s, n, v)
                return s
            out.append((given, put))
    told, seen = [], set()
    for given, put in out:
        key = _json.dumps(given)
        if key in seen:
            continue
        seen.add(key)
        want, _, want_names, _ = _adhy_go(put(ref))
        case = {'test': test, 'given': given, 'want': want}
        if src.strip():
            try:
                text = put(src)
            except AssertionError as e:
                case['kept'] = str(e)
            else:
                got, pieces, mine, error = _adhy_go(text)
                held = d.get('NAMES') or []
                case.update(got=got, pieces=pieces, names=mine, error=error, ok=not error and bool(d['_same'](got, want)) and all(mine.get(k) == want_names.get(k) for k in held),
                            odd=[k for k in mine if k in want_names and mine[k] != want_names[k]])
        told.append(case)
    return told
`;

// The extra check that tells every case of the checks that hold data. src: the learner's program, or '' to hear only what
// each case should print. It "fails" with the answer in its message: a check has no other way to say something.
export function casesTest(tests, src, id = 'adhy-cases') {
  const held = tests.filter(holdsData);
  if (!held.length) return null;
  const each = held.map((t) => `_adhy_told += _adhy_one(${py(t.code.slice(0, t.code.search(END)))}, ${py(t.id)})`).join('\n');
  return {
    id, name: 'cases', code: `${TELL}
def _adhy_one(code, test):
    d = {'__name__': 'checks', '__file__': '<none>'}
    exec(code, d)
    return _adhy_cases(d, ${py(src)}, test)
_adhy_told = []
${each}
raise AssertionError(${py(SIGN)} + _json.dumps(_adhy_told))`,
  };
}

// What that check told: the cases, or null when it could not say anything.
//   { test, given: [[name, value, line?]], want, got?, rows?: [{ text, line }], names?, odd?: [name], ok?, error?, kept? }
export function readCases(result) {
  const said = String(result?.message || '');
  const at = said.indexOf(SIGN);
  if (at < 0) return null;
  try {
    return JSON.parse(said.slice(at + SIGN.length)).map((c) => (c.pieces ? { ...c, rows: rowsOf(c.pieces) } : c));
  } catch { return null; }
}
// What was written, piece by piece, as printed lines, each with the line of the program that began it.
function rowsOf(pieces) {
  const rows = [];
  let open = null;
  for (const [text, line] of pieces) {
    const parts = text.split('\n');
    parts.forEach((p, i) => {
      if (p || i < parts.length - 1) { open ||= { text: '', line }; open.text += p; }
      if (i < parts.length - 1) { rows.push(open || { text: '', line }); open = null; }
    });
  }
  if (open) rows.push(open);
  return rows;
}

// Two checks may give the same values: one case, wrong when one of them says so.
export function oneOfEach(cases) {
  const by = new Map();
  for (const c of cases || []) {
    const key = JSON.stringify(c.given);
    const have = by.get(key);
    if (!have || (have.ok && c.ok === false)) by.set(key, c);
  }
  return [...by.values()];
}

// ── in words ──
// A name that is set twice (trays = 6, further down trays = 8) says nothing by itself: then each is told with its line.
export const sameName = (given) => new Set(given.map(([k]) => k)).size < given.length;
export const givenLines = (given) => given.map(([k, v, n]) => `${k} = ${v}${n && sameName(given) ? `  # line ${n}` : ''}`);
// A short name for a case: its values, when they are few; else its number.
export function caseName(c, n) {
  const words = c.given.map(([k, v]) => `${k} = ${v}`).join(', ');
  return c.given.length && !sameName(c.given) && words.length <= 26 ? words : `Case ${n}`;
}

// A check that looks at the text of the program ("uses one chained comparison") says something no case can show.
export const looksAtText = (test) => !holdsData(test) && /\b_src\b|linecache|\bast\b/.test(test?.code || '');

const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const small = (n) => (COUNT[n] || String(n)).toLowerCase();
export const casesWord = (n, what = 'case') => `${COUNT[n] || n} ${what}${n === 1 ? '' : 's'}`;

// The sentence over the cases. rows: [{ ok }], what: 'case' (values) or 'check' (nothing but names) · name(i): of a row
//   more: how many other values it was tried with as well, unseen
// → { is, head, more }
export function casesSaid(rows, { what = 'case', name = (i) => `${what} ${i + 1}`, more = 0 } = {}) {
  const wrong = rows.map((r, i) => (r.ok ? -1 : i)).filter((i) => i >= 0);
  const n = rows.length;
  if (!wrong.length) {
    // (no row: every check there is has values nobody sees)
    return { is: 'ok', head: n < 2 ? 'It does what it should' : n === 2 ? `Both ${what}s are right` : `All ${small(n)} ${what}s are right`, more: more ? `We tried it with ${more === 1 ? 'one more set of values' : `${small(more)} more sets of values`}, and it was right there too.` : '' };
  }
  const right = n - wrong.length;
  const head = !right ? (n === 1 ? 'Not there yet' : n === 2 ? `Neither ${what} is right yet` : `None of the ${small(n)} ${what}s is right yet`)
    : wrong.length === 1 ? `${COUNT[right] || right} ${what}${right === 1 ? ' is' : 's are'} right, one is not`
    : `${COUNT[right] || right} of ${small(n)} ${what}s ${right === 1 ? 'is' : 'are'} right`;
  const first = name(wrong[0]);
  if (what !== 'case') return { is: 'ne', head, more: '' };
  return { is: 'ne', head, more: wrong.length === 1 && right ? `Look at ${first}. What is different about it?` : `Start with ${first}: compare what came with what it should print.` };
}

// ── what the desk shows ──
// Everything a run of a task has to say, as rows: its cases first; when all of them are right, whatever check is still
// open (one thing at a time); and when that is right too, the values nobody saw that it is wrong for.
//   visible, held: the task's checks (held: the ones with other values) · results: Python's answers, or null before a run
//   told, toldHeld: readCases of the two extra checks · sure: these are all the checks there are
// → { rows, right, head, more, is }   row: { kind: 'case' | 'check', key, is: 'ok' | 'ne' | 'open', name, say, … the case }
const OWN = /^(assertion failed|It should be true that)/;
export function caseRows({ visible, held = [], results = null, told, toldHeld, sure = false }) {
  const of = (t) => results?.find((x) => x.id === t.id);
  const passed = (t) => of(t)?.passed === true;
  const why = (t) => t.fail_md || (OWN.test(of(t)?.message || '') ? '' : of(t)?.message) || '';
  const all = !!results && visible.every(passed);
  const cases = oneOfEach(told);
  const plain = visible.filter((t) => !holdsData(t) || !cases.length);
  const open = plain.filter((t) => results && !passed(t));
  const caseRow = (c, i, other) => ({ ...c, kind: 'case', key: `${other ? 'o' : 'c'}${i}`, other: !!other, name: caseName(c, i + 1), n: i + 1, ok: results ? all || c.ok === true : undefined, is: !results ? 'open' : (all && !other) || c.ok ? 'ok' : 'ne' });
  let rows = cases.map((c, i) => caseRow(c, i));
  // the first case is the program as it stands: what the plain checks say is said there. While it is wrong, the word
  // about the others ("it works for 4000 only") would be a false one
  const first = rows[0]?.is === 'ne';
  rows = rows.map((r, i) => {
    if (r.is !== 'ne') return { ...r, say: '' };
    const own = visible.find((t) => t.id === r.test);
    const says = i === 0 ? open.find((t) => !looksAtText(t)) || own : first ? null : own;
    return { ...r, say: r.kept || (says ? why(says) : '') };
  });
  const checkRow = (t, other) => ({ kind: 'check', key: `${other ? 'h' : 't'}-${t.id}`, name: t.name, ok: results ? passed(t) : undefined, is: !results ? 'open' : passed(t) ? 'ok' : 'ne', say: results && !passed(t) ? why(t) : '' });
  if (!cases.length) rows = plain.map((t) => checkRow(t));
  else if (rows.every((r) => r.is === 'ok')) rows = [...rows, ...open.map((t) => checkRow(t))];
  if (!results) return { rows, right: false, head: '', more: '', is: 'idle' };
  // no check of any kind: there is no sentence about them
  if (!visible.length && !held.length) return { rows, right: sure || held.length > 0, head: '', more: '', is: 'idle' };
  if (rows.some((r) => r.is === 'ne')) {
    const cs = rows.filter((r) => r.kind === 'case');
    if (cs.length && cs.every((r) => r.is === 'ok')) return { rows, right: false, is: 'ne', head: 'What it prints is right. One thing is still open', more: '' };
    const s = casesSaid(rows, { what: cs.length ? 'case' : 'check', name: (i) => rows[i].name });
    return { rows, right: false, ...s };
  }
  const failed = held.filter((t) => !passed(t));
  if (failed.length) {
    const others = oneOfEach(toldHeld).filter((c) => c.ok !== true && !cases.some((x) => JSON.stringify(x.given) === JSON.stringify(c.given))).slice(0, 2)
      .map((c, i) => ({ ...caseRow(c, cases.length + i, true), say: c.kept || why(held.find((t) => t.id === c.test) || failed[0]) }));
    rows = [...rows, ...(others.length ? others : failed.slice(0, 1).map((t) => checkRow(t, true)))];
    return { rows, right: false, is: 'ne', head: others.length ? 'Right with these values, not yet with others' : 'Nearly there. One thing is still open', more: others.length ? `Look at ${others[0].name}. What is different about it?` : '' };
  }
  const more = oneOfEach(toldHeld).filter((c) => !cases.some((x) => JSON.stringify(x.given) === JSON.stringify(c.given))).length;
  return { rows, right: sure || held.length > 0, ...casesSaid(rows, { what: cases.length ? 'case' : 'check', more }) };
}
