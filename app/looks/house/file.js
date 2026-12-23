// One of his own files, to read: on the room's laptop and from "Your files" at home. It is read here and changed only
// where it is run; on this computer the folder it lies in can be opened.
import { html, useState, useEffect } from '../../lib.js';
import { filesWhere, showFolder } from '../../files.js';
import { CodeBox } from '../../views/code.js';
import { Ic } from '../icons.js';

export function FileCard({ name, text, onClose }) {
  const [disk, setDisk] = useState(false);
  useEffect(() => {
    let live = true;
    filesWhere().then((w) => live && setDisk(w.kind === 'disk')).catch(() => {});
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => { live = false; window.removeEventListener('keydown', esc); };
  }, []);
  return html`<div class="lk-panel hs-file" role="dialog" aria-label=${`Your ${name}`} data-testid="own-file"><div class="lk-face">
    <div class="lk-head"><b>${name}</b><span class="hs-file-keys">${disk && html`<button type="button" class="lk-word" onClick=${() => showFolder().catch(() => {})}>Show its folder</button>`}<button type="button" class="lk-iconkey" aria-label="Close" onClick=${onClose}><${Ic} n="close" /></button></span></div>
    <div class="hs-file-text lk-scroll"><${CodeBox} code=${text} kind=${{ kind: 'python' }} bar=${false} /></div>
  </div></div>`;
}
