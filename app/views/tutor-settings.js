import { html, useEffect, Md, cx } from '../lib.js';
import { useStore, setSetting } from '../store.js';
import { useTutorBridge, refreshTutor } from '../tutor-client.js';
import { PROVIDERS, PROVIDER_IDS, providerOf, tutorSetting, tutorStatus, modelsOf, modelLabel, effortsOf, effortFor, EFFORT_LABELS } from '../core/tutor.js';

export const resetLabel = (t) => (t ? new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');

export function TutorChip({ st }) {
  return html`<span class=${cx('tutor-chip', st.state)} data-testid="tutor-chip" title=${st.reason || ''}><i></i><${Md} src=${st.state === 'quota' ? `${st.chip}, resets ${resetLabel(st.resetsAt)}` : st.chip} inline /></span>`;
}

export function TutorSettings() {
  const { state } = useStore();
  const { bridge, health, checking } = useTutorBridge();
  useEffect(() => { refreshTutor({ force: true }); }, []);
  const s = state.settings;
  const provider = providerOf(s);
  const st = tutorStatus({ bridge, health, settings: s, t: Date.now() });
  const models = modelsOf(health, provider);
  const model = s.tutor_models?.[provider] || '';
  const efforts = effortsOf(health, provider, model || null);
  const effort = effortFor(health, provider, model || null, s);
  const save = (key, value) => setSetting(key, { ...(s[key] || {}), [provider]: value || null });
  return html`<div class="set-group tutor-settings" data-testid="tutor-settings">
    <div class="kicker">AI tutor</div>
    <p class="small muted">Answers your doubts through your own Claude or ChatGPT subscription, one at a time. No API key and nothing billed per question.</p>
    <div class="ts-status"><${TutorChip} st=${st} /><button class="link-btn" data-testid="tutor-recheck" onClick=${() => refreshTutor({ force: true })}>${checking ? 'Checking…' : 'Check again'}</button></div>
    ${!bridge && html`<p class="small muted"><${Md} src="Start the app with \`npm start\` to connect the tutor. Until then the doubt window answers with prepared, mocked explanations." inline /></p>`}
    <div class="ts-providers" role="radiogroup" aria-label="Tutor provider">
      ${PROVIDER_IDS.map((id) => {
        const h = health?.providers?.[id];
        const off = !!health && !h?.connected;
        const P = PROVIDERS[id];
        const sub = !health ? 'connection not checked' : off ? `${P.label} not connected — ${P.hint}` : `${h.login} · ${P.product} ${h.version || ''}`.trim();
        return html`<button type="button" role="radio" aria-checked=${provider === id ? 'true' : 'false'} class=${cx('ts-provider', provider === id && 'on', off && 'off')} disabled=${off} data-testid=${`tutor-provider-${id}`} onClick=${() => setSetting('tutor', tutorSetting(id))}>
          <span class="ts-radio"></span><span class="ts-name"><b>${P.label}</b><span class="small"><${Md} src=${sub} inline /></span></span>
        </button>`;
      })}
    </div>
    ${models.length > 0 && html`<label class="ts-field"><span>Model</span>
      <select data-testid="tutor-model" onChange=${(e) => save('tutor_models', e.target.value)}>
        <option value="" selected=${!model}>Default · ${modelLabel(health, provider, null)}</option>
        ${models.map((m) => html`<option value=${m.id} selected=${model === m.id}>${m.label}${m.description ? ` — ${m.description}` : ''}</option>`)}
      </select></label>`}
    ${efforts.length > 0 && html`<div class="ts-field"><span>Effort</span>
      <div class="seg" role="radiogroup" aria-label="Effort" data-testid="tutor-effort">${efforts.map((e) => html`<button type="button" role="radio" aria-checked=${effort === e ? 'true' : 'false'} data-effort=${e} class=${cx('seg-btn', effort === e && 'on')} onClick=${() => save('tutor_efforts', e)}>${EFFORT_LABELS[e] || e}</button>`)}</div></div>`}
  </div>`;
}
