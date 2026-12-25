// The kind of a block (core/codekind.js), what Copy gives, code in a sentence, and the colours' contrast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { kindOf, blockKind, joinsAbove, copyText, inlineKind, kindLabel } from '../../app/core/codekind.js';

const code = (lang, c, caption_md, more = {}) => ({ type: 'code', lang, code: c, ...(caption_md ? { caption_md } : {}), ...more });
const kind = (b, ctx) => kindOf(b, ctx).kind;

test('a text block is read from where it stands', () => {
  const py = code('python', 'print(1)');
  const list = [py, code('text', '1'), code('text', '2'), code('text', 'python report.py'), code('text', 'Ticket time report')];
  assert.deepEqual(list.map((_, i) => blockKind(list, i).kind), ['python', 'printed', 'printed', 'shell', 'printed']);
  assert.deepEqual(list.map((_, i) => joinsAbove(list, i)), [false, true, true, false, true]);
});

// real blocks from the two courses
test('real blocks: output, errors, sessions, commands and files', () => {
  assert.equal(kind(code('text', 'Ticket time report\nTotal minutes:\n1350', 'What you should see. The output has not changed. Not for typing.'), { before: 'python' }), 'printed');
  assert.equal(kind(code('text', 'adding took 0.2 s\nTraceback (most recent call last):\n  ...\nValueError: invalid literal for int() with base 10: \'x\''), { before: 'python' }), 'error');
  assert.equal(kind(code('text', 'Traceback (most recent call last):\n  File "a.py", line 1')), 'printed');
  assert.equal(kind(code('text', '$ python3 -m ticketkit.timefmt\npython3: Error while finding module specification\n$ python3 ../convert.py\nDay, like Mon, 450: Tue, 510')), 'session');
  assert.equal(kind(code('bash', 'cd /Users/you/Documents/reports\npython3 which_python.py')), 'shell');
  assert.equal(kind(code('bash', '$ python3.12 -m pip install tabulate==0.9.0\nerror: externally-managed-environment')), 'session');
  assert.equal(kind(code('text', 'python add.py tea 30\ntype spent.txt')), 'shell');
  assert.equal(kind(code('text', 'py ask.py\nGet-Content kiosk.log')), 'shell');
  assert.equal(kind(code('text', 'day = "Thu"\nday\nprint(day)', 'Type these at `>>>`, one at a time.')), 'python');
  assert.equal(kind(code('text', 'reports/\n  report.py')), 'file');
  const csv = kindOf(code('text', 'what,amount\ntea,30\n"lunch, with Noor",240', 'test_log.csv'));
  assert.deepEqual([csv.kind, csv.format, csv.name], ['file', 'csv', 'test_log.csv']);
  assert.equal(kindLabel(csv), 'test_log.csv');
  assert.equal(kindOf(code('text', 'dependencies = [\n    "requests==2.34.2",\n]', 'In pyproject.toml, under [project].')).format, 'toml');
  assert.equal(kind(code('text', 'tabulate on pypi.org/project/tabulate')), 'file');
  assert.equal(kindOf(code('text', 'service Payments {')).sure, false);
});

test('an author states the kind, on the block or after the fence', () => {
  assert.equal(kind(code('text', 'anything', null, { kind: 'printed' })), 'printed');
  assert.equal(kind(code('output', 'x')), 'printed');
  assert.deepEqual([kindOf(code('csv', 'a,b', null, { name: 'p.csv' })).format, kindOf(code('csv', 'a,b', null, { name: 'p.csv' })).name], ['csv', 'p.csv']);
});

test('Copy gives only what one would type', () => {
  assert.equal(copyText('print(1)', 'python'), 'print(1)');
  assert.equal(copyText('$ python3 a.py\n1\n$ ls\nb', 'session'), 'python3 a.py\nls');
  assert.equal(copyText('>>> def f():\n...     pass\n>>> f()', 'session'), 'def f():\n    pass\nf()');
  assert.equal(copyText('PS C:\\x> py a.py', 'shell'), 'py a.py');
  assert.equal(copyText('Total: 1', 'printed'), null);
  assert.equal(copyText('Boom', 'error'), null);
});

test('code in a sentence: Python or not', () => {
  for (const t of ['print()', 'len(week)', 'total = 0', 'for', '"Thu"', '450', 'a + b', 'x in y', 'sep=', 'week["Mon"]', '.split(",")', 'paid: bool = False', '*args', '=='])
    assert.equal(inlineKind(t).kind, 'python', t);
  for (const t of ['report.py', '2 h 25 min', 'NameError', '>>>', 'git commit', '$ ls', 'pip install x', 'Longest day: none', "<class 'int'>", '--verbose', 'Ctrl+C', 'café', '\\n'])
    assert.equal(inlineKind(t).kind, 'plain', t);
});

// Every code colour, what a program printed and the small words read at 4.5:1 on their ground: both looks, day and night.
// A name is followed through the roles (tokens.css) to the look's own colour.
test('code, printed text and small words are 4.5:1 or better in both looks, day and night', () => {
  const sheet = (name) => readFileSync(new URL(`../../app/css/${name}.css`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const names = (css, head) => { // the names of the rules with this head, alone or first in a list
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel]) => sel.trim() === head || sel.trim().startsWith(`${head},`));
    assert.ok(rules.length, head);
    return Object.fromEntries(rules.flatMap(([, , body]) => [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()])));
  };
  const rgb = (h) => [1, 3, 5].map((i) => parseInt((h.length === 4 ? h.replace(/\w/g, '$&$&') : h).slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const lum = (h) => { const [r, g, b] = rgb(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const roles = names(sheet('tokens'), ':root, :root[data-theme]');
  const kinds = ['keyword', 'string', 'number', 'comment', 'fn', 'var', 'prop', 'def', 'op'];
  const low = [];
  for (const look of ['house', 'code']) {
    const css = sheet(`look-${look}`);
    const day = { ...roles, ...names(css, `:root[data-look="${look}"]`) };
    const night = { ...day, ...names(css, `:root[data-look="${look}"][data-theme="dark"]`) };
    for (const [time, all] of [['day', day], ['night', night]]) {
      const colour = (n) => { const v = all[n]; const to = /^var\((--[\w-]+)\)$/.exec(v || ''); if (to) return colour(to[1]); assert.match(v || '', /^#([0-9a-f]{3}|[0-9a-f]{6})$/i, `${look} ${time} ${n}`); return v; };
      const check = (fg, bg) => { const r = ratio(colour(fg), colour(bg)); if (!(r >= 4.5)) low.push(`${look} ${time}: ${fg} on ${bg} ${r.toFixed(2)}`); };
      for (const n of kinds) { check(`--code-${n}`, '--code-bg'); check(`--hl-${n}`, '--panel'); check(`--hl-${n}`, look === 'code' ? '--chip' : '--raise'); }
      for (const fg of ['--print-ink', '--print-ink-2', '--print-bad']) check(fg, '--print');
      for (const fg of ['--text', '--text-2', '--text-3', '--accent-text', '--success', '--warning', '--danger', '--link']) check(fg, '--panel');
      check('--on-accent', '--accent');
    }
    if (look !== 'code') continue;
    // its stage has the colours of the night on the editor's ground, by day too
    for (const [time, deep] of [['stage by day', day['--deep']], ['stage by night', night['--deep']]]) {
      const colour = (n) => { const v = n === '--deep' ? deep : night[n]; const to = /^var\((--[\w-]+)\)$/.exec(v || ''); return to ? colour(to[1]) : v; };
      for (const fg of ['--text', '--text-2', '--text-3', '--is-now', '--is-wrong', '--is-rest', '--deep-comment', '--syn-name', '--syn-number', '--syn-text', '--syn-keyword', '--syn-call', '--own-ink']) {
        const r = ratio(colour(fg), colour('--stage')); if (!(r >= 4.5)) low.push(`${look} ${time}: ${fg} ${r.toFixed(2)}`);
      }
    }
  }
  assert.deepEqual(low, []);
});
