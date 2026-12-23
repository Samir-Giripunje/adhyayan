// What the app mends in CodeMirror's Python colouring (core/pymode.js), against a stand-in for CodeMirror's mode: the
// real mode, with real programs, is checked in the browser (tests/smoke/colour.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ensurePythonMode, PY_MODE } from '../../app/core/pymode.js';

test('a name before a bracket is a call; match as a plain name is a name; a format spec is text', () => {
  const styles = { print: 'builtin', total: 'variable', match: 'keyword', '(': null };
  let mode;
  const CM = { modes: { python: true }, getMode: () => ({ token: (s) => { s.pos = s.start + s.word.length; return styles[s.word]; } }), defineMode: (name, make) => { assert.equal(name, PY_MODE); mode = make({}); CM.modes[name] = true; } };
  assert.equal(ensurePythonMode(CM), true);
  const run = (string, word) => {
    const start = string.indexOf(word);
    const s = { string, start, pos: start, word, peek: () => string[s.pos], current: () => string.slice(s.start, s.pos), match: (re) => re.exec(string.slice(s.pos)) && (s.pos += re.exec(string.slice(s.pos))[0].length, true) };
    return mode.token(s, {});
  };
  assert.equal(run('print(1)', 'print'), 'call');
  assert.equal(run('x = total (1)', 'total'), 'call');
  assert.equal(run('x = total + 1', 'total'), 'variable');
  assert.equal(run('match = 5', 'match'), 'variable');
  assert.equal(run('match word:', 'match'), 'keyword');
  assert.equal(run('f"{x:.2f}"', ':'), 'string');
});
