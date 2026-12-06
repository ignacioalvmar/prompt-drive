#!/usr/bin/env node
/**
 * Write an open world's content files (worlds-plan.md WP25):
 * maps/<pack id>-open/<version>/road-graph.json and slots.json, derived from
 * the committed world pack (open/content.js). `world:check` rebuilds them
 * byte for byte.
 *
 *   node packages/world-plan/cli/open-content.js --pack <id>@<ver> [--hand right|left] [--root <dir>]
 *   npm run world:open-content -- --pack ingolstadt-01@2026.12
 *
 * Exit code 0 = written (or already identical), 1 = failed, 2 = usage.
 */
import path from 'node:path';
import { buildOpenContent, openContentMapId } from '../src/open/content.js';
import { UsageError, parseArgs, parseIdVersion, loadWorldDir, writeFiles } from './io.js';

const USAGE = 'usage: open-content.js --pack <id>@<ver> [--hand right|left] [--root <dir>]';

function main(argv) {
  const { opts, rest } = parseArgs(argv, { pack: 'string', hand: 'string', root: 'string' });
  if (rest.length) throw new UsageError('unexpected argument ' + rest[0]);
  if (!opts.pack) throw new UsageError('--pack is required');
  const { id, version } = parseIdVersion(opts.pack, '--pack');
  const hand = opts.hand || 'right';
  if (hand !== 'right' && hand !== 'left') throw new UsageError('--hand must be right or left');
  const root = path.resolve(opts.root || '.');
  const pack = loadWorldDir(path.join(root, 'worlds', id, version));
  if (!pack.ok) {
    console.error('open-content: world ' + id + '@' + version + ': ' + pack.message);
    return 1;
  }
  const t0 = Date.now();
  const built = buildOpenContent({ world: pack.world, packId: id, version, sha256: pack.sha256, hand });
  if (!built.ok) {
    console.error('open-content: ' + built.code + ': ' + built.message);
    return 1;
  }
  const dir = path.join(root, 'maps', openContentMapId(id), version);
  writeFiles(dir, built.files);
  const s = built.slots;
  console.log('open-content ' + openContentMapId(id) + '@' + version + ': ' + built.graph.edges.length + ' edges, ' + s.slots.length + ' slots ' + JSON.stringify(s.zones.counts) + ' in ' + (Date.now() - t0) + ' ms -> ' + path.relative(root, dir));
  return 0;
}

try {
  process.exit(main(process.argv.slice(2)));
} catch (e) {
  if (e instanceof UsageError) {
    console.error('open-content: ' + e.message + '\n' + USAGE);
    process.exit(2);
  }
  console.error('open-content: ' + (e && e.stack ? e.stack : e));
  process.exit(1);
}
