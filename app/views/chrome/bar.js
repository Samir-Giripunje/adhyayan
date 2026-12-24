// The bar over every page: the way home, the course he is in, the look and the light, the days in a row and the XP, and
// the menu "You". Each look draws it in its own sheet (app/looks/<look>/chrome.css).
import { html, useMemo, Icon } from '../../lib.js';
import { useStore, todayIndex } from '../../store.js';
import { isDev } from '../../dev.js';
import { activeDays, dailyStreak } from '../../core/streak.js';
import { startedCourses } from '../../learner.js';
import { useCatalog, updatesCount } from '../../catalogue.js';
import { SunKey } from '../../looks/theme.js';
import { LookSwitch } from '../../looks/switch.js';
import { BrandMark } from '../../looks/pages.js';
import { Ic } from '../../looks/icons.js';
import { Menu } from '../kit.js';

// the pages for those who build the app (?dev=1)
const DEV_MENU = [['#/dev/run', 'Run Python'], ['#/dev/desk', 'Lesson desk']];
const MENU = [['courses', 'My courses', 'book'], ['explore', 'Explore courses', 'spark', '#/explore'], ['library', 'Library', 'boxes', '#/library'], ['progress', 'Progress', 'trophy'], ['notes', 'Notes and doubts', 'note'], ['problems', 'Problem list', 'list'], ['settings', 'Settings', 'gear']];

function YouMenu() {
  const { cat } = useCatalog();
  const n = updatesCount(cat);
  const items = MENU.map(([id, label, icon, href]) => ({ label, icon, href: href || `#/you/${id}`, testid: `you-menu-${id}`, hint: id === 'library' && n ? `${n} course update${n === 1 ? '' : 's'} waiting` : undefined }));
  const dev = isDev() && html`<div class="menu-group you-dev" data-testid="dev-menu"><span class="kicker">Dev</span>${DEV_MENU.map(([href, label]) => html`<a role="menuitem" tabindex="-1" href=${href}>${label}</a>`)}</div>`;
  return html`<${Menu} class="you-menu" popClass="you-pop" label="You" testid="you-btn" items=${items} extra=${dev}
    button=${{ class: 'you-btn', children: html`<span class="you-avatar" aria-hidden="true"><${Icon} name="user" size=${16} /></span><span>You</span>${n > 0 && html`<span class="you-dot" data-testid="updates-dot" aria-label=${`${n} course update${n === 1 ? '' : 's'} waiting`} role="img"></span>`}` }} />`;
}

// The days in a row he has learned on, and his XP. data-extra: the days as marks, seven at most.
function Streak() {
  const { state, derived } = useStore();
  const n = state.events.length;
  const { days } = useMemo(() => dailyStreak(activeDays(state.events), todayIndex()), [n, state.settings.clock_offset_days]);
  if (state.settings.plain) return null;
  return html`<a class="streak-chip" href="#/you/progress" data-testid="streak-chip" aria-label=${`${days}-day streak, ${derived.xp} XP`}>
    <${Ic} n="fire" /><span class="sc-days" data-extra aria-hidden="true">${Array.from({ length: 7 }, (_, i) => html`<i key=${i} data-is=${i < days ? 'done' : 'todo'}></i>`)}</span>
    <span class="sc-streak"><b>${days}</b> day${days === 1 ? '' : 's'}</span><span class="sc-sep" aria-hidden="true"> · </span><span class="sc-xp"><b>${derived.xp.toLocaleString()}</b> XP</span></a>`;
}

export function TopBar({ route: r }) {
  const { content } = useStore();
  const course = !r[0] ? startedCourses()[0] : null;
  const title = course && content.courses.courses[course]?.course.title;
  return html`<header class="topbar">
    <a class="brand" href="#/" aria-label="Adhyayan home"><${BrandMark} /><span>Adhyayan</span></a>
    ${title && html`<a class="lk-word top-course" href="#/street" data-testid="top-course" data-vt=${`course:${course}`}>${title}<${Ic} n="houses" /></a>`}
    <div class="top-right"><${LookSwitch} /><${SunKey} /><${Streak} /><${YouMenu} /></div>
  </header>`;
}
