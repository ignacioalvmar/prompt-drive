// Open-world source of the map layer (worlds-plan.md WP20, Appendix X).
//
// An open world drives every street of a world pack. The engine's own road
// is an idle dummy far away (registry.js WORLD_OPEN_DUMMY); this source makes
// the map layer (build-buildings.js) stream the pack round the car instead of
// along the road: its "chunks" are the tiles of packages/world-plan/src/open/
// tiles.js, wanted by where the car is and where it heads (owWanted), built
// nearest-ahead first against the layer's time budget, and dropped once they
// are more than SC_OPEN_KEEP tiles away. A tile is three meshes: its ground
// (a quad with the land use painted on a canvas texture, water included), its
// street ribbons (the engine's road material) and its buildings.
//
// Each frame (frame()) the source also keeps a horizon plane under the car
// (the ground beyond the tiles) and, every SC_OPEN_HIDE_FRAMES frames, hides
// what the engine draws round its dummy road: the road, the near and far
// terrain grids, and the scene's roadside, vegetation and sea (not the
// weather, the sky or the lights).
//
// Water (WP23, Appendix AA): a tile a water zone reaches gets its ground at
// OW_LIMITS.groundPxWater with the water cut out (alpha-tested), a water
// quad OW_LIMITS.waterDepth below the ground in the engine's own sea material
// (Zs, borrowed from the hidden sea: the engine updates its uniforms every
// frame; a copy lifted by the water's height, water.js scLiftedSea), and its
// water works (quays, decks, piers, portal frames) in the map layer's
// material. The horizon writes no depth, so it never hides the water.
//
// Top-level names carry the SC_OPEN_ / scOpen prefix: world.js shares one scope.

import { OW_LIMITS, OW_GROUND, owWanted, owTile, owTileOf, owTileId, owPrepTile } from '../../../packages/world-plan/src/open/tiles.js';
import { mkArrays, mkWaterWorksArrays } from '../../../packages/world-plan/src/mapkit/mesh.js';

/** Tiles kept up to this Chebyshev distance from the car's tile (built ones; new ones to SC_OPEN_RING, plus ring + 1 ahead). */
const SC_OPEN_KEEP = 3;
const SC_OPEN_RING = 2;
/** Margin round a tile its ground's zones are clipped to before painting (m). */
const SC_OPEN_PAINT_MARGIN = 4;
/** Ring vertices painted in one ground step (WP26). */
const SC_OPEN_PAINT_BATCH = 3000;
/** Frames between checks that the engine's own visuals stay hidden. */
const SC_OPEN_HIDE_FRAMES = 60;
/**
 * A regional index forgets what lies farther than this from the car (m;
 * its tiles from 400 m nearer, well past the window and its prefetch ring,
 * so a tile is not forgotten and computed again as the car turns),
 * every SC_OPEN_EVICT_FRAMES frames, for at most SC_OPEN_EVICT_MS (WP26).
 */
const SC_OPEN_EVICT = 1800;
const SC_OPEN_EVICT_FRAMES = 10;
const SC_OPEN_EVICT_MS = 0.5;
/** Side of the horizon plane (m) and the grid its centre snaps to. */
const SC_OPEN_HORIZON = 24000;
const SC_OPEN_HORIZON_SNAP = 50;

/**
 * The map layer's source for open world `index` (owIndex). opts.profile is
 * the building profile (mkBuildingForm; default 'urban').
 */
function createOpenSource(index, opts) {
  const o = opts || {};
  const car = { x: 0, z: 0, h: 0, v: 0, set: false };
  const st = { hidden: 0, hideChecks: 0, frames: 0, horizon: false, groundTextures: 0, groundMs: 0, wanted: 0, water: 0, seaMaterial: false, works: 0 };
  // Live water meshes: they follow the engine's sea material if it is remade.
  const waters = new Set();
  let waterFallback = null;
  let horizon = null;
  let texClass = null;
  let hideCount = 0;
  let evictCount = SC_OPEN_EVICT_FRAMES;
  const T = OW_LIMITS.tile;
  const tileOfCar = () => ({ ix: Math.floor(car.x / T), iz: Math.floor(car.z / T) });

  function hideEngine(world) {
    let n = 0;
    const hide = (obj) => {
      if (obj && obj.visible) {
        obj.visible = false;
        n += 1;
      }
    };
    try {
      hide(world.roadController && world.roadController.container);
      hide(world.nearGrid && world.nearGrid.container);
      hide(world.farGrid && world.farGrid.container);
      const scene = world.scene;
      const keep = scene && scene.weatherController ? scene.weatherController.container : null;
      if (scene && scene.container && Array.isArray(scene.container.children)) {
        for (const ch of scene.container.children) if (ch !== keep) hide(ch);
      }
    } catch (_e) {
      /* the engine changed shape: nothing hidden this time */
    }
    st.hidden += n;
    st.hideChecks += 1;
    if (seaMaterial(world)) {
      for (const m of waters) {
        const want = scWaterMaterial(world, m.userData.waterY, null);
        if (want && m.material !== want) m.material = want;
      }
    }
  }

  /** The engine's sea material (Zs), or null. */
  function seaMaterial(world) {
    try {
      const sea = world && world.scene && world.scene.sea;
      const m = sea && sea.material;
      return m && m.userData && m.userData.camPos ? m : null;
    } catch (_e) {
      return null;
    }
  }

  /** A water quad over the tile, OW_LIMITS.waterDepth below the ground. */
  function waterMesh(sc, tile, y, ox, oz) {
    const C = sc.three.classes;
    const x0 = tile.x0 - ox;
    const x1 = tile.x1 - ox;
    const z0 = tile.z0 - oz;
    const z1 = tile.z1 - oz;
    const wy = y + tile.water.level;
    const g = new C.BufferGeometry();
    g.setAttribute('position', new C.BufferAttribute(new Float32Array([x0, wy, z0, x1, wy, z0, x1, wy, z1, x0, wy, z1]), 3));
    g.setAttribute('normal', new C.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    g.setAttribute('uv', new C.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    // The sea shader's depth below the surface (WATER_DEPTH): deep water.
    g.setAttribute('depth', new C.BufferAttribute(new Float32Array([-5, -5, -5, -5]), 1));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    g.computeBoundingSphere();
    let m = scWaterMaterial(sc.h && sc.h.world, wy, null);
    st.seaMaterial = !!m;
    if (!m) {
      if (!waterFallback) {
        waterFallback = new C.Lambert({ color: OW_GROUND.water });
        waterFallback.name = 'world-open-water';
      }
      m = waterFallback;
    }
    const mesh = new C.Mesh(g, m);
    mesh.name = 'world-open-water-' + tile.id;
    mesh.userData.waterY = wy;
    mesh.onBeforeRender = () => scLiftSync(mesh.material);
    waters.add(mesh);
    st.water += 1;
    return {
      mesh,
      geometry: g,
      dispose() {
        waters.delete(mesh);
      },
    };
  }

  /** The tile's water works (quays, decks, piers, portals) in the map layer's material. */
  function worksMesh(sc, layer, tile, heightAt, ox, oz) {
    const w = tile.water;
    if (!w || !(w.quays.length || w.decks.length || w.piers.length || w.portals.length)) return null;
    if (!layer.material) return null;
    const out = mkArrays();
    const dims = {
      quayFoot: OW_LIMITS.quayFoot,
      deckTop: -0.03,
      deckDepth: OW_LIMITS.deckDepth,
      waterDepth: OW_LIMITS.waterDepth,
      portalHeight: OW_LIMITS.portalHeight,
      portalPillar: OW_LIMITS.portalPillar,
      portalLintel: OW_LIMITS.portalLintel,
    };
    mkWaterWorksArrays(out, w, heightAt, { originX: ox, originZ: oz }, dims);
    if (!out.indices.length) return null;
    const C = sc.three.classes;
    const g = new C.BufferGeometry();
    g.setAttribute('position', new C.BufferAttribute(new Float32Array(out.positions), 3));
    g.setAttribute('normal', new C.BufferAttribute(new Float32Array(out.normals), 3));
    g.setAttribute('color', new C.BufferAttribute(new Float32Array(out.colours), 3));
    g.setAttribute('uv', new C.BufferAttribute(new Float32Array(out.uvs), 2));
    g.setIndex(out.indices);
    g.computeBoundingSphere();
    const mesh = new C.Mesh(g, layer.material);
    mesh.name = 'world-open-works-' + tile.id;
    mesh.receiveShadow = true;
    st.works += 1;
    return { mesh, geometry: g, dispose() {} };
  }

  function ensureHorizon(sc, y) {
    if (horizon) return horizon;
    const C = sc.three.classes;
    const g = new C.BufferGeometry();
    const h = SC_OPEN_HORIZON / 2;
    g.setAttribute('position', new C.BufferAttribute(new Float32Array([-h, 0, -h, h, 0, -h, h, 0, h, -h, 0, h]), 3));
    g.setAttribute('normal', new C.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    g.computeBoundingSphere();
    const m = new C.Lambert({ color: OW_GROUND.base });
    m.name = 'world-open-horizon';
    // Drawn first and writing no depth: it never hides what lies below the
    // ground (the water).
    m.depthWrite = false;
    m.polygonOffset = true;
    m.polygonOffsetFactor = 4;
    m.polygonOffsetUnits = 8;
    const mesh = new C.Mesh(g, m);
    mesh.name = 'world-open-horizon';
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = -1;
    mesh.position.set(0, y - 0.05, 0);
    sc.root.add(mesh);
    horizon = { mesh, geometry: g, material: m };
    st.horizon = true;
    return horizon;
  }

  return {
    tiles: true,
    kind: 'open',
    // The open world's ground is level (the flat profile): one height per tile.
    flatGround: true,
    index,
    chunkNodes: 1,
    version: index.version,

    /** Where the car is (x, z), heads (h: forward = (sin h, cos h)) and how fast (v, m/s). */
    setCar(x, z, h, v) {
      if (![x, z, h].every((n) => typeof n === 'number' && isFinite(n))) return;
      car.x = x;
      car.z = z;
      car.h = h;
      car.v = typeof v === 'number' && isFinite(v) ? Math.abs(v) : 0;
      car.set = true;
    },

    /** Per frame, before the layer streams: the horizon follows the car; the engine's road stays hidden. */
    frame(sc, layer, yRef) {
      st.frames += 1;
      const world = sc.h && sc.h.world;
      if (world && hideCount-- <= 0) {
        hideCount = SC_OPEN_HIDE_FRAMES;
        hideEngine(world);
      }
      if (!car.set || !sc.three) return;
      if (index.lazy && evictCount-- <= 0) {
        evictCount = SC_OPEN_EVICT_FRAMES;
        index.lazy.evict(car.x, car.z, SC_OPEN_EVICT, SC_OPEN_EVICT_MS);
      }
      const hz = ensureHorizon(sc, yRef);
      const s = SC_OPEN_HORIZON_SNAP;
      hz.mesh.position.set(Math.round(car.x / s) * s, yRef - 0.05, Math.round(car.z / s) * s);
    },

    /** Tiles to build, best first (the layer builds the first it lacks). */
    wanted() {
      if (!car.set) return [];
      const list = owWanted(index, car.x, car.z, car.h, car.v, SC_OPEN_RING).map((t) => t.id);
      st.wanted = list.length;
      return list;
    },

    /**
     * The steps that compute tile `id` of a regional index before items(id)
     * (WP26; none for an index built whole or a tile computed already).
     */
    prepare(id) {
      const t = owTileOf(id);
      return owPrepTile(index, t.ix, t.iz);
    },

    /** Tiles to compute ahead of the car when nothing wanted is missing: the next ring out, best first. */
    prefetch() {
      if (!car.set || !index.lazy) return [];
      return owWanted(index, car.x, car.z, car.h, car.v, SC_OPEN_RING + 1).map((t) => t.id);
    },

    /**
     * Tiles that end the layer's warm-up (WP26): the car's own and its eight
     * neighbours in the town (the rest of the window builds at the normal budget).
     */
    warmSet() {
      if (!car.set) return [];
      const c = tileOfCar();
      const tr = index.tileRange;
      const out = [];
      for (let ix = c.ix - 1; ix <= c.ix + 1; ix++) {
        for (let iz = c.iz - 1; iz <= c.iz + 1; iz++) if (ix >= tr.ix0 && ix <= tr.ix1 && iz >= tr.iz0 && iz <= tr.iz1) out.push(owTileId(ix, iz));
      }
      return out;
    },

    /** A built tile the layer keeps although it is not wanted (up to SC_OPEN_KEEP tiles away). */
    keep(id) {
      const t = owTileOf(id);
      const c = tileOfCar();
      return Math.max(Math.abs(t.ix - c.ix), Math.abs(t.iz - c.iz)) <= SC_OPEN_KEEP;
    },

    /** Buildings, streets and ground of tile `id` (the layer's contract). */
    items(id) {
      const t = owTileOf(id);
      const tile = owTile(index, t.ix, t.iz, { profile: o.profile || 'urban' });
      return { buildings: tile.buildings, streets: tile.streets, k1: 0, origin: [tile.x0, tile.z0], ground: tile };
    },

    /**
     * The ground mesh of `tile` (its land use painted on a canvas texture),
     * with its origin at (ox, oz): { mesh, geometry, dispose() }, or null
     * without a document or a texture class. A tile with water gives a list:
     * its ground (water cut out), the water and its works.
     */
    ground(sc, layer, tile, heightAt, ox, oz) {
      const steps = this.groundSteps(sc, layer, tile, heightAt, ox, oz);
      const list = [];
      for (const f of steps) {
        const r = f();
        if (Array.isArray(r)) list.push(...r);
        else if (r) list.push(r);
      }
      if (!list.length) return null;
      return list.length === 1 ? list[0] : list;
    },

    /**
     * The ground of `tile` in steps (WP26: painting a large zone took up to
     * 13 ms): functions, each with a kind and cost for the layer's estimate,
     * run in order; each returns null or what the layer keeps ({ mesh,
     * geometry, dispose() }, or a list of them). The canvas is painted zone
     * by zone in batches of about SC_OPEN_PAINT_BATCH ring vertices, then
     * the ground quad, the water quad and the works are made.
     */
    groundSteps(sc, layer, tile, heightAt, ox, oz) {
      if (typeof document === 'undefined') return [];
      const wet = !!(tile.water && tile.water.wet);
      const px = wet ? OW_LIMITS.groundPxWater : OW_LIMITS.groundPx;
      const T0 = OW_LIMITS.tile;
      const k = px / T0;
      let canvas = null;
      let ctx = null;
      let y = 0;
      const steps = [];
      const step = (kind, cost, fn) => {
        const run = () => {
          const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
          let r = null;
          try {
            r = fn();
          } finally {
            st.groundMs += (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0;
          }
          return r;
        };
        run.kind = kind;
        run.cost = cost;
        steps.push(run);
      };
      step('ground', 1, () => {
        canvas = document.createElement('canvas');
        canvas.width = px;
        canvas.height = px;
        ctx = canvas.getContext && canvas.getContext('2d');
        if (!ctx) return null;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = OW_GROUND.base;
        ctx.fillRect(0, 0, px, px);
        return null;
      });
      // Land first, largest first, then the water cut out of it.
      const zones = tile.zones.slice().sort((p, q) => (p.kind === 'water') - (q.kind === 'water') || q.area - p.area);
      let batch = [];
      let verts = 0;
      const flush = () => {
        if (!batch.length) return;
        const part = batch;
        step('paint', verts, () => {
          if (ctx) scOpenPaintZones(ctx, tile, k, part);
          return null;
        });
        batch = [];
        verts = 0;
      };
      for (const z of zones) {
        let n = z.outer.length >> 1;
        for (const h of z.holes) n += h.length >> 1;
        if (verts > 0 && verts + n > SC_OPEN_PAINT_BATCH) flush();
        batch.push(z);
        verts += n;
      }
      flush();
      step('ground', 1, () => {
        if (!ctx) return null;
        if (!texClass) texClass = scTextureClass(sc.h && sc.h.THREE, sc.root ? scSceneOf(sc.root) : null, canvas);
        if (!texClass) return null;
        const tex = new texClass(canvas);
        tex.image = canvas;
        if (layer.atlas && typeof layer.atlas.encoding === 'number') tex.encoding = layer.atlas.encoding;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        const C = sc.three.classes;
        y = heightAt((tile.x0 + tile.x1) / 2, (tile.z0 + tile.z1) / 2);
        const x0 = tile.x0 - ox;
        const x1 = tile.x1 - ox;
        const z0 = tile.z0 - oz;
        const z1 = tile.z1 - oz;
        const g = new C.BufferGeometry();
        g.setAttribute('position', new C.BufferAttribute(new Float32Array([x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1]), 3));
        g.setAttribute('normal', new C.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
        // The canvas's first row is z0; a canvas texture is flipped (v = 1 at the top).
        g.setAttribute('uv', new C.BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2));
        g.setIndex([0, 2, 1, 0, 3, 2]);
        g.computeBoundingSphere();
        const m = new C.Lambert({ map: tex });
        m.name = 'world-open-ground';
        // The water is cut out of the ground.
        if (wet) m.alphaTest = 0.5;
        m.polygonOffset = true;
        m.polygonOffsetFactor = 1;
        m.polygonOffsetUnits = 4;
        const mesh = new C.Mesh(g, m);
        mesh.name = 'world-open-ground-' + tile.id;
        mesh.receiveShadow = true;
        st.groundTextures += 1;
        return {
          mesh,
          geometry: g,
          dispose() {
            try {
              m.dispose();
              tex.dispose();
            } catch (_e) {
              /* disposed anyway */
            }
          },
        };
      });
      if (wet) step('ground', 1, () => (ctx && texClass ? waterMesh(sc, tile, y, ox, oz) : null));
      const w = tile.water;
      if (w && (w.quays.length || w.decks.length || w.piers.length || w.portals.length)) {
        step('works', w.quays.length / 6 + w.decks.length * 20 + w.piers.length * 8 + w.portals.length * 8, () => worksMesh(sc, layer, tile, heightAt, ox, oz));
      }
      return steps;
    },

    gapAt: () => false,

    findBuilding(id) {
      const r = index.buildings.find((b) => b.src.id === id);
      if (!r) return null;
      const ix = Math.floor(r.cx / T);
      const iz = Math.floor(r.cz / T);
      const tile = owTile(index, ix, iz, { profile: o.profile || 'urban' });
      const b = tile.buildings.find((q) => q.id === id) || null;
      return b ? { b: Object.assign({ k: null, k0: null, k1: null, d: null, side: null, clip: 'none' }, b), c: owTileId(ix, iz) } : null;
    },

    /** Counts for WorldRoads.scenery.state().map. */
    state() {
      const ct = tileOfCar();
      return {
        kind: 'open',
        version: index.version,
        tile: OW_LIMITS.tile,
        ring: SC_OPEN_RING,
        keep: SC_OPEN_KEEP,
        carTile: car.set ? [ct.ix, ct.iz] : null,
        wanted: st.wanted,
        index: Object.assign({}, index.stats),
        hidden: st.hidden,
        hideChecks: st.hideChecks,
        horizon: st.horizon,
        groundTextures: st.groundTextures,
        groundMs: Math.round(st.groundMs * 10) / 10,
        water: st.water,
        waterLive: waters.size,
        seaMaterial: st.seaMaterial,
        works: st.works,
        violations: 0,
      };
    },

    dispose() {
      if (horizon) {
        if (horizon.mesh.parent) horizon.mesh.parent.remove(horizon.mesh);
        try {
          horizon.geometry.dispose();
          horizon.material.dispose();
        } catch (_e) {
          /* disposed anyway */
        }
        horizon = null;
      }
      waters.clear();
      if (waterFallback) {
        try {
          waterFallback.dispose();
        } catch (_e) {
          /* disposed anyway */
        }
        waterFallback = null;
      }
    },
  };
}

/**
 * Paint tile `tile`'s land use on a px x px canvas (row 0 at z0): the base
 * colour, then the zones that reach into it, largest first, water last (cut
 * out: transparent).
 */
function scOpenPaintZones(ctx, tile, k, zones) {
  ctx.setTransform(k, 0, 0, k, -tile.x0 * k, -tile.z0 * k);
  // Each ring clipped to the tile and a margin (WP26): a large zone (a forest,
  // the river) has thousands of vertices, nearly all of them off the canvas.
  // Clipping each ring by itself to a box keeps the even-odd fill inside it;
  // the cut runs along the margin, off the canvas.
  const m = SC_OPEN_PAINT_MARGIN;
  const bx0 = tile.x0 - m;
  const bz0 = tile.z0 - m;
  const bx1 = tile.x1 + m;
  const bz1 = tile.z1 + m;
  for (const z of zones) {
    const colour = Object.prototype.hasOwnProperty.call(OW_GROUND, z.kind) ? OW_GROUND[z.kind] : OW_GROUND.other;
    ctx.fillStyle = colour;
    // Water: cut out of the ground (the water quad lies below it).
    ctx.globalCompositeOperation = z.kind === 'water' ? 'destination-out' : 'source-over';
    ctx.beginPath();
    for (const full of [z.outer].concat(z.holes)) {
      const ring = scOpenClipRing(full, bx0, bz0, bx1, bz1);
      if (ring.length < 6) continue;
      for (let i = 0; i + 1 < ring.length; i += 2) {
        if (i === 0) ctx.moveTo(ring[0], ring[1]);
        else ctx.lineTo(ring[i], ring[i + 1]);
      }
      ctx.closePath();
    }
    ctx.fill('evenodd');
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/**
 * Ring [x, z, ...] clipped to the box (x0, z0)-(x1, z1) (Sutherland-Hodgman,
 * one edge of the box at a time); a ring wholly inside comes back as it is.
 */
function scOpenClipRing(ring, x0, z0, x1, z1) {
  let inside = true;
  for (let i = 0; i + 1 < ring.length; i += 2) {
    if (ring[i] < x0 || ring[i] > x1 || ring[i + 1] < z0 || ring[i + 1] > z1) {
      inside = false;
      break;
    }
  }
  if (inside) return ring;
  let pts = ring;
  // Each edge: keep the side where f(x, z) >= 0.
  const edges = [
    (x) => x - x0,
    (x) => x1 - x,
    (x, z) => z - z0,
    (x, z) => z1 - z,
  ];
  for (const f of edges) {
    const n = pts.length >> 1;
    if (n < 3) return [];
    const out = [];
    for (let i = 0; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1;
      const ax = pts[2 * i];
      const az = pts[2 * i + 1];
      const bx = pts[2 * j];
      const bz = pts[2 * j + 1];
      const fa = f(ax, az);
      const fb = f(bx, bz);
      if (fa >= 0) out.push(ax, az);
      if ((fa >= 0) !== (fb >= 0)) {
        const t = fa / (fa - fb);
        out.push(ax + (bx - ax) * t, az + (bz - az) * t);
      }
    }
    pts = out;
  }
  return pts;
}
