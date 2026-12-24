import { test } from 'node:test';
import assert from 'node:assert/strict';
import { looksFailed } from '../../app/core/failed.js';

test('what a terminal printed reads like an error, colours and all', () => {
  for (const bad of ['zsh: command not found: pip3', 'Traceback (most recent call last):\r\n  File "a.py"', "ModuleNotFoundError: No module named 'x'", "python3: can't open file: [Errno 2] No such file or directory", '\x1b[31mERROR: Could not find a version\x1b[0m', 'error: externally-managed-environment']) assert.ok(looksFailed(bad), bad);
  for (const good of ['reports $ python3 -m venv .venv\r\nreports $ ', 'Successfully installed rich-13.7.1', 'no errors found', '']) assert.ok(!looksFailed(good), good);
});
