#!/usr/bin/env node
// npm run test:quick, the short loop: the core tests without the slow end-to-end files (the real worker, the lessons
// runner, the course builder and course changes, all on the fake CLI), then the smoke tests in one theme
// (SMOKE_THEMES, dark unless set). `npm test` is still the whole suite.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
// The run's temp folder (tests/tmp.js): this process owns it, both runs below share it, and it goes when this ends.
import './tmp.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SLOW = /^(worker|genstate|build|change|coursebuild)(-[a-z]+)?\.test\.js$/;
const core = readdirSync(new URL('core/', import.meta.url)).filter((f) => f.endsWith('.test.js') && !SLOW.test(f)).sort().map((f) => `tests/core/${f}`);
const run = (args, env = {}) => spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } }).status;

const a = run(['--test', ...core]);
const b = a === 0 ? run(['--test', '--test-concurrency=6', 'tests/smoke/**/*.test.js'], { SMOKE_THEMES: process.env.SMOKE_THEMES || 'dark' }) : 1;
process.exit(a || b);
