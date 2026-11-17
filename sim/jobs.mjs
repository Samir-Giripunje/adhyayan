import { loadGolden, loadCourseDir, streamCourse, cellModel, runSeed } from './harness.mjs';
import { emptyAgg, addSeed } from './criteria.mjs';

const sources = {}, built = {};
const srcOf = (key) => (sources[key] ||= key === 'stream' ? streamCourse({ units: 60 }) : key === 'stream-26' ? streamCourse({ units: 36 }) : key.startsWith('course:') ? loadCourseDir(key.slice(7)) : loadGolden(key));

export function runJob(job) {
  const src = srcOf(job.src);
  const days = job.days || undefined;
  const bkey = `${job.src}|${job.cell.D}|${job.cell.R}|${job.cell.s}|${(days || []).join(',')}`;
  const b = (built[bkey] ||= cellModel(src, { ...job.cell, ...(days ? { days } : {}) }));
  const agg = emptyAgg();
  for (let seed = job.from; seed <= job.to; seed++) addSeed(agg, runSeed(src, b, job.cell, seed, { ...job.opts, monotone: job.opts?.monotone && seed <= 40 }));
  return { agg };
}
