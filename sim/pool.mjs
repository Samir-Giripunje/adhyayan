import { Worker } from 'node:worker_threads';
import { cpus } from 'node:os';

export function makePool(n = Math.max(1, cpus().length - 1)) {
  const workers = Array.from({ length: n }, () => new Worker(new URL('./worker.mjs', import.meta.url)));
  const idle = [...workers];
  const queue = [];
  const pending = new Map();
  let seq = 0;
  const pump = () => {
    while (idle.length && queue.length) {
      const w = idle.pop();
      const { id, job } = queue.shift();
      w.once('message', (msg) => { idle.push(w); const p = pending.get(msg.id); pending.delete(msg.id); if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg); pump(); });
      w.postMessage({ id, job });
    }
  };
  return {
    size: n,
    run(job) { return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); queue.push({ id, job }); pump(); }); },
    close() { return Promise.all(workers.map((w) => w.terminate())); },
  };
}

export async function inlinePool() {
  const { runJob } = await import('./jobs.mjs');
  return { size: 1, run: async (job) => runJob(job), close: async () => {} };
}
