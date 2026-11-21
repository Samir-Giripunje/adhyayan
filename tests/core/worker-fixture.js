// Shared by worker*.test.js: the real `adhy` CLI over a temp root with the fake claude/codex on PATH.
import { spawnSync } from 'node:child_process';
import { writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fakeEnv, readRoot, CODE, COURSE } from './desk-fixture.js';

export const ADHY = join(CODE, 'tools', 'adhy.mjs');
export const adhy = (root, args, extra = {}) => spawnSync('node', [ADHY, ...args], { cwd: CODE, env: fakeEnv(root, extra), encoding: 'utf8', timeout: 300e3 });
export const signal = (root, s) => { mkdirSync(join(root, 'desk'), { recursive: true }); writeFileSync(join(root, 'desk', 'signal.json'), JSON.stringify({ [COURSE]: { adopted: true, level: 'some', ...s } })); };
export const jobs = (root) => (existsSync(join(root, 'desk', 'jobs')) ? readdirSync(join(root, 'desk', 'jobs')).map((id) => ({ id, spec: readRoot(root, 'desk', 'jobs', id, 'spec.json'), state: readRoot(root, 'desk', 'jobs', id, 'state.json') })) : []);
export const worker = (root) => readRoot(root, 'desk', 'worker.json');
export const TWO = ['emb-keyword-gap', 'emb-features'];
