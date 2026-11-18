import { slug } from './util.js';

const label = (n) => String(n?.data?.label || '').replace(/\s+/g, ' ').trim();
const centre = (n) => ({ x: n.position.x + (n.width || n.measured?.width || 0) / 2, y: n.position.y + (n.height || n.measured?.height || 0) / 2 });

function uniqueIds(entries) {
  const seen = new Map();
  return entries.map((e) => {
    const base = slug(e.title);
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return { ...e, id: n > 1 ? `${base}-${n}` : base };
  });
}

export function parseRoadmap(doc) {
  const nodes = (doc.nodes || []).filter((n) => label(n));
  const topics = nodes.filter((n) => n.type === 'topic').sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
  const subs = nodes.filter((n) => n.type === 'subtopic');
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const linked = new Map();
  for (const e of doc.edges || []) {
    const s = byId[e.source], t = byId[e.target];
    if (s?.type === 'topic' && t?.type === 'subtopic' && !linked.has(t.id)) linked.set(t.id, s.id);
    if (t?.type === 'topic' && s?.type === 'subtopic' && !linked.has(s.id)) linked.set(s.id, t.id);
  }
  const owned = Object.fromEntries(topics.map((t) => [t.id, []]));
  for (const cluster of subtopicClusters(subs, (doc.nodes || []).filter((n) => n.type === 'section'))) {
    const owner = cluster.map((s) => linked.get(s.id)).find(Boolean) || nearestTopic(rectOf(cluster), topics);
    if (owner) owned[owner].push(...cluster);
  }
  for (const list of Object.values(owned)) list.sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
  const sections = topics.map((t, i) => ({
    title: label(t), order: i + 1,
    entries: uniqueIds([{ title: label(t), edge_kind: 'solid' }, ...owned[t.id].map((s) => ({ title: label(s), edge_kind: 'dashed' }))]),
  }));
  return { title: typeof doc.title === 'string' ? doc.title : doc.title?.page || doc.title?.card || doc.slug, sections: withSectionIds(sections) };
}

const box = (n) => { const w = n.width || n.measured?.width || 0, h = n.height || n.measured?.height || 0; return { x1: n.position.x, y1: n.position.y, x2: n.position.x + w, y2: n.position.y + h }; };
const rectOf = (ns) => ns.map(box).reduce((a, b) => ({ x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1), x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2) }));
const gap = (a, b) => Math.hypot(Math.max(0, a.x1 - b.x2, b.x1 - a.x2), Math.max(0, a.y1 - b.y2, b.y1 - a.y2));
const inside = (p, r) => p.x >= r.x1 && p.x <= r.x2 && p.y >= r.y1 && p.y <= r.y2;

function subtopicClusters(subs, sectionBoxes) {
  const boxed = [];
  const left = new Set(subs);
  for (const sec of sectionBoxes) {
    const members = subs.filter((s) => left.has(s) && inside(centre(s), box(sec)));
    if (members.length) { boxed.push(members); members.forEach((m) => left.delete(m)); }
  }
  const columns = [];
  for (const s of [...left].sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y)) {
    const col = columns.find((c) => Math.abs(c[0].position.x - s.position.x) <= 10 && box(s).y1 - box(c[c.length - 1]).y2 <= 15);
    if (col) col.push(s); else columns.push([s]);
  }
  return [...boxed, ...columns];
}

function nearestTopic(rect, topics) {
  const cy = (rect.y1 + rect.y2) / 2;
  let best = null, bestKey = null;
  for (const t of topics) {
    const r = box(t);
    const key = [gap(rect, r), Math.abs((r.y1 + r.y2) / 2 - cy)];
    if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1])) { best = t; bestKey = key; }
  }
  return best?.id;
}

const SKIP_SECTION =/^(table of contents|contents|index\b|motivation|anki|contributing|credits|contact|license|translations?|under development|courses|newsletters|youtube|books|must-read|study guide|coding resource)/i;
const SKIP_BLOCK = /^(source\(s\)|sources? and further reading|further reading|disadvantage\(s\)|credits)(\W|$)/i;
const NOT_AN_ENTRY = /^(easy|medium|hard|next steps)(\W|$)/i;

export function cleanTitle(s) {
  return s.replace(/<[^>]+>/g, '').replace(/\[\[?⬆\]?\]\([^)]*\)/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/gu, '').replace(/[*_`]/g, '').replace(/:\s*$/, '').replace(/\s+/g, ' ').trim();
}

const ADORN = /^([=\-~^*#"'`:+])\1{2,}\s*$/;

export function underlinedToAtx(text) {
  const lines = String(text).split('\n');
  const order = [];
  const out = [];
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*```/.test(l)) fence = !fence;
    const next = lines[i + 1];
    const title = l.trim();
    if (!fence && next && ADORN.test(next) && title && !ADORN.test(l) && !/^\s/.test(l) && next.trim().length >= title.length) {
      const ch = next.trim()[0];
      const over = out.length > 0 && ADORN.test(out[out.length - 1]) && out[out.length - 1].trim()[0] === ch;
      if (over) out.pop();
      const key = `${over ? 'o' : 'u'}${ch}`;
      if (!order.includes(key)) order.push(key);
      out.push(`${'#'.repeat(Math.min(6, order.indexOf(key) + 1))} ${title}`);
      i++;
      continue;
    }
    out.push(l);
  }
  return out.join('\n');
}

const TOC_SECTION = /^(table of contents|contents|topics|toc)$/i;
export const JUNK_SECTION = [
  /\b(buy|purchase|pre-?order|discount|coupon|promo code|affiliate|advertis\w*|kindle edition|leanpub)\b/i,
  /\b(sponsors?|sponsorship|donat(e|ions?)|patreon|ko-?fi|buy me a coffee|support (this|the|my|our) (project|repo|work))\b/i,
  /\b(star history|stargazers|github stars)\b/i,
  /^other\b.*\b(notes|certifications?|courses|repos(itories)?|projects|guides|cheat ?sheets?)\b/i,
  /^(related|similar|more) (projects|repos(itories)?|courses|links|resources|notes)\b/i,
  /^(see also|useful links|links|resources|references|disclaimers?|survey|feedback|acknowledge?ments?|contributors?|authors?|about( (me|us|the author))?|change ?log|faq|practice exams? \(dumps\)|dumps)$/i,
];
export const isJunk = (title) => JUNK_SECTION.some((re) => re.test(title));
const OUT_OF_SCOPE = /\bout[- ]of[- ]scope\b/i;
const skipTitle = (t) => SKIP_SECTION.test(t) || isJunk(t) || OUT_OF_SCOPE.test(t);
const shortItem = (t) => t.length >= 2 && t.length <= 120 && t.split(/\s+/).length <= 14 && !/[.:;]$/.test(t);
const splitList = (t) => (t.split(',').length >= 3 ? t.split(',') : [t]).map((x) => x.trim()).filter(shortItem);

export function parseMarkdownToc(md, { maxEntries = 40 } = {}) {
  const lines = underlinedToAtx(md).split('\n');
  const h2 = lines.filter((l) => /^#\s/.test(l)).length > 1 ? 1 : lines.some((l) => /^##\s/.test(l)) ? 2 : 1;
  const sections = [];
  const dropped = [];
  let cur = null, skipping = false, fence = false, item = null;
  for (const raw of lines) {
    if (/^\s*```/.test(raw)) { fence = !fence; continue; }
    if (fence) continue;
    const h = /^(#{1,6})\s+(.*)$/.exec(raw);
    if (h) {
      const level = h[1].length, title = cleanTitle(h[2]);
      item = null;
      if (level === h2) {
        const toc = TOC_SECTION.test(title);
        const junk = !!title && !toc && skipTitle(title);
        if (junk) dropped.push(title);
        cur = !title || junk ? null : { title, entries: [{ title }], plain: [], structured: false, toc, items: [] };
        if (cur) sections.push(cur);
        skipping = false;
      } else if (level > h2 && cur) {
        skipping = SKIP_BLOCK.test(title) || isJunk(title) || OUT_OF_SCOPE.test(title);
        if (!skipping && title && !NOT_AN_ENTRY.test(title)) { cur.entries.push({ title }); cur.structured = true; }
      }
      continue;
    }
    if (!cur || skipping) continue;
    const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(raw);
    if (!bullet) continue;
    const indent = bullet[1].length;
    const link = /^\[([^\]]+)\]\(([^)]*)\)/.exec(bullet[2]);
    if (link && indent <= 3) {
      const title = cleanTitle(link[1]), href = link[2].trim();
      item = null;
      if (href.startsWith('#') || !title || SKIP_BLOCK.test(title) || skipTitle(title)) continue;
      if (cur.toc) { item = { title, href, children: [] }; cur.items.push(item); continue; }
      cur.entries.push({ title, href });
      cur.structured = true;
      continue;
    }
    const text = cleanTitle(bullet[2]);
    if (cur.toc) { if (item && indent >= 2) item.children.push(...splitList(text)); continue; }
    if (indent <= 6 && shortItem(text)) cur.plain.push({ title: text });
  }
  const flat = [];
  for (const s of sections) {
    if (!s.toc) { flat.push({ title: s.title, entries: s.structured ? s.entries : [...s.entries, ...s.plain] }); continue; }
    if (s.items.length < 3) { dropped.push(s.title); continue; }
    for (const it of s.items) flat.push({ title: it.title, entries: [{ title: it.title, ...(it.children.length ? {} : { href: it.href }) }, ...it.children.map((title) => ({ title }))] });
  }
  const links = [];
  const out = flat.map((s, i) => {
    const seen = new Set();
    const entries = s.entries.filter((e) => { const k = e.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, maxEntries);
    for (const e of entries) if (e.href) links.push({ section: i, title: e.title, href: e.href });
    return { title: s.title, order: i + 1, entries: uniqueIds(entries.map(({ title }) => ({ title }))) };
  }).filter((s) => s.entries.length || s.title);
  return { sections: withSectionIds(out), dropped, links };
}

export function spliceSections(sections, pages) {
  const after = new Map();
  for (const p of pages) after.set(p.after, [...(after.get(p.after) || []), ...p.sections]);
  const merged = sections.flatMap((s, i) => [s, ...(after.get(i) || [])]);
  return withSectionIds(merged.map((s, i) => ({ ...s, order: i + 1 })));
}

export function sourceQuality({ sections, dropped = [] }, { minSections = 2, minEntries = 3 } = {}) {
  const n = sections.length;
  const entries = sections.reduce((a, s) => a + s.entries.length, 0);
  const junk = dropped.filter(isJunk).length;
  if (n >= minSections && entries >= minEntries && junk <= n) return { ok: true, sections: n, entries };
  const reason = !n && junk ? `no course content: only ${junk} section(s) of ads, link lists or other notes`
    : junk > n ? `mostly ads, link lists or other notes (${junk} of ${junk + n} sections)`
      : `too thin: ${n} section(s), ${entries} entries`;
  return { ok: false, sections: n, entries, reason };
}

export const looksHtml = (text) => /^\s*(<!doctype html|<html|<\?xml)/i.test(text) || /<body[\s>]/i.test(String(text).slice(0, 5000));

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(parseInt(e.slice(e[1] === 'x' || e[1] === 'X' ? 2 : 1), e[1] === 'x' || e[1] === 'X' ? 16 : 10)) : ENTITIES[e.toLowerCase()] ?? m));
const plainText = (s) => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export function htmlToMarkdown(html) {
  const body = String(html).replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|nav|header|footer|aside|noscript|svg|form|template)\b[\s\S]*?<\/\1>/gi, ' ');
  const main = /<main\b[\s\S]*?<\/main>/i.exec(body)?.[0] || /<article\b[\s\S]*?<\/article>/i.exec(body)?.[0] || body;
  return main
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, t) => `\n\n${'#'.repeat(+n)} ${plainText(t)}\n\n`)
    .replace(/<a\b[^>]*href\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, t) => `[${plainText(t)}](${href})`)
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/(p|div|ul|ol|li|section|table|tr|dd|dt)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .split('\n').map((l) => decode(l).replace(/[ \t]+/g, ' ').trim()).filter((l, i, a) => l || a[i - 1]).join('\n')
    .replace(/\n- \n+/g, '\n- ');
}

function withSectionIds(sections) {
  const ids = uniqueIds(sections.map((s) => ({ title: s.title })));
  return sections.map((s, i) => ({ id: ids[i].id, title: s.title, order: s.order, entries: s.entries.map(({ id, title, edge_kind }) => ({ id, title, ...(edge_kind ? { edge_kind } : {}) })) }));
}

export function entryIndex(sources) {
  const index = new Map();
  for (const src of sources.entries) for (const sec of src.sections) for (const e of sec.entries) index.set(`${src.id}|${sec.id}|${e.id}`, { source: src, section: sec, entry: e });
  return index;
}

export function spineFor(refs, sources) {
  const index = entryIndex(sources);
  let spine = 0;
  for (const r of refs) {
    const hit = index.get(`${r.source}|${r.section}|${r.entry}`);
    if (!hit || hit.source.kind !== 'roadmap.sh') continue;
    if (hit.entry.edge_kind === 'solid') return 1;
    spine = 0.4;
  }
  return spine;
}

export function normaliseCandidates(items, sources) {
  const index = entryIndex(sources);
  const errors = [];
  const seen = new Set();
  const out = [];
  for (const c of items) {
    const id = slug(c.id || c.title);
    if (seen.has(id)) { errors.push(`duplicate candidate ${id}`); continue; }
    seen.add(id);
    const refs = c.refs.filter((r) => {
      const ok = index.has(`${r.source}|${r.section}|${r.entry}`);
      if (!ok) errors.push(`${id}: unknown ref ${r.source}/${r.section}/${r.entry}`);
      return ok;
    });
    out.push({ id, title: c.title, aliases: [...new Set(c.aliases || [])], spine: spineFor(refs, sources), refs });
  }
  return { items: out, errors };
}

export function citationErrors(pass, sources) {
  const valid = new Set();
  for (const src of sources.entries) for (const sec of src.sections) for (const e of sec.entries) { valid.add(`${src.id}|${e.id}`); valid.add(`${src.id}|${sec.id}/${e.id}`); }
  const ids = new Set(sources.entries.map((s) => s.id));
  const errors = [];
  for (const t of pass.topics) for (const s of t.sources) {
    if (!ids.has(s.source)) errors.push({ target: t.id, message: `cites unknown source ${s.source}` });
    else if (sources.entries.find((x) => x.id === s.source).kind !== 'model-prior' && !valid.has(`${s.source}|${s.entry}`)) errors.push({ target: t.id, message: `cites unknown entry ${s.source}/${s.entry}` });
  }
  return errors;
}

export function sourceDigest(sources, { maxEntries = 12 } = {}) {
  return sources.entries.map((s) => ({ id: s.id, kind: s.kind, ref: s.ref, sections: s.sections.map((sec) => ({ id: sec.id, title: sec.title, entries: sec.entries.slice(0, maxEntries).map((e) => `${e.id}${e.edge_kind ? ` (${e.edge_kind})` : ''}: ${e.title}`), more: Math.max(0, sec.entries.length - maxEntries) })) }));
}

const SLICE_STOP = new Set(['the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'what', 'when', 'how', 'why', 'are', 'its', 'their', 'your', 'can', 'one', 'two', 'use', 'using', 'used', 'system', 'systems', 'design', 'designs', 'introduction', 'overview', 'basics', 'more', 'other', 'part', 'about', 'between', 'each', 'than', 'which', 'without']);
const stems = (s) => new Set((String(s).toLowerCase().match(/[a-z][a-z0-9]{2,}/g) || []).filter((w) => !SLICE_STOP.has(w)).map((w) => w.slice(0, 4)));

export function stageText(stage) {
  return [stage.title, ...(stage.provides || [])].join(' ');
}

export function sliceSources(sources, stage, coursePass, { share = 0.2, min = 6, max = 24 } = {}) {
  const want = stems(stageText(stage));
  const hits = (set) => { let n = 0; for (const w of set) if (want.has(w)) n++; return n; };
  return {
    entries: sources.entries.map((s) => {
      if (s.sections.length <= min) return s;
      const scored = s.sections.map((sec, i) => {
        const entries = stems(sec.entries.map((e) => e.title).join(' '));
        return { sec, i, score: 3 * hits(stems(sec.title)) + hits(entries) / Math.sqrt(Math.max(1, entries.size)) };
      }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i);
      const k = Math.min(max, Math.max(min, Math.round(share * s.sections.length)));
      return { ...s, sections: scored.slice(0, k).sort((a, b) => a.i - b.i).map((x) => x.sec), sliced_from: s.sections.length };
    }),
  };
}

export function sliceCandidates(candidates, sliced, stage) {
  const kept = new Set(sliced.entries.flatMap((s) => s.sections.map((sec) => `${s.id}:${sec.id}`)));
  const want = stems(stageText(stage));
  const inKept = (r) => kept.has(`${r.source}:${r.section}`);
  return { items: candidates.items.filter((c) => c.refs.some(inKept) || [...stems(c.title)].filter((w) => want.has(w)).length >= 2).map((c) => ({ ...c, refs: c.refs.some(inKept) ? c.refs.filter(inKept) : c.refs.slice(0, 1) })) };
}
