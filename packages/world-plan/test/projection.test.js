// WGS84 <-> engine frame projection (worlds-plan.md, WP2).

import test from 'node:test';
import assert from 'node:assert/strict';

import { createProjection, headingToBearing, bearingToHeading } from '../src/projection.js';
import { stepNode, normalAt } from '../src/recurrence.js';

// Ingolstadt, Rathausplatz (approximate; any pinned origin works).
const ORIGIN = { lat: 48.7651, lon: 11.4237 };
const proj = createProjection(ORIGIN);

test('the origin maps to world zero', () => {
  const p = proj.toLocal(ORIGIN.lat, ORIGIN.lon);
  assert.ok(Math.abs(p.x) < 1e-6 && Math.abs(p.y) < 1e-6 && Math.abs(p.z) < 1e-6, JSON.stringify(p));
});

test('north is -z, east is +x', () => {
  const north = proj.toLocal(ORIGIN.lat + 0.001, ORIGIN.lon);
  assert.ok(north.z < -100, `north z ${north.z}`);
  assert.ok(Math.abs(north.x) < 0.01, `north x ${north.x}`);
  const east = proj.toLocal(ORIGIN.lat, ORIGIN.lon + 0.001);
  assert.ok(east.x > 50, `east x ${east.x}`);
  assert.ok(Math.abs(east.z) < 0.01, `east z ${east.z}`);
});

test('distances match the WGS84 ellipsoid at this latitude', () => {
  // One degree of latitude at 48.77 deg is about 111,200 m; one degree of
  // longitude is about 73,440 m. Both come from the ellipsoid's radii.
  const dLat = -proj.toLocal(ORIGIN.lat + 0.01, ORIGIN.lon).z;
  const dLon = proj.toLocal(ORIGIN.lat, ORIGIN.lon + 0.01).x;
  assert.ok(Math.abs(dLat - 1112.1) < 1.0, `0.01 deg lat = ${dLat} m`);
  assert.ok(Math.abs(dLon - 734.4) < 1.0, `0.01 deg lon = ${dLon} m`);
});

test('round trip stays below 1 mm across a 6 km square', () => {
  let worst = 0;
  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      const lat = ORIGIN.lat + i * 0.009;
      const lon = ORIGIN.lon + j * 0.0137;
      const p = proj.toLocal(lat, lon);
      const back = proj.toWgs84(p.x, p.z, p.y);
      const q = proj.toLocal(back.lat, back.lon, back.h);
      worst = Math.max(worst, Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z));
      assert.ok(Math.abs(back.h) < 1e-6, `height ${back.h}`);
    }
  }
  assert.ok(worst < 1e-3, `worst round trip ${worst} m`);
});

test('dropping height on the way back costs well under 1 mm at 3 km', () => {
  const p = proj.toLocal(ORIGIN.lat + 0.027, ORIGIN.lon);
  const back = proj.toWgs84(p.x, p.z);
  const q = proj.toLocal(back.lat, back.lon);
  assert.ok(Math.hypot(q.x - p.x, q.z - p.z) < 1e-3);
});

test('heading and compass bearing agree with the engine frame', () => {
  // A road heading north: bearing 0, so engine heading -PI/2.
  const a = bearingToHeading(0);
  assert.ok(Math.abs(a + Math.PI / 2) < 1e-12);
  const next = stepNode({ x: 0, z: 0, a }, 0);
  const geo = proj.toWgs84(next.x, next.z);
  assert.ok(geo.lat > ORIGIN.lat, 'stepping at bearing 0 moves north');
  // The driver's right (+normal) points east when heading north.
  const n = normalAt(a);
  assert.ok(n.x > 0.999 && Math.abs(n.z) < 1e-9, JSON.stringify(n));
  for (const b of [0, 45, 90, 179.5, 180, 270, 359]) {
    assert.ok(Math.abs(headingToBearing(bearingToHeading(b)) - b) < 1e-9, `bearing ${b}`);
  }
  assert.equal(headingToBearing(Math.PI / 2), 180);
});

test('a bad origin is rejected', () => {
  assert.throws(() => createProjection({ lat: 'x', lon: 11 }));
  assert.throws(() => createProjection({ lat: 90, lon: 11 }));
  assert.throws(() => createProjection(null));
});
