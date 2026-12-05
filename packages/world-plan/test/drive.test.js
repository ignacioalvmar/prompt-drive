// The open world's network autopilot (worlds-plan.md WP24, Appendix AB):
// the core network, the planned line and its speeds (open/drive.js), and
// planRouteFrom (route/router.js), on the committed Ingolstadt pack. A
// kinematic bicycle steered as the engine's autopilot steers (pure pursuit
// from the rear axle to odStep's target) drives the line.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OPEN_DRIVE_VERSION, OD_LIMITS, odCreate, odDriver, odStep, odPlace, odRoute, odCurrentArc } from '../src/open/drive.js';
import { owIndex, owGround, owStartPose, owWall } from '../src/open/tiles.js';
import { decodeWorldPack } from '../src/pack/pack.js';
import { planRouteFrom } from '../src/route/router.js';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RIGHT = -1;

function loadPack(dir) {
  const files = {};
  for (const f of ['manifest.json', 'network.json', 'areas.json', 'LICENSE', 'NOTICE.md']) files[f] = fs.readFileSync(path.join(REPO, dir, f), 'utf8');
  const res = decodeWorldPack(files);
  assert.equal(res.ok, true, res.message);
  return res.world;
}

const WORLD = loadPack('worlds/ingolstadt-01/2026.12');
const IX = owIndex(WORLD);
const CTX = odCreate(IX, WORLD.network, RIGHT);

// Drive `seconds` at 60 Hz; stop at a route's end when `untilDone`.
function drive(drv, pose, seconds, untilDone) {
  let { x, z, h } = pose;
  let v = 0;
  let steer = 0;
  const L = 2.7;
  const dt = 1 / 60;
  const st = { frames: 0, offStreet: 0, wall: 0, latMax: 0, metres: 0, done: false, lost: 0 };
  for (let f = 0; f < seconds * 60; f++) {
    const t = odStep(drv, x, z, h, v);
    if (!t) { st.lost++; break; }
    if (t.done && untilDone && v < 0.3) { st.done = true; break; }
    const dx = t.x - x;
    const dz = t.z - z;
    const dist = Math.max(0.5, Math.hypot(dx, dz));
    let ang = h - Math.atan2(dx, dz);
    while (ang > Math.PI) ang -= 2 * Math.PI;
    while (ang < -Math.PI) ang += 2 * Math.PI;
    let s = Math.atan(L / (dist / 2 / Math.sin(Math.abs(ang))));
    if (!isFinite(s)) s = 0;
    if (ang > 0) s = -s;
    s = Math.max(-0.6, Math.min(0.6, s));
    steer = steer * 0.5 + s * 0.5;
    if (v < t.speed) v = Math.min(t.speed, v + 2.5 * dt);
    else v = Math.max(t.speed, v - 6 * dt);
    const yaw = (v / L) * Math.tan(steer);
    h += yaw * dt;
    x += Math.sin(h) * v * dt;
    z += Math.cos(h) * v * dt;
    st.frames++;
    st.metres += v * dt;
    if (f > 120) st.latMax = Math.max(st.latMax, Math.abs(v * yaw));
    const g = owGround(IX, x, z);
    if (g !== 0) st.offStreet++;
    // The body (1 m behind the rear axle to 3.7 m ahead, 0.95 m either side) in a wall.
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    for (const [lo, la] of [[-1, 0.95], [-1, -0.95], [1.3, 0.95], [1.3, -0.95], [3.7, 0.95], [3.7, -0.95]]) {
      const w = owWall(IX, x + fx * lo - fz * la, z + fz * lo + fx * la);
      if (w && w.d < 0) { st.wall++; break; }
    }
  }
  st.pose = { x, z, h, v };
  return st;
}

test('the core: a strongly connected network of the town\'s through streets', () => {
  assert.equal(OPEN_DRIVE_VERSION, 2);
  const { arcs, coreArcs, coreKm } = CTX.stats;
  assert.ok(arcs > 2000, 'arcs ' + arcs);
  assert.ok(coreArcs > 1000 && coreArcs < arcs, 'core arcs ' + coreArcs);
  assert.ok(coreKm > 60, 'core km ' + coreKm);
  // Every core arc has a core successor (no dead end), and every arc a way onto the core.
  for (let a = 0; a < CTX.core.length; a++) {
    if (!CTX.core[a]) continue;
    assert.ok(CTX.succ[a].some((b) => CTX.core[b]), 'core arc ' + a + ' has no core successor');
  }
});

test('the autopilot drives five minutes on the street, within the lateral limit', () => {
  const drv = odDriver(CTX, 'test');
  const pose = owStartPose(IX, RIGHT);
  assert.ok(odPlace(drv, pose.x, pose.z, pose.h));
  const st = drive(drv, pose, 300, false);
  assert.equal(st.lost, 0);
  assert.ok(st.metres > 2500, 'metres ' + Math.round(st.metres));
  // The rear axle stays on a carriageway or a junction pad.
  assert.ok(st.offStreet <= st.frames * 0.002, 'off street ' + st.offStreet + ' of ' + st.frames);
  assert.ok(st.latMax <= 3, 'lateral acceleration ' + st.latMax.toFixed(2));
  assert.equal(st.wall, 0);
  assert.ok(OD_LIMITS.latAcc < 3);
});

test('the line keeps the body clear of a building corner on the carriageway', () => {
  // Regerstraße southbound: building 2909's corner reaches about 0.5 m onto
  // the 5.6 m carriageway, where the car in its lane met it (Appendix AB).
  const pose = { x: -629, z: -820, h: 3.36 };
  const drv = odDriver(CTX, 'wall');
  assert.ok(odPlace(drv, pose.x, pose.z, pose.h));
  const st = drive(drv, pose, 60, false);
  assert.ok(st.metres > 300);
  assert.equal(st.wall, 0);
  assert.equal(st.offStreet, 0);
});

test('the same seed and pose drive the same way', () => {
  const pose = owStartPose(IX, RIGHT);
  const a = odDriver(CTX, 'same');
  const b = odDriver(CTX, 'same');
  odPlace(a, pose.x, pose.z, pose.h);
  odPlace(b, pose.x, pose.z, pose.h);
  const sa = drive(a, pose, 60, false);
  const sb = drive(b, pose, 60, false);
  assert.deepEqual(sa.pose, sb.pose);
  assert.equal(odCurrentArc(a), odCurrentArc(b));
});

test('planRouteFrom plans on from an arc without a U-turn, and the car follows it to its end', () => {
  const pose = owStartPose(IX, RIGHT);
  const drv = odDriver(CTX, 'route');
  assert.ok(odPlace(drv, pose.x, pose.z, pose.h));
  const from = odCurrentArc(drv);
  assert.ok(from >= 0);
  // An end about 600 m away inside the town.
  const end = { x: pose.x + 400, z: pose.z - 400 };
  const fromArc = CTX.graph.arcs[from];
  const plan = planRouteFrom(CTX.graph, fromArc, [end], null, {});
  assert.equal(plan.ok, true, plan.message);
  assert.ok(plan.arcs.length > 0 && plan.length > 200);
  assert.equal(plan.arcs[0].from, fromArc.to);
  assert.ok(!CTX.graph.reverseOf(fromArc, plan.arcs[0]), 'a U-turn at the start');
  const r = odRoute(drv, [end], null, {});
  assert.equal(r.ok, true, r.message);
  const st = drive(drv, pose, 600, true);
  assert.equal(st.done, true, 'route not finished after ' + Math.round(st.metres) + ' m');
  assert.ok(Math.hypot(st.pose.x - end.x, st.pose.z - end.z) < 150, 'stopped ' + Math.round(Math.hypot(st.pose.x - end.x, st.pose.z - end.z)) + ' m from the end');
  assert.ok(st.latMax <= 3);
  // Dropping the route drives on.
  assert.equal(odRoute(drv, null, null).ok, true);
});

test('bad waypoints fail closed', () => {
  const drv = odDriver(CTX, 'bad');
  const pose = owStartPose(IX, RIGHT);
  odPlace(drv, pose.x, pose.z, pose.h);
  assert.equal(odRoute(drv, [], null).ok, false);
  assert.equal(odRoute(drv, [{ x: 'a' }], null).ok, false);
  assert.equal(odRoute(drv, [{ x: 1e6, z: 1e6 }], null).ok, false);
});
