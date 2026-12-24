// What the House's screens share: night or morning, the sun key, Diya and her light, the sky, the laptop's words.
import { html, useEffect, useRef, cx } from '../../lib.js';
import { useLight, SunKey } from '../theme.js';
import { Ic } from '../icons.js';
export { useLight, SunKey, Ic };
import { LIGHTDEFS, rnd, rr, O, B, D, S_, N, n1, resetSeed } from './art.js';


// The sign of a result: the House's lamp.
export const Sign = () => html`<${Ic} n="lamp" />`;

// The defs Diya's halo and the pictures use, once in the page.
export function Defs() {
  return html`<svg class="hs-defs" width="0" height="0" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: `<defs>${LIGHTDEFS}</defs>` }}></svg>`;
}

export const DIYA = `<circle class="halo" cx="35" cy="13" r="30" fill="url(#halo)"/><g class="fl"><path d="M35 1.5c4.6 5.5 6.4 8.7 6.4 12.2a6.4 6.4 0 0 1-12.8 0c0-3.5 1.8-6.7 6.4-12.2z" fill="#ff9f3f"/><path d="M35 6.5c2.9 3.7 4 5.7 4 8a4 4 0 0 1-8 0c0-2.3 1.1-4.3 4-8z" fill="#ffe08d"/><path d="M35 12.5c1.2 1.6 1.7 2.4 1.7 3.5a1.7 1.7 0 0 1-3.4 0c0-1.1.5-1.9 1.7-3.5z" fill="#fffbe9"/></g><path d="M2 23.5h26.5c2.7 0 4.7-3.9 7.7-3.9 2.4 0 4.2 1.5 6.8 3.9-1.7 9.5-9.5 14.3-20.5 14.3S3.6 33 2 23.5z" fill="#b9603c"/><path d="M2 23.5h26.5c2.7 0 4.7-3.9 7.7-3.9 2.4 0 4.2 1.5 6.8 3.9-.3 1.7-.8 3-1.5 4.3C30 30 14 30 3.2 27.7c-.5-1.3-.9-2.7-1.2-4.2z" fill="#dc8a5c"/><path d="M9.5 33.3c7 3 18.5 3 25.5 0" stroke="#8f4427" stroke-width="1.4" fill="none" stroke-linecap="round"/><path d="M15 37.6h15l1.5 3.4h-18z" fill="#8f4427"/>`;

// Diya stands at the perch `[data-perch]` inside `root`: she shows the way and is no button here (LOOK.md 6), and her
// light lies on the panels, brightest near her. One picture of light per panel, only ever moved.
export function Diya({ root, deps = [] }) {
  const ref = useRef();
  useEffect(() => {
    let timer = 0;
    const place = () => {
      const el = ref.current, host = root.current, perch = host?.querySelector('[data-perch]');
      if (!el || !perch) { el?.classList.remove('on'); return; }
      const r = perch.getBoundingClientRect(), s = Math.min(1, r.height / 42 || 1);
      const x = r.left + window.scrollX, y = r.top + (r.height - 42 * s) / 2 + window.scrollY;
      el.style.transform = `translate(${x}px,${y}px) scale(${s})`;
      el.classList.add('on');
      const cx0 = x + 35 * s - window.scrollX, cy0 = y + 14 * s - window.scrollY;
      for (const p of host.querySelectorAll('.lk-panel')) {
        const b = p.getBoundingClientRect();
        const rim = p.querySelector(':scope > .lk-rim'), glow = p.querySelector(':scope > .lk-face > .lk-glow');
        if (rim) rim.style.transform = `translate(${cx0 - b.left}px,${cy0 - b.top}px)`;
        if (glow) glow.style.transform = `translate(${cx0 - b.left - 1}px,${cy0 - b.top - 1}px)`;
      }
    };
    timer = setTimeout(place, 30);
    const late = setTimeout(place, 420); // fonts and pictures may move the perch
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });
    return () => { clearTimeout(timer); clearTimeout(late); window.removeEventListener('resize', place); window.removeEventListener('scroll', place); };
  }, deps);
  return html`<div class="hs-diya" ref=${ref} aria-hidden="true"><svg viewBox="0 0 46 42" dangerouslySetInnerHTML=${{ __html: DIYA }}></svg></div>`;
}

// The night or morning behind the house (the picture of the mock, drawn once per size).
export function skyBody(th, { village = true, moon = 0 } = {}) {
  const n = th === 'night', mt = 0;
  resetSeed(77);
  const st = N(110, () => { const y = Math.pow(rnd(), 1.5) * 560, x = rr(0, 1440); return x < 470 && y < 180 ? '' : O(x, y, rnd() < .12 ? 1.5 : rr(.5, 1), n ? '#cfe0e8' : '#ffffff', ` opacity="${(.25 + rnd() * .6 * (1 - y / 700)).toFixed(2)}"`); });
  const tree = (x, y, s, f) => [[0, -60, 34], [-24, -42, 26], [25, -44, 27], [-8, -88, 24], [14, -80, 20]].map(([a, b, r]) => O(x + a * s, y + b * s, r * s, f)).join('') + B(x - 3 * s, y - 40 * s, 6 * s, 40 * s, f);
  const palm = (x, y, s, f) => S_(`M${x} ${y}q${-8 * s} ${-70 * s} ${6 * s} ${-128 * s}`, f, 5 * s) + [-2.9, -2.4, -1.9, -1.2, -.7, -.2, .15, 3.3].map((a) => { const X = x + 6 * s, Y = y - 128 * s, l = 52 * s; return D(`M${n1(X)} ${n1(Y)}Q${n1(X + Math.cos(a) * l * .55)} ${n1(Y + Math.sin(a) * l * .55 - 14 * s)} ${n1(X + Math.cos(a) * l)} ${n1(Y + Math.sin(a) * l + 10 * s)}Q${n1(X + Math.cos(a) * l * .5)} ${n1(Y + Math.sin(a) * l * .5)} ${n1(X)} ${n1(Y)}`, f); }).join('');
  const c = n ? { a: '#07121b', b: '#12303f', d: '#1f4a59', h1: '#15323f', h2: '#102733', h3: '#0b1d27', gr: '#081720', t: '#0a1a23', t2: '#0e222d' } : { a: '#a9cbd9', b: '#d3e2e2', d: '#f5ead0', h1: '#b9cfcb', h2: '#a3c0b8', h3: '#8caea3', gr: '#7b9e92', t: '#7d9f94', t2: '#93b1a7' };
  return `<linearGradient id="skg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.a}"/><stop offset=".62" stop-color="${c.b}"/><stop offset=".9" stop-color="${c.d}"/></linearGradient><radialGradient id="moonl"><stop offset="0" stop-color="${n ? '#9fc4cf' : '#fff7da'}" stop-opacity="${n ? .34 : .95}"/><stop offset=".4" stop-color="${n ? '#9fc4cf' : '#fff7da'}" stop-opacity="${n ? .1 : .4}"/><stop offset="1" stop-color="${n ? '#9fc4cf' : '#fff7da'}" stop-opacity="0"/></radialGradient><radialGradient id="spill"><stop offset="0" stop-color="${n ? '#ffca80' : '#fff6d0'}" stop-opacity=".42"/><stop offset="1" stop-color="#ffca80" stop-opacity="0"/></radialGradient>
  <rect width="1440" height="900" fill="url(#skg)"/>${n ? st : ''}<g transform="translate(${moon} ${moon && 60})">${O(n ? 668 : 690, mt + (n ? 118 : 128), n ? 300 : 380, 'url(#moonl)')}${n ? O(668, mt + 118, 30, '#eaf0e4') + O(657, mt + 110, 6, '#d3ded5') + O(678, mt + 129, 4.5, '#d3ded5') + O(674, mt + 107, 3, '#d3ded5') : O(690, mt + 128, 36, '#fffbe8')}</g>
  ${D('M0 668Q160 560 330 622T640 590T980 640T1440 560V900H0z', c.h1)}${D('M0 726Q210 640 430 700T860 690T1440 660V900H0z', c.h2)}
  ${village ? [[92, 752], [110, 748], [186, 741], [268, 741], [286, 744], [372, 752], [468, 760], [486, 757]].map(([x, y], i) => B(x - 9, y - 9, 20, 22, c.h3) + D(`M${x - 12} ${y - 8}l13 -9l13 9z`, c.h3) + B(x - 2, y - 2, 4, 5, n ? (i % 3 ? '#d9b06a' : '#20404f') : '#dfe9e0', .5, n ? ' opacity=".7"' : '')).join('') : ''}
  ${D('M0 790Q260 728 560 776T1440 752V900H0z', c.h3)}${tree(30, 806, 1.5, c.t2)}${tree(118, 812, 1, c.t2)}${village ? palm(566, 826, 1.15, c.t) : ''}${tree(520, 836, .9, c.t)}${tree(612, 838, .7, c.t2)}${D('M0 846Q420 806 760 836T1440 832V900H0z', c.gr)}<ellipse cx="752" cy="850" rx="230" ry="17" fill="url(#spill)" opacity="${n ? .85 : .6}"/>`;
}

export const cls = cx;
