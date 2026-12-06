#!/usr/bin/env node
/**
 * Re-derive every committed world pack and map chain (worlds-plan.md WP13).
 *
 *   node packages/world-plan/cli/check.js [--root <dir>] [--json]
 *   npm run world:check
 *
 * Under --root (default: the current directory):
 *   worlds/<id>/<ver>/  must decode (pack/pack.js: hashes, format, content)
 *                       and sit in the directory its manifest names; when it
 *                       keeps its source.osm.json (or source.osm.json.gz),
 *                       the pack is imported again from it and every file
 *                       must come out byte for byte the same;
 *   maps/<id>/<ver>/    with a route.json: its pinned world must decode with
 *                       the pinned SHA-256, and the chain rebuilt from the
 *                       route.json request must match route.json and
 *                       corridor.json byte for byte (chain/chain.js), and the
 *                       content files derived from them, road-graph.json and
 *                       slots.json, too (chain/content.js).
 *   maps/<id>/<ver>/    with an open world's road-graph.json (topology
 *                       "network"): its content files rebuilt from the pinned
 *                       pack (open/content.js) must match byte for byte.
 * Other map directories (the rural content maps) are skipped.
 * Nothing here touches the network.
 *
 * Exit code 0 = everything matches, 1 = something failed, 2 = usage.
 */
import path from 'node:path';
import { importOsm } from '../src/osm/import.js';
import { encodeWorldPack, WORLD_PACK_FILES } from '../src/pack/pack.js';
import { checkMapChain, MAP_CHAIN_FILES } from '../src/chain/chain.js';
import { checkMapContent, MAP_CONTENT_FILES } from '../src/chain/content.js';
import { checkOpenContent, OPEN_CONTENT_FILES } from '../src/open/content.js';
import { UsageError, parseArgs, readDirFiles, loadWorldDir, storedName, subdirs, rel } from './io.js';

const USAGE = 'usage: check.js [--root <dir>] [--json]';

// Import a pack again from its source.osm.json (read gunzipped when stored as
// .gz); null when it matches, else a message.
function reimport(pack) {
  const m = JSON.parse(pack.files['manifest.json']);
  const s = m.source || {};
  const imp = importOsm(pack.files['source.osm.json'], {
    id: m.id,
    version: m.version,
    source: s.kind,
    bbox: s.bbox,
    origin: m.projection.origin,
    query: s.query,
  });
  if (!imp.ok) return 'source.osm.json does not import: ' + imp.code + ': ' + imp.message;
  const enc = encodeWorldPack(imp.world);
  if (!enc.ok) return 'the re-import does not encode: ' + enc.code + ': ' + enc.message;
  const differ = ['manifest.json'].concat(WORLD_PACK_FILES).filter((n) => enc.files[n] !== pack.files[n]);
  return differ.length ? differ.join(', ') + ' differ from a re-import of source.osm.json' : null;
}

function main(argv) {
  const { opts, rest } = parseArgs(argv, { root: 'string', json: 'bool' });
  if (rest.length) throw new UsageError('unexpected argument ' + rest[0]);
  const root = path.resolve(opts.root || '.');
  const results = { worlds: [], maps: [] };
  const packs = new Map();

  for (const id of subdirs(path.join(root, 'worlds'))) {
    for (const version of subdirs(path.join(root, 'worlds', id))) {
      const dir = path.join(root, 'worlds', id, version);
      const r = { id, version, dir: rel(root, dir), ok: false };
      results.worlds.push(r);
      const pack = loadWorldDir(dir);
      packs.set(id + '@' + version, pack);
      if (!pack.ok) {
        r.code = pack.code;
        r.message = (pack.file ? pack.file + ': ' : '') + pack.message;
        continue;
      }
      r.sha256 = pack.sha256;
      if (pack.world.id !== id || pack.world.version !== version) {
        r.code = 'misplaced';
        r.message = 'the manifest names ' + pack.world.id + '@' + pack.world.version;
        continue;
      }
      r.reimported = 'source.osm.json' in pack.files;
      if (r.reimported) {
        r.source = storedName(dir, 'source.osm.json');
        const bad = reimport(pack);
        if (bad) {
          r.code = 'mismatch';
          r.message = bad;
          continue;
        }
      }
      r.ok = true;
    }
  }

  for (const id of subdirs(path.join(root, 'maps'))) {
    for (const version of subdirs(path.join(root, 'maps', id))) {
      const dir = path.join(root, 'maps', id, version);
      let files;
      try {
        files = readDirFiles(dir);
      } catch (e) {
        results.maps.push({ id, version, dir: rel(root, dir), ok: false, code: 'unreadable', message: e.message });
        continue;
      }
      if (!('route.json' in files)) {
        const o = openMap(root, id, version, dir, files, packs);
        if (o) results.maps.push(o);
        continue;
      }
      const r = { id, version, dir: rel(root, dir), ok: false };
      results.maps.push(r);
      let route;
      try {
        route = JSON.parse(files['route.json']);
      } catch (e) {
        r.code = 'bad_chain';
        r.message = 'route.json: ' + e.message;
        continue;
      }
      const pin = (route && route.world) || {};
      const map = (route && route.map) || {};
      if (map.id !== id || map.version !== version) {
        r.code = 'misplaced';
        r.message = 'route.json names map ' + map.id + '@' + map.version;
        continue;
      }
      r.world = pin.id + '@' + pin.version;
      const key = r.world;
      if (!packs.has(key)) packs.set(key, loadWorldDir(path.join(root, 'worlds', String(pin.id), String(pin.version))));
      const pack = packs.get(key);
      if (!pack.ok) {
        r.code = 'bad_world';
        r.message = 'world ' + key + ': ' + pack.message;
        continue;
      }
      const res = checkMapChain({ files: pickChain(files), world: pack.world, worldSha256: pack.sha256 });
      if (!res.ok) {
        r.code = res.code;
        r.message = res.message;
        continue;
      }
      const cont = checkMapContent({ files, world: pack.world });
      if (!cont.ok) {
        r.code = cont.code;
        r.message = cont.message;
        continue;
      }
      r.ok = true;
    }
  }

  const all = results.worlds.concat(results.maps);
  const failed = all.filter((r) => !r.ok).length;
  results.ok = failed === 0;
  if (opts.json) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    for (const w of results.worlds) {
      console.log('world ' + (w.id + '@' + w.version).padEnd(28) + (w.ok ? 'ok  ' + (w.reimported ? 're-imported from ' + w.source + ', identical' :'decoded (no source.osm.json to re-import)') : 'FAIL ' + w.code + ': ' + w.message));
    }
    for (const m of results.maps) {
      const names = m.open ? OPEN_CONTENT_FILES.slice() : MAP_CHAIN_FILES.concat(MAP_CONTENT_FILES);
      console.log('map   ' + (m.id + '@' + m.version).padEnd(28) + (m.ok ? 'ok  rebuilt on ' + m.world + ', ' + names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] + ' identical' : 'FAIL ' + m.code + ': ' + m.message));
    }
    console.log(
      results.worlds.length + ' world' + (results.worlds.length === 1 ? '' : 's') + ', ' +
      results.maps.length + ' map' + (results.maps.length === 1 ? '' : 's') + ' checked' +
      (failed ? ', ' + failed + ' failed' : ', all identical'),
    );
  }
  return failed ? 1 : 0;
}

// An open world's content map (road-graph.json with topology "network"):
// rebuilt from its pinned pack. null when the directory is not one.
function openMap(root, id, version, dir, files, packs) {
  let graph;
  try {
    graph = 'road-graph.json' in files ? JSON.parse(files['road-graph.json']) : null;
  } catch (_e) {
    graph = null;
  }
  if (!graph || graph.topology !== 'network') return null;
  const r = { id, version, dir: rel(root, dir), ok: false, open: true };
  const pin = graph.world || {};
  if (graph.map_id !== id || graph.map_version !== version) {
    r.code = 'misplaced';
    r.message = 'road-graph.json names map ' + graph.map_id + '@' + graph.map_version;
    return r;
  }
  r.world = pin.id + '@' + pin.version;
  if (!packs.has(r.world)) packs.set(r.world, loadWorldDir(path.join(root, 'worlds', String(pin.id), String(pin.version))));
  const pack = packs.get(r.world);
  if (!pack.ok) {
    r.code = 'bad_world';
    r.message = 'world ' + r.world + ': ' + pack.message;
    return r;
  }
  if (pack.sha256 !== pin.sha256) {
    r.code = 'bad_world';
    r.message = 'road-graph.json pins pack ' + String(pin.sha256).slice(0, 12) + ', the pack is ' + String(pack.sha256).slice(0, 12);
    return r;
  }
  const res = checkOpenContent({ files, world: pack.world, packId: pin.id, version: pin.version, sha256: pack.sha256, hand: graph.hand });
  if (!res.ok) {
    r.code = res.code;
    r.message = res.message;
    return r;
  }
  r.ok = true;
  return r;
}

function pickChain(files) {
  const out = {};
  for (const n of MAP_CHAIN_FILES) if (n in files) out[n] = files[n];
  return out;
}

try {
  process.exit(main(process.argv.slice(2)));
} catch (e) {
  if (e instanceof UsageError) {
    console.error('check: ' + e.message + '\n' + USAGE);
    process.exit(2);
  }
  console.error('check: ' + (e && e.stack ? e.stack : e));
  process.exit(1);
}
