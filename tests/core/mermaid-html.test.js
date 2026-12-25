import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFlowchart, diagramWords, diagramSourceIssues } from '../../app/core/mermaid.js';
import { mermaidHtml } from '../../app/core/mermaid-html.js';

const chart = 'flowchart LR\n  A["Reader"] <--> B[Cache]\n  B --> C["<Store>"]';
const sequence = 'sequenceDiagram\n  participant w as Worker\n  participant q as Queue\n  w->>q: take a job\n  q-->>w: here';
const inJson = (src) => JSON.stringify({ title: 't', capstone: { answer_md: `Words.\n\n\`\`\`mermaid\n${src}\n\`\`\`\n` } }, null, 2);

test('a two-way arrow is read, and drawn with a head at both ends', () => {
  assert.deepEqual(parseFlowchart(chart).edges[0], { from: 'A', to: 'B', dashed: false, both: true });
  const html = mermaidHtml(chart);
  assert.match(html, /^<figure class="concept-map"><svg /);
  assert.equal(html.match(/marker-start=/g).length, 1);
  assert.equal(html.match(/marker-end=/g).length, 2);
  assert.match(html, /aria-label="Reader ↔ Cache\. Cache → &lt;Store&gt;"/);
  assert.doesNotMatch(html, /<Store>|<-->|flowchart/);
});

test('a diagram the app cannot draw is said in sentences, never shown as its source', () => {
  assert.deepEqual(diagramWords(sequence), ['Worker → Queue: take a job', 'Queue → Worker: here']);
  const html = mermaidHtml(sequence);
  assert.match(html, /The diagram, in words:/);
  assert.doesNotMatch(html, /sequenceDiagram|participant|-&gt;/);
  assert.match(mermaidHtml('pie\n  "a": 1'), /cannot be drawn here/);
});

test('validate names the file and the line of such a diagram, and passes one the app draws', () => {
  assert.deepEqual(diagramSourceIssues('u.json', inJson(chart)), []);
  const [said, ...more] = diagramSourceIssues('u.json', inJson(sequence));
  assert.equal(more.length, 0);
  assert.match(said, /^u\.json:4: a diagram the app cannot draw/);
});
