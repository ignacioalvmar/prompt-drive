// Open worlds (worlds-plan.md WP20-WP23 and WP26, Appendices X-AA and AE): the pack index (whole or regional),
// its tiles, junction pads, sidewalks, walls, water and bridges, the ground and street
// queries and the tile wish list (open/tiles.js), on the committed packs and
// on small synthetic networks.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  OPEN_VERSION, OW_LIMITS, OW_EDGE_WALL, OW_WATER_WALL, OW_THIN_WALL, owWall, owIndex, owTile, owTileId, owTileOf, owGround, owNearest, owLocate, owLanes, owStartPose, owSnapPose, owInside,
  owWanted, owHalfWidth, owDividerRatio, owPrepTile, OW_REGION,
} from '../src/open/tiles.js';
import { decodeWorldPack } from '../src/pack/pack.js';
import { mkArrays, mkWaterWorksArrays } from '../src/mapkit/mesh.js';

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

// Ingolstadt's index counts (bump OPEN_VERSION when they change).
const STATS_PIN = {
  streets: 2819, segments: 8174, streetKm: 166.136, buildings: 5828, zones: 418, water: 10, tiles: 322, cells: 55085,
  pads: 1580, joins: 101, corners: { arc: 3145, sharp: 203, reflex: 122, chord: 1345, fork: 59 },
  walks: 3659, walkKinds: { street: 2218, arc: 927, chord: 467, reflex: 47 }, walkKm: 153.724,
  solid: 5742, open: { kind: 36, street: 50 },
  waterWorks: { spans: 4, spanM: 386, wetM: 370, rails: 6, decks: 4, piers: 10, portals: 37, quayKm: 15.114 },
};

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

/** Distance from (x, z) to segment j of flat polyline p. */
function segDist(p, j, x, z) {
  const dx = p[j + 2] - p[j];
  const dz = p[j + 3] - p[j + 1];
  const l2 = dx * dx + dz * dz;
  let u = l2 > 0 ? ((x - p[j]) * dx + (z - p[j + 1]) * dz) / l2 : 0;
  u = Math.max(0, Math.min(1, u));
  return Math.hypot(x - p[j] - u * dx, z - p[j + 1] - u * dz);
}

/** Even-odd point in polygon. */
function inPoly(loop, x, z) {
  let inside = false;
  const n = loop.length >> 1;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, zi, xj, zj] = [loop[2 * i], loop[2 * i + 1], loop[2 * j], loop[2 * j + 1]];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** owGround by brute force over every street segment, pad and sidewalk. */
function groundBrute(index, x, z) {
  let code = 2;
  for (const s of index.streets) {
    for (let j = 0; j + 3 < s.pts.length; j += 2) {
      const d = segDist(s.pts, j, x, z);
      if (d < s.hw) return 0;
      if (d < s.hw + OW_LIMITS.band) code = 1;
    }
  }
  for (const pad of index.pads) if (inPoly(pad.loop, x, z)) return 0;
  for (const w of index.walks) {
    for (let j = 0; j + 3 < w.centre.length; j += 2) if (segDist(w.centre, j, x, z) < OW_LIMITS.walk / 2) return 3;
  }
  return code;
}

/** A synthetic pack: edges { geom (m), from, to, ... } and building squares { x, z, r, kind }. */
function synthWorld(edges, buildings) {
  const network = {
    edges: edges.map((e, i) => ({
      id: 's' + i, cls: 'residential', lanesF: 1, lanesB: 1, laneW: 30, oneway: false, routable: true, ...e,
      geom: e.geom.map((v) => Math.round(v * 10)),
    })),
  };
  const areas = {
    buildings: (buildings || []).map((b, i) => ({
      id: 'b' + i, kind: b.kind || 'house', tri: [],
      outer: [b.x - b.r, b.z - b.r, b.x + b.r, b.z - b.r, b.x + b.r, b.z + b.r, b.x - b.r, b.z + b.r].map((v) => Math.round(v * 10)),
    })),
    zones: [],
  };
  return { network, areas };
}

// A cross of four residential streets (half-width 3 m) at the origin, with
// houses in its four quadrants, and the same cross bare.
const ARMS = [[100, 0], [0, 100], [-100, 0], [0, -100]];
const CROSS_EDGES = ARMS.map(([x, z], i) => ({ geom: [0, 0, x, z], from: 1, to: 10 + i }));
const HOUSES = [[25, 25], [-25, 25], [-25, -25], [25, -25]].map(([x, z]) => ({ x, z, r: 5 }));
const CROSS = owIndex(synthWorld(CROSS_EDGES, HOUSES));
const BARE = owIndex(synthWorld(CROSS_EDGES));

test('the Ingolstadt pack indexes to pinned counts (bump OPEN_VERSION when they change)', () => {
  assert.equal(OPEN_VERSION, 4);
  assert.equal(IX.version, OPEN_VERSION);
  assert.deepEqual(IX.stats, STATS_PIN);
  const again = owIndex(INGOLSTADT);
  assert.deepEqual(again.stats, IX.stats, 'a pure function of the pack');
  // Every edge is a street, tunnels included (WP23: the car drives through).
  assert.equal(IX.streets.length, INGOLSTADT.network.edges.filter((e) => Array.isArray(e.geom) && e.geom.length >= 4).length);
  assert.equal(IX.streets.filter((st) => st.tunnel).length, INGOLSTADT.network.edges.filter((e) => e.tunnel === true).length);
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
      if (!s.rs) {
        // A street shorter than its two pads' setbacks: paved by them alone.
        assert.ok(s.padStart && s.padEnd && s.padStart.cut + s.padEnd.cut > s.length - 0.05, s.id);
        assert.equal(list.length, 0, s.id);
        continue;
      }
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
    assert.equal(tile.streets.filter((s) => s.street >= 0).length, rec.runs.length);
    assert.equal(tile.streets.filter((s) => s.cls === 'pad').length, rec.pads.length ? 1 : 0);
    assert.equal(tile.streets.filter((s) => s.cls === 'walk').length, rec.walks.length ? 1 : 0);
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
  const lifts = new Set(t.streets.filter((s) => s.street >= 0).map((s) => s.lift));
  assert.equal(lifts.size > 1, true);
  for (const s of t.streets) assert.ok(s.lift >= 0 && s.lift <= OW_LIMITS.padLift);
  // Junction pads lie above every ribbon.
  for (const s of t.streets) if (s.street >= 0) assert.ok(s.lift < OW_LIMITS.padLift);
});

test('the ground under the wheels: the grid agrees with every segment checked by brute force', () => {
  const R = rng(2026);
  const b = IX.box;
  let counts = [0, 0, 0, 0];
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
  // Points near sidewalks and in pads.
  for (let i = 0; i < 400; i++) {
    const w = IX.walks[Math.floor(R() * IX.walks.length)];
    const j = 2 * Math.floor(R() * ((w.centre.length >> 1) - 1));
    const u = R();
    const x = w.centre[j] + u * (w.centre[j + 2] - w.centre[j]) + (R() - 0.5) * 3;
    const z = w.centre[j + 1] + u * (w.centre[j + 3] - w.centre[j + 1]) + (R() - 0.5) * 3;
    const g = owGround(IX, x, z);
    assert.equal(g, groundBrute(IX, x, z), w.i + ' ' + x + ',' + z);
    counts[g] += 1;
  }
  for (let i = 0; i < 300; i++) {
    const pad = IX.pads[Math.floor(R() * IX.pads.length)];
    const x = pad.x + (R() - 0.5) * 30;
    const z = pad.z + (R() - 0.5) * 30;
    assert.equal(owGround(IX, x, z), groundBrute(IX, x, z), pad.v + ' ' + x + ',' + z);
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

test('a cross of four streets: one pad, a 6 m kerb return in every corner, ribbons from its edge', () => {
  for (const index of [CROSS, BARE]) {
    assert.equal(index.pads.length, 1);
    const pad = index.pads[0];
    assert.deepEqual(pad.corners.map((c) => c.kind), ['arc', 'arc', 'arc', 'arc']);
    for (const c of pad.corners) assert.ok(Math.abs(c.arc.R - OW_LIMITS.returnR) < 1e-9);
    // Each street reaches the corner's tangent point: 3 m (the other street's
    // half-width) and the 6 m radius.
    for (const e of pad.ends) assert.ok(Math.abs(e.set - 9) < 1e-6, e.s.id + ' ' + e.set);
    // The east street's ribbon starts on the pad's cross-section at x = 9.
    const t = owTile(index, 0, 0);
    const east = t.streets.find((s) => s.street === 0);
    const p = east.pieces[0];
    assert.deepEqual([p.left[0], p.left[1], p.right[0], p.right[1]].map((v) => Math.round(v * 1e6) / 1e6), [9, -3, 9, 3]);
    assert.ok(Math.abs(p.left[2] - 9) < 1e-9, 'v runs on from the street start');
    // The pad: a fan from the vertex, plain, above the ribbons.
    const padRec = t.streets.find((s) => s.cls === 'pad');
    assert.equal(padRec.pieces.length, 1);
    assert.equal(padRec.pieces[0].corner, true);
    assert.equal(padRec.marked, false);
    assert.equal(padRec.lift, OW_LIMITS.padLift);
    // In the rounded corner but off both carriageways: the pad.
    assert.equal(owGround(index, 4, 4), 0);
    assert.equal(owGround(index, -4, -4), 0);
    assert.equal(owGround(index, 0, 0), 0);
  }
  assert.equal(owGround(BARE, 6.5, 6.5), 2, 'inside the return: ground');
});

test('sidewalks: beside streets near houses, round the kerb returns, a kerb above the ground', () => {
  assert.equal(BARE.walks.length, 0, 'no houses, no sidewalks');
  const kinds = {};
  for (const w of CROSS.walks) kinds[w.kind] = (kinds[w.kind] || 0) + 1;
  assert.deepEqual(kinds, { street: 8, arc: 4 });
  // Beside a street: its edge (3 m) out to 5 m.
  assert.equal(owGround(CROSS, 30, 4), 3);
  assert.equal(owGround(CROSS, 30, -4.9), 3);
  assert.equal(owGround(CROSS, 30, 3.2), 3, 'the sidewalk covers the verge band');
  assert.equal(owGround(CROSS, 30, 5.5), 2);
  // Round the corner: between the 6 m return and 4 m from its centre.
  const o = 9 - 5 / Math.SQRT2;
  assert.equal(owGround(CROSS, o, o), 3);
  // The street's walk ends where the kerb return begins (along 9 m).
  const sw = CROSS.walks.find((w) => w.kind === 'street' && w.street === 0 && w.side === 1);
  assert.ok(Math.abs(sw.left[0] - 9) < 1e-6 && Math.abs(sw.left[1] - 3) < 1e-6, sw.left.slice(0, 2).join(','));
  // In the tile: one walk record with the kerb height.
  let n = 0;
  for (const [ix, iz] of [[0, 0], [-1, 0], [-1, -1], [0, -1]]) {
    const walks = owTile(CROSS, ix, iz).streets.find((s) => s.cls === 'walk');
    assert.equal(walks.kerb, OW_LIMITS.kerb);
    for (const w of walks.walks) assert.equal(w.left.length, w.right.length);
    n += walks.walks.length;
  }
  assert.equal(n, 12, 'each quadrant: two sidewalks and a return');
});

test('a T junction: kerb returns into the side street, a straight sidewalk across from its mouth', () => {
  const edges = [
    { geom: [-100, 0, 0, 0], from: 2, to: 1 },
    { geom: [0, 0, 100, 0], from: 1, to: 3 },
    { geom: [0, 0, 0, 100], from: 1, to: 4 },
  ];
  const houses = [[25, 25], [-25, 25], [0, -25]].map(([x, z]) => ({ x, z, r: 5 }));
  const index = owIndex(synthWorld(edges, houses));
  assert.equal(index.pads.length, 1);
  const kinds = index.pads[0].corners.map((c) => c.kind).sort();
  assert.deepEqual(kinds, ['arc', 'arc', 'chord']);
  const straight = index.pads[0].corners.find((c) => c.kind === 'chord');
  assert.equal(straight.straight, true);
  const wk = {};
  for (const w of index.walks) wk[w.kind] = (wk[w.kind] || 0) + 1;
  assert.deepEqual(wk, { street: 6, arc: 2, chord: 1 });
  // The far side of the main street is paved on across from the mouth.
  assert.equal(owGround(index, 0, -4), 3);
  assert.equal(owGround(index, 0, 4.5), 0, 'the mouth is the pad');
});

test('two streets running on straight at one width share no pad', () => {
  const edges = [
    { geom: [-100, 0, 0, 0], from: 2, to: 1 },
    { geom: [0, 0, 100, 10], from: 1, to: 3 },
  ];
  const index = owIndex(synthWorld(edges));
  assert.equal(index.pads.length, 0);
  assert.equal(index.stats.joins, 1);
  assert.equal(index.streets[0].cum[0], 0, 'untrimmed');
  assert.ok(Math.abs(index.streets[0].cum[index.streets[0].cum.length - 1] - 100) < 1e-9);
  // A bend sharper than 20 degrees gets one: a kerb return inside, the
  // outside of the bend squared off.
  const bend = owIndex(synthWorld([{ geom: [-100, 0, 0, 0], from: 2, to: 1 }, { geom: [0, 0, 70, 70], from: 1, to: 3 }]));
  assert.equal(bend.pads.length, 1);
  assert.deepEqual(bend.pads[0].corners.map((c) => c.kind).sort(), ['arc', 'reflex']);
});

test('lane markings by OSM lanes: the divider ratio the road shader reads', () => {
  assert.equal(owDividerRatio({ lanesF: 1, lanesB: 1 }), 0);
  assert.equal(owDividerRatio({ lanesF: 2, lanesB: 1 }), -1 / 3);
  assert.equal(owDividerRatio({ lanesF: 1, lanesB: 3 }), 0.5);
  assert.equal(owDividerRatio({ lanesF: 2, lanesB: 0 }), -1);
  assert.equal(owDividerRatio({ lanesF: 0, lanesB: 2 }), -1);
  // The shader puts total * (1 + dratio) / 2 lanes on the oncoming side.
  for (const [f, b] of [[1, 1], [2, 1], [1, 2], [3, 2]]) {
    const total = f + b;
    assert.ok(Math.abs((total * (1 + owDividerRatio({ lanesF: f, lanesB: b }))) / 2 - b) < 1e-9, f + '/' + b);
  }
  // Every street of a marked class is marked, asymmetric ones included.
  let asym = 0;
  for (const [id] of IX.tiles) {
    const { ix, iz } = owTileOf(id);
    for (const st of owTile(IX, ix, iz).streets) {
      if (st.street < 0) continue;
      const s = IX.streets[st.street];
      assert.equal(st.marked, s.marked);
      assert.equal(st.dratio, owDividerRatio(s));
      if (st.marked && st.dratio !== 0 && st.dratio !== -1) asym += 1;
    }
  }
  assert.ok(asym > 20, 'asymmetric marked streets: ' + asym);
});

test("Ingolstadt's junctions: a pad at every junction, outlines simple, ribbons ending on them", () => {
  const degree = new Map();
  for (const s of IX.streets) for (const v of [s.from, s.to]) degree.set(v, (degree.get(v) || 0) + 1);
  const padded = new Set(IX.pads.map((p) => p.v));
  for (const [v, d] of degree) if (d >= 3) assert.ok(padded.has(v), 'vertex ' + v);
  const cross = (a, b, c, d) => {
    const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
  };
  let simple = 0;
  for (const pad of IX.pads) {
    const m = pad.loop.length >> 1;
    const P = [];
    for (let k = 0; k < m; k++) P.push([pad.loop[2 * k], pad.loop[2 * k + 1]]);
    let x = false;
    for (let i = 0; i < m && !x; i++) {
      for (let j = i + 2; j < m; j++) {
        if (i === 0 && j === m - 1) continue;
        if (cross(P[i], P[(i + 1) % m], P[j], P[(j + 1) % m])) {
          x = true;
          break;
        }
      }
    }
    if (!x) simple += 1;
    // Within the pads' reach of its vertex, which is paved.
    for (let k = 0; k < m; k++) assert.ok(Math.hypot(P[k][0] - pad.x, P[k][1] - pad.z) < OW_LIMITS.padMax + 10, String(pad.v));
    assert.equal(owGround(IX, pad.x, pad.z), 0);
    for (const e of pad.ends) {
      assert.ok(e.set >= Math.min(OW_LIMITS.padMin, e.smax) - 1e-9 && e.set <= OW_LIMITS.padMax + 1e-9);
      assert.equal(e.atStart ? e.s.padStart : e.s.padEnd, e);
    }
  }
  assert.ok(simple / IX.pads.length > 0.97, simple + ' of ' + IX.pads.length);
  // A trimmed ribbon starts by its pad's cross-section (where the fit has
  // settled, on it), its v at the cut; owTile joins the two.
  let near = 0;
  let ends = 0;
  for (const s of IX.streets) {
    if (!s.rs || !s.padStart) continue;
    const d = Math.hypot(s.rs[0] - (s.padStart.ax + s.padStart.bx) / 2, s.rs[1] - (s.padStart.az + s.padStart.bz) / 2);
    assert.ok(d < 2.5, s.id + ' ' + d);
    if (d < 0.25) near += 1;
    ends += 1;
    assert.ok(Math.abs(s.cum[0] - s.padStart.cut) < 1e-9);
  }
  assert.ok(near / ends > 0.98, near + ' of ' + ends);
});

test('walls: a building\'s signed distance and outward normal, the town edge from inside and out', () => {
  // One square house (10 m) at (25, 25) beside the cross; the town is the
  // streets' box (±100 m) inset by OW_LIMITS.inset, which leaves none: use a
  // wider cross.
  const arms = [[1000, 0], [0, 1000], [-1000, 0], [0, -1000]];
  const ix = owIndex(synthWorld(arms.map(([x, z], i) => ({ geom: [0, 0, x, z], from: 1, to: 10 + i })), [{ x: 25, z: 25, r: 5 }, { x: -25, z: 25, r: 5, kind: 'roof' }]));
  assert.deepEqual(ix.stats.open, { kind: 1, street: 0 });
  assert.equal(ix.stats.solid, 1);
  // Outside its east face, 2 m off: d 2, normal east.
  let w = owWall(ix, 32, 25);
  assert.equal(w.id, 1);
  assert.ok(Math.abs(w.d - 2) < 1e-9);
  assert.ok(Math.abs(w.nx - 1) < 1e-9 && Math.abs(w.nz) < 1e-9);
  // Inside, 1 m in from the south face: d -1, normal still out (south).
  w = owWall(ix, 25, 21);
  assert.ok(Math.abs(w.d + 1) < 1e-9);
  assert.ok(Math.abs(w.nx) < 1e-9 && Math.abs(w.nz + 1) < 1e-9);
  // Off a corner: the normal points from the corner to the point.
  w = owWall(ix, 32, 32);
  assert.ok(Math.abs(w.d - Math.SQRT2 * 2) < 1e-9);
  assert.ok(Math.abs(w.nx - Math.SQRT1_2) < 1e-9 && Math.abs(w.nz - Math.SQRT1_2) < 1e-9);
  // On the face: the face's outward normal.
  w = owWall(ix, 30, 26);
  assert.ok(Math.abs(w.d) < 1e-9 && Math.abs(w.nx - 1) < 1e-9);
  // Beyond the reach: nothing; a roof is no wall.
  assert.equal(owWall(ix, 25 + 5 + OW_LIMITS.wallReach + 0.1, 25), null);
  assert.equal(owWall(ix, -25, 25), null);
  // The town edge: + inside, normal inward; - outside, normal back in.
  const t = ix.town;
  w = owWall(ix, t.x1 - 1, 0);
  assert.equal(w.id, OW_EDGE_WALL);
  assert.ok(Math.abs(w.d - 1) < 1e-9 && w.nx === -1 && w.nz === 0);
  w = owWall(ix, 0, t.z0 - 3);
  assert.ok(Math.abs(w.d + 3) < 1e-9 && Math.abs(w.nz - 1) < 1e-9);
  assert.equal(owWall(ix, 0, 0), null);
});

test('walls of Ingolstadt: buildings a street runs through stay open, no carriageway runs deep into a solid one', () => {
  const L = OW_LIMITS;
  const kinds = new Set(['roof', 'carport']);
  let byKind = 0;
  for (const b of IX.buildings) {
    if (kinds.has(b.src.kind)) {
      assert.equal(b.solid, false);
      assert.equal(b.open, 'kind');
      byKind += 1;
    } else assert.equal(b.solid, b.open !== 'street');
  }
  assert.equal(byKind, STATS_PIN.open.kind);
  // Every carriageway sample (centre and either side) in a solid building
  // lies within openDepth of its wall: owWall says so.
  let inside = 0;
  for (const st of IX.streets) {
    const p = st.pts;
    for (let j = 0; j + 3 < p.length; j += 2) {
      const len = Math.hypot(p[j + 2] - p[j], p[j + 3] - p[j + 1]);
      if (!(len > 0)) continue;
      const tx = (p[j + 2] - p[j]) / len;
      const tz = (p[j + 3] - p[j + 1]) / len;
      for (let d = 0; d <= len; d += 2) {
        for (const side of [-1, 0, 1]) {
          const x = p[j] + tx * d - tz * st.hw * L.wallSide * side;
          const z = p[j + 1] + tz * d + tx * st.hw * L.wallSide * side;
          const w = owWall(IX, x, z);
          if (!w || w.building < 0 || w.d >= 0) continue;
          inside += 1;
          assert.ok(w.d >= -L.openDepth - 1e-9, st.id + ' ' + w.d);
        }
      }
    }
  }
  // Shallow overlaps (OSM widths and footprints disagree by up to a metre):
  // 727 samples of 2 m, mostly at the carriageway's sides.
  assert.ok(inside < 800, inside + ' shallow samples');
  // Each open-by-street building has a carriageway sample deeper than openDepth.
  const open = IX.buildings.filter((b) => b.open === 'street');
  assert.equal(open.length, STATS_PIN.open.street);
});

test('the town edge: a barrier all round the town, just outside it, each side in one tile per stretch', () => {
  const T = OW_LIMITS.tile;
  const t = IX.town;
  const w = OW_LIMITS.edgeWidth;
  let length = 0;
  let pieces = 0;
  for (let ix = Math.floor((t.x0 - w) / T) - 1; ix <= Math.floor((t.x1 + w) / T) + 1; ix++) {
    for (let iz = Math.floor((t.z0 - w) / T) - 1; iz <= Math.floor((t.z1 + w) / T) + 1; iz++) {
      const tile = owTile(IX, ix, iz);
      const e = tile.streets.find((st) => st.cls === 'edge');
      if (!e) continue;
      assert.equal(e.kerb, OW_LIMITS.edgeHeight);
      for (const wk of e.walks) {
        pieces += 1;
        const l = wk.left;
        const r = wk.right;
        for (let k = 0; k < l.length; k += 3) {
          // The inner edge on the box, the outer edge edgeWidth outside it.
          const onX = Math.abs(l[k] - t.x0) < 1e-6 || Math.abs(l[k] - t.x1) < 1e-6;
          const onZ = Math.abs(l[k + 1] - t.z0) < 1e-6 || Math.abs(l[k + 1] - t.z1) < 1e-6;
          assert.ok(onX || onZ);
          assert.ok(Math.abs(Math.hypot(r[k] - l[k], r[k + 1] - l[k + 1]) - w) < 1e-6);
          assert.equal(owInside(IX, r[k] + (r[k] - l[k]) * 0.01, r[k + 1] + (r[k + 1] - l[k + 1]) * 0.01), false);
          assert.ok(l[k] >= tile.x0 - 1e-6 && l[k] <= tile.x1 + 1e-6 && l[k + 1] >= tile.z0 - 1e-6 && l[k + 1] <= tile.z1 + 1e-6);
        }
        length += Math.hypot(l[l.length - 3] - l[0], l[l.length - 2] - l[1]);
      }
    }
  }
  const perimeter = 2 * (t.x1 - t.x0) + 2 * (t.z1 - t.z0) + 8 * w;
  assert.ok(Math.abs(length - perimeter) < 1e-6, length + ' vs ' + perimeter);
  assert.ok(pieces >= 4);
});

// WP23: a wide cross (the town is its box less OW_LIMITS.inset) whose east arm
// is a bridge over a pond (x 200 to 260, z -40 to 40), and whose south arm
// runs through a tunnel from z -300 to -330.
const POND = { x0: 200, x1: 260, z0: -40, z1: 40 };
function wetWorld() {
  const edges = [
    { geom: [0, 0, 1000, 0], from: 1, to: 10, bridge: true },
    { geom: [0, 0, 0, 1000], from: 1, to: 11 },
    { geom: [0, 0, -1000, 0], from: 1, to: 12 },
    { geom: [0, 0, 0, -300], from: 1, to: 13 },
    { geom: [0, -300, 0, -330], from: 13, to: 14, tunnel: true },
    { geom: [0, -330, 0, -1000], from: 14, to: 15 },
  ];
  const w = synthWorld(edges);
  const p = POND;
  w.areas.zones = [{ id: 'pond', kind: 'water', outer: [p.x0, p.z0, p.x1, p.z0, p.x1, p.z1, p.x0, p.z1].map((v) => v * 10), holes: [] }];
  return w;
}
const WET = owIndex(wetWorld());

test('water works: a span over the pond with railings, a deck and piers; portals at the tunnel', () => {
  const east = WET.streets.find((st) => st.bridge);
  assert.deepEqual(WET.stats.waterWorks, { spans: 1, spanM: 63, wetM: 59, rails: 2, decks: 1, piers: 1, portals: 2, quayKm: 0.28 });
  const sp = WET.works.spans[0];
  assert.equal(sp.s, east.i);
  // Over the water from its west shore to its east, on spanRun either side.
  assert.ok(Math.abs(sp.wa - POND.x0) <= 1 && Math.abs(sp.wb - POND.x1) <= 1, sp.wa + ' ' + sp.wb);
  assert.ok(Math.abs(sp.a - (sp.wa - OW_LIMITS.spanRun)) < 1e-9 && Math.abs(sp.b - (sp.wb + OW_LIMITS.spanRun)) < 1e-9);
  // Piers over the water only, centred, pierFill of the carriageway across.
  for (const p of WET.works.piers) {
    assert.ok(p.x > POND.x0 && p.x < POND.x1 && Math.abs(p.z) < 1e-9);
    assert.ok(Math.abs(p.across - 2 * east.hw * OW_LIMITS.pierFill) < 1e-9);
  }
  // Railings: their faces railGap off the carriageway, normals toward it.
  for (const t of WET.works.thin) {
    assert.equal(t.kind, 'rail');
    for (let k = 0; k + 5 < t.segs.length; k += 6) {
      const z = t.segs[k + 1];
      assert.ok(Math.abs(Math.abs(z) - (east.hw + OW_LIMITS.railGap)) < 1e-6, String(z));
      assert.ok(Math.abs(t.segs[k + 5] + Math.sign(z)) < 1e-9, 'normal toward the street');
    }
  }
  // The tunnel is a street; its portals face into it at both ends.
  const tunnel = WET.streets.find((st) => st.tunnel);
  assert.ok(tunnel && tunnel.rs, 'a tunnel is a street with a ribbon');
  const portals = WET.works.portals.slice().sort((a, b) => b.z - a.z);
  assert.ok(Math.abs(portals[0].z + 300) < 1e-6 && Math.abs(portals[0].tz + 1) < 1e-9);
  assert.ok(Math.abs(portals[1].z + 330) < 1e-6 && Math.abs(portals[1].tz - 1) < 1e-9);
  assert.ok(Math.abs(portals[0].hw - (tunnel.hw + OW_LIMITS.portalMargin)) < 1e-9);
  assert.equal(owGround(WET, 0, -315), 0, 'the carriageway runs through the tunnel');
});

test('water walls: the shore is a wall but on a span, railings are one-sided', () => {
  const east = WET.streets.find((st) => st.bridge);
  const rail = east.hw + OW_LIMITS.railGap;
  // In the pond 2 m off its north shore: d -2, normal out of the water.
  let w = owWall(WET, 230, 38);
  assert.equal(w.id, OW_WATER_WALL - 0);
  assert.equal(w.water, 0);
  assert.ok(Math.abs(w.d + 2) < 1e-9 && Math.abs(w.nz - 1) < 1e-9 && Math.abs(w.nx) < 1e-9);
  // On the bank 2 m off it: d 2, the same normal.
  w = owWall(WET, 230, 42);
  assert.ok(Math.abs(w.d - 2) < 1e-9 && Math.abs(w.nz - 1) < 1e-9);
  // West shore, beside the bridge but off its span: water.
  w = owWall(WET, 202, 8);
  assert.equal(w.id, OW_WATER_WALL);
  assert.ok(Math.abs(w.d + 2) < 1e-9 && Math.abs(w.nx + 1) < 1e-9);
  // On the bridge: the railing, never the water.
  w = owWall(WET, 230, 0);
  assert.ok(w.id <= OW_THIN_WALL && w.thin === 'rail');
  assert.ok(Math.abs(w.d - rail) < 1e-9);
  w = owWall(WET, 230, -(east.hw - 0.5));
  assert.ok(w.thin === 'rail' && Math.abs(w.d - (rail - east.hw + 0.5)) < 1e-9 && Math.abs(w.nz - 1) < 1e-9);
  // Just behind a railing (within thinBack): the railing, d < 0.
  w = owWall(WET, 230, rail + 0.6);
  assert.ok(w.thin === 'rail' && Math.abs(w.d + 0.6) < 1e-9);
  // Far behind it, deep in the pond: nothing near.
  assert.equal(owWall(WET, 230, 20), null);
  // On the bank road west of the pond: no wall.
  assert.equal(owWall(WET, 150, 0), null);
});

test("tiles' water: quays facing the pond, the railings' parapets, a mesh of the works", () => {
  // The pond straddles four tiles (x 250 and z 0 are tile borders).
  const tiles = [];
  for (const ix of [0, 1]) for (const iz of [-1, 0]) tiles.push(owTile(WET, ix, iz));
  let quays = 0;
  let rails = 0;
  let decks = 0;
  let piers = 0;
  for (const tile of tiles) {
    assert.equal(tile.water.wet, true);
    assert.equal(tile.water.level, -OW_LIMITS.waterDepth);
    const q = tile.water.quays;
    for (let k = 0; k + 5 < q.length; k += 6) {
      const mx = (q[k] + q[k + 2]) / 2;
      const mz = (q[k + 1] + q[k + 3]) / 2;
      assert.equal(owTileId(Math.floor(mx / OW_LIMITS.tile), Math.floor(mz / OW_LIMITS.tile)), tile.id, 'by its midpoint');
      assert.ok(Math.hypot(q[k + 2] - q[k], q[k + 3] - q[k + 1]) <= OW_LIMITS.quayStep + 1e-9);
      // Toward the pond's centre.
      assert.ok(q[k + 4] * (230 - mx) + q[k + 5] * (0 - mz) > 0);
      quays += 1;
    }
    const rl = tile.streets.find((st) => st.cls === 'rail');
    if (rl) {
      assert.equal(rl.kerb, OW_LIMITS.railHeight);
      rails += rl.walks.length;
    }
    decks += tile.water.decks.length;
    piers += tile.water.piers.length;
    // The mesh: quads facing the water, deck sections, boxes for the piers.
    const out = mkArrays();
    const n = mkWaterWorksArrays(out, tile.water, () => 50, { originX: tile.x0, originZ: tile.z0 }, OW_LIMITS);
    let want = (q.length / 6) * 2 + tile.water.piers.length * 12;
    for (const d of tile.water.decks) want += (Math.max(d.left.length, d.right.length) / 3 - 1) * 8;
    assert.equal(n, want, tile.id);
    assert.equal(out.indices.length / 3, n);
    for (let k = 1; k < out.positions.length; k += 3) assert.ok(out.positions[k] <= 50 + 1e-9 && out.positions[k] >= 50 - OW_LIMITS.waterDepth - 1 - 1e-9);
  }
  // 60 m sides in 3 pieces, 80 m sides in 4; the span's two railings and its
  // deck cut at the tile border (x 250).
  assert.equal(quays, 14);
  assert.equal(rails, 4);
  assert.equal(decks, 2);
  assert.equal(piers, 1);
  // A dry tile has no water.
  const dry = owTile(WET, -2, 0);
  assert.equal(dry.water.wet, false);
  assert.equal(dry.water.quays.length, 0);
  // Portals: two pillars and a lintel each.
  const tunnelTile = owTile(WET, 0, Math.floor(-300 / OW_LIMITS.tile));
  const pm = mkArrays();
  assert.equal(tunnelTile.water.portals.length, 2);
  assert.equal(mkWaterWorksArrays(pm, tunnelTile.water, () => 50, { originX: tunnelTile.x0, originZ: tunnelTile.z0 }, OW_LIMITS), 2 * 3 * 12);
});

test("Ingolstadt's bridges: the Danube's three bridges span it with railings, no street in the water", () => {
  const names = IX.works.spans.map((sp) => IX.streets[sp.s].name).sort();
  assert.deepEqual(names, ['Glacisbrücke', 'Konrad-Adenauer-Brücke', 'Schillerbrücke', 'Schillerbrücke']);
  // The Schillerbrücke's two carriageways stand side by side: no railing between them.
  const sch = IX.works.thin.filter((t) => IX.streets[t.s].name === 'Schillerbrücke');
  assert.equal(sch.length, 2);
  // Every carriageway sample is off the water or on a span: the water is never a wall under a street.
  let samples = 0;
  for (const st of IX.streets) {
    const p = st.pts;
    for (let j = 0; j + 3 < p.length; j += 2) {
      const len = Math.hypot(p[j + 2] - p[j], p[j + 3] - p[j + 1]);
      for (let d = 0; d <= len; d += 2) {
        const x = p[j] + ((p[j + 2] - p[j]) * d) / (len || 1);
        const z = p[j + 1] + ((p[j + 3] - p[j + 1]) * d) / (len || 1);
        const w = owWall(IX, x, z);
        samples += 1;
        if (w && typeof w.water === 'number') assert.ok(w.d > 0, st.id + ' in the water at ' + x.toFixed(1) + ',' + z.toFixed(1));
        if (w && w.thin === 'rail') assert.ok(w.d > 0, st.id + ' beyond a railing');
      }
    }
  }
  assert.ok(samples > 80000);
  // Tiles with water: a shore crosses them or they lie in it (not every tile the river's box reaches).
  let wet = 0;
  for (const id of IX.tiles.keys()) {
    const t = owTileOf(id);
    if (owTile(IX, t.ix, t.iz).water.wet) wet += 1;
  }
  assert.equal(wet, 51);
});

// WP26 (Appendix AE): the regional index answers as the whole one.

test("a regional index gives the whole index's tiles, ground, walls and nearest streets (Ingolstadt)", () => {
  const RX = owIndex(INGOLSTADT, { regional: true });
  assert.equal(RX.regional, true);
  assert.equal(RX.streets.length, IX.streets.length);
  assert.equal(RX.buildings.length, IX.buildings.length);
  assert.deepEqual(RX.town, IX.town);
  assert.deepEqual(RX.tileRange, IX.tileRange);
  // A seeded order of tiles, every other one prepared step by step first.
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const ids = [];
  for (let ix = IX.tileRange.ix0; ix <= IX.tileRange.ix1; ix++) for (let iz = IX.tileRange.iz0; iz <= IX.tileRange.iz1; iz++) ids.push([ix, iz]);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  // A portal's id is the index's own (never its order); the rest is equal.
  const tileText = (t) => JSON.stringify(Object.assign({}, t, { water: Object.assign({}, t.water, { portals: t.water.portals.map((p) => Object.assign({}, p, { i: 0 })) }) }));
  ids.forEach(([ix, iz], k) => {
    if (k % 2 === 0) for (const f of owPrepTile(RX, ix, iz)) f();
    assert.equal(tileText(owTile(RX, ix, iz, { profile: 'urban' })), tileText(owTile(IX, ix, iz, { profile: 'urban' })), 'tile ' + ix + ',' + iz);
  });
  assert.deepEqual(owPrepTile(IX, 0, 0), [], 'a whole index needs no steps');
  assert.deepEqual(owPrepTile(RX, ids[0][0], ids[0][1]), [], 'nor a tile computed already');
  for (let i = 0; i < IX.buildings.length; i++) assert.equal(RX.buildings[i].solid, IX.buildings[i].solid, 'building ' + i);
  // A railing's id is the index's own too.
  const wallText = (w) => (w ? JSON.stringify(Object.assign({}, w, { id: w.id <= OW_THIN_WALL ? 'thin' : w.id })) : 'null');
  const nearText = (n) => (n ? JSON.stringify(n, (key, v) => (key === 's' && v && typeof v === 'object' ? v.i : v)) : 'null');
  const t = IX.town;
  for (let i = 0; i < 20000; i++) {
    const x = t.x0 - 50 + rnd() * (t.x1 - t.x0 + 100);
    const z = t.z0 - 50 + rnd() * (t.z1 - t.z0 + 100);
    assert.equal(owGround(RX, x, z), owGround(IX, x, z), 'ground at ' + x + ',' + z);
    assert.equal(wallText(owWall(RX, x, z)), wallText(owWall(IX, x, z)), 'wall at ' + x + ',' + z);
    assert.equal(nearText(owNearest(RX, x, z)), nearText(owNearest(IX, x, z)), 'nearest at ' + x + ',' + z);
  }
  // Pads stay in their junction's reach; cell lists built outside the steps are counted.
  assert.equal(RX.stats.lazy.padFar, 0);
  assert.ok(RX.stats.lazy.miss > 0);
  assert.equal(OW_REGION.block, 8 * OW_LIMITS.cell);
  assert.equal(OW_REGION.block, 8 * OW_LIMITS.wallCell);
});

test("a regional index loads only the global part, and a tile's steps compute the rest", () => {
  const RX = owIndex(INGOLSTADT, { regional: true });
  const lz = RX.stats.lazy;
  assert.equal(lz.tiles + lz.pads + lz.ribbons + lz.openTests, 0, 'nothing computed at load');
  const steps = owPrepTile(RX, 0, 0);
  assert.ok(steps.length > 10);
  for (const f of steps) {
    assert.equal(typeof f.label, 'string');
    f();
  }
  assert.equal(lz.miss, 0, 'every cell list of the tile built inside its steps');
  assert.equal(lz.tiles, 1);
  // The queries in the tile now build nothing more.
  const before = JSON.stringify(lz.blocks);
  for (let x = 10; x < 240; x += 7) for (let z = 10; z < 240; z += 7) {
    owGround(RX, x, z);
    owWall(RX, x, z);
  }
  assert.equal(JSON.stringify(lz.blocks), before);
  assert.equal(lz.miss, 0);
});

test('a regional index answers the same after it forgets what lies far away (evict)', () => {
  const RX = owIndex(INGOLSTADT, { regional: true });
  let seed = 777;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const t = IX.town;
  const at = () => [t.x0 + rnd() * (t.x1 - t.x0), t.z0 + rnd() * (t.z1 - t.z0)];
  const tr = IX.tileRange;
  const tileText = (x) => JSON.stringify(Object.assign({}, x, { water: Object.assign({}, x.water, { portals: x.water.portals.map((p) => Object.assign({}, p, { i: 0 })) }) }));
  const wallText = (w) => (w ? JSON.stringify(Object.assign({}, w, { id: w.id <= OW_THIN_WALL ? 'thin' : w.id })) : 'null');
  const nearText = (n) => (n ? JSON.stringify(n, (key, v) => (key === 's' && v && typeof v === 'object' ? v.i : v)) : 'null');
  let dropped = 0;
  for (let round = 0; round < 12; round++) {
    // Work round one point, then forget all but a small circle round another.
    const [cx, cz] = at();
    for (let k = 0; k < 4; k++) {
      const ix = Math.min(tr.ix1, Math.max(tr.ix0, Math.floor(cx / OW_LIMITS.tile) + Math.floor(rnd() * 3) - 1));
      const iz = Math.min(tr.iz1, Math.max(tr.iz0, Math.floor(cz / OW_LIMITS.tile) + Math.floor(rnd() * 3) - 1));
      for (const f of owPrepTile(RX, ix, iz)) f();
      assert.equal(tileText(owTile(RX, ix, iz, { profile: 'urban' })), tileText(owTile(IX, ix, iz, { profile: 'urban' })), 'tile ' + ix + ',' + iz);
    }
    for (let k = 0; k < 400; k++) {
      const x = cx - 300 + rnd() * 600;
      const z = cz - 300 + rnd() * 600;
      assert.equal(owGround(RX, x, z), owGround(IX, x, z), 'ground at ' + x + ',' + z);
      assert.equal(wallText(owWall(RX, x, z)), wallText(owWall(IX, x, z)), 'wall at ' + x + ',' + z);
      assert.equal(nearText(owNearest(RX, x, z)), nearText(owNearest(IX, x, z)), 'nearest at ' + x + ',' + z);
    }
    const [ex, ez] = at();
    dropped += RX.lazy.evict(ex, ez, 500 + rnd() * 500);
  }
  assert.ok(dropped > 100, 'it forgot ' + dropped);
  assert.equal(RX.stats.lazy.evicted, dropped);
  // Everything forgotten: the next answers are computed afresh, still equal.
  RX.lazy.evict(1e7, 1e7, 1);
  for (let k = 0; k < 2000; k++) {
    const [x, z] = at();
    assert.equal(owGround(RX, x, z), owGround(IX, x, z));
    assert.equal(wallText(owWall(RX, x, z)), wallText(owWall(IX, x, z)));
  }
  assert.equal(RX.stats.lazy.padFar, 0);
});
