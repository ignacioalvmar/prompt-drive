// Resolve the three.js classes the scenery layer builds with (worlds-plan.md
// §4.9, WP8).
//
// The engine ships its own three.js (r144) with the exports mangled to one or
// two letters (Appendix C), and no global THREE. The engine hands its module
// object over at attach (`handles.THREE`). Each class is looked up by its real
// name first, then by the letter it has in the shipped bundle, then from a
// live object of that type in the scene, and accepted only if an instance
// behaves like the class (the `isMesh`-style flags r144 sets in constructors).
// A class that cannot be found leaves the scenery layer off; it never guesses.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

// In the shipped bundle Group is `r` and `G` is Object3D (which the engine
// uses for its own containers). The scenery root only needs add / remove, so
// a plain Object3D is accepted when no Group is found.
const SC_CANDIDATES = Object.freeze({
  Mesh: ['Mesh', 'B'],
  Group: ['Group', 'r', 'Object3D', 'G'],
  BufferGeometry: ['BufferGeometry', 'g'],
  BufferAttribute: ['BufferAttribute', 'f', 'Float32BufferAttribute', 'o'],
  Lambert: ['MeshLambertMaterial', 'D'],
});

function scTry(fn) {
  try {
    return fn() === true;
  } catch (_e) {
    return false;
  }
}

// Behavioural checks: construct a throwaway instance and look at its flags.
const SC_CHECKS = Object.freeze({
  Mesh: (C) => scTry(() => {
    const m = new C();
    return m.isMesh === true && m.type === 'Mesh' && typeof m.add === 'function';
  }),
  Group: (C) => scTry(() => {
    const g = new C();
    return g.isObject3D === true && (g.type === 'Group' || g.type === 'Object3D') && typeof g.add === 'function' && typeof g.remove === 'function';
  }),
  BufferGeometry: (C) => scTry(() => {
    const g = new C();
    const ok = g.isBufferGeometry === true && g.type === 'BufferGeometry' && typeof g.setAttribute === 'function' && typeof g.setIndex === 'function';
    if (typeof g.dispose === 'function') g.dispose();
    return ok;
  }),
  BufferAttribute: (C) => scTry(() => {
    const a = new C(new Float32Array(6), 3);
    return a.isBufferAttribute === true && a.itemSize === 3 && a.count === 2 && a.array instanceof Float32Array;
  }),
  Lambert: (C) => scTry(() => {
    const m = new C();
    const ok = m.isMeshLambertMaterial === true && 'vertexColors' in m;
    if (typeof m.dispose === 'function') m.dispose();
    return ok;
  }),
});

/** Constructors of live scene objects, as candidates of last resort. */
function scSceneCandidates(root) {
  const out = { Mesh: [], Group: [], BufferGeometry: [], BufferAttribute: [], Lambert: [] };
  if (!root || typeof root.traverse !== 'function') return out;
  const add = (key, C) => {
    if (typeof C === 'function' && out[key].indexOf(C) < 0 && out[key].length < 4) out[key].push(C);
  };
  try {
    root.traverse((o) => {
      if (!o) return;
      if (o.type === 'Mesh') add('Mesh', o.constructor);
      if (o.type === 'Group' || o.type === 'Object3D') add('Group', o.constructor);
      const g = o.geometry;
      if (g && g.type === 'BufferGeometry') add('BufferGeometry', g.constructor);
      const pos = g && g.attributes && g.attributes.position;
      if (pos && pos.isBufferAttribute && !pos.isInterleavedBufferAttribute) add('BufferAttribute', pos.constructor);
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m && m.isMeshLambertMaterial) add('Lambert', m.constructor);
    });
  } catch (_e) {
    /* a partial scan is fine */
  }
  return out;
}

/**
 * Resolve the scenery classes from the engine's three.js module object.
 * Returns { ok, classes: { Mesh, Group, BufferGeometry, BufferAttribute,
 * Lambert }, sources: { <class>: 'name' | 'letter' | 'scene' }, missing }.
 */
function scResolveThree(THREE, sceneRoot) {
  const classes = {};
  const sources = {};
  const missing = [];
  let scene = null;
  for (const key of Object.keys(SC_CANDIDATES)) {
    const names = SC_CANDIDATES[key];
    let found = null;
    if (THREE) {
      for (let i = 0; i < names.length && !found; i++) {
        let C = null;
        try {
          C = THREE[names[i]];
        } catch (_e) {
          C = null;
        }
        if (typeof C === 'function' && SC_CHECKS[key](C)) {
          found = C;
          sources[key] = names[i].length > 2 ? 'name' : 'letter';
        }
      }
    }
    if (!found) {
      if (!scene) scene = scSceneCandidates(sceneRoot);
      for (const C of scene[key]) {
        if (SC_CHECKS[key](C)) {
          found = C;
          sources[key] = 'scene';
          break;
        }
      }
    }
    if (found) classes[key] = found;
    else missing.push(key);
  }
  return { ok: missing.length === 0, classes: classes, sources: sources, missing: missing };
}
