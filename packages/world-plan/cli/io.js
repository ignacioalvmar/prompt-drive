// File and argument helpers shared by the world-plan CLIs (worlds-plan.md
// WP13). The pure modules in src/ work on `{ fileName: text }` maps; this is
// where those maps meet the disk.
//
// A file may be stored gzipped as `<name>.gz` (WP14: a pack's kept Overpass
// response, source.osm.json.gz). The maps always hold the text under the
// plain `<name>`, and texts are compared, never compressed bytes: gzip output
// differs between zlib builds, so the same text may be stored as different
// bytes on another machine.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { decodeWorldPack } from '../src/pack/pack.js';

/** A bad command line: the CLIs print the message and the usage, exit 2. */
export class UsageError extends Error {}

/**
 * Parse `argv` against `spec` = `{ name: 'string' | 'bool' | 'list' }`.
 * `--name value` and `--name=value` both work; a 'list' option may repeat.
 * Returns `{ opts, rest }` (rest: the arguments that are not options).
 * Throws UsageError on an unknown option or a missing value.
 */
export function parseArgs(argv, spec) {
  const opts = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      rest.push(a);
      continue;
    }
    let name = a.slice(2);
    let val = null;
    const eq = name.indexOf('=');
    if (eq >= 0) {
      val = name.slice(eq + 1);
      name = name.slice(0, eq);
    }
    const kind = spec[name];
    if (!kind) throw new UsageError('unknown option --' + name);
    if (kind === 'bool') {
      if (val !== null) throw new UsageError('--' + name + ' takes no value');
      opts[name] = true;
      continue;
    }
    if (val === null) {
      if (i + 1 >= argv.length) throw new UsageError('--' + name + ' needs a value');
      val = argv[++i];
    }
    if (kind === 'list') (opts[name] = opts[name] || []).push(val);
    else opts[name] = val;
  }
  return { opts, rest };
}

/** "id@version" -> { id, version }, or throws UsageError. */
export function parseIdVersion(text, what) {
  const m = /^([^@\s]+)@([^@\s]+)$/.exec(String(text || ''));
  if (!m) throw new UsageError(what + ' must be <id>@<version>, e.g. fixture-town@2026.12');
  return { id: m[1], version: m[2] };
}

/** Comma-separated finite numbers, exactly `count` of them, or throws UsageError. */
export function parseNumbers(text, count, what) {
  const parts = String(text).split(',');
  const nums = parts.map((p) => Number(p.trim()));
  if (parts.length !== count || parts.some((p) => p.trim() === '') || !nums.every(Number.isFinite)) {
    throw new UsageError(what + ' must be ' + count + ' comma-separated numbers');
  }
  return nums;
}

/**
 * Every regular file of `dir` as `{ name: text }` (UTF-8), or null when `dir`
 * does not exist. `<name>.gz` is read gunzipped as `<name>`. Throws when a
 * .gz file does not gunzip or a name is stored both plain and gzipped.
 */
export function readDirFiles(dir) {
  if (!fs.existsSync(dir)) return null;
  const files = {};
  const ents = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile());
  const plain = new Set(ents.map((e) => e.name));
  for (const ent of ents) {
    const p = path.join(dir, ent.name);
    if (!ent.name.endsWith('.gz')) {
      files[ent.name] = fs.readFileSync(p, 'utf8');
      continue;
    }
    const name = ent.name.slice(0, -3);
    if (plain.has(name)) throw new Error(dir + ' holds both ' + name + ' and ' + ent.name);
    try {
      files[name] = zlib.gunzipSync(fs.readFileSync(p)).toString('utf8');
    } catch (e) {
      throw new Error(ent.name + ' does not gunzip: ' + e.message);
    }
  }
  return files;
}

/** The name `name` is stored under in `dir`: `<name>.gz` when that exists, else `name`. */
export function storedName(dir, name) {
  return fs.existsSync(path.join(dir, name + '.gz')) ? name + '.gz' : name;
}

/**
 * Read and decode the world pack in `dir`. Returns decodeWorldPack's result
 * plus `files`, or `{ ok: false, code: 'missing_pack' | 'unreadable', message }`.
 */
export function loadWorldDir(dir) {
  let files;
  try {
    files = readDirFiles(dir);
  } catch (e) {
    return { ok: false, code: 'unreadable', message: e.message };
  }
  if (!files || !('manifest.json' in files)) return { ok: false, code: 'missing_pack', message: 'no world pack (manifest.json) in ' + dir };
  return Object.assign(decodeWorldPack(files), { files });
}

/**
 * Write `{ name: text }` into `dir` (created if needed). The texts are written
 * as they are (LF). Names in `opts.gzip` are written gzipped as `<name>.gz`;
 * the other form of each name, if present, is removed so it is stored once.
 */
export function writeFiles(dir, files, opts = {}) {
  const gz = new Set(opts.gzip || []);
  fs.mkdirSync(dir, { recursive: true });
  for (const name of Object.keys(files)) {
    const zip = gz.has(name);
    const stale = path.join(dir, zip ? name : name + '.gz');
    if (fs.existsSync(stale)) fs.rmSync(stale);
    if (zip) fs.writeFileSync(path.join(dir, name + '.gz'), zlib.gzipSync(Buffer.from(files[name], 'utf8'), { level: 9 }));
    else fs.writeFileSync(path.join(dir, name), files[name]);
  }
}

/** Subdirectory names of `dir`, sorted; [] when it does not exist. */
export function subdirs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

/** `p` relative to `root`, with forward slashes (for messages). */
export function rel(root, p) {
  return path.relative(root, p).split(path.sep).join('/') || '.';
}

/** Byte size as "959 B" / "2.4 kB" / "1.3 MB". */
export function bytes(n) {
  if (n < 1000) return n + ' B';
  if (n < 1e6) return (n / 1e3).toFixed(1) + ' kB';
  return (n / 1e6).toFixed(2) + ' MB';
}

/**
 * Compare `want` `{ name: text }` with what is on disk in `dir`. Returns
 * 'missing' (no files of `want` there), 'same' (all present, equal, and
 * stored gzipped exactly when named in `opts.gzip`) or 'different'.
 */
export function compareDir(dir, want, opts = {}) {
  const gz = new Set(opts.gzip || []);
  const have = readDirFiles(dir) || {};
  const names = Object.keys(want);
  if (!names.some((n) => n in have)) return 'missing';
  const stored = (n) => storedName(dir, n) === (gz.has(n) ? n + '.gz' : n);
  return names.every((n) => have[n] === want[n] && stored(n)) ? 'same' : 'different';
}
