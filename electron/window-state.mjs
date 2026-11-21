// The window's size and place, remembered between launches (in the app's own settings folder). Pure helpers plus a
// small tracker; electron/main.mjs passes the screen's work areas in, so this runs under node --test too.
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';

export const DEFAULT_SIZE = { width: 1280, height: 860 };
const MIN = { width: 720, height: 520 };

// Enough of the window's title bar on some screen to grab it (at least 120 × 40 px of it inside a work area).
export function visibleOn(b, areas) {
  return areas.some((a) => {
    const w = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x);
    const h = Math.min(b.y + 40, a.y + a.height) - Math.max(b.y, a.y);
    return w >= 120 && h >= 40;
  });
}

// The saved bounds when they are sane and still on a screen; else the default size, centred on the first screen.
export function restoreBounds(saved, areas) {
  const primary = areas[0] || { x: 0, y: 0, width: 1440, height: 900 };
  const fit = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(n)));
  const ok = saved && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(saved[k]));
  if (ok) {
    const b = { x: Math.round(saved.x), y: Math.round(saved.y), width: fit(saved.width, MIN.width, 10000), height: fit(saved.height, MIN.height, 10000) };
    if (visibleOn(b, areas)) return { ...b, maximized: !!saved.maximized, fullscreen: !!saved.fullscreen };
  }
  const width = Math.min(DEFAULT_SIZE.width, primary.width), height = Math.min(DEFAULT_SIZE.height, primary.height);
  return { x: primary.x + Math.round((primary.width - width) / 2), y: primary.y + Math.round((primary.height - height) / 2), width, height, maximized: false, fullscreen: false };
}

export function readState(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}

export function writeState(file, state) {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(state));
    renameSync(`${file}.tmp`, file);
  } catch { /* the next launch uses the default size */ }
}

// Saves the window's normal bounds (not the maximised ones) a moment after it moves or resizes, and when it closes.
export function trackWindow(win, file) {
  let timer = null;
  const save = () => {
    clearTimeout(timer);
    timer = null;
    if (win.isDestroyed()) return;
    const b = win.getNormalBounds();
    writeState(file, { ...b, maximized: win.isMaximized(), fullscreen: win.isFullScreen() });
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(save, 400); };
  for (const ev of ['resize', 'move', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(ev, later);
  win.on('close', save);
  return { save, cancel: () => clearTimeout(timer) };
}
