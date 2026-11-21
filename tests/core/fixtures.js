import { readFileSync } from 'node:fs';
import { adaptStrata, topicFiles } from '../../app/core/legacy.js';
import { repoPath } from '../content.mjs';

export const readJson = (p) => JSON.parse(readFileSync(repoPath(p), 'utf8'));

export function strataContent() {
  const roadmap = readJson('topics/roadmap.json');
  const topics = Object.fromEntries(topicFiles(roadmap).map((n) => { const t = readJson(`topics/${n.file}`); return [t.id, t]; }));
  return adaptStrata({ roadmap, topics });
}

export const T0 = Date.UTC(2026, 10, 19, 12);
