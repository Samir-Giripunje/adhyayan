import { test } from 'node:test';
import assert from 'node:assert/strict';
import { courseOfRoute, hasPrograms } from '../../app/core/py-course.js';

const at = (hash) => courseOfRoute(hash.replace(/^#\/?/, '').split('/').filter(Boolean));

test('which course a page belongs to; null outside every course, undefined where it does not say', () => {
  for (const h of ['#/c/python', '#/c/python/t/py-strings', '#/c/python/u/u1/project', '#/check/python/t', '#/more/python/t', '#/practice/start/python', '#/practice/topic/python/t', '#/bank/python/s/x', '#/sample/python/t', '#/lamp/python/t']) assert.equal(at(h), 'python', h);
  for (const h of ['#/', '#/you/courses', '#/explore', '#/library', '#/c', '#/nowhere']) assert.equal(at(h), null, h);
  for (const h of ['#/practice/abc', '#/practice/halfway/u1', '#/review', '#/test/a1', '#/analysis/a1', '#/revision/o', '#/dev/run']) assert.equal(at(h), undefined, h);
});

test('a course has programs when something in it is run; labs alone and code shown to read are not that', () => {
  const shelf = (placements, topics = {}, items = {}, extra = {}) => ({ courses: { c: { course: { placements }, ...extra } }, atlas: { topics, items } });
  const has = (...a) => hasPrograms(shelf(...a), 'c');
  assert.equal(has({ t: 1 }, { t: { parts: [{ beats: [{ blocks: [{ block: { type: 'code_cell' } }] }] }] } }), true);
  assert.equal(has({ t: 1 }, { t: {} }, { t: [{ kind: 'debug' }] }), true);
  assert.equal(has({ t: 1 }, { t: {} }, {}, { sections: [{ tryit: { format: 'code' } }] }), true);
  assert.equal(has({ t: 1 }, { t: { parts: [{ type: 'code', lang: 'python' }] } }, { t: [{ kind: 'mcq' }] }, { labs: { u: {} } }), false);
  assert.equal(hasPrograms(shelf({}), 'no-such-course'), false);
});
