// Map scenery (worlds-plan.md §4.8, WP16): the plan of a map world's
// buildings and side streets (mapkit/plan.js) and their vertex arrays
// (mapkit/mesh.js), on synthetic roads and on the committed packs.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MK_LIMITS, MK_PLAN_VERSION, mkCorridor, mkNearest, mkNodeReach, mkNearNode, mkNodeSpan, mkClearance, mkPlanMap, mkInGap,
  mkBuildingForm, mkKindClass, mkKerbReturn,
} from '../src/mapkit/plan.js';
import { MK_ATLAS, MK_WALL_GAIN, MK_PLAIN, MK_WINDOWS, mkStoreyShift, mkBandV, mkArrays, mkRoadArrays, mkBuildingArrays, mkStreetArrays, mkWalkArrays } from '../src/mapkit/mesh.js';
import { runCorridor, expandSegments, normalAt } from '../src/recurrence.js';
import { decodeWorldPack } from '../src/pack/pack.js';
import { compileStamps, stampAt } from '../src/stamps.js';
import { compileDeco, decoAt } from '../src/deco.js';
import { kitForProfile, kitOuter } from '../src/kits.js';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);

// --- helpers -----------------------------------------------------------------------

/** A corridor from steer segments, constant width and pavement. */
function corridorOf(segments, nodes, opts) {
  const o = opts || {};
  const table = expandSegments(segments);
  return mkCorridor({
    pose0: o.pose0 || { x: 0, z: 0, a: 0 },
    steerAt: (k) => (k < table.length ? table[k] : 0),
    widthAt: () => (o.w == null ? 3.5 : o.w),
    outerAt: () => (o.outer == null ? 2 : o.outer),
    profileAt: () => o.profile || 'urban',
    nodes,
    stop: o.stop,
  });
}

const dm = (pts) => pts.map((v) => Math.round(v * 10));

/** A decoded-pack building: an axis-aligned rectangle (m). */
function rect(id, x0, z0, x1, z1, extra) {
  return Object.assign({ id, kind: 'yes', outer: dm([x0, z0, x1, z0, x1, z1, x0, z1]), holes: [], tri: [0, 1, 2, 0, 2, 3], h: null, levels: null, roof: null }, extra || {});
}

function street(id, cls, pts, extra) {
  return Object.assign({ id, cls, geom: dm(pts), lanesF: 1, lanesB: 1, laneW: 30, oneway: false }, extra || {});
}

/** Every building and street sits in exactly one chunk, the one its k0 names, and the chunk lasts to its k1. */
function assertChunks(plan) {
  for (const [key, list] of [['buildings', plan.buildings], ['streets', plan.streets]]) {
    const seen = new Array(list.length).fill(0);
    for (const [c, rec] of plan.chunks) {
      for (const i of rec[key]) {
        seen[i] += 1;
        const it = list[i];
        assert.equal(c, Math.max(0, Math.floor(it.k0 / plan.chunkNodes)), `${key} ${i} chunk`);
        assert.ok(rec.k1 >= it.k1, `${key} ${i}: chunk ${c} ends at ${rec.k1} before ${it.k1}`);
        assert.ok(it.k0 <= it.k && it.k <= it.k1, `${key} ${i}: k0 ${it.k0} <= k ${it.k} <= k1 ${it.k1}`);
      }
    }
    assert.ok(seen.every((n) => n === 1), `${key}: each in one chunk`);
  }
}

/**
 * Clearance by brute force, independent of the plan's grids: every point of
 * every kept footprint's outline (every 0.5 m) keeps w + pavement + 0.3 m from
 * the road's centre line, w and pavement taken at the nearest point.
 */
function assertClear(plan, cor) {
  const segs = [];
  for (let s = 0; s + 1 < cor.samples; s++) segs.push(s);
  let checked = 0;
  for (const b of plan.buildings) {
    const r = b.outer;
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (let i = 0; i < r.length; i += 2) {
      x0 = Math.min(x0, r[i]);
      x1 = Math.max(x1, r[i]);
      z0 = Math.min(z0, r[i + 1]);
      z1 = Math.max(z1, r[i + 1]);
    }
    const near = segs.filter((s) => {
      const sx0 = Math.min(cor.sx[s], cor.sx[s + 1]);
      const sx1 = Math.max(cor.sx[s], cor.sx[s + 1]);
      const sz0 = Math.min(cor.sz[s], cor.sz[s + 1]);
      const sz1 = Math.max(cor.sz[s], cor.sz[s + 1]);
      return sx1 > x0 - 15 && sx0 < x1 + 15 && sz1 > z0 - 15 && sz0 < z1 + 15;
    });
    if (!near.length) continue;
    const n = r.length >> 1;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const len = Math.hypot(r[2 * j] - r[2 * i], r[2 * j + 1] - r[2 * i + 1]);
      const steps = Math.max(1, Math.ceil(len / 0.5));
      for (let t = 0; t < steps; t++) {
        const px = r[2 * i] + ((r[2 * j] - r[2 * i]) * t) / steps;
        const pz = r[2 * i + 1] + ((r[2 * j + 1] - r[2 * i + 1]) * t) / steps;
        let best = Infinity;
        let bk = 0;
        for (const s of near) {
          const dx = cor.sx[s + 1] - cor.sx[s];
          const dz = cor.sz[s + 1] - cor.sz[s];
          const l2 = dx * dx + dz * dz;
          let u = l2 > 0 ? ((px - cor.sx[s]) * dx + (pz - cor.sz[s]) * dz) / l2 : 0;
          u = Math.max(0, Math.min(1, u));
          const d = Math.hypot(cor.sx[s] + u * dx - px, cor.sz[s] + u * dz - pz);
          if (d < best) {
            best = d;
            bk = cor.sk[s] + u * (cor.sk[s + 1] - cor.sk[s]);
          }
        }
        const k = Math.min(cor.nodes - 1, Math.floor(bk));
        const k2 = Math.min(cor.nodes - 1, k + 1);
        const w = cor.w[k] + (bk - k) * (cor.w[k2] - cor.w[k]);
        const need = w + cor.outer[k] + MK_LIMITS.clearMargin;
        assert.ok(best >= need - 0.02, `${b.id} at ${px.toFixed(2)}, ${pz.toFixed(2)}: ${best.toFixed(3)} m from the road, needs ${need.toFixed(3)}`);
        checked++;
      }
    }
  }
  return checked;
}

/** Point `off` metres beyond the carriageway edge at fractional node k, on `side`. */
function edgePoint(cor, k, side, off) {
  const m = k * MK_LIMITS.samples;
  const i = Math.max(0, Math.min(cor.samples - 2, Math.floor(m)));
  const t = Math.max(0, Math.min(1, m - i));
  let nx = cor.snx[i] + t * (cor.snx[i + 1] - cor.snx[i]);
  let nz = cor.snz[i] + t * (cor.snz[i + 1] - cor.snz[i]);
  const l = Math.hypot(nx, nz) || 1;
  nx /= l;
  nz /= l;
  const a = Math.max(0, Math.min(cor.nodes - 1, Math.floor(k)));
  const b = Math.min(cor.nodes - 1, a + 1);
  const w = cor.w[a] + (k - a) * (cor.w[b] - cor.w[a]);
  const x = cor.sx[i] + t * (cor.sx[i + 1] - cor.sx[i]);
  const z = cor.sz[i] + t * (cor.sz[i + 1] - cor.sz[i]);
  return [x + side * nx * (w + off), z + side * nz * (w + off)];
}

/**
 * Ground cover at the plan's kerb returns and paved square corners,
 * independent of the plan's own registries: every point of each corner's
 * stretch of the road's pavement band (from where the kit stops to where
 * the street's edge leaves it), on a 0.02-node by 0.2 m grid, against every
 * quad the meshes would draw (each ribbon's edges paired as mesh.js pairs
 * them) and the kit the scenery draws (a sample segment whose middle is in
 * no gap, the band as wide as its floor node's pavement). Counts the
 * corners (`corners` returns, `squares` paved square corners), the points,
 * the holes (nothing covers them) and the clashes (two raised surfaces, or
 * a raised one on asphalt); `at` lists the first few of either, node and
 * offset.
 */
function returnCover(plan, cor) {
  const CELL = 4;
  const grid = new Map();
  const quad = (item, q) => {
    const xs = [q[0], q[2], q[4], q[6]];
    const zs = [q[1], q[3], q[5], q[7]];
    const box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
    for (let i = Math.floor(box[0] / CELL); i <= Math.floor(box[2] / CELL); i++) {
      for (let j = Math.floor(box[1] / CELL); j <= Math.floor(box[3] / CELL); j++) {
        const key = i + ',' + j;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push({ item, q, box });
      }
    }
  };
  const ribbon = (item, a, b) => {
    const na = a.length / 3;
    const nb = b.length / 3;
    for (let i = 0; i + 1 < Math.max(na, nb); i++) {
      const i0 = 3 * Math.min(i, na - 1);
      const i1 = 3 * Math.min(i + 1, na - 1);
      const j0 = 3 * Math.min(i, nb - 1);
      const j1 = 3 * Math.min(i + 1, nb - 1);
      quad(item, [a[i0], a[i0 + 1], b[j0], b[j0 + 1], b[j1], b[j1 + 1], a[i1], a[i1 + 1]]);
    }
  };
  const inside = (q, x, z) => {
    let c = false;
    for (let i = 0, j = 3; i < 4; j = i++) {
      const xi = q[2 * i];
      const zi = q[2 * i + 1];
      const xj = q[2 * j];
      const zj = q[2 * j + 1];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  const fills = [];
  const squares = [];
  for (const st of plan.streets) {
    for (const p of st.pieces) {
      const item = { raised: false };
      ribbon(item, p.left, p.right);
      if (p.corner) fills.push(p);
    }
    for (const w of st.walks) {
      ribbon({ raised: true }, w.left, w.right);
      if (w.square) squares.push(w);
    }
  }
  const outerAt = (k) => cor.outer[Math.max(0, Math.min(cor.nodes - 1, Math.floor(k)))];
  const S = MK_LIMITS.samples;
  // The kit segment at (x, z): between two samples, its middle in no gap. A
  // point whose nearest road point is a sample (outside a bend) takes the
  // segment on its side of that sample's normal, as the kit's mesh does.
  const kitAt = (near, x, z) => {
    let s = Math.floor(near.k * S);
    const q = Math.round(near.k * S);
    if (Math.abs(near.k * S - q) < 1e-9 && q > 0 && q + 1 < cor.samples) {
      const tx = cor.sx[q + 1] - cor.sx[q - 1];
      const tz = cor.sz[q + 1] - cor.sz[q - 1];
      s = (x - cor.sx[q]) * tx + (z - cor.sz[q]) * tz < 0 ? q - 1 : q;
    }
    return !mkInGap(near.side < 0 ? plan.gaps.left : plan.gaps.right, (s + 0.5) / S);
  };
  const out = { corners: fills.length, squares: squares.length, points: 0, holes: 0, clashes: 0, at: [] };
  // A return's stretch: from its kit end to its fill's end; a square
  // corner's: across every point of its kerb path (the street's edge to
  // where the kit takes over).
  const spans = fills.map((f) => {
    const a = mkNearest(cor, f.left[0], f.left[1]);
    const b = mkNearest(cor, f.right[f.right.length - 3], f.right[f.right.length - 2]);
    return [a.side, Math.min(a.k, b.k), Math.max(a.k, b.k)];
  });
  for (const w of squares) {
    const ks = [];
    let side = 0;
    for (let j = 0; j < w.right.length; j += 3) {
      const n = mkNearest(cor, w.right[j], w.right[j + 1]);
      ks.push(n.k);
      side = n.side;
    }
    spans.push([side, Math.min(...ks), Math.max(...ks)]);
  }
  for (const [side, k0, k1] of spans) {
    const a = { side };
    for (let k = k0 + 0.01; k < k1; k += 0.02) {
      const outer = outerAt(k);
      for (let off = 0.1; off < outer; off += 0.2) {
        const [x, z] = edgePoint(cor, k, a.side, off);
        const near = mkNearest(cor, x, z);
        const mg = near.d - near.w;
        if (near.side !== a.side || mg < 0 || mg >= outerAt(near.k)) continue;
        let raised = kitAt(near, x, z) ? 1 : 0;
        let asphalt = false;
        let any = raised > 0;
        for (const e of grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []) {
          if (x < e.box[0] || x > e.box[2] || z < e.box[1] || z > e.box[3] || !inside(e.q, x, z)) continue;
          any = true;
          if (e.item.raised) raised += 1;
          else asphalt = true;
        }
        out.points += 1;
        const hole = !any;
        const clash = raised >= 2 || (raised > 0 && asphalt);
        if (hole) out.holes += 1;
        if (clash) out.clashes += 1;
        if ((hole || clash) && out.at.length < 12) out.at.push((hole ? 'hole ' : 'clash ') + near.k.toFixed(3) + ' ' + mg.toFixed(2));
      }
    }
  }
  return out;
}

// The kerb returns of a map world (source-osm.js SC_MAP_RETURN, SC_MAP_RETURN_MIN).
const MAP_RETURN = 6;
const MAP_RETURN_MIN = 2.5;

/** Load a committed chain and plan it as source-osm.js does. */
function planChain(mapDir, worldDir) {
  const files = {};
  for (const f of ['manifest.json', 'network.json', 'areas.json', 'LICENSE', 'NOTICE.md']) files[f] = fs.readFileSync(path.join(REPO, worldDir, f), 'utf8');
  const res = decodeWorldPack(files);
  assert.equal(res.ok, true, JSON.stringify(res));
  const C = JSON.parse(fs.readFileSync(path.join(REPO, mapDir, 'corridor.json'), 'utf8'));
  const table = [];
  for (const [n, q] of C.steer.runs) for (let i = 0; i < n; i++) table.push(q / C.steer.quant);
  const stamps = compileStamps(C.lanes, 3);
  const deco = compileDeco(C.deco);
  // The run-out stops 200 m outside the pack's data (SC_MAP_REACH).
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
  for (const b of res.world.areas.buildings) take(b.outer);
  for (const e of res.world.network.edges) take(e.geom);
  const reach = Math.max(MK_LIMITS.buildingRange, MK_LIMITS.streetRange) + 50;
  const cor = mkCorridor({
    pose0: C.pose0,
    steerAt: (k) => (k < table.length ? table[k] : 0),
    widthAt: (k) => {
      const s = stampAt(stamps, k);
      return s ? s.w : 3;
    },
    outerAt: (k) => {
      const kit = kitForProfile(decoAt(deco, k));
      return kit && kit.kerb ? kitOuter(kit) : 0;
    },
    profileAt: (k) => {
      const d = decoAt(deco, k);
      return d ? d.name : null;
    },
    nodes: C.routeEndNode + 2000,
    stop: (k, x, z) => k > C.routeEndNode && (x < x0 - reach || x > x1 + reach || z < z0 - reach || z > z1 + reach),
  });
  const plan = mkPlanMap(res.world, cor, { skipEdges: C.edges.list.map((e) => e[0]), chunkNodes: 16, kerbReturn: MAP_RETURN, kerbReturnMin: MAP_RETURN_MIN });
  return { C, cor, plan, world: res.world };
}

// --- the corridor --------------------------------------------------------------------

const CURVY = [[10, 0], [6, 0.5], [20, -0.3], [3, 1.13], [12, 0], [2, -1.5], [20, 0]];

test('mkCorridor replays the engine recurrence bit for bit, with its spline samples', () => {
  const cor = corridorOf(CURVY, 90, { pose0: { x: 12.5, z: -40, a: 0.7 } });
  const table = expandSegments(CURVY);
  const ref = runCorridor({ x: 12.5, z: -40, a: 0.7 }, (k) => (k < table.length ? table[k] : 0), 89);
  assert.equal(cor.nodes, 90);
  for (let k = 0; k < 90; k++) {
    assert.equal(cor.x[k], ref[k].x, 'x ' + k);
    assert.equal(cor.z[k], ref[k].z, 'z ' + k);
    assert.equal(cor.a[k], ref[k].a, 'a ' + k);
  }
  const S = MK_LIMITS.samples;
  assert.equal(cor.samples, 89 * S + 1);
  for (let k = 0; k < 89; k++) {
    const p = ref[k];
    const q = ref[k + 1];
    for (let j = 0; j < S; j++) {
      const m = k * S + j;
      const t = j / S;
      const u = 1 - t;
      close(cor.sx[m], u * u * p.x + 2 * t * u * q.cx + t * t * q.x, 1e-9, 'sample x ' + m);
      close(cor.sz[m], u * u * p.z + 2 * t * u * q.cz + t * t * q.z, 1e-9, 'sample z ' + m);
      assert.equal(cor.sk[m], k + t);
      close(Math.hypot(cor.snx[m], cor.snz[m]), 1, 1e-12, 'unit normal');
    }
    // At a node the normal is the engine's (the driver's right).
    const n = normalAt(p.a);
    close(cor.snx[k * S], n.x, 1e-12, 'normal x ' + k);
    close(cor.snz[k * S], n.z, 1e-12, 'normal z ' + k);
  }
  assert.equal(cor.sk[cor.samples - 1], 89);
});

test('mkCorridor stops where stop() says, never at the first or last node', () => {
  const seen = [];
  const cor = corridorOf(CURVY, 100, {
    stop: (k, x, z) => {
      seen.push(k);
      assert.ok(Number.isFinite(x) && Number.isFinite(z));
      return k === 37;
    },
  });
  assert.equal(seen[0], 1, 'not asked at node 0');
  assert.equal(seen[seen.length - 1], 37);
  assert.equal(cor.nodes, 38);
  for (const arr of [cor.x, cor.z, cor.a, cor.w, cor.outer, cor.profile]) assert.equal(arr.length, 38);
  assert.equal(cor.samples, 37 * MK_LIMITS.samples + 1);
  const ref = corridorOf(CURVY, 100);
  for (let k = 0; k < 38; k++) assert.equal(cor.x[k], ref.x[k]);
  const never = corridorOf(CURVY, 50, { stop: (k) => k === 49 });
  assert.equal(never.nodes, 50, 'the last node is never a stop');
});

test('mkNodeReach finds what a full scan of the road nodes finds, at any range', () => {
  const cor = corridorOf(CURVY, 90);
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (let k = 0; k < cor.nodes; k++) {
    x0 = Math.min(x0, cor.x[k]);
    x1 = Math.max(x1, cor.x[k]);
    z0 = Math.min(z0, cor.z[k]);
    z1 = Math.max(z1, cor.z[k]);
  }
  // A seeded walk over the box and 400 m round it.
  let seed = 12345;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  let hits = 0;
  let misses = 0;
  for (let i = 0; i < 3000; i++) {
    const x = x0 - 400 + rnd() * (x1 - x0 + 800);
    const z = z0 - 400 + rnd() * (z1 - z0 + 800);
    for (const range of [30, MK_LIMITS.streetRange, MK_LIMITS.buildingRange, 400]) {
      let best = range * range;
      let bk = -1;
      let k0 = Infinity;
      let k1 = -Infinity;
      for (let s = 0; s < cor.samples; s += MK_LIMITS.samples) {
        const d2 = (cor.sx[s] - x) ** 2 + (cor.sz[s] - z) ** 2;
        if (d2 > range * range) continue;
        if (d2 <= best) {
          best = d2;
          bk = cor.sk[s];
        }
        k0 = Math.min(k0, cor.sk[s]);
        k1 = Math.max(k1, cor.sk[s]);
      }
      const got = mkNodeReach(cor, x, z, range);
      if (bk < 0) {
        assert.equal(got, null, `${x}, ${z} @ ${range}`);
        misses++;
        continue;
      }
      hits++;
      assert.equal(got.k, bk);
      close(got.d, Math.sqrt(best), 1e-9, 'd');
      assert.deepEqual([got.k0, got.k1], [k0, k1]);
      assert.deepEqual(mkNearNode(cor, x, z, range), { k: got.k, d: got.d });
      assert.deepEqual(mkNodeSpan(cor, x, z, range), { k0, k1 });
    }
  }
  assert.ok(hits > 1000 && misses > 1000, `both cases seen (${hits} / ${misses})`);
});

test('mkNearest: distance, side (+1 the driver\'s right), node and road data', () => {
  const cor = corridorOf([[30, 0]], 30, { w: 3.2, outer: 2.35 });
  // Along +x: the right (the engine normal) is +z.
  const r = mkNearest(cor, 104, 5);
  close(r.d, 5, 1e-9, 'd');
  assert.equal(r.side, 1);
  close(r.k, 10.4, 1e-9, 'k');
  assert.deepEqual([r.w, r.outer, r.profile], [3.2, 2.35, 'urban']);
  close(r.qx, 104, 1e-9, 'qx');
  assert.equal(mkNearest(cor, 104, -5).side, -1);
  assert.equal(mkNearest(cor, 104, MK_LIMITS.fineReach + 10), null, 'beyond the fine grid');
});

test('mkClearance: margin beyond the pavement plus 0.3 m, Infinity when far', () => {
  const cor = corridorOf([[30, 0]], 30, { w: 3.5, outer: 2 });
  const need = 3.5 + 2 + MK_LIMITS.clearMargin;
  const at = (z) => mkClearance(cor, [100, z, 110, z, 110, z + 8, 100, z + 8]);
  close(at(6.3).margin, 6.3 - need, 1e-9, 'clear');
  close(at(-14.3).margin, 6.3 - need, 1e-9, 'the far edge of a block on the left');
  close(at(4).margin, 4 - need, 1e-9, 'too close');
  assert.equal(at(4).near.side, 1);
  const far = mkClearance(cor, [100, 40, 110, 40, 110, 50, 100, 50]);
  assert.equal(far.margin, Infinity);
  assert.equal(far.near, null);
});

// --- the plan on a synthetic world --------------------------------------------------

/** A straight road along +x (60 nodes), urban, w 3.5 m, pavement 2 m: footprints need 5.8 m. */
function syntheticPlan() {
  const cor = corridorOf([[60, 0]], 60);
  const world = {
    network: {
      edges: [
        street('road', 'primary', [0, 0, 590, 0], { lanesF: 2, lanesB: 2 }),
        street('cross', 'residential', [200, -60, 200, 60]),
        street('far', 'residential', [200, 400, 300, 400]),
      ],
    },
    areas: {
      buildings: [
        rect('w1', 100, 9, 120, 19),
        rect('w2', 140, 4.5, 160, 14.5),
        rect('w3', 60, 2, 80, 10),
        rect('w4', 100, -19, 120, -9),
        rect('w5', 300, 400, 320, 410),
      ],
    },
  };
  return { cor, world, plan: mkPlanMap(world, cor, { skipEdges: ['road'], chunkNodes: 16 }) };
}

test('the clearance rule keeps, cuts or drops each footprint near the road', () => {
  const { cor, plan } = syntheticPlan();
  assert.equal(plan.version, MK_PLAN_VERSION);
  const s = plan.stats;
  assert.deepEqual([s.near, s.kept, s.shrunk, s.dropped, s.violations], [4, 3, 1, 1, 0]);
  const byId = Object.fromEntries(plan.buildings.map((b) => [b.id, b]));
  assert.deepEqual(Object.keys(byId).sort(), ['w1', 'w2', 'w4']);
  assert.deepEqual(plan.dropped.map((d) => d.id), ['w3'], 'a 3.8 m cut is more than 2.5 m');
  assert.equal(byId.w1.clip, 'none');
  assert.equal(byId.w4.clip, 'none');
  // w2 came to 4.5 m: cut back to the pavement + 0.3 m, a flat roof on what is left.
  const w2 = byId.w2;
  assert.equal(w2.clip, 'shrunk');
  close(w2.cut, 5.8 - 4.5, 0.03, 'cut depth');
  assert.equal(w2.form.roof, 'flat');
  const zMin = Math.min(...w2.outer.filter((_v, i) => i % 2 === 1));
  assert.ok(zMin >= 5.8 && zMin < 5.9, `the cut face at ${zMin}`);
  close(w2.area, 20 * (14.5 - zMin), 1e-6, 'area after the cut');
  assert.ok(mkClearance(cor, w2.outer).margin >= 0);
  assert.equal(w2.tris.length % 6, 0, 'the roof triangles were cut with it');
  // Sides and nodes.
  assert.deepEqual([byId.w1.side, byId.w2.side, byId.w4.side], [1, 1, -1]);
  assert.equal(byId.w1.k, 11);
  assert.deepEqual([byId.w1.k0, byId.w1.k1], [0, 25], 'in view from node 0 to 25 (150 m)');
  assertChunks(plan);
  assertClear(plan, cor);
});

test('a crossing street: two pieces with mouths onto the road, kerb gaps both sides, sidewalks', () => {
  const { cor, plan } = syntheticPlan();
  assert.equal(plan.streets.length, 1, 'the road\'s own edge is skipped, the far street is out of range');
  const st = plan.streets[0];
  assert.equal(st.id, 'cross');
  assert.equal(st.hw, 3);
  assert.equal(st.marked, false, 'residential streets carry no lines');
  assert.equal(st.pieces.length, 2);
  for (const p of st.pieces) {
    assert.equal(p.mouths.length, 1);
    const zs = [];
    for (const edge of [p.left, p.right]) for (let i = 0; i < edge.length; i += 3) zs.push(edge[i + 1]);
    const inner = Math.min(...zs.map(Math.abs));
    close(inner, 3.5 - MK_LIMITS.mouthOverlap, 1e-6, 'the patch reaches over the edge line');
  }
  const sides = st.pieces.map((p) => p.mouths[0].side).sort();
  assert.deepEqual(sides, [-1, 1]);
  for (const side of ['left', 'right']) {
    assert.equal(plan.gaps[side].length, 1, side);
    const [k0, k1] = plan.gaps[side][0];
    close(k0, 19.7 - MK_LIMITS.gapPad, 0.02, side + ' gap start');
    close(k1, 20.3 + MK_LIMITS.gapPad, 0.02, side + ' gap end');
    assert.equal(mkInGap(plan.gaps[side], 20), true);
    assert.equal(mkInGap(plan.gaps[side], 19.5), false);
    assert.equal(mkInGap(plan.gaps[side], 21), false);
  }
  assert.equal(plan.stats.mouths, 2);
  // Sidewalks both sides of the street, each cut at the pavement's outer edge.
  assert.equal(st.walks.length, 4);
  for (const w of st.walks) {
    for (const edge of [w.left, w.right]) {
      for (let i = 0; i < edge.length; i += 3) assert.ok(Math.abs(edge[i + 1]) >= 3.5 + 2 - 1e-6, `walk at z ${edge[i + 1]}`);
    }
  }
  assert.equal(mkPlanMap(syntheticPlan().world, cor, { skipEdges: ['road'] }).streets.length, 1, 'deterministic');
});

test('kerb returns: an arc of radius R from the kerb line to the street edge, the kit stopping on a sample', () => {
  const { cor, world, plan: square } = syntheticPlan();
  assert.equal(square.stats.returns, undefined, 'square mouths unless asked for');
  const R = 6;
  const plan = mkPlanMap(world, cor, { skipEdges: ['road'], chunkNodes: 16, kerbReturn: R });
  assert.equal(plan.stats.returns, 4);
  assert.equal(plan.stats.violations, 0);
  // The street's edges at x 197 and 203, the kerb lines at z ±3.5: centres at
  // x 191 / 209, z ±9.5, so T1 at node 19.1 / 20.9 and the kit stops at the
  // samples beyond, nodes 19 and 21 (the square gap was 19.6 to 20.4).
  for (const side of ['left', 'right']) {
    assert.equal(plan.gaps[side].length, 1, side);
    close(plan.gaps[side][0][0], 19, 1e-9, side + ' gap start');
    close(plan.gaps[side][0][1], 21, 1e-9, side + ' gap end');
  }
  const st = plan.streets[0];
  const fills = st.pieces.filter((p) => p.corner);
  const corners = st.walks.filter((w) => w.corner);
  assert.equal(st.pieces.length - fills.length, 2, 'the street\'s own pieces are kept');
  assert.equal(fills.length, 4);
  assert.equal(corners.length, 4);
  const seen = new Set();
  for (let i = 0; i < 4; i++) {
    const f = fills[i];
    const w = corners[i];
    assert.deepEqual(w.right, f.left, 'the paved corner\'s kerb face is the fill\'s edge');
    assert.equal(w.side, -1);
    const sz = Math.sign(f.left[1]);
    const west = f.left[0] < 200;
    seen.add(sz + (west ? 'w' : 'e'));
    const cx = west ? 191 : 209;
    const cz = 9.5 * sz;
    const n = f.left.length;
    // Along the kerb from the kit's end to T1, round the arc to T2.
    close(f.left[0], west ? 190 : 210, 1e-6, 'kit end x');
    close(f.left[1], 3.5 * sz, 1e-6, 'kit end z');
    close(f.left[3], cx, 1e-6, 'T1 x');
    close(f.left[4], 3.5 * sz, 1e-6, 'T1 z');
    close(f.left[n - 3], west ? 197 : 203, 1e-6, 'T2 x');
    close(f.left[n - 2], cz, 1e-6, 'T2 z');
    for (let j = 3; j < n; j += 3) close(Math.hypot(f.left[j] - cx, f.left[j + 1] - cz), R, 1e-6, 'on the arc');
    for (let j = 3; j < n; j += 3) assert.ok(f.left[j + 2] > f.left[j - 1], 'v grows along the kerb');
    // The fill reaches onto the carriageway by the overlap at most, never into the street.
    for (let j = 0; j < f.right.length; j += 3) {
      assert.ok(Math.abs(f.right[j + 1]) >= 3.5 - MK_LIMITS.mouthOverlap - 1e-6, `fill at z ${f.right[j + 1]}`);
      assert.ok(west ? f.right[j] <= 197 + 1e-6 : f.right[j] >= 203 - 1e-6, `fill at x ${f.right[j]}`);
    }
    // The paved corner: out to the kit's pavement (z ±5.5) or the street's sidewalk.
    for (let j = 0; j < w.left.length; j += 3) {
      const x = w.left[j];
      const z = Math.abs(w.left[j + 1]);
      const lat = west ? 197 - x : x - 203;
      assert.ok(z >= 5.5 - 1e-4 || lat >= MK_LIMITS.sideWalk - 1e-4, `corner edge at ${x}, ${w.left[j + 1]}`);
      assert.ok(Math.hypot(x - cx, w.left[j + 1] - cz) <= R + 1e-6, 'inside the arc');
    }
  }
  assert.equal(seen.size, 4, 'one return at each corner');
  // The street's sidewalks start where the returns end (z ±9.5).
  for (const w of st.walks.filter((wk) => !wk.corner)) {
    for (const e of [w.left, w.right]) {
      for (let j = 0; j < e.length; j += 3) assert.ok(Math.abs(e[j + 1]) >= 9.5 - 1e-6, `walk at z ${e[j + 1]}`);
    }
  }
  // Every street and corner meshes.
  const road = mkRoadArrays();
  assert.ok(mkStreetArrays(road, st, () => 0) > 0 && road.positions.every(Number.isFinite));
  const walk = mkArrays();
  assert.ok(mkWalkArrays(walk, st, () => 0) > 0 && walk.positions.every(Number.isFinite));
});

test('mkKerbReturn on a curve, the street leaving at a slant', () => {
  const cor = corridorOf([[10, 0], [40, 0.25]], 80, { w: 3.25, outer: 2.35 });
  const R = 5;
  for (const side of [-1, 1]) {
    for (const slant of [-0.35, 0, 0.35]) {
      const s = 30 * MK_LIMITS.samples;
      const px = cor.sx[s];
      const pz = cor.sz[s];
      const nx0 = cor.snx[s] * side;
      const nz0 = cor.snz[s] * side;
      // The street's axis leaves the road at node 30, turned by the slant.
      const dx = nx0 * Math.cos(slant) - nz0 * Math.sin(slant);
      const dz = nx0 * Math.sin(slant) + nz0 * Math.cos(slant);
      for (const e of [-1, 1]) {
        const ex = px + e * 3 * -dz;
        const ez = pz + e * 3 * dx;
        const r = mkKerbReturn(cor, { ex, ez, dx, dz, nx: e * -dz, nz: e * dx, side, radius: R, walk: 2, overlap: MK_LIMITS.mouthOverlap });
        const tag = `side ${side} slant ${slant} edge ${e}`;
        assert.ok(r, tag);
        close(Math.hypot(r.x1 - r.cx, r.z1 - r.cz), R, 1e-6, tag + ' |C - T1|');
        close(Math.hypot(r.x2 - r.cx, r.z2 - r.cz), R, 1e-6, tag + ' |C - T2|');
        // C is R beyond the carriageway edge and R from the street's edge; T1 on the edge, T2 on the street's edge.
        const nC = mkNearest(cor, r.cx, r.cz);
        assert.equal(nC.side, side, tag);
        close(nC.d - nC.w, R, 1e-6, tag + ' C beyond the edge');
        close((r.cx - ex) * e * -dz + (r.cz - ez) * e * dx, R, 1e-9, tag + ' C beside the street');
        const n1 = mkNearest(cor, r.x1, r.z1);
        close(n1.d - n1.w, 0, 1e-3, tag + ' T1 on the kerb line');
        close((r.x2 - ex) * e * -dz + (r.z2 - ez) * e * dx, 0, 1e-9, tag + ' T2 on the street edge');
        // The kit stops on a sample at most one sample from T1, away from the street.
        const v = r.kS * MK_LIMITS.samples;
        close(v, Math.round(v), 1e-9, tag + ' kS on a sample');
        assert.ok(Math.abs(r.kS - r.kT) < 1 / MK_LIMITS.samples + 1e-9, tag + ` kS ${r.kS} kT ${r.kT}`);
        assert.ok((r.kS - 30) * (r.kT - 30) >= 0 && Math.abs(r.kS - 30) >= Math.abs(r.kT - 30) - 1e-9, tag + ' beyond T1');
        // Fill and corner share the arc; every point is finite.
        assert.deepEqual(r.walk.right, r.fill.left);
        assert.ok(r.fill.left.length === r.fill.right.length && r.walk.left.length === r.walk.right.length);
        for (const list of [r.fill.left, r.fill.right, r.walk.left]) assert.ok(list.every(Number.isFinite), tag);
        for (let j = 0; j < r.walk.left.length; j += 3) {
          const nw = mkNearest(cor, r.walk.left[j], r.walk.left[j + 1]);
          assert.ok(nw.d - nw.w >= -1e-6, tag + ' the corner stays off the carriageway');
        }
      }
    }
  }
  // No arc fits: a radius inside the pavement, or a street edge running along the road.
  const s = 30 * MK_LIMITS.samples;
  const base = { ex: cor.sx[s] + cor.snx[s] * 9, ez: cor.sz[s] + cor.snz[s] * 9, side: 1, walk: 2, overlap: 0.6 };
  assert.equal(mkKerbReturn(cor, Object.assign({ dx: cor.snx[s], dz: cor.snz[s], nx: -cor.snz[s], nz: cor.snx[s], radius: 2 }, base)), null);
  assert.equal(mkKerbReturn(cor, Object.assign({ dx: cor.snz[s], dz: -cor.snx[s], nx: cor.snx[s], nz: cor.snz[s], radius: 5 }, base)), null);
});

/** Radius of a kerb return's fill, from three points of its arc. */
function arcRadius(f) {
  const L = f.left;
  const n = L.length / 3;
  const p = [1, Math.floor(n / 2), n - 1].map((i) => [L[3 * i], L[3 * i + 1]]);
  const [a, b, c] = p;
  const ab = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const bc = Math.hypot(b[0] - c[0], b[1] - c[1]);
  const ca = Math.hypot(c[0] - a[0], c[1] - a[1]);
  const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  return (ab * bc * ca) / (4 * area);
}

test('map kerb returns: a slanted street, a fork, two streets close together; the radius steps down', () => {
  const cor = corridorOf([[60, 0]], 60);
  const a = (40 * Math.PI) / 180;
  const world = {
    network: {
      edges: [
        street('road', 'primary', [0, 0, 590, 0], { lanesF: 2, lanesB: 2 }),
        // Meets the road at 40 degrees on its right: the acute corner stays square.
        street('slant', 'residential', [150, 0, 150 + 60 * Math.cos(a), 60 * Math.sin(a)]),
        // Two streets from one junction node: the corner between them stays square.
        street('forkA', 'residential', [300, 0, 270, 60]),
        street('forkB', 'residential', [300, 0, 330, 60]),
        // 6 m of kerb between two streets on the left: room for one smaller corner.
        street('nearA', 'residential', [450, 0, 450, -60]),
        street('nearB', 'residential', [462, 0, 462, -60]),
      ],
    },
    areas: { buildings: [] },
  };
  const base = { skipEdges: ['road'], chunkNodes: 16, kerbReturn: 6 };
  const fixed = mkPlanMap(world, cor, base);
  const plan = mkPlanMap(world, cor, Object.assign({ kerbReturnMin: 2.5 }, base));
  const total = (p) => p.stats.returns + Object.values(p.stats.square).reduce((s, n) => s + n, 0);
  assert.equal(fixed.stats.returns, 5);
  assert.deepEqual(fixed.stats.square, { acute: 1, blocked: 4 });
  assert.equal(plan.stats.returns, 6, 'the smaller radii fit one corner more');
  assert.deepEqual(plan.stats.square, { acute: 1, blocked: 3 });
  // Square corners are paved up to the street's edge, except the fork's
  // inner pair, whose pieces would lie on the other street.
  assert.equal(fixed.stats.paved, 3);
  assert.deepEqual(fixed.stats.unpaved, { blocked: 2 });
  assert.equal(plan.stats.paved, 2);
  assert.deepEqual(plan.stats.unpaved, { blocked: 2 });
  const sum = (o) => Object.values(o).reduce((s, n) => s + n, 0);
  for (const p of [fixed, plan]) {
    assert.equal(total(p), 2 * p.stats.mouths, 'every corner is counted once');
    assert.equal(p.stats.paved + sum(p.stats.unpaved), sum(p.stats.square), 'every square corner is paved or has a reason');
    assert.equal(p.stats.violations, 0);
    const cover = returnCover(p, cor);
    assert.deepEqual([cover.corners, cover.squares, cover.holes, cover.clashes], [p.stats.returns, p.stats.paved, 0, 0], cover.at.join('; '));
  }
  const byId = Object.fromEntries(plan.streets.map((st) => [st.id, st]));
  const corners = (id) =>
    byId[id].pieces
      .filter((p) => p.corner)
      .map((f) => [Math.round(f.left[0] * 1000) / 1000, Math.round(arcRadius(f) * 1000) / 1000])
      .sort((x, y) => x[0] - y[0]);
  // [kit end x, radius]: the slant's obtuse corner, the fork's outer corners,
  // the near streets' outer corners and, between them, nearA's at 5 m, which
  // stops 1 m short of nearB's edge (x 459).
  assert.deepEqual(corners('slant'), [[146, 6]]);
  assert.deepEqual(corners('forkA'), [[284, 6]]);
  assert.deepEqual(corners('forkB'), [[316, 6]]);
  assert.deepEqual(corners('nearA'), [[440, 6], [458, 5]]);
  assert.deepEqual(corners('nearB'), [[472, 6]]);
  // The slant's corner ends on the street's real edge, 3 m left of its axis.
  const f = byId.slant.pieces.find((p) => p.corner);
  const n = f.left.length;
  close((f.left[n - 3] - 150) * Math.sin(a) - f.left[n - 2] * Math.cos(a), -3, 0.01, 'T2 on the slant\'s edge');
  // Each gap ends on a sample: where a return's kit stops or, at a square
  // corner, the first sample past the street's edge.
  const r9 = (g) => g.map((k) => Math.round(k * 1e9) / 1e9);
  assert.deepEqual(plan.gaps.right.map(r9), [[14.6, 16.2], [28.4, 31.6]]);
  assert.deepEqual(fixed.gaps.left.map(r9), [[44, 45.4], [45.8, 47.2]]);
  assert.deepEqual(plan.gaps.left.map(r9), [[44, 47.2]]);
  // A square corner's piece: from the street's edge across the pavement to
  // the gap's end, [x0, x1, |z| from the carriageway's edge to the pavement's].
  const squares = (p, id) =>
    p.streets.find((st) => st.id === id).walks.filter((w) => w.square).map((w) => {
      const xs = [];
      const zs = [];
      for (const L of [w.left, w.right]) {
        for (let j = 0; j < L.length; j += 3) {
          xs.push(L[j]);
          zs.push(Math.abs(L[j + 1]));
        }
      }
      return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)].map((v) => Math.round(v * 100) / 100);
    });
  assert.deepEqual(squares(plan, 'slant'), [[158.34, 162, 3.5, 5.5]]);
  assert.deepEqual([squares(fixed, 'nearA'), squares(fixed, 'nearB')], [[[453, 454, 3.5, 5.5]], [[458, 459, 3.5, 5.5]]]);
  assert.deepEqual([squares(plan, 'nearA'), squares(plan, 'nearB')], [[], [[458, 459, 3.5, 5.5]]]);
  // The slant's edge is straightened through the piece's two points on it.
  const sq = byId.slant.walks.find((w) => w.square);
  const edges = byId.slant.pieces.filter((p) => !p.corner).flatMap((p) => [p.left, p.right]);
  const onEdge = (x, z) => edges.some((L) => L.some((v, j) => j % 3 === 0 && Math.hypot(L[j] - x, L[j + 1] - z) < 1e-9));
  assert.ok(onEdge(sq.right[0], sq.right[1]) && onEdge(sq.right[3], sq.right[4]), 'the street\'s edge meets the piece');
  assert.deepEqual(sq.caps, ['skirt', null], 'a skirt where the piece meets the street, the kit\'s kerb at the other end');
  const walk = mkArrays();
  assert.ok(mkWalkArrays(walk, byId.slant, () => 0) > 0);
  assertMesh(walk);
  // A corner's fill carries no lane lines, even beside a marked street.
  const marked = Object.assign({}, byId.slant, { marked: true, lanes: 2, oneway: false });
  const road = mkRoadArrays();
  mkStreetArrays(road, marked, () => 0, {});
  let plain = 0;
  for (let i = 0; i < road.lanes.length / 3; i++) if (road.lanes[3 * i] === MK_PLAIN[0]) plain += 1;
  assert.equal(plain, 2 * (n / 3), 'the fill\'s vertices, and only those, are plain');
});

test('the plan is the same every time', () => {
  const a = syntheticPlan().plan;
  const b = syntheticPlan().plan;
  const strip = (p) => JSON.stringify({ b: p.buildings, s: p.streets, g: p.gaps, c: [...p.chunks], st: p.stats });
  assert.equal(strip(a), strip(b));
});

test('building form: tagged height, levels, kind defaults, roofs', () => {
  assert.equal(mkKindClass('house'), 'house');
  assert.equal(mkKindClass('garage'), 'small');
  assert.equal(mkKindClass('nonsense'), 'block');
  assert.equal(mkKindClass(undefined), 'block');
  const f = (b, profile, area) => mkBuildingForm(Object.assign({ id: 'w9', kind: 'yes', h: null, levels: null, roof: null }, b), profile || 'urban', area || 200);
  assert.deepEqual([f({ h: 215 }).height, f({ h: 215 }).source], [21.5, 'tagged']);
  assert.deepEqual([f({ levels: 4 }).height, f({ levels: 4 }).source, f({ levels: 4 }).storeys], [12.5, 'levels', 4]);
  assert.equal(f({ h: 5000 }).height, 120, 'clamped');
  assert.equal(f({ kind: 'garage' }).storeys, 1);
  assert.equal(f({ kind: 'house' }).roof, 'gabled');
  assert.equal(f({ roof: 'hipped' }).roof, 'hipped');
  assert.equal(f({ roof: 'flat', kind: 'house' }).roof, 'flat');
  assert.ok(f({}, 'urban').storeys >= 3, 'town blocks are 3-5 storeys');
  assert.ok(f({}, 'urban', 40).storeys <= 2, 'a small block is low');
  assert.deepEqual(f({}), f({}), 'the same building, the same form');
});

// --- meshes ----------------------------------------------------------------------------

function vec(a, i) {
  return [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
}

/** Every triangle faces its first vertex's normal; indices in range. */
function assertMesh(g) {
  const nv = g.positions.length / 3;
  assert.equal(g.normals.length, g.positions.length);
  assert.equal(g.indices.length % 3, 0);
  for (const i of g.indices) assert.ok(i >= 0 && i < nv, 'index ' + i);
  for (let t = 0; t < g.indices.length; t += 3) {
    const [a, b, c] = [vec(g.positions, g.indices[t]), vec(g.positions, g.indices[t + 1]), vec(g.positions, g.indices[t + 2])];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(cr[0], cr[1], cr[2]);
    assert.ok(len > 1e-9, 'no degenerate triangles');
    const n = vec(g.normals, g.indices[t]);
    assert.ok((cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2]) / len > 0.5, `triangle ${t / 3} faces its normal`);
  }
}

function planBuilding(outer, form, holes) {
  const tris = [];
  // Fan from vertex 0 (the test rings are convex).
  for (let i = 1; i + 1 < outer.length / 2; i++) tris.push(outer[0], outer[1], outer[2 * i], outer[2 * i + 1], outer[2 * i + 2], outer[2 * i + 3]);
  return { id: 'w77', kind: 'yes', outer, holes: holes || [], tris, profile: 'urban', form: Object.assign({ cls: 'block', storeys: 3, height: 9.5, roof: 'flat', hash: 0x9e3779b9 }, form || {}) };
}

test('a flat-roofed block: walls out, per-storey bands, plinth into the ground, roof up', () => {
  const b = planBuilding([100, 10, 120, 10, 120, 22, 100, 22]);
  const out = mkArrays();
  const tris = mkBuildingArrays(out, b, { base: 50, low: 49.8 }, { originX: 100, originZ: 10 });
  assert.equal(tris, out.indices.length / 3);
  assertMesh(out);
  const nv = out.positions.length / 3;
  const ys = [];
  let gained = false;
  for (let i = 0; i < nv; i++) {
    const p = vec(out.positions, i);
    const n = vec(out.normals, i);
    const c = vec(out.colours, i);
    ys.push(p[1]);
    if (n[1] === 0) {
      // A wall: facing away from the footprint's centre (10, 6 in local metres).
      assert.ok(n[0] * (p[0] - 10) + n[2] * (p[2] - 6) > 0, `wall normal at ${p}`);
      for (const v of c) assert.ok(v >= 0 && v <= MK_WALL_GAIN, 'gained colour');
      if (c.some((v) => v > 1)) gained = true;
    } else {
      assert.deepEqual(n, [0, 1, 0]);
      close(p[1], 50 + 9.5, 1e-9, 'roof height');
    }
    const u = out.uvs[2 * i + 1];
    assert.ok(u >= 0 && u <= 1, 'v inside the atlas');
  }
  assert.ok(gained, 'walls carry MK_WALL_GAIN');
  close(Math.min(...ys), 49.8 - 0.6, 1e-9, 'plinth into the lowest ground');
  // Walls: 4 sides x (plinth + 3 storeys) quads; roof: the footprint's 2 triangles.
  assert.equal(tris, 4 * 4 * 2 + 2);
  // Each storey band maps one atlas band: v spans exactly mkBandV of some band.
  const bandVs = new Set();
  for (let i = 0; i < MK_ATLAS.height / MK_ATLAS.band; i++) for (const v of mkBandV(i)) bandVs.add(v.toFixed(9));
  for (let i = 0; i < nv; i++) if (out.normals[3 * i + 1] === 0) assert.ok(bandVs.has(out.uvs[2 * i + 1].toFixed(9)), 'band edge');
});

test('a gabled house: slopes up, gables out, ridge above the eaves; courtyards face in', () => {
  const b = planBuilding([0, 0, 12, 0, 12, 8, 0, 8], { cls: 'house', storeys: 2, height: 6.5, roof: 'gabled' });
  const out = mkArrays();
  mkBuildingArrays(out, b, { base: 0, low: 0 }, {});
  assertMesh(out);
  const maxY = Math.max(...out.positions.filter((_v, i) => i % 3 === 1));
  assert.ok(maxY > 6.5 + 2, `ridge at ${maxY}`);
  let slopes = 0;
  for (let i = 0; i < out.positions.length / 3; i++) {
    const n = vec(out.normals, i);
    if (n[1] > 0 && n[1] < 0.99) slopes++;
  }
  assert.ok(slopes >= 8, 'two sloped faces');
  // A block round a courtyard: the courtyard's walls face into it.
  const outer = [0, 0, 30, 0, 30, 30, 0, 30];
  const hole = [10, 10, 20, 10, 20, 20, 10, 20];
  const c = planBuilding(outer, {}, [hole]);
  c.tris = []; // the roof is not under test here
  const g = mkArrays();
  mkBuildingArrays(g, c, { base: 0, low: 0 }, {});
  assertMesh(g);
  let inner = 0;
  for (let i = 0; i < g.positions.length / 3; i++) {
    const p = vec(g.positions, i);
    const n = vec(g.normals, i);
    const inHole = p[0] >= 10 && p[0] <= 20 && p[2] >= 10 && p[2] <= 20;
    if (!inHole || n[1] !== 0) continue;
    inner++;
    assert.ok(n[0] * (15 - p[0]) + n[2] * (15 - p[2]) > 0, 'courtyard wall faces in');
  }
  assert.ok(inner > 0);
});

test('windows: lit panes per band, storeys shifted by whole bays, counted per facade', () => {
  const B = MK_ATLAS.bands;
  assert.ok(Object.isFrozen(MK_WINDOWS));
  assert.deepEqual(Object.keys(MK_WINDOWS).map(Number), [B.plasterA, B.plasterB, B.oldTown, B.brick, B.shop, B.office, B.industrial, B.house, B.door, B.church]);
  const bay = MK_ATLAS.width / MK_ATLAS.bays;
  for (const [band, w] of Object.entries(MK_WINDOWS)) {
    assert.ok(Object.isFrozen(w) && Object.isFrozen(w.panes) && Object.isFrozen(w.lit));
    assert.equal(w.panes.length, w.lit.length, 'band ' + band);
    assert.ok(w.step === 1 || w.step === 2);
    for (const p of w.panes) {
      // Inside the atlas and inside the band (its gutters are 4 px).
      assert.ok(p[0] >= 0 && p[0] + p[2] <= MK_ATLAS.width, `band ${band}: pane ${p}`);
      assert.ok(p[1] >= MK_ATLAS.gutter && p[1] + p[3] <= MK_ATLAS.band - MK_ATLAS.gutter, `band ${band}: pane ${p}`);
    }
    // Shifting by whole steps keeps panes on panes, so windows stay one above
    // another (the door band is a ground floor with no windows of its own above).
    const at = new Set(w.panes.map((p) => p.join()));
    if (Number(band) !== B.door) for (const p of w.panes) assert.ok(at.has([(p[0] + w.step * bay) % MK_ATLAS.width, p[1], p[2], p[3]].join()), `band ${band}: pane ${p}`);
    const share = w.lit.reduce((a, b) => a + b, 0) / w.lit.length;
    assert.ok(share >= 0.25 && share <= 0.75, `band ${band}: ${share} lit`);
  }
  // Shifts: whole bays, multiples of the step, all of them used, fixed per building and storey.
  for (const step of [1, 2]) {
    const seen = new Set();
    for (let h = 0; h < 200; h++) {
      for (let s = 0; s < 6; s++) {
        const v = mkStoreyShift(h * 0x9e3779b9, s, step);
        assert.ok(Number.isInteger(v) && v >= 0 && v < MK_ATLAS.bays && v % step === 0);
        assert.equal(mkStoreyShift(h * 0x9e3779b9, s, step), v);
        seen.add(v);
      }
    }
    assert.equal(seen.size, MK_ATLAS.bays / step);
  }
  // Storeys of one building do not all shift alike.
  const shifts = new Set([0, 1, 2, 3, 4, 5].map((s) => mkStoreyShift(0x1234567, s, 1)));
  assert.ok(shifts.size > 1);
  // An office block counts its panes, some of them lit.
  const b = planBuilding([0, 0, 24, 0, 24, 12, 0, 12], { cls: 'office', storeys: 4, height: 12.5 });
  const windows = { panes: 0, lit: 0 };
  mkBuildingArrays(mkArrays(), b, { base: 0, low: 0 }, { windows });
  assert.ok(windows.panes > 0 && windows.lit > 0 && windows.lit < windows.panes, JSON.stringify(windows));
  // Without the option nothing is counted, and the mesh is the same.
  const a1 = mkArrays();
  const a2 = mkArrays();
  mkBuildingArrays(a1, b, { base: 0, low: 0 }, {});
  mkBuildingArrays(a2, b, { base: 0, low: 0 }, { windows: { panes: 0, lit: 0 } });
  assert.deepEqual(a1.uvs, a2.uvs);
});

test('street ribbons face up in the road material; sidewalks kerb toward the street', () => {
  const { plan } = syntheticPlan();
  const st = plan.streets[0];
  const road = mkRoadArrays();
  const tris = mkStreetArrays(road, st, () => 50.03, {});
  assert.ok(tris > 0);
  assertMesh(road);
  for (let i = 0; i < road.positions.length / 3; i++) {
    assert.equal(road.positions[3 * i + 1], 50.03);
    assert.deepEqual(vec(road.normals, i), [0, 1, 0]);
    assert.deepEqual(vec(road.lanes, i), [...MK_PLAIN], 'unmarked: no line lands on it');
    assert.ok([0.3, 0.4].includes(road.uvs[2 * i]));
  }
  // A marked street carries its half-width, lanes and divider.
  const marked = Object.assign({}, st, { marked: true, lanes: 2, oneway: false });
  const r2 = mkRoadArrays();
  mkStreetArrays(r2, marked, () => 0, {});
  assert.deepEqual(vec(r2.lanes, 0), [3, 2, 0]);
  assert.deepEqual([r2.uvs[0], r2.uvs[2]], [0, 1]);
  // Sidewalks: tops at kerb height, kerb faces toward the street (x = 200), skirts away.
  const out = mkArrays();
  mkWalkArrays(out, st, () => 50, {}, 0.1);
  assertMesh(out);
  let kerbs = 0;
  let skirts = 0;
  for (let i = 0; i < out.positions.length / 3; i++) {
    const p = vec(out.positions, i);
    const n = vec(out.normals, i);
    const c = vec(out.colours, i);
    if (n[1] === 1) {
      close(p[1], 50.1, 1e-9, 'walk top');
      continue;
    }
    const toStreet = Math.sign(200 - p[0]);
    if (c[0] === 0.62) {
      kerbs++;
      assert.equal(Math.sign(n[0]), toStreet, 'kerb faces the street');
    } else {
      skirts++;
      assert.equal(Math.sign(n[0]), -toStreet, 'skirt faces out');
    }
  }
  assert.ok(kerbs > 0 && skirts > 0);
});

// --- the committed packs ------------------------------------------------------------

test('fixture-town: every kept footprint clears the road, chunks hold everything once', () => {
  const { cor, plan } = planChain('maps/fixture-town-01/2026.12', 'worlds/fixture-town/2026.12');
  assert.equal(plan.stats.violations, 0);
  // All 14 corners rounded at 6 m (the one beside another street's centre
  // line stays off that street as drawn).
  assert.equal(plan.stats.returns, 14);
  assert.deepEqual(plan.stats.square, {});
  assert.deepEqual([plan.stats.paved, plan.stats.unpaved], [0, {}]);
  const cover = returnCover(plan, cor);
  assert.deepEqual([cover.holes, cover.clashes], [0, 0], cover.at.join('; '));
  assert.ok(plan.buildings.length > 0, 'the fixture has buildings by the road');
  assert.ok(assertClear(plan, cor) > 0);
  assertChunks(plan);
});

test('Ingolstadt: the pinned route\'s plan (counts change only with MK_PLAN_VERSION)', () => {
  const { C, cor, plan } = planChain('maps/ingolstadt-01/2026.12', 'worlds/ingolstadt-01/2026.12');
  assert.equal(MK_PLAN_VERSION, 3);
  assert.ok(cor.nodes > C.routeEndNode, 'the corridor runs on past the route end');
  const s = plan.stats;
  assert.deepEqual(
    { near: s.near, kept: s.kept, shrunk: s.shrunk, dropped: s.dropped, streets: s.streets, pieces: s.pieces, walks: s.walks, mouths: s.mouths, violations: s.violations },
    { near: 774, kept: 768, shrunk: 0, dropped: 6, streets: 319, pieces: 402, walks: 354, mouths: 66, violations: 0 },
  );
  // 78 of the 132 corners rounded (the fills join the pieces, the paved
  // corners the walks); the rest stay square, by reason (worlds-plan V.10).
  assert.equal(s.returns, 78);
  assert.deepEqual(s.square, { bent: 11, acute: 10, blocked: 26, arc: 3, short: 4 });
  // Of the 54 square corners, 13 are paved (12 pieces, one of them between
  // two streets); the others lie where the road has no pavement (open), at
  // the corridor's first node (end), or on an edge that runs on along the
  // pavement (reach).
  assert.equal(s.paved, 13);
  assert.deepEqual(s.unpaved, { open: 39, reach: 1, end: 1 });
  assert.deepEqual([plan.gaps.left.length, plan.gaps.right.length], [36, 21]);
  assert.equal(cor.nodes, 432);
  assert.equal(plan.chunks.size, 22);
  assert.ok(assertClear(plan, cor) > 10000, 'outline points within reach of the road');
  assertChunks(plan);
  // The route's own edges are never drawn as side streets.
  const own = new Set(C.edges.list.map((e) => e[0]));
  assert.ok(plan.streets.every((st) => !own.has(st.id)));
});

test('Ingolstadt: kerb returns of 6 m, down to 2.5 m where crowded, cover the pavement with no hole or clash', () => {
  const { C, cor, plan, world } = planChain('maps/ingolstadt-01/2026.12', 'worlds/ingolstadt-01/2026.12');
  const radii = {};
  for (const st of plan.streets) {
    for (const p of st.pieces) {
      if (!p.corner) continue;
      const r = Math.round(arcRadius(p) * 2) / 2;
      radii[r] = (radii[r] || 0) + 1;
    }
  }
  assert.deepEqual(radii, { 6: 63, 5: 1, 4.5: 4, 4: 1, 3.5: 3, 3: 5, 2.5: 1 });
  const cover = returnCover(plan, cor);
  assert.equal(cover.corners, 78);
  assert.equal(cover.squares, 12);
  assert.ok(cover.points > 15000, String(cover.points));
  assert.deepEqual([cover.holes, cover.clashes], [0, 0], cover.at.join('; '));
  // At 6 m only, 15 corners fewer: a smaller arc ends nearer the road, before
  // a bending street leaves its line, and fits between close neighbours.
  const fixed = mkPlanMap(world, cor, { skipEdges: C.edges.list.map((e) => e[0]), chunkNodes: 16, kerbReturn: MAP_RETURN });
  assert.equal(fixed.stats.returns, 63);
  assert.deepEqual(fixed.stats.square, { bent: 30, blocked: 28, acute: 2, arc: 4, short: 4, crowded: 1 });
  assert.equal(fixed.stats.paved, 20);
  assert.deepEqual(fixed.stats.unpaved, { open: 45, reach: 1, end: 2, bent: 1 });
  const sum = (o) => Object.values(o).reduce((t, n) => t + n, 0);
  for (const p of [plan, fixed]) assert.equal(p.stats.paved + sum(p.stats.unpaved), sum(p.stats.square), 'every square corner is paved or has a reason');
  const fixedCover = returnCover(fixed, cor);
  assert.deepEqual([fixedCover.holes, fixedCover.clashes], [0, 0], fixedCover.at.join('; '));
});
