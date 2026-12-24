// What a Run runs, as a person would type it (app/core/command.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleOf, runOf } from '../../app/core/command.js';

test('a module of a package is run with -m, a file on its own by its name', () => {
  assert.equal(moduleOf('stall/receipt.py'), 'stall.receipt');
  assert.equal(runOf('stall/receipt.py'), '-m stall.receipt');
  assert.equal(runOf('report.py'), 'report.py');
  assert.equal(runOf('stall/receipt.py', { mine: true }), 'stall/receipt.py'); // his own file, as he runs it
  assert.equal(runOf('stall/receipt.py', { starter: 'check.py' }), 'check.py');
});
