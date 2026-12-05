/**
 * World viewer (world-viewer.html): the page.
 *
 * Loads a world pack from worlds/<id>/<version>/ (checked by pack.js
 * decodeWorldPack, as the game checks it), draws what the import holds, the
 * routes this build pins on it and the engine road each one makes, routes
 * through the pack in the page (scene.js buildDraftChain) and opens the game on
 * a route with the car on a chosen node: a pinned map by name, a draft as
 * `?map=draft` from this browser's storage (chain/draft.js). A simulation tab
 * on the same origin reports the car over the API's BroadcastChannel; the
 * viewer draws it when that tab runs the same pack. A pack this build pins as
 * an open world (WORLD_OPEN_PACKS) can be opened as one, on a start picked on
 * the map (open/tiles.js owSnapPose, as the game snaps the car on Reset).
 *
 * Plain ES modules served as they are (no bundle): the viewer imports the
 * world-plan package and src/world/registry.js directly.
 */
import { decodeWorldPack } from '../../packages/world-plan/src/pack/pack.js';
import { WORLD_DRAFT_KEY, encodeWorldDraft, decodeWorldDraft } from '../../packages/world-plan/src/chain/draft.js';
import { WORLD_MAPS, WORLD_OPEN_PACKS, setWorldDraftPin, worldSuffix } from '../../src/world/registry.js';
import { owIndex, owSnapPose } from '../../packages/world-plan/src/open/tiles.js';
import * as S from './scene.js';

const $ = (id) => document.getElementById(id);
const fmtM = (m) => (m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.round(m) + ' m');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const ROUTE_COLORS = ['#1f6fd1', '#7b3fc4', '#0f8f86', '#b03a7a'];
const DRAFT_COLOR = '#ff7a00';
const WP_COLORS = { start: '#1e9e48', stop: '#d08a00', end: '#d0342c' };

const LAYERS = [
  ['zones', 'Land use', true],
  ['buildings', 'Buildings', true],
  ['roads', 'Roads', true],
  ['service', 'Service roads', true],
  ['oneway', 'One-way arrows', true],
  ['junctions', 'Junction vertices', false],
  ['signals', 'Traffic signals', false],
  ['restrictions', 'Turn restrictions', false],
  ['bbox', 'Import area', true],
  ['routes', 'Routes', true],
  ['engine', 'Engine road', true],
  ['live', 'Live car', true],
];

const state = {
  packName: null,
  pack: null,
  scene: null,
  paths: null,
  view: { cx: 0, cz: 0, s: 0.25 },
  layers: Object.fromEntries(LAYERS.map(([k, , on]) => [k, on])),
  colorMode: 'cls',
  hover: null,
  selected: null,
  pinned: [], // { name, pin, route, corridor, road, geom, color, stale, error }
  wp: { start: null, stops: [], end: null }, // { x, z }
  placing: null, // 'start' | 'stop' | 'end' | 'car' | 'open'
  build: null, // buildDraftChain result
  buildMs: null,
  draftRoad: null,
  draftGeom: null,
  drive: null, // 'draft' or a pinned map name
  startNode: null,
  storedDraft: null,
  live: { car: null, prev: null, worldSha: null, mapName: null, last: 0, infoAt: 0 },
  // The open world on this pack, if this build pins one: { name, pin, index, pose }.
  open: null,
};

// ---------------------------------------------------------------- canvas

const canvas = $('map');
const ctx = canvas.getContext('2d');
let W = 0;
let H = 0;
let dpr = 1;
let frameQueued = false;

function resize() {
  const r = canvas.getBoundingClientRect();
  dpr = window.devicePixelRatio || 1;
  W = r.width;
  H = r.height;
  canvas.width = Math.max(1, Math.round(W * dpr));
  canvas.height = Math.max(1, Math.round(H * dpr));
  redraw();
}

function redraw() {
  if (frameQueued) return;
  frameQueued = true;
  requestAnimationFrame(() => {
    frameQueued = false;
    draw();
  });
}

const toScreen = (x, z) => [(x - state.view.cx) * state.view.s + W / 2, (z - state.view.cz) * state.view.s + H / 2];
const toWorld = (px, py) => [state.view.cx + (px - W / 2) / state.view.s, state.view.cz + (py - H / 2) / state.view.s];

function fitBounds(b, pad) {
  const p = pad == null ? 40 : pad;
  const w = Math.max(10, b.x1 - b.x0);
  const h = Math.max(10, b.z1 - b.z0);
  state.view.cx = (b.x0 + b.x1) / 2;
  state.view.cz = (b.z0 + b.z1) / 2;
  state.view.s = Math.min((W - 2 * p) / w, (H - 2 * p) / h);
  redraw();
}

function ringPath(path, ring) {
  if (!ring.length) return;
  path.moveTo(ring[0][0], ring[0][1]);
  for (let k = 1; k < ring.length; k++) path.lineTo(ring[k][0], ring[k][1]);
  path.closePath();
}

function linePath(pts) {
  const p = new Path2D();
  if (!pts.length) return p;
  p.moveTo(pts[0][0], pts[0][1]);
  for (let k = 1; k < pts.length; k++) p.lineTo(pts[k][0], pts[k][1]);
  return p;
}

/** Path2D caches in world metres, built once per pack. */
function buildPaths(scene) {
  const zones = new Map();
  for (const zn of scene.zones) {
    let p = zones.get(zn.a.kind);
    if (!p) zones.set(zn.a.kind, (p = new Path2D()));
    ringPath(p, zn.outer);
    for (const h of zn.holes) ringPath(p, h);
  }
  const buildings = new Path2D();
  for (const b of scene.buildings) {
    ringPath(buildings, b.outer);
    for (const h of b.holes) ringPath(buildings, h);
  }
  for (const ed of scene.edges) ed.path = linePath(ed.pts);
  const order = scene.edges.slice().sort((a, b) => a.style.z - b.style.z);
  const bbox = new Path2D();
  if (scene.bounds.ring) ringPath(bbox, scene.bounds.ring);
  return { zones, buildings, order, bbox };
}

function roadWidthPx(ed) {
  const e = ed.e;
  const lanes = Math.max(1, (e.lanesF || 0) + (e.lanesB || 0));
  const metres = (lanes * (e.laneW || 30)) / 10;
  return Math.max(metres * state.view.s, ed.style.min);
}

let viewBox = { x0: 0, z0: 0, x1: 0, z1: 0 };

function inView(bb, marginPx) {
  const m = (marginPx || 0) / state.view.s;
  const v = viewBox;
  return !(bb.x1 < v.x0 - m || bb.x0 > v.x1 + m || bb.z1 < v.z0 - m || bb.z0 > v.z1 + m);
}

function drawArrowsAlong(pts, every, size) {
  // Chevrons pointing along pts, every `every` metres (world transform active).
  let carry = every / 2;
  for (let k = 1; k < pts.length; k++) {
    const [ax, az] = pts[k - 1];
    const [bx, bz] = pts[k];
    const L = Math.hypot(bx - ax, bz - az);
    if (!(L > 0)) continue;
    const ux = (bx - ax) / L;
    const uz = (bz - az) / L;
    let d = carry;
    while (d < L) {
      const x = ax + ux * d;
      const z = az + uz * d;
      ctx.moveTo(x - ux * size - uz * size * 0.7, z - uz * size + ux * size * 0.7);
      ctx.lineTo(x, z);
      ctx.lineTo(x - ux * size + uz * size * 0.7, z - uz * size - ux * size * 0.7);
      d += every;
    }
    carry = d - L;
  }
}

function setWorldTransform() {
  const s = state.view.s * dpr;
  ctx.setTransform(s, 0, 0, s, (W / 2 - state.view.cx * state.view.s) * dpr, (H / 2 - state.view.cz * state.view.s) * dpr);
}

function setScreenTransform() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function draw() {
  setScreenTransform();
  ctx.fillStyle = '#e9e6e0';
  ctx.fillRect(0, 0, W, H);
  const sc = state.scene;
  if (!sc) return;
  const s = state.view.s;
  const [vx0, vz0] = toWorld(0, 0);
  const [vx1, vz1] = toWorld(W, H);
  viewBox = { x0: vx0, z0: vz0, x1: vx1, z1: vz1 };
  const px = 1 / s; // one screen pixel in metres
  const L = state.layers;
  setWorldTransform();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (L.bbox && sc.bounds.ring) {
    ctx.fillStyle = '#f4f2ee';
    ctx.fill(state.paths.bbox);
  }
  if (L.zones) {
    for (const [kind, path] of state.paths.zones) {
      ctx.fillStyle = S.ZONE_COLORS[kind] || S.ZONE_COLORS.other;
      ctx.fill(path, 'evenodd');
    }
  }
  if (L.buildings) {
    ctx.fillStyle = '#d6ccc2';
    ctx.fill(state.paths.buildings, 'evenodd');
    if (s > 0.8) {
      ctx.strokeStyle = '#b9ab9d';
      ctx.lineWidth = px;
      ctx.stroke(state.paths.buildings);
    }
  }
  if (L.bbox && sc.bounds.ring) {
    ctx.setLineDash([6 * px, 4 * px]);
    ctx.strokeStyle = '#7a7a7a';
    ctx.lineWidth = 1.2 * px;
    ctx.stroke(state.paths.bbox);
    ctx.setLineDash([]);
  }

  if (L.roads) {
    const visible = state.paths.order.filter((ed) => (L.service || ed.e.cls !== 'service') && inView(ed.bb, 20));
    for (const ed of visible) {
      ctx.strokeStyle = ed.style.casing;
      ctx.lineWidth = (roadWidthPx(ed) + (s > 0.5 ? 2 : 1)) * px;
      ctx.stroke(ed.path);
    }
    for (const ed of visible) {
      ctx.strokeStyle = S.roadColor(ed.e, state.colorMode) || ed.style.color;
      ctx.lineWidth = roadWidthPx(ed) * px;
      ctx.stroke(ed.path);
    }
    if (L.oneway && s >= 0.9) {
      ctx.strokeStyle = '#4a5a8a';
      ctx.lineWidth = 1.3 * px;
      ctx.beginPath();
      for (const ed of visible) if (ed.e.oneway) drawArrowsAlong(ed.pts, 45 * px, 3.5 * px);
      ctx.stroke();
    }
  }
  if (L.junctions && s >= 0.6) {
    ctx.fillStyle = '#333';
    ctx.beginPath();
    for (const v of sc.vertices.values()) {
      if (v.degree < 3 && v.kind !== 'roundabout') continue;
      ctx.moveTo(v.x + 2 * px, v.z);
      ctx.arc(v.x, v.z, 2 * px, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  if (L.signals) {
    ctx.fillStyle = '#c0392b';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = px;
    ctx.beginPath();
    for (const p of sc.points) {
      ctx.moveTo(p.x + 3 * px, p.z);
      ctx.arc(p.x, p.z, 3 * px, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
  }
  if (L.restrictions) {
    ctx.strokeStyle = '#8e44ad';
    ctx.lineWidth = 1.5 * px;
    ctx.beginPath();
    for (const r of sc.restrictions) {
      ctx.moveTo(r.x + 5 * px, r.z);
      ctx.arc(r.x, r.z, 5 * px, 0, Math.PI * 2);
    }
    ctx.stroke();
  }

  // Hover / selection highlight.
  for (const [it, color] of [[state.hover, 'rgba(0,170,255,0.9)'], [state.selected, 'rgba(255,0,170,0.95)']]) {
    if (!it) continue;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3 * px;
    if (it.type === 'edge') {
      ctx.lineWidth = (roadWidthPx(it.ed) + 4) * px;
      ctx.globalAlpha = 0.55;
      ctx.stroke(it.ed.path);
      ctx.globalAlpha = 1;
    } else if (it.type === 'building' || it.type === 'zone') {
      const p = new Path2D();
      ringPath(p, it.poly.outer);
      ctx.lineWidth = 2 * px;
      ctx.stroke(p);
    }
  }

  // Routes: the OSM route (wide, translucent) and the engine road on it.
  if (L.routes) {
    for (const r of state.pinned) if (r.geom && r.visible !== false) drawRoute(r.geom, r.road, r.color, px);
    if (state.draftGeom) drawRoute(state.draftGeom, state.draftRoad, DRAFT_COLOR, px);
  }

  // Error location of a rejected route.
  const err = state.build && !state.build.ok ? state.build.where : null;
  if (err && Number.isFinite(err.x) && Number.isFinite(err.z)) {
    ctx.strokeStyle = '#d0021b';
    ctx.lineWidth = 3 * px;
    const r = 9 * px;
    ctx.beginPath();
    ctx.moveTo(err.x - r, err.z - r);
    ctx.lineTo(err.x + r, err.z + r);
    ctx.moveTo(err.x + r, err.z - r);
    ctx.lineTo(err.x - r, err.z + r);
    ctx.stroke();
  }

  setScreenTransform();
  drawWaypoints();
  drawStartCar();
  drawOpenStart();
  if (L.live) drawLiveCar();
  updateScale();
}

function drawRoute(geom, road, color, px) {
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = Math.max(9 * px, 9);
  ctx.beginPath();
  geom.forEach(([x, z], k) => (k ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (!road || !state.layers.engine) return;
  // The engine road: what the car drives (to the route end), then the run-out.
  const end = Math.min(road.routeEndNode, road.nodes.length - 1);
  ctx.strokeStyle = '#1d1d3a';
  ctx.lineWidth = 2 * px;
  ctx.beginPath();
  for (let k = 0; k <= end; k++) (k ? ctx.lineTo : ctx.moveTo).call(ctx, road.nodes[k].x, road.nodes[k].z);
  ctx.stroke();
  ctx.setLineDash([5 * px, 5 * px]);
  ctx.strokeStyle = '#6b6b80';
  ctx.beginPath();
  for (let k = end; k < road.nodes.length; k++) (k > end ? ctx.lineTo : ctx.moveTo).call(ctx, road.nodes[k].x, road.nodes[k].z);
  ctx.stroke();
  ctx.setLineDash([]);
  // Direction of travel.
  if (state.view.s >= 0.15) {
    ctx.strokeStyle = '#1d1d3a';
    ctx.lineWidth = 1.5 * px;
    ctx.beginPath();
    drawArrowsAlong(road.nodes.slice(0, end + 1).map((n) => [n.x, n.z]), 120 * px, 5 * px);
    ctx.stroke();
  }
}

function waypointList() {
  const out = [];
  if (state.wp.start) out.push({ role: 'start', p: state.wp.start, label: 'S' });
  state.wp.stops.forEach((p, i) => out.push({ role: 'stop', p, label: String(i + 1), index: i }));
  if (state.wp.end) out.push({ role: 'end', p: state.wp.end, label: 'D' });
  return out;
}

function snappedVertex(i) {
  const b = state.build;
  if (!b || !b.ok || !b.snapped || !b.snapped[i]) return null;
  return state.scene.vertices.get(b.snapped[i].vertex) || null;
}

function drawWaypoints() {
  const list = waypointList();
  list.forEach((w, i) => {
    const [x, y] = toScreen(w.p.x, w.p.z);
    const v = snappedVertex(i);
    if (v) {
      const [vx, vy] = toScreen(v.x, v.z);
      ctx.strokeStyle = WP_COLORS[w.role];
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(vx, vy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = WP_COLORS[w.role];
      ctx.beginPath();
      ctx.arc(vx, vy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = WP_COLORS[w.role];
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(w.label, x, y + 0.5);
  });
}

function carShape(x, y, ux, uy, fill, size) {
  const r = size || 11;
  const nx = -uy;
  const ny = ux;
  ctx.fillStyle = fill;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + ux * r, y + uy * r);
  ctx.lineTo(x - ux * r * 0.7 + nx * r * 0.65, y - uy * r * 0.7 + ny * r * 0.65);
  ctx.lineTo(x - ux * r * 0.35, y - uy * r * 0.35);
  ctx.lineTo(x - ux * r * 0.7 - nx * r * 0.65, y - uy * r * 0.7 - ny * r * 0.65);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function driveRoad() {
  if (state.drive === 'draft') return state.draftRoad;
  const r = state.pinned.find((p) => p.name === state.drive);
  return r ? r.road : null;
}

function drawStartCar() {
  const road = driveRoad();
  if (!road || state.startNode == null) return;
  const n = road.nodes[state.startNode];
  if (!n) return;
  const [x, y] = toScreen(n.x, n.z);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.arc(x, y, 17, 0, Math.PI * 2);
  ctx.fill();
  carShape(x, y, Math.cos(n.a), Math.sin(n.a), '#111', 12);
}

function drawOpenStart() {
  const p = state.open && state.open.pose;
  if (!p) return;
  const [x, y] = toScreen(p.x, p.z);
  ctx.fillStyle = 'rgba(30,158,72,0.3)';
  ctx.beginPath();
  ctx.arc(x, y, 17, 0, Math.PI * 2);
  ctx.fill();
  carShape(x, y, Math.sin(p.h), Math.cos(p.h), '#1e9e48', 12);
}

function drawLiveCar() {
  const car = state.live.car;
  if (!car || !state.pack || state.live.worldSha !== state.pack.sha256) return;
  if (performance.now() - state.live.last > 5000) return;
  const [x, y] = toScreen(car.x, car.z);
  let ux = car.ux;
  let uy = car.uz;
  if (!(Math.hypot(ux, uy) > 0)) [ux, uy] = [1, 0];
  ctx.fillStyle = 'rgba(0,140,255,0.25)';
  ctx.beginPath();
  ctx.arc(x, y, 20, 0, Math.PI * 2);
  ctx.fill();
  carShape(x, y, ux, uy, '#0a7cff', 12);
}

function updateScale() {
  // A round length of about 120 px.
  const target = 120 / state.view.s;
  const p = Math.pow(10, Math.floor(Math.log10(target)));
  const m = [1, 2, 5, 10].map((k) => k * p).filter((v) => v <= target).pop() || p;
  const bar = $('scale').querySelector('.bar');
  bar.style.width = Math.round(m * state.view.s) + 'px';
  $('scale').querySelector('span').textContent = fmtM(m);
}

// ---------------------------------------------------------------- loading

async function fetchText(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
  return r.text();
}

function splitName(name) {
  const at = String(name).indexOf('@');
  return { id: name.slice(0, at), version: name.slice(at + 1) };
}

function packNames() {
  const names = [];
  for (const pin of Object.values(WORLD_MAPS)) if (names.indexOf(pin.world) < 0) names.push(pin.world);
  return names;
}

function setStatus(id, text, cls) {
  const el = $(id);
  el.textContent = text || '';
  el.className = 'status' + (cls ? ' ' + cls : '');
}

async function loadPack(name) {
  if (!/^[a-z0-9][a-z0-9-]{0,62}@\d{4}\.\d{2}(\.\d+)?$/.test(name)) {
    setStatus('pack-status', 'A pack is named <world-id>@<version>, e.g. ingolstadt-01@2026.12', 'err');
    return;
  }
  setStatus('pack-status', 'Loading ' + name + '…');
  const { id, version } = splitName(name);
  const dir = './worlds/' + id + '/' + version + '/';
  const files = {};
  let pack;
  const t0 = performance.now();
  try {
    files['manifest.json'] = await fetchText(dir + 'manifest.json');
    let listed = ['network.json', 'areas.json', 'LICENSE', 'NOTICE.md'];
    try {
      const man = JSON.parse(files['manifest.json']);
      if (man && man.files) listed = Object.keys(man.files);
    } catch (_e) {
      /* decodeWorldPack reports it */
    }
    await Promise.all(listed.map(async (f) => (files[f] = await fetchText(dir + f))));
    pack = decodeWorldPack(files);
  } catch (e) {
    setStatus('pack-status', String(e.message || e), 'err');
    return;
  }
  if (!pack.ok) {
    setStatus('pack-status', name + ' is not a readable pack (' + pack.code + (pack.file ? ', ' + pack.file : '') + '): ' + pack.message, 'err');
    return;
  }
  const ms = Math.round(performance.now() - t0);
  let manifest = {};
  try {
    manifest = JSON.parse(files['manifest.json']);
  } catch (_e) {
    /* decodeWorldPack accepted it */
  }
  state.packName = name;
  state.pack = pack;
  state.scene = S.buildScene(pack);
  state.paths = buildPaths(state.scene);
  state.hover = state.selected = null;
  state.wp = { start: null, stops: [], end: null };
  state.build = null;
  state.draftRoad = state.draftGeom = null;
  try {
    const url = new URL(location.href);
    url.searchParams.set('pack', name);
    history.replaceState(null, '', url.toString());
  } catch (_e) {
    /* best effort */
  }
  showPackInfo(ms, manifest);
  $('inspect').textContent = 'Click a road, a building or an area.';
  $('map-id').value = id + '-draft';
  $('map-ver').value = version;
  await loadPinned();
  refreshOpen();
  restoreDraft();
  fitBounds(state.scene.bounds);
  refreshDrive();
  renderWaypoints();
}

function showPackInfo(ms, manifest) {
  const w = state.pack.world;
  const rep = w.report || {};
  const net = rep.network || {};
  const pins = Object.keys(WORLD_MAPS).filter((n) => WORLD_MAPS[n].world === state.packName);
  const pinned = pins.some((n) => WORLD_MAPS[n].worldSha256 === state.pack.sha256);
  const src = w.source || {};
  const lic = (manifest && manifest.licence) || {};
  const rows = [
    ['Pack', state.packName],
    ['Pack id', state.pack.sha256.slice(0, 16) + '…'],
    ['Pinned', pinned ? 'yes, by ' + pins.join(', ') : pins.length ? 'NO: this build pins ' + pins.join(', ') + ' on another build of this pack' : 'no (drafts only)'],
    ['Source', src.osmBase ? 'OpenStreetMap, ' + src.osmBase : src.kind || '—'],
    ['Licence', (lic.id || '—') + (lic.attribution ? ', ' + lic.attribution : '')],
    ['Network', (net.vertices || state.scene.vertices.size) + ' vertices, ' + state.scene.edges.length + ' edges (' + (net.routableEdges != null ? net.routableEdges + ' routable' : '') + ')'],
    ['Areas', state.scene.buildings.length + ' buildings, ' + state.scene.zones.length + ' zones'],
    ['Origin', w.projection.origin.lat + ', ' + w.projection.origin.lon],
    ['Checked in', ms + ' ms (every file against its manifest hash)'],
  ];
  $('pack-info').innerHTML = rows.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('');
  setStatus('pack-status', pinned ? 'Loaded.' : 'Loaded. Routes you build here drive as drafts.', pinned ? 'ok' : 'warn');
  $('pack-report').textContent = JSON.stringify({ importer: w.importer, source: Object.assign({}, src, { query: src.query ? '(' + src.query.length + ' characters)' : undefined }), report: rep, licence: lic }, null, 2);
  // Map-data credit: shown whenever the data is (ODbL requires it for OSM data).
  const credit = $('credit');
  credit.innerHTML = '';
  if (lic.id === 'ODbL-1.0' && /OpenStreetMap/.test(String(lic.attribution || ''))) {
    credit.append('Map data © ');
    const a = document.createElement('a');
    a.href = 'https://www.openstreetmap.org/copyright';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = 'OpenStreetMap contributors';
    credit.append(a, ' (ODbL)');
  } else {
    credit.append('Map data: ' + (lic.attribution || 'see the pack licence') + (lic.id ? ' (' + lic.id + ')' : ''));
  }
}

async function loadPinned() {
  state.pinned = [];
  const names = Object.keys(WORLD_MAPS).filter((n) => WORLD_MAPS[n].world === state.packName);
  let c = 0;
  for (const name of names) {
    const pin = WORLD_MAPS[name];
    const { id, version } = splitName(name);
    const dir = './maps/' + id + '/' + version + '/';
    const entry = { name, pin, color: ROUTE_COLORS[c++ % ROUTE_COLORS.length], visible: true };
    try {
      const route = JSON.parse(await fetchText(dir + 'route.json'));
      const corridor = JSON.parse(await fetchText(dir + 'corridor.json'));
      entry.stale = corridor.world.sha256 !== state.pack.sha256;
      entry.route = route;
      entry.corridor = corridor;
      entry.geom = entry.stale ? null : S.routeGeometry(state.scene, route);
      entry.road = S.corridorRoad(corridor);
    } catch (e) {
      entry.error = String(e.message || e);
    }
    state.pinned.push(entry);
  }
}

/** A stored draft on this pack: restore its waypoints and options, then rebuild it. */
function restoreDraft() {
  state.storedDraft = null;
  let text = null;
  try {
    text = localStorage.getItem(WORLD_DRAFT_KEY);
  } catch (_e) {
    /* no storage */
  }
  const res = decodeWorldDraft(text);
  if (!res.ok) {
    showDraftStatus();
    return;
  }
  state.storedDraft = res.value;
  showDraftStatus();
  if (res.value.worldSha256 !== state.pack.sha256) return;
  const route = JSON.parse(res.value.files['route.json']);
  const req = route.request || {};
  const pts = (req.waypoints || []).map((w) => {
    if (w.vertex != null) {
      const v = state.scene.vertices.get(w.vertex);
      return v ? { x: v.x, z: v.z } : null;
    }
    return Number.isFinite(w.x) ? { x: w.x, z: w.z } : null;
  });
  if (pts.length < 2 || pts.some((p) => !p)) return;
  state.wp = { start: pts[0], stops: pts.slice(1, -1), end: pts[pts.length - 1] };
  $('hand').value = req.hand === 'left' ? 'left' : 'right';
  if (req.options) {
    $('turn-penalty').value = req.options.turnPenalty;
    $('snap-max').value = req.options.snapMax;
  }
  const m = splitName(res.value.map);
  $('map-id').value = m.id;
  $('map-ver').value = m.version;
  rebuild(true);
}

function showDraftStatus() {
  const d = state.storedDraft;
  const el = $('draft-status');
  if (!d) {
    el.innerHTML = '<span class="hint">No draft is stored in this browser.</span>';
    $('draft-actions').style.display = 'none';
    return;
  }
  const here = state.pack && d.worldSha256 === state.pack.sha256;
  el.innerHTML = '<span class="draftbadge">DRAFT</span> stored: ' + (d.label ? esc(d.label) : esc(d.map) + (d.length ? ', ' + fmtM(d.length) : '')) +
    (d.created ? '<br><span class="hint">built ' + esc(new Date(d.created).toLocaleString()) + (here ? '' : ', on ' + esc(d.world)) + '</span>' : '');
  $('draft-actions').style.display = '';
}

// ---------------------------------------------------------------- route building

let rebuildTimer = 0;

function routeOptions() {
  const tp = Number($('turn-penalty').value);
  const sm = Number($('snap-max').value);
  return {
    turnPenalty: Number.isFinite(tp) ? tp : S.ROUTE_OPTION_DEFAULTS.turnPenalty,
    snapMax: Number.isFinite(sm) ? sm : S.ROUTE_OPTION_DEFAULTS.snapMax,
  };
}

function scheduleRebuild() {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => rebuild(false), 120);
}

function rebuild(keepStart) {
  const pts = waypointList().map((w) => w.p);
  state.build = null;
  state.draftRoad = state.draftGeom = null;
  if (!state.pack || !state.wp.start || !state.wp.end) {
    renderRouteResult();
    refreshDrive();
    redraw();
    return;
  }
  $('busy').style.display = 'block';
  // Let the "routing…" badge paint first.
  setTimeout(() => {
    const t0 = performance.now();
    let res;
    try {
      res = S.buildDraftChain({
        pack: state.pack,
        map: { id: $('map-id').value.trim(), version: $('map-ver').value.trim() },
        waypoints: pts,
        hand: $('hand').value,
        options: routeOptions(),
      });
    } catch (e) {
      res = { ok: false, code: 'exception', message: String(e && e.message ? e.message : e) };
    }
    state.buildMs = Math.round(performance.now() - t0);
    state.build = res;
    if (res.ok) {
      state.draftRoad = S.corridorRoad(res.corridor);
      state.draftGeom = S.routeGeometry(state.scene, res.route);
      state.drive = 'draft';
      if (!keepStart || state.startNode == null || state.startNode > state.draftRoad.routeEndNode - 1) state.startNode = state.draftRoad.spawnNode;
    }
    $('busy').style.display = 'none';
    renderRouteResult();
    refreshDrive();
    renderWaypoints();
    redraw();
  }, 0);
}

function renderRouteResult() {
  const b = state.build;
  const info = $('route-info');
  info.innerHTML = '';
  if (!state.wp.start || !state.wp.end) {
    setStatus('route-result', state.wp.start ? 'Now set the destination.' : 'Set a start and a destination to build a route.');
    $('cli').textContent = 'Build a route first.';
    $('pin').textContent = '—';
    return;
  }
  if (!b) return;
  if (!b.ok) {
    setStatus('route-result', 'Rejected (' + b.code + '): ' + b.message, 'err');
    if (b.where && Number.isFinite(b.where.x)) info.innerHTML = '<dt>Where</dt><dd>marked ✕ on the map, ' + Math.round(b.where.x) + ', ' + Math.round(b.where.z) + ' m</dd>';
    $('cli').textContent = 'The route was rejected; move a waypoint or change the options.';
    $('pin').textContent = '—';
    return;
  }
  const rep = b.corridor.report || {};
  setStatus('route-result', 'Route built in ' + state.buildMs + ' ms.', 'ok');
  const sp = rep.selfProximity || {};
  const rows = [
    ['Length', fmtM(b.route.route.length)],
    ['Engine nodes', b.corridor.nodes + ' (route ends at node ' + b.corridor.routeEndNode + ')'],
    ['Turns', (rep.turns != null ? rep.turns : b.route.route.turns.length) + ', ' + (rep.corners || 0) + ' corners, sharpest ' + (rep.sharpestTurn != null ? rep.sharpestTurn + '°' : '—')],
    ['Tightest radius', rep.minRadius != null ? rep.minRadius + ' m' : '—'],
    ['Tracking', rep.tracking ? 'within ' + rep.tracking.max + ' m of the OSM route' : '—'],
    ['Self-proximity', sp.hard ? sp.hard.violations + ' hard, ' + (sp.cosmetic ? sp.cosmetic.violations : 0) + ' cosmetic violations' : '—'],
    ['Streets', streetsOf(b.corridor)],
  ];
  // Worded as world:route prints them (the router's ignored restrictions
  // concern the whole pack, not this route).
  if (b.warnings && b.warnings.length) {
    rows.push(['Warnings', b.warnings.map((w) => w.message || (w.code === 'restriction_ignored'
      ? 'turn restriction ' + w.id + ' (' + w.type + ') ignored: ' + w.reason
      : w.code || JSON.stringify(w))).join('; ')]);
  }
  info.innerHTML = rows.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('');
  const map = b.route.map.id + '@' + b.route.map.version;
  $('cli').textContent = S.cliCommand({ world: state.packName, map, hand: b.request.hand, options: b.request.options, waypoints: b.request.waypoints });
  const files = b.files;
  const draft = decodeWorldDraft(encodeWorldDraft({ files })).value;
  $('pin').textContent = S.pinSnippet({
    map,
    label: draftLabel(b),
    hand: b.corridor.hand,
    world: state.packName,
    worldSha256: state.pack.sha256,
    routeSha256: draft.routeSha256,
    corridorSha256: draft.corridorSha256,
  });
}

function streetsOf(corridor) {
  const names = [];
  for (const e of corridor.edges.list) {
    const n = e[2] || e[3];
    if (n && names[names.length - 1] !== n) names.push(n);
  }
  return names.length ? names.join(' → ') : '—';
}

function draftLabel(b) {
  const names = [];
  for (const e of b.corridor.edges.list) {
    const n = e[2] || e[3];
    if (n && names.indexOf(n) < 0) names.push(n);
  }
  const first = names[0] || 'start';
  const last = names[names.length - 1] || 'destination';
  return state.packName.split('@')[0] + ': ' + fmtM(b.route.route.length) + ' from ' + first + ' to ' + last;
}

function renderWaypoints() {
  const ol = $('wp-list');
  ol.innerHTML = '';
  const list = waypointList();
  list.forEach((w, i) => {
    const li = document.createElement('li');
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.style.background = WP_COLORS[w.role];
    tag.textContent = w.label;
    const txt = document.createElement('div');
    const v = snappedVertex(i);
    const near = S.nearestEdge(state.scene, w.p.x, w.p.z, 60);
    const street = near ? near.ed.e.name || near.ed.e.ref || near.ed.e.cls : 'no road nearby';
    const role = w.role === 'start' ? 'Start' : w.role === 'end' ? 'Destination' : 'Stop';
    const ll = state.scene.projection.toWgs84(w.p.x, w.p.z);
    txt.innerHTML = esc(role + ': ' + street) + '<br><span class="meta">' + ll.lat.toFixed(5) + ', ' + ll.lon.toFixed(5) +
      (v ? ' · vertex ' + v.id + ' (' + Math.round(Math.hypot(v.x - w.p.x, v.z - w.p.z)) + ' m)' : '') + '</span>';
    const del = document.createElement('button');
    del.textContent = '✕';
    del.title = 'Remove';
    del.onclick = () => removeWaypoint(w);
    li.append(tag, txt, del);
    ol.append(li);
  });
}

function removeWaypoint(w) {
  if (w.role === 'start') state.wp.start = null;
  else if (w.role === 'end') state.wp.end = null;
  else state.wp.stops.splice(w.index, 1);
  renderWaypoints();
  scheduleRebuild();
}

function placeWaypoint(role, x, z) {
  const p = { x, z };
  if (role === 'start') state.wp.start = p;
  else if (role === 'end') state.wp.end = p;
  else state.wp.stops.push(p);
  // Start, then destination; stops stay in stop mode.
  if (role === 'start' && !state.wp.end) setPlacing('end');
  else if (role !== 'stop') setPlacing(null);
  renderWaypoints();
  scheduleRebuild();
}

// ---------------------------------------------------------------- drive

function refreshDrive() {
  const sel = $('drive-route');
  const keep = state.drive;
  sel.innerHTML = '';
  const opts = [];
  if (state.build && state.build.ok) opts.push(['draft', 'Your draft route (not pinned)']);
  for (const r of state.pinned) {
    if (r.road && !r.stale) opts.push([r.name, 'map:' + r.name + ' (pinned)']);
  }
  for (const [v, t] of opts) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = t;
    sel.append(o);
  }
  if (!opts.length) {
    state.drive = null;
    sel.disabled = true;
    $('drive').disabled = true;
    $('start-node').disabled = true;
    $('start-label').textContent = 'Build a route, or load a pack this build pins a route on.';
    redraw();
    return;
  }
  sel.disabled = false;
  $('drive').disabled = false;
  $('start-node').disabled = false;
  state.drive = opts.some(([v]) => v === keep) ? keep : opts[0][0];
  sel.value = state.drive;
  const road = driveRoad();
  if (state.startNode == null || state.startNode < road.spawnNode || state.startNode > road.routeEndNode - 1) state.startNode = road.spawnNode;
  const range = $('start-node');
  range.min = road.spawnNode;
  range.max = road.routeEndNode - 1;
  range.value = state.startNode;
  showStartLabel();
  redraw();
}

function showStartLabel() {
  const road = driveRoad();
  if (!road) return;
  const k = state.startNode;
  const e = road.edgeAt(k);
  const along = road.along[k] - road.along[road.spawnNode];
  const param = S.startNodeParam(road, k);
  $('start-label').innerHTML = 'Node ' + k + ' · ' + fmtM(Math.max(0, along)) + ' along the route' + (e && (e.name || e.ref) ? ' · ' + esc(e.name || e.ref) : '') +
    '<br>' + (param == null ? 'The route start (a fresh load).' : 'Opens with <code>&amp;node=' + param + '</code>.');
}

function drive() {
  const road = driveRoad();
  if (!road) return;
  let suffix;
  let mapParam;
  if (state.drive === 'draft') {
    const b = state.build;
    const text = encodeWorldDraft({ files: b.files, label: draftLabel(b), created: new Date().toISOString() });
    const dec = decodeWorldDraft(text);
    if (!dec.ok) {
      setStatus('draft-status', 'Could not store the draft: ' + dec.message, 'err');
      return;
    }
    try {
      localStorage.setItem(WORLD_DRAFT_KEY, text);
    } catch (e) {
      setStatus('draft-status', 'Could not store the draft: ' + (e && e.message ? e.message : e), 'err');
      return;
    }
    setWorldDraftPin(dec.value);
    suffix = worldSuffix({ kind: 'map', map: 'draft' });
    mapParam = 'draft';
    state.storedDraft = dec.value;
    showDraftStatus();
  } else {
    suffix = worldSuffix({ kind: 'map', map: state.drive });
    mapParam = state.drive;
  }
  // Start where chosen: forget this route's saved node in this browser.
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    for (const k of S.progressNodeKeys(keys, suffix)) localStorage.removeItem(k);
  } catch (_e) {
    /* no storage */
  }
  const q = new URLSearchParams();
  q.set('map', mapParam);
  const n = S.startNodeParam(road, state.startNode);
  if (n != null) q.set('node', String(n));
  if ($('autostart').checked) q.set('autostart', '1');
  // The directory, not index.html: `npx serve` redirects /index.html to
  // /index and drops the query on the way.
  const url = './?' + q.toString();
  // The link stays, for a browser that blocks the new tab.
  const link = $('drive-link');
  link.className = 'status';
  link.textContent = 'Opened ';
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = new URL(url, location.href).href;
  link.append(a, ' (if no tab opened, use this link).');
  window.open(url, '_blank', 'noopener');
}

// ---------------------------------------------------------------- open world

/** Show the open-world group when this build pins the loaded pack as one. */
function refreshOpen() {
  const hit = state.pack ? Object.entries(WORLD_OPEN_PACKS).find(([, p]) => p.worldSha256 === state.pack.sha256) : null;
  state.open = hit ? { name: hit[0], pin: hit[1], index: null, pose: null } : null;
  if (state.placing === 'open') setPlacing(null);
  $('open-group').style.display = hit ? '' : 'none';
  if (hit) $('open-spec').textContent = 'open:' + hit[0];
  $('open-link').textContent = '';
  showOpenLabel();
}

/** The pack's open-world index, built on first use (a few hundred ms). */
function openIndex() {
  const o = state.open;
  if (!o) return null;
  if (!o.index) {
    const t0 = performance.now();
    o.index = owIndex(state.pack.world);
    o.indexMs = Math.round(performance.now() - t0);
  }
  return o.index;
}

const openHand = () => (state.open && state.open.pin.hand === 'right' ? -1 : 1);

/** The car on the street nearest (x, z), in its lane, the legal way nearest heading h. */
function placeOpen(x, z, h) {
  const ix = openIndex();
  if (!ix) return;
  const p = owSnapPose(ix, x, z, h, openHand());
  if (!p) return;
  const s = ix.streets.find((t) => t.id === p.street);
  state.open.pose = { x: p.x, z: p.z, h: p.h, name: s ? s.name || s.ref || s.cls : null, oneway: s ? s.lanesF === 0 || s.lanesB === 0 : false };
  showOpenLabel();
  redraw();
}

function showOpenLabel() {
  const o = state.open;
  if (!o) return;
  const p = o.pose;
  const r = (v, k) => Math.round(v * k) / k;
  $('open-label').innerHTML = p
    ? 'Starts at x ' + r(p.x, 100) + ', z ' + r(p.z, 100) + ', heading ' + r(p.h, 1000) + ' rad' + (p.name ? ' · ' + esc(p.name) : '') + (p.oneway ? ' (one-way)' : '')
    : 'No start picked: the game resumes where the car was, or starts at the pack\'s start.';
  $('open-flip').disabled = !p;
  $('open-clear').disabled = !p;
}

function driveOpen() {
  const o = state.open;
  if (!o) return;
  const q = new URLSearchParams();
  q.set('world', 'open:' + o.name);
  const r = (v, k) => Math.round(v * k) / k;
  if (o.pose) q.set('openStart', [r(o.pose.x, 100), r(o.pose.z, 100), r(o.pose.h, 1000)].join(','));
  if ($('autostart').checked) q.set('autostart', '1');
  // As drive(): the directory, not index.html, keeps the query under `npx serve`.
  const url = './?' + q.toString();
  const link = $('open-link');
  link.className = 'status';
  link.textContent = 'Opened ';
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = new URL(url, location.href).href;
  link.append(a, ' (if no tab opened, use this link).');
  window.open(url, '_blank', 'noopener');
}

// ---------------------------------------------------------------- inspect

function osmLink(kind, id) {
  return '<a href="https://www.openstreetmap.org/' + kind + '/' + encodeURIComponent(id) + '" target="_blank" rel="noopener noreferrer">' + kind + ' ' + esc(id) + '</a>';
}

function describe(it) {
  if (!it) return 'Click a road, a building or an area.';
  const rows = [];
  let title = '';
  if (it.type === 'edge') {
    const e = it.ed.e;
    title = (e.name || '(no name)') + (e.ref ? ' (' + e.ref + ')' : '');
    const len = it.ed.pts.reduce((s, p, k, a) => (k ? s + Math.hypot(p[0] - a[k - 1][0], p[1] - a[k - 1][1]) : 0), 0);
    rows.push(['Class', e.cls + (e.junction ? ', ' + e.junction : '')]);
    rows.push(['Edge', e.id + ', ' + fmtM(len)]);
    rows.push(['OSM', (e.ways || []).map((w) => osmLink('way', w)).join(', ')]);
    rows.push(['Vertices', e.from + ' → ' + e.to]);
    rows.push(['Lanes', e.lanesF + ' forward, ' + e.lanesB + ' backward (' + e.lanesSrc + (e.lanesClamped ? ', clamped' : '') + ')']);
    rows.push(['Lane width', (e.laneW / 10).toFixed(1) + ' m (' + e.laneWSrc + (e.laneWClamped ? ', clamped' : '') + ')']);
    rows.push(['Speed limit', e.vmaxF + (e.lanesB ? ' / ' + e.vmaxB : '') + ' km/h (' + e.vmaxSrc + ')']);
    rows.push(['One-way', (e.oneway ? 'yes' : 'no') + ' (' + e.onewaySrc + ')']);
    rows.push(['Routable', e.routable ? 'yes' : 'no' + (e.noRoute ? ' (' + e.noRoute + ')' : '')]);
    const flags = [e.bridge ? 'bridge' : null, e.tunnel ? 'tunnel' : null, e.layer ? 'layer ' + e.layer : null].filter(Boolean);
    if (flags.length) rows.push(['Structure', flags.join(', ')]);
    const onRoutes = state.pinned.filter((r) => r.route && r.route.route.arcs.some((a) => a[0] === e.id)).map((r) => r.name);
    if (state.build && state.build.ok && state.build.route.route.arcs.some((a) => a[0] === e.id)) onRoutes.push('your draft');
    if (onRoutes.length) rows.push(['On routes', onRoutes.join(', ')]);
  } else if (it.type === 'building') {
    const b = it.poly.a;
    title = 'Building: ' + b.kind;
    const m = /^([wr])(\d+)$/.exec(b.id);
    rows.push(['OSM', m ? osmLink(m[1] === 'w' ? 'way' : 'relation', m[2]) : esc(b.id)]);
    rows.push(['Levels', b.levels != null ? b.levels : '—']);
    rows.push(['Height', b.h != null ? (b.h / 10).toFixed(1) + ' m (' + b.hSrc + ')' : 'none (the game picks one)']);
    rows.push(['Roof', b.roof || '—']);
    if (b.holes && b.holes.length) rows.push(['Courtyards', b.holes.length]);
  } else if (it.type === 'zone') {
    const z = it.poly.a;
    title = 'Area: ' + z.kind;
    const m = /^([wr])(\d+)$/.exec(z.id);
    rows.push(['OSM', m ? osmLink(m[1] === 'w' ? 'way' : 'relation', m[2]) : esc(z.id)]);
  }
  return '<b style="color:var(--txt)">' + esc(title) + '</b><dl class="kv">' + rows.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + (typeof v === 'string' && /<a /.test(v) ? v : esc(v)) + '</dd>').join('') + '</dl>';
}

function pick(x, z) {
  const sc = state.scene;
  const near = S.nearestEdge(sc, x, z, 8 / state.view.s);
  if (near && state.layers.roads && (state.layers.service || near.ed.e.cls !== 'service')) return { type: 'edge', ed: near.ed };
  if (state.layers.buildings) {
    const b = S.buildingAt(sc, x, z);
    if (b) return { type: 'building', poly: b };
  }
  if (state.layers.zones) {
    const zn = S.zoneAt(sc, x, z);
    if (zn) return { type: 'zone', poly: zn };
  }
  return null;
}

function tipText(it) {
  if (!it) return '';
  if (it.type === 'edge') {
    const e = it.ed.e;
    return (e.name || e.ref || '(no name)') + ' · ' + e.cls + ' · ' + (e.lanesF + e.lanesB) + ' lanes · ' + e.vmaxF + ' km/h' + (e.oneway ? ' · one-way' : '');
  }
  if (it.type === 'building') return 'building: ' + it.poly.a.kind + (it.poly.a.levels ? ', ' + it.poly.a.levels + ' levels' : '');
  return 'area: ' + it.poly.a.kind;
}

// ---------------------------------------------------------------- input

// A button arms its mode, even the one already armed (placing the start arms
// the destination by itself); Esc cancels.
function setPlacing(mode) {
  state.placing = mode;
  for (const [id, m] of [['mode-start', 'start'], ['mode-stop', 'stop'], ['mode-end', 'end'], ['mode-car', 'car'], ['mode-open', 'open']]) $(id).classList.toggle('active', state.placing === m);
  canvas.classList.toggle('placing', !!state.placing);
  const help = {
    start: 'Click the map where the route starts',
    stop: 'Click the map to add a stop (Esc when done)',
    end: 'Click the map where the route ends',
    car: 'Click the route where the car should start',
    open: 'Click a street where the car should start in the open world',
  };
  $('help').textContent = state.placing ? help[state.placing] + ' · Esc cancels' : '';
}

function markerAt(px, py) {
  const list = waypointList();
  for (let i = list.length - 1; i >= 0; i--) {
    const [x, y] = toScreen(list[i].p.x, list[i].p.z);
    if (Math.hypot(x - px, y - py) <= 11) return list[i];
  }
  return null;
}

let drag = null; // { kind: 'pan' | 'marker', x, y, cx, cz, moved, w }

canvas.addEventListener('mousedown', (ev) => {
  if (ev.button !== 0 || !state.scene) return;
  const r = canvas.getBoundingClientRect();
  const px = ev.clientX - r.left;
  const py = ev.clientY - r.top;
  const m = state.placing ? null : markerAt(px, py);
  drag = { kind: m ? 'marker' : 'pan', x: px, y: py, cx: state.view.cx, cz: state.view.cz, moved: false, w: m };
});

window.addEventListener('mousemove', (ev) => {
  if (!state.scene) return;
  const r = canvas.getBoundingClientRect();
  const px = ev.clientX - r.left;
  const py = ev.clientY - r.top;
  if (drag) {
    if (Math.hypot(px - drag.x, py - drag.y) > 3) drag.moved = true;
    if (drag.moved && drag.kind === 'pan') {
      canvas.classList.add('panning');
      state.view.cx = drag.cx - (px - drag.x) / state.view.s;
      state.view.cz = drag.cz - (py - drag.y) / state.view.s;
      $('follow').checked = false;
      redraw();
    } else if (drag.moved && drag.kind === 'marker') {
      const [x, z] = toWorld(px, py);
      drag.w.p.x = x;
      drag.w.p.z = z;
      redraw();
    }
    return;
  }
  if (px < 0 || py < 0 || px > W || py > H) return;
  const [x, z] = toWorld(px, py);
  const ll = state.scene.projection.toWgs84(x, z);
  $('coords').textContent = ll.lat.toFixed(5) + ', ' + ll.lon.toFixed(5) + '  (x ' + Math.round(x) + ', z ' + Math.round(z) + ' m)';
  const it = state.placing ? null : pick(x, z);
  const same = (a, b) => (a && b ? a.type === b.type && (a.ed || a.poly) === (b.ed || b.poly) : a === b);
  if (!same(it, state.hover)) {
    state.hover = it;
    redraw();
  }
  const tip = $('tip');
  const text = tipText(it);
  tip.style.display = text ? 'block' : 'none';
  tip.textContent = text;
  tip.style.left = Math.min(px + 14, W - tip.offsetWidth - 4) + 'px';
  tip.style.top = py + 14 + 'px';
});

window.addEventListener('mouseup', (ev) => {
  if (!drag) return;
  const d = drag;
  drag = null;
  canvas.classList.remove('panning');
  if (d.moved) {
    if (d.kind === 'marker') {
      renderWaypoints();
      scheduleRebuild();
    }
    return;
  }
  const r = canvas.getBoundingClientRect();
  const [x, z] = toWorld(ev.clientX - r.left, ev.clientY - r.top);
  if (state.placing === 'open') {
    // Facing the way it faced before, or north (-z) the first time.
    placeOpen(x, z, state.open && state.open.pose ? state.open.pose.h : Math.PI);
    setPlacing(null);
    return;
  }
  if (state.placing === 'car') {
    const road = driveRoad();
    if (road) {
      const nn = S.nearestNode(road, x, z, road.spawnNode, road.routeEndNode - 1);
      if (nn && nn.dist * state.view.s < 40) {
        state.startNode = nn.k;
        $('start-node').value = nn.k;
        showStartLabel();
        setPlacing(null);
        redraw();
      }
    }
    return;
  }
  if (state.placing) {
    placeWaypoint(state.placing, x, z);
    return;
  }
  state.selected = pick(x, z);
  $('inspect').innerHTML = describe(state.selected);
  redraw();
});

canvas.addEventListener('contextmenu', (ev) => {
  const r = canvas.getBoundingClientRect();
  const m = markerAt(ev.clientX - r.left, ev.clientY - r.top);
  if (!m) return;
  ev.preventDefault();
  removeWaypoint(m);
});

canvas.addEventListener('mouseleave', () => {
  $('tip').style.display = 'none';
  if (state.hover) {
    state.hover = null;
    redraw();
  }
});

canvas.addEventListener(
  'wheel',
  (ev) => {
    if (!state.scene) return;
    ev.preventDefault();
    const r = canvas.getBoundingClientRect();
    const px = ev.clientX - r.left;
    const py = ev.clientY - r.top;
    const [x, z] = toWorld(px, py);
    const k = Math.exp(-ev.deltaY * (ev.deltaMode === 1 ? 0.05 : 0.0015));
    state.view.s = Math.min(40, Math.max(0.02, state.view.s * k));
    state.view.cx = x - (px - W / 2) / state.view.s;
    state.view.cz = z - (py - H / 2) / state.view.s;
    redraw();
  },
  { passive: false },
);

window.addEventListener('keydown', (ev) => {
  if (ev.target && /INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) return;
  const k = ev.key.toLowerCase();
  if (k === 'escape') {
    setPlacing(null);
    state.selected = null;
    $('inspect').innerHTML = describe(null);
    redraw();
  } else if (k === 's') setPlacing('start');
  else if (k === 'a') setPlacing('stop');
  else if (k === 'd') setPlacing('end');
  else if (k === 'c') setPlacing('car');
  else if (k === 'o' && state.open) setPlacing('open');
  else if (k === 'f' && state.scene) fitBounds(state.scene.bounds);
});

// ---------------------------------------------------------------- live car

function liveChannel() {
  if (typeof BroadcastChannel === 'undefined') {
    $('live-status').textContent = 'This browser has no BroadcastChannel.';
    return;
  }
  const NS = 'promptdrive';
  const bc = new BroadcastChannel(NS);
  let seq = 0;
  const pending = new Map();
  const ask = (op) => {
    const id = 'wv' + ++seq;
    bc.postMessage({ ns: NS, kind: 'req', id, op, args: [] });
    return new Promise((resolve) => {
      pending.set(id, resolve);
      setTimeout(() => pending.delete(id) && resolve(null), 3000);
    });
  };
  const refreshInfo = async () => {
    state.live.infoAt = performance.now();
    const res = await ask('world.info');
    const info = res && res.ok ? res.value : null;
    const m = info && info.map;
    const o = info && info.open;
    state.live.worldSha = m && m.world ? m.world.sha256 : o && o.world ? o.world.sha256 : null;
    state.live.mapName = m ? (m.draft ? 'draft ' + m.name : m.name) : o ? 'open ' + o.name : info ? info.id : null;
    showLive();
  };
  bc.onmessage = (e) => {
    const d = e.data;
    if (!d || d.ns !== NS) return;
    if (d.kind === 'res') {
      const f = pending.get(d.id);
      if (f) {
        pending.delete(d.id);
        f(d.result);
      }
      return;
    }
    if (d.kind !== 'event') return;
    if (d.event === 'ready' || d.event === 'worldLoad') refreshInfo();
    if (d.event !== 'tick' || !d.payload) return;
    const t = d.payload;
    if (!Number.isFinite(t.posX) || !Number.isFinite(t.posZ)) return;
    const now = performance.now();
    if (now - state.live.infoAt > 5000) refreshInfo();
    const prev = state.live.car;
    let ux = prev ? prev.ux : 0;
    let uz = prev ? prev.uz : 0;
    // The engine's forward is (sin heading, cos heading) in x, z (Ae.fwd);
    // without a heading, the direction of travel.
    if (Number.isFinite(t.heading)) [ux, uz] = [Math.sin(t.heading), Math.cos(t.heading)];
    else if (prev) {
      const dx = t.posX - prev.x;
      const dz = t.posZ - prev.z;
      const L = Math.hypot(dx, dz);
      if (L > 0.05) [ux, uz] = [dx / L, dz / L];
    }
    state.live.car = { x: t.posX, z: t.posZ, ux, uz, node: t.road ? t.road.node : null, name: t.road ? t.road.name : null, speed: t.speed };
    state.live.last = now;
    if ($('follow').checked && state.pack && state.live.worldSha === state.pack.sha256) {
      state.view.cx = t.posX;
      state.view.cz = t.posZ;
    }
    showLive();
    if (state.layers.live) redraw();
  };
  setInterval(showLive, 2000);
}

function showLive() {
  const el = $('live-status');
  const l = state.live;
  if (!l.car || performance.now() - l.last > 5000) {
    el.textContent = 'Waiting for a simulation tab (same origin)…';
    return;
  }
  if (!state.pack || l.worldSha !== state.pack.sha256) {
    el.textContent = 'A simulation tab is running ' + (l.mapName || 'another world') + ', not this pack.';
    return;
  }
  el.textContent = 'Live: ' + (l.mapName || '') + ' · node ' + (l.car.node != null ? l.car.node : '—') + (l.car.name ? ' · ' + l.car.name : '');
}

// ---------------------------------------------------------------- wiring

function initControls() {
  const sel = $('pack-select');
  for (const n of packNames()) {
    const o = document.createElement('option');
    o.value = n;
    o.textContent = n;
    sel.append(o);
  }
  const other = document.createElement('option');
  other.value = '';
  other.textContent = 'Other pack…';
  sel.append(other);
  sel.onchange = () => {
    $('pack-other-row').style.display = sel.value ? 'none' : '';
    if (sel.value) loadPack(sel.value);
  };
  $('pack-load').onclick = () => loadPack(sel.value || $('pack-other').value.trim());
  $('pack-other').onkeydown = (ev) => {
    if (ev.key === 'Enter') loadPack($('pack-other').value.trim());
  };

  const lay = $('layers');
  for (const [k, label] of LAYERS) {
    const l = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = state.layers[k];
    cb.onchange = () => {
      state.layers[k] = cb.checked;
      redraw();
    };
    l.append(cb, label);
    lay.append(l);
  }
  const cm = $('color-mode');
  for (const [k, label] of Object.entries(S.ROAD_COLOR_MODES)) {
    const o = document.createElement('option');
    o.value = k;
    o.textContent = label;
    cm.append(o);
  }
  cm.onchange = () => {
    state.colorMode = cm.value;
    $('legend').innerHTML = S.roadLegend(cm.value).map(([t, c]) => '<span><i style="background:' + c + '"></i>' + esc(t) + '</span>').join('');
    redraw();
  };

  $('turn-penalty').value = S.ROUTE_OPTION_DEFAULTS.turnPenalty;
  $('snap-max').value = S.ROUTE_OPTION_DEFAULTS.snapMax;
  for (const id of ['hand', 'turn-penalty', 'snap-max', 'map-id', 'map-ver']) $(id).addEventListener('change', scheduleRebuild);
  $('mode-start').onclick = () => setPlacing('start');
  $('mode-stop').onclick = () => setPlacing('stop');
  $('mode-end').onclick = () => setPlacing('end');
  $('mode-car').onclick = () => setPlacing('car');
  $('route-clear').onclick = () => {
    state.wp = { start: null, stops: [], end: null };
    setPlacing(null);
    renderWaypoints();
    rebuild(false);
  };
  $('drive-route').onchange = () => {
    state.drive = $('drive-route').value;
    state.startNode = null;
    refreshDrive();
  };
  $('start-node').oninput = () => {
    state.startNode = Number($('start-node').value);
    showStartLabel();
    redraw();
  };
  $('start-reset').onclick = () => {
    const road = driveRoad();
    if (!road) return;
    state.startNode = road.spawnNode;
    $('start-node').value = road.spawnNode;
    showStartLabel();
    redraw();
  };
  $('drive').onclick = drive;
  $('mode-open').onclick = () => setPlacing('open');
  $('open-flip').onclick = () => {
    const p = state.open && state.open.pose;
    if (p) placeOpen(p.x, p.z, p.h + Math.PI);
  };
  $('open-clear').onclick = () => {
    if (!state.open) return;
    state.open.pose = null;
    showOpenLabel();
    redraw();
  };
  $('drive-open').onclick = driveOpen;
  $('draft-remove').onclick = () => {
    try {
      localStorage.removeItem(WORLD_DRAFT_KEY);
    } catch (_e) {
      /* no storage */
    }
    state.storedDraft = null;
    showDraftStatus();
  };
  const copy = (id) => () => navigator.clipboard && navigator.clipboard.writeText($(id).textContent);
  $('copy-cli').onclick = copy('cli');
  $('copy-pin').onclick = copy('pin');
}

initControls();
new ResizeObserver(resize).observe(canvas);
resize();
liveChannel();
showDraftStatus();
const wanted = new URLSearchParams(location.search).get('pack');
const first = wanted || packNames()[0];
if (first) {
  if (packNames().indexOf(first) >= 0) $('pack-select').value = first;
  else {
    $('pack-select').value = '';
    $('pack-other-row').style.display = '';
    $('pack-other').value = first;
  }
  loadPack(first);
} else {
  $('pack-select').value = '';
  $('pack-other-row').style.display = '';
}
