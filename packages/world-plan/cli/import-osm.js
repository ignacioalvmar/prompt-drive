#!/usr/bin/env node
/**
 * Import an OpenStreetMap extract into a world pack (worlds-plan.md §4.7, WP13).
 *
 *   node packages/world-plan/cli/import-osm.js --id <id> --version <ver>
 *        (--bbox s,w,n,e | --input <response.json[.gz]>) [--origin lat,lon]
 *        [--source overpass|fixture] [--keep-raw [--gzip]] [--out <dir>]
 *        [--root <dir>] [--force] [--endpoint <url>]... [--timeout <s>] [--json]
 *
 * With --bbox and no --input it asks the Overpass API (osm/query.js) and
 * writes the pack to worlds/<id>/<version>/ under --root (default: the
 * current directory). --input reads a saved response instead (no network;
 * a name ending in .gz is gunzipped). --keep-raw also writes the response as
 * source.osm.json (with --gzip: source.osm.json.gz, about a seventh of the
 * size), which lets `world:check` re-import the pack offline and compare it
 * byte for byte. An existing pack is left alone unless it is identical
 * (texts compared, not gzip bytes) or --force is given.
 *
 * OpenStreetMap data is ODbL 1.0: keep the LICENSE and NOTICE.md the pack
 * carries, and never commit a raw response outside its pack directory.
 *
 * Exit code 0 = written (or unchanged), 1 = import or fetch failed, 2 = usage.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { overpassQuery, checkBbox } from '../src/osm/query.js';
import { importOsm } from '../src/osm/import.js';
import { encodeWorldPack } from '../src/pack/pack.js';
import { UsageError, parseArgs, parseNumbers, writeFiles, compareDir, storedName, rel, bytes } from './io.js';

const USAGE =
  'usage: import-osm.js --id <id> --version <ver> (--bbox s,w,n,e | --input <file>) [--origin lat,lon]\n' +
  '       [--source overpass|fixture] [--keep-raw [--gzip]] [--out <dir>] [--root <dir>] [--force]\n' +
  '       [--endpoint <url>]... [--timeout <s>] [--json]';

/** The kept response's name in the pack (stored as <name>.gz with --gzip). */
const RAW_NAME = 'source.osm.json';

/** Public Overpass instances tried in turn when no --endpoint is given. */
const OVERPASS_ENDPOINTS = Object.freeze([
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]);

/** A generic client name: nothing about the user goes to the Overpass servers. */
const USER_AGENT = 'prompt-drive-world-plan';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * POST `query` to the endpoints in turn, two tries each, backing off on 429 /
 * 5xx. Returns the response text once it parses as Overpass JSON without a
 * runtime-error remark; throws with every attempt's reason otherwise.
 */
async function fetchOverpass(query, endpoints, timeoutS, log) {
  const reasons = [];
  for (const url of endpoints) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      let wait = 0;
      try {
        log('asking ' + url + (attempt > 1 ? ' (again)' : ''));
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(query),
          signal: AbortSignal.timeout((timeoutS + 30) * 1000),
        });
        const text = await res.text();
        if (res.status === 400) throw Object.assign(new Error('the server rejected the query (400): ' + text.slice(0, 200)), { fatal: true });
        if (res.status === 429 || res.status >= 500) {
          const ra = Number(res.headers.get('retry-after'));
          wait = Math.min(60, Number.isFinite(ra) && ra > 0 ? ra : 15 * attempt) * 1000;
          throw new Error('HTTP ' + res.status);
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        let body;
        try {
          body = JSON.parse(text);
        } catch (e) {
          throw new Error('not JSON: ' + text.slice(0, 120).replace(/\s+/g, ' '));
        }
        if (!body || !Array.isArray(body.elements)) throw new Error('no "elements" list in the response');
        if (typeof body.remark === 'string' && /error|timed out|out of memory/i.test(body.remark)) throw new Error('Overpass: ' + body.remark);
        return text;
      } catch (e) {
        if (e.fatal) throw e;
        reasons.push(url + ': ' + (e.name === 'TimeoutError' ? 'timed out' : e.message));
        if (wait) {
          log('  ' + e.message + ', waiting ' + wait / 1000 + ' s');
          await sleep(wait);
        }
      }
    }
  }
  throw new Error('every Overpass endpoint failed:\n  ' + reasons.join('\n  '));
}

async function main(argv) {
  const { opts, rest } = parseArgs(argv, {
    id: 'string', version: 'string', bbox: 'string', input: 'string', origin: 'string', source: 'string',
    'keep-raw': 'bool', gzip: 'bool', out: 'string', root: 'string', force: 'bool', endpoint: 'list', timeout: 'string', json: 'bool',
  });
  if (rest.length) throw new UsageError('unexpected argument ' + rest[0]);
  if (!opts.id || !opts.version) throw new UsageError('--id and --version are required');
  if (!opts.bbox && !opts.input) throw new UsageError('give --bbox (fetch from Overpass) or --input (a saved response)');
  if (opts.gzip && !opts['keep-raw']) throw new UsageError('--gzip only applies with --keep-raw');
  let bbox = null;
  if (opts.bbox) {
    const [south, west, north, east] = parseNumbers(opts.bbox, 4, '--bbox');
    bbox = { south, west, north, east };
    const bad = checkBbox(bbox);
    if (bad) throw new UsageError('--bbox: ' + bad);
  }
  let origin = null;
  if (opts.origin) {
    const [lat, lon] = parseNumbers(opts.origin, 2, '--origin');
    origin = { lat, lon };
  }
  const source = opts.source || 'overpass';
  const timeout = opts.timeout == null ? 180 : Number(opts.timeout);
  if (!Number.isInteger(timeout) || timeout < 10 || timeout > 900) throw new UsageError('--timeout must be 10-900 seconds');
  const root = path.resolve(opts.root || '.');
  const out = path.resolve(root, opts.out || path.join('worlds', opts.id, opts.version));
  const log = opts.json ? () => {} : (m) => console.error(m);

  const query = bbox ? overpassQuery(bbox, { timeout }) : null;
  let raw;
  if (opts.input) {
    raw = /\.gz$/i.test(opts.input) ? zlib.gunzipSync(fs.readFileSync(opts.input)).toString('utf8') : fs.readFileSync(opts.input, 'utf8');
  } else {
    if (source !== 'overpass') throw new UsageError('--source ' + source + ' needs --input');
    raw = await fetchOverpass(query, opts.endpoint && opts.endpoint.length ? opts.endpoint : OVERPASS_ENDPOINTS, timeout, log);
  }

  const imp = importOsm(raw, { id: opts.id, version: opts.version, source, bbox: bbox || undefined, origin: origin || undefined, query });
  if (!imp.ok) return report(opts, { ok: false, code: imp.code, message: imp.message });
  const pack = encodeWorldPack(imp.world);
  if (!pack.ok) return report(opts, { ok: false, code: pack.code, message: pack.message });
  const files = Object.assign({}, pack.files);
  if (opts['keep-raw']) files[RAW_NAME] = raw;
  const store = { gzip: opts.gzip ? [RAW_NAME] : [] };

  const state = compareDir(out, files, store);
  let wrote = false;
  if (state === 'different' && !opts.force) {
    return report(opts, { ok: false, code: 'exists', message: rel(root, out) + ' already holds a different pack: pass --force to replace it' });
  }
  if (state !== 'same') {
    writeFiles(out, files, store);
    wrote = true;
  }
  const w = imp.world;
  return report(opts, {
    ok: true,
    id: w.id,
    version: w.version,
    sha256: pack.sha256,
    dir: rel(root, out),
    wrote,
    counts: {
      vertices: w.network.vertices.length,
      edges: w.network.edges.length,
      routable: w.network.edges.filter((e) => e.routable).length,
      restrictions: w.network.restrictions.length,
      buildings: w.areas.buildings.length,
      zones: w.areas.zones.length,
    },
    files: Object.fromEntries(Object.keys(files).map((n) => {
      const name = storedName(out, n);
      return [name, fs.statSync(path.join(out, name)).size];
    })),
    licence: source === 'fixture' ? 'MIT (synthetic fixture)' : 'ODbL-1.0 (OpenStreetMap)',
  });
}

function report(opts, r) {
  if (opts.json) {
    console.log(JSON.stringify(r, null, 2));
  } else if (!r.ok) {
    console.log('error ' + r.code + ': ' + r.message);
  } else {
    const c = r.counts;
    console.log(r.id + ' ' + r.version + '  sha256 ' + r.sha256);
    console.log('  network  ' + c.vertices + ' vertices, ' + c.edges + ' edges (' + c.routable + ' routable), ' + c.restrictions + ' restrictions');
    console.log('  areas    ' + c.buildings + ' buildings, ' + c.zones + ' zones');
    console.log('  files    ' + Object.entries(r.files).map(([n, b]) => n + ' ' + bytes(b)).join(', '));
    console.log('  licence  ' + r.licence);
    console.log((r.wrote ? 'wrote ' : 'unchanged ') + r.dir);
  }
  return r.ok ? 0 : 1;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e) => {
    if (e instanceof UsageError) {
      console.error('import-osm: ' + e.message + '\n' + USAGE);
      process.exit(2);
    }
    console.error('import-osm: ' + e.message);
    process.exit(1);
  },
);
