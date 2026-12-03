// Scenery layer of guided worlds (worlds-plan.md §4.9, WP8): kerbs and
// sidewalks streamed along the engine's road.
//
// The road is cut into chunks of SC_CHUNK_NODES nodes. Each chunk is one mesh
// (one draw call) built from the live road samples (node.ps / node.ns, ten per
// node, the samples the engine's terrain projects onto) and the kit of each
// node's decoration zone (kits.js). Chunks from SC_BEHIND nodes behind the car
// to SC_AHEAD nodes ahead are kept; the rest are disposed. The engine unlinks
// the road behind the car, so a chunk is built while its nodes lie ahead and
// kept as built once the car has passed. Neighbouring chunks
// share their boundary sample, so a kerb runs on with no seam; it is capped
// only where a kit starts or stops.
//
// All chunks share one Lambert material with vertex colours: the engine's
// standard lights and fog light, darken and fog it (env.js). A test box
// (testBox) shows that binding in the acceptance checks.
//
// The facade (WorldRoads.js) calls attach / update / reset from the engine
// seams. Nothing here may throw into the engine: a failure turns the layer
// off and is reported by state().
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

import { buildKerbArrays } from '../../../packages/world-plan/src/kits.js';

const SC_CHUNK_NODES = 8;
// Nodes kept behind / built ahead of the car. 36 nodes is about 360 m: the
// kerb is continuous 300 m ahead. The range spans at most 7 chunks.
const SC_BEHIND = 10;
const SC_AHEAD = 36;
// Seconds between streaming passes, and chunks built per pass (a chunk is
// about a millisecond).
const SC_PERIOD = 0.1;
const SC_BUILDS_PER_PASS = 2;
const SC_BOX_COLOUR = Object.freeze([0.8, 0.8, 0.8]);

function scFinite(v) {
  return typeof v === 'number' && isFinite(v);
}

class WorldScenery {
  /**
   * opts.kitAt(k): the kit (kits.js, compared with ===) of the segment that
   * starts at node k, or null for none.
   */
  constructor(opts) {
    this.kitAt = opts && typeof opts.kitAt === 'function' ? opts.kitAt : () => null;
    this.h = null;
    this.three = null;
    this.root = null;
    this.material = null;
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
    if (this.timer < SC_PERIOD) return;
    this.timer = 0;
    try {
      this._stream();
    } catch (e) {
      this._fail(e);
    }
  }

  /** The engine is regenerating the road: every chunk is stale. */
  reset() {
    this.stats.resets += 1;
    this._clearChunks();
    this.clearTestBox();
    this.range = null;
    this.h = null;
  }

  /** Show or hide the layer (not stored). Hidden chunks are disposed. */
  setEnabled(on) {
    this.on = on !== false;
    if (this.root) this.root.visible = this.on;
    if (!this.on) this._clearChunks();
    else this.timer = SC_PERIOD;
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

  _stream() {
    const road = this.h.roadState;
    const car = road && road.vehicleNode;
    const k = road && road.vehicleIndex;
    if (!car || !Number.isInteger(k)) return;
    if (!this.root || !this.root.parent) this._ensureRoot();
    const c0 = Math.max(0, Math.floor((k - SC_BEHIND) / SC_CHUNK_NODES));
    const c1 = Math.floor((k + SC_AHEAD) / SC_CHUNK_NODES);
    this.range = [c0, c1];
    for (const [c, rec] of this.chunks) {
      if (c < c0 || c > c1) this._dropChunk(c, rec);
    }
    // Nodes of the range by index, walked from the car.
    const first = c0 * SC_CHUNK_NODES;
    const last = (c1 + 1) * SC_CHUNK_NODES;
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
    const kc = k / SC_CHUNK_NODES;
    order.sort((a, b) => Math.abs(a + 0.5 - kc) - Math.abs(b + 0.5 - kc));
    for (const c of order) {
      if (builds >= SC_BUILDS_PER_PASS) break;
      const end = (c + 1) * SC_CHUNK_NODES;
      // The closing sample of a chunk (ps[0] / ns[0] of node `end`, and the
      // last normal of node end - 1) is final once node `end` is discretised.
      if (end > ready) continue;
      const start = Math.max(c * SC_CHUNK_NODES, head);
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
   * first node, each node's width and kit. A lane change that restamps widths
   * ahead rebuilds the chunks it touches. null while a node of the chunk is
   * missing.
   */
  _signature(c, start, nodes) {
    const prevKit = this.kitAt(start - 1);
    let sig = start + '|' + (prevKit ? prevKit.name : '-') + '|';
    for (let j = start; j <= (c + 1) * SC_CHUNK_NODES; j++) {
      const kit = this.kitAt(j);
      const n = nodes.get(j);
      if (!n || !scFinite(n.w)) return null;
      sig += n.w + ':' + (kit ? kit.name : '-') + '|';
    }
    return sig;
  }

  /** Frames for buildKerbArrays: every sample of nodes start .. end of chunk c, plus the closing one. */
  _frames(c, start, nodes) {
    const frames = [];
    const j0 = start;
    const j1 = (c + 1) * SC_CHUNK_NODES;
    for (let j = j0; j < j1; j++) {
      const n = nodes.get(j);
      const next = nodes.get(j + 1);
      if (!n || !next || !Array.isArray(n.ps) || !Array.isArray(n.ns) || n.ps.length < 2 || n.ns.length < n.ps.length) return null;
      const kit = this.kitAt(j);
      const ex = next.p.x - n.p.x;
      const ez = next.p.z - n.p.z;
      const len2 = ex * ex + ez * ez;
      for (let s = 0; s < n.ps.length; s++) {
        const p = n.ps[s];
        const q = n.ns[s];
        if (!p || !q || !scFinite(p.x) || !scFinite(p.y) || !scFinite(p.z) || !scFinite(q.x) || !scFinite(q.z)) return null;
        // Width where the engine's projection (ii) puts this sample: along the
        // chord from node j to node j + 1.
        let t = len2 > 0 ? ((p.x - n.p.x) * ex + (p.z - n.p.z) * ez) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        frames.push({ x: p.x, y: p.y, z: p.z, nx: q.x, nz: q.z, w: n.w + t * (next.w - n.w), kit: kit });
      }
    }
    const end = nodes.get(j1);
    const p = end && end.ps && end.ps[0];
    const q = end && end.ns && end.ns[0];
    if (!p || !q || !scFinite(p.y) || !scFinite(q.x)) return null;
    frames.push({ x: p.x, y: p.y, z: p.z, nx: q.x, nz: q.z, w: end.w, kit: this.kitAt(j1) });
    return frames;
  }

  _buildChunk(c, start, nodes, sig) {
    const old = this.chunks.get(c);
    const frames = this._frames(c, start, nodes);
    if (!frames) return;
    const j0 = start;
    const j1 = (c + 1) * SC_CHUNK_NODES;
    const ox = Math.round(frames[0].x);
    const oz = Math.round(frames[0].z);
    const arrays = buildKerbArrays(frames, {
      originX: ox,
      originZ: oz,
      // Sealed where the kit changes, and at the start of the road.
      capStart: j0 > c * SC_CHUNK_NODES || this.kitAt(j0 - 1) !== this.kitAt(j0),
      capEnd: this.kitAt(j1) !== this.kitAt(j1 - 1),
    });
    if (old) this._dropChunk(c, old, true);
    const rec = { c: c, start: j0, sig: sig, mesh: null, geometry: null, triangles: arrays.triangles, vertices: arrays.positions.length / 3, runs: arrays.runs.map((r) => ({ kit: r.kit.name, from: j0 + r.s / 10, to: j0 + r.e / 10 })) };
    if (arrays.triangles > 0) {
      const T = this.three.classes;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(arrays.positions), 3));
      g.setAttribute('normal', new T.BufferAttribute(new Float32Array(arrays.normals), 3));
      g.setAttribute('color', new T.BufferAttribute(new Float32Array(arrays.colours), 3));
      g.setIndex(arrays.indices);
      g.computeBoundingSphere();
      const mesh = new T.Mesh(g, this.material);
      mesh.name = 'world-scenery-' + c;
      // Strip layout ({ run, side, face, base, count }, kits.js) for checks.
      mesh.userData.strips = arrays.strips;
      mesh.position.set(ox, 0, oz);
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      this.root.add(mesh);
      rec.mesh = mesh;
      rec.geometry = g;
    }
    this.chunks.set(c, rec);
    this.stats.builds += 1;
  }

  _dropChunk(c, rec, replacing) {
    if (rec.mesh && rec.mesh.parent) rec.mesh.parent.remove(rec.mesh);
    if (rec.geometry) {
      try {
        rec.geometry.dispose();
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
    for (const rec of this.chunks.values()) {
      triangles += rec.triangles;
      vertices += rec.vertices;
      if (rec.mesh) meshes += 1;
      for (const r of rec.runs) kits[r.kit] = (kits[r.kit] || 0) + 1;
    }
    const scene = this.root ? scSceneOf(this.root) : null;
    return {
      active: true,
      enabled: this.on,
      attached: !!this.h,
      failed: this.failed,
      three: this.three ? Object.assign({}, this.three.sources) : null,
      chunkNodes: SC_CHUNK_NODES,
      range: this.range ? { from: this.range[0] * SC_CHUNK_NODES, to: (this.range[1] + 1) * SC_CHUNK_NODES } : null,
      chunks: this.chunks.size,
      meshes: meshes + (this.box ? 1 : 0),
      triangles: triangles,
      vertices: vertices,
      kits: kits,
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
   * vertices, mesh }], mesh being the name of the chunk's mesh in the scene
   * (null for a chunk with no kerb).
   */
  _debugChunks() {
    return Array.from(this.chunks.values())
      .sort((a, b) => a.c - b.c)
      .map((r) => ({ c: r.c, nodes: [r.c * SC_CHUNK_NODES, (r.c + 1) * SC_CHUNK_NODES], runs: r.runs.slice(), triangles: r.triangles, vertices: r.vertices, mesh: r.mesh ? r.mesh.name : null }));
  }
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
