// Terrain profiles (worlds-plan.md, WP4). The scan against the engine's own
// heightmap code lives in test/world/terrain.test.js (it needs the repo).

import test from 'node:test';
import assert from 'node:assert/strict';

import { TERRAIN_PROFILES, TERRAIN_BOUNDS, terrainProfile, isTerrainProfile } from '../src/terrain.js';

test('every profile has what the engine reads', () => {
  for (const name of Object.keys(TERRAIN_PROFILES)) {
    assert.ok(isTerrainProfile(TERRAIN_PROFILES[name]), name);
    assert.ok(isTerrainProfile(terrainProfile(name)), name + ' copy');
    // The generator's pre-roll is fixed from a window of 7 when the engine loads.
    assert.equal(TERRAIN_PROFILES[name].smoothWindow, 7, name);
  }
});

test('profiles are frozen and terrainProfile returns independent copies', () => {
  assert.ok(Object.isFrozen(TERRAIN_PROFILES.gentle.heightmap.resolutions));
  const a = terrainProfile('gentle');
  a.heightmap.heightScale = 1;
  a.heightmap.resolutions.push(9);
  const b = terrainProfile('gentle');
  assert.equal(b.heightmap.heightScale, TERRAIN_PROFILES.gentle.heightmap.heightScale);
  assert.deepEqual(b.heightmap.resolutions, [...TERRAIN_PROFILES.gentle.heightmap.resolutions]);
  assert.equal(b.name, 'gentle');
});

test('unknown names and incomplete profiles are refused', () => {
  assert.equal(terrainProfile('nope'), null);
  assert.equal(terrainProfile('constructor'), null);
  assert.equal(terrainProfile(undefined), null);
  const ok = terrainProfile('gentle');
  assert.ok(isTerrainProfile(ok));
  for (const breakIt of [
    (p) => delete p.heightmap.heightOffset, // the engine would compute NaN heights
    (p) => (p.heightmap.heightScale = NaN),
    (p) => (p.heightmap.resolutions = []),
    (p) => (p.heightmap.resolutions = [2, 0.5]),
    (p) => (p.roadWidth = 0),
    (p) => (p.smoothWindow = 6.5),
    (p) => delete p.heightmap,
  ]) {
    const p = terrainProfile('gentle');
    breakIt(p);
    assert.equal(isTerrainProfile(p), false, breakIt.toString());
  }
  assert.equal(isTerrainProfile(null), false);
});

test('bounds keep the gentle ground above water and the origin search', () => {
  // Ground is heightOffset +- heightScale * (sum of bumps); the scan in
  // test/world/terrain.test.js measures the real minimum.
  assert.ok(TERRAIN_BOUNDS.originHeight > TERRAIN_BOUNDS.waterFeel);
  assert.ok(TERRAIN_BOUNDS.waterFeel > TERRAIN_BOUNDS.waterLevel);
  assert.ok(TERRAIN_BOUNDS.maxGrade > 0 && TERRAIN_BOUNDS.maxGrade < 0.1);
});
