// Water surfaces of a map world (WP23, route-mode half; worlds-plan
// Appendix AA.6).
//
// The engine's terrain is carved below every water zone (water/carve.js
// through the WR_carve seam in build-main.js). This layer lays a flat surface
// at the water line (the ground less WC_LIMITS.level) over each zone, in the
// engine's own sea shader (Zs: the engine updates its uniforms every frame).
// The surface is made of SC_WATER_CELL squares, only where the carve reaches
// (sampled every SC_WATER_SAMPLE metres): the engine fogs by vertex, so one
// quad kilometres wide would be fogged white all over. The ground round the
// water stands above the surface and hides it; only the carve shows it.
// Without a sea material a plain Lambert stands in.
//
// The sea shader shades by the angle the camera sees the water at, and turns
// to the sun's colour below a grazing angle. The engine's sea lies some 50 m
// below its roads; this water lies 2.5 m below the ground, so nearly all of
// it would be seen at a grazing angle and turn white. scLiftedSea gives the
// water a copy of the sea material whose camera is raised by the water's own
// height: it shades as the engine's sea does seen from its roads. The waves,
// sky and sun stay the engine's (shared uniforms). The open world's water
// (source-open.js) uses it too.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

import { wcDepth, wcTouches } from '../../../packages/world-plan/src/water/carve.js';

/** Side (m) of the squares a water surface is made of. */
const SC_WATER_CELL = 50;
/** Spacing (m) of the carve samples that decide whether a square is drawn. */
const SC_WATER_SAMPLE = 5;

/** Colour (sRGB hex) of the water when the engine's sea material is missing. */
const SC_WATER_FALLBACK = 0x5d7f99;

/** The engine's sea material (Zs) from its world manager, or null. */
function scSeaMaterial(world) {
  try {
    const sea = world && world.scene && world.scene.sea;
    const m = sea && sea.material;
    return m && m.userData && m.userData.camPos ? m : null;
  } catch (_e) {
    return null;
  }
}

// Lifted copies of a sea material, by the sea material and the lift.
const SC_LIFTED = new WeakMap();

/**
 * A copy of the engine's sea material `sea` whose camera position is raised
 * by `lift` metres (the water surface's height): one per (sea, lift). Its
 * camera follows the engine's every time a mesh drawn with it renders
 * (scLiftSync from the mesh's onBeforeRender).
 */
function scLiftedSea(sea, lift) {
  let byLift = SC_LIFTED.get(sea);
  if (!byLift) SC_LIFTED.set(sea, (byLift = new Map()));
  const key = Math.round(lift * 100) / 100;
  let m = byLift.get(key);
  if (m) return m;
  const cam = { value: sea.userData.camPos.value.clone() };
  m = new sea.constructor({ color: sea.color ? sea.color.clone() : undefined, fog: sea.fog });
  m.defines = Object.assign({}, sea.defines);
  m.name = 'world-water-sea';
  m.userData = { liftedFrom: sea, lift: key, camPos: cam };
  m.onBeforeCompile = (shader, renderer) => {
    sea.onBeforeCompile(shader, renderer);
    shader.uniforms.camPos = cam;
  };
  m.customProgramCacheKey = () => 'world-water-sea';
  byLift.set(key, m);
  return m;
}

/** Bring a lifted sea material's camera to the engine's, raised by its lift (a mesh's onBeforeRender). */
function scLiftSync(m) {
  const sea = m && m.userData && m.userData.liftedFrom;
  if (!sea) return;
  m.userData.camPos.value.copy(sea.userData.camPos.value);
  m.userData.camPos.value.y += m.userData.lift;
}

/** The material of a water surface at height y: the lifted sea, or `fallback` without one. */
function scWaterMaterial(world, y, fallback) {
  const sea = scSeaMaterial(world);
  if (!sea) return fallback;
  try {
    return scLiftedSea(sea, y);
  } catch (_e) {
    return sea;
  }
}

/**
 * The SC_WATER_CELL squares (their corners [x0, z0, ...]) on the grid over
 * box `b` where the carve lowers the ground at one of the samples, every
 * SC_WATER_SAMPLE metres, edges included.
 */
function scWaterCells(carve, b) {
  const out = [];
  const C = SC_WATER_CELL;
  const S = SC_WATER_SAMPLE;
  const i0 = Math.floor(b.x0 / C);
  const i1 = Math.floor(b.x1 / C);
  const j0 = Math.floor(b.z0 / C);
  const j1 = Math.floor(b.z1 / C);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      if (!wcTouches(carve, i * C, j * C, i * C + C, j * C + C)) continue;
      let wet = false;
      for (let dx = 0; dx <= C && !wet; dx += S) {
        for (let dz = 0; dz <= C && !wet; dz += S) if (wcDepth(carve, i * C + dx, j * C + dz) > 0) wet = true;
      }
      if (wet) out.push(i * C, j * C);
    }
  }
  return out;
}

/**
 * The water layer. `carve()` gives the active carve (wcBuild's result) or
 * null while there is none; `ground` is the terrain's height away from the
 * carve (the flat profile's offset).
 */
class ScWaterLayer {
  constructor(carve, ground) {
    this.carve = typeof carve === 'function' ? carve : () => null;
    this.ground = ground;
    this.meshes = [];
    this.built = null;
    this.fallback = null;
    this.stats = { builds: 0, seaMaterial: false, swaps: 0 };
  }

  /** Build the quads once the carve is known; follow the sea material if the engine remakes it. */
  update(sc) {
    const carve = this.carve();
    if (!carve || !carve.zones || carve.zones.length === 0) return;
    if (this.built !== carve) this._build(sc, carve);
    const world = sc.h && sc.h.world;
    if (!scSeaMaterial(world)) return;
    for (const m of this.meshes) {
      const want = scWaterMaterial(world, m.userData.waterY, null);
      if (want && m.material !== want) {
        m.material = want;
        this.stats.swaps += 1;
      }
    }
    this.stats.seaMaterial = true;
  }

  _build(sc, carve) {
    this.clear(sc);
    const C = sc.three.classes;
    const y = this.ground - carve.level;
    const world = sc.h && sc.h.world;
    this.stats.seaMaterial = !!scSeaMaterial(world);
    if (!this.stats.seaMaterial && !this.fallback) {
      this.fallback = new C.Lambert({ color: SC_WATER_FALLBACK });
      this.fallback.name = 'world-map-water';
    }
    const m = scWaterMaterial(world, y, this.fallback);
    this.cells = 0;
    for (const z of carve.zones) {
      const cells = scWaterCells(carve, z.box);
      if (cells.length === 0) continue;
      const pos = new Float32Array(cells.length * 6);
      const nrm = new Float32Array(cells.length * 6);
      const uv = new Float32Array(cells.length * 4);
      const idx = [];
      for (let q = 0; q < cells.length / 2; q++) {
        const x0 = cells[2 * q];
        const z0 = cells[2 * q + 1];
        const x1 = x0 + SC_WATER_CELL;
        const z1 = z0 + SC_WATER_CELL;
        pos.set([x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1], q * 12);
        nrm.set([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], q * 12);
        uv.set([0, 0, 1, 0, 1, 1, 0, 1], q * 8);
        const v = q * 4;
        idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
      }
      const g = new C.BufferGeometry();
      g.setAttribute('position', new C.BufferAttribute(pos, 3));
      g.setAttribute('normal', new C.BufferAttribute(nrm, 3));
      g.setAttribute('uv', new C.BufferAttribute(uv, 2));
      // The sea shader's depth below the surface (WATER_DEPTH): deep water.
      g.setAttribute('depth', new C.BufferAttribute(new Float32Array(cells.length * 2).fill(-5), 1));
      g.setIndex(idx);
      g.computeBoundingSphere();
      this.cells += cells.length / 2;
      const mesh = new C.Mesh(g, m);
      mesh.name = 'world-map-water-' + z.id;
      mesh.userData.waterY = y;
      mesh.onBeforeRender = () => scLiftSync(mesh.material);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      sc.root.add(mesh);
      this.meshes.push(mesh);
    }
    this.built = carve;
    this.stats.builds += 1;
  }

  /** Remove and dispose of the quads. */
  clear(sc) {
    this.cells = 0;
    for (const mesh of this.meshes) {
      try {
        if (mesh.parent) mesh.parent.remove(mesh);
        mesh.geometry.dispose();
      } catch (_e) {
        /* disposed anyway */
      }
    }
    this.meshes = [];
    this.built = null;
  }

  state() {
    const carve = this.carve();
    return {
      surfaces: this.meshes.length,
      cells: this.cells || 0,
      level: carve ? carve.level : null,
      seaMaterial: this.stats.seaMaterial,
      builds: this.stats.builds,
      swaps: this.stats.swaps,
      carve: carve ? Object.assign({ version: carve.version, ms: carve.ms == null ? null : carve.ms }, carve.stats) : null,
    };
  }
}
