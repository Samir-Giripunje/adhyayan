import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoadmap, parseMarkdownToc, underlinedToAtx, spineFor, normaliseCandidates, citationErrors, cleanTitle, sourceDigest } from '../../app/core/scout.js';

const node = (id, type, label, x, y) => ({ id, type, position: { x, y }, width: 100, height: 40, data: { label } });
const ROADMAP = {
  title: { page: 'System Design Roadmap' },
  nodes: [
    node('t2', 'topic', 'Caching', 0, 500), node('t1', 'topic', 'Load Balancers', 0, 100),
    node('s1', 'subtopic', 'Layer 4 Load Balancing', 300, 90), node('s2', 'subtopic', 'Cache Aside', 300, 520),
    node('s3', 'subtopic', 'Write-through', -300, 540), node('x', 'paragraph', 'ignored', 0, 0), node('blank', 'topic', '', 0, 900),
  ],
  edges: [{ source: 't1', target: 's1', data: { edgeStyle: 'dashed' } }, { source: 't1', target: 't2', data: { edgeStyle: 'solid' } }],
};

test('roadmap.sh: topics become ordered sections; each topic is a solid spine entry and its subtopics dashed side entries', () => {
  const r = parseRoadmap(ROADMAP);
  assert.equal(r.title, 'System Design Roadmap');
  assert.deepEqual(r.sections.map((s) => [s.id, s.order]), [['load-balancers', 1], ['caching', 2]]);
  assert.deepEqual(r.sections[0].entries, [{ id: 'load-balancers', title: 'Load Balancers', edge_kind: 'solid' }, { id: 'layer-4-load-balancing', title: 'Layer 4 Load Balancing', edge_kind: 'dashed' }]);
  assert.deepEqual(r.sections[1].entries.map((e) => e.id), ['caching', 'cache-aside', 'write-through']);
});

const MD = `# Primer
## Motivation
- [Learn](https://x)
## ⚙️ [Load balancer](#lb)
Text with a [link](https://y) inline.
### Layer 4 load balancing
### Source(s) and further reading
- [Some article](https://z)
## Cache
- [Cache-aside](https://a)
- [Cache-aside](https://a)
- [anchor](#cache)
\`\`\`
## not a heading
\`\`\`
### Easy
- [Design a URL shortener](https://u)
`;

test('markdown TOC: H2 sections (each citable as its own first entry), H3 headings and link bullets as entries; meta sections, sources and anchors skipped', () => {
  const r = parseMarkdownToc(MD);
  assert.deepEqual(r.sections.map((s) => s.title), ['Load balancer', 'Cache']);
  assert.deepEqual(r.sections[0].entries.map((e) => e.title), ['Load balancer', 'Layer 4 load balancing']);
  assert.deepEqual(r.sections[1].entries.map((e) => e.id), ['cache', 'cache-aside', 'design-a-url-shortener']);
  assert.equal(cleanTitle('[[⬆]](#toc) <a name="x">Tips:</a>'), 'Tips');
});

const SOURCES = { entries: [
  { id: 'roadmap', kind: 'roadmap.sh', ref: 'https://roadmap.sh/x', fetched: '2026-11-17', sha256: 'a'.repeat(64), sections: parseRoadmap(ROADMAP).sections },
  { id: 'primer', kind: 'docs', ref: 'https://x', fetched: '2026-11-17', sha256: 'b'.repeat(64), sections: parseMarkdownToc(MD).sections },
] };

test('spine: 1 on a solid roadmap entry, 0.4 on a dashed one, 0 when no roadmap ref', () => {
  assert.equal(spineFor([{ source: 'roadmap', section: 'caching', entry: 'caching' }], SOURCES), 1);
  assert.equal(spineFor([{ source: 'roadmap', section: 'caching', entry: 'cache-aside' }, { source: 'primer', section: 'cache', entry: 'cache-aside' }], SOURCES), 0.4);
  assert.equal(spineFor([{ source: 'primer', section: 'cache', entry: 'cache-aside' }], SOURCES), 0);
});

test('candidates are normalised: unknown refs dropped and reported, duplicates rejected, spine computed', () => {
  const { items, errors } = normaliseCandidates([
    { id: 'Cache Aside', title: 'Cache-aside', aliases: ['lazy loading', 'lazy loading'], refs: [{ source: 'roadmap', section: 'caching', entry: 'cache-aside' }, { source: 'primer', section: 'cache', entry: 'nope' }] },
    { id: 'cache-aside', title: 'dup', aliases: [], refs: [] },
  ], SOURCES);
  assert.deepEqual(items, [{ id: 'cache-aside', title: 'Cache-aside', aliases: ['lazy loading'], spine: 0.4, refs: [{ source: 'roadmap', section: 'caching', entry: 'cache-aside' }] }]);
  assert.equal(errors.length, 2);
});

test('citations must name a known source and an entry in it (entry or section/entry)', () => {
  const pass = { topics: [{ id: 't', sources: [{ source: 'primer', entry: 'cache/cache-aside' }, { source: 'roadmap', entry: 'caching' }, { source: 'primer', entry: 'missing' }, { source: 'ghost', entry: 'x' }] }] };
  assert.deepEqual(citationErrors(pass, SOURCES).map((e) => e.message), ['cites unknown entry primer/missing', 'cites unknown source ghost']);
});

test('source digest truncates long sections and counts the rest', () => {
  const d = sourceDigest(SOURCES, { maxEntries: 1 });
  assert.equal(d[0].sections[1].entries.length, 1);
  assert.equal(d[0].sections[1].more, 2);
});

test('reStructuredText and setext headings count as sections (Python docs and PEPs are .rst), tables and front matter do not', () => {
  const RST = ['PEP: 318', 'Title: Decorators for Functions and Methods', '', 'Abstract', '========', '', 'Some text.', '', 'Motivation', '==========', '', 'Why Is This So Hard?', '--------------------', '', '    indented code', '    ----', '', 'Current Syntax', '==============', '', 'Syntax Alternatives', '-------------------'].join('\n');
  const r = parseMarkdownToc(RST);
  assert.deepEqual(r.sections.map((x) => x.title), ['Abstract', 'Current Syntax'], 'the first adornment is the section level; Motivation is a skipped meta section');
  assert.deepEqual(r.sections[1].entries.map((x) => x.title), ['Current Syntax', 'Syntax Alternatives']);
  assert.deepEqual(parseMarkdownToc('Guide\n=====\n\nUsage\n-----\n\nText.').sections.map((x) => x.title), ['Usage'], 'setext: a single top heading is the document title, as with #');
  assert.equal(underlinedToAtx('---\ntitle: x\n---\n| a | b |\n|---|---|\n'), '---\ntitle: x\n---\n| a | b |\n|---|---|\n', 'front matter and table rules are not headings');
});
