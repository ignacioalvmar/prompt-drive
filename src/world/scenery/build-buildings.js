// Map layer of the scenery (worlds-plan.md §4.8): a suburban world's houses
// and cul-de-sacs (WP18) and an urban world's street wall, cross streets and
// paving (WP19), streamed along the road.
//
// A source sorts everything into chunks of 16 nodes and records for each the
// last node any of it is within range of (k1): a suburban or urban world's
// plan (source-suburb.js, source-urban.js) by the stretch of road it lines. A chunk is in range from `ahead` nodes before its first
// node until the car is `behind` nodes past its k1, so a building the road
// passes twice stays up in between. The layer asks the source for the chunks
// in range (wanted(k, ahead, behind)) and for a chunk's buildings and streets
// in world coordinates (items(c)). A chunk is at most two meshes (two draw
// calls):
//
//   buildings and sidewalks  one Lambert material with vertex colours, the
//                            facade atlas (atlas.js) as its map and the
//                            lit-window twin as its emissive map; the
//                            emissive intensity follows the sun, so windows
//                            glow at night without adding a light
//   street ribbons           the engine's own road material, with the uv and
//                            laneParam attributes its marking shader reads,
//                            so asphalt and markings match the road
//
// Building a chunk is cut into items (one building, one street ribbon piece
// or one sidewalk each), run against a time budget of SC_MAP_BUDGET_MS per
// frame while driving (SC_MAP_WARM_MS until the first range has been built,
// while the game loads), so no frame pays for a whole chunk. An item that
// would overrun the budget, by its ground samples and the measured time per
// sample of its kind (a building, a ribbon piece, a sidewalk), waits for the
// next frame. Making a chunk's meshes is cut into steps too
// (WP26): one typed array each, then each mesh, by the measured time per
// float. A frame that still runs over SC_MAP_SLOW_MS is counted
// (stats.slow) and kept (stats.slowFrames) with what it spent its time on.
//
// Heights: the ground under each footprint (its lowest and highest point),
// read from the engine's near terrain or heightmap (the engine's height
// lookups cost about 7.5 µs each, most of an item's time).
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

import { mkArrays, mkRoadArrays, mkBuildingArrays, mkStreetArrays, mkWalkArrays, MK_WALL_GAIN } from '../../../packages/world-plan/src/mapkit/mesh.js';
import { MK_LIMITS } from '../../../packages/world-plan/src/mapkit/plan.js';

/** Range of the map layer in nodes: behind the car's node and ahead of it. */
const SC_MAP_LAYOUT = Object.freeze({ behind: 16, ahead: 80 });
/** Build work per frame while driving, and while the first range is built (ms). */
const SC_MAP_BUDGET_MS = 2;
const SC_MAP_WARM_MS = 40;
/** A frame of the layer longer than this (ms, once warm) is slow: counted and kept (stats.slow). */
const SC_MAP_SLOW_MS = 4;
/** Slow frames kept in stats.slowFrames, the latest last. */
const SC_MAP_SLOW_KEEP = 20;
/** Deepest a building's floor may stand under the ground at its uphill side (m). */
const SC_MAP_BURY = 2.5;
/** First estimate of an item's time per ground sample (ms); measured per kind from then on. */
const SC_MAP_SAMPLE_MS = 0.004;
/** First estimate of a finishing step's time per float copied (ms); measured from then on. */
const SC_MAP_FLOAT_MS = 0.00002;
/** Street ribbons lie this far above the ground (m), over the engine's verge. */
const SC_STREET_LIFT = 0.03;
/**
 * Sun intensity at or above which no window is lit, and at or below which
 * all lit ones glow fully. The engine's sun: midday 0.8, dusk 0.3, morning
 * 0.2, night 0 (night factor 0, 0.17, 0.5, 1).
 */
const SC_SUN_DAY = 0.35;
const SC_SUN_NIGHT = 0.05;
/** Emissive intensity of a lit window at full night. */
const SC_GLOW_MAX = 0.9;

function scNowMs() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

/** Night factor 0 (day) .. 1 (night) of a sun intensity. */
function scNightOf(sun) {
  if (typeof sun !== 'number' || !isFinite(sun)) return 0;
  if (sun >= SC_SUN_DAY) return 0;
  if (sun <= SC_SUN_NIGHT) return 1;
  return (SC_SUN_DAY - sun) / (SC_SUN_DAY - SC_SUN_NIGHT);
}

// Longest step (m) between ribbon samples on relief: a 5 m chord across the
// near terrain's blend would sag ~0.1 m below the ground it crosses.
const SC_RELIEF_STEP = 2;

/**
 * The engine node `k` nodes along the road, walked from the car's node (or
 * the nearest built one), or null without a road.
 */
function scNodeAt(sc, k) {
  const road = sc.h && sc.h.roadState;
  let n = road && road.vehicleNode;
  const k0 = road && road.vehicleIndex;
  if (!n || !Number.isInteger(k0) || !Number.isInteger(k)) return null;
  for (let d = k - k0, steps = 0; d !== 0 && steps < 4000; steps++) {
    const next = d > 0 ? n.next : n.prev;
    if (!next) break;
    n = next;
    d += d > 0 ? -1 : 1;
  }
  return n;
}

/**
 * Both edges of a ribbon ([x, z, arc] triples) with every step split to at
 * most `step` metres, pair by pair, so the edges keep matching samples.
 * Edges of different lengths are returned as they are.
 */
function scDensifyEdges(left, right, step) {
  if (!left || !right || left.length !== right.length || left.length < 6) return { left, right };
  const L = [];
  const R = [];
  for (let i = 0; i + 3 < left.length; i += 3) {
    const dl = Math.hypot(left[i + 3] - left[i], left[i + 4] - left[i + 1]);
    const dr = Math.hypot(right[i + 3] - right[i], right[i + 4] - right[i + 1]);
    const m = Math.max(1, Math.ceil(Math.max(dl, dr) / step));
    for (let q = 0; q < m; q++) {
      const t = q / m;
      for (let c = 0; c < 3; c++) {
        L.push(left[i + c] + (left[i + 3 + c] - left[i + c]) * t);
        R.push(right[i + c] + (right[i + 3 + c] - right[i + c]) * t);
      }
    }
  }
  const e = left.length - 3;
  L.push(left[e], left[e + 1], left[e + 2]);
  R.push(right[e], right[e + 1], right[e + 2]);
  return { left: L, right: R };
}

class ScMapLayer {
  /**
   * source: createSuburbSource's, createUrbanSource's or createJourneySource's
   * result: { chunkNodes,
   * wanted(k, ahead, behind) -> [c], items(c) -> { buildings, streets, k1 }
   * or null, findBuilding(id) -> { b, c } or null, state() }.
   */
  constructor(source) {
    this.src = source;
    this.cn = source.chunkNodes;
    // A synthetic town on hills (suburban, urban: relief ladders): ground is
    // asked road-aware from a node of the chunk, and ribbons are densified.
    this.relief = !!source.relief;
    this.behind = SC_MAP_LAYOUT.behind;
    this.ahead = SC_MAP_LAYOUT.ahead;
    this.chunks = new Map();
    this.job = null;
    this.material = null;
    this.atlas = null;
    this.sun = null;
    this.night = 0;
    this.warm = true;
    this.range = null;
    // Running estimates of an item's time per ground sample, by kind, and of
    // a finishing step's time per float (ms).
    this.msPerSample = { b: SC_MAP_SAMPLE_MS, p: SC_MAP_SAMPLE_MS, w: SC_MAP_SAMPLE_MS };
    this.msPerFloat = SC_MAP_FLOAT_MS;
    this.stats = { warmAt: null, builds: 0, disposed: 0, jobs: 0, frames: 0, maxFrameMs: 0, maxFrame: null, maxItemMs: 0, maxItem: null, maxFinishMs: 0, lastFrameMs: 0, totalMs: 0, warmMs: 0, warmFrames: 0, slow: 0, slowFrames: [] };
  }

  /** Materials (once three.js is resolved): returns false when they cannot be made. */
  ensure(sc) {
    if (this.material) return true;
    const T = sc.three && sc.three.classes;
    if (!T) return false;
    const scene = (sc.root ? scSceneOf(sc.root) : null) || (sc.h && sc.h.world && sc.h.world.container) || null;
    try {
      this.atlas = scAtlasTextures(sc.h && sc.h.THREE, scene, scSceneTexture(scene));
    } catch (_e) {
      this.atlas = null;
    }
    const opts = { vertexColors: true };
    if (this.atlas) {
      opts.map = this.atlas.map;
      opts.emissiveMap = this.atlas.emissiveMap;
      opts.emissive = 0xffffff;
      opts.emissiveIntensity = 0;
    }
    this.material = new T.Lambert(opts);
    this.material.name = 'world-scenery-map';
    return true;
  }

  /**
   * Ground height at (x, z): the engine's terrain, else `fallback`. With an
   * anchor node (relief), ground the near grid has not built yet is the
   * height it will have there (the engine's road blend, sc.h.groundAt).
   */
  _heightFn(sc, fallback, anchor) {
    const g = scGroundSampler(sc.h && sc.h.world);
    const world = sc.h && sc.h.world;
    const ga = anchor && sc.h && typeof sc.h.groundAt === 'function' ? sc.h.groundAt : null;
    if (ga) {
      return (x, z) => {
        try {
          if (world && typeof world.getNearGridHeightAt === 'function') {
            const h = world.getNearGridHeightAt(x, z);
            if (typeof h === 'number' && isFinite(h) && h !== 0) return h;
          }
          const h = ga(x, z, anchor);
          if (typeof h === 'number' && isFinite(h)) return h;
        } catch (_e) {
          /* fall through to the terrain */
        }
        const h = g(x, z);
        return typeof h === 'number' && isFinite(h) ? h : fallback;
      };
    }
    return (x, z) => {
      const h = g(x, z);
      return typeof h === 'number' && isFinite(h) ? h : fallback;
    };
  }

  /** Chunks the car at node k needs: [c], nearest first. */
  _wanted(k) {
    const out = this.src.wanted(k, this.ahead, this.behind).slice();
    out.sort((a, b) => Math.abs(a * this.cn - k) - Math.abs(b * this.cn - k));
    return out;
  }

  /**
   * One frame of streaming for the car at node k with the road's height yRef
   * there: drop chunks out of range, then build within the frame's budget.
   */
  step(sc, k, yRef) {
    const t0 = scNowMs();
    const tSrc = t0;
    const wanted = this._wanted(k);
    const want = new Set(wanted);
    this.range = wanted.length ? [Math.min.apply(null, wanted), Math.max.apply(null, wanted)] : null;
    const tWanted = scNowMs();
    // Disposing a chunk frees GPU buffers and textures: one a frame (WP26).
    let drops = 0;
    for (const [c, rec] of this.chunks) {
      if (!want.has(c)) {
        this._drop(c, rec);
        drops += 1;
        break;
      }
    }
    if (this.job && !want.has(this.job.c)) this.job = null;
    const tDrop = scNowMs();
    const budget = this.warm ? SC_MAP_WARM_MS : SC_MAP_BUDGET_MS;
    let worked = false;
    // The frame's items, kept while it is short, for the slow-frame record.
    const frame = { items: 0, finishMs: 0, workMs: 0, top: null, topMs: 0, yielded: false, log: [] };
    while (!frame.yielded && scNowMs() - t0 < budget) {
      if (!this.job) {
        const c = wanted.find((x) => !this.chunks.has(x));
        if (c === undefined) break;
        this.job = this._startJob(sc, c, yRef);
      }
      worked = true;
      if (this._runJob(sc, this.job, t0, budget, frame)) this.job = null;
    }
    const wasWarm = this.warm;
    if (this.warm && !this.job && wanted.every((c) => this.chunks.has(c))) {
      this.warm = false;
      this.stats.warmMs = Math.round(this.stats.totalMs + (scNowMs() - t0));
      // When (the page's clock, ms) the first range was up: load time (WP26).
      this.stats.warmAt = Math.round(scNowMs());
    }
    const dt = scNowMs() - t0;
    if (wasWarm) this.stats.warmFrames += 1;
    else if (dt > SC_MAP_SLOW_MS) {
      // Every frame counts here, whether it built or only dropped chunks.
      const r = (x) => Math.round(x * 100) / 100;
      this.stats.slow += 1;
      this.stats.slowFrames.push({
        ms: r(dt),
        source: r(tSrc - t0),
        wanted: r(tWanted - tSrc),
        drop: r(tDrop - tWanted),
        drops: drops,
        finish: r(frame.finishMs),
        // Measured work (items), and the time no part of
        // the frame accounts for (a pause: the collector, the browser).
        n: frame.items,
        work: r(frame.workMs),
        gap: r(dt - (tDrop - t0) - frame.workMs - frame.finishMs),
        top: frame.top ? frame.top + ' ' + r(frame.topMs) : null,
        job: this.job ? this.job.c : null,
        items: frame.log.slice(0, 8),
      });
      if (this.stats.slowFrames.length > SC_MAP_SLOW_KEEP) this.stats.slowFrames.shift();
    }
    if (worked) {
      this.stats.frames += 1;
      this.stats.lastFrameMs = Math.round(dt * 100) / 100;
      this.stats.totalMs += dt;
      if (!wasWarm && dt > this.stats.maxFrameMs) {
        this.stats.maxFrameMs = Math.round(dt * 100) / 100;
        this.stats.maxFrame = { items: frame.items, finishMs: Math.round(frame.finishMs * 100) / 100 };
      }
    }
  }

  _startJob(sc, c, yRef) {
    const rec = this.src.items(c) || { buildings: [], streets: [], k1: c * this.cn };
    // Items: [type, building or street, part, cost]. A street is one item per
    // ribbon piece and one per sidewalk, so no item is long; cost counts the
    // ground samples, which take most of an item's time.
    const items = [];
    for (const b of rec.buildings) items.push(['b', b, 0, b.outer.length / 2]);
    for (const st of rec.streets) {
      st.pieces.forEach((p, j) => items.push(['p', st, j, (p.left.length + p.right.length) / 3]));
      st.walks.forEach((w, j) => items.push(['w', st, j, (w.left.length + w.right.length) / 3]));
    }
    // Origin: the first member's first point, rounded (float precision). An
    // urban chunk's paving is a street of sidewalks only (no pieces).
    let ox = 0;
    let oz = 0;
    if (rec.buildings.length) {
      ox = Math.round(rec.buildings[0].outer[0]);
      oz = Math.round(rec.buildings[0].outer[1]);
    } else {
      for (const st of rec.streets) {
        const e = (st.pieces[0] && st.pieces[0].left) || (st.walks[0] && st.walks[0].left);
        if (e && e.length >= 2) {
          ox = Math.round(e[0]);
          oz = Math.round(e[1]);
          break;
        }
      }
    }
    this.stats.jobs += 1;
    return {
      c: c,
      items: items,
      pos: 0,
      out: mkArrays(),
      road: mkRoadArrays(),
      // Window panes of the chunk's facades, and the lit ones (MK_WINDOWS).
      opts: { originX: ox, originZ: oz, windows: { panes: 0, lit: 0 } },
      heightAt: this._heightFn(sc, yRef, this.relief ? scNodeAt(sc, Number.isInteger(rec.k1) ? rec.k1 : c * this.cn) : null),
      tris: { buildings: 0, streets: 0, walks: 0 },
      buildings: rec.buildings.length,
      streets: rec.streets.length,
    };
  }

  /**
   * Run items of `job` while the frame has budget left; true when the chunk
   * is done. An item that would not fit (by the measured time per ground
   * sample) waits for the next frame, unless it is the frame's first.
   */
  _runJob(sc, job, t0, budget, frame) {
    while (job.pos < job.items.length) {
      const [type, it, j, cost] = job.items[job.pos];
      const ti = scNowMs();
      const kind = type === 'b' || type === 'w' ? type : 'p';
      if (!(kind in this.msPerSample)) this.msPerSample[kind] = SC_MAP_SAMPLE_MS;
      if (frame.items > 0 && ti - t0 + cost * this.msPerSample[kind] > budget) {
        frame.yielded = true;
        return false;
      }
      job.pos += 1;
      frame.items += 1;
      if (type === 'b') {
        const b = it;
        let lo = Infinity;
        let hi = -Infinity;
        for (let v = 0; v + 1 < b.outer.length; v += 2) {
          const h = job.heightAt(b.outer[v], b.outer[v + 1]);
          if (h < lo) lo = h;
          if (h > hi) hi = h;
        }
        // On a slope the floor stands halfway up the footprint, its uphill
        // side in the ground by at most SC_MAP_BURY, and the plinth runs down
        // to the lowest point: a house steps into the hill instead of
        // standing on its highest corner over a storey-high bare wall.
        // Level ground (hi = lo) is unchanged.
        const base = Math.max((hi + lo) / 2, hi - SC_MAP_BURY);
        job.tris.buildings += mkBuildingArrays(job.out, b, { base, low: lo }, job.opts);
      } else {
        const st = it;
        let part = type === 'p' ? st.pieces[j] : st.walks[j];
        const at = (x, z) => job.heightAt(x, z) + SC_STREET_LIFT;
        if (this.relief && part) part = Object.assign({}, part, scDensifyEdges(part.left, part.right, SC_RELIEF_STEP));
        if (type === 'p') job.tris.streets += mkStreetArrays(job.road, { ...st, pieces: [part] }, at, job.opts);
        // A street may set its kerb height (an urban world's paving up to the facades).
        else job.tris.walks += mkWalkArrays(job.out, { ...st, walks: [part] }, at, job.opts, typeof st.kerb === 'number' ? st.kerb : MK_LIMITS.sideKerb);
      }
      const now = scNowMs();
      const dt = now - ti;
      if (cost > 0) this.msPerSample[kind] = 0.7 * this.msPerSample[kind] + 0.3 * (dt / cost);
      const label = type + ':' + it.id + (type === 'b' ? '' : '.' + j);
      if (frame.log.length < 8) frame.log.push(label + ' ' + Math.round(dt * 100) / 100);
      frame.workMs += dt;
      if (dt > frame.topMs) {
        frame.topMs = dt;
        frame.top = label;
      }
      if (dt > this.stats.maxItemMs) {
        this.stats.maxItemMs = Math.round(dt * 100) / 100;
        this.stats.maxItem = label;
      }
      if (now - t0 >= budget) {
        frame.yielded = true;
        return false;
      }
    }
    // Making the meshes: one step at a time, each by its measured cost.
    if (!job.fin) job.fin = { steps: this._finishSteps(sc, job), pos: 0, ms: 0 };
    const fin = job.fin;
    while (fin.pos < fin.steps.length) {
      const [floats, run] = fin.steps[fin.pos];
      const ti = scNowMs();
      if (frame.items > 0 && ti - t0 + floats * this.msPerFloat > budget) {
        frame.yielded = true;
        return false;
      }
      fin.pos += 1;
      frame.items += 1;
      run();
      const dt = scNowMs() - ti;
      fin.ms += dt;
      frame.finishMs += dt;
      if (frame.log.length < 8) frame.log.push('f' + fin.pos + ' ' + Math.round(dt * 100) / 100);
      if (floats > 1000) this.msPerFloat = 0.7 * this.msPerFloat + 0.3 * (dt / floats);
      if (dt > this.stats.maxFinishMs) this.stats.maxFinishMs = Math.round(dt * 100) / 100;
      if (fin.pos < fin.steps.length && scNowMs() - t0 >= budget) {
        frame.yielded = true;
        return false;
      }
    }
    return true;
  }

  /**
   * The steps that make a finished job's meshes: [floats, run] each, floats
   * its size for the time estimate. One typed array per step, then each
   * mesh; the last step registers the chunk.
   */
  _finishSteps(sc, job) {
    const T = sc.three.classes;
    const steps = [];
    const rec = { c: job.c, meshes: [], geometries: [], triangles: 0, vertices: 0, tris: job.tris, buildings: job.buildings, streets: job.streets, windows: job.opts.windows };
    const typed = {};
    const toFloats = (key, src) => steps.push([src.length, () => (typed[key] = new Float32Array(src))]);
    const toIndex = (key, src, verts) => steps.push([src.length, () => (typed[key] = verts > 65535 ? new Uint32Array(src) : new Uint16Array(src))]);
    const out = job.out;
    if (out.indices.length > 0) {
      toFloats('p', out.positions);
      toFloats('n', out.normals);
      toFloats('c', out.colours);
      toFloats('u', out.uvs);
      toIndex('i', out.indices, out.positions.length / 3);
      steps.push([out.positions.length, () => {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(typed.p, 3));
        g.setAttribute('normal', new T.BufferAttribute(typed.n, 3));
        g.setAttribute('color', new T.BufferAttribute(typed.c, 3));
        g.setAttribute('uv', new T.BufferAttribute(typed.u, 2));
        g.setIndex(new T.BufferAttribute(typed.i, 1));
        g.computeBoundingSphere();
        const mesh = new T.Mesh(g, this.material);
        mesh.name = 'world-scenery-map-' + job.c;
        sc._place(mesh, job.opts.originX, job.opts.originZ);
        rec.meshes.push(mesh);
        rec.geometries.push(g);
        rec.triangles += out.indices.length / 3;
        rec.vertices += out.positions.length / 3;
      }]);
    }
    const road = job.road;
    if (road.indices.length > 0) {
      toFloats('rp', road.positions);
      toFloats('rn', road.normals);
      toFloats('ru', road.uvs);
      toFloats('rl', road.lanes);
      toIndex('ri', road.indices, road.positions.length / 3);
      steps.push([road.positions.length, () => {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(typed.rp, 3));
        g.setAttribute('normal', new T.BufferAttribute(typed.rn, 3));
        g.setAttribute('uv', new T.BufferAttribute(typed.ru, 2));
        g.setAttribute('laneParam', new T.BufferAttribute(typed.rl, 3));
        g.setIndex(new T.BufferAttribute(typed.ri, 1));
        g.computeBoundingSphere();
        const mesh = new T.Mesh(g, sc._pavingMaterial());
        mesh.name = 'world-scenery-streets-' + job.c;
        mesh.receiveShadow = true;
        sc._place(mesh, job.opts.originX, job.opts.originZ);
        rec.meshes.push(mesh);
        rec.geometries.push(g);
        rec.triangles += road.indices.length / 3;
        rec.vertices += road.positions.length / 3;
      }]);
    }
    steps.push([0, () => {
      this.chunks.set(job.c, rec);
      this.stats.builds += 1;
    }]);
    return steps;
  }

  _drop(c, rec) {
    for (const mesh of rec.meshes) {
      if (mesh.parent) mesh.parent.remove(mesh);
    }
    for (const g of rec.geometries) {
      try {
        g.dispose();
      } catch (_e) {
        /* disposed anyway */
      }
    }
    this.chunks.delete(c);
    this.stats.disposed += 1;
  }

  clear() {
    for (const [c, rec] of Array.from(this.chunks)) this._drop(c, rec);
    this.job = null;
    this.range = null;
  }

  /** The engine regenerates its road: chunks go, the next range builds warm. */
  reset() {
    this.clear();
    this.warm = true;
    this.sun = null;
  }

  /** Follow the sun: lit windows glow as it sets. */
  updateLight(sc) {
    if (!this.material) return;
    if (!this.sun || !this.sun.parent) {
      this.sun = null;
      const scene = sc.root ? scSceneOf(sc.root) : null;
      if (scene) {
        try {
          scene.traverse((o) => {
            if (o && o.isDirectionalLight && (!this.sun || o.intensity > this.sun.intensity)) this.sun = o;
          });
        } catch (_e) {
          this.sun = null;
        }
      }
    }
    this.night = this.sun ? scNightOf(this.sun.intensity) : 0;
    // The wall gain (MK_WALL_GAIN) makes up for the overhead sun; it fades
    // with the sun, or headlit facades would stand out of the night.
    const k = 1 - (1 - 1 / MK_WALL_GAIN) * this.night;
    if (this.material.color && typeof this.material.color.setScalar === 'function') this.material.color.setScalar(k);
    if (this.atlas) this.material.emissiveIntensity = SC_GLOW_MAX * this.night;
  }

  dispose() {
    this.clear();
    for (const t of this.atlas ? [this.atlas.map, this.atlas.emissiveMap] : []) {
      try {
        t.dispose();
      } catch (_e) {
        /* disposed anyway */
      }
    }
    try {
      if (this.material) this.material.dispose();
    } catch (_e) {
      /* disposed anyway */
    }
    this.material = null;
    this.atlas = null;
  }

  state() {
    let triangles = 0;
    let vertices = 0;
    let meshes = 0;
    let buildings = 0;
    let streets = 0;
    let panes = 0;
    let lit = 0;
    for (const rec of this.chunks.values()) {
      triangles += rec.triangles;
      vertices += rec.vertices;
      meshes += rec.meshes.length;
      buildings += rec.buildings;
      streets += rec.streets;
      if (rec.windows) {
        panes += rec.windows.panes;
        lit += rec.windows.lit;
      }
    }
    return Object.assign(this.src.state(), {
      layout: { chunkNodes: this.cn, behind: this.behind, ahead: this.ahead, budgetMs: SC_MAP_BUDGET_MS, warmMs: SC_MAP_WARM_MS },
      range: this.range ? { from: this.range[0] * this.cn, to: (this.range[1] + 1) * this.cn } : null,
      built: this.chunks.size,
      meshes: meshes,
      triangles: triangles,
      vertices: vertices,
      inRange: { buildings: buildings, streets: streets },
      // Window panes on the facades built, and the share lit at night (MK_WINDOWS).
      windows: { panes: panes, lit: lit, share: panes ? Math.round((lit / panes) * 1000) / 1000 : null },
      building: this.job ? { c: this.job.c, done: this.job.pos, of: this.job.items.length } : null,
      warm: this.warm,
      atlas: !!this.atlas,
      night: Math.round(this.night * 100) / 100,
      sun: this.sun ? Math.round(this.sun.intensity * 1000) / 1000 : null,
      stats: Object.assign({}, this.stats, { totalMs: Math.round(this.stats.totalMs), slowFrames: this.stats.slowFrames.slice() }),
    });
  }

  /**
   * Debug: the planned building with id `id` (world frame, metres) and,
   * when its chunk is up, the mesh vertex nearest its first corner in the
   * road's frame (the scenery root), for spot checks against the map.
   */
  _debugBuilding(id) {
    const found = this.src.findBuilding(id);
    if (!found) return null;
    const b = found.b;
    const c = found.c;
    const res = { id: b.id, k: b.k, k0: b.k0, k1: b.k1, d: b.d, side: b.side, profile: b.profile, clip: b.clip, chunk: c, outer: b.outer.slice(), mesh: null };
    const rec = c === null ? null : this.chunks.get(c);
    const mesh = rec ? rec.meshes.find((m) => /^world-scenery-map-/.test(m.name)) : null;
    if (mesh) {
      const pos = mesh.geometry.getAttribute('position');
      let best = Infinity;
      let at = null;
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v) + mesh.position.x;
        const z = pos.getZ(v) + mesh.position.z;
        const d = Math.hypot(x - b.outer[0], z - b.outer[1]);
        if (d < best) {
          best = d;
          at = [x, pos.getY(v) + mesh.position.y, z];
        }
      }
      res.mesh = { name: mesh.name, nearest: at, dist: best };
    }
    return res;
  }

  _debugChunks() {
    return Array.from(this.chunks.values())
      .sort((a, b) => a.c - b.c)
      .map((r) => ({
        c: r.c,
        nodes: [r.c * this.cn, (r.c + 1) * this.cn],
        k1: (this.src.items(r.c) || { k1: null }).k1,
        buildings: r.buildings,
        streets: r.streets,
        triangles: r.triangles,
        tris: Object.assign({}, r.tris),
        meshes: r.meshes.map((m) => m.name),
      }));
  }
}
