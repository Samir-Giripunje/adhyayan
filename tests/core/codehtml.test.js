// Code as HTML (core/codehtml.js), without the page: with no CodeMirror, Python is literal text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeHtml, boxHtml, inlineHtml } from '../../app/core/codehtml.js';

test('the boxes: the error line marked, prompts dim, markup escaped', () => {
  assert.match(codeHtml('a\nTypeError: <x>\n', { kind: 'error' }), /^a\n<b class="code-err-last">TypeError: &lt;x&gt;<\/b>\n$/);
  assert.match(codeHtml('$ ls\nfile', { kind: 'session' }), /cm-prompt">\$ <\/span><span class="cm-typed">ls<\/span>\n<span class="cm-said">file/);
  assert.doesNotMatch(boxHtml('1', { kind: 'printed' }), /button/);
  assert.match(boxHtml('a = 1', { kind: 'python' }), /data-code-copy/);
});

test('files are coloured quietly, plain text not at all; a sentence\'s mark overrules the guess', () => {
  assert.match(codeHtml('{"a": 1}', { kind: 'file', format: 'json' }), /cm-def">&quot;a&quot;<\/span>: <span class="cm-number">1</);
  assert.equal(codeHtml('x < y', { kind: 'file', format: 'text' }), 'x &lt; y');
  assert.equal(inlineHtml('report.py').python, false);
  assert.equal(inlineHtml('report.py', 'py').python, true);
  assert.equal(inlineHtml('x = 1', 'text').python, false);
});

test('the schema lets an author state a block\'s kind and a file\'s name', async () => {
  const schema = JSON.parse((await import('node:fs')).readFileSync(new URL('../../topic-schema.json', import.meta.url), 'utf8'));
  const props = schema.$defs.block_code.properties;
  assert.deepEqual(props.kind.enum, (await import('../../app/core/codekind.js')).KINDS);
  assert.equal(props.name.type, 'string');
});

test('long code may go on in the next line after a dot, a slash or a bracket, never inside a number or a tag', async () => {
  const { breakable } = await import('../../app/core/codehtml.js');
  assert.equal(breakable('print(kit.timefmt)'), 'print(<wbr>kit.<wbr>timefmt)');
  assert.equal(breakable('3.14 + 2.5'), '3.14 + 2.5');
  assert.equal(breakable('<span class="a.b">/Users/you</span>&quot;x'), '<span class="a.b">/<wbr>Users/<wbr>you</span>&quot;x');
});
