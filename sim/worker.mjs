import { parentPort } from 'node:worker_threads';
import { runJob } from './jobs.mjs';

parentPort.on('message', ({ id, job }) => {
  try { parentPort.postMessage({ id, ...runJob(job) }); } catch (e) { parentPort.postMessage({ id, error: `${e.stack || e}` }); }
});
