// "Know some of this already?": a few questions, each chosen by the answers before it, and what he may skip after them.
import { html, useState, useEffect, useMemo } from '../lib.js';
import { useStore, emit, emitMany } from '../store.js';
import { probeSet, probeItems, placementState, placementEvents, PLACEMENT } from '../core/placement.js';
import { gradeItem, emptyResponse, isAnswered } from '../core/items.js';
import { setCtx, setCheckMode } from './tutor.js';
import { Nowhere } from './chrome/nowhere.js';
import { DeskProbe } from './desk/probe.js';
import { Ending } from './desk/ending.js';
import { Note } from './desk/note.js';
import { wayTo } from './desk/ways.js';

const place = { name: 'What you already know' };
const fresh = () => ({ answers: [], i: 0, value: null, conf: 'think', t0: Date.now() });

export function PlacementPage({ courseId }) {
  const { derived, content } = useStore();
  const model = derived.models[courseId];
  const [log, setLog] = useState([]);
  const [cur, setCur] = useState(fresh);
  const [notes, setNotes] = useState([]);
  useEffect(() => { setCtx({ topic: null, layer: null, beat: null, beatTitle: '', section: 'Placement', selection: '', item: null }); setCheckMode(true); return () => setCheckMode(false); }, []);
  const { items, placement } = content.courses.atlas;
  const all = useMemo(() => (model ? Object.fromEntries(Object.keys(model.info).map((t) => [t, [...(placement?.[t] || []), ...(items[t] || [])]])) : {}), [courseId]);
  if (!model) return html`<${Nowhere} title="This course is not here">It may have left your shelf.</${Nowhere}>`;
  const probes = probeSet(model);
  const used = new Set(log.flatMap((r) => r.answers.map((a) => a.item)));
  let seen = log; // with the lessons that have no question to ask passed over
  let st = placementState(probes, seen);
  let ask = null;
  while (st.next) {
    ask = probeItems(all, st.next, new Set([...derived.E.exposure, ...used]));
    if (ask) break;
    seen = [...seen, { topic: st.next, answers: [], pending: true }];
    st = placementState(probes, seen);
  }
  if (!st.next && !seen.some((r) => r.answers.length)) {
    return html`<${Note} courseId=${courseId} place=${place} title="Not ready yet" testid="placement-pending" says=${['The questions for this are still being written. Start with the first lesson; you can come back to this later.']} />`;
  }
  if (!st.next) {
    const events = placementEvents(model, st.results);
    const known = events.filter((e) => e.result === 'claimed').map((e) => e.topic);
    const start = Object.entries(st.results).filter(([, r]) => r === 'frontier').map(([t]) => t);
    const save = () => emitMany([...seen.flatMap((r) => r.answers.map((a) => ['graded', { ...a.event }])), ...events.map((e) => ['placement.result', e])]);
    const n = known.length;
    return html`<${Ending} courseId=${courseId} topicId=${start[0] || null} place=${place} testid="placement-done" title=${n ? `You can skip ${n === 1 ? 'one lesson' : `${n} lessons`}` : 'Start from the beginning'}
      says=${[n > 0 && 'Each of them is looked at once more later, with a single question. If that one goes wrong, the lesson comes back.', start.length > 0 && `Start with **${start.map((t) => model.info[t].title).join('**, **')}**.`]}
      onward=${wayTo(courseId, n ? 'Skip these lessons' : 'Go on', `#/c/${courseId}`, 'placement-save', save)} others=${n ? [{ words: 'Keep them all', href: `#/c/${courseId}`, testid: 'placement-keep' }] : []} name="You know these already"
      answers=${known.map((t) => ({ id: t, topic: t, is: 'ok', title: model.info[t].title, testid: 'claim' }))} />`;
  }
  const it = ask[cur.i];
  const value = cur.value ?? emptyResponse(it);
  const next = () => {
    const r = gradeItem(it, value);
    const seconds = Math.round((Date.now() - cur.t0) / 1000);
    const said = { item: it.id, correct: !!r?.correct, confidence: cur.conf, seconds, assisted: false, event: { item: it.id, version: it.version, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: it.topic, kcs: it.kcs, ctx: 'placement', ref: `placement-${courseId}`, slot: null, correct: !!r?.correct, blank: !isAnswered(it, value), first: true, assisted: false, revealed: false, confidence: cur.conf, hints: 0, seconds } };
    const answers = [...cur.answers, said];
    if (answers.length >= PLACEMENT.perTopic) { setLog([...seen, { topic: st.next, answers }]); setCur(fresh()); } else setCur({ ...fresh(), answers, i: cur.i + 1 });
  };
  const part = {
    p: { attempt: `placement-${courseId}`, kind: 'placement', flags: notes }, answers: cur.value == null ? {} : { [it.id]: cur.value }, meta: {}, setAns: (id, v) => setCur({ ...cur, value: v }),
    note: (item, note) => { setNotes([...notes, { item }]); emit('paper.flag', { attempt: `placement-${courseId}`, item, reason: 'unclear', note }); },
  };
  return html`<${DeskProbe} part=${part} item=${it} courseId=${courseId} place=${place} no=${st.items + cur.answers.length + 1} most=${PLACEMENT.maxItems} sure=${cur.conf} onSure=${(conf) => setCur({ ...cur, conf })} onNext=${next} />`;
}
