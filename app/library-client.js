// The page's side of the Library (bridge/packs.mjs): installed courses, the course catalogue (Get and Update, problem
// lists), a course file from Settings → Advanced with a preview first, and remove. Every call goes to the local app's
// bridge with its token; with no local app (a plain static server) `libraryStatus` and `catalogStatus` answer null.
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

// Settings → Advanced → Install from a file: reads the chosen file and stages it: { id, preview }.
export async function stageCourseFile(file) {
  if (!COURSE_FILE.test(file.name || '')) throw new LibraryError('not_course_file', 'That is not an Adhyayan course file (.adhy).');
  return (await call('POST', '/library/import', file, { raw: true })).json();
}
export const stagedCourse = async (id) => (await call('GET', `/library/staged?id=${encodeURIComponent(id)}`)).json();
export const applyCourse = async (id, force = false) => (await call('POST', '/library/apply', { id, force })).json();
export const cancelCourse = async (id) => (await call('POST', '/library/cancel', { id })).json();
export const removeCourse = async (course) => (await call('POST', '/library/remove', { course })).json();

// The course catalogue, with each course's state here: { ok, courses, lists, updates, … } or { ok: false, reason }.
// null when there is no app on this computer to read it through.
export async function catalogStatus(url, { force = false } = {}) {
  if (!(await link())) return null;
  try { return await (await call('POST', '/library/catalog', { url: url || '', force })).json(); } catch (e) { if (e.code === 'offline' || e.code === 'not_found') return null; throw e; }
}
// Downloads and checks a catalogue course: { id, preview, entry }. Nothing is installed until applyCourse(id).
export const getCourse = async (course, url) => (await call('POST', '/library/get', { course, url: url || '' })).json();
export const getList = async (list, url) => (await call('POST', '/library/list', { list, url: url || '' })).json();
