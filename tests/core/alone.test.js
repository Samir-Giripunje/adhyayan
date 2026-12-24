import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alone, canRun } from '../../app/core/alone.js';

test('a program that can run by itself, and the four ways one cannot', () => {
  assert.equal(alone('total = 0\nfor n in [1, 2]:\n    total += n\nprint(f"{total} in all")'), null);
  assert.equal(alone('from fees import late\nprint(late(3))', ['fees.py']), null);
  assert.equal(alone('print(???)').why, 'gap');
  assert.equal(alone('try:\n    int("x")').why, 'syntax');
  assert.equal(alone('import pytest').why, 'module');
  assert.equal(alone('def over(n):\n    return n > limit').why, 'name');
});

test('Run is offered on a broken program only when the question is about that very error', () => {
  assert.ok(!canRun('print(totl)', { prompt_md: 'Which clause catches it?' }));
  assert.ok(canRun('print(totl)', { prompt_md: 'What happens?', solution_md: 'A NameError: nothing sets `totl`.' }));
});
