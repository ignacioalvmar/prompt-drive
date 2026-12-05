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

function scan(profile, seed, list, bounds) {
  const hm = new Heightmap(seed, profile.heightmap);
  const half = Math.floor(profile.smoothWindow / 2);
  let minGround = Infinity;
  let maxGrade = 0;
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
    let prev = null;
    for (let i = 0; i < y.length; i++) {
      let s = 0;
      let c = 0;
      for (let k = i - half; k <= i + half; k++) if (k >= 0 && k < y.length) { s += y[k]; c++; }
      const sm = s / c;
      if (prev !== null) maxGrade = Math.max(maxGrade, Math.abs(sm - prev) / 10);
      prev = sm;
    }
  }
  return { minGround, maxGrade };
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

test('the scan detects steep, wet ground (native normal topography)', async () => {
  const { wp, list } = await corridors();
  const r = scan(NATIVE_NORMAL, 'Hanne!', list.slice(0, 1), wp.TERRAIN_BOUNDS);
  assert.ok(r.maxGrade > 0.5, 'native grade ' + r.maxGrade);
  assert.ok(r.minGround < wp.TERRAIN_BOUNDS.waterLevel, 'native min ground ' + r.minGround);
});

test('the built engine builds the Hills heightmap through the terrain seam', () => {
  const main = fs.readFileSync(path.join(repo, 'static/js/main.ca6b3355.chunk.js'), 'utf8');
  assert.ok(main.includes('const wrTerrain = WR_terrain(Vs.topography[s]);'), 'S4 patch present');
  assert.ok(main.includes('this.heightmap = new wi(e, wrTerrain.heightmap);'));
  assert.ok(!main.includes('this.heightmap = new wi(e, Vs.topography[s].heightmap);'), 'no unpatched path left');
});
