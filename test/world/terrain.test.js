/**
 * Terrain of guided worlds (worlds-plan.md, WP4 / seam S4), scanned with the
 * engine's OWN heightmap class: the code from `var ui = class {` up to the
 * grass texture import in src-extracted/deobfuscated.js runs in a VM with the
 * vendored alea PRNG, so heights are exactly what the game computes.
 *
 * The road height model follows `extendMidline` / `smoothHeight`: node y is
 * max(ground, water level), then a centred moving average over the smoothing
 * window; grade is the rise between consecutive 10 m nodes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repo = path.join(__dirname, '..', '..');

function loadEngineHeightmap() {
  const D = fs.readFileSync(path.join(repo, 'src-extracted/deobfuscated.js'), 'utf8');
  const startAnchor = '  var ui = class {';
  const endAnchor = '  var fi = i.p + "static/media/grass_summer_01';
  const start = D.indexOf(startAnchor);
  const end = D.indexOf(endAnchor);
  assert.ok(start > 0 && end > start, 'heightmap anchors found in deobfuscated.js');
  assert.equal(D.indexOf(startAnchor, start + 1), -1, 'heightmap start anchor is unique');
  const ctx = { window: {}, Math, console };
  ctx.window.window = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(repo, 'alea.min.js'), 'utf8'), ctx);
  if (!ctx.window.alea && ctx.alea) ctx.window.alea = ctx.alea;
  vm.runInContext('var Ze = "x";\n' + D.slice(start, end) + '\nwindow.wi = wi;', ctx);
  return ctx.window.wi;
}

const Heightmap = loadEngineHeightmap();

// Native `normal` topography (Ms.topography.normal), the control case.
const NATIVE_NORMAL = {
  heightmap: { heightScale: 160, heightOffset: 95, resolutions: [3, 12, 24], compound: false, squared: true, depthHeightFactor: 1 },
  smoothWindow: 7,
};

const SEEDS = ['Hanne!', '3b2f86cd', 'b4e6eba7', 'deadbeef'];

async function corridors() {
  const wp = await import('../../packages/world-plan/index.js');
  const out = [];
  const long = wp.expandSegments([[10, 0], [1000, 0.002], [1000, -0.002], [1000, 0.003], [1000, -0.003], [990, 0]]);
  const basic = wp.expandSegments([[40, 0], [47, 0.072], [20, 0], [3, -1.13], [20, 0], [5, 0.6], [5, -0.6], [20, 0], [2, -1.7]]);
  out.push(wp.runCorridor({ x: 1200, z: -800, a: 0.6 }, (k) => long[k] || 0, 5000));
  out.push(wp.runCorridor({ x: -2500, z: 1900, a: 2.1 }, (k) => basic[k] || 0, 2000));
  for (let d = 0; d < 4; d++) {
    out.push(wp.runCorridor({ x: -3000 + d * 1400, z: 2000 - d * 1000, a: (d / 4) * Math.PI * 2 + 0.3 }, () => 0, 2000));
  }
  return { wp, list: out };
}

function scan(profile, seed, list, bounds, speed) {
  const hm = new Heightmap(seed, profile.heightmap);
  const half = Math.floor(profile.smoothWindow / 2);
  let minGround = Infinity;
  let maxGrade = 0;
  let climb = 0;
  let run = 0;
  let maxAccel = 0;
  for (const nodes of list) {
    const y = new Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const g = hm.getXZ(n.x, n.z);
      minGround = Math.min(minGround, g);
      // Ground beside the road too: sea walls and water come from there.
      const nx = -Math.sin(n.a);
      const nz = Math.cos(n.a);
      for (const off of [-60, -20, 20, 60]) minGround = Math.min(minGround, hm.getXZ(n.x + nx * off, n.z + nz * off));
      y[i] = Math.max(g, bounds.waterLevel);
    }
    const sm = new Array(y.length);
    for (let i = 0; i < y.length; i++) {
      let s = 0;
      let c = 0;
      for (let k = i - half; k <= i + half; k++) if (k >= 0 && k < y.length) { s += y[k]; c++; }
      sm[i] = s / c;
      if (i > 0) {
        maxGrade = Math.max(maxGrade, Math.abs(sm[i] - sm[i - 1]) / 10);
        climb += Math.max(0, sm[i] - sm[i - 1]);
        run += 10;
      }
    }
    // Vertical acceleration over crests and sags at `speed`: v^2 * |y''|,
    // with y'' over a 30 m stencil (the 7-node average leaves a ripple at
    // the 10 m node spacing that the wheels do not feel as a curve).
    if (speed) for (let i = 3; i < sm.length - 3; i++) maxAccel = Math.max(maxAccel, (speed * speed * Math.abs(sm[i + 3] - 2 * sm[i] + sm[i - 3])) / 900);
  }
  return { minGround, maxGrade, climbPerKm: (climb / run) * 1000, maxAccel };
}

test('gentle terrain: no water anywhere near the road and grades under 8%', async () => {
  const { wp, list } = await corridors();
  const bounds = wp.TERRAIN_BOUNDS;
  const gentle = wp.terrainProfile('gentle');
  assert.ok(list.reduce((n, c) => n + c.length, 0) > 2000 * 5, 'several 2,000-node corridors');
  for (const seed of SEEDS) {
    const r = scan(gentle, seed, list, bounds);
    const at = `seed ${seed}: min ground ${r.minGround.toFixed(1)} m, max grade ${(r.maxGrade * 100).toFixed(2)}%`;
    // Above 20 m the native origin search stops on its first probe, and the
    // water checks (bridges at 2 m, feelers at 4-6 m) can never fire.
    assert.ok(r.minGround > bounds.originHeight, at);
    assert.ok(r.maxGrade < bounds.maxGrade, at);
  }
});

// Road complexity (relief ladders): every rung of every guided kind stays
// dry and under its kind's grade ceiling, rungs climb strictly, and crests
// stay comfortable at the kind's speed (motorway 120 km/h, town 50 km/h).
const LADDER_SPEED = { highway: 33.3, suburban: 13.9, urban: 13.9 };
const LADDER_ACCEL = { highway: 1.3, suburban: 0.5, urban: 0.5 };

test('relief ladders: dry, under the ceiling, monotone and comfortable on every rung', async () => {
  const { wp, list } = await corridors();
  const bounds = wp.TERRAIN_BOUNDS;
  for (const name of Object.keys(wp.TERRAIN_LADDERS)) {
    const ceiling = wp.TERRAIN_LADDERS[name].ceiling;
    let prev = null;
    for (const level of wp.TERRAIN_LEVELS) {
      const rung = wp.terrainRung(name, level);
      let worst = { minGround: Infinity, maxGrade: 0, climbPerKm: 0, maxAccel: 0 };
      for (const seed of SEEDS) {
        const r = scan(rung, seed, list, bounds, LADDER_SPEED[name]);
        worst = { minGround: Math.min(worst.minGround, r.minGround), maxGrade: Math.max(worst.maxGrade, r.maxGrade), climbPerKm: worst.climbPerKm + r.climbPerKm / SEEDS.length, maxAccel: Math.max(worst.maxAccel, r.maxAccel) };
      }
      const at = name + ':' + level + ' min ground ' + worst.minGround.toFixed(1) + ' m, max grade ' + (worst.maxGrade * 100).toFixed(2) + '%, climb ' + worst.climbPerKm.toFixed(2) + ' m/km, accel ' + worst.maxAccel.toFixed(2) + ' m/s2';
      assert.ok(worst.minGround > bounds.originHeight, at);
      assert.ok(worst.maxGrade < ceiling, at);
      assert.ok(worst.maxAccel <= LADDER_ACCEL[name], at);
      if (prev) {
        assert.ok(worst.maxGrade > prev.maxGrade, at + ' (steeper than the rung below)');
        assert.ok(worst.climbPerKm > prev.climbPerKm, at + ' (more climbing than the rung below)');
      }
      prev = worst;
    }
  }
});

test('the scan detects steep, wet ground (native normal topography)', async () => {
  const { wp, list } = await corridors();
  const r = scan(NATIVE_NORMAL, 'Hanne!', list.slice(0, 1), wp.TERRAIN_BOUNDS);
  assert.ok(r.maxGrade > 0.5, 'native grade ' + r.maxGrade);
  assert.ok(r.minGround < wp.TERRAIN_BOUNDS.waterLevel, 'native min ground ' + r.minGround);
});

test('the built engine builds the Hills heightmap through the terrain seam', () => {
  const main = fs.readFileSync(path.join(repo, 'static/js/main.ca6b3355.chunk.js'), 'utf8');
  assert.ok(main.includes('const wrTerrain = WR_terrain(Vs.topography[s], s);'), 'S4 patch present (with the level)');
  assert.ok(main.includes('this.heightmap = WR_heightmap(e, wrTerrain, wi);'));
  assert.ok(main.includes('const hm = new Heightmap(seed, terrain.heightmap);'), 'the composite seam builds the engine heightmap');
  assert.ok(!main.includes('this.heightmap = new wi(e, Vs.topography[s].heightmap);'), 'no unpatched path left');
});

test('a journey blends its legs’ relief by axis distance (WR_blend in the built engine)', async () => {
  const wp = await import('../../packages/world-plan/index.js');
  const main = fs.readFileSync(path.join(repo, 'static/js/main.ca6b3355.chunk.js'), 'utf8');
  const start = main.indexOf('  const WR_blend = ');
  const end = main.indexOf('  // Road-aware ground', start);
  assert.ok(start > 0 && end > start, 'WR_blend in the built bundle');
  const ctx = { Math, WR_on: () => true };
  vm.createContext(ctx);
  vm.runInContext(main.slice(start, end).replace('const WR_blend =', 'WR_blend ='), ctx);
  const A = wp.terrainRung('urban', 'hard').heightmap;
  const B = wp.terrainRung('highway', 'hard').heightmap;
  // The rungs live in `live` too (append-only: a live edit adds rungs).
  const live = { first: 0, bands: [{ a: 1000, len: 600, from: 0, to: 1 }], origin: { x: 0, z: 0, a: Math.PI / 2, cx: Math.cos(Math.PI / 2), cz: Math.sin(Math.PI / 2) }, profiles: [A, B], names: ['urban:hard', 'highway:hard'] };
  const terrain = { name: 'journey:hard', heightmap: A, journey: { origin: { x: 0, z: 0, a: Math.PI / 2 }, profiles: [A, B], names: ['urban:hard', 'highway:hard'], live } };
  const seed = '3b2f86cd';
  const hm = new Heightmap(seed, A);
  ctx.WR_blend(hm, seed, terrain, Heightmap);
  const a = new Heightmap(seed, A);
  const b = new Heightmap(seed, B);
  for (const x of [-700, 0, 450]) {
    // One rung inside each leg, both argument forms (the count passes through).
    assert.equal(hm.getXZ(x, 500), a.getXZ(x, 500));
    assert.equal(hm.getXZ(x, 500, undefined), a.getXZ(x, 500, undefined));
    assert.equal(hm.getXZ(x, 2000), b.getXZ(x, 2000));
    assert.equal(hm.getXZLayer(x, 2000, 0), b.getXZLayer(x, 2000, 0));
    // Between them in the band, and continuous across it.
    const mid = hm.getXZ(x, 1300);
    const lo = Math.min(a.getXZ(x, 1300), b.getXZ(x, 1300));
    const hi = Math.max(a.getXZ(x, 1300), b.getXZ(x, 1300));
    assert.ok(mid >= lo - 1e-9 && mid <= hi + 1e-9);
    let worst = 0;
    for (let z = 900; z < 1700; z += 1) worst = Math.max(worst, Math.abs(hm.getXZ(x, z + 1) - hm.getXZ(x, z)));
    assert.ok(worst < 0.2, 'height step per metre ' + worst);
  }
  // The axis is read live: moving node 0 moves the blend; before node 0
  // is placed (origin null) only the first leg's relief answers.
  live.origin = { x: 0, z: 1000, a: Math.PI / 2, cx: Math.cos(Math.PI / 2), cz: Math.sin(Math.PI / 2) };
  assert.equal(hm.getXZ(0, 2000), a.getXZ(0, 2000));
  assert.equal(hm.getXZ(0, 3000), b.getXZ(0, 3000));
  live.origin = null;
  assert.equal(hm.getXZ(0, 3000), a.getXZ(0, 3000));
  // The bands are read live: moving them moves the blend.
  live.origin = { x: 0, z: 0, a: Math.PI / 2, cx: Math.cos(Math.PI / 2), cz: Math.sin(Math.PI / 2) };
  live.bands = [];
  assert.equal(hm.getXZ(0, 2000), a.getXZ(0, 2000));
  // A rung added after the heightmap was built (a live journey edit) is
  // built when first asked for.
  const C = wp.terrainRung('suburban', 'easy').heightmap;
  live.profiles.push(C);
  live.names.push('suburban:easy');
  live.bands = [{ a: 1000, len: 600, from: 0, to: 2 }];
  assert.equal(hm.getXZ(0, 3000), new Heightmap(seed, C).getXZ(0, 3000));
});

test('the native hills ladder is the Hills scene’s own topographies (built engine)', async () => {
  const wp = await import('../../packages/world-plan/index.js');
  const { TOPOGRAPHY } = require('./engine-harness.js');
  for (const level of wp.TERRAIN_LEVELS) {
    const own = TOPOGRAPHY[level].heightmap;
    const rung = wp.terrainRung('rural', level).heightmap;
    for (const k of ['heightScale', 'heightOffset', 'compound', 'squared', 'depthHeightFactor']) assert.equal(rung[k], own[k], level + ' ' + k);
    assert.deepEqual(rung.resolutions, Array.from(own.resolutions), level + ' resolutions');
  }
});
