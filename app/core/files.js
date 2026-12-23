// The rules for the learner's own files (report.py, tally.py), shared by the two places that keep them: real files under
// <home>/python/reports/ (bridge/files.mjs, the desktop app and npm start) and the browser's storage (app/files.js, the
// website). Pure.
export const MAX_VERSIONS = 50;
export const MAX_FILE_BYTES = 512 * 1024;
// One plain file in one folder: no slashes, no leading dot, a known ending. The app's own names are all like report.py.
const NAME = /^[a-z0-9_][a-z0-9_ -]{0,59}\.(py|txt|csv|json|md)$/i;
const WINDOWS_DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)\./i;
export const validName = (name) => typeof name === 'string' && NAME.test(name) && !WINDOWS_DEVICE.test(name) && !/ \./.test(name);
// Report.py and report.py are one file on a Mac, so they are one file everywhere.
export const fileKey = (name) => String(name).toLowerCase();

export class FileError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}
export const checkName = (name) => {
  if (!validName(name)) throw new FileError('bad_name', 'that is not a file name the app can use');
  return name;
};
