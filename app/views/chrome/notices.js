// What the app says in passing: XP for a thing just finished, where the progress is kept, and the moment a unit's test is
// passed. A notice stands in the free stretch of the bar (app/views/notices.js); it never covers the page.
import { html, useState, useEffect, useRef } from '../../lib.js';
import { onCelebrate, getState, getDerived, getContent } from '../../store.js';
import { useDisk, dismissNote } from '../../disk.js';
import { projectState, projectText } from '../../core/project.js';
import { plainReceipt } from '../pages/you.js';
import { CountUp } from '../moments.js';
import { useNoticePlace } from '../notices.js';
import { Passed } from '../../looks/pages.js';
import { Toast, Overlay, Button, IconButton } from '../kit.js';

// The unit whose last proof this event was: { courseId, unit, n, title, project: what is still open beside the test }.
function unitCompleted(p) {
  const derived = getDerived();
  for (const ev of p.evidence) {
    if (!['proven', 'retained'].includes(ev.kind)) continue;
    for (const m of Object.values(derived.models)) {
      const u = m.info[ev.topic]?.unit;
      if (!u) continue;
      const { route } = m.units[u];
      if (!route.length || !route.every((id) => derived.E.topics[id]?.fullProofDay != null)) continue;
      const project = m.units[u].project && projectState(derived.E, m.id, u) !== 'done' ? projectText(getContent().courses.courses[m.id]?.units?.[u]?.capstone, m.units[u].title).title : null;
      return { courseId: m.id, unit: u, n: m.unitOrder.indexOf(u) + 1, title: m.units[u].title, project };
    }
  }
  return null;
}

// Once, when progress first moves to (or comes back from) the files on this computer (app/disk.js).
const DISK_NOTES = { saved: 'Your progress is now saved on this computer.', loaded: 'Your progress was loaded from this computer.', merged: 'Your progress from this browser and from this computer are now together.' };
function DiskNote() {
  const { note } = useDisk();
  useEffect(() => { if (!note) return undefined; const t = setTimeout(dismissNote, 9000); return () => clearTimeout(t); }, [note]);
  if (!note || !DISK_NOTES[note]) return null;
  return html`<${Toast} tone="ok" class="disk-note" role="status" data-testid="disk-note">${DISK_NOTES[note]} <a href="#/you/settings" onClick=${dismissNote}>Where?</a><${IconButton} icon="close" size=${14} label="Close" onClick=${dismissNote} /></${Toast}>`;
}

export function Notices() {
  const [toast, setToast] = useState(null);
  const [moment, setMoment] = useState(null);
  const pend = useRef({ xp: 0, label: '', timer: null });
  useEffect(() => onCelebrate((p) => {
    if (!getState().settings.plain && p.receipts.length) {
      const q = pend.current;
      q.xp += p.receipts.reduce((a, r) => a + r.xp, 0);
      q.label = plainReceipt(p.receipts[p.receipts.length - 1]);
      clearTimeout(q.timer);
      q.timer = setTimeout(() => {
        const id = Math.random();
        setToast({ id, xp: q.xp, label: q.label });
        q.xp = 0;
        setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 2800);
      }, 400);
    }
    const unit = unitCompleted(p);
    if (unit) setMoment(unit);
  }), []);
  useEffect(() => { if (!moment) return undefined; const t = setTimeout(() => setMoment(null), 6000); return () => clearTimeout(t); }, [moment]);
  const { note } = useDisk();
  const place = useNoticePlace(!!toast || !!DISK_NOTES[note]);
  // The number counts up for the eye; screen readers get the final line once, from the live region.
  return html`<div class="toasts" ref=${place}><${DiskNote} />${toast && html`<${Toast} tone="xp" data-testid="xp-toast" aria-hidden="true" title=${html`+<${CountUp} key=${toast.id} to=${toast.xp} /> XP`}>${toast.label}</${Toast}>`}
      <span class="sr-only" aria-live="polite">${toast ? `+${toast.xp} XP · ${toast.label}` : ''}</span></div>
    <${Overlay} open=${!!moment} onClose=${() => setMoment(null)} variant="modal" label=${moment ? 'Unit test passed' : 'Unit test'} rootClass="unit-moment" class="um-card"
      rootProps=${{ 'data-testid': 'unit-moment', onClick: () => setMoment(null) }}>
      ${moment && html`<div class="um-picture" aria-hidden="true"><${Passed} courseId=${moment.courseId} unitId=${moment.unit} /></div>
        <h2>Unit test passed</h2><p>Unit ${moment.n} · ${moment.title}</p>
        ${moment.project && html`<p data-testid="unit-moment-project">Still to do: your project, ${moment.project}.</p>`}
        <${Button} variant="ghost" class="um-close" onClick=${() => setMoment(null)}>Keep going</${Button}>`}
    </${Overlay}>`;
}
