// What is known of a course he has not begun: its plan as it was drawn up, its forecast and its outline, read once.
import { useState, useEffect } from './lib.js';
import { useStore } from './store.js';

const sketchCache = {};
async function fetchJson(path, optional) {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) { if (optional) return null; throw new Error(`${path}: ${r.status}`); }
  return r.json();
}

function catalogueEntry(content, id) {
  const live = content.courses.courses[id];
  return (content.courses.catalogue || []).find((e) => e.id === id) || (live ? { id, dir: `courses/${id}`, course: id, label: live.course.title, grid: !!live.forecast } : null);
}

export function useSketchSource(id) {
  const { content } = useStore();
  const entry = catalogueEntry(content, id);
  const [src, setSrc] = useState(sketchCache[id] || null);
  useEffect(() => {
    if (!entry || sketchCache[id]) return;
    (async () => {
      try {
      const live = entry.course && content.courses.courses[entry.course];
      const [grid, intent, course, sketch, forecast, coursePass] = await Promise.all([
        entry.grid ? fetchJson(`${entry.dir}/forecast-grid.json`, true) : null,
        fetchJson(`${entry.dir}/intent.json`, true),
        live ? live.course : fetchJson(`${entry.dir}/course.json`),
        live ? live.sketch : fetchJson(`${entry.dir}/sketch.json`),
        live ? live.forecast : fetchJson(`${entry.dir}/forecast.json`, true),
        live ? live.coursePass : fetchJson(`${entry.dir}/course-pass.json`),
      ]);
      const architect = live ? live.architect : await Promise.all(course.stages.map((s) => fetchJson(`${entry.dir}/architect/${s.id}.json`)));
      sketchCache[id] = { entry, grid: grid?.forecasts || [], intent, course, sketch, forecast, coursePass, architect, diffs: live?.diffs || [], findings: live?.findings || null, live: !!live };
      setSrc(sketchCache[id]);
      } catch (e) { setSrc({ error: String(e.message || e), entry }); }
    })();
  }, [id]);
  return entry ? src : undefined;
}
