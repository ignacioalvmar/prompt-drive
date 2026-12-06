// Facade atlas of the map scenery (worlds-plan.md §4.8, WP16): one canvas
// painted at runtime, so no image ships with the build.
//
// The layout is MK_ATLAS (packages/world-plan/src/mapkit/mesh.js): horizontal
// bands one storey high, each four 3 m bays wide, repeating along u. Walls are
// painted in light greys so the buildings' vertex colours tint them; glass,
// frames and shutters keep their own shades. A second canvas of the same
// layout is the emissive map: black, with the lit windows of MK_WINDOWS warm,
// so windows glow at night when the material's emissive intensity rises (no
// lights are added). The panes are MK_WINDOWS's (WP19), so the mesh builder
// counts the windows this atlas shows. Painting is seeded, so every load
// looks the same.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

import { MK_ATLAS, MK_WINDOWS } from '../../../packages/world-plan/src/mapkit/mesh.js';

// three.js constants (r144).
const SC_REPEAT_WRAPPING = 1000;
const SC_CLAMP_WRAPPING = 1001;

function scAtlasRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Paint the atlas. Returns { map, glow } (two canvases), or null without a
 * document or a 2D context.
 */
function scPaintAtlas(doc) {
  if (!doc || typeof doc.createElement !== 'function') return null;
  const A = MK_ATLAS;
  const map = doc.createElement('canvas');
  const glow = doc.createElement('canvas');
  map.width = glow.width = A.width;
  map.height = glow.height = A.height;
  const g = map.getContext && map.getContext('2d');
  const e = glow.getContext && glow.getContext('2d');
  if (!g || !e) return null;
  const rnd = scAtlasRng(0x51ed16);
  e.fillStyle = '#000';
  e.fillRect(0, 0, A.width, A.height);
  const B = A.bands;
  const bay = A.width / A.bays;
  const wall = (y0, col) => {
    g.fillStyle = col;
    g.fillRect(0, y0, A.width, A.band);
    // A little grain, so a wall is not a flat colour.
    for (let i = 0; i < 260; i++) {
      const v = 200 + Math.floor(rnd() * 40);
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.12)';
      g.fillRect(Math.floor(rnd() * A.width), y0 + Math.floor(rnd() * A.band), 2, 2);
    }
  };
  // A window at (x, y) of size w x h (canvas px, y down), lit at night when `on`.
  const pane = (x, y, w, h, on, opts) => {
    const o = opts || {};
    g.fillStyle = o.frame || '#f2f2f0';
    g.fillRect(x - 2, y - 2, w + 4, h + 4);
    const grad = g.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, o.glass || '#3c4a57');
    grad.addColorStop(1, o.glass2 || '#26303a');
    g.fillStyle = grad;
    g.fillRect(x, y, w, h);
    if (o.mullion !== false) {
      g.fillStyle = o.frame || '#f2f2f0';
      g.fillRect(x + w / 2 - 1, y, 2, h);
    }
    if (o.sill !== false) {
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(x - 3, y + h + 2, w + 6, 2);
    }
    // A lit room: warm, a little brighter or dimmer from window to window.
    const warm = 200 + Math.floor(rnd() * 55);
    if (on) {
      e.fillStyle = 'rgb(255,' + warm + ',' + Math.floor(warm * 0.55) + ')';
      e.fillRect(x, y, w, h);
    }
  };
  const shutters = (x, y, w, h, col) => {
    g.fillStyle = col;
    g.fillRect(x - 12, y - 1, 9, h + 2);
    g.fillRect(x + w + 3, y - 1, 9, h + 2);
  };
  const rows = (band) => band * A.band;
  // Every pane of a band (MK_WINDOWS), lit as listed there.
  const panes = (band, y0, opts) => {
    const W = MK_WINDOWS[band];
    W.panes.forEach((p, i) => pane(p[0], y0 + p[1], p[2], p[3], W.lit[i] === 1, opts));
  };

  // Plaster, one window per bay.
  let y = rows(B.plasterA);
  wall(y, '#ececea');
  panes(B.plasterA, y);
  // Plaster, two narrower windows per bay.
  y = rows(B.plasterB);
  wall(y, '#e9e8e4');
  panes(B.plasterB, y);
  // Old town: tall windows with shutters.
  y = rows(B.oldTown);
  wall(y, '#efebe2');
  panes(B.oldTown, y);
  MK_WINDOWS[B.oldTown].panes.forEach((p, b) => shutters(p[0], y + p[1], p[2], p[3], b % 2 ? '#5d6e4a' : '#6b5440'));
  // Brick with windows.
  y = rows(B.brick);
  g.fillStyle = '#b8b2ac';
  g.fillRect(0, y, A.width, A.band);
  g.fillStyle = 'rgba(70,40,30,0.35)';
  for (let r = 0; r < A.band; r += 6) {
    g.fillRect(0, y + r, A.width, 1);
    for (let x = (r / 6) % 2 ? 0 : 8; x < A.width; x += 16) g.fillRect(x, y + r, 1, 6);
  }
  panes(B.brick, y, { frame: '#e8e4dc' });
  // Shop front: a fascia, then glass to the pavement.
  y = rows(B.shop);
  wall(y, '#e6e4e0');
  g.fillStyle = '#3a3f46';
  g.fillRect(0, y + 6, A.width, 8);
  panes(B.shop, y, { mullion: true, sill: false, glass: '#4a5a66', glass2: '#2d3843' });
  // Office: ribbon windows.
  y = rows(B.office);
  wall(y, '#e4e6e8');
  panes(B.office, y, { mullion: false, sill: false, frame: '#9aa3ab', glass: '#506676', glass2: '#34485a' });
  // Industrial cladding: ribs and a few high windows.
  y = rows(B.industrial);
  wall(y, '#e2e4e6');
  g.fillStyle = 'rgba(0,0,0,0.12)';
  for (let x = 0; x < A.width; x += 8) g.fillRect(x, y, 2, A.band);
  panes(B.industrial, y, { mullion: false, sill: false });
  // House: smaller windows, more wall.
  y = rows(B.house);
  wall(y, '#efeeea');
  panes(B.house, y);
  MK_WINDOWS[B.house].panes.forEach((p, b) => {
    if (b % 2 === 0) shutters(p[0], y + p[1], p[2], p[3], '#7a5a3e');
  });
  // Ground floor with a door (in the bay MK_WINDOWS leaves without a pane).
  y = rows(B.door);
  wall(y, '#e8e6e1');
  g.fillStyle = '#5a4130';
  g.fillRect(bay + 44, y + 14, 40, A.band - 18);
  g.fillStyle = 'rgba(255,255,255,0.15)';
  g.fillRect(bay + 48, y + 18, 32, 14);
  panes(B.door, y);
  // Plain wall (plinths, gables).
  y = rows(B.plain);
  wall(y, '#e6e5e1');
  // Roof tiles (tinted red or grey by the vertex colour).
  y = rows(B.tiles);
  g.fillStyle = '#d8d6d4';
  g.fillRect(0, y, A.width, A.band);
  for (let r = 0; r < A.band; r += 8) {
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(0, y + r + 6, A.width, 2);
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let x = (r / 8) % 2 ? 0 : 10; x < A.width; x += 20) g.fillRect(x, y + r, 1, 8);
  }
  // White: surfaces that take only their vertex colour.
  y = rows(B.white);
  g.fillStyle = '#ffffff';
  g.fillRect(0, y, A.width, A.band);
  // Church: stone, tall arched windows.
  y = rows(B.church);
  wall(y, '#e4dfd4');
  const church = MK_WINDOWS[B.church];
  for (let b = 0; b < church.panes.length; b++) {
    const p = church.panes[b];
    const x = p[0];
    pane(x, y + p[1], p[2], p[3], church.lit[b] === 1, { mullion: false, sill: false, glass: '#3e4c63', glass2: '#2a3448' });
    g.fillStyle = '#e4dfd4';
    g.beginPath();
    g.arc(x + 16, y + 14, 16, Math.PI, 0);
    g.fill();
    g.fillStyle = '#3e4c63';
    g.beginPath();
    g.arc(x + 16, y + 14, 14, Math.PI, 0);
    g.fill();
  }
  // Garages: wide doors.
  y = rows(B.garage);
  wall(y, '#e2e1de');
  for (let b = 0; b < A.bays; b++) {
    g.fillStyle = '#9a9c9e';
    g.fillRect(b * bay + 14, y + 14, 100, A.band - 18);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let r = 18; r < A.band - 4; r += 6) g.fillRect(b * bay + 14, y + r, 100, 1);
  }
  return { map: map, glow: glow };
}

/**
 * A texture class (constructor taking an image): CanvasTexture or Texture by
 * name, else an export whose instances are textures holding the image, else
 * the class of a texture already in the scene (`Texture` is not exported by
 * the engine's bundle, Appendix C). null when none is found.
 */
function scTextureClass(THREE, sceneRoot, probe) {
  const ok = (C) => {
    try {
      const t = new C(probe);
      const good = t && t.isTexture === true && t.image === probe && !t.isDataTexture && !t.isCubeTexture && !t.isVideoTexture && !t.isCompressedTexture && !t.isDepthTexture;
      if (t && typeof t.dispose === 'function') t.dispose();
      return good;
    } catch (_e) {
      return false;
    }
  };
  if (THREE) {
    for (const name of ['CanvasTexture', 'Texture']) {
      if (typeof THREE[name] === 'function' && ok(THREE[name])) return THREE[name];
    }
    for (const key of Object.keys(THREE)) {
      const C = THREE[key];
      if (typeof C === 'function' && C.prototype && C.prototype.isTexture && ok(C)) return C;
    }
  }
  let found = null;
  if (sceneRoot && typeof sceneRoot.traverse === 'function') {
    try {
      sceneRoot.traverse((o) => {
        if (found || !o) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          const t = m && m.map;
          if (!found && t && t.isTexture && typeof t.constructor === 'function' && ok(t.constructor)) found = t.constructor;
        }
      });
    } catch (_e) {
      /* none */
    }
  }
  return found;
}

/** A texture the engine already shows (any material's map in the scene), or null. */
function scSceneTexture(sceneRoot) {
  let found = null;
  if (!sceneRoot || typeof sceneRoot.traverse !== 'function') return null;
  try {
    sceneRoot.traverse((o) => {
      if (found || !o || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!found && m && m.map && m.map.isTexture) found = m.map;
      }
    });
  } catch (_e) {
    return null;
  }
  return found;
}

/**
 * The atlas as two textures { map, emissiveMap, encoding }, or null (no
 * document, no canvas or no texture class). `like` is an engine texture whose
 * colour encoding the atlas copies, so it matches the engine's other maps.
 */
function scAtlasTextures(THREE, sceneRoot, like) {
  if (typeof document === 'undefined') return null;
  const painted = scPaintAtlas(document);
  if (!painted) return null;
  const Tex = scTextureClass(THREE, sceneRoot, painted.map);
  if (!Tex) return null;
  const make = (canvas) => {
    const t = new Tex(canvas);
    t.image = canvas;
    t.wrapS = SC_REPEAT_WRAPPING;
    t.wrapT = SC_CLAMP_WRAPPING;
    t.anisotropy = 4;
    if (like && typeof like.encoding === 'number') t.encoding = like.encoding;
    t.needsUpdate = true;
    return t;
  };
  return { map: make(painted.map), emissiveMap: make(painted.glow), encoding: like && typeof like.encoding === 'number' ? like.encoding : null };
}
