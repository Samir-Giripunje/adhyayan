// Python on this computer, put together for the bridge (bridge/server.mjs /py/*): which systems get it, which courses
// may use it, the key the page needs, the unpacked runtime and the service that runs programs.
//
// A system gets it only once install, start, Run, Stop, input(), a flood and quitting without a leftover have passed
// there in the packaged app; until then the app uses the Python in the browser. ADHY_PYTHON=1 turns it on anywhere
// (tests, CI), ADHY_PYTHON=0 off.
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { createPythonHome, findArchive, targetName } from './python-home.mjs';
import { createPyService } from './python-run.mjs';
import { readRegistry } from './install.mjs';
import { DEFAULT_CATALOG } from './catalog.mjs';

export const PYTHON_SYSTEMS = ['darwin-arm64'];

// May this course's code run on the computer's own Python? Only a course got from the catalogue address built into the
// app, over https and right by the sum it gave. A changed address or a course file opened by hand is not official.
export function officialCourse({ root, home, course, trustContent = false }) {
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(String(course || ''))) return false;
  if (trustContent) return true;
  const r = readRegistry(root).courses[course];
  if (!r || r.source !== 'catalogue') return false;
  if (r.official === true) return true;
  // installed before the app noted this: the same file the built-in catalogue lists
  try {
    const cache = JSON.parse(readFileSync(join(home, 'cache', 'catalog.json'), 'utf8'));
    return cache.url === DEFAULT_CATALOG && cache.catalog.courses.some((c) => c.id === course && c.sha256 === r.sha256);
  } catch { return false; }
}

export function createPython({ home, code, root, packaged = false, log = () => {}, env = process.env, platform = process.platform, arch = process.arch }) {
  const target = targetName(platform, arch);
  let pin = null;
  try {
    const m = JSON.parse(readFileSync(join(code, 'tools', 'vendor-manifest.json'), 'utf8')).python;
    pin = m.targets[target] ? { ...m.targets[target], release: m.release } : null;
  } catch { /* no pin: no Python of our own */ }
  const archive = findArchive({ code, platform, arch });
  const enabled = env.ADHY_PYTHON !== '0' && !!pin && !!archive && (env.ADHY_PYTHON === '1' || PYTHON_SYSTEMS.includes(target));
  let service = null;
  const runtime = createPythonHome({ home, pin, archive, platform, log, busy: () => !!service?.running() });
  service = createPyService({ home, code, python: runtime, log });
  log(`[python] ${enabled ? `on this computer (${target})` : `in the browser (${!pin ? `no Python pinned for ${target}` : !archive ? 'no archive here: npm run vendor' : 'not switched on for this system'})`}`);
  const trustContent = !packaged && env.ADHY_TRUST_CONTENT === '1';
  return {
    enabled,
    key: randomBytes(24).toString('base64url'),
    official: (course) => officialCourse({ root, home, course, trustContent }),
    home: runtime,
    service,
    close: () => { runtime.close(); service.close(); },
  };
}
