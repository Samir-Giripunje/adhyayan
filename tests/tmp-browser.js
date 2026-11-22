// Import this before 'playwright' in a test that drives a browser or Electron. Playwright makes its own folders
// (playwright_chromiumdev_profile-*, playwright-artifacts-*) in this process's os.tmpdir() and removes them only when
// the browser is closed, so a run that is interrupted would leave them in the OS temp folder: pointing TMPDIR at this
// process's folder in the run folder (tests/tmp.js) puts them where the run's cleanup removes them. Some of
// playwright-core reads os.tmpdir() once when it loads, hence before the import.
//
// The browser and Electron themselves keep the real temp folder (browserEnv): Chromium puts its single-instance
// socket there, and a socket path must stay short.
import { scratch, OS_TMP } from './tmp.js';

process.env.TMPDIR = scratch();
export const browserEnv = (env = process.env) => ({ ...env, TMPDIR: OS_TMP });
