// Every name a file of the app imports is there: a page that is opened seldom would otherwise break unseen, because the
// browser finds a missing name only when it loads the file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '../../app');
const files = readdirSync(APP, { recursive: true }).map(String).filter((f) => f.endsWith('.js') && !f.startsWith('vendor')).map((f) => join(APP, f));
const bare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const names = (list) => list.split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.split(/\s+as\s+/));
const text = new Map(files.map((f) => [f, bare(readFileSync(f, 'utf8'))]));

function exportsOf(file, seen = new Set()) {
  if (seen.has(file)) return new Set();
  seen.add(file);
  const s = text.get(file) ?? bare(readFileSync(file, 'utf8'));
  const out = new Set();
  for (const m of s.matchAll(/^export\s+(?:async\s+)?(?:function\*?|class)\s+([\w$]+)/gm)) out.add(m[1]);
  for (const m of s.matchAll(/^export\s+(?:const|let|var)\s+(.*)$/gm)) {
    const d = /^[{[]([^}\]]*)[}\]]/.exec(m[1]);
    if (d) for (const [a, b] of names(d[1].replace(/:\s*/g, ' as '))) out.add(b || a);
    else for (const x of m[1].matchAll(/(?:^|,\s*)([\w$]+)\s*(?==[^=>])/g)) out.add(x[1]);
  }
  for (const m of s.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const [a, b] of names(m[1])) out.add(b || a);
  for (const m of s.matchAll(/^export\s+\*\s+from\s+'(\.[^']+)'/gm)) for (const x of exportsOf(resolve(dirname(file), m[1]), seen)) out.add(x);
  if (/^export\s+default/m.test(s)) out.add('default');
  return out;
}

test('every import of the app finds its file and its names', () => {
  const missing = [];
  for (const file of files) {
    for (const m of text.get(file).matchAll(/^(?:import|export)\s+(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s+from\s+'(\.[^']+)'/gm)) {
      const at = resolve(dirname(file), m[2]);
      if (at.includes('/vendor/')) continue;
      if (!existsSync(at)) { missing.push(`${file.slice(APP.length + 1)}: no file ${m[2]}`); continue; }
      const has = exportsOf(at);
      for (const [a] of names(m[1])) if (!has.has(a)) missing.push(`${file.slice(APP.length + 1)}: ${m[2]} has no ${a}`);
    }
  }
  assert.deepEqual(missing, []);
});
