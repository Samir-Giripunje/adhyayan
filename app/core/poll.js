// How often the page asks the local app about work in progress: every 1.5 s while something is being written or built,
// every 15 s otherwise. Test-only hook: a smoke test may give window an __adhyTestPoll of { live, idle } (ms) from an init
// script before the page loads, to see each state sooner. Nothing in the app sets it, so in normal use these are
// always 1500 and 15000.
export const POLL_MS = Object.freeze({ live: 1500, idle: 15000 });

export function pollMs(live, scope = globalThis) {
  const hook = scope?.__adhyTestPoll;
  const ms = live ? hook?.live : hook?.idle;
  return Number.isFinite(ms) && ms > 0 ? ms : live ? POLL_MS.live : POLL_MS.idle;
}
