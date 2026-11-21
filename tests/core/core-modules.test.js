import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

test('every app/core module has at least one test file in tests/core', () => {
  const modules = readdirSync(new URL('../../app/core/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => f.replace(/\.js$/, ''));
  const tests = new Set(readdirSync(new URL('./', import.meta.url)).filter((f) => f.endsWith('.test.js')).map((f) => f.replace(/\.test\.js$/, '')));
  assert.deepEqual(modules.filter((m) => !tests.has(m)), []);
});

test('app/core modules never touch browser globals', async () => {
  for (const f of readdirSync(new URL('../../app/core/', import.meta.url)).filter((x) => x.endsWith('.js'))) {
    const src = (await import('node:fs')).readFileSync(new URL(`../../app/core/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\b(window|document|localStorage|location)\./, f);
  }
});

test('app/ hard-codes no topic: the literal "embeddings" never appears', () => {
  // app/vendor holds third-party libraries (tools/vendor.mjs), not our code.
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' ? [] : walk(new URL(`${e.name}/`, dir))) : [new URL(e.name, dir)]));
  const hits = walk(new URL('../../app/', import.meta.url)).filter((u) => /embeddings/i.test(readFileSync(u, 'utf8')));
  assert.deepEqual(hits.map(String), []);
});
