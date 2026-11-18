export const LESSON_STATES = ['ready', 'writing', 'queued', 'paused', 'failed', 'none'];
export const RUN_LIVE = new Set(['waiting', 'running', 'paused']);
const LESSON_KINDS = new Set(['kcfix', 'lesson']);
const ACTIVE = new Set(['leased', 'submitted', 'validating']);
const LIVE = new Set(['queued', ...ACTIVE]);
export const FAILED_LINE = 'Couldn’t write this lesson.';

export function workerLive(worker, now, alive = () => true) {
  return !!worker && worker.state === 'on' && worker.want !== 'off' && !!worker.heartbeat && now - worker.heartbeat < 90e3 && (!worker.pid || alive(worker.pid));
}

function jobsFor(jobs, course, id, unit) {
  const mine = jobs.filter((j) => j.course === course && ((j.topic === id && LESSON_KINDS.has(j.kind)) || (j.kind === 'outline' && j.unit === unit)));
  return { topic: mine.filter((j) => j.topic === id), unit: mine.filter((j) => j.kind === 'outline') };
}

export function lessonState({ id, unit, status }, { course, jobs = [], live = false, run = null, held = new Set() }) {
  if (status && status !== 'stub') return { state: 'ready' };
  const runLive = run?.course === course && RUN_LIVE.has(run.state);
  const pending = (runLive && (run.topics || []).includes(id)) || held.has(id);
  const own = jobsFor(jobs, course, id, unit);
  const relevant = [...own.topic, ...(pending ? own.unit : [])];
  const open = relevant.filter((j) => LIVE.has(j.state));
  const blocked = [...own.topic, ...own.unit].find((j) => j.state === 'blocked');
  const failed = run?.course === course ? run.failed?.[id] : null;
  if (!open.length && (blocked || failed)) return { state: 'failed', message: FAILED_LINE };
  if (live && open.some((j) => ACTIVE.has(j.state))) return { state: 'writing' };
  if (pending && runLive && run.state === 'paused') return { state: 'paused', resetsAt: run.resetsAt || null };
  if (pending) return { state: 'queued' };
  return { state: 'none' };
}

export function lessonStates(topics, ctx) {
  return Object.fromEntries(topics.map((t) => [t.id, lessonState(t, ctx)]));
}

export function sectionState(section, { course, run = null, held = new Set(), topicStates = {} }) {
  const runLive = run?.course === course && RUN_LIVE.has(run.state);
  const writing = run?.course === course && run.writingSection === section.id;
  if (writing) return { state: 'writing' };
  if (run?.course === course && run.sectionFailed?.[section.id]) return { state: 'failed', message: 'Couldn’t write this section.' };
  const pendingTopics = run?.course === course ? run.sectionTopics?.[section.id] || [] : [];
  if (pendingTopics.length) {
    const states = pendingTopics.map((t) => topicStates[t]?.state).filter(Boolean);
    if (states.includes('writing')) return { state: 'writing' };
    if (states.includes('failed') && !states.some((s) => ['queued', 'paused'].includes(s))) return { state: 'failed', message: 'Couldn’t write these questions.' };
  }
  if ((runLive && ((run.sections || []).includes(section.id) || pendingTopics.length)) || held.has(section.id)) return runLive && run.state === 'paused' ? { state: 'paused', resetsAt: run.resetsAt || null } : { state: 'queued' };
  return { state: 'none' };
}

export const unwrittenOf = (states, ids) => ids.filter((id) => ['none', 'failed'].includes(states[id]?.state || 'none'));

export function nextLessonLine(state, practice) {
  const meanwhile = practice ? ' Meanwhile, practice what you have learned.' : '';
  switch (state) {
    case 'writing': return `Your next lesson is being written.${meanwhile}`;
    case 'queued': return `Your next lesson is queued to be written.${meanwhile}`;
    case 'paused': return `Your next lesson will be written when your usage limit resets.${meanwhile}`;
    case 'failed': return `Your next lesson couldn’t be written.${meanwhile}`;
    default: return `Your next lesson isn’t written yet.${meanwhile}`;
  }
}
