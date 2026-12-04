// File and argument helpers shared by the world-plan CLIs (worlds-plan.md
// WP13). The pure modules in src/ work on `{ fileName: text }` maps; this is
// where those maps meet the disk.

import fs from 'node:fs';
import path from 'node:path';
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

/** Every regular file of `dir` as `{ name: text }` (UTF-8), or null when `dir` does not exist. */
export function readDirFiles(dir) {
  if (!fs.existsSync(dir)) return null;
  const files = {};
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isFile()) files[ent.name] = fs.readFileSync(path.join(dir, ent.name), 'utf8');
  }
  return files;
}

/**
 * Read and decode the world pack in `dir`. Returns decodeWorldPack's result
 * plus `files`, or `{ ok: false, code: 'missing_pack', message }`.
 */
export function loadWorldDir(dir) {
  const files = readDirFiles(dir);
  if (!files || !('manifest.json' in files)) return { ok: false, code: 'missing_pack', message: 'no world pack (manifest.json) in ' + dir };
  return Object.assign(decodeWorldPack(files), { files });
}

/** Write `{ name: text }` into `dir` (created if needed). The texts are written as they are (LF). */
export function writeFiles(dir, files) {
  fs.mkdirSync(dir, { recursive: true });
  for (const name of Object.keys(files)) fs.writeFileSync(path.join(dir, name), files[name]);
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
 * 'missing' (no files of `want` there), 'same' (all present and equal) or
 * 'different'.
 */
export function compareDir(dir, want) {
  const have = readDirFiles(dir) || {};
  const names = Object.keys(want);
  if (!names.some((n) => n in have)) return 'missing';
  return names.every((n) => have[n] === want[n]) ? 'same' : 'different';
}
