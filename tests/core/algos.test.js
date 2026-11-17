import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosine, dot, rrf, chunkWords, kmeans, blobs, bruteTopK, ivfSearch, IVF_CENTERS } from '../../app/core/algos.js';

test('cosine is length invariant', () => {
  assert.equal(dot([1, 2], [3, 4]), 11);
  assert.ok(Math.abs(cosine([1, 2], [2, 4]) - 1) < 1e-12);
  assert.equal(cosine([1, 0], [0, 1]), 0);
});

test('rrf sums 1/(k+rank) and breaks ties by id', () => {
  const out = rrf([['a', 'b'], ['b', 'a']], 60);
  assert.deepEqual(out.map((x) => x[0]), ['a', 'b']);
  assert.ok(Math.abs(out[0][1] - (1 / 61 + 1 / 62)) < 1e-12);
});

test('chunkWords covers every word with overlap', () => {
  assert.deepEqual(chunkWords(new Array(10).fill('w'), 4, 1), [[0, 3], [3, 6], [6, 9]]);
});

test('IVF with every cell probed equals brute force', () => {
  const pts = blobs(120, 3, IVF_CENTERS);
  const km = kmeans(pts, 6, 5);
  const r = ivfSearch([0.5, 0.5], pts, km, 6, 10);
  assert.deepEqual(r.found, bruteTopK([0.5, 0.5], pts, 10));
  assert.equal(r.recall, 1);
});
