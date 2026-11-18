const PAID_OR_NESTED = /^(ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|ANTHROPIC_BASE_URL|OPENAI_API_KEY|OPENAI_BASE_URL|CODEX_API_KEY|CLAUDECODE|CLAUDE_CODE_USE_(BEDROCK|VERTEX|FOUNDRY)|CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|CHILD_SESSION|SESSION_ATTENDED|EXECPATH)|CLAUDE_CODE_MESSAGING_.*|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_AGENT_SDK_VERSION|CLAUDE_PLUGIN_DATA|CODEX_COMPANION_SESSION_ID)$/;

export function subscriptionEnv(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([k, v]) => v != null && !PAID_OR_NESTED.test(k)));
}

export class TutorError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
}

export const epochMs = (x) => (x == null ? null : x < 1e12 ? x * 1000 : x);

export function withTimeout(promise, ms, what) {
  let t;
  return Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(new TutorError('timeout', `${what} timed out after ${ms / 1000}s`)), ms); })]).finally(() => clearTimeout(t));
}
