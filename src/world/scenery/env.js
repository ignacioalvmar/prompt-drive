// Environment binding of the scenery layer (worlds-plan.md §4.9, WP8).
//
// The engine lights its scene with standard three.js lights (sun, sky and
// ambient, the headlight spots) and standard scene fog, so a Lambert material
// with fog on is lit, darkened at night, caught by the headlights and fogged
// out like the engine's own meshes with no per-frame work. This file only
// reads that environment back, for state() and the WP8 acceptance checks.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

/** The scene an object hangs from, or null while it is detached. */
function scSceneOf(obj) {
  let o = obj;
  for (let i = 0; o && o.parent && i < 64; i++) o = o.parent;
  return o && o.isScene ? o : null;
}

function scRound(v, digits) {
  const f = Math.pow(10, digits);
  return typeof v === 'number' && isFinite(v) ? Math.round(v * f) / f : null;
}

function scHex(c) {
  try {
    return c && typeof c.getHexString === 'function' ? '#' + c.getHexString() : null;
  } catch (_e) {
    return null;
  }
}

/**
 * Fog and lights of a scene: { fog: { kind, near, far, density, colour } |
 * null, lights: [{ type, intensity, colour, distance }], ambient, sun, spots }.
 * ambient sums ambient and hemisphere intensities, sun is the brightest
 * directional light and spots counts the lit spot lights (the headlights).
 */
function scEnvState(scene) {
  if (!scene) return null;
  const out = { fog: null, lights: [], ambient: 0, sun: 0, spots: 0 };
  const f = scene.fog;
  if (f) {
    out.fog = {
      kind: f.isFogExp2 ? 'exp2' : 'linear',
      near: f.isFogExp2 ? null : scRound(f.near, 2),
      far: f.isFogExp2 ? null : scRound(f.far, 2),
      density: f.isFogExp2 ? scRound(f.density, 6) : null,
      colour: scHex(f.color),
    };
  }
  try {
    scene.traverseVisible((o) => {
      if (!o || !o.isLight) return;
      const intensity = scRound(o.intensity, 4) || 0;
      out.lights.push({ type: o.type, intensity: intensity, colour: scHex(o.color), distance: o.isSpotLight || o.isPointLight ? scRound(o.distance, 2) : null });
      if (o.isAmbientLight || o.isHemisphereLight) out.ambient += intensity;
      else if (o.isDirectionalLight) out.sun = Math.max(out.sun, intensity);
      else if (o.isSpotLight && intensity > 0) out.spots += 1;
    });
  } catch (_e) {
    /* report what was read */
  }
  out.ambient = scRound(out.ambient, 4);
  return out;
}
