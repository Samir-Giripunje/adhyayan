import { html, useEffect, Md, cx } from '../lib.js';
import { useStore, setSetting } from '../store.js';
import { useTutorBridge, refreshTutor } from '../tutor-client.js';
import { PROVIDERS, PROVIDER_IDS, providerOf, tutorSetting, tutorStatus, modelsOf, modelLabel, effortsOf, effortFor, EFFORT_LABELS } from '../core/tutor.js';
import { Button, RadioCards, Segmented, Select, Field } from './kit.js';
import { InstallHelp } from './desktop.js';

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
    <div class="ts-status"><${TutorChip} st=${st} /><${Button} variant="link" data-testid="tutor-recheck" onClick=${() => refreshTutor({ force: true })}>${checking ? 'Checking…' : 'Check again'}</${Button}></div>
    ${!bridge && html`<p class="small muted"><${Md} src="Start the Adhyayan app on your computer to connect the tutor. Until then the doubt window answers with example explanations from the lesson." inline /></p>`}
    <${RadioCards} class="ts-providers" label="Tutor provider" value=${provider} onChange=${(id) => setSetting('tutor', tutorSetting(id))} options=${PROVIDER_IDS.map((id) => {
      const h = health?.providers?.[id];
      const off = !!health && !h?.connected;
      const P = PROVIDERS[id];
      const sub = !health ? 'connection not checked' : h?.installed === false ? `${P.product} not found on this computer` : off ? `${P.label} not connected — ${P.hint}` : `${h.login} · ${P.product} ${h.version || ''}`.trim();
      return { value: id, title: P.label, sub: html`<${Md} src=${sub} inline />`, disabled: off, testid: `tutor-provider-${id}` };
    })} />
    <${InstallHelp} health=${health} />
    ${models.length > 0 && html`<div class="ts-field"><${Field} label="Model">${(p) => html`<${Select} data-testid="tutor-model" value=${model} onChange=${(e) => save('tutor_models', e.target.value)} ...${p}
        options=${[['', `Default · ${modelLabel(health, provider, null)}`], ...models.map((m) => [m.id, `${m.label}${m.description ? ` — ${m.description}` : ''}`])]} />`}</${Field}></div>`}
    ${efforts.length > 0 && html`<div class="ts-field"><span class="field-label" id="ts-effort">Effort</span>
      <${Segmented} radio label="Effort" testid="tutor-effort" value=${effort} onChange=${(e) => save('tutor_efforts', e)} options=${efforts.map((e) => ({ value: e, label: EFFORT_LABELS[e] || e, attrs: { 'data-effort': e } }))} /></div>`}
  </div>`;
}
