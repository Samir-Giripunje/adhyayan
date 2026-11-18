export const V2_FIELDS = ['answer', 'example', 'how', 'check', 'deeper'];
export const isV2 = (topic) => typeof topic.answer === 'string' && topic.answer.trim().length > 0;

export const WORD_CAPS = { micro: 400, standard: 800, big: 1200 };
export const PART_CAPS = { answer: 40, example: 80, how: 150, deeper: 250 };
export const V2_MINUTES = { micro: [5, 8], standard: [6, 12], big: [10, 16] };
export const EXIT_MIN = { micro: 2, standard: 3, big: 4 };
export const V2_BEAT = 'b-lesson';

export const mdText = (md) => (Array.isArray(md) ? md.join('\n\n') : String(md ?? ''));
export const hasDiagram = (md) => /```[\s\S]*?```/.test(mdText(md));
export function words(md) {
  return mdText(md).replace(/```[\s\S]*?```/g, ' ').replace(/[`*_#>|[\](){}]/g, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export function checkWords(q) {
  if (!q) return 0;
  return words([q.prompt_md, ...(q.options || []).flatMap((o) => [o.md, o.why_md])].map(mdText).join(' '));
}

export function lessonWords(topic) {
  const deeper = (topic.deeper || []).map((d) => words(`${d.title} ${mdText(d.md)}`));
  const parts = { answer: words(topic.answer), example: words(topic.example), how: words(topic.how?.md), check: checkWords(topic.check), deeper };
  return { ...parts, total: parts.answer + parts.example + parts.how + parts.check + deeper.reduce((a, n) => a + n, 0) };
}

export function readingMinutes(topic) {
  const visual = topic.how?.visual || hasDiagram(topic.how?.md) ? 1 : 0;
  return Math.ceil(lessonWords(topic).total / 200) + visual + (topic.check ? 1 : 0);
}

export function v2Parts(topic) {
  const blocks = [
    { type: 'prose', md: topic.answer },
    ...(topic.example ? [{ type: 'prose', md: topic.example }] : []),
    ...(topic.how ? [{ type: 'prose', md: topic.how.md }] : []),
    ...(topic.how?.visual ? [topic.how.visual] : []),
    ...(topic.check ? [{ type: 'check', question: topic.check }] : []),
    ...(topic.deeper || []).map((d) => ({ type: 'callout', kind: 'tip', title: d.title, md: d.md })),
  ];
  let n = 0;
  return [{ id: 'p1', title: topic.title, beats: [{
    id: V2_BEAT, title: topic.title, kcs: topic.kcs.map((k) => k.id), est_minutes: Math.max(1, topic.est_min - EXIT_MIN[topic.size]),
    blocks: blocks.map((block) => ({ id: `blk-${topic.id}-${String(++n).padStart(2, '0')}`, block })),
  }] }];
}

export function benchNames(unit) {
  const head = String(unit?.bench?.title || '').split(/[:(–—]| - /)[0].trim();
  return /^[A-Z][\w.-]{2,}$/.test(head) ? [head] : [];
}

export function benchHits(text, names) {
  return names.filter((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text));
}

export function lessonBeats(topic) {
  return (topic.parts || []).flatMap((p) => p.beats.map((b) => ({ ...b, part: p.id })));
}

export function lessonLayout(topic) {
  const beats = lessonBeats(topic);
  if (isV2(topic)) {
    const ids = v2Parts(topic)[0].beats[0].blocks.map((x) => x.id);
    let k = 0;
    const next = (on) => (on ? ids[k++] : null);
    const answer = { md: topic.answer, id: next(true) };
    const example = topic.example ? { md: topic.example, id: next(true) } : null;
    const how = topic.how ? [{ md: topic.how.md, id: next(true) }] : [];
    const visual = topic.how?.visual ? { id: next(true), block: topic.how.visual } : null;
    const check = topic.check ? { id: next(true), block: { type: 'check', question: topic.check } } : null;
    return {
      v2: true, beats, beat: beats[0] || null, answer, example, how, visual, check,
      deeper: (topic.deeper || []).map((d) => ({ id: next(true), title: d.title, md: d.md })),
    };
  }
  const [first, ...rest] = beats;
  if (!first) return null;
  const of = (type) => first.blocks.filter((x) => x.block.type === type);
  const prose = of('prose');
  const answer = prose[0] || null;
  const example = of('worked_example')[0] || null;
  const visual = of('visual')[0] || null;
  const check = of('check')[0] || null;
  const how = prose.slice(1);
  const used = new Set([answer, example, visual, check, ...how].filter(Boolean).map((x) => x.id));
  const leftover = first.blocks.filter((x) => !used.has(x.id));
  return {
    v2: false, beats, beat: first, answer, example, how, visual, check,
    deeper: [...(leftover.length ? [{ id: `${first.id}-more`, title: 'More on this', beat: first, blocks: leftover }] : []), ...rest.map((b) => ({ id: b.id, title: b.title, beat: b, blocks: b.blocks }))],
  };
}

export const mainEnd = (beat) => (beat.id === V2_BEAT ? beat.blocks.findLastIndex((x) => x.block.type !== 'callout') : beat.blocks.length - 1);

export function finishEvents(topic, read) {
  const beats = lessonBeats(topic);
  const done = new Set(read.beats);
  const events = beats.filter((b) => !done.has(b.id)).map((b) => ['lesson.beat', { topic: topic.id, beat: b.id, part: b.part, kcs: b.kcs, minutes: b.est_minutes }]);
  for (const p of topic.parts || []) {
    if (read.parts.has(p.id)) continue;
    events.push(['study.encounter', { topic: topic.id, topic_version: topic.version, part: p.id, kcs: [...new Set(p.beats.flatMap((b) => b.kcs))], minutes: p.beats.reduce((a, b) => a + b.est_minutes, 0), source: 'lesson' }]);
  }
  return events;
}
