export const V2_FIELDS = ['answer', 'example', 'how', 'check', 'deeper'];
export const isV2 = (topic) => typeof topic.answer === 'string' && topic.answer.trim().length > 0;

export function lessonBeats(topic) {
  return (topic.parts || []).flatMap((p) => p.beats.map((b) => ({ ...b, part: p.id })));
}

export function lessonLayout(topic) {
  const beats = lessonBeats(topic);
  if (isV2(topic)) {
    return {
      v2: true, beats, beat: beats[0] || null,
      answer: { md: topic.answer }, example: topic.example ? { md: topic.example } : null,
      how: topic.how ? [{ md: topic.how.md }] : [], visual: topic.how?.visual ? { id: 'how-visual', block: topic.how.visual } : null,
      check: topic.check ? { id: 'check', block: { type: 'check', question: topic.check } } : null,
      deeper: (topic.deeper || []).map((d, i) => ({ id: `deeper-${i + 1}`, title: d.title, md: d.md })),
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
