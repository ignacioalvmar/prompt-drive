/**
 * Scenery layer (worlds-plan.md, WP8), tested against the BUILT bundle
 * static/js/world.js in a VM, with a stub of the engine's mangled three.js
 * module and a straight fake road. Geometry itself is tested in
 * packages/world-plan/test/kits.test.js; this covers class resolution,
 * streaming, the draw-call bound, rebuilds, disposal and the API.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repo = path.join(__dirname, '..', '..');
const BUNDLE = fs.readFileSync(path.join(repo, 'static/js/world.js'), 'utf8');

function makeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

function load(search) {
  const warnings = [];
  const location = { search, href: 'http://localhost:3000/' + search, reload() {} };
  const sandbox = {
    console: { log() {}, warn: (m) => warnings.push(String(m)), error: (m) => warnings.push(String(m)) },
    URL,
    URLSearchParams,
    localStorage: makeStorage(),
    location,
    history: { state: null, replaceState() {} },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(BUNDLE, sandbox);
  return { WR: sandbox.WorldRoads, warnings };
}

const host = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

// --- stub three.js (r144 behaviour: flags set in constructors) ---------------

function makeThree() {
  const counts = { geometries: 0 };
  class Obj {
    constructor() {
      this.isObject3D = true;
      this.type = 'Object3D';
      this.children = [];
      this.parent = null;
      this.visible = true;
      this.matrixAutoUpdate = true;
      this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.rotation = { y: 0 };
    }
    add(c) {
      if (c.parent) c.parent.remove(c);
      c.parent = this;
      this.children.push(c);
    }
    remove(c) {
      const i = this.children.indexOf(c);
      if (i >= 0) {
        this.children.splice(i, 1);
        c.parent = null;
      }
    }
    updateMatrix() {}
    traverse(fn) {
      fn(this);
      for (const c of this.children) c.traverse(fn);
    }
    traverseVisible(fn) {
      if (!this.visible) return;
      fn(this);
      for (const c of this.children) c.traverseVisible(fn);
    }
  }
  class Group extends Obj {
    constructor() { super(); this.isGroup = true; this.type = 'Group'; }
  }
  class Mesh extends Obj {
    constructor(g, m) { super(); this.isMesh = true; this.type = 'Mesh'; this.geometry = g; this.material = m; this.userData = {}; }
  }
  class Scene extends Obj {
    constructor() {
      super();
      this.isScene = true;
      this.type = 'Scene';
      this.fog = { isFog: true, near: 20, far: 600, color: { getHexString: () => 'c0d0e0' } };
    }
  }
  class BufferGeometry {
    constructor() {
      this.isBufferGeometry = true;
      this.type = 'BufferGeometry';
      this.attributes = {};
      this.index = null;
      this.disposed = false;
      counts.geometries += 1;
    }
    setAttribute(n, a) { this.attributes[n] = a; }
    setIndex(i) { this.index = i; }
    computeBoundingSphere() {}
    dispose() {
      if (!this.disposed) {
        this.disposed = true;
        counts.geometries -= 1;
      }
    }
  }
  class BufferAttribute {
    constructor(array, itemSize) { this.isBufferAttribute = true; this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; }
  }
  class Lambert {
    constructor(p) { this.isMeshLambertMaterial = true; this.vertexColors = !!(p && p.vertexColors); this.fog = true; }
    dispose() {}
  }
  class Light extends Obj {
    constructor(type, intensity) { super(); this.isLight = true; this.type = type; this['is' + type] = true; this.intensity = intensity; this.color = { getHexString: () => 'ffffff' }; this.distance = 80; }
  }
  const scene = new Scene();
  // The engine's containers are plain Object3D (`G`).
  const container = new Obj();
  scene.add(container);
  scene.add(new Light('AmbientLight', 0.3));
  scene.add(new Light('DirectionalLight', 0.9));
  scene.add(new Light('SpotLight', 2));
  // The shipped bundle's letters (worlds-plan Appendix C), plus a decoy.
  const THREE = { B: Mesh, r: Group, G: Obj, g: BufferGeometry, f: BufferAttribute, D: Lambert, W: function Vector3() {} };
  return { THREE, scene, container, counts, classes: { Mesh, Group, Obj, BufferGeometry, BufferAttribute, Lambert } };
}

// --- fake road: straight along +x, 10 m nodes, 10 samples each ----------------

function makeRoad(count, w) {
  const nodes = [];
  for (let i = 0; i < count; i++) {
    const n = { i, p: { x: 10 * i, y: 0, z: 0 }, n: { x: 0, z: 1 }, a: 0, w, prev: null, next: null };
    n.ps = [];
    n.ns = [];
    for (let s = 0; s < 10; s++) {
      n.ps.push({ x: 10 * i + s, y: 0, z: 0 });
      n.ns.push({ x: 0, z: 1 });
    }
    if (i > 0) {
      nodes[i - 1].next = n;
      n.prev = nodes[i - 1];
    }
    nodes.push(n);
  }
  const roadState = { vehicleNode: null, vehicleIndex: null, discretisedTail: nodes[count - 1] };
  const at = (k) => {
    roadState.vehicleNode = nodes[k];
    roadState.vehicleIndex = k;
  };
  return { nodes, roadState, at };
}

function attach(WR, three, road) {
  WR._engineAttach({ roadState: road.roadState, ego: {}, sceneConfig: {}, THREE: three.THREE, world: { container: three.container } });
}

function pump(WR, passes) {
  for (let p = 0; p < passes; p++) WR._engineUpdate(0.1);
}

function sceneryMeshes(three) {
  const root = three.container.children.find((c) => c.name === 'world-scenery');
  return root ? root.children.length : 0;
}

test('the apron follows the kit of each zone: none on rural ground', () => {
  const { WR } = load('?world=test:deco');
  // test:deco: 160 rural, 220 urban, 140 suburban, then rural.
  assert.equal(WR._apron(10), 0);
  assert.equal(WR._apron(200), 2.95);
  assert.equal(WR._apron(400), 3.35);
  assert.equal(WR._apron(600), 0);
  const rural = load('').WR;
  assert.equal(rural._apron(200), 0);
  assert.deepEqual(host(rural.scenery.state()), { active: false, reason: 'rural' });
  assert.equal(host(rural.scenery.testBox()).code, 'no_scenery');
  // A guided world whose zones have no kerb has no scenery layer.
  const plain = load('?world=test:lanes').WR;
  assert.equal(plain.scenery.state().active, false);
});

test('streams one mesh per 8-node chunk around the car, nearest first, at most 7', () => {
  const { WR, warnings } = load('?world=test:deco');
  const three = makeThree();
  const road = makeRoad(700, 3.2);
  road.at(200);
  attach(WR, three, road);
  pump(WR, 1);
  let st = WR.scenery.state();
  assert.equal(st.active, true);
  assert.equal(st.failed, null);
  assert.deepEqual(host(st.three), { Mesh: 'letter', Group: 'letter', BufferGeometry: 'letter', BufferAttribute: 'letter', Lambert: 'letter' });
  assert.equal(st.chunks, 2, 'two chunks per pass');
  const first = host(WR.scenery._debugChunks()).map((c) => c.c);
  assert.deepEqual(first, [24, 25], 'the chunk under the car and the next one first');
  pump(WR, 5);
  st = WR.scenery.state();
  assert.deepEqual(host(st.range), { from: 184, to: 240 });
  assert.equal(st.chunks, 7);
  assert.equal(sceneryMeshes(three), 7);
  assert.ok(sceneryMeshes(three) <= 8, 'draw-call budget');
  assert.deepEqual(host(st.kits), { 'street.urban': 7 });
  assert.equal(st.env.fog.far, 600);
  assert.equal(st.env.spots, 1);
  assert.equal(st.env.sun, 0.9);
  // Every chunk mesh shares the one material and sits at its own origin.
  const root = three.container.children.find((c) => c.name === 'world-scenery');
  const mats = new Set(root.children.map((m) => m.material));
  assert.equal(mats.size, 1);
  assert.equal(root.children[0].material.vertexColors, true);
  assert.deepEqual(warnings, []);
});

test('moving on drops chunks behind and builds ahead; a zone change gets two runs', () => {
  const { WR } = load('?world=test:deco');
  const three = makeThree();
  const road = makeRoad(700, 3.2);
  road.at(200);
  attach(WR, three, road);
  pump(WR, 6);
  road.at(370);
  pump(WR, 6);
  const st = WR.scenery.state();
  // Nodes 360..406: chunks 45-50.
  assert.deepEqual(host(st.range), { from: 360, to: 408 });
  assert.equal(st.chunks, 6);
  assert.equal(st.disposed, 7);
  // Node 380 starts the suburban zone: chunk 47 (376..384) holds both kits.
  const c47 = host(WR.scenery._debugChunks()).find((c) => c.c === 47);
  assert.deepEqual(c47.runs.map((r) => [r.kit, r.from, r.to]), [['street.urban', 376, 380], ['street.suburban', 380, 384]]);
  assert.equal(c47.mesh, 'world-scenery-47');
  assert.deepEqual(host(st.kits), { 'street.urban': 3, 'street.suburban': 4 });
});

test('a width change restamped ahead rebuilds the chunks it touches', () => {
  const { WR } = load('?world=test:deco');
  const three = makeThree();
  const road = makeRoad(700, 3.2);
  road.at(200);
  attach(WR, three, road);
  pump(WR, 6);
  const before = WR.scenery.state();
  for (let i = 220; i < 230; i++) road.nodes[i].w = 4.8;
  pump(WR, 3);
  const after = WR.scenery.state();
  // Chunks 27 (216..224) and 28 (224..232) contain nodes 220-229.
  assert.equal(after.rebuilds - before.rebuilds, 2);
  assert.equal(after.chunks, 7);
});

test('chunks wait for the road to be discretised past their closing node', () => {
  const { WR } = load('?world=test:deco');
  const three = makeThree();
  const road = makeRoad(700, 3.2);
  road.at(200);
  road.roadState.discretisedTail = road.nodes[215];
  attach(WR, three, road);
  pump(WR, 6);
  // Chunk c closes at node 8(c + 1): only chunks 23-25 (to node 208) qualify.
  assert.deepEqual(host(WR.scenery._debugChunks()).map((c) => c.c), [23, 24, 25]);
  road.roadState.discretisedTail = road.nodes[699];
  pump(WR, 3);
  assert.equal(WR.scenery.state().chunks, 7);
});

test('the road unlinked behind the car leaves built chunks as they are', () => {
  const { WR } = load('?world=test:deco');
  const three = makeThree();
  const road = makeRoad(700, 3.2);
  road.at(200);
  attach(WR, three, road);
  pump(WR, 6);
  const before = host(WR.scenery._debugChunks());
  // Drive on 10 nodes; the engine keeps no node behind the car.
  for (let k = 201; k <= 210; k++) {
    road.nodes[k].prev = null;
    road.roadState.head = road.nodes[k];
    road.at(k);
    pump(WR, 1);
  }
  pump(WR, 4);
  const st = WR.scenery.state();
  assert.equal(st.rebuilds, 0);
  const after = host(WR.scenery._debugChunks());
  // Chunk 25 (200..208), now behind the car, keeps its full run; nodes
  // 200..246 are chunks 25-30, 30 being new.
  assert.deepEqual(after.find((c) => c.c === 25).runs, before.find((c) => c.c === 25).runs);
  assert.deepEqual(after.find((c) => c.c === 25).runs.map((r) => [r.from, r.to]), [[200, 208]]);
  assert.deepEqual(after.map((c) => c.c), [25, 26, 27, 28, 29, 30]);
});

test('a chunk the road head falls in starts at the head, sealed there', () => {
  const { WR } = load('?world=test:deco');
  const three = makeThree();
  const road = makeRoad(700, 3.2);
  // A load at node 205: no nodes behind it.
  for (let i = 0; i < 205; i++) road.nodes[i].ps = null;
  road.nodes[205].prev = null;
  road.roadState.head = road.nodes[205];
  road.at(205);
  attach(WR, three, road);
  pump(WR, 6);
  const chunks = host(WR.scenery._debugChunks());
  assert.deepEqual(chunks.map((c) => c.c), [25, 26, 27, 28, 29, 30]);
  assert.deepEqual(chunks[0].runs.map((r) => [r.kit, r.from, r.to]), [['street.urban', 205, 208]]);
  // 3 nodes x 10 samples: 30 quads per strip, 4 faces x 2 sides; one cap
  // (1 quad = 2 triangles) per side at the head only.
  assert.equal(chunks[0].triangles, 2 * 4 * 30 * 2 + 2 * 2);
  assert.equal(chunks[1].triangles, 2 * 4 * 80 * 2);
});

test('five regenerations leave no geometry behind', () => {
  const { WR } = load('?world=test:deco');
  const three = makeThree();
  const baseline = three.counts.geometries;
  for (let r = 0; r < 5; r++) {
    const road = makeRoad(700, 3.2);
    road.at(200 + r * 10);
    attach(WR, three, road);
    pump(WR, 6);
    assert.equal(WR.scenery.testBox({ ahead: 30 }).ok, true);
    const chunks = WR.scenery.state().chunks;
    assert.ok(chunks === 6 || chunks === 7);
    assert.equal(three.counts.geometries - baseline, chunks + 1, 'the chunks and the test box');
    WR._engineReset();
    assert.equal(three.counts.geometries, baseline, 'reset ' + (r + 1) + ' disposed everything');
    assert.equal(sceneryMeshes(three), 0);
  }
  assert.equal(WR.scenery.state().resets, 5);
});

test('test box stands on the road ahead in the scenery material and clears', () => {
  const { WR } = load('?world=test:deco');
  const three = makeThree();
  const road = makeRoad(700, 3.2);
  road.at(200);
  attach(WR, three, road);
  const res = host(WR.scenery.testBox({ ahead: 40, side: 2, size: 2 }));
  assert.equal(res.ok, true);
  assert.equal(res.node, 204);
  assert.deepEqual([res.x, res.y, res.z], [2040, 1, 2]);
  assert.equal(res.ahead, 40);
  const st = WR.scenery.state();
  assert.equal(st.testBox.node, 204);
  const box = three.container.children.find((c) => c.name === 'world-scenery').children.find((m) => m.name === 'world-scenery-testbox');
  assert.ok(box);
  assert.equal(box.geometry.attributes.position.count, 24);
  assert.equal(box.geometry.index.length, 36);
  assert.equal(WR.scenery.clearTestBox(), true);
  assert.equal(box.geometry.disposed, true);
  assert.equal(WR.scenery.state().testBox, null);
  assert.equal(WR.scenery.clearTestBox(), false);
});

test('hiding the layer disposes its chunks; showing it streams them back', () => {
  const { WR } = load('?world=test:deco');
  const three = makeThree();
  const road = makeRoad(700, 3.2);
  road.at(200);
  attach(WR, three, road);
  pump(WR, 6);
  assert.equal(WR.scenery.enabled(false), false);
  assert.equal(WR.scenery.state().chunks, 0);
  pump(WR, 3);
  assert.equal(WR.scenery.state().chunks, 0);
  assert.equal(WR.scenery.enabled(true), true);
  pump(WR, 6);
  assert.equal(WR.scenery.state().chunks, 7);
});

test('real names win over letters; the scene is searched when both are missing', () => {
  const three = makeThree();
  const named = { Mesh: three.classes.Mesh, Group: three.classes.Group, BufferGeometry: three.classes.BufferGeometry, BufferAttribute: three.classes.BufferAttribute, MeshLambertMaterial: three.classes.Lambert };
  let { WR } = load('?world=test:deco');
  let road = makeRoad(700, 3.2);
  road.at(200);
  WR._engineAttach({ roadState: road.roadState, THREE: named, world: { container: three.container } });
  pump(WR, 1);
  assert.equal(WR.scenery.state().three.Mesh, 'name');
  WR._engineReset();
  // 'B' is not a Mesh here; a live mesh in the scene gives the class.
  ({ WR } = load('?world=test:deco'));
  const decoy = Object.assign({}, three.THREE, { B: three.classes.Group });
  three.scene.add(new three.classes.Mesh(null, null));
  road = makeRoad(700, 3.2);
  road.at(200);
  WR._engineAttach({ roadState: road.roadState, THREE: decoy, world: { container: three.container } });
  pump(WR, 1);
  assert.equal(WR.scenery.state().three.Mesh, 'scene');
  assert.equal(WR.scenery.state().failed, null);
});

// --- highway kit (WP10) ----------------------------------------------------------

function highwayRoad(count) {
  const road = makeRoad(count, 5.25);
  for (const n of road.nodes) {
    n.laneTotal = 3;
    n.vmax = 36.1;
  }
  return road;
}

function highwayWorld(three, roadMaterial) {
  const segs = roadMaterial ? [{ mesh: { geometry: { attributes: { laneParam: {}, uv: {} } }, material: roadMaterial } }] : [];
  return { container: three.container, roadController: { nearSegs: segs, farSegs: [] }, getNearGridHeightAt: () => -1 };
}

test('a highway streams 20-node chunks of two meshes each: at most 12 draw calls', () => {
  const { WR, warnings } = load('?world=highway');
  const three = makeThree();
  const road = highwayRoad(700);
  const roadMat = { name: 'engine-road' };
  road.at(200);
  WR._engineAttach({ roadState: road.roadState, THREE: three.THREE, world: highwayWorld(three, roadMat) });
  pump(WR, 1);
  assert.equal(WR.scenery.state().chunks, 1, 'one chunk per pass');
  pump(WR, 8);
  const st = WR.scenery.state();
  assert.equal(st.failed, null);
  assert.deepEqual(host(st.layout), { chunkNodes: 20, behind: 12, ahead: 88, buildsPerPass: 1 });
  // Nodes 188..288: chunks 9-14.
  assert.deepEqual(host(st.range), { from: 180, to: 300 });
  assert.equal(st.chunks, 6);
  assert.equal(st.meshes, 12);
  assert.equal(sceneryMeshes(three), 12, 'draw-call budget: +12');
  assert.deepEqual(host(st.kits), { motorway: 6 });
  assert.equal(st.paving, 'roadController');
  const root = three.container.children.find((c) => c.name === 'world-scenery');
  const paving = root.children.filter((m) => /^world-scenery-paving-/.test(m.name));
  assert.equal(paving.length, 6);
  for (const m of paving) {
    assert.equal(m.material, roadMat, 'paving in the engine road material');
    assert.equal(m.receiveShadow, true);
    assert.equal(m.geometry.attributes.laneParam.itemSize, 3);
    assert.equal(m.geometry.attributes.uv.itemSize, 2);
  }
  const solid = root.children.filter((m) => !/paving/.test(m.name));
  assert.equal(new Set(solid.map((m) => m.material)).size, 1, 'one shared Lambert material');
  // The seeded layout reaches the chunks: features in range are built.
  const chunks = host(WR.scenery._debugChunks());
  const f = host(WR.scenery.features(180, 299));
  assert.equal(f.ok, true);
  const built = chunks.flatMap((c) => c.objects.filter((o) => o.type === 'overpass').map((o) => o.node));
  assert.deepEqual(built, f.overpasses);
  assert.deepEqual(host(st.highway.seed), 'highway', 'no seed stored: the default');
  assert.deepEqual(warnings, []);
});

test('highway features follow the engine seed; walls and apron come from the kit', () => {
  const { WR } = load('?world=highway');
  const a = host(WR.scenery.features(0, 5000));
  assert.equal(a.ok, true);
  assert.equal(a.seed, 'highway');
  for (let i = 1; i < a.overpasses.length; i++) {
    const gap = a.overpasses[i] - a.overpasses[i - 1];
    assert.ok(gap >= 120 && gap <= 250, 'an overpass every 1.2-2.5 km');
  }
  assert.ok(a.walls.every((w) => w.side === 'left' || w.side === 'right'));
  WR._engineBegin({ seed: 'b4e6eba7' });
  const b = host(WR.scenery.features(0, 5000));
  assert.equal(b.seed, 'b4e6eba7');
  assert.notDeepEqual(b.overpasses, a.overpasses);
  assert.equal(host(WR.scenery.state()).highway.seedSource, 'engine');
  assert.equal(host(WR.scenery.features(10, 5)).code, 'bad_range');
  // Street worlds have no highway features and no kit walls.
  const deco = load('?world=test:deco').WR;
  assert.equal(host(deco.scenery.features(0, 10)).code, 'no_highway');
  assert.equal(deco._walls(200, 3.2), null);
  assert.equal(load('').WR._walls(10, 3.2), null);
  assert.deepEqual(host(WR._walls(10, 5.25)), { left: 8.25, right: 6.93 });
});

test('without the engine road material the paving falls back to a grey Lambert', () => {
  const { WR } = load('?world=highway');
  const three = makeThree();
  const road = highwayRoad(700);
  road.at(200);
  WR._engineAttach({ roadState: road.roadState, THREE: three.THREE, world: highwayWorld(three, null) });
  pump(WR, 3);
  const st = WR.scenery.state();
  assert.equal(st.failed, null);
  assert.match(st.paving, /^fallback \(no_road_segment\)$/);
  const root = three.container.children.find((c) => c.name === 'world-scenery');
  const paving = root.children.find((m) => /^world-scenery-paving-/.test(m.name));
  assert.equal(paving.material.isMeshLambertMaterial, true);
  // A reset disposes every chunk's two geometries.
  const baseline = three.counts.geometries;
  assert.ok(baseline >= 6);
  WR._engineReset();
  assert.equal(sceneryMeshes(three), 0);
});

test('missing classes turn the layer off without touching the engine', () => {
  const { WR, warnings } = load('?world=test:deco');
  const three = makeThree();
  const road = makeRoad(700, 3.2);
  road.at(200);
  assert.doesNotThrow(() => {
    WR._engineAttach({ roadState: road.roadState, THREE: {}, world: { container: three.container } });
    pump(WR, 3);
  });
  const st = WR.scenery.state();
  // The container itself gives the Group class; the scene has nothing else.
  assert.match(st.failed, /three\.js classes not found: Mesh, BufferGeometry, BufferAttribute, Lambert$/);
  assert.equal(st.chunks, 0);
  assert.equal(host(WR.scenery.testBox()).code, 'scenery_failed');
  assert.ok(warnings.some((w) => /scenery disabled/.test(w)));
  // The rest of the facade still runs.
  assert.equal(WR.live().vehicleIndex, 200);
});
