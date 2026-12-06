// Scenery layer of guided worlds (worlds-plan.md §4.9, WP8 and WP10): kerbs
// and sidewalks of street kits, and the highway kit, streamed along the
// engine's road.
//
// The road is cut into chunks of `chunkNodes` nodes. Each chunk is built from
// the live road samples (node.ps / node.ns, ten per node, the samples the
// engine's terrain projects onto) and the kit of each node's decoration zone
// (kits.js). Chunks from `behind` nodes behind the car to `ahead` nodes ahead
// are kept; the rest are disposed. The engine unlinks the road behind the car,
// so a chunk is built while its nodes lie ahead and kept as built once the car
// has passed. Neighbouring chunks share their boundary sample, so a kerb or a
// guardrail runs on with no seam; it is capped only where a kit starts or
// stops.
//
// A chunk is at most two meshes (two draw calls): the solid pieces (kerbs,
// sidewalks, guardrails, barrier, noise walls, overpasses, gantries) in one
// Lambert material with vertex colours shared by all chunks, which the
// engine's standard lights and fog light, darken and fog (env.js); and the
// highway's paving (hard shoulders, median, the mirrored carriageway) in the
// engine's own road material, so asphalt and markings match the road. A test
// box (testBox) shows the light binding in the acceptance checks.
//
// A map world (WP16) adds the map layer (build-buildings.js): the buildings,
// side streets and their sidewalks the OpenStreetMap source (source-osm.js)
// planned, streamed in their own chunks against a time budget every frame.
// A suburban world (WP18) adds the same layer over its suburb source
// (source-suburb.js): houses and cul-de-sacs. Where a side street or a
// cul-de-sac meets the road, its mouth cuts a gap into the kerb and sidewalk
// on that side (the frames' gapL / gapR).
//
// A map world whose pack has water (WP23) adds the water layer (water.js):
// one quad per water zone at the water line, in the engine's sea material,
// shown where the terrain is carved below it.
//
// The facade (WorldRoads.js) calls attach / update / reset from the engine
// seams. Nothing here may throw into the engine: a failure turns the layer
// off and is reported by state().
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

import { buildKerbArrays } from '../../../packages/world-plan/src/kits.js';
import { buildHighwayArrays } from '../../../packages/world-plan/src/hwkit.js';

// Streaming of street kits: 8-node chunks, 10 nodes behind to 36 ahead (about
// 360 m: the kerb is continuous 300 m ahead; at most 7 chunks in range), two
// builds per pass (a chunk is about a millisecond). A highway world streams
// with SC_HIGHWAY_LAYOUT (build-highway.js).
const SC_STREET_LAYOUT = Object.freeze({ chunkNodes: 8, behind: 10, ahead: 36, buildsPerPass: 2 });
// Seconds between streaming passes.
const SC_PERIOD = 0.1;
const SC_BOX_COLOUR = Object.freeze([0.8, 0.8, 0.8]);
// Paving colour when the engine's road material cannot be found.
const SC_PAVING_FALLBACK = 0x3a3a3a;

function scFinite(v) {
  return typeof v === 'number' && isFinite(v);
}

function scLayoutValue(layout, key) {
  const v = layout && layout[key];
  return Number.isInteger(v) && v > 0 ? v : SC_STREET_LAYOUT[key];
}

class WorldScenery {
  /**
   * opts.kitAt(k): the kit (kits.js, compared with ===) of the segment that
   * starts at node k, or null for none.
   * opts.layout: { chunkNodes, behind, ahead, buildsPerPass } (default
   * SC_STREET_LAYOUT).
   * opts.features(): the highway kit's feature layout
   * (createHighwayFeatures) for the current seed, or null.
   * opts.featuresKey(): a string that changes when that layout does (the
   * seed); chunks built with another key are rebuilt.
   * opts.hand: 1 (default) or -1 for right-hand traffic, which reflects the
   * highway kit's cross-section (kerbs and sidewalks are symmetric).
   * opts.map: the map layer's source (a map world's createMapSource, a
   * suburban world's suburb source; see build-buildings.js), or null.
   * opts.water: { carve(), ground } for a map world's water layer
   * (water.js), or null.
   */
  constructor(opts) {
    const o = opts || {};
    this.mapSource = o.map || null;
    this.mapLayer = this.mapSource ? new ScMapLayer(this.mapSource) : null;
    this.waterLayer = o.water ? new ScWaterLayer(o.water.carve, o.water.ground) : null;
    this.hand = o.hand === -1 ? -1 : 1;
    this.kitAt = typeof o.kitAt === 'function' ? o.kitAt : () => null;
    this.features = typeof o.features === 'function' ? o.features : () => null;
    this.featuresKey = typeof o.featuresKey === 'function' ? o.featuresKey : () => '';
    this.chunkNodes = scLayoutValue(o.layout, 'chunkNodes');
    this.behind = scLayoutValue(o.layout, 'behind');
    this.ahead = scLayoutValue(o.layout, 'ahead');
    this.buildsPerPass = scLayoutValue(o.layout, 'buildsPerPass');
    this.h = null;
    this.three = null;
    this.root = null;
    this.material = null;
    this.paving = null;
    this.chunks = new Map();
    this.box = null;
    this.on = true;
    this.failed = null;
    this.timer = 0;
    this.range = null;
    this.stats = { builds: 0, rebuilds: 0, disposed: 0, resets: 0 };
  }

  attach(h) {
    this.h = h || null;
    this.timer = SC_PERIOD;
    if (!this.h || this.failed) return;
    try {
      this._ensureRoot();
    } catch (e) {
      this._fail(e);
    }
  }

  update(dt) {
    if (!this.h || this.failed || !this.on) return;
    this.timer += scFinite(dt) && dt > 0 ? dt : 0;
    try {
      // The map layer works every frame, within its time budget.
      if (this.mapLayer) this._streamMap();
      if (this.timer < SC_PERIOD) return;
      this.timer = 0;
      this._stream();
      if (this.mapLayer) this.mapLayer.updateLight(this);
      if (this.waterLayer) {
        if (!this.root || !this.root.parent) this._ensureRoot();
        this.waterLayer.update(this);
      }
    } catch (e) {
      this._fail(e);
    }
  }

  /** The engine is regenerating the road: every chunk is stale. */
  reset() {
    this.stats.resets += 1;
    this._clearChunks();
    if (this.mapLayer) this.mapLayer.reset();
    this.clearTestBox();
    this.range = null;
    this.h = null;
    // The engine's road material is looked up again from the new road.
    if (this.paving && !this.paving.fallback) this.paving = null;
  }

  /** Show or hide the layer (not stored). Hidden chunks are disposed. */
  setEnabled(on) {
    this.on = on !== false;
    if (this.root) this.root.visible = this.on;
    if (!this.on) {
      this._clearChunks();
      if (this.mapLayer) this.mapLayer.clear();
    } else this.timer = SC_PERIOD;
    return this.on;
  }

  // --- streaming -------------------------------------------------------------

  _ensureRoot() {
    const h = this.h;
    const parent = h && h.world && h.world.container;
    if (!parent) throw new Error('no world container');
    if (!this.three) {
      const res = scResolveThree(h.THREE, scSceneOf(parent) || parent);
      if (!res.ok) throw new Error('three.js classes not found: ' + res.missing.join(', '));
      this.three = res;
    }
    const T = this.three.classes;
    if (!this.material) {
      this.material = new T.Lambert({ vertexColors: true });
      this.material.name = 'world-scenery';
    }
    if (!this.root) {
      this.root = new T.Group();
      this.root.name = 'world-scenery';
      this.root.visible = this.on;
    }
    if (this.root.parent !== parent) {
      if (this.root.parent) this.root.parent.remove(this.root);
      parent.add(this.root);
    }
  }

  /** One frame of the map layer: buildings and side streets round the car. */
  _streamMap() {
    const road = this.h.roadState;
    const car = road && road.vehicleNode;
    const k = road && road.vehicleIndex;
    if (!car || !Number.isInteger(k) || !car.p) return;
    if (!this.root || !this.root.parent) this._ensureRoot();
    if (!this.mapLayer.ensure(this)) return;
    this.mapLayer.step(this, k, scFinite(car.p.y) ? car.p.y : 0);
  }

  /** True when the kerb on `side` (-1 left, +1 right) has a side street's mouth at node k. */
  _gap(side, k) {
    return !!(this.mapSource && this.mapSource.gapAt(side, k));
  }

  _stream() {
    const road = this.h.roadState;
    const car = road && road.vehicleNode;
    const k = road && road.vehicleIndex;
    if (!car || !Number.isInteger(k)) return;
    if (!this.root || !this.root.parent) this._ensureRoot();
    const cn = this.chunkNodes;
    const c0 = Math.max(0, Math.floor((k - this.behind) / cn));
    const c1 = Math.floor((k + this.ahead) / cn);
    this.range = [c0, c1];
    for (const [c, rec] of this.chunks) {
      if (c < c0 || c > c1) this._dropChunk(c, rec);
    }
    // Nodes of the range by index, walked from the car.
    const first = c0 * cn;
    const last = (c1 + 1) * cn;
    const nodes = new Map();
    for (let n = car; n && n.i >= first; n = n.prev) nodes.set(n.i, n);
    for (let n = car.next; n && n.i <= last; n = n.next) nodes.set(n.i, n);
    const tail = road.discretisedTail;
    const ready = tail && Number.isInteger(tail.i) ? tail.i : -1;
    // The road starts at its head (the start node of a load): a chunk the
    // head falls in starts there.
    const head = road.head && Number.isInteger(road.head.i) ? road.head.i : 0;
    let builds = 0;
    // Nearest chunks first.
    const order = [];
    for (let c = c0; c <= c1; c++) order.push(c);
    const kc = k / cn;
    order.sort((a, b) => Math.abs(a + 0.5 - kc) - Math.abs(b + 0.5 - kc));
    for (const c of order) {
      if (builds >= this.buildsPerPass) break;
      const end = (c + 1) * cn;
      // The closing sample of a chunk (ps[0] / ns[0] of node `end`, and the
      // last normal of node end - 1) is final once node `end` is discretised.
      if (end > ready) continue;
      const start = Math.max(c * cn, head);
      if (start >= end) continue;
      const rec = this.chunks.get(c);
      // The engine unlinks the road behind the car (its head is the car's
      // node): a chunk the head has moved into keeps what it was built with.
      if (rec && start > rec.start) continue;
      const sig = this._signature(c, start, nodes);
      if (sig === null) continue;
      if (rec && rec.sig === sig) continue;
      if (rec) this.stats.rebuilds += 1;
      this._buildChunk(c, start, nodes, sig);
      builds += 1;
    }
  }

  /**
   * What a chunk's geometry depends on besides the (final) road samples: its
   * first node, each node's width, lane count and kit, and the feature
   * layout. A lane change that restamps widths ahead rebuilds the chunks it
   * touches. null while a node of the chunk is missing.
   */
  _signature(c, start, nodes) {
    const prevKit = this.kitAt(start - 1);
    let sig = start + '|' + (prevKit ? prevKit.name : '-') + '|' + this.featuresKey() + '|';
    for (let j = start; j <= (c + 1) * this.chunkNodes; j++) {
      const kit = this.kitAt(j);
      const n = nodes.get(j);
      if (!n || !scFinite(n.w)) return null;
      sig += n.w + ':' + (scFinite(n.laneTotal) ? n.laneTotal : '-') + ':' + (kit ? kit.name : '-') + '|';
    }
    return sig;
  }

  /**
   * Frames for the kit builders: every sample of nodes start .. end of chunk
   * c, plus the closing one. Each { x, y, z, nx, nz, w, lanes, k, kit }: k is
   * the sample's position in nodes (node + sample / samples per node). In a
   * map world a frame whose segment is a side street's mouth also has gapL /
   * gapR (kits.js).
   */
  _frames(c, start, nodes) {
    const frames = [];
    const j0 = start;
    const j1 = (c + 1) * this.chunkNodes;
    const lanesOf = (n) => (scFinite(n.laneTotal) && n.laneTotal > 0 ? n.laneTotal : 2);
    for (let j = j0; j < j1; j++) {
      const n = nodes.get(j);
      const next = nodes.get(j + 1);
      if (!n || !next || !Array.isArray(n.ps) || !Array.isArray(n.ns) || n.ps.length < 2 || n.ns.length < n.ps.length) return null;
      const kit = this.kitAt(j);
      const ex = next.p.x - n.p.x;
      const ez = next.p.z - n.p.z;
      const len2 = ex * ex + ez * ez;
      const la = lanesOf(n);
      const lb = lanesOf(next);
      for (let s = 0; s < n.ps.length; s++) {
        const p = n.ps[s];
        const q = n.ns[s];
        if (!p || !q || !scFinite(p.x) || !scFinite(p.y) || !scFinite(p.z) || !scFinite(q.x) || !scFinite(q.z)) return null;
        // Width where the engine's projection (ii) puts this sample: along the
        // chord from node j to node j + 1.
        let t = len2 > 0 ? ((p.x - n.p.x) * ex + (p.z - n.p.z) * ez) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const f = { x: p.x, y: p.y, z: p.z, nx: q.x, nz: q.z, w: n.w + t * (next.w - n.w), lanes: la + t * (lb - la), k: j + s / n.ps.length, kit: kit };
        if (this.mapSource) {
          // The segment to the next sample, at its middle.
          const mid = j + (s + 0.5) / n.ps.length;
          if (this._gap(-1, mid)) f.gapL = true;
          if (this._gap(1, mid)) f.gapR = true;
        }
        frames.push(f);
      }
    }
    const end = nodes.get(j1);
    const p = end && end.ps && end.ps[0];
    const q = end && end.ns && end.ns[0];
    if (!p || !q || !scFinite(p.y) || !scFinite(q.x)) return null;
    frames.push({ x: p.x, y: p.y, z: p.z, nx: q.x, nz: q.z, w: end.w, lanes: lanesOf(end), k: j1, kit: this.kitAt(j1) });
    return frames;
  }

  /** The material of the highway's paving: the engine's road material, else a plain grey. */
  _pavingMaterial() {
    if (this.paving) return this.paving.material;
    const found = scRoadMaterialOf(this.h && this.h.world);
    if (found.material) {
      this.paving = { material: found.material, source: found.source, fallback: false };
    } else {
      const T = this.three.classes;
      const m = new T.Lambert({ color: SC_PAVING_FALLBACK });
      m.name = 'world-scenery-paving';
      this.paving = { material: m, source: 'fallback (' + found.source + ')', fallback: true };
    }
    return this.paving.material;
  }

  _buildChunk(c, start, nodes, sig) {
    const old = this.chunks.get(c);
    const frames = this._frames(c, start, nodes);
    if (!frames) return;
    const j0 = start;
    const j1 = (c + 1) * this.chunkNodes;
    const ox = Math.round(frames[0].x);
    const oz = Math.round(frames[0].z);
    const caps = {
      originX: ox,
      originZ: oz,
      // Sealed where the kit changes, and at the start of the road.
      capStart: j0 > c * this.chunkNodes || this.kitAt(j0 - 1) !== this.kitAt(j0),
      capEnd: this.kitAt(j1) !== this.kitAt(j1 - 1),
    };
    if (this.mapSource) {
      // Per side: a side street's mouth across the chunk boundary seals it too.
      const half = 0.5 / 10;
      const on = (side, k, kit) => (this._gap(side, k) ? null : kit);
      caps.capStart = [-1, 1].map((side) => j0 > c * this.chunkNodes || on(side, j0 - half, this.kitAt(j0 - 1)) !== this.kitAt(j0));
      caps.capEnd = [-1, 1].map((side) => on(side, j1 + half, this.kitAt(j1)) !== this.kitAt(j1 - 1));
    }
    const kerbs = buildKerbArrays(frames, caps);
    let hw = null;
    let pieces = { objects: [], walls: [] };
    if (frames.some((f) => f.kit && f.kit.highway)) {
      pieces = scHighwayPieces(this.features(), j0, j1);
      hw = buildHighwayArrays(frames, Object.assign({}, caps, {
        hand: this.hand,
        objects: pieces.objects,
        walls: pieces.walls,
        groundAt: scGroundSampler(this.h && this.h.world),
      }));
    }
    if (old) this._dropChunk(c, old, true);
    const solid = hw ? scMergeArrays(kerbs, hw.kit) : kerbs;
    const runs = kerbs.runs.concat(hw ? hw.runs : []).map((r) => ({ kit: r.kit.name, from: j0 + r.s / 10, to: j0 + r.e / 10 }));
    const rec = {
      c: c,
      start: j0,
      sig: sig,
      meshes: [],
      geometries: [],
      triangles: solid.indices.length / 3 + (hw ? hw.road.indices.length / 3 : 0),
      vertices: solid.positions.length / 3 + (hw ? hw.road.positions.length / 3 : 0),
      runs: runs,
      objects: pieces.objects.map((p) => ({ type: p.type, node: p.node, far: !!p.far })),
      walls: pieces.walls.slice(),
    };
    const T = this.three.classes;
    if (solid.indices.length > 0) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(solid.positions), 3));
      g.setAttribute('normal', new T.BufferAttribute(new Float32Array(solid.normals), 3));
      g.setAttribute('color', new T.BufferAttribute(new Float32Array(solid.colours), 3));
      g.setIndex(solid.indices);
      g.computeBoundingSphere();
      const mesh = new T.Mesh(g, this.material);
      mesh.name = 'world-scenery-' + c;
      // Strip layout ({ run, side, face, base, count }, kits.js) for checks.
      mesh.userData.strips = kerbs.strips;
      this._place(mesh, ox, oz);
      rec.meshes.push(mesh);
      rec.geometries.push(g);
    }
    if (hw && hw.road.indices.length > 0) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(hw.road.positions), 3));
      g.setAttribute('normal', new T.BufferAttribute(new Float32Array(hw.road.normals), 3));
      g.setAttribute('uv', new T.BufferAttribute(new Float32Array(hw.road.uvs), 2));
      g.setAttribute('laneParam', new T.BufferAttribute(new Float32Array(hw.road.lanes), 3));
      g.setIndex(hw.road.indices);
      // Shaded like the engine's road ribbon, whose normals three.js computes.
      if (typeof g.computeVertexNormals === 'function') g.computeVertexNormals();
      g.computeBoundingSphere();
      const mesh = new T.Mesh(g, this._pavingMaterial());
      mesh.name = 'world-scenery-paving-' + c;
      mesh.receiveShadow = true;
      this._place(mesh, ox, oz);
      rec.meshes.push(mesh);
      rec.geometries.push(g);
    }
    this.chunks.set(c, rec);
    this.stats.builds += 1;
  }

  _place(mesh, ox, oz) {
    mesh.position.set(ox, 0, oz);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    this.root.add(mesh);
  }

  _dropChunk(c, rec, replacing) {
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
    if (!replacing) this.stats.disposed += 1;
  }

  _clearChunks() {
    for (const [c, rec] of Array.from(this.chunks)) this._dropChunk(c, rec);
  }

  _fail(e) {
    this.failed = String(e && e.message ? e.message : e);
    console.error('WorldRoads scenery disabled: ' + this.failed);
    try {
      this._clearChunks();
      if (this.mapLayer) this.mapLayer.clear();
      if (this.waterLayer) this.waterLayer.clear(this);
      this.clearTestBox();
      if (this.root && this.root.parent) this.root.parent.remove(this.root);
    } catch (_e) {
      /* already off */
    }
  }

  // --- test box ----------------------------------------------------------------

  /**
   * Place a grey box `ahead` metres along the road from the car (to the
   * nearest node), `side` metres to the right of the centre line, standing on
   * the road surface (+ `offset` m). It uses the scenery material, so it shows
   * how the environment lights and fogs the scenery. One box at a time.
   */
  testBox(opts) {
    const o = opts || {};
    const ahead = scFinite(o.ahead) ? o.ahead : 30;
    const side = scFinite(o.side) ? o.side : 0;
    const size = scFinite(o.size) && o.size > 0 ? Math.min(o.size, 50) : 2;
    const offset = scFinite(o.offset) ? o.offset : 0;
    if (this.failed) return { ok: false, code: 'scenery_failed', message: this.failed };
    const road = this.h && this.h.roadState;
    const car = road && road.vehicleNode;
    if (!car) return { ok: false, code: 'not_attached', message: 'the engine is not attached yet' };
    try {
      this._ensureRoot();
    } catch (e) {
      this._fail(e);
      return { ok: false, code: 'scenery_failed', message: this.failed };
    }
    let n = car;
    let walked = 0;
    if (ahead >= 0) {
      while (n.next && walked + Math.hypot(n.next.p.x - n.p.x, n.next.p.z - n.p.z) <= ahead + 5) {
        walked += Math.hypot(n.next.p.x - n.p.x, n.next.p.z - n.p.z);
        n = n.next;
      }
    } else {
      while (n.prev && walked + Math.hypot(n.prev.p.x - n.p.x, n.prev.p.z - n.p.z) <= -ahead + 5) {
        walked += Math.hypot(n.prev.p.x - n.p.x, n.prev.p.z - n.p.z);
        n = n.prev;
      }
      walked = -walked;
    }
    this.clearTestBox();
    const T = this.three.classes;
    const g = new T.BufferGeometry();
    const a = scBoxArrays(size);
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(a.positions), 3));
    g.setAttribute('normal', new T.BufferAttribute(new Float32Array(a.normals), 3));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(a.colours), 3));
    g.setIndex(a.indices);
    g.computeBoundingSphere();
    const mesh = new T.Mesh(g, this.material);
    mesh.name = 'world-scenery-testbox';
    const x = n.p.x + side * n.n.x;
    const z = n.p.z + side * n.n.z;
    const y = n.p.y + size / 2 + offset;
    mesh.position.set(x, y, z);
    mesh.rotation.y = -n.a;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    this.root.add(mesh);
    this.box = { mesh: mesh, geometry: g, node: n.i, x: x, y: y, z: z, size: size, ahead: Math.round(walked * 100) / 100 };
    return { ok: true, node: n.i, x: x, y: y, z: z, size: size, ahead: this.box.ahead };
  }

  clearTestBox() {
    const b = this.box;
    if (!b) return false;
    if (b.mesh.parent) b.mesh.parent.remove(b.mesh);
    try {
      b.geometry.dispose();
    } catch (_e) {
      /* disposed anyway */
    }
    this.box = null;
    return true;
  }

  // --- state -------------------------------------------------------------------

  state() {
    let triangles = 0;
    let vertices = 0;
    let meshes = 0;
    const kits = {};
    const objects = { overpass: 0, gantry: 0 };
    for (const rec of this.chunks.values()) {
      triangles += rec.triangles;
      vertices += rec.vertices;
      meshes += rec.meshes.length;
      for (const r of rec.runs) kits[r.kit] = (kits[r.kit] || 0) + 1;
      for (const o of rec.objects) objects[o.type] = (objects[o.type] || 0) + 1;
    }
    const scene = this.root ? scSceneOf(this.root) : null;
    const map = this.mapLayer ? this.mapLayer.state() : null;
    return {
      active: true,
      enabled: this.on,
      attached: !!this.h,
      failed: this.failed,
      three: this.three ? Object.assign({}, this.three.sources) : null,
      chunkNodes: this.chunkNodes,
      layout: { chunkNodes: this.chunkNodes, behind: this.behind, ahead: this.ahead, buildsPerPass: this.buildsPerPass },
      range: this.range ? { from: this.range[0] * this.chunkNodes, to: (this.range[1] + 1) * this.chunkNodes } : null,
      chunks: this.chunks.size,
      // Meshes in the scene: one draw call each (the map layer's included).
      meshes: meshes + (map ? map.meshes : 0) + (this.box ? 1 : 0),
      triangles: triangles + (map ? map.triangles : 0),
      vertices: vertices + (map ? map.vertices : 0),
      // Map worlds: kept buildings that come closer to the road than the
      // clearance rule allows (0 when the plan holds; none elsewhere).
      violations: map ? map.violations : 0,
      map: map,
      water: this.waterLayer ? this.waterLayer.state() : null,
      kits: kits,
      objects: objects,
      paving: this.paving ? this.paving.source : null,
      builds: this.stats.builds,
      rebuilds: this.stats.rebuilds,
      disposed: this.stats.disposed,
      resets: this.stats.resets,
      testBox: this.box ? { node: this.box.node, x: this.box.x, y: this.box.y, z: this.box.z, size: this.box.size, ahead: this.box.ahead } : null,
      env: scEnvState(scene),
    };
  }

  /**
   * Chunks for tests and debugging: [{ c, nodes: [from, to], runs, triangles,
   * vertices, mesh, meshes, objects, walls }], mesh being the name of the
   * chunk's solid mesh in the scene (null for a chunk with none), meshes the
   * names of all its meshes.
   */
  _debugChunks() {
    const cn = this.chunkNodes;
    return Array.from(this.chunks.values())
      .sort((a, b) => a.c - b.c)
      .map((r) => {
        const solid = r.meshes.find((m) => m.material === this.material);
        return {
          c: r.c,
          nodes: [r.c * cn, (r.c + 1) * cn],
          runs: r.runs.slice(),
          triangles: r.triangles,
          vertices: r.vertices,
          mesh: solid ? solid.name : null,
          meshes: r.meshes.map((m) => m.name),
          objects: r.objects.map((o) => Object.assign({}, o)),
          walls: r.walls.map((w) => Object.assign({}, w)),
        };
      });
  }

  /** Map-layer chunks for tests and debugging (empty outside map worlds). */
  _debugMapChunks() {
    return this.mapLayer ? this.mapLayer._debugChunks() : [];
  }

  _debugMapBuilding(id) {
    return this.mapLayer ? this.mapLayer._debugBuilding(id) : null;
  }
}

/** One mesh's arrays from two (positions, normals, colours, indices). */
function scMergeArrays(a, b) {
  const base = a.positions.length / 3;
  return {
    positions: a.positions.concat(b.positions),
    normals: a.normals.concat(b.normals),
    colours: a.colours.concat(b.colours),
    indices: a.indices.concat(b.indices.map((i) => i + base)),
  };
}

/** A box of edge `size` centred on the origin: 6 faces of 4 vertices, outward normals. */
function scBoxArrays(size) {
  const h = size / 2;
  const positions = [];
  const normals = [];
  const colours = [];
  const indices = [];
  // Each face: normal axis and sign, and two in-plane axes wound so that
  // (u x v) points along the normal.
  const faces = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  for (const [nn, u, v] of faces) {
    const base = positions.length / 3;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      positions.push(h * (nn[0] + su * u[0] + sv * v[0]), h * (nn[1] + su * u[1] + sv * v[1]), h * (nn[2] + su * u[2] + sv * v[2]));
      normals.push(nn[0], nn[1], nn[2]);
      colours.push(SC_BOX_COLOUR[0], SC_BOX_COLOUR[1], SC_BOX_COLOUR[2]);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { positions: positions, normals: normals, colours: colours, indices: indices };
}
