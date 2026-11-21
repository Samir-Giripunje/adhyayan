// The page's side of the Library (bridge/packs.mjs): installed courses, export, import with a preview, remove, and the
// remote course list. Every call goes to the local app's bridge with its token; with no local app (a plain static
// server) `libraryStatus` answers null and the Library says the app on this computer is needed.
import { refreshTutor, getBridge } from './tutor-client.js';

export class LibraryError extends Error {
  constructor(code, message, details = []) { super(message); this.code = code; this.details = details; }
}

async function link() {
  if (!getBridge().bridge) await refreshTutor({ force: true });
  return getBridge().bridge;
}

async function call(method, path, body, { raw = false } = {}) {
  const b = await link();
  if (!b) throw new LibraryError('offline', 'The Adhyayan app on this computer is not running.');
  let r;
  try {
    r = await fetch(`${b.url}${path}`, {
      method,
      headers: { authorization: `Bearer ${b.token}`, ...(body ? { 'content-type': raw ? 'application/octet-stream' : 'application/json' } : {}) },
      ...(body ? { body: raw ? body : JSON.stringify(body) } : {}),
      cache: 'no-store',
    });
  } catch (e) { throw new LibraryError('offline', `The app on this computer did not answer (${e.message}).`); }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new LibraryError(j.code || 'failed', j.error || `HTTP ${r.status}`, j.details || []);
  }
  return r;
}

export async function libraryStatus() {
  if (!(await link())) return null;
  try { return await (await call('GET', '/library')).json(); } catch (e) { if (e.code === 'not_found' || e.code === 'offline') return null; throw e; }
}

export const COURSE_FILE = /\.adhy$/i;

// Reads a chosen or dropped file and stages it: { id, preview }.
export async function importFile(file) {
  if (!COURSE_FILE.test(file.name || '')) throw new LibraryError('not_course_file', 'That is not an Adhyayan course file (.adhy).');
  return (await call('POST', '/library/import', file, { raw: true })).json();
}
export const stagedImport = async (id) => (await call('GET', `/library/staged?id=${encodeURIComponent(id)}`)).json();
export const fetchCourse = async (url, sha256) => (await call('POST', '/library/fetch', { url, sha256 })).json();
export const stageBuiltIn = async (course) => (await call('POST', '/library/builtin', { course })).json();
export const applyImport = async (id, force = false) => (await call('POST', '/library/apply', { id, force })).json();
export const cancelImport = async (id) => (await call('POST', '/library/cancel', { id })).json();
export const removeCourse = async (course) => (await call('POST', '/library/remove', { course })).json();
export const remoteList = async (url) => (await call('POST', '/library/remote', { url })).json();

// Downloads a course as a .adhy file (the browser's own download; the desktop app asks where to save it).
export async function exportCourse(course) {
  const r = await call('GET', `/library/export?course=${encodeURIComponent(course)}`);
  const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || `${course}.adhy`;
  const blob = await r.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  return { name, size: blob.size };
}
