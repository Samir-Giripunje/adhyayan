// The shared UI kit: the JS half of app/css/components.css. Small, stateless components with clear variants, sizes
// and states, plus one Overlay primitive (Modal · Drawer · Sheet) that every dialog, drawer and panel uses.
// The style guide (#/dev/kit with ?dev=1, app/views/styleguide.js) shows each one in every variant and state.
// Class names stay the ones the screens and the tests already know (btn, chip, type-tag, seg-btn, shape-…).
import { html, useState, useEffect, useLayoutEffect, useRef, cx, Icon } from '../lib.js';
import { getState } from '../store.js';
import { Diya } from './diya.js';

// ── Button ────────────────────────────────────────────────────────────────────────────────────────────────────────
// variant: primary (the one marigold action on a screen) · secondary (default) · ghost · quiet (an underlined text
// action) · link · danger · run. size: sm · md · lg. A Button with href is a link styled as a button.
const VARIANT = { primary: 'btn primary', secondary: 'btn', ghost: 'btn ghost', danger: 'btn danger', run: 'btn run', quiet: 'link-quiet', link: 'link-btn' };
export function Button({ variant = 'secondary', size = 'md', icon, iconRight, iconSize, loading, disabled, href, block, type = 'button', class: klass, children, ...rest }) {
  const base = VARIANT[variant] || VARIANT.secondary;
  const isBtn = base.startsWith('btn');
  const c = cx(base, isBtn && size === 'sm' && 'sm', isBtn && size === 'lg' && 'big', isBtn && block && 'block', loading && 'is-loading', klass);
  const s = iconSize || (size === 'sm' ? 14 : 16);
  const body = html`${icon && html`<${Icon} name=${icon} size=${s} />`}${children}${iconRight && html`<${Icon} name=${iconRight} size=${s} />`}`;
  if (href != null) return html`<a class=${c} href=${disabled ? undefined : href} aria-disabled=${disabled ? 'true' : undefined} aria-busy=${loading ? 'true' : undefined} ...${rest}>${body}</a>`;
  return html`<button type=${type} class=${c} disabled=${disabled} aria-busy=${loading ? 'true' : undefined} ...${rest}>${body}</button>`;
}

// An icon-only button. The label is required: it is the accessible name (and the tooltip).
export function IconButton({ icon, label, size = 18, class: klass, ...rest }) {
  return html`<button type="button" class=${cx('icon-btn', klass)} aria-label=${label} title=${label} ...${rest}><${Icon} name=${icon} size=${size} /></button>`;
}

// ── Tag (TypeTag) ─────────────────────────────────────────────────────────────────────────────────────────────────
// What a step is: LESSON · PRACTICE · TRY IT · CODE · UNIT TEST · RECALL. tone: task (blue edge) · test / recall
// (violet) · done (jade) · current (marigold fill) · next (a soft marigold: the step that is up next).
const TAG_TONE = { lesson: null, practice: null, task: 'tt-task', tryit: 'tt-task', test: 'tt-test', recall: 'tt-recall', done: 'tt-done', current: 'tt-current', next: 'tt-next' };
export function Tag({ tone, children, class: klass, ...rest }) {
  return html`<span class=${cx('type-tag', TAG_TONE[tone], klass)} ...${rest}>${children}</span>`;
}
export const TypeTag = Tag;

// ── Chip ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// A choice, a filter or a suggestion. on = selected (aria-pressed). tone: warn · review · ok. With href or onClick it
// is interactive; otherwise a static label.
export function Chip({ on, tone, href, onClick, icon, as = 'span', children, class: klass, ...rest }) {
  const c = cx('chip', on && 'on', tone, klass);
  const body = html`${icon && html`<${Icon} name=${icon} size=${13} />`}${children}`;
  if (href != null) return html`<a class=${c} href=${href} ...${rest}>${body}</a>`;
  if (onClick) return html`<button type="button" class=${c} aria-pressed=${on == null ? undefined : String(!!on)} onClick=${onClick} ...${rest}>${body}</button>`;
  return html`<${as} class=${c} ...${rest}>${body}</${as}>`;
}

// ── Card / Panel ──────────────────────────────────────────────────────────────────────────────────────────────────
// variant: raised (default) · flat · inset · interactive (lifts on hover, presses on click; give it href or onClick).
// An interactive card with onClick and no `as` is a <button>; with href it is a link. selected marks the picked one.
export function Card({ variant = 'raised', as, href, selected, class: klass, children, ...rest }) {
  const c = cx('card', variant !== 'raised' && variant, selected && 'on', klass);
  if (href != null) return html`<a class=${cx(c, 'interactive')} href=${href} ...${rest}>${children}</a>`;
  const tag = as || (variant === 'interactive' && rest.onClick ? 'button' : 'div');
  return html`<${tag} type=${tag === 'button' ? 'button' : undefined} class=${c} aria-pressed=${tag === 'button' && selected != null ? String(!!selected) : undefined} ...${rest}>${children}</${tag}>`;
}

// ── Field ─────────────────────────────────────────────────────────────────────────────────────────────────────────
let fieldN = 0;
export function Field({ label, hint, error, id, children, class: klass }) {
  const [fid] = useState(() => id || `fld-${++fieldN}`);
  const control = typeof children === 'function' ? children({ id: fid, 'aria-describedby': hint || error ? `${fid}-help` : undefined, 'aria-invalid': error ? 'true' : undefined }) : children;
  return html`<label class=${cx('field', klass)} for=${fid}>
    ${label && html`<span class="field-label">${label}</span>`}${control}
    ${(hint || error) && html`<span id=${`${fid}-help`} class=${error ? 'field-error' : 'field-hint'}>${error || hint}</span>`}</label>`;
}
// inputRef: a ref to the <input> itself (function components do not forward ref)
export const Input = ({ class: klass, inputRef, ...rest }) => html`<input class=${cx('input', klass)} ref=${inputRef} ...${rest} />`;
export const Textarea = ({ class: klass, inputRef, ...rest }) => html`<textarea class=${cx('textarea', klass)} ref=${inputRef} ...${rest}></textarea>`;
// ── Select: a native <select> (so phones get their own picker) with the kit's look and a chevron. options:
// [[value, label]] or [{ value, label, disabled }]; placeholder adds an empty first option. Extra props (data-testid,
// aria-*, onChange) go on the <select> itself.
export function Select({ class: klass, wrapClass, options = [], value, placeholder, ...rest }) {
  const opts = options.map((o) => (Array.isArray(o) ? { value: o[0], label: o[1] } : o));
  return html`<span class=${cx('select-wrap', wrapClass)}><select class=${cx('select', klass)} value=${value} ...${rest}>
    ${placeholder != null && html`<option value="" selected=${value === '' || value == null}>${placeholder}</option>`}
    ${opts.map((o) => html`<option value=${o.value} disabled=${o.disabled} selected=${value != null && String(value) === String(o.value)}>${o.label}</option>`)}
  </select><${Icon} name="down" size=${14} /></span>`;
}

// ── Segmented control ─────────────────────────────────────────────────────────────────────────────────────────────
// options: [[value, label, icon?, testid?, title?]] or [{ value, label, icon, testid, title, disabled }]. One is
// pressed. For a Map / Outline style switch, a small filter or a settings picker. radio: a single-choice group read as
// radio buttons (role="radio", aria-checked, arrow keys move and pick); otherwise toggle buttons with aria-pressed.
const optOf = (o) => (Array.isArray(o) ? { value: o[0], label: o[1], icon: o[2], testid: o[3], title: o[4] } : o);
function rovingKey(e, sel, pick) {
  const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
  if (!(e.key in keys) && e.key !== 'Home' && e.key !== 'End') return;
  const items = [...e.currentTarget.querySelectorAll(sel)].filter((b) => !b.disabled);
  if (!items.length) return;
  e.preventDefault();
  const i = items.indexOf(document.activeElement);
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + keys[e.key] + items.length) % items.length;
  items[j].focus();
  if (pick) items[j].click();
}
export function Segmented({ options, value, onChange, label, class: klass, size, radio, testid, ...rest }) {
  const opts = options.map(optOf);
  const lg = size === 'lg';
  const has = opts.some((o) => o.value === value);
  return html`<div class=${cx(lg ? 'view-switch' : 'seg', klass)} role=${radio ? 'radiogroup' : 'group'} aria-label=${label} data-testid=${testid} onKeyDown=${radio ? (e) => rovingKey(e, '[role="radio"]', true) : undefined} ...${rest}>
    ${opts.map((o, i) => { const on = value === o.value; return html`<button type="button" class=${cx(lg ? 'vs-btn' : 'seg-btn', on && 'on')} title=${o.title} disabled=${o.disabled}
      role=${radio ? 'radio' : undefined} aria-checked=${radio ? String(on) : undefined} aria-pressed=${radio ? undefined : String(on)} tabindex=${radio ? (on || (!has && i === 0) ? 0 : -1) : undefined}
      data-testid=${o.testid} ...${o.attrs || {}} onClick=${() => onChange(o.value)}>${o.icon && html`<${Icon} name=${o.icon} size=${15} />`}${o.label}</button>`; })}
  </div>`;
}

// ── Switch: an on/off setting that takes effect at once (plain mode, hands-on tasks). A native checkbox with
// role="switch", so Space toggles it and a screen reader says "on" / "off". label is its name; hideLabel keeps the
// name for screen readers only (when the words are already next to it).
export function Switch({ checked, onChange, label, hideLabel, disabled, class: klass, testid, ...rest }) {
  return html`<label class=${cx('switch', disabled && 'is-disabled', klass)} data-testid=${testid}>
    <input type="checkbox" role="switch" checked=${!!checked} disabled=${disabled} aria-checked=${String(!!checked)} onChange=${(e) => onChange?.(e.target.checked)} ...${rest} />
    <span class=${hideLabel ? 'sr-only' : 'switch-label'}>${label}</span></label>`;
}

// ── RadioCard: a choice between a few rich options (the AI provider). A radiogroup of cards: one is checked, arrow
// keys move and pick, Tab enters on the checked one. options: [{ value, title, sub, disabled, testid }].
export function RadioCards({ options, value, onChange, label, class: klass }) {
  const has = options.some((o) => o.value === value && !o.disabled);
  const first = options.findIndex((o) => !o.disabled);
  return html`<div class=${cx('radio-cards', klass)} role="radiogroup" aria-label=${label} onKeyDown=${(e) => rovingKey(e, '[role="radio"]', true)}>
    ${options.map((o, i) => html`<${RadioCard} key=${o.value} ...${o} checked=${value === o.value} tabbable=${value === o.value || (!has && i === first)} onPick=${() => onChange(o.value)} />`)}
  </div>`;
}
export function RadioCard({ title, sub, checked, disabled, tabbable, testid, onPick, class: klass }) {
  return html`<button type="button" role="radio" aria-checked=${checked ? 'true' : 'false'} class=${cx('radio-card', checked && 'on', disabled && 'off', klass)} disabled=${disabled}
    tabindex=${tabbable ? 0 : -1} data-testid=${testid} onClick=${onPick}>
    <span class="rc-dot" aria-hidden="true"></span><span class="rc-text"><b>${title}</b>${sub && html`<span class="small">${sub}</span>`}</span>
  </button>`;
}

// ── Tabs ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// tabs: [[id, label, href?, count?]]. Links when given an href (route tabs), buttons otherwise. Arrow keys move.
export function Tabs({ tabs, value, onChange, label, class: klass }) {
  const onKey = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const items = [...e.currentTarget.querySelectorAll('[role="tab"]')];
    const i = items.indexOf(document.activeElement);
    const next = items[(i + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length];
    next?.focus(); next?.click();
  };
  return html`<div class=${cx('tabs', klass)} role="tablist" aria-label=${label} onKeyDown=${onKey}>
    ${tabs.map(([id, l, href, count]) => {
      const p = { role: 'tab', class: cx(value === id && 'on'), 'aria-selected': String(value === id), tabindex: value === id ? 0 : -1 };
      const body = html`${l}${count != null && html` <span class="count">${count}</span>`}`;
      return href ? html`<a href=${href} ...${p}>${body}</a>` : html`<button type="button" ...${p} onClick=${() => onChange?.(id)}>${body}</button>`;
    })}</div>`;
}

// ── NavTabs: page-level navigation that looks like tabs (the You page). Links with aria-current="page", not
// role="tab": each one is its own address. tabs: [[id, label, href, testid?]].
export function NavTabs({ tabs, value, label, class: klass }) {
  return html`<nav class=${cx('nav-tabs', klass)} aria-label=${label}>
    ${tabs.map(([id, l, href, testid]) => html`<a class=${cx(value === id && 'on')} href=${href} aria-current=${value === id ? 'page' : undefined} data-testid=${testid}>${l}</a>`)}</nav>`;
}

// ── Progress ──────────────────────────────────────────────────────────────────────────────────────────────────────
export function Progress({ value = 0, label, class: klass }) {
  const pct = Math.round(Math.max(0, Math.min(1, value || 0)) * 100);
  return html`<span class=${cx('pbar', klass)} role="progressbar" aria-label=${label} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${pct}><i style=${`width:${pct}%`}></i></span>`;
}
// One segment per step: done ones are jade, the current one is marigold.
export function Segments({ total, done = 0, now = -1, value, label, class: klass }) {
  return html`<div class=${cx('progress-segs', klass)} role="progressbar" aria-label=${label} aria-valuemin="0" aria-valuemax=${total} aria-valuenow=${value ?? done}>
    ${Array.from({ length: total }, (_, i) => html`<i class=${cx(i < done && 'done', i === now && 'now')}></i>`)}</div>`;
}

// ── StateNode: the five state shapes (never colour alone; the label says it in words) ───────────────────────────
export const STATE_WORDS = { new: 'Not started', current: 'You are here', done: 'Done', review: 'Due for recall', skipped: 'Skipped', waiting: 'Waiting', off: 'Off' };
// label={false} when the words are already next to it (the shape is then hidden from screen readers).
export function StateNode({ state = 'new', size = 12, label, fresh, class: klass }) {
  const quiet = label === false;
  return html`<span class=${cx('shape', `shape-${state}`, fresh && 'just-done', klass)} style=${size !== 12 ? `width:${size}px;height:${size}px` : undefined} role=${quiet ? undefined : 'img'} aria-label=${quiet ? undefined : label ?? STATE_WORDS[state]} aria-hidden=${quiet ? 'true' : undefined}></span>`;
}

// ── Meter: right / missed at a glance ─────────────────────────────────────────────────────────────────────────────
// The pills light up one after another (a count up, about 40 ms each); legend adds the Right / Not yet key when there
// is a miss to explain.
export function Meter({ results = [], label, legend, class: klass }) {
  const right = results.filter((r) => r === 'right').length;
  return html`<div class=${cx('meter-wrap', klass)}><div class="meter" role="img" aria-label=${label ?? `${right} of ${results.length} right`}>${results.map((r, i) => html`<i class=${r} style=${`--i:${Math.min(i, 24)}`}></i>`)}</div>
    ${legend && results.some((r) => r !== 'right') && html`<p class="meter-legend" aria-hidden="true"><span><i class="right"></i>Right</span><span><i class="miss"></i>Not yet</span></p>`}</div>`;
}

// ── Toast ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function Toast({ tone, title, children, class: klass, ...rest }) {
  return html`<div class=${cx('toast', tone, klass)} ...${rest}>${title && html`<b>${title}</b>`}<span>${children}</span></div>`;
}

// ── Tooltip ───────────────────────────────────────────────────────────────────────────────────────────────────────
// A short text label for a control, on hover (after a beat) and on keyboard focus. The control gets
// aria-describedby. Never put anything the learner needs only here.
let tipN = 0;
export function Tooltip({ text, below, children }) {
  const [id] = useState(() => `tip-${++tipN}`);
  const ref = useRef();
  useEffect(() => { ref.current?.querySelector('a, button, input, select, textarea, [tabindex]')?.setAttribute('aria-describedby', id); }, []);
  return html`<span class="tip-host" ref=${ref}>${children}<span role="tooltip" id=${id} class=${cx('tooltip', below && 'below')}>${text}</span></span>`;
}

// ── Overlay ───────────────────────────────────────────────────────────────────────────────────────────────────────
// One primitive for every layer above the page. variant: modal (centred dialog) · drawer (side panel) · sheet
// (bottom). sheetBelow: a drawer becomes a sheet under this width (phones). modal (default: true for modal and sheet,
// false for a drawer) adds the backdrop, traps focus and locks the page scroll; a non-modal drawer leaves the page
// usable beside it. All of them: Escape closes the top one only, focus returns to what opened it (returnFocus), and
// with open=false the exit animation plays before it unmounts (exit=false skips it, e.g. when it hands over to
// another overlay). Reduced motion and plain mode skip the motion.
const stack = [];
let lockCount = 0;
function lockScroll() {
  if (lockCount++ > 0) return;
  const root = document.documentElement;
  root.style.setProperty('--sbw', `${window.innerWidth - root.clientWidth}px`);
  root.classList.add('ov-locked');
}
function unlockScroll() { if (--lockCount <= 0) { lockCount = 0; document.documentElement.classList.remove('ov-locked'); } }
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function trapTab(e, panel) {
  const items = [...panel.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length);
  if (!items.length) { e.preventDefault(); panel.focus(); return; }
  const first = items[0], last = items[items.length - 1];
  const at = document.activeElement;
  if (e.shiftKey && (at === first || at === panel || !panel.contains(at))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (at === last || !panel.contains(at))) { e.preventDefault(); first.focus(); }
}
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    const top = stack[stack.length - 1];
    if (!top) return;
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); top.close(); }
    else if (e.key === 'Tab' && top.trap && top.panel()) trapTab(e, top.panel());
  });
}
const quiet = () => {
  if (document.body.classList.contains('plain-mode')) return true;
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
const exitMs = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dur-2')) || 200;
export function useMedia(query) {
  const get = () => !!query && typeof window !== 'undefined' && window.matchMedia(query).matches;
  const [on, setOn] = useState(get);
  useEffect(() => {
    if (!query) return undefined;
    const m = window.matchMedia(query);
    const f = () => setOn(m.matches);
    f(); m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [query]);
  return on;
}

export function Overlay({ open = true, onClose, variant = 'modal', sheetBelow = 0, modal, label, labelledby, initialFocus, returnFocus = true, exit = true, panelTag = 'div', class: panelClass, rootClass, backdropClass, rootProps = {}, panelProps = {}, children }) {
  const phone = useMedia(sheetBelow ? `(max-width: ${sheetBelow - 1}px)` : null);
  const v = variant === 'drawer' && phone ? 'sheet' : variant;
  const isModal = modal ?? v !== 'drawer';
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const panel = useRef();
  const opener = useRef(null);
  const wasOpen = useRef(false);
  const me = useRef({});
  // what had focus when it opened (read during render, before any child moves focus)
  if (open && !wasOpen.current && typeof document !== 'undefined') opener.current = document.activeElement;
  wasOpen.current = open;
  me.current.close = () => onClose?.();
  me.current.trap = isModal;
  me.current.panel = () => panel.current;

  useLayoutEffect(() => {
    if (open) { setMounted(true); setClosing(false); return undefined; }
    if (!mounted) return undefined;
    if (!exit || quiet()) { setMounted(false); setClosing(false); return undefined; }
    setClosing(true);
    const t = setTimeout(() => { setMounted(false); setClosing(false); }, exitMs());
    return () => clearTimeout(t);
  }, [open]);

  const active = mounted && open;
  useLayoutEffect(() => {
    if (!active) return undefined;
    const entry = me.current;
    stack.push(entry);
    if (isModal) lockScroll();
    if (initialFocus !== false) {
      const el = typeof initialFocus === 'function' ? initialFocus(panel.current) : initialFocus?.current || panel.current;
      if (el && !panel.current?.contains(document.activeElement)) el.focus({ preventScroll: true });
    }
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      if (isModal) unlockScroll();
      const o = opener.current;
      const at = document.activeElement;
      if (returnFocus && o && o.isConnected && o !== document.body && (!at || at === document.body || panel.current?.contains(at))) o.focus({ preventScroll: true });
    };
  }, [active, isModal]);

  if (!mounted) return null;
  return html`<div class=${cx('ov', rootClass)} data-variant=${v} data-modal=${String(isModal)} data-state=${closing ? 'closing' : 'open'} ...${rootProps}>
    ${isModal && html`<div class=${cx('ov-backdrop', backdropClass)} aria-hidden="true" onClick=${() => onClose?.()}></div>`}
    <${panelTag} ref=${panel} class=${cx('ov-panel', `ov-${v}`, panelClass)} role="dialog" aria-modal=${isModal ? 'true' : undefined} aria-label=${label} aria-labelledby=${labelledby} aria-hidden=${closing ? 'true' : undefined} tabindex="-1" ...${panelProps}>${children}</${panelTag}>
  </div>`;
}

// A centred dialog with a title bar. Mounted = open (the caller renders it while it should show).
export function Modal({ title, onClose, children, wide, foot, class: klass }) {
  return html`<${Overlay} variant="modal" onClose=${onClose} label=${title} rootClass="modal-back" class=${cx('modal', wide && 'wide', klass)}>
    <div class="modal-head"><h3>${title}</h3><${IconButton} icon="close" label="Close" onClick=${onClose} /></div>
    <div class="modal-body">${children}</div>
    ${foot && html`<div class="modal-foot">${foot}</div>`}
  </${Overlay}>`;
}
// A side panel on desktop that becomes a bottom sheet on a phone.
export const Drawer = (p) => html`<${Overlay} variant="drawer" sheetBelow=${760} ...${p} />`;
export const Sheet = (p) => html`<${Overlay} variant="sheet" ...${p} />`;

// ── Menu: a button that opens a short list of actions ("⋯ Course tools", the You menu). The menu button has
// aria-haspopup / aria-expanded; the list is role="menu" with role="menuitem" rows and a roving focus: opening moves
// focus to the first row (ArrowUp on the button: the last), Up / Down / Home / End move, Escape closes and returns
// focus to the button, Tab and a click outside close it. items: [{ label, hint, icon, href, onSelect, testid }];
// extra is rendered after the rows inside the list (e.g. a dev-only group).
export function Menu({ label, button, items = [], extra = null, class: klass, popClass, align = 'end', testid }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  const btn = useRef();
  const pop = useRef();
  const want = useRef('first');
  const rows = () => [...(pop.current?.querySelectorAll('[role="menuitem"]') || [])];
  const close = (refocus) => { setOpen(false); if (refocus) btn.current?.focus(); };
  useLayoutEffect(() => {
    if (!open) return undefined;
    const r = rows();
    (want.current === 'last' ? r[r.length - 1] : r[0])?.focus();
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const left = () => setOpen(false); // the page changed under it (Back)
    document.addEventListener('pointerdown', away);
    window.addEventListener('hashchange', left);
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('hashchange', left); };
  }, [open]);
  const onBtnKey = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); want.current = e.key === 'ArrowUp' ? 'last' : 'first'; if (open) rows()[want.current === 'last' ? rows().length - 1 : 0]?.focus(); else setOpen(true); }
  };
  const onPopKey = (e) => {
    const r = rows();
    const i = r.indexOf(document.activeElement);
    const go = (j) => { e.preventDefault(); r[(j + r.length) % r.length]?.focus(); };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(r.length - 1);
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') setOpen(false);
  };
  const pick = (it) => (e) => { setOpen(false); it.onSelect?.(e); };
  const row = (it) => {
    const body = html`${it.icon && html`<${Icon} name=${it.icon} size=${15} />`}<span class="menu-text">${it.label}${it.hint && html`<small>${it.hint}</small>`}</span>`;
    return it.href != null
      ? html`<a role="menuitem" tabindex="-1" href=${it.href} data-testid=${it.testid} onClick=${pick(it)}>${body}</a>`
      : html`<button type="button" role="menuitem" tabindex="-1" data-testid=${it.testid} onClick=${pick(it)}>${body}</button>`;
  };
  const b = button || {};
  return html`<div class=${cx('menu', klass)} ref=${ref}>
    <button type="button" ref=${btn} class=${cx(b.class || 'btn sm')} aria-haspopup="menu" aria-expanded=${open ? 'true' : 'false'} data-testid=${testid}
      onClick=${() => { want.current = 'first'; setOpen(!open); }} onKeyDown=${onBtnKey}>${b.children}</button>
    ${open && html`<div class=${cx('menu-pop', align === 'start' && 'start', popClass)} role="menu" aria-label=${label} ref=${pop} onKeyDown=${onPopKey} onClick=${(e) => { if (e.target.closest('[role="menuitem"]')) setOpen(false); }}>
      ${items.filter(Boolean).map(row)}${extra}
    </div>`}
  </div>`;
}

// ── Popover: a small layer pinned to a point on the page (the text-selection toolbar, a glossary definition).
// anchor: a DOMRect (or { left, top, width, height } in viewport pixels) it points at; placement: below · above.
// It stays inside the screen, closes on Escape (focus goes back to returnTo) and on a press outside it.
// tone: card (default) · toolbar (a dark strip of actions). role: dialog (default) · toolbar.
export function Popover({ anchor, placement = 'below', onClose, label, role = 'dialog', tone = 'card', returnTo, class: klass, children, ...rest }) {
  const ref = useRef();
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !anchor) return;
    const w = el.offsetWidth, h = el.offsetHeight, gap = 8, edge = 8;
    const vw = document.documentElement.clientWidth;
    let left = anchor.left + anchor.width / 2 - w / 2;
    if (tone === 'card' && placement === 'below') left = anchor.left;
    left = Math.max(edge, Math.min(vw - w - edge, left));
    let up = placement === 'above';
    if (up && anchor.top - h - gap < edge) up = false;
    const top = (up ? anchor.top - h - gap : anchor.top + anchor.height + gap) + window.scrollY;
    setPos({ left: left + window.scrollX, top, up });
  }, [anchor?.left, anchor?.top, anchor?.width, anchor?.height, placement]);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); onClose?.('escape'); returnTo?.focus?.({ preventScroll: true }); } };
    const away = (e) => { if (!ref.current?.contains(e.target)) onClose?.('outside', e); };
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', away);
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', away); };
  }, [onClose]);
  return html`<div ref=${ref} class=${cx('popover', tone === 'toolbar' && 'toolbar', pos?.up && 'up', klass)} role=${role} aria-label=${label}
    style=${pos ? `left:${pos.left}px;top:${pos.top}px` : 'left:-9999px;top:0;visibility:hidden'} ...${rest}>${children}</div>`;
}

// ── Skeleton: a quiet placeholder while something loads (course data, a lesson being written). A soft shimmer
// (static under reduced motion and in plain mode). Skeleton is one bar; SkeletonText some lines; SkeletonBlock a
// card-shaped area. The wrapper says "Loading" to screen readers once (label).
export const Skeleton = ({ w, h, round, class: klass }) => html`<span class=${cx('skel', round && 'round', klass)} style=${[w && `width:${w}`, h && `height:${h}`].filter(Boolean).join(';') || undefined} aria-hidden="true"></span>`;
export function SkeletonText({ lines = 3, class: klass }) {
  return html`<span class=${cx('skel-text', klass)} aria-hidden="true">${Array.from({ length: lines }, (_, i) => html`<${Skeleton} w=${i === lines - 1 && lines > 1 ? '62%' : '100%'} />`)}</span>`;
}
export function Loading({ label = 'Loading', children, class: klass, testid }) {
  return html`<div class=${cx('loading', klass)} role="status" aria-busy="true" aria-label=${label} data-testid=${testid}><span class="sr-only">${label}</span>${children}</div>`;
}

// ── EmptyState: nothing here yet. Diya (or an icon in plain mode, where she never shows), a short title, the words,
// and at most one action. mood: Diya's face (idle · pleased · off).
export function EmptyState({ title, children, action, mood = 'idle', icon = 'spark', compact, class: klass, testid = 'empty' }) {
  const plain = !!getState()?.settings?.plain;
  return html`<div class=${cx('empty-state', compact && 'compact', klass)} data-testid=${testid}>
    ${plain ? html`<span class="es-icon"><${Icon} name=${icon} size=${compact ? 22 : 28} /></span>` : html`<${Diya} size=${compact ? 44 : 56} state=${mood} />`}
    ${title && html`<h4>${title}</h4>`}${children && html`<div class="es-text">${children}</div>`}${action && html`<div class="es-action">${action}</div>`}
  </div>`;
}

// ── Enter: the one-time staggered rise of a list (catalogue cards, outline rows, map nodes) when it first shows.
// useEnter() is true for the first moments after a list mounts (so re-renders never replay it); enterStyle(i) gives
// item i its place in the stagger, capped at 8. CSS: .enter-on .enter-item (components.css).
export const ENTER_CAP = 8;
export function useEnter(ms = 700) {
  const [on, setOn] = useState(true);
  useEffect(() => { const t = setTimeout(() => setOn(false), ms); return () => clearTimeout(t); }, []);
  return on;
}
export const enterStyle = (i) => `--i:${Math.min(Math.max(0, i), ENTER_CAP)}`;
