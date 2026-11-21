import * as mod from 'node:module';

const shim = new URL('./ts-fsrs-shim.mjs', import.meta.url).href;
const hooks = { resolve: (specifier, context, next) => (specifier === 'ts-fsrs' ? { url: shim, shortCircuit: true } : next(specifier, context)) };
if (mod.registerHooks) mod.registerHooks(hooks);
else throw new Error('Node ≥ 22.15 is needed for module.registerHooks');

// The engine's seeded learner simulator (sim.mjs and the rules it imports, rules.mjs), vendored unchanged from the
// planning workspace this app grew in (its sim/ folder, cairn-sim 1.1.0) so a clone of this repository runs the sim
// gate on its own. Its `ts-fsrs` import resolves to ./ts-fsrs-shim.mjs (the app's own FSRS port) through the hook above.
export const ENGINE_SIM = new URL('./vendor/sim.mjs', import.meta.url);
const engine = await import(ENGINE_SIM.href);
export const { sched, mulberry, at, dueDay, ASSUME } = engine;
