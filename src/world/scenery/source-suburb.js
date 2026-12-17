// Suburb source of the map layer (worlds-plan.md §4.10, WP18): the detached
// houses and cul-de-sacs beside a suburban world's collector.
//
// The suburb plan (packages/world-plan/src/suburb/plan.js) works in its own
// frame, node 0 at the origin heading +z, chunk by chunk from the seed and
// the collector's steers. The live road is the same road (the same
// recurrence, the same steers) from wherever the engine put node 0, so one
// rigid motion maps the plan onto it: `align(node)` takes it from the first
// live node the facade sees after the engine starts a road. Chunks are then
// moved into world coordinates once, as they are planned, and kept until the
// car has left them SC_SUBURB_KEEP nodes behind (prune).
//
// The facade plans a chunk when the engine creates its nodes (planTo), which
// is the midline's horizon, well ahead of the terrain the engine decorates:
// every footprint and cul-de-sac is in the clear raster before a tree could
// stand in it (onChunk), and in the paving index before grass could grow on
// it (pavedAt). The map layer (build-buildings.js) streams the same chunks
// round the car (wanted, items), and the kerb kit cuts each cul-de-sac's
// mouth (gapAt).
//
// An urban world (WP19) uses the same source with its own plan
// (createUrbanSource, source-urban.js): opts.plan is the plan, and a chunk's
// cross streets come as paving capsules (`paves`) instead of a cul-de-sac's
// axis.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

import { createSuburbPlan, SUBURB_PLAN_VERSION, SUBURB_RULES } from '../../../packages/world-plan/src/suburb/plan.js';

/** Grass keeps this far off a cul-de-sac's paving (m): a blade lands up to half a metre from its vertex. */
const SC_SUBURB_PAVE_PAD = 0.75;
/** Cells of the paving index (m). */
const SC_SUBURB_PAVE_CELL = 64;
/** Chunks the car has left this many nodes behind are forgotten. */
const SC_SUBURB_KEEP = 300;

function scSuburbNow() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

function scSuburbWrap(a) {
  if (a < -Math.PI) return a + Math.PI * 2;
  if (a > Math.PI) return a - Math.PI * 2;
  return a;
}

/**
 * Suburb source for a seed. opts: { seed, steerAt(k), widthAt(k), outerAt(k)
 * } as createSuburbPlan, plus onChunk(c, chunk) called once per chunk as it
 * is moved into world coordinates (the facade marks its footprints in the
 * clear raster), and optionally plan (another plan with the suburb plan's
 * chunk / hash / gapAt / poseAt, such as the urban plan) and kind (its name
 * in state()). Returns the source the map layer and the facade read:
 *
 *   plan               the suburb plan (its own frame)
 *   chunkNodes         nodes per chunk
 *   align(node)        take the plan's placement from a live node (once)
 *   aligned()          true once placed
 *   unalign()          the engine starts another road: forget the placement
 *                      and every chunk
 *   planTo(k, from)    plan every chunk up to the one holding node k, from
 *                      the chunk holding node `from` on (the first call)
 *   prune(k)           forget chunks the car at node k has left behind
 *   gapAt(side, k)     a cul-de-sac's mouth at fractional node k on that side
 *   pavedAt(x, z)      world (x, z) lies on (or SC_SUBURB_PAVE_PAD from) a
 *                      cul-de-sac's street, sidewalk or turning circle
 *   wanted(k, ahead, behind)  chunks in range of the car at node k
 *   items(c)           { buildings, streets, k1 } of chunk c in world
 *                      coordinates, or null
 *   findBuilding(id)   { b, c } of a planned building, or null
 *   hashes(from, to)   chunk hashes of the plan (its own frame)
 *   state()            counts for WorldRoads.scenery.state().map
 *   adopt(other, k)    a live journey edit: take over another source's
 *                      placement and its chunks ending before node k (their
 *                      road is the same), calling onChunk for each again;
 *                      chunks after them are planned anew from this source's
 *                      plan (which sees the edited road). Returns the count
 */
function createSuburbSource(opts) {
  const o = opts || {};
  const plan = o.plan || createSuburbPlan(o);
  const kind = typeof o.kind === 'string' ? o.kind : 'suburb';
  const version = typeof plan.version === 'number' ? plan.version : SUBURB_PLAN_VERSION;
  const cn = plan.chunkNodes;
  // A chunk's k1 is at most this many nodes past its first node (the
  // suburb's: its window's end, 80 nodes on; the urban plan says its own).
  const reach = typeof plan.reach === 'number' && plan.reach > 0 ? plan.reach : 80;
  const S = SUBURB_RULES.stubs;
  const onChunk = typeof o.onChunk === 'function' ? o.onChunk : null;
  // world = W + R(theta) (local - L)
  let T = null;
  // c -> chunk in world coordinates.
  const chunks = new Map();
  // Paving index: cell key -> shapes { c, px, pz, qx, qz, r1, bx, bz, r2 }.
  const pave = new Map();
  let first = null;
  let last = -1;
  const stats = { aligned: 0, planned: 0, pruned: 0, planMs: 0, maxPlanMs: 0, violations: 0, houses: 0, stubs: 0, buildings: 0, streets: 0 };

  const key = (ix, iz) => (ix + 1048576) * 2097152 + (iz + 1048576);

  function toWorld(x, z) {
    const dx = x - T.lx;
    const dz = z - T.lz;
    return [T.wx + T.ca * dx - T.sa * dz, T.wz + T.sa * dx + T.ca * dz];
  }

  /** A flat [x, z, (extra...)] list moved into world coordinates. */
  function moved(list, stride) {
    const out = list.slice();
    for (let i = 0; i + 1 < out.length; i += stride) {
      const p = toWorld(list[i], list[i + 1]);
      out[i] = p[0];
      out[i + 1] = p[1];
    }
    return out;
  }

  function movedBuilding(b) {
    return Object.assign({}, b, {
      outer: moved(b.outer, 2),
      holes: (b.holes || []).map((h) => moved(h, 2)),
      tris: moved(b.tris, 2),
      form: Object.assign({}, b.form),
    });
  }

  function movedStreet(st) {
    return Object.assign({}, st, {
      pieces: st.pieces.map((p) => ({ left: moved(p.left, 3), right: moved(p.right, 3), mouths: p.mouths.map((m) => Object.assign({}, m)) })),
      walks: st.walks.map((w) => ({ side: w.side, left: moved(w.left, 3), right: moved(w.right, 3) })),
    });
  }

  function addPave(shape) {
    const r = Math.max(shape.r1, shape.r2) + SC_SUBURB_PAVE_PAD;
    const x0 = Math.floor((Math.min(shape.px, shape.qx, shape.bx) - r) / SC_SUBURB_PAVE_CELL);
    const x1 = Math.floor((Math.max(shape.px, shape.qx, shape.bx) + r) / SC_SUBURB_PAVE_CELL);
    const z0 = Math.floor((Math.min(shape.pz, shape.qz, shape.bz) - r) / SC_SUBURB_PAVE_CELL);
    const z1 = Math.floor((Math.max(shape.pz, shape.qz, shape.bz) + r) / SC_SUBURB_PAVE_CELL);
    for (let i = x0; i <= x1; i++) {
      for (let j = z0; j <= z1; j++) {
        const k = key(i, j);
        let list = pave.get(k);
        if (!list) pave.set(k, (list = []));
        list.push(shape);
      }
    }
  }

  /** Plan chunk c and move it into world coordinates (once). */
  function place(c) {
    if (chunks.has(c)) return chunks.get(c);
    const t0 = scSuburbNow();
    const ch = plan.chunk(c);
    if (!ch) return null;
    const rec = {
      c,
      k0: ch.k0,
      k1: ch.k1,
      buildings: ch.buildings.map(movedBuilding),
      streets: ch.streets.map(movedStreet),
      stub: null,
      // Urban cross streets as paving capsules (world coordinates).
      paves: [],
      houses: ch.stats.houses || 0,
      violations: ch.stats.violations,
    };
    // Urban cross streets: one capsule each, from the road's edge to the far end.
    for (const pv of ch.paves || []) {
      const P = toWorld(pv.px, pv.pz);
      const Q = toWorld(pv.qx, pv.qz);
      const shape = { c, px: P[0], pz: P[1], qx: Q[0], qz: Q[1], r1: pv.r, bx: Q[0], bz: Q[1], r2: 0 };
      rec.paves.push(shape);
      addPave(shape);
      stats.streets += 1;
    }
    if (ch.axis) {
      // The cul-de-sac's paving as two shapes: the street with its sidewalks
      // (from the collector's centre to the turning circle) and the circle.
      const ax = ch.axis;
      const P = toWorld(ax.px, ax.pz);
      const Q = toWorld(ax.cx, ax.cz);
      const B = toWorld(ax.bx, ax.bz);
      rec.stub = { c, px: P[0], pz: P[1], qx: Q[0], qz: Q[1], r1: S.halfWidth + S.walk, bx: B[0], bz: B[1], r2: S.bulb + S.walk };
      addPave(rec.stub);
      stats.stubs += 1;
    }
    chunks.set(c, rec);
    stats.planned += 1;
    stats.houses += rec.houses;
    stats.buildings += rec.buildings.length;
    stats.violations += rec.violations;
    const ms = scSuburbNow() - t0;
    stats.planMs += ms;
    if (ms > stats.maxPlanMs) stats.maxPlanMs = Math.round(ms * 100) / 100;
    if (onChunk) {
      try {
        onChunk(c, rec);
      } catch (e) {
        console.error('WorldRoads: suburb chunk ' + c + ' not marked', e);
      }
    }
    return rec;
  }

  function segDist(ax, az, bx, bz, x, z) {
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(ax + t * dx - x, az + t * dz - z);
  }

  return {
    plan,
    kind,
    chunkNodes: cn,
    version,
    seed: plan.seed,
    align(node) {
      if (T || !node || !node.p || !Number.isInteger(node.i) || node.i < 0) return false;
      const wx = node.p.x;
      const wz = node.p.z;
      if (!isFinite(wx) || !isFinite(wz) || !isFinite(node.a)) return false;
      const l = plan.poseAt(node.i);
      const th = scSuburbWrap(node.a - l.a);
      T = { ca: Math.cos(th), sa: Math.sin(th), lx: l.x, lz: l.z, wx, wz, node: node.i, theta: th };
      stats.aligned += 1;
      return true;
    },
    aligned: () => !!T,
    _snapshot: () => ({ T: T, chunks: chunks, first: first, last: last }),
    adopt(other, k) {
      const snap = other && typeof other._snapshot === 'function' ? other._snapshot() : null;
      if (!snap || !snap.T) return 0;
      T = Object.assign({}, snap.T);
      chunks.clear();
      pave.clear();
      first = snap.first;
      last = first === null ? -1 : first - 1;
      let n = 0;
      const kept = [...snap.chunks.entries()].filter(([, rec]) => rec.k1 < k).sort((a, b) => a[0] - b[0]);
      for (const [c, rec] of kept) {
        chunks.set(c, rec);
        if (rec.stub) addPave(rec.stub);
        for (const p of rec.paves) addPave(p);
        if (c > last) last = c;
        n += 1;
        if (onChunk) {
          try {
            onChunk(c, rec);
          } catch (e) {
            console.error('WorldRoads: suburb chunk ' + c + ' not marked', e);
          }
        }
      }
      return n;
    },
    unalign() {
      T = null;
      chunks.clear();
      pave.clear();
      first = null;
      last = -1;
    },
    planTo(k, from) {
      if (!T || !(k >= 0)) return 0;
      if (first === null) {
        first = Math.max(0, Math.floor(Math.max(0, from) / cn));
        last = first - 1;
      }
      const target = Math.floor(k / cn);
      let n = 0;
      while (last < target) {
        last += 1;
        if (place(last)) n += 1;
      }
      return n;
    },
    prune(k) {
      if (!(k >= 0)) return 0;
      let removed = 0;
      for (const [c, rec] of chunks) {
        if (rec.k1 >= k - SC_SUBURB_KEEP) continue;
        chunks.delete(c);
        removed += 1;
      }
      if (removed) {
        for (const [kk, list] of pave) {
          const keep = list.filter((s) => chunks.has(s.c));
          if (keep.length) pave.set(kk, keep);
          else pave.delete(kk);
        }
        stats.pruned += removed;
      }
      return removed;
    },
    gapAt: (side, k) => plan.gapAt(side, k),
    pavedAt(x, z) {
      if (!pave.size) return false;
      const list = pave.get(key(Math.floor(x / SC_SUBURB_PAVE_CELL), Math.floor(z / SC_SUBURB_PAVE_CELL)));
      if (!list) return false;
      for (const s of list) {
        if (segDist(s.px, s.pz, s.qx, s.qz, x, z) <= s.r1 + SC_SUBURB_PAVE_PAD) return true;
        if (Math.hypot(s.bx - x, s.bz - z) <= s.r2 + SC_SUBURB_PAVE_PAD) return true;
      }
      return false;
    },
    wanted(k, ahead, behind) {
      if (!T) return [];
      const out = [];
      // A chunk's k1 is at most `reach` nodes past its start.
      // Chunks before the first planned one were never cleared of trees: left out.
      if (first === null) return out;
      const c0 = Math.max(first, Math.floor((k - behind - reach - cn) / cn));
      const c1 = Math.floor((k + ahead) / cn);
      for (let c = c0; c <= c1; c++) {
        // Planned already when the engine created its nodes; planned now otherwise.
        const rec = chunks.get(c) || place(c);
        if (!rec || rec.k1 < k - behind) continue;
        if (rec.buildings.length || rec.streets.length) out.push(c);
      }
      return out;
    },
    items(c) {
      const rec = chunks.get(c);
      return rec ? { buildings: rec.buildings, streets: rec.streets, k1: rec.k1 } : null;
    },
    findBuilding(id) {
      for (const [c, rec] of chunks) {
        const b = rec.buildings.find((x) => x.id === id);
        if (b) return { b, c };
      }
      return null;
    },
    hashes(from, to) {
      const out = [];
      for (let c = from; c <= to; c++) out.push(plan.hash(c));
      return out;
    },
    state() {
      let buildings = 0;
      let streets = 0;
      let violations = 0;
      for (const rec of chunks.values()) {
        buildings += rec.buildings.length;
        streets += rec.streets.length;
        violations += rec.violations;
      }
      return {
        kind,
        version,
        seed: plan.seed,
        chunkNodes: cn,
        aligned: T ? { node: T.node, theta: T.theta } : null,
        planned: first === null ? null : { from: first, to: last },
        chunks: chunks.size,
        buildings: { kept: buildings },
        streets: { streets },
        planMs: Math.round(stats.planMs * 10) / 10,
        maxPlanMs: stats.maxPlanMs,
        totals: { chunks: stats.planned, buildings: stats.buildings, houses: stats.houses, stubs: stats.stubs, streets: stats.streets, pruned: stats.pruned, violations: stats.violations },
        // Kept footprints closer to the road than the clearance rule, in the chunks held.
        violations,
      };
    },
  };
}
