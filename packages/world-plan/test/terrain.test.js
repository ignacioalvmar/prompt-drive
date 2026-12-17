// Terrain profiles (worlds-plan.md, WP4). The scan against the engine's own
// heightmap code lives in test/world/terrain.test.js (it needs the repo).

import test from 'node:test';
import assert from 'node:assert/strict';

import { TERRAIN_PROFILES, TERRAIN_BOUNDS, terrainProfile, isTerrainProfile, TERRAIN_LADDERS, TERRAIN_LEVELS, TERRAIN_DEFAULT_LEVEL, TERRAIN_LADDER_VERSION, terrainRung, terrainLevelIndex } from '../src/terrain.js';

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

test('every relief rung is a valid profile on the fixed layers of its ladder', () => {
  assert.equal(TERRAIN_LADDER_VERSION, 2);
  assert.deepEqual(TERRAIN_LEVELS, ['straight', 'casual', 'easy', 'normal', 'hard']);
  assert.deepEqual(Object.keys(TERRAIN_LADDERS), ['highway', 'suburban', 'urban']);
  for (const name of Object.keys(TERRAIN_LADDERS)) {
    const l = TERRAIN_LADDERS[name];
    assert.ok(Object.isFrozen(l) && Object.isFrozen(l.base) && Object.isFrozen(l.rungs), name + ' frozen');
    assert.equal(l.rungs.length, TERRAIN_LEVELS.length, name + ' has a rung per level');
    assert.ok(l.ceiling > 0 && l.ceiling <= 0.25, name + ' ceiling');
    let prev = -1;
    for (const level of TERRAIN_LEVELS) {
      const r = terrainRung(name, level);
      assert.ok(isTerrainProfile(r), name + ':' + level);
      assert.equal(r.name, name + ':' + level);
      assert.equal(r.level, level);
      assert.equal(r.smoothWindow, 7, 'the generator pre-roll is fixed from 7');
      assert.equal(r.roadWidth, 3);
      // Same layers on every rung: a seed keeps its hills, only taller.
      assert.deepEqual(r.heightmap.resolutions, l.base.resolutions.slice());
      assert.equal(r.heightmap.depthHeightFactor, l.base.depthHeightFactor);
      assert.ok(r.heightmap.heightScale > prev, name + ' rungs strictly taller');
      prev = r.heightmap.heightScale;
      // Even the deepest possible dip keeps far from water (scan: > 29 m).
      assert.ok(r.heightmap.heightOffset - r.heightmap.heightScale * 0.6 > TERRAIN_BOUNDS.waterFeel, name + ':' + level + ' offset');
    }
  }
});

test('terrainRung copies, defaults unknown levels and refuses unknown ladders', () => {
  const a = terrainRung('suburban', 'hard');
  a.heightmap.heightScale = 999;
  a.heightmap.resolutions.push(99);
  assert.equal(terrainRung('suburban', 'hard').heightmap.heightScale, 130);
  assert.deepEqual(terrainRung('suburban', 'hard').heightmap.resolutions, [2, 6]);
  assert.equal(terrainRung('highway', 'nope').level, TERRAIN_DEFAULT_LEVEL);
  assert.equal(terrainRung('highway').level, TERRAIN_DEFAULT_LEVEL);
  assert.equal(terrainLevelIndex('easy'), 2);
  assert.equal(terrainRung('moon', 'hard'), null);
  assert.equal(terrainRung('__proto__', 'hard'), null);
  // The native hills (a journey's rural legs): each rung its own layers.
  const nh = terrainRung('rural', 'hard');
  assert.equal(nh.name, 'rural:hard');
  assert.deepEqual(nh.heightmap.resolutions, [3, 12, 24, 36]);
  assert.equal(nh.smoothWindow, 7);
  assert.deepEqual(terrainRung('rural', 'casual').heightmap.resolutions, [5]);
  // Suburban casual is the gentle profile; urban straight is the level ground.
  const g = TERRAIN_PROFILES.gentle.heightmap;
  const sn = terrainRung('suburban', 'casual').heightmap;
  for (const k of ['heightScale', 'heightOffset', 'squared', 'depthHeightFactor']) assert.equal(sn[k], g[k], k);
  assert.equal(terrainRung('urban', 'straight').heightmap.heightScale, 0);
  assert.equal(terrainRung('urban', 'straight').heightmap.heightOffset, TERRAIN_PROFILES.flat.heightmap.heightOffset);
});
