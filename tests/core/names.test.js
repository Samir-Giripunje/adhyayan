// A page made of plain modules has no build step that would notice a forgotten import: the name fails only when somebody
// opens that page. So: what any module of the app exports, and another one calls or draws, that one imports or makes itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../../app/', import.meta.url);
const files = readdirSync(root, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.js') && !f.startsWith('vendor/'));
const text = (f) => readFileSync(new URL(f, root), 'utf8');
const bare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

// Names that are also words (on, close, sentence) stand in comments and in Python; the others are only ever code.
const plain = (n) => /[a-z][A-Z]|^[A-Z]/.test(n) || ['html', 'cx', 'go', 'emit'].includes(n);

test('every exported name a module calls or draws is imported there, or made there', () => {
  const names = new Set(files.flatMap((f) => [...text(f).matchAll(/^export (?:async )?(?:function\*?|const|let|class) ([\w$]+)/gm)].map((m) => m[1])));
  const wrong = [];
  for (const f of files) {
    const s = bare(text(f));
    const used = new Set([...s.matchAll(/(?<![\w$.'"`/-])([A-Za-z_$][\w$]*)\(|<\$\{([\w$]+)\}/g)].map((m) => m[1] || m[2]).filter((n) => names.has(n) && plain(n)));
    for (const n of used) {
      const made = new RegExp(`\\bimport [^;]*\\b${n}\\b[^;]*;|\\b(?:function\\*?|const|let|var|class) ${n}\\b|[,({[] *${n} *[,)}\\]=:]|^ *(?:async )?${n}\\(.*\\{$|(?:const|let) [^;]*[ ,]${n} = |\\b${n} =>`, 'm');
      if (!made.test(s)) wrong.push(`${f}: ${n}`);
    }
  }
  assert.deepEqual(wrong, []);
});
