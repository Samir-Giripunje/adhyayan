// What stands over the desk: the folder with his files, and a tab for everything this screen has beside its words.
// Every surface that can stand there (program, prompt, picture, given file) begins with the same row, so nothing moves
// when he changes from one to the other.
import { html, useState, useEffect, useLayoutEffect, useRef } from '../../lib.js';
import { Ic, Niche, mac, on } from '../../looks/kit.js';
import { awayTabs } from '../../core/tabs-fit.js';
import { filesWhere, listVersions, showFolder, BROWSER_NOTE } from '../../files.js';

const TAG = { yours: 'yours', practice: 'practice', example: 'example', given: 'given', look: 'to look at' };
const when = (at) => {
  const d = new Date(at);
  const today = d.toDateString() === new Date().toDateString();
  return `${today ? 'today' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

// A small card that opens from a word and closes on Escape, a click beside it, or a choice.
export function useCard() {
  const [open, set] = useState(false);
  const box = useRef();
  useEffect(() => {
    if (!open) return undefined;
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); set(false); box.current?.querySelector('[aria-expanded]')?.focus(); } };
    const away = (e) => { if (!box.current?.contains(e.target)) set(false); };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', away, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', away, true); };
  }, [open]);
  return { open, set, box };
}

// His folder: where it is, how to see it in the Finder, and the earlier versions of the file on the desk.
// onOpen: his file is on the disk before the folder is shown
function Folder({ name, file, onVersion, onOpen }) {
  const card = useCard();
  const [where, setWhere] = useState(null);
  const [old, setOld] = useState(null);
  useEffect(() => {
    if (!card.open) return;
    filesWhere().then(setWhere, () => setWhere(null));
    if (file) listVersions(file, { folder: name }).then(setOld, () => setOld([])); else setOld([]);
  }, [card.open]);
  return html`<div class="d-folder-place" ref=${card.box}>
    <button type="button" class="d-folder" aria-label=${`The folder ${name}`} title=${name} aria-haspopup="true" aria-expanded=${card.open} data-testid="desk-folder" onClick=${() => card.set(!card.open)}><${Ic} n="folder" /><span data-extra>${name}</span></button>
    ${card.open && html`<div class="d-menu d-surface" data-testid="desk-folder-menu"><${Niche} />
      ${where?.kind === 'disk' && html`<p class="d-menu-say">Your files are in a real folder on this computer:</p><p class="d-path">${name === 'reports' ? where.path : where.path.replace(/reports$/, name)}</p>
        <button type="button" class="d-menu-row" data-testid="desk-show-folder" onClick=${async () => { card.set(false); await onOpen?.(); showFolder({ folder: name }).catch(() => {}); }}><${Ic} n="folder" /><span>${mac ? 'Show in Finder' : 'Show the folder'}</span></button>`}
      ${where?.kind === 'browser' && html`<p class="d-menu-say">${BROWSER_NOTE}</p>`}
      ${file && old && html`<p class="d-menu-head">Earlier versions of ${file}</p>
        ${old.length ? html`<ul class="d-versions">${old.slice(0, 12).map((v) => html`<li key=${v.id}><button type="button" class="d-menu-row" onClick=${() => { onVersion(v, when(v.at)); card.set(false); }}><${Ic} n="clock" /><span>${when(v.at)}</span></button></li>`)}</ul>` : html`<p class="d-menu-say">None yet. The app keeps one each time you run a changed file.</p>`}`}
    </div>`}
  </div>`;
}

const Name = ({ t }) => html`<b>${t.name}</b>${TAG[t.is] && !t.bare && html`<small data-is=${t.is}>${TAG[t.is]}</small>`}`;

// The tabs a short row has no room for (core/tabs-fit.js): behind a key that says how many there are, one under the other.
function More({ tabs, wanted, onShow }) {
  const card = useCard();
  const lit = tabs.some((t) => t.id === wanted);
  return html`<div class="d-more-place" ref=${card.box}>
    <button type="button" class="d-tab" aria-haspopup="true" aria-expanded=${card.open} data-lit=${on(lit)} data-place=${lit ? 'tab' : undefined} data-testid="desk-tabs-more" onClick=${() => card.set(!card.open)}><b>${tabs.length} more</b><${Ic} n=${card.open ? 'up' : 'down'} /></button>
    ${card.open && html`<div class="d-menu d-surface" data-testid="desk-tabs-menu"><${Niche} />
      ${tabs.map((t) => html`<button type="button" key=${t.id} class="d-menu-row d-menu-tab" data-testid=${`desk-tab-${t.id}`} onClick=${() => { card.set(false); onShow(t.id); }}><${Ic} n="box" /><${Name} t=${t} /></button>`)}</div>`}
  </div>`;
}

const MORE = 104; // the width of its key

// tabs: [{ id, name, is, bare }] (bare: without the word beside the name, where all of them are alike)   shown: the id of the one in front   wanted: the one his next move is behind, if it is not in front
export function Tabs({ tabs, shown, wanted, onShow, folder, file, onVersion, onOpen }) {
  const row = useRef();
  const wide = useRef({});            // how wide each tab is, measured while it stands in the row
  const [away, setAway] = useState([]);
  const [size, setSize] = useState(0);
  useEffect(() => {
    const sized = new ResizeObserver(() => setSize(row.current?.clientWidth || 0));
    sized.observe(row.current);
    document.fonts?.ready?.then(() => { wide.current = {}; setSize((n) => n + 0.1); });
    return () => sized.disconnect();
  }, []);
  // Names without their widths are put in the row first, all of them, and measured there before they are painted.
  const kind = (t) => `${t.id}·${t.name}·${t.is}·${!!t.bare}`;
  const names = tabs.map(kind).join('|');
  useLayoutEffect(() => {
    const el = row.current, list = el.querySelector('.d-tab-list');
    const hidden = [...list.querySelectorAll('.d-tab[hidden]')];
    hidden.forEach((x) => { x.hidden = false; });
    tabs.forEach((t, i) => { const x = list.querySelectorAll(':scope > .d-tab')[i], css = getComputedStyle(x); wide.current[kind(t)] = x.scrollWidth + parseFloat(css.marginRight) + 2; });
    hidden.forEach((x) => { x.hidden = true; });
    const css = getComputedStyle(el), f = el.querySelector('.d-folder-place'), fcss = f && getComputedStyle(f);
    const room = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - (f ? f.offsetWidth + (parseFloat(fcss.marginRight) || 0) : 0);
    const keep = tabs.flatMap((t, i) => (t.id === shown || t.id === wanted || t.is === 'prompt' ? [i] : []));
    const next = awayTabs(tabs.map((t) => wide.current[kind(t)]), room, keep, MORE).map((i) => tabs[i].id);
    setAway((was) => (was.join('|') === next.join('|') ? was : next));
  }, [names, shown, wanted, size]);
  const stand = tabs.filter((t) => !away.includes(t.id));
  const step = (e, t) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    onShow(stand[(stand.indexOf(t) + d + stand.length) % stand.length].id);
  };
  return html`<div class="d-tabs" ref=${row} data-place="edit" data-many=${on(tabs.length > 3)} data-full=${on(tabs.length > 5)}>
    ${folder && html`<${Folder} name=${folder} file=${file} onVersion=${onVersion} onOpen=${onOpen} />`}
    <div class="d-tab-list" role="tablist" aria-label="Beside the lesson">${tabs.map((t) => html`<button type="button" key=${t.id} class="d-tab" role="tab" hidden=${away.includes(t.id)} aria-selected=${t.id === shown} tabindex=${t.id === shown ? 0 : -1} data-is=${t.is} data-lit=${on(t.id === wanted)} data-place=${t.id === wanted ? 'tab' : undefined} data-testid=${away.includes(t.id) ? undefined : `desk-tab-${t.id}`}
      onClick=${() => onShow(t.id)} onKeyDown=${(e) => step(e, t)}><${Name} t=${t} /></button>`)}</div>
    ${away.length > 0 && html`<${More} tabs=${tabs.filter((t) => away.includes(t.id))} wanted=${wanted} onShow=${onShow} />`}
  </div>`;
}
