/**
 * World viewer, the pure part (tools/world-viewer/scene.js): the pack as the
 * viewer draws and queries it, on the committed Ingolstadt pack and route.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const repo = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');
const imp = (rel) => import(pathToFileURL(path.join(repo, rel)).href);
const WORLD_DIR = 'worlds/ingolstadt-01/2026.12/';
const ROUTE = JSON.parse(read('maps/ingolstadt-01/2026.12/route.json'));
const CORRIDOR = JSON.parse(read('maps/ingolstadt-01/2026.12/corridor.json'));

async function setup() {
  const S = await imp('tools/world-viewer/scene.js');
  const { decodeWorldPack } = await imp('packages/world-plan/src/pack/pack.js');
  const { runCorridor } = await imp('packages/world-plan/src/recurrence.js');
  const files = {};
  for (const f of ['manifest.json', 'network.json', 'areas.json', 'LICENSE', 'NOTICE.md']) files[f] = read(WORLD_DIR + f);
  const pack = decodeWorldPack(files);
  return { S, pack, scene: S.buildScene(pack), runCorridor };
}

test('the scene holds the whole pack, in metres, inside the import area', async () => {
  const { pack, scene } = await setup();
  const w = pack.world;
  assert.equal(scene.edges.length, w.network.edges.length);
  assert.equal(scene.vertices.size, w.network.vertices.length);
  assert.equal(scene.buildings.length, w.areas.buildings.length);
  assert.equal(scene.zones.length, w.areas.zones.length);
  assert.equal(scene.points.length, w.network.points.length);
  const e0 = w.network.edges[0];
  assert.deepEqual(scene.edges[0].pts[0], [e0.geom[0] / 10, e0.geom[1] / 10], 'decimetres to metres');
  // The import bbox (3 x 3 km round the old town) contains the road network.
  const b = scene.bounds;
  assert.ok(b.x1 - b.x0 > 2900 && b.x1 - b.x0 < 3100, 'about 3 km east-west: ' + (b.x1 - b.x0));
  assert.ok(b.z1 - b.z0 > 2900 && b.z1 - b.z0 < 3100, 'about 3 km north-south: ' + (b.z1 - b.z0));
  const inside = scene.edges.filter((ed) => ed.pts.every(([x, z]) => x >= b.x0 - 1 && x <= b.x1 + 1 && z >= b.z0 - 1 && z <= b.z1 + 1)).length;
  assert.ok(inside / scene.edges.length > 0.9, 'most edges lie inside the import area');
});

test('hit tests find the road, building and area under a point', async () => {
  const { S, scene } = await setup();
  const ed = scene.edges.find((x) => x.e.cls === 'secondary' && x.pts.length >= 3);
  const [ax, az] = ed.pts[1];
  const hit = S.nearestEdge(scene, ax + 1, az, 5);
  assert.ok(hit, 'an edge within 5 m');
  assert.ok(hit.dist <= 1.0001);
  assert.equal(S.nearestEdge(scene, 99999, 99999, 5), null);

  // A point inside a building: the centroid of its first triangle.
  const b = scene.buildings.find((x) => x.a.tri && x.a.tri.length >= 3 && x.holes.length === 0);
  const t = b.a.tri.slice(0, 3).map((i) => b.outer[i]);
  const cx = (t[0][0] + t[1][0] + t[2][0]) / 3;
  const cz = (t[0][1] + t[1][1] + t[2][1]) / 3;
  assert.equal(S.buildingAt(scene, cx, cz), b);
  assert.equal(S.buildingAt(scene, 99999, 99999), null);

  const zn = S.zoneAt(scene, cx, cz);
  assert.ok(zn === null || typeof zn.a.kind === 'string');
  const v = S.nearestRoutableVertex(scene, ax, az, 200);
  assert.ok(v && v.v.routable);
});

test('a route draws along its OSM edges and its engine road matches the corridor', async () => {
  const { S, scene, runCorridor } = await setup();
  const geom = S.routeGeometry(scene, ROUTE);
  const first = scene.vertices.get(ROUTE.route.vertices[0]);
  const last = scene.vertices.get(ROUTE.route.vertices[ROUTE.route.vertices.length - 1]);
  assert.deepEqual(geom[0], [first.x, first.z], 'starts at the first vertex');
  assert.deepEqual(geom[geom.length - 1], [last.x, last.z], 'ends at the last');
  let len = 0;
  for (let k = 1; k < geom.length; k++) len += Math.hypot(geom[k][0] - geom[k - 1][0], geom[k][1] - geom[k - 1][1]);
  assert.ok(Math.abs(len - ROUTE.route.length) < 0.5, 'as long as route.json says: ' + len);

  const road = S.corridorRoad(CORRIDOR);
  const steer = [];
  for (const [n, q] of CORRIDOR.steer.runs) for (let i = 0; i < n; i++) steer.push(q / CORRIDOR.steer.quant);
  assert.equal(road.nodes.length, steer.length + S.RUNOUT_NODES + 1);
  const ref = runCorridor({ i: 0, x: CORRIDOR.pose0.x, z: CORRIDOR.pose0.z, a: CORRIDOR.pose0.a }, (k) => steer[k] || 0, steer.length);
  assert.deepEqual(road.nodes.slice(0, ref.length), ref, 'the engine recurrence over the steer table');
  assert.deepEqual([road.spawnNode, road.startNode, road.routeEndNode], [CORRIDOR.spawnNode, CORRIDOR.startNode, CORRIDOR.routeEndNode]);
  assert.equal(road.edgeAt(road.startNode).name, 'Neuburger Straße');
  assert.equal(road.along[0], 0);
  assert.ok(road.along[road.routeEndNode] > 3000);
  const nn = S.nearestNode(road, road.nodes[100].x + 1, road.nodes[100].z, 0, 200);
  assert.equal(nn.k, 100);

  // The car stands 5 nodes past the first node the engine keeps.
  assert.equal(S.startNodeParam(road, road.spawnNode), null, 'the route start is a fresh load');
  assert.equal(S.startNodeParam(road, 150), 145);
});

test('saved-progress keys of one world are found, and only those', async () => {
  const { S } = await setup();
  const keys = ['3b2f86cd_Hills_easy_world-map-draft-abc_node', '3b2f86cd_Hills_easy_world-map-draft-abc_progress', '3b2f86cd_Hills_easy_node', 'x_world-map-draft-abcd_node', null];
  assert.deepEqual(S.progressNodeKeys(keys, '_world-map-draft-abc'), ['3b2f86cd_Hills_easy_world-map-draft-abc_node']);
});
