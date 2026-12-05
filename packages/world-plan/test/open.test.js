// Open worlds (worlds-plan.md WP20, Appendix X): the pack index, its tiles,
// the ground and street queries and the tile wish list (open/tiles.js), on
// the committed packs.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  OPEN_VERSION, OW_LIMITS, owIndex, owTile, owTileId, owTileOf, owGround, owNearest, owLocate, owLanes, owStartPose, owSnapPose, owInside,
  owWanted, owHalfWidth,
} from '../src/open/tiles.js';
import { decodeWorldPack } from '../src/pack/pack.js';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RIGHT = -1;

function loadPack(dir) {
  const files = {};
  for (const f of ['manifest.json', 'network.json', 'areas.json', 'LICENSE', 'NOTICE.md']) files[f] = fs.readFileSync(path.join(REPO, dir, f), 'utf8');
  const res = decodeWorldPack(files);
  assert.equal(res.ok, true, res.message);
  return res.world;
}

const INGOLSTADT = loadPack('worlds/ingolstadt-01/2026.12');
const TOWN = loadPack('worlds/fixture-town/2026.12');
const IX = owIndex(INGOLSTADT);
const FX = owIndex(TOWN);

// A seeded PRNG for sample points (mulberry32).
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** owGround by brute force over every street segment. */
function groundBrute(index, x, z) {
  let code = 2;
  for (const s of index.streets) {
    const p = s.pts;
    for (let j = 0; j + 3 < p.length; j += 2) {
      const dx = p[j + 2] - p[j];
      const dz = p[j + 3] - p[j + 1];
      const l2 = dx * dx + dz * dz;
      let u = l2 > 0 ? ((x - p[j]) * dx + (z - p[j + 1]) * dz) / l2 : 0;
      u = Math.max(0, Math.min(1, u));
      const d = Math.hypot(x - p[j] - u * dx, z - p[j + 1] - u * dz);
      if (d < s.hw) return 0;
      if (d < s.hw + OW_LIMITS.band) code = 1;
    }
  }
  return code;
}

test('the Ingolstadt pack indexes to pinned counts (bump OPEN_VERSION when they change)', () => {
  assert.equal(OPEN_VERSION, 1);
  assert.equal(IX.version, OPEN_VERSION);
  assert.deepEqual(IX.stats, { streets: 2800, segments: 8139, streetKm: 165.678, buildings: 5828, zones: 418, water: 10, tiles: 322, cells: 55025 });
  const again = owIndex(INGOLSTADT);
  assert.deepEqual(again.stats, IX.stats, 'a pure function of the pack');
  // Tunnels are not streets on the ground.
  const tunnels = INGOLSTADT.network.edges.filter((e) => e.tunnel === true).length;
  assert.equal(IX.streets.length, INGOLSTADT.network.edges.filter((e) => Array.isArray(e.geom) && e.geom.length >= 4).length - tunnels);
  for (const s of IX.streets) assert.equal(s.hw, owHalfWidth(INGOLSTADT.network.edges.find((e) => e.id === s.id)));
  // The town: the pack's data box inset by OW_LIMITS.inset.
  assert.equal(IX.town.x1 - IX.town.x0, IX.data.x1 - IX.data.x0 - 2 * OW_LIMITS.inset);
  assert.equal(owInside(IX, 0, 0), true);
  assert.equal(owInside(IX, IX.data.x0 + 10, 0), false);
});

test('tile ids round-trip, negative tiles included', () => {
  for (const [ix, iz] of [[0, 0], [-1, -2], [5, -6], [-12, 11], [511, -512]]) {
    assert.deepEqual(owTileOf(owTileId(ix, iz)), { ix, iz });
  }
  assert.notEqual(owTileId(0, 1), owTileId(1, 0));
});

for (const [name, index] of [['Ingolstadt', IX], ['the fixture town', FX]]) {
  test(`every building and street segment of ${name} is in exactly one tile`, () => {
    const T = OW_LIMITS.tile;
    const seen = new Map();
    const runs = new Map();
    for (const [id, rec] of index.tiles) {
      const { ix, iz } = owTileOf(id);
      for (const bi of rec.buildings) {
        assert.equal(seen.has(bi), false, 'building ' + bi + ' twice');
        seen.set(bi, id);
        const b = index.buildings[bi];
        assert.deepEqual([Math.floor(b.cx / T), Math.floor(b.cz / T)], [ix, iz], 'by its centroid');
      }
      for (const run of rec.runs) {
        if (!runs.has(run.s)) runs.set(run.s, []);
        runs.get(run.s).push(run);
        const rs = index.streets[run.s].rs;
        for (let j = run.a; j < run.b; j++) {
          const mx = (rs[2 * j] + rs[2 * j + 2]) / 2;
          const mz = (rs[2 * j + 1] + rs[2 * j + 3]) / 2;
          assert.deepEqual([Math.floor(mx / T), Math.floor(mz / T)], [ix, iz], 'by its segment midpoints');
        }
      }
    }
    assert.equal(seen.size, index.buildings.length);
    for (const s of index.streets) {
      const list = (runs.get(s.i) || []).slice().sort((p, q) => p.a - q.a);
      assert.equal(list.length > 0, true, s.id);
      assert.equal(list[0].a, 0, s.id);
      for (let k = 1; k < list.length; k++) assert.equal(list[k].a, list[k - 1].b, s.id + ': runs meet, never overlap');
      assert.equal(list[list.length - 1].b, (s.rs.length >> 1) - 1, s.id);
    }
  });
}

test('street pieces of neighbouring tiles meet edge to edge', () => {
  const tiles = new Map();
  const tileOf = (id) => {
    if (!tiles.has(id)) {
      const t = owTileOf(id);
      tiles.set(id, owTile(IX, t.ix, t.iz));
    }
    return tiles.get(id);
  };
  let seams = 0;
  for (const [id, rec] of IX.tiles) {
    const tile = tileOf(id);
    assert.equal(tile.streets.length, rec.runs.length);
    for (let r = 0; r < rec.runs.length; r++) {
      const run = rec.runs[r];
      const piece = tile.streets[r].pieces[0];
      assert.equal(piece.left.length / 3, run.b - run.a + 1, 'one cross-section per point');
      // The next run of the same street, in whichever tile it is.
      for (const [id2, rec2] of IX.tiles) {
        const r2 = rec2.runs.findIndex((q) => q.s === run.s && q.a === run.b);
        if (r2 < 0) continue;
        const next = tileOf(id2).streets[r2].pieces[0];
        const n = piece.left.length;
        for (const side of ['left', 'right']) {
          for (let c = 0; c < 3; c++) assert.ok(Math.abs(piece[side][n - 3 + c] - next[side][c]) < 1e-9, run.s + ' ' + side);
        }
        seams += 1;
      }
    }
  }
  assert.equal(seams > 500, true, 'the town has many tile crossings: ' + seams);
  // Classes lift the more important street on top.
  const t = tileOf(owTileId(0, 0));
  const lifts = new Set(t.streets.map((s) => s.lift));
  assert.equal(lifts.size > 1, true);
  for (const s of t.streets) assert.ok(s.lift >= 0 && s.lift < 0.1);
});

test('the ground under the wheels: the grid agrees with every segment checked by brute force', () => {
  const R = rng(2026);
  const b = IX.box;
  let counts = [0, 0, 0];
  for (let i = 0; i < 1500; i++) {
    const x = b.x0 + R() * (b.x1 - b.x0);
    const z = b.z0 + R() * (b.z1 - b.z0);
    const g = owGround(IX, x, z);
    assert.equal(g, groundBrute(IX, x, z), x + ',' + z);
    counts[g] += 1;
  }
  // Points close to streets: on a centre line, near an edge, just beyond.
  for (let i = 0; i < 600; i++) {
    const s = IX.streets[Math.floor(R() * IX.streets.length)];
    const j = 2 * Math.floor(R() * ((s.pts.length >> 1) - 1));
    const u = R();
    const dx = s.pts[j + 2] - s.pts[j];
    const dz = s.pts[j + 3] - s.pts[j + 1];
    const l = Math.hypot(dx, dz) || 1;
    const off = [0, s.hw - 0.05, s.hw + 0.2, s.hw + 0.6][i % 4] * (R() < 0.5 ? -1 : 1);
    const x = s.pts[j] + u * dx - (dz / l) * off;
    const z = s.pts[j + 1] + u * dz + (dx / l) * off;
    const g = owGround(IX, x, z);
    assert.equal(g, groundBrute(IX, x, z), s.id + ' ' + off);
    if (i % 4 === 0) assert.equal(g, 0, 'a centre line is carriageway');
    counts[g] += 1;
  }
  assert.ok(counts.every((c) => c > 50), JSON.stringify(counts));
  assert.equal(owGround(IX, -25000, 0), 2, 'the dummy road is far from every street');
});

test('the start pose is in the right-hand lane of a routable main street', () => {
  const p = owStartPose(IX, RIGHT);
  assert.equal(p.street, 'e816133986_0');
  assert.equal(owGround(IX, p.x, p.z), 0);
  const l = owLocate(IX, p.x, p.z, p.h, RIGHT);
  assert.equal(l.edge, p.street);
  assert.equal(['primary', 'secondary', 'tertiary'].includes(l.cls), true);
  assert.equal(IX.streets[l.street].routable, true);
  assert.equal(l.wrongWay, false);
  assert.equal(l.lane, 1);
  assert.ok(Math.abs(l.laneOffset) < 1e-6, 'on the lane centre');
  assert.ok(l.lateral > 0, 'right of the centre line in right-hand traffic');
  // Left-hand traffic puts it on the other side of the same street.
  const q = owStartPose(IX, 1);
  assert.equal(q.street, p.street);
  assert.ok(owLocate(IX, q.x, q.z, q.h, 1).lateral < 0);
});

test('Reset snaps the car into a legal lane of the nearest street, facing along it', () => {
  const R = rng(7);
  let checked = 0;
  for (let i = 0; i < 300; i++) {
    const x = IX.town.x0 + R() * (IX.town.x1 - IX.town.x0);
    const z = IX.town.z0 + R() * (IX.town.z1 - IX.town.z0);
    const h = (R() - 0.5) * 2 * Math.PI;
    const p = owSnapPose(IX, x, z, h, RIGHT);
    assert.ok(p && isFinite(p.x) && isFinite(p.z) && isFinite(p.h));
    const n = owNearest(IX, x, z, 25) || owNearest(IX, x, z, 100) || owNearest(IX, x, z, 400);
    assert.equal(p.street, n.s.id, 'the nearest street');
    const l = owLocate(IX, p.x, p.z, p.h, RIGHT, n.s.i);
    if (l.edge !== p.street) continue; // a wider street overlaps this one here
    assert.equal(l.wrongWay, false, p.street);
    assert.equal(l.lane, 1);
    checked += 1;
  }
  assert.ok(checked > 250, 'checked ' + checked);
});

test('lanes of a street: the outer lane on the traffic side, one-ways across the carriageway', () => {
  const two = { lanesF: 1, lanesB: 1, hw: 3 };
  assert.deepEqual(owLanes(two, 1, RIGHT), { mine: 1, total: 2, width: 3, centres: [1.5] });
  assert.deepEqual(owLanes(two, -1, 1), { mine: 1, total: 2, width: 3, centres: [-1.5] });
  const four = owLanes({ lanesF: 2, lanesB: 2, hw: 6 }, 1, RIGHT);
  assert.deepEqual(four.centres, [4.5, 1.5]);
  const oneway = owLanes({ lanesF: 1, lanesB: 0, hw: 1.5 }, 1, RIGHT);
  assert.deepEqual(oneway.centres, [0], 'a one-lane one-way is driven on its centre');
});

test('the tiles the car wants: its neighbourhood, more ahead, nearest ahead first', () => {
  const T = OW_LIMITS.tile;
  const x = 0.5 * T + 10;
  const z = -0.5 * T;
  const east = owWanted(IX, x, z, Math.PI / 2, 10, 2);
  const keys = east.map((t) => t.key);
  assert.deepEqual(keys, keys.slice().sort((a, b) => a - b), 'best first');
  const ids = new Set(east.map((t) => t.id));
  const tr = IX.tileRange;
  for (let a = -2; a <= 2; a++) {
    for (let b = -2; b <= 2; b++) {
      const ix = Math.floor(x / T) + a;
      const iz = Math.floor(z / T) + b;
      if (ix < tr.ix0 || ix > tr.ix1 || iz < tr.iz0 || iz > tr.iz1) continue;
      assert.equal(ids.has(owTileId(ix, iz)), true, 'ring 2: ' + ix + ',' + iz);
    }
  }
  // Ring 3 only ahead (east, +x).
  const far = east.filter((t) => Math.max(Math.abs(t.ix - Math.floor(x / T)), Math.abs(t.iz - Math.floor(z / T))) === 3);
  assert.ok(far.length > 0);
  for (const t of far) {
    const mx = (t.ix + 0.5) * T - x;
    const mz = (t.iz + 0.5) * T - z;
    assert.ok(mx >= 0.5 * Math.hypot(mx, mz), 'within 60 degrees of the heading: ' + t.ix + ',' + t.iz);
  }
  assert.equal(far.some((t) => t.ix - Math.floor(x / T) === -3), false);
  // The tile ahead comes before the tile behind.
  const at = (ix, iz) => east.findIndex((t) => t.id === owTileId(ix, iz));
  assert.ok(at(Math.floor(x / T) + 1, Math.floor(z / T)) < at(Math.floor(x / T) - 1, Math.floor(z / T)));
  const west = owWanted(IX, x, z, -Math.PI / 2, 10, 2);
  assert.ok(west.findIndex((t) => t.id === owTileId(Math.floor(x / T) - 1, Math.floor(z / T))) < west.findIndex((t) => t.id === owTileId(Math.floor(x / T) + 1, Math.floor(z / T))));
  // Outside the pack's tiles: nothing.
  assert.deepEqual(owWanted(IX, -25000, 0, 0, 10, 2), []);
});

test("a tile's content: buildings planned like the map scenery's, the river among its zones", () => {
  // The Konrad-Adenauer-Brücke crosses the Danube in tile (1, 2).
  const t = owTile(IX, 1, 2);
  assert.deepEqual([t.x0, t.z0, t.x1, t.z1], [250, 500, 500, 750]);
  const water = t.zones.filter((z) => z.kind === 'water').map((z) => z.id);
  assert.equal(water.includes('r2535285'), true, 'the Danube');
  const bridge = t.streets.find((s) => IX.streets[s.street].name === 'Konrad-Adenauer-Brücke');
  assert.ok(bridge, 'the bridge is a street of the tile');
  assert.equal(IX.streets[bridge.street].bridge, true);
  for (const b of t.buildings) {
    assert.ok(b.tris.length > 0 && b.tris.length % 6 === 0, b.id);
    assert.ok(b.form && b.form.height > 0, b.id);
  }
  assert.deepEqual(owTile(IX, 1, 2), t, 'a pure function of the index');
  // A tile the pack does not reach is empty.
  const empty = owTile(IX, 100, 100);
  assert.deepEqual([empty.streets.length, empty.buildings.length, empty.zones.length], [0, 0, 0]);
});
