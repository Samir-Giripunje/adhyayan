import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mixed, rng } from '../../app/core/util.js';
import { boardOf } from '../../app/core/board.js';

test('an order to be found starts really mixed, the same every time', () => {
  for (let n = 2; n <= 8; n++) {
    const ids = [...'abcdefgh'.slice(0, n)];
    for (let k = 0; k < 200; k++) {
      const a = mixed(ids, rng(`q${k}`));
      assert.deepEqual([...a].sort(), ids);
      assert.ok(a.filter((x, i) => x !== ids[i]).length >= Math.min(n, 3), `${a} of ${ids}`);
      // never one move from right: no single item whose removal leaves the rest in order
      if (n >= 4) assert.ok(!a.some((_, i) => a.filter((__, j) => j !== i).every((x, j, rest) => !j || rest[j - 1] < x)), `${a}`);
      assert.deepEqual(a, mixed(ids, rng(`q${k}`)));
    }
  }
});

const words = (md) => ({ id: 'w', block: { id: 'w', type: 'prose', md } });
const sql = (code) => ({ id: 'c', block: { id: 'c', type: 'code', lang: 'sql', code } });

test('a short query stays among the words; a long one, a wide one and one the words point at do not', () => {
  const short = boardOf([words('Behind the screen is one query:'), sql('SELECT * FROM orders WHERE id = 7;')], { stand: true });
  assert.equal(short.pieces.length, 0);
  assert.deepEqual(short.words.map((x) => x.id), ['w', 'c']);
  for (const [md, code] of [['One query:', 'SELECT 1;\n'.repeat(9)], ['One query:', `SELECT ${'a, '.repeat(30)}b FROM t;`], ['The query on the right runs.', 'SELECT 1;']]) {
    const long = boardOf([words(md), sql(code)], { stand: true });
    assert.equal(long.pieces.length, 1, md + code);
    assert.equal(long.pieces[0].name, 'The query');
  }
  assert.equal(boardOf([words('One query:'), sql('SELECT 1;')]).pieces.length, 1, 'elsewhere than a lesson screen it keeps the right side');
});
