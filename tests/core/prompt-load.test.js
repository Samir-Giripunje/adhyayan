import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { LOADED, promptJob, loadLines, loadNote } from '../../app/core/prompt-load.js';

const about = {
  file: 'cuts.py', run: 'try_cuts.py',
  given: [
    { name: 'shop.py', code: 'def price(item):\n    return {"tea": 30}[item]' },
    { name: 'try_cuts.py', code: 'import cuts\nprint(cuts.cut("handle"))' },
    { name: 'prices.csv', code: 'item,price\ntea,30' },
  ],
};
const MINE = 'import shop\n\ndef cut(word):\n    return word[:3]\n\nprint("printed by the program")\nif __name__ == "__main__":\n    raise SystemExit("run as a script")';

// the lines typed into a real Python prompt, then what the learner types
const talk = (job, typed) => {
  const r = spawnSync('python3', ['-i', '-q'], { input: [...loadLines(job), ...typed, ''].join('\n'), encoding: 'utf8', env: { ...process.env, PYTHON_BASIC_REPL: '1' } });
  return { out: r.stdout.split('\n').filter(Boolean), err: r.stderr };
};

test('before any Run the given files can be imported and opened', () => {
  const job = promptJob(about, null);
  assert.equal(job.program, null);
  assert.deepEqual(talk(job, ['import shop', 'shop.price("tea")', 'open("prices.csv").readline()']).out,
    [`${LOADED}files`, '30', "'item,price\\n'"]);
});

test('after a Run the program’s names are there, and nothing it printed', () => {
  const { out } = talk(promptJob(about, MINE), ['cut("handle")', '__name__', 'import cuts', 'cuts.cut("saddle")']);
  // the muted run printed nothing; `import cuts` by the learner runs the file, as it does anywhere
  assert.deepEqual(out, [`${LOADED}ran`, "'han'", "'__main__'", 'printed by the program', "'sad'"]);
});

test('a program that stops gives the names from before the stop, and input() does not wait', () => {
  const { out } = talk(promptJob({ file: 'main.py' }, 'a = 1\nname = input("Name? ")\nb = 2'), ['a', '"b" in globals()']);
  assert.deepEqual(out, [`${LOADED}stopped`, '1', 'False']);
});

test('a given file read again is the new one', () => {
  const first = promptJob({ given: [{ name: 'shop.py', code: 'PRICE = 1' }] });
  const second = promptJob({ given: [{ name: 'shop.py', code: 'PRICE = 2' }] });
  const { out } = talk(first, ['import shop', 'shop.PRICE', ...loadLines(second), 'shop.PRICE']);
  assert.deepEqual(out, [`${LOADED}files`, '1', `${LOADED}files`, '2']);
});

test('nothing to give, nothing sent; and the note says what is here', () => {
  assert.equal(promptJob(null), null);
  assert.equal(promptJob({ file: 'main.py' }, null), null);
  assert.equal(loadNote(about, null, 'files'), 'shop.py and try_cuts.py can be imported here. prices.csv can be opened here. After you press Run, your program’s names are here too.');
  assert.equal(loadNote({}, 'x = 1', 'ran'), 'Your program’s names are here, as it last ran.');
});
