// Traffic on the open network (worlds-plan.md WP25, Appendix AD):
// open/traffic.js on the committed Ingolstadt pack. The ego rides its
// autopilot line exactly, at the drive's speed under the traffic's cap.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { odCreate, odDriver, odStep, odPlace } from '../src/open/drive.js';
import { OPEN_TRAFFIC_VERSION, OT_LIMITS, otCreate, otAdd, otRemove, otStep, otSpawnPoint, otEventPose, otState } from '../src/open/traffic.js';
import { owIndex, owStartPose, owLocate } from '../src/open/tiles.js';
import { decodeWorldPack } from '../src/pack/pack.js';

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
const P0 = owStartPose(IX, RIGHT);

/** An ego that rides its autopilot line exactly. */
function makeEgo(seed) {
  const drv = odDriver(CTX, seed);
  assert.ok(odPlace(drv, P0.x, P0.z, P0.h));
  const ego = { x: P0.x, z: P0.z, h: P0.h, v: 0, length: 4.2, width: 1.8, cOff: 1.4, drv, s: 0, line: null, hold: false };
  return ego;
}

function egoStep(ego, sim, dt) {
  const t = odStep(ego.drv, ego.x, ego.z, ego.h, ego.v);
  let sp = ego.hold ? 0 : t.speed;
  const cap = sim.ego.cap;
  if (cap && cap.speed < sp) sp = cap.speed;
  ego.v += Math.max(-7 * dt, Math.min(3 * dt, sp - ego.v));
  if (ego.v < 0.02 && sp === 0) ego.v = 0;
  const L = ego.drv.line;
  if (L !== ego.line) {
    let b = 0;
    let bd = Infinity;
    for (let k = 0; k < L.n; k++) {
      const d = (L.x[k] - ego.x) ** 2 + (L.z[k] - ego.z) ** 2;
      if (d < bd) {
        bd = d;
        b = k;
      }
    }
    ego.s = b;
    ego.line = L;
  }
  const adv = ego.v * dt;
  ego.s = Math.min(L.n - 1.001, ego.s + adv);
  const k = Math.floor(ego.s);
  const fr = ego.s - k;
  ego.x = L.x[k] + (L.x[k + 1] - L.x[k]) * fr;
  ego.z = L.z[k] + (L.z[k + 1] - L.z[k]) * fr;
  const j = Math.min(L.n - 1, k + 2);
  const i = Math.max(0, j - 3);
  ego.h = Math.atan2(L.x[j] - L.x[i], L.z[j] - L.z[i]);
  return adv;
}

/** Run `secs` with up to `n` vehicles; returns the run's measures. */
function run(seed, secs, n) {
  const sim = otCreate(CTX, seed);
  const ego = makeEgo('ego-' + seed);
  const dt = 1 / 30;
  const r = { contacts: [], egoContacts: 0, stuckMax: 0, laneN: 0, laneBad: 0, egoM: 0, ms: 0, frames: 0, sim, ego };
  const stuck = new Map();
  for (let f = 0; f < secs / dt; f++) {
    if (f % 8 === 0 && sim.vehicles.length < n) {
      const p = otSpawnPoint(sim, ego, null, true);
      if (p) otAdd(sim, { x: p.x, z: p.z, h: p.h, lane: p.lane, cruise: 13, speed: 8 });
    }
    r.egoM += egoStep(ego, sim, dt);
    const t0 = performance.now();
    const c = otStep(sim, dt, Object.assign({}, ego, { drv: ego.drv }));
    r.ms += performance.now() - t0;
    r.frames++;
    for (const x of c) {
      r.contacts.push(x);
      if (x.b === 'ego') r.egoContacts++;
    }
    for (const v of sim.vehicles) {
      const s = v.v < 0.3 ? (stuck.get(v.id) || 0) + dt : 0;
      stuck.set(v.id, s);
      r.stuckMax = Math.max(r.stuckMax, s);
      if (f % 15 === 0 && v.mode === 'driving' && v.v > 3) {
        const lo = owLocate(IX, v.x, v.z, v.h, RIGHT);
        // Mid-street only: a turn's fillet leaves the lane on purpose.
        const st = lo && IX.streets[lo.street];
        if (lo && lo.laneOffset != null && lo.along > 30 && lo.along < st.length - 30) {
          r.laneN++;
          if (Math.abs(lo.laneOffset) > 0.8) r.laneBad++;
        }
      }
    }
    for (const v of sim.vehicles.slice()) if (Math.hypot(v.x - ego.x, v.z - ego.z) > OT_LIMITS.recycle) otRemove(sim, v.id);
  }
  return r;
}

test('the traffic version and limits are pinned', () => {
  assert.equal(OPEN_TRAFFIC_VERSION, 1);
  assert.ok(Object.isFrozen(OT_LIMITS));
  assert.ok(OT_LIMITS.spawnMin > 100 && OT_LIMITS.recycle > OT_LIMITS.spawnMax);
});

test('16 vehicles for five minutes: no contact with the ego, lanes held, nobody stuck for long', () => {
  const r = run('test', 300, 16);
  assert.ok(r.sim.stats.spawned >= 16, 'spawned ' + r.sim.stats.spawned);
  assert.equal(r.egoContacts, 0, JSON.stringify(r.contacts));
  assert.ok(r.contacts.length <= 1, 'contacts ' + JSON.stringify(r.contacts));
  assert.ok(r.stuckMax < 40, 'stuck ' + r.stuckMax.toFixed(1) + ' s');
  assert.ok(r.egoM > 1500, 'ego drove ' + r.egoM.toFixed(0) + ' m');
  assert.ok(r.laneN > 500);
  assert.ok(r.laneBad / r.laneN < 0.05, 'off lane ' + r.laneBad + ' / ' + r.laneN);
  assert.ok(r.sim.stats.yields > 0, 'vehicles yield at junctions');
  // A frame of 16 vehicles stays cheap.
  assert.ok(r.ms / r.frames < 2, 'step ' + (r.ms / r.frames).toFixed(3) + ' ms');
});

test('the same seed gives the same traffic', () => {
  const a = run('repeat', 40, 8);
  const b = run('repeat', 40, 8);
  assert.deepEqual(otState(a.sim), otState(b.sim));
  const c = run('other', 40, 8);
  assert.notDeepEqual(otState(a.sim), otState(c.sim));
});

test('a follower stops behind a stopped ego and drives on when it goes', () => {
  const sim = otCreate(CTX, 'follow');
  const ego = makeEgo('ego-follow');
  const dt = 1 / 30;
  // Let the ego plan, then stand still 120 m into its line.
  odStep(ego.drv, ego.x, ego.z, ego.h, 0);
  for (let f = 0; f < 60 * 30; f++) {
    egoStep(ego, sim, dt);
    if (ego.s > 160) break;
  }
  ego.hold = true;
  for (let f = 0; f < 5 * 30; f++) {
    egoStep(ego, sim, dt);
    otStep(sim, dt, Object.assign({}, ego));
  }
  assert.equal(ego.v, 0);
  // A follower 60 m behind on the ego's own line.
  const L = ego.drv.line;
  const k = Math.max(0, Math.floor(ego.s) - 60);
  const v = otAdd(sim, { x: L.x[k], z: L.z[k], h: Math.atan2(L.x[k + 2] - L.x[k], L.z[k + 2] - L.z[k]), cruise: 12, speed: 10 });
  assert.ok(v);
  let minGap = Infinity;
  for (let f = 0; f < 20 * 30; f++) {
    egoStep(ego, sim, dt);
    otStep(sim, dt, Object.assign({}, ego));
    minGap = Math.min(minGap, Math.hypot(v.x - ego.x, v.z - ego.z));
  }
  assert.ok(v.v < 0.1, 'stopped, v ' + v.v);
  assert.equal(v.lead && v.lead.id, 0);
  assert.ok(minGap > 4.2 + OT_LIMITS.minGap * 0.5, 'gap ' + minGap.toFixed(2));
  assert.equal(sim.stats.egoContacts, 0);
  ego.hold = false;
  let moved = 0;
  for (let f = 0; f < 15 * 30; f++) {
    egoStep(ego, sim, dt);
    otStep(sim, dt, Object.assign({}, ego));
    moved = Math.max(moved, v.v);
  }
  assert.ok(moved > 5, 'resumed to ' + moved.toFixed(1) + ' m/s');
  assert.equal(sim.stats.egoContacts, 0);
});

test('a stopped event stands in the asked lane, and the autopilot does not see it', () => {
  const sim = otCreate(CTX, 'event');
  const ego = makeEgo('ego-event');
  odStep(ego.drv, ego.x, ego.z, ego.h, 0);
  const L = ego.drv.line;
  const p = otEventPose(sim, L, ego.drv.chain, ego.drv.at, 100, 1);
  assert.equal(p.ok, true, p.message);
  // The own lane: on the line, heading along it.
  const k = p.k;
  assert.ok(Math.hypot(p.x - L.x[k], p.z - L.z[k]) < 0.01);
  const far = otEventPose(sim, L, ego.drv.chain, ego.drv.at, 100000, 1);
  assert.equal(far.ok, false);
  const bad = otEventPose(sim, L, ego.drv.chain, ego.drv.at, 100, 9);
  assert.equal(bad.ok, false);
  // Sensed when within the sensor's reach: one 40 m ahead.
  const q = otEventPose(sim, L, ego.drv.chain, ego.drv.at, 40, 1);
  const ev = otAdd(sim, { x: q.x, z: q.z, h: q.h, stopped: true, event: true });
  assert.equal(ev.mode, 'stopped');
  const dt = 1 / 30;
  let saw = false;
  for (let f = 0; f < 4 * 30; f++) {
    egoStep(ego, sim, dt);
    otStep(sim, dt, Object.assign({}, ego));
    if (sim.ego.lead && sim.ego.lead.id === ev.id) saw = true;
    assert.ok(!sim.ego.cap || sim.ego.cap.lead !== ev.id);
  }
  // Telemetry still names it as the lead; the cap ignores it.
  assert.ok(saw);
  const st = otState(sim).find((s) => s.id === ev.id);
  assert.equal(st.mode, 'stopped');
  assert.equal(st.event, true);
});
