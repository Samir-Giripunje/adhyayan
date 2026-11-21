// A small zip writer and reader for course files (.adhy, bridge/pack.mjs). Pure JavaScript plus node:zlib for
// deflate; no dependency.
//
// Writer: deterministic. Entries in the order given (the caller sorts them), every timestamp 1980-01-01 00:00, Unix
// mode 0644, UTF-8 names, each entry deflated (level 9) unless that would not make it smaller, then stored. The same
// files give the same bytes (with the same zlib, which Node bundles).
//
// Reader: for untrusted archives. It reads the central directory only and refuses, before inflating anything:
//   - more entries than `maxFiles`, a declared total over `maxTotal`, one entry over `maxEntry`, a compression ratio
//     over `maxRatio` (zip bombs); each inflate is also capped at the declared size, so a lying header cannot expand;
//   - names that are absolute, have a drive letter, a backslash, `..` or `.` segments, empty segments or characters
//     outside [A-Za-z0-9._@-] (zip slip), duplicates (also ignoring case, for case-insensitive disks);
//   - symlinks and any other non-regular file (Unix mode in the external attributes); encrypted entries; methods other
//     than store and deflate; zip64 and multi-disk archives; entries whose data overlaps another's or the directory;
//   - a CRC-32 or size that does not match after inflating.
// Directory entries ("name/", empty) are skipped.
import { deflateRawSync, inflateRawSync } from 'node:zlib';

export class ZipError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
const UTF8 = 0x0800;
const MADE_BY = (3 << 8) | 20; // Unix, zip 2.0
const MODE_FILE = 0o100644;
export const NAME = /^[A-Za-z0-9._@-]+(\/[A-Za-z0-9._@-]+)*$/;

export function safeName(name) {
  if (typeof name !== 'string' || !name || name.length > 255) return false;
  if (!NAME.test(name)) return false;
  return name.split('/').every((s) => s !== '.' && s !== '..');
}

// entries: [{ name, data: Buffer }]. Returns the archive as a Buffer.
export function writeZip(entries, { level = 9 } = {}) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    if (!safeName(name)) throw new ZipError('bad_name', `cannot write the name “${name}”`);
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const deflated = deflateRawSync(data, { level });
    const store = deflated.length >= data.length;
    const body = store ? data : deflated;
    const method = store ? 0 : 8;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(UTF8, 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(DOS_TIME, 10); lh.writeUInt16LE(DOS_DATE, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    locals.push(lh, nameBuf, body);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(MADE_BY, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(UTF8, 8); ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(DOS_TIME, 12); ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20);
    ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36); ch.writeUInt32LE((MODE_FILE << 16) >>> 0, 38); ch.writeUInt32LE(offset, 42);
    central.push(ch, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  if (entries.length > 0xfffe || offset > 0xfffffff0) throw new ZipError('too_large', 'too many files or too large for a zip without zip64');
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6); end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, cd, end]);
}

// Course JSON deflates about 5–20×; 200× is far past that and well short of a bomb's thousands.
export const DEFAULT_LIMITS = { maxFiles: 5000, maxTotal: 256 * 1024 * 1024, maxEntry: 32 * 1024 * 1024, maxRatio: 200 };
const fatal = new TextDecoder('utf-8', { fatal: true });

function findEnd(buf) {
  const min = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= min; i--) if (buf.readUInt32LE(i) === 0x06054b50 && i + 22 + buf.readUInt16LE(i + 20) === buf.length) return i;
  throw new ZipError('not_zip', 'this is not a zip file (no end of central directory)');
}

// Returns [{ name, data }] in directory order, or throws ZipError.
export function readZip(buf, limits = {}) {
  const L = { ...DEFAULT_LIMITS, ...limits };
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new ZipError('not_zip', 'this is not a zip file');
  const e = findEnd(buf);
  const disk = buf.readUInt16LE(e + 4), cdDisk = buf.readUInt16LE(e + 6), here = buf.readUInt16LE(e + 8), count = buf.readUInt16LE(e + 10);
  const cdSize = buf.readUInt32LE(e + 12), cdOffset = buf.readUInt32LE(e + 16);
  if (disk !== 0 || cdDisk !== 0 || here !== count) throw new ZipError('multi_disk', 'split (multi-disk) archives are not accepted');
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw new ZipError('zip64', 'zip64 archives are not accepted');
  if (count > L.maxFiles) throw new ZipError('too_many_files', `too many files (${count}; at most ${L.maxFiles})`);
  if (cdOffset + cdSize > e) throw new ZipError('bad_directory', 'the central directory is out of bounds');
  const heads = [];
  const seen = new Set();
  let p = cdOffset, total = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > cdOffset + cdSize || buf.readUInt32LE(p) !== 0x02014b50) throw new ZipError('bad_directory', 'a central directory entry is damaged');
    const madeBy = buf.readUInt16LE(p + 4), flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const attr = buf.readUInt32LE(p + 38), local = buf.readUInt32LE(p + 42);
    if (p + 46 + nlen + xlen + clen > cdOffset + cdSize) throw new ZipError('bad_directory', 'a central directory entry is damaged');
    let name;
    try { name = fatal.decode(buf.subarray(p + 46, p + 46 + nlen)); } catch { throw new ZipError('bad_name', 'a file name is not valid UTF-8'); }
    p += 46 + nlen + xlen + clen;
    const host = madeBy >> 8;
    const mode = host === 3 ? (attr >>> 16) & 0o170000 : 0;
    if (mode === 0o120000) throw new ZipError('symlink', `“${name.slice(0, 120)}” is a symbolic link`);
    const dir = name.endsWith('/');
    if (dir) {
      if (usize !== 0 || !safeName(name.slice(0, -1))) throw new ZipError('bad_name', `unsafe folder name “${name.slice(0, 120)}”`);
      continue;
    }
    if (mode && mode !== 0o100000) throw new ZipError('not_a_file', `“${name.slice(0, 120)}” is not a regular file`);
    if (!safeName(name)) throw new ZipError('bad_name', `unsafe file name “${name.slice(0, 120)}”`);
    const key = name.toLowerCase();
    if (seen.has(key)) throw new ZipError('duplicate', `“${name}” appears twice`);
    seen.add(key);
    if (flags & 0x1) throw new ZipError('encrypted', `“${name}” is encrypted`);
    if (method !== 0 && method !== 8) throw new ZipError('method', `“${name}” uses a compression this app does not read`);
    if (csize === 0xffffffff || usize === 0xffffffff) throw new ZipError('zip64', 'zip64 entries are not accepted');
    if (usize > L.maxEntry) throw new ZipError('too_large', `“${name}” is too large (${usize} bytes)`);
    total += usize;
    if (total > L.maxTotal) throw new ZipError('too_large', `the files add up to more than ${L.maxTotal} bytes`);
    if (method === 0 && csize !== usize) throw new ZipError('bad_size', `“${name}” has inconsistent sizes`);
    if (usize > 4096 && usize / Math.max(1, csize) > L.maxRatio) throw new ZipError('bomb', `“${name}” expands too much (${Math.round(usize / Math.max(1, csize))}×)`);
    heads.push({ name, method, crc, csize, usize, local });
  }
  // Data ranges: inside the file, before the directory, and never overlapping (overlapping entries are a bomb trick).
  const ranges = [];
  for (const h of heads) {
    const o = h.local;
    if (o + 30 > cdOffset || buf.readUInt32LE(o) !== 0x04034b50) throw new ZipError('bad_local', `the entry for “${h.name}” is damaged`);
    if (buf.readUInt16LE(o + 6) & 0x1) throw new ZipError('encrypted', `“${h.name}” is encrypted`);
    const nlen = buf.readUInt16LE(o + 26), xlen = buf.readUInt16LE(o + 28);
    if (buf.subarray(o + 30, o + 30 + nlen).toString('utf8') !== h.name) throw new ZipError('bad_local', `the names for “${h.name}” do not agree`);
    h.start = o + 30 + nlen + xlen;
    h.end = h.start + h.csize;
    if (h.end > cdOffset) throw new ZipError('bad_local', `the data for “${h.name}” runs into the directory`);
    ranges.push([o, h.end, h.name]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i++) if (ranges[i][0] < ranges[i - 1][1]) throw new ZipError('overlap', `“${ranges[i][2]}” overlaps “${ranges[i - 1][2]}”`);
  return heads.map((h) => {
    const raw = buf.subarray(h.start, h.end);
    let data;
    if (h.method === 0) data = Buffer.from(raw);
    else {
      try { data = inflateRawSync(raw, { maxOutputLength: Math.max(1, h.usize) }); } catch (err) {
        throw new ZipError(err?.code === 'ERR_BUFFER_TOO_LARGE' || /larger than|maxOutputLength/i.test(err?.message || '') ? 'bomb' : 'bad_data', `“${h.name}” could not be unpacked${err?.code === 'ERR_BUFFER_TOO_LARGE' ? ': it expands past its stated size' : ''}`);
      }
    }
    if (data.length !== h.usize) throw new ZipError('bad_size', `“${h.name}” is not the size its header says`);
    if (crc32(data) !== h.crc) throw new ZipError('bad_crc', `“${h.name}” is damaged (CRC mismatch)`);
    return { name: h.name, data };
  });
}
