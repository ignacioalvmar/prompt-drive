// World packs (worlds-plan.md WP12, §4.5): hashing, write / read round trips,
// and fail-closed reading.

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { pkSha256Hex, pkCanonicalJson, pkByteLength } from '../src/pack/hash.js';
import {
  encodeWorldPack, decodeWorldPack, pkDelta, pkUndelta,
  WORLD_PACK_FORMAT, WORLD_PACK_FORMAT_VERSION, WORLD_PACK_FILES, WORLD_PACK_FILE_BUDGET,
} from '../src/pack/pack.js';
import { importOsm } from '../src/osm/import.js';
import { sha256Hex } from '../../vehicle-content/src/sha256.js';
import { canonicalJson } from '../../vehicle-content/src/canonical.js';
import { FIXTURE_NAMES, FIXTURE_ORIGIN, buildFixture } from './fixtures/make-fixtures.js';
import { createSynthRng } from '../src/synth/rng.js';

const world = (name, source = 'fixture') => {
  const r = importOsm(buildFixture(name), { id: name, version: '2026.12', source, origin: FIXTURE_ORIGIN });
  assert.ok(r.ok);
  return r.world;
};
const packOf = (w) => {
  const p = encodeWorldPack(w);
  assert.ok(p.ok, JSON.stringify(p));
  return p;
};
const nodeSha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const ALL = Object.freeze(['manifest.json'].concat(WORLD_PACK_FILES));

test('the hash copy matches vehicle-content and node:crypto', () => {
  const rng = createSynthRng('pack-hash');
  const samples = ['', 'abc', 'Hauptstraße ✓ 😀', 'x'.repeat(1000)];
  for (const n of [55, 56, 63, 64, 65, 119, 120, 128]) samples.push('a'.repeat(n));
  for (let k = 0; k < 200; k++) {
    let s = '';
    const len = Math.floor(rng.next() * 300);
    for (let i = 0; i < len; i++) s += String.fromCharCode(32 + Math.floor(rng.next() * 400));
    samples.push(s);
  }
  for (const s of samples) {
    assert.equal(pkSha256Hex(s), nodeSha(s));
    assert.equal(pkSha256Hex(s), sha256Hex(s));
    assert.equal(pkByteLength(s), Buffer.byteLength(s, 'utf8'));
  }
  const obj = { b: [1, { d: null, c: 'é' }], a: -0.5, u: undefined, z: { y: true } };
  assert.equal(pkCanonicalJson(obj), canonicalJson(obj));
  assert.equal(pkCanonicalJson(obj), '{"a":-0.5,"b":[1,{"c":"é","d":null}],"z":{"y":true}}');
  assert.throws(() => pkCanonicalJson({ a: NaN }));
});

test('delta coding round-trips integer point lists', () => {
  const pts = [100, -200, 105, -190, -3000, 4000, -3000, 4000];
  assert.deepEqual(pkDelta(pts), [100, -200, 5, 10, -3105, 4190, 0, 0]);
  assert.deepEqual(pkUndelta(pkDelta(pts)), pts);
  assert.equal(pkUndelta([1, 2, 3]), null);
  assert.equal(pkUndelta([1, 2.5]), null);
});

test('every fixture pack round-trips exactly and deterministically', () => {
  for (const name of FIXTURE_NAMES) {
    const w = world(name);
    const p = packOf(w);
    assert.deepEqual(Object.keys(p.files).sort(), ALL.slice().sort(), name);
    for (const f of Object.keys(p.files)) {
      assert.ok(p.files[f].endsWith('\n') && !p.files[f].includes('\r'), name + ' ' + f + ': LF text');
    }
    const d = decodeWorldPack(p.files);
    assert.ok(d.ok, name + ': ' + JSON.stringify(d));
    assert.deepEqual(d.world, w, name);
    assert.equal(d.sha256, p.sha256);
    assert.deepEqual(d.extra, []);
    assert.deepEqual(packOf(world(name)).files, p.files, name + ': same input, same bytes');
    const m = JSON.parse(p.files['manifest.json']);
    assert.equal(m.format, WORLD_PACK_FORMAT);
    assert.equal(m.format_version, WORLD_PACK_FORMAT_VERSION);
    assert.equal(p.sha256, nodeSha(pkCanonicalJson(m)), 'pack id is the canonical manifest hash');
    for (const f of WORLD_PACK_FILES) assert.equal(m.files[f].bytes, Buffer.byteLength(p.files[f], 'utf8'), name + ' ' + f + ' bytes');
  }
});

test('a pack written to disk reads back', () => {
  const w = world('courtyard');
  const p = packOf(w);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-world-pack-'));
  try {
    for (const [f, text] of Object.entries(p.files)) fs.writeFileSync(path.join(dir, f), text);
    const files = {};
    for (const f of fs.readdirSync(dir)) files[f] = fs.readFileSync(path.join(dir, f), 'utf8');
    const d = decodeWorldPack(files, { expect: p.sha256 });
    assert.ok(d.ok);
    assert.deepEqual(d.world, w);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a tampered file is rejected', () => {
  const p = packOf(world('four-way'));
  const net = p.files['network.json'];
  const tampered = net.replace('"vmaxF":30', '"vmaxF":31');
  assert.notEqual(tampered, net);
  const r1 = decodeWorldPack(Object.assign({}, p.files, { 'network.json': tampered }));
  assert.deepEqual([r1.ok, r1.code, r1.file], [false, 'hash_mismatch', 'network.json']);
  const r2 = decodeWorldPack(Object.assign({}, p.files, { LICENSE: p.files.LICENSE + 'or not.\n' }));
  assert.deepEqual([r2.ok, r2.code, r2.file], [false, 'hash_mismatch', 'LICENSE']);
  const areas = JSON.parse(p.files['areas.json']);
  areas.zones.push({ id: 'w1', kind: 'water', tag: 'natural=water', outer: [0, 0, 10, 0, 0, -10], holes: [] });
  const r3 = decodeWorldPack(Object.assign({}, p.files, { 'areas.json': JSON.stringify(areas) }));
  assert.deepEqual([r3.ok, r3.code], [false, 'hash_mismatch']);
});

test('formatting changes do not break a pack, value changes do', () => {
  const w = world('roundabout-large');
  const p = packOf(w);
  const pretty = JSON.stringify(JSON.parse(p.files['network.json']), null, 2).replace(/\n/g, '\r\n');
  const crlf = (s) => s.replace(/\n/g, '\r\n');
  const d = decodeWorldPack(Object.assign({}, p.files, {
    'network.json': pretty,
    'manifest.json': crlf(JSON.stringify(JSON.parse(p.files['manifest.json']), null, 2)),
    LICENSE: crlf(p.files.LICENSE),
    'NOTICE.md': crlf(p.files['NOTICE.md']),
  }));
  assert.ok(d.ok, JSON.stringify(d));
  assert.deepEqual(d.world, w);
  assert.equal(d.sha256, p.sha256, 'the pack id is over content, not bytes');
});

test('missing files, bad JSON and unknown formats fail closed', () => {
  const p = packOf(world('t-junction'));
  const without = (f) => {
    const o = Object.assign({}, p.files);
    delete o[f];
    return o;
  };
  for (const f of ALL) {
    const r = decodeWorldPack(without(f));
    assert.deepEqual([r.ok, r.code, r.file], [false, 'missing_file', f], f);
  }
  assert.equal(decodeWorldPack(null).code, 'missing_file');
  const bj = decodeWorldPack(Object.assign({}, p.files, { 'areas.json': '{"strings":[' }));
  assert.deepEqual([bj.code, bj.file], ['bad_json', 'areas.json']);
  assert.equal(decodeWorldPack(Object.assign({}, p.files, { 'manifest.json': 'nope' })).code, 'bad_json');
  const m = JSON.parse(p.files['manifest.json']);
  const withManifest = (patch) => Object.assign({}, p.files, { 'manifest.json': JSON.stringify(Object.assign({}, m, patch)) });
  assert.equal(decodeWorldPack(withManifest({ format: 'prompt-drive/map' })).code, 'bad_format');
  assert.equal(decodeWorldPack(withManifest({ format_version: 2 })).code, 'unsupported_version');
  assert.equal(decodeWorldPack(withManifest({ id: '../etc' })).code, 'bad_format');
  assert.equal(decodeWorldPack(withManifest({ version: 'latest' })).code, 'bad_format');
  assert.equal(decodeWorldPack(withManifest({ files: { 'network.json': m.files['network.json'] } })).code, 'bad_format');
  assert.equal(decodeWorldPack(withManifest({ projection: { origin: m.projection.origin, unit: 'm' } })).code, 'bad_format');
});

test('a pinned pack id must match', () => {
  const p = packOf(world('oneway-reverse'));
  assert.ok(decodeWorldPack(p.files, { expect: p.sha256 }).ok);
  const r = decodeWorldPack(p.files, { expect: '0'.repeat(64) });
  assert.deepEqual([r.ok, r.code], [false, 'pinned_mismatch']);
  // Any manifest change (here the version) is a different pack.
  const m = JSON.parse(p.files['manifest.json']);
  m.version = '2026.12.1';
  const files = Object.assign({}, p.files, { 'manifest.json': JSON.stringify(m) });
  assert.equal(decodeWorldPack(files, { expect: p.sha256 }).code, 'pinned_mismatch');
  const d = decodeWorldPack(files);
  assert.ok(d.ok);
  assert.notEqual(d.sha256, p.sha256);
});

test('content the writer never produces is rejected even with matching hashes', () => {
  const p = packOf(world('t-junction'));
  const rehash = (name, obj) => {
    const text = pkCanonicalJson(obj) + '\n';
    const m = JSON.parse(p.files['manifest.json']);
    m.files[name] = { sha256: pkSha256Hex(pkCanonicalJson(obj)), bytes: pkByteLength(text) };
    return Object.assign({}, p.files, { [name]: text, 'manifest.json': pkCanonicalJson(m) + '\n' });
  };
  const net = JSON.parse(p.files['network.json']);
  const cases = [
    (n) => { n.edges[0].to = 999; },
    (n) => { n.edges[0].geom[0] += 1; },
    (n) => { n.edges[0].lanesF = 9; },
    (n) => { n.edges[0].name = 7; },
    (n) => { n.edges.push(Object.assign({}, n.edges[0])); },
    (n) => { n.vertices[0].x = 0.5; },
    (n) => { delete n.points; },
  ];
  for (const change of cases) {
    const n = JSON.parse(JSON.stringify(net));
    change(n);
    const r = decodeWorldPack(rehash('network.json', n));
    assert.deepEqual([r.ok, r.code, r.file], [false, 'bad_content', 'network.json'], change.toString());
  }
  const ap = packOf(world('courtyard'));
  const areas = JSON.parse(ap.files['areas.json']);
  areas.buildings[0].tri[0] = 99;
  const m = JSON.parse(ap.files['manifest.json']);
  m.files['areas.json'].sha256 = pkSha256Hex(pkCanonicalJson(areas));
  const r = decodeWorldPack(Object.assign({}, ap.files, { 'areas.json': JSON.stringify(areas), 'manifest.json': JSON.stringify(m) }));
  assert.deepEqual([r.code, r.file], ['bad_content', 'areas.json']);
});

test('extra files are ignored and listed', () => {
  const p = packOf(world('layer-crossing'));
  const d = decodeWorldPack(Object.assign({ 'README.txt': 'hi', 'preview.png': '' }, p.files));
  assert.ok(d.ok);
  assert.deepEqual(d.extra, ['README.txt', 'preview.png']);
});

test('licence and attribution follow the source', () => {
  const osm = packOf(world('t-junction', 'overpass'));
  const m = JSON.parse(osm.files['manifest.json']);
  assert.deepEqual(m.licence, { id: 'ODbL-1.0', attribution: '© OpenStreetMap contributors' });
  assert.match(osm.files.LICENSE, /Open Database License \(ODbL\) 1\.0/);
  assert.match(osm.files['NOTICE.md'], /© OpenStreetMap contributors/);
  assert.match(osm.files['NOTICE.md'], /OSM base 2026-01-01T00:00:00Z/);
  const fx = packOf(world('t-junction'));
  assert.deepEqual(JSON.parse(fx.files['manifest.json']).licence, { id: 'MIT', attribution: null });
  assert.match(fx.files.LICENSE, /not derived from OpenStreetMap/);
});

test('a file over the budget is refused', () => {
  const w = world('t-junction');
  w.network.edges[0] = Object.assign({}, w.network.edges[0], { name: 'x'.repeat(WORLD_PACK_FILE_BUDGET) });
  const r = encodeWorldPack(w);
  assert.deepEqual([r.ok, r.code, r.file], [false, 'too_large', 'network.json']);
});
