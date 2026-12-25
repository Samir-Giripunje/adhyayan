// Style lint: the CSS stays on the design tokens (app/css/tokens.css). Every colour, font size, z-index, duration,
// radius and shadow in app/css comes from a token; !important only in the two motion kill switches (reduced motion
// and plain mode); hover styles only for pointers that can hover. Explicit allow-list below.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';

const DIR = new URL('../../app/css/', import.meta.url);
const read = (f) => readFileSync(new URL(f, DIR), 'utf8');
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.css'));

// The allow-list. Diya (the tutor's lamp) keeps her own hand-tuned loop timings; her flame gradient is inline SVG in
// app/views/diya.js, outside the CSS. Syntax-highlighting colours are tokens (--code-*), defined in tokens.css.
const ALLOW = {
  rawDuration: (sel) => /\.(diya|dy-)/.test(sel),
  // tokens.css, and each look's own sheet (the sheet that names a look's colours)
  hexFiles: new Set(['tokens.css', 'look-house.css', 'look-code.css']),
  fontFiles: new Set(['tokens.css', 'fonts.css']),
};

// A small CSS reader: rules with their selector, declarations and enclosing at-rules.
function rules(src) {
  const s = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const out = [];
  let i = 0;
  const lineAt = (k) => s.slice(0, k).split('\n').length;
  function block(ctx, end) {
    while (i < end) {
      while (i < end && /\s/.test(s[i])) i++;
      if (i >= end) return;
      if (s[i] === '}') { i++; return; }
      const start = i;
      let depth = 0;
      while (i < end && !(depth === 0 && (s[i] === '{' || s[i] === ';'))) { if (s[i] === '(') depth++; if (s[i] === ')') depth--; i++; }
      const prelude = s.slice(start, i).trim();
      if (s[i] === ';') { i++; continue; }
      i++;
      if (/^@(media|supports|layer)/.test(prelude)) { block([...ctx, prelude], end); continue; }
      let d = 1, j = i;
      while (j < end && d) { if (s[j] === '{') d++; else if (s[j] === '}') d--; j++; }
      const body = s.slice(i, j - 1);
      const decls = [];
      let cur = '', p = 0;
      for (const ch of body) { if (ch === '(') p++; if (ch === ')') p--; if (ch === ';' && !p) { decls.push(cur); cur = ''; } else cur += ch; }
      decls.push(cur);
      out.push({ line: lineAt(start), ctx, sel: prelude.replace(/\s+/g, ' '), keyframes: prelude.startsWith('@keyframes'), fontFace: prelude.startsWith('@font-face'),
        decls: decls.map((x) => x.trim()).filter(Boolean).map((x) => { const k = x.indexOf(':'); const v = x.slice(k + 1).trim(); return { prop: x.slice(0, k).trim().toLowerCase(), value: v.replace(/\s*!important$/, ''), imp: /!important$/.test(v) }; }) });
      i = j;
    }
  }
  block([], s.length);
  return out;
}

// The complete sheets of the two looks (app/looks/README.md): they name their own sizes, so only what would break the
// page is checked here; that they draw every part is checked in the browser (tests/smoke/desk.test.js).
const LOOK_FILES = ['house', 'code'].flatMap((l) => readdirSync(new URL(`../looks/${l}/`, DIR)).filter((f) => f.endsWith('.css')).map((f) => `${l}/${f}`));
const readLook = (f) => readFileSync(new URL(`../looks/${f}`, DIR), 'utf8');

const ALL = FILES.flatMap((f) => rules(read(f)).map((r) => ({ ...r, file: f })));
const where = (r, d) => `${r.file}:${r.line} ${r.sel} { ${d.prop}: ${d.value} }`;
const each = (pred) => ALL.flatMap((r) => r.decls.filter((d) => pred(r, d)).map((d) => where(r, d)));

test('one entry stylesheet, layered, and nothing else: index.html loads app/css/index.css and no font CDN', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]), ['app/css/index.css']);
  assert.doesNotMatch(html, /fontsource|fonts\.googleapis/, 'fonts are self-hosted');
  const index = read('index.css');
  assert.match(index, /@layer vendor, reset, tokens, base, components, screens, looks, utilities;/);
  const imported = [...index.matchAll(/@import url\('([^']+)'\)/g)].map((m) => m[1]);
  assert.deepEqual(imported.filter((u) => /^(https?:)?\/\//.test(u)), [], 'no stylesheet from a CDN: KaTeX and CodeMirror come from app/vendor');
  const vendor = imported.filter((u) => u.startsWith('../vendor/'));
  assert.equal(vendor.length, 2, 'KaTeX and CodeMirror');
  for (const u of vendor) assert.match(index, new RegExp(`@import url\\('${u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'\\) layer\\(vendor\\);`), `${u} sits in the vendor layer`);
  assert.deepEqual(new Set(imported.filter((u) => !u.startsWith('../'))), new Set(FILES.filter((f) => f !== 'index.css')), 'every file in app/css is imported once');
  assert.deepEqual(new Set(imported.filter((u) => u.startsWith('../looks/')).map((u) => u.slice(9))), new Set(LOOK_FILES), 'and every sheet of a look');
  for (const old of ['styles.css', 'v2.css', 'lamplight.css', 'lamplight2.css']) assert.ok(!existsSync(new URL(`../../app/${old}`, import.meta.url)), `app/${old} is gone`);
  for (const f of FILES.filter((x) => !['index.css', 'fonts.css'].includes(x))) assert.match(read(f), /@layer (reset|tokens|base|components|screens|utilities)\b/, `${f} declares its layer`);
});

test('every stylesheet is well formed (balanced braces, no stray nesting)', () => {
  for (const f of FILES) {
    let depth = 0;
    for (const [n, line] of read(f).replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).split('\n').entries()) {
      for (const ch of line) { if (ch === '{') depth++; if (ch === '}') depth--; assert.ok(depth >= 0, `${f}:${n + 1} closes a block that is not open`); }
    }
    assert.equal(depth, 0, `${f} leaves a block open`);
  }
});

test('the self-hosted fonts exist, with their licences and metric-matched fallbacks', () => {
  const css = read('fonts.css');
  for (const m of css.matchAll(/url\(\.\.\/fonts\/([^)]+)\)/g)) assert.ok(existsSync(new URL(`../../app/fonts/${m[1]}`, import.meta.url)), m[1]);
  for (const fam of ['figtree', 'bricolage-grotesque', 'jetbrains-mono', 'eczar']) assert.ok(existsSync(new URL(`../../app/fonts/OFL-${fam}.txt`, import.meta.url)), `OFL for ${fam}`);
  assert.equal((css.match(/size-adjust:/g) || []).length, 4);
  assert.equal((css.match(/font-display: swap;/g) || []).length, 7);
});

test('no raw hex colour outside tokens.css', () => {
  assert.deepEqual(each((r, d) => !ALLOW.hexFiles.has(r.file) && /#[0-9a-f]{3,8}\b/i.test(d.value)), []);
});

test('!important only in the reduced-motion and plain-mode kill switches', () => {
  const ok = (r, d) => ['animation', 'transition', 'scroll-behavior'].includes(d.prop) && (r.ctx.some((c) => /prefers-reduced-motion: reduce/.test(c)) || /body\.plain-mode/.test(r.sel));
  assert.deepEqual(each((r, d) => d.imp && !ok(r, d)), []);
  assert.ok(ALL.some((r) => r.ctx.some((c) => /prefers-reduced-motion: reduce/.test(c)) && r.decls.some((d) => d.prop === 'animation' && d.value === 'none' && d.imp)), 'the reduced-motion switch is there');
  assert.ok(ALL.some((r) => /body\.plain-mode \*/.test(r.sel) && r.decls.some((d) => d.prop === 'transition' && d.imp)), 'the plain-mode switch is there');
});

test('font sizes only from the type scale', () => {
  // the size in a font shorthand: before the "/" of the line height, else the token right before the family
  const top = (v) => { const out = []; let cur = '', p = 0; for (const ch of v) { if (ch === '(') p++; if (ch === ')') p--; if (ch === ' ' && !p) { if (cur) out.push(cur); cur = ''; } else cur += ch; } if (cur) out.push(cur); return out; };
  const shorthand = (v) => { const t = top(v.replace(/\s*\/\s*/g, '/')); const slash = t.find((x) => x.includes('/')); return slash ? slash.split('/')[0] : t[t.length - 2]; };
  const sizeOf = (d) => (d.prop === 'font-size' ? d.value : d.prop === 'font' && !/^(inherit|initial)$/.test(d.value) ? shorthand(d.value) : null);
  const ok = (v) => v == null || /^var\(--fs-[a-z0-9]+\)$/.test(v) || /^\d*\.?\d+(em|%)$/.test(v) || /^(inherit|0)$/.test(v) || /^calc\(var\(--em/.test(v);
  assert.deepEqual(each((r, d) => !ALLOW.fontFiles.has(r.file) && !r.fontFace && !ok(sizeOf(d))), []);
});

test('z-index only from the named layers', () => {
  assert.deepEqual(each((r, d) => d.prop === 'z-index' && !/^var\(--z-[a-z]+\)$/.test(d.value)), []);
});

test('no raw durations: transitions and animations use the motion tokens', () => {
  const timed = (d) => /^(transition|animation)(-duration|-delay)?$/.test(d.prop);
  assert.deepEqual(each((r, d) => r.file !== 'tokens.css' && timed(d) && !ALLOW.rawDuration(r.sel) && /(^|[\s,(])\d*\.?\d+m?s\b/.test(d.value.replace(/calc\(var\(--dur-[a-z0-9]+\) \* \d*\.?\d+\)/g, ''))), []);
});

test('radius and shadows only from tokens', () => {
  const radius = (v) => v.split(/\s+/).every((p) => /^var\(--r-[a-z0-9]+\)$/.test(p) || /^(0|inherit)$/.test(p));
  const shadow = (v) => /^(none|inherit)$/.test(v) || v.split(/,(?![^(]*\))/).every((p) => /^var\(--[a-z0-9-]+\)$/.test(p.trim()));
  assert.deepEqual(each((r, d) => r.file !== 'tokens.css' && !r.keyframes && /radius$/.test(d.prop) && !radius(d.value)), []);
  assert.deepEqual(each((r, d) => r.file !== 'tokens.css' && d.prop === 'box-shadow' && !shadow(d.value)), []);
});

test('hover styles only where the pointer can hover (no sticky hover on touch)', () => {
  const bad = ALL.filter((r) => !r.keyframes && /:hover/.test(r.sel) && !r.ctx.some((c) => /\(hover: hover\)/.test(c))).map((r) => `${r.file}:${r.line} ${r.sel}`);
  assert.deepEqual(bad, []);
});

test('every token used is defined', () => {
  const css = [...FILES.map(read), ...LOOK_FILES.map(readLook)].join('\n');
  const defined = new Set([...css.matchAll(/(--[a-z0-9_-]+)\s*:/gi)].map((m) => m[1]));
  const runtime = new Set(['--far', '--weeks', '--tint', '--lc', '--cc', '--c', '--h', '--em', '--em-size', '--span', '--zoom', '--sbw', '--ov-width', '--cols', '--words', '--ed', '--rows', '--in', '--y', '--n', '--round', '--text-h', '--at', '--right', '--from', '--house-w', '--house-h', '--dg-lift']); // set per element or from JS
  const used = [...new Set([...css.matchAll(/var\((--[a-z0-9_-]+)/gi)].map((m) => m[1]))];
  assert.deepEqual(used.filter((u) => !defined.has(u) && !runtime.has(u)), []);
});

test('the two looks: each sheet stands in its own layer under its own name, and each has the same tokens', () => {
  for (const f of LOOK_FILES) {
    const css = readLook(f).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.match(css, /^\s*@layer looks \{/, `${f} is in the layer looks`);
    assert.ok(css.includes(`:root[data-look="${f.split('/')[0]}"]`), `${f} speaks only for its own look`);
    assert.doesNotMatch(css, /!important/, f);
    assert.equal(css.split('{').length, css.split('}').length, `${f} is balanced`);
  }
  // a token both desks use must exist in both looks, or one of them would silently draw nothing
  const own = (l) => new Set([...`${read(`look-${l}.css`)}${readLook(`${l}/desk.css`)}${readLook(`${l}/lesson.css`)}${readLook(`${l}/task.css`)}${read('desk.css')}${read('tokens.css')}`.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  for (const l of ['house', 'code']) {
    const has = own(l);
    const used = [...new Set([...`${read('desk.css')}${readLook(`${l}/desk.css`)}${readLook(`${l}/lesson.css`)}${readLook(`${l}/task.css`)}`.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]))];
    assert.deepEqual(used.filter((u) => !has.has(u) && !/^--(rows|in|y|n|round|text-h|words|at|right|stays|hl-.*|ic.*)$/.test(u)), [], `${l} has every token it uses`);
  }
});
