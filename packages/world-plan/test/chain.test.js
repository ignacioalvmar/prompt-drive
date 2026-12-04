// Map chains and the world-plan CLIs (worlds-plan.md WP13, §4.5): route.json
// and corridor.json are canonical and deterministic, a chain rebuilds byte for
// byte, tampering is caught, and import-osm -> build-route -> check round-trips
// offline. Also checks the committed worlds/ and maps/ with the check CLI.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { buildFixture, FIXTURE_ORIGIN, FIXTURE_DIR } from './fixtures/make-fixtures.js';
import { importOsm } from '../src/osm/import.js';
import { encodeWorldPack, decodeWorldPack } from '../src/pack/pack.js';
import { pkCanonicalJson, pkSha256Hex } from '../src/pack/hash.js';
import {
  buildMapChain, checkMapChain, chainText, MAP_CHAIN_FILES, MAP_ROUTE_FORMAT, MAP_CORRIDOR_FORMAT, WORLD_ROUTE_VERSION,
} from '../src/chain/chain.js';
import { buildMapContent, MAP_CONTENT_FILES } from '../src/chain/content.js';

const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.join(PKG, '..', '..');
const CLI = (name) => path.join(PKG, 'cli', name + '.js');
const run = (name, args) => spawnSync(process.execPath, [CLI(name)].concat(args), { encoding: 'utf8' });

const world = importOsm(buildFixture('town'), { id: 'fixture-town', version: '2026.12', source: 'fixture', origin: FIXTURE_ORIGIN }).world;
const pack = encodeWorldPack(world);
const MAP = { id: 'fixture-town-01', version: '2026.12' };
const REQUEST = { waypoints: [11001, 11020, 11031, 11012, 11010].map((vertex) => ({ vertex })) };
const build = (over) => buildMapChain(Object.assign({ world, worldSha256: pack.sha256, map: MAP, request: REQUEST }, over));

test('a chain is canonical, pinned and deterministic', () => {
  const a = build();
  assert.ok(a.ok, a.message);
  assert.deepEqual(Object.keys(a.files), MAP_CHAIN_FILES);
  for (const name of MAP_CHAIN_FILES) {
    const text = a.files[name];
    assert.equal(text, chainText(JSON.parse(text)), name + ' is canonical JSON + LF');
  }
  const route = JSON.parse(a.files['route.json']);
  const corridor = JSON.parse(a.files['corridor.json']);
  assert.equal(route.format, MAP_ROUTE_FORMAT);
  assert.equal(corridor.format, MAP_CORRIDOR_FORMAT);
  assert.deepEqual(route.world, { id: 'fixture-town', version: '2026.12', sha256: pack.sha256 });
  assert.deepEqual(route.builder, { name: '@hcis/world-plan', version: WORLD_ROUTE_VERSION });
  assert.deepEqual(route.request.options, { turnPenalty: 20, snapMax: 100 });
  assert.equal(route.request.hand, 'right');
  assert.equal(corridor.route, pkSha256Hex(pkCanonicalJson(route)));
  assert.deepEqual(corridor.origin, FIXTURE_ORIGIN);
  assert.equal(route.route.length, 2414.06);
  // Same input, same bytes; the decoded pack gives the same chain as the import.
  const b = build();
  assert.deepEqual(b.files, a.files);
  const dec = decodeWorldPack(pack.files);
  assert.ok(dec.ok);
  assert.deepEqual(build({ world: dec.world }).files, a.files);
  // A left-hand chain differs only by its hand.
  const left = build({ request: Object.assign({ hand: 'left' }, REQUEST) });
  assert.ok(left.ok);
  assert.equal(JSON.parse(left.files['corridor.json']).hand, 'left');
});

test('checkMapChain accepts a rebuild and catches tampering', () => {
  const a = build();
  const input = { files: a.files, world, worldSha256: pack.sha256 };
  assert.deepEqual(checkMapChain(input), { ok: true });
  // A changed steer.
  const cor = JSON.parse(a.files['corridor.json']);
  cor.steer.runs[1][1] += 1;
  const t1 = checkMapChain(Object.assign({}, input, { files: { 'route.json': a.files['route.json'], 'corridor.json': chainText(cor) } }));
  assert.equal(t1.code, 'mismatch');
  assert.deepEqual(t1.files, ['corridor.json']);
  // Reformatted JSON is not the committed bytes either.
  const t2 = checkMapChain(Object.assign({}, input, { files: { 'route.json': a.files['route.json'], 'corridor.json': JSON.stringify(cor, null, 2) } }));
  assert.equal(t2.code, 'mismatch');
  // An edited request: route.json itself rebuilds, the corridor does not.
  const route = JSON.parse(a.files['route.json']);
  route.request.hand = 'left';
  const t3 = checkMapChain(Object.assign({}, input, { files: { 'route.json': chainText(route), 'corridor.json': a.files['corridor.json'] } }));
  assert.equal(t3.code, 'mismatch');
  assert.ok(t3.files.includes('corridor.json'));
  // Another world, an old builder, a broken file.
  assert.equal(checkMapChain(Object.assign({}, input, { worldSha256: '0'.repeat(64) })).code, 'bad_chain');
  const old = JSON.parse(a.files['route.json']);
  old.builder.version = 0;
  const t4 = checkMapChain(Object.assign({}, input, { files: { 'route.json': chainText(old), 'corridor.json': a.files['corridor.json'] } }));
  assert.equal(t4.code, 'mismatch');
  assert.match(t4.message, /rebuild the map/);
  assert.equal(checkMapChain(Object.assign({}, input, { files: { 'corridor.json': a.files['corridor.json'] } })).code, 'bad_chain');
});

test('chain requests are validated', () => {
  assert.equal(build({ map: { id: 'Bad Id', version: '2026.12' } }).code, 'bad_request');
  assert.equal(build({ map: { id: 'x', version: '26' } }).code, 'bad_request');
  assert.equal(build({ worldSha256: 'abc' }).code, 'bad_request');
  assert.equal(build({ request: Object.assign({ speed: 3 }, REQUEST) }).code, 'bad_request');
  assert.equal(build({ request: Object.assign({ hand: 'centre' }, REQUEST) }).code, 'bad_request');
  assert.equal(build({ request: { waypoints: [{ vertex: 11001 }, { vertex: 4242 }] } }).code, 'bad_waypoint');
});

test('the CLIs round-trip offline: import-osm, build-route, check', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'world-plan-cli-'));
  try {
    const input = path.join(FIXTURE_DIR, 'town.osm.json');
    const imp = run('import-osm', ['--root', root, '--id', 'fixture-town', '--version', '2026.12', '--input', input, '--source', 'fixture',
      '--origin', FIXTURE_ORIGIN.lat + ',' + FIXTURE_ORIGIN.lon, '--keep-raw']);
    assert.equal(imp.status, 0, imp.stdout + imp.stderr);
    assert.match(imp.stdout, /^fixture-town 2026\.12 {2}sha256 [0-9a-f]{64}$/m);
    assert.match(imp.stdout, /^wrote worlds\/fixture-town\/2026\.12$/m);
    const packDir = path.join(root, 'worlds', 'fixture-town', '2026.12');
    assert.deepEqual(fs.readdirSync(packDir).sort(), ['LICENSE', 'NOTICE.md', 'areas.json', 'manifest.json', 'network.json', 'source.osm.json']);
    assert.equal(fs.readFileSync(path.join(packDir, 'source.osm.json'), 'utf8'), fs.readFileSync(input, 'utf8'));
    // Again: unchanged. Without --source fixture it would be a different pack: refused.
    assert.match(run('import-osm', ['--root', root, '--id', 'fixture-town', '--version', '2026.12', '--input', input, '--source', 'fixture',
      '--origin', FIXTURE_ORIGIN.lat + ',' + FIXTURE_ORIGIN.lon, '--keep-raw']).stdout, /^unchanged /m);
    const other = run('import-osm', ['--root', root, '--id', 'fixture-town', '--version', '2026.12', '--input', input]);
    assert.equal(other.status, 1);
    assert.match(other.stdout, /error exists: .* pass --force/);

    const wps = ['--wp', 'v11001', '--wp', 'vertex:11020', '--wp', '11031', '--wp', 'v11012', '--wp', 'v11010'];
    const br = run('build-route', ['--root', root, '--world', 'fixture-town@2026.12', '--map', 'fixture-town-01@2026.12'].concat(wps));
    assert.equal(br.status, 0, br.stdout + br.stderr);
    assert.match(br.stdout, /tracking +0\.8 m/);
    const mapDir = path.join(root, 'maps', 'fixture-town-01', '2026.12');
    const built = build();
    for (const n of MAP_CHAIN_FILES) assert.equal(fs.readFileSync(path.join(mapDir, n), 'utf8'), built.files[n], n + ' as buildMapChain writes it');
    // With the content layer's files (WP17), derived from the chain.
    const content = buildMapContent({ world, corridorText: built.files['corridor.json'] });
    for (const n of MAP_CONTENT_FILES) assert.equal(fs.readFileSync(path.join(mapDir, n), 'utf8'), content.files[n], n + ' as buildMapContent writes it');
    assert.match(br.stdout, /^ {2}content {3}road graph 245 nodes, 62 slots \(residential 9, commercial 38, highway 0, rural 15\)/m);

    let ck = run('check', ['--root', root]);
    assert.equal(ck.status, 0, ck.stdout + ck.stderr);
    assert.match(ck.stdout, /^world fixture-town@2026\.12 +ok {2}re-imported from source\.osm\.json, identical$/m);
    assert.match(ck.stdout, /^map {3}fixture-town-01@2026\.12 +ok .*road-graph\.json and slots\.json identical$/m);
    assert.match(ck.stdout, /^1 world, 1 map checked, all identical$/m);
    // A stale content file fails the check; build-route rewrites it without --force.
    const slotsPath = path.join(mapDir, 'slots.json');
    fs.writeFileSync(slotsPath, content.files['slots.json'].replace('"zone_type":"commercial"', '"zone_type":"rural"'));
    ck = run('check', ['--root', root]);
    assert.equal(ck.status, 1);
    assert.match(ck.stdout, /^map {3}fixture-town-01@2026\.12 +FAIL mismatch: slots\.json differ from a rebuild$/m);
    const again = run('build-route', ['--root', root, '--world', 'fixture-town@2026.12', '--map', 'fixture-town-01@2026.12'].concat(wps));
    assert.equal(again.status, 0, again.stdout + again.stderr);
    assert.match(again.stdout, /^wrote maps\/fixture-town-01\/2026\.12 /m);
    assert.equal(fs.readFileSync(slotsPath, 'utf8'), content.files['slots.json']);
    assert.equal(run('check', ['--root', root]).status, 0);

    // A rejected route: exit 1, the reason, and nothing written.
    const bad = run('build-route', ['--root', root, '--world', 'fixture-town@2026.12', '--map', 'bad-01@2026.12', '--wp', 'v11001', '--wp', 'v4242']);
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /^error bad_waypoint: waypoint 1 \(end\): vertex 4242 is not in the world$/m);
    assert.ok(!fs.existsSync(path.join(root, 'maps', 'bad-01')));
    // Usage errors: exit 2.
    assert.equal(run('build-route', ['--root', root, '--world', 'fixture-town']).status, 2);
    assert.equal(run('check', ['--frobnicate']).status, 2);

    // Tampering is caught.
    const corPath = path.join(mapDir, 'corridor.json');
    const cor = JSON.parse(fs.readFileSync(corPath, 'utf8'));
    cor.lanes[0][1].vmax = 30;
    fs.writeFileSync(corPath, chainText(cor));
    ck = run('check', ['--root', root, '--json']);
    assert.equal(ck.status, 1);
    const res = JSON.parse(ck.stdout);
    assert.equal(res.ok, false);
    assert.equal(res.maps[0].code, 'mismatch');
    fs.writeFileSync(corPath, built.files['corridor.json']);
    const netPath = path.join(packDir, 'network.json');
    const net = fs.readFileSync(netPath, 'utf8');
    fs.writeFileSync(netPath, net.replace('"cls":"primary"', '"cls":"secondary"'));
    ck = run('check', ['--root', root]);
    assert.equal(ck.status, 1);
    assert.match(ck.stdout, /^world fixture-town@2026\.12 +FAIL hash_mismatch: network\.json/m);
    assert.match(ck.stdout, /^map {3}fixture-town-01@2026\.12 +FAIL bad_world/m);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a kept source can be stored gzipped (--keep-raw --gzip)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'world-plan-gz-'));
  try {
    const input = path.join(FIXTURE_DIR, 'town.osm.json');
    const text = fs.readFileSync(input, 'utf8');
    const args = (extra) => ['--root', root, '--id', 'fixture-town', '--version', '2026.12', '--source', 'fixture',
      '--origin', FIXTURE_ORIGIN.lat + ',' + FIXTURE_ORIGIN.lon].concat(extra);
    assert.equal(run('import-osm', args(['--input', input, '--gzip'])).status, 2, '--gzip needs --keep-raw');
    const imp = run('import-osm', args(['--input', input, '--keep-raw', '--gzip']));
    assert.equal(imp.status, 0, imp.stdout + imp.stderr);
    assert.match(imp.stdout, /source\.osm\.json\.gz /);
    const packDir = path.join(root, 'worlds', 'fixture-town', '2026.12');
    assert.deepEqual(fs.readdirSync(packDir).sort(), ['LICENSE', 'NOTICE.md', 'areas.json', 'manifest.json', 'network.json', 'source.osm.json.gz']);
    const gzPath = path.join(packDir, 'source.osm.json.gz');
    assert.equal(zlib.gunzipSync(fs.readFileSync(gzPath)).toString('utf8'), text);
    // The same pack again, also from a gzipped --input: unchanged (texts compared, not gzip bytes).
    const gzInput = path.join(root, 'town.osm.json.gz');
    fs.writeFileSync(gzInput, zlib.gzipSync(text, { level: 1 }));
    assert.match(run('import-osm', args(['--input', gzInput, '--keep-raw', '--gzip'])).stdout, /^unchanged /m);
    // The plain form is a different storage: refused without --force, replaced with it.
    assert.match(run('import-osm', args(['--input', input, '--keep-raw'])).stdout, /error exists/);
    assert.equal(run('import-osm', args(['--input', input, '--keep-raw', '--force'])).status, 0);
    assert.ok(fs.existsSync(path.join(packDir, 'source.osm.json')) && !fs.existsSync(gzPath), 'stored once, plain');
    assert.equal(run('import-osm', args(['--input', input, '--keep-raw', '--gzip', '--force'])).status, 0);
    assert.ok(fs.existsSync(gzPath) && !fs.existsSync(path.join(packDir, 'source.osm.json')), 'stored once, gzipped');

    let ck = run('check', ['--root', root]);
    assert.equal(ck.status, 0, ck.stdout + ck.stderr);
    assert.match(ck.stdout, /^world fixture-town@2026\.12 +ok {2}re-imported from source\.osm\.json\.gz, identical$/m);
    // A changed source fails the re-import; a broken .gz or a name stored twice is unreadable.
    fs.writeFileSync(gzPath, zlib.gzipSync(text.replace('"Nordweg"', '"Nordpfad"')));
    ck = run('check', ['--root', root]);
    assert.equal(ck.status, 1);
    assert.match(ck.stdout, /FAIL mismatch: .* differ from a re-import/);
    fs.writeFileSync(gzPath, 'not gzip');
    assert.match(run('check', ['--root', root]).stdout, /FAIL unreadable: source\.osm\.json\.gz does not gunzip/);
    fs.writeFileSync(gzPath, zlib.gzipSync(text));
    fs.writeFileSync(path.join(packDir, 'source.osm.json'), text);
    assert.match(run('check', ['--root', root]).stdout, /FAIL unreadable: .* holds both source\.osm\.json and source\.osm\.json\.gz/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the committed worlds and maps re-derive byte for byte (world:check)', () => {
  const ck = run('check', ['--root', REPO, '--json']);
  assert.equal(ck.status, 0, ck.stdout + ck.stderr);
  const res = JSON.parse(ck.stdout);
  assert.ok(res.maps.some((m) => m.id === 'fixture-town-01' && m.ok));
  assert.ok(res.worlds.every((w) => w.ok));
});
