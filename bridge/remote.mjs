// Downloads for the course catalogue (bridge/catalog.mjs: catalog.json, the course files and problem lists it lists)
// and for `adhy pack import <url>`. fetchIndex reads the older course list format (schemas/pack-index.json) that
// `adhy pack index` still writes for authors who host their own files.
//
// https only, redirects included (each hop is checked, at most 5). Plain http is allowed only to 127.0.0.1 or
// localhost and only when the caller asks for it (the tests' local server). Sizes are capped while reading (the index
// at 1 MB, a course file at bridge/pack.mjs PACK_LIMITS.maxPack), and a download must match the sha256 the index gives
// before it is even opened; the importer then checks every file inside against pack.json.
import { createHash } from 'node:crypto';
import { PackError, PACK_LIMITS, ID } from './pack.mjs';

export const MAX_INDEX = 1024 * 1024;
const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function checkUrl(raw, { allowLocalHttp = false } = {}) {
  let u;
  try { u = new URL(String(raw)); } catch { throw new PackError('bad_url', 'that is not a web address'); }
  if (u.username || u.password) throw new PackError('bad_url', 'addresses with a user name or password are not used');
  if (u.protocol === 'https:') return u;
  if (u.protocol === 'http:' && allowLocalHttp && LOCAL.has(u.hostname)) return u;
  throw new PackError('not_https', 'only https:// addresses are used for course files');
}

export async function fetchBytes(raw, { allowLocalHttp, max, fetchImpl = fetch, accept = '*/*', signal } = {}) {
  let url = checkUrl(raw, { allowLocalHttp });
  for (let hop = 0; hop <= 5; hop++) {
    let r;
    try { r = await fetchImpl(url.href, { redirect: 'manual', headers: { accept, 'user-agent': 'Adhyayan' }, signal }); } catch (e) { throw new PackError('network', `could not reach ${url.host}: ${e?.cause?.code || e?.message || e}`); }
    if ([301, 302, 303, 307, 308].includes(r.status)) {
      const loc = r.headers.get('location');
      if (!loc) throw new PackError('network', `${url.host} sent a redirect without an address`);
      url = checkUrl(new URL(loc, url).href, { allowLocalHttp });
      continue;
    }
    if (!r.ok) throw Object.assign(new PackError('network', `${url.host} answered ${r.status}`), { status: r.status });
    const declared = +r.headers.get('content-length');
    if (declared && declared > max) throw new PackError('too_large', `the file at ${url.host} is larger than ${Math.round(max / 1048576)} MB`);
    const chunks = [];
    let n = 0;
    for await (const c of r.body) {
      n += c.length;
      if (n > max) throw new PackError('too_large', `the file at ${url.host} is larger than ${Math.round(max / 1048576)} MB`);
      chunks.push(Buffer.from(c));
    }
    return { buf: Buffer.concat(chunks), url };
  }
  throw new PackError('network', 'too many redirects');
}

// The index at `url`, validated, with each pack's url made absolute (a relative url is relative to the index) and
// checked to be https.
export async function fetchIndex(url, { validate, allowLocalHttp = false, fetchImpl } = {}) {
  const { buf, url: at } = await fetchBytes(url, { allowLocalHttp, max: MAX_INDEX, fetchImpl, accept: 'application/json' });
  let index;
  try { index = JSON.parse(buf.toString('utf8')); } catch { throw new PackError('bad_index', 'the Library source is not JSON'); }
  const errors = validate('pack-index', index);
  if (errors.length) throw new PackError('bad_index', 'the Library source is not a course list Adhyayan reads', errors.slice(0, 20));
  const packs = [];
  const seen = new Set();
  for (const p of index.packs) {
    if (!ID.test(p.id) || seen.has(`${p.id}@${p.version}`)) continue;
    seen.add(`${p.id}@${p.version}`);
    let abs;
    try { abs = checkUrl(new URL(p.url, at).href, { allowLocalHttp }).href; } catch { continue; }
    packs.push({ ...p, url: abs });
  }
  return { title: index.title || null, updated: index.updated || null, packs, from: at.href };
}

// Downloads a course file and checks it against the sha256 the index gave.
// `requireSha: false` (the command line, given a bare address) skips the outer check; the files inside are still
// checked against pack.json.
export async function downloadPack(url, sha256, { allowLocalHttp = false, fetchImpl, max = PACK_LIMITS.maxPack, requireSha = true } = {}) {
  const want = sha256 == null && !requireSha ? null : String(sha256 || '');
  if (want !== null && !/^[a-f0-9]{64}$/.test(want)) throw new PackError('bad_index', 'the course list gives no valid checksum for this file');
  const { buf } = await fetchBytes(url, { allowLocalHttp, max, fetchImpl, accept: 'application/octet-stream' });
  const got = createHash('sha256').update(buf).digest('hex');
  if (want !== null && got !== want) throw new PackError('bad_checksum', 'the downloaded file does not match the checksum in the course list; nothing was installed');
  return buf;
}
