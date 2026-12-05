// Water carved into a map world's terrain (worlds-plan.md WP23, Appendix
// AA.6): the bank's profile, the sparse raster on synthetic zones, the clip
// box, and the committed Ingolstadt pack, cross-checked with the open world's
// bridges.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { WC_VERSION, WC_LIMITS, wcProfile, wcBuild, wcDepth, wcSigned, wcSurfaces, wcTouches } from '../src/water/carve.js';
import { owIndex } from '../src/open/tiles.js';
import { decodeWorldPack } from '../src/pack/pack.js';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} != ${b} ± ${eps}`);

// A pond 40 m x 20 m (x 100-140, z 0-20) with a 12 m square island, and a
// second pond overlapping its east end; rings in metres.
const POND = { id: 'pond', kind: 'water', outer: [100, 0, 140, 0, 140, 20, 100, 20], holes: [[104, 4, 116, 4, 116, 16, 104, 16]] };
const EAST = { id: 'east', kind: 'water', outer: [136, 6, 160, 6, 160, 14, 136, 14] };
const PARK = { id: 'park', kind: 'park', outer: [0, 0, 50, 0, 50, 50, 0, 50] };

test('the bank: 0 a bank outside the shore, the water line at the shore, the floor a bank inside', () => {
  assert.equal(WC_VERSION, 1);
  assert.equal(wcProfile(-WC_LIMITS.bank), 0);
  assert.equal(wcProfile(-10), 0);
  assert.equal(wcProfile(0), WC_LIMITS.level);
  assert.equal(wcProfile(WC_LIMITS.bank), WC_LIMITS.floor);
  assert.equal(wcProfile(50), WC_LIMITS.floor);
  for (let s = -3; s < 3; s += 0.25) assert.ok(wcProfile(s + 0.25) >= wcProfile(s));
  // The floor stays far above the engine's water (y < 0) on the flat profile's
  // 50 m ground, and above its feelers' 6 m threshold.
  assert.ok(50 - WC_LIMITS.floor > 6);
});

test('a pond, its island and an overlapping pond: depths and signed distances', () => {
  const c = wcBuild([POND, EAST, PARK], { metres: true });
  assert.equal(c.stats.zones, 2, 'the park is no water');
  assert.deepEqual(c.zones.map((z) => z.id), ['pond', 'east']);
  // Deep in the water, on the shore, a bank outside it, far away.
  assert.equal(wcDepth(c, 120, 3.5), WC_LIMITS.floor);
  near(wcDepth(c, 120, 0), WC_LIMITS.level, 0.05, 'the south shore');
  near(wcSigned(c, 120, 1), 1, 0.05, '1 m in');
  near(wcSigned(c, 120, -1), -1, 0.05, '1 m out');
  assert.equal(wcDepth(c, 120, -WC_LIMITS.bank - 0.1), 0);
  assert.equal(wcDepth(c, 0, 0), 0);
  assert.equal(wcDepth(c, 1e6, -1e6), 0);
  // The island is dry, and its shore is a shore.
  assert.equal(wcDepth(c, 110, 10), 0);
  near(wcDepth(c, 104, 10), WC_LIMITS.level, 0.05, "the island's shore");
  // Where the ponds overlap the deeper wins: the pond's east shore (x 140)
  // lies inside the east pond.
  assert.equal(wcDepth(c, 140, 10), WC_LIMITS.floor);
  assert.equal(wcDepth(c, 150, 10), WC_LIMITS.floor);
  near(wcDepth(c, 150, 6), WC_LIMITS.level, 0.05, "the east pond's shore");
  // Blocks are stored only near water: every wet point's square touches one,
  // a square far away none.
  assert.equal(wcTouches(c, 118, 2, 122, 4), true);
  assert.equal(wcTouches(c, 500, 500, 550, 550), false);
  assert.equal(wcTouches(null, 0, 0, 1, 1), false);
  for (let x = 90; x <= 170; x += 3) for (let z = -10; z <= 30; z += 3) if (wcDepth(c, x, z) > 0) assert.equal(wcTouches(c, x - 1, z - 1, x + 1, z + 1), true, x + ',' + z);
  // The surfaces: each zone's box padded by the bank.
  assert.deepEqual(wcSurfaces(c)[0], { id: 'pond', x0: 100 - WC_LIMITS.bank, z0: -WC_LIMITS.bank, x1: 140 + WC_LIMITS.bank, z1: 20 + WC_LIMITS.bank });
  // Wet cells: 40 x 20 m less the island, in 2 m cells, plus the east pond's part beyond x 140.
  assert.equal(c.stats.wetCells, (20 * 10 - 6 * 6) + 10 * 4);
  // Decimetres (the pack's unit) give the same carve.
  const dm = (z) => Object.assign({}, z, { outer: z.outer.map((v) => v * 10), holes: (z.holes || []).map((h) => h.map((v) => v * 10)) });
  const c10 = wcBuild([dm(POND), dm(EAST)]);
  assert.deepEqual(c10.stats, c.stats);
  for (const [x, z] of [[120, 1], [104.5, 10], [150, 6.5], [99, 10]]) assert.equal(wcDepth(c10, x, z), wcDepth(c, x, z));
});

test('the clip box: nothing is carved outside it', () => {
  const clip = { x0: 0, z0: -10, x1: 130, z1: 30 };
  const c = wcBuild([POND, EAST], { metres: true, clip });
  assert.deepEqual(c.zones.map((z) => z.id), ['pond'], 'the east pond lies outside');
  assert.equal(wcDepth(c, 125, 10), WC_LIMITS.floor);
  assert.equal(wcDepth(c, 135, 10), 0);
  assert.equal(c.zones[0].box.x1, 130);
  assert.equal(wcBuild([], {}).box, null);
  assert.equal(wcDepth(null, 0, 0), 0);
});

test("Ingolstadt: the carve round the pack's streets, every bridge's pier over deep water", () => {
  const files = {};
  for (const f of ['manifest.json', 'network.json', 'areas.json', 'LICENSE', 'NOTICE.md']) files[f] = fs.readFileSync(path.join(REPO, 'worlds/ingolstadt-01/2026.12', f), 'utf8');
  const res = decodeWorldPack(files);
  assert.equal(res.ok, true, res.message);
  const pack = res.world;
  // The box the game clips to (source-osm.js scPackBox, WorldRoads
  // WORLD_CARVE_REACH): buildings and edges, padded by 1.5 km.
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  const take = (flat) => {
    for (let i = 0; i + 1 < flat.length; i += 2) {
      x0 = Math.min(x0, flat[i] / 10);
      x1 = Math.max(x1, flat[i] / 10);
      z0 = Math.min(z0, flat[i + 1] / 10);
      z1 = Math.max(z1, flat[i + 1] / 10);
    }
  };
  for (const b of pack.areas.buildings) take(b.outer);
  for (const e of pack.network.edges) take(e.geom);
  const R = 1500;
  const c = wcBuild(pack.areas.zones, { clip: { x0: x0 - R, z0: z0 - R, x1: x1 + R, z1: z1 + R } });
  assert.deepEqual(c.stats, { zones: 10, blocks: 535, wetCells: 324370, km2: 1.297 });
  const index = owIndex(pack);
  assert.equal(index.works.piers.length, 10);
  for (const p of index.works.piers) assert.ok(wcDepth(c, p.x, p.z) > WC_LIMITS.level, `pier at ${p.x}, ${p.z}`);
  // No building stands in carved ground (a bank may touch a quay-side wall).
  let deep = 0;
  for (const b of pack.areas.buildings) {
    let cx = 0;
    let cz = 0;
    const n = b.outer.length / 2;
    for (let i = 0; i < b.outer.length; i += 2) {
      cx += b.outer[i] / 10 / n;
      cz += b.outer[i + 1] / 10 / n;
    }
    if (wcDepth(c, cx, cz) >= WC_LIMITS.floor) deep += 1;
  }
  assert.ok(deep <= 3, `${deep} building centroids in deep water`);
});
