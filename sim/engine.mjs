import * as mod from 'node:module';

const shim = new URL('./ts-fsrs-shim.mjs', import.meta.url).href;
const hooks = { resolve: (specifier, context, next) => (specifier === 'ts-fsrs' ? { url: shim, shortCircuit: true } : next(specifier, context)) };
if (mod.registerHooks) mod.registerHooks(hooks);
else throw new Error('Node ≥ 22.15 is needed for module.registerHooks');

export const ENGINE_SIM = new URL('../../../sim/sim.mjs', import.meta.url);
const engine = await import(ENGINE_SIM.href);
export const { sched, mulberry, at, dueDay, ASSUME } = engine;
