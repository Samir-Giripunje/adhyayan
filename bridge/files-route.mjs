// The bridge's /files routes: the learner's own files (bridge/files.mjs), behind the same token, Origin and Host checks
// as everything else. A request names a folder below <home>/python/ and a path inside it; bridge/files.mjs refuses
// anything that is not plain names.
import { FileError } from './files.mjs';

const STATUS = { bad_name: 400, bad_folder: 400, bad_text: 400, no_version: 404, too_large: 413, not_text: 422, not_a_file: 422, not_a_folder: 422 };
const MAX_FILE_BODY = 4 * 1024 * 1024; // the text, JSON-escaped

export async function filesRoute({ files, req, res, url, cors, json, readBody }) {
  const get = req.method === 'GET';
  // Without a store the page keeps the files in the browser.
  if (!files) return get && url.pathname === '/files' ? json(res, 200, null, cors) : json(res, 404, { code: 'not_found', error: 'your files are not available here' }, cors);
  const q = (k) => url.searchParams.get(k) || '';
  try {
    if (get) {
      const folder = q('folder') || undefined;
      if (url.pathname === '/files') return json(res, 200, { dir: files.dir, files: files.list({ folder }) }, cors);
      if (url.pathname === '/files/tree') return json(res, 200, files.tree({ folder }), cors);
      if (url.pathname === '/files/read') return json(res, 200, { file: files.read(q('name'), { folder }) }, cors);
      if (url.pathname === '/files/versions') return json(res, 200, { versions: files.versions(q('name'), { folder }) }, cors);
      if (url.pathname === '/files/version') return json(res, 200, files.version(q('name'), q('id'), { folder }), cors);
    } else if (req.method === 'POST') {
      const b = await readBody(req, MAX_FILE_BODY);
      const folder = typeof b.folder === 'string' && b.folder ? b.folder : undefined;
      if (url.pathname === '/files/make') return json(res, 200, files.make(b.name, b.text, { again: b.again === true, folder }), cors);
      if (url.pathname === '/files/save') return json(res, 200, files.save(b.name, b.text, { base: typeof b.base === 'string' ? b.base : null, folder }), cors);
      if (url.pathname === '/files/folder') return json(res, 200, files.newFolder(b.name, { folder }), cors);
      if (url.pathname === '/files/keep') return json(res, 200, files.keep(b.name, { folder }), cors);
      if (url.pathname === '/files/stash') return json(res, 200, files.stash(b.name, b.text, { folder }), cors);
      if (url.pathname === '/files/restore') return json(res, 200, { file: files.restore(b.name, b.id, { folder }) }, cors);
      if (url.pathname === '/files/open') return json(res, 200, files.reveal({ folder }), cors);
    }
    return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
  } catch (e) {
    if (e instanceof FileError) return json(res, STATUS[e.code] || 422, { code: e.code, error: e.message }, cors);
    if (e?.code && /^E[A-Z]+$/.test(e.code)) return json(res, 500, { code: 'disk', error: `the computer would not let the app do that (${e.code})` }, cors);
    throw e;
  }
}
