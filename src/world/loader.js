/**
 * Map world loader (worlds-plan.md WP15, §4.5).
 *
 * A map world runs on one pinned chain:
 *
 *   registry pin ─► maps/<mapId>/<ver>/corridor.json   SHA-256 of its LF text
 *                     ├─ route  ─► route.json           SHA-256 of its canonical JSON
 *                     └─ world  ─► worlds/<id>/<ver>/manifest.json
 *                                    (the pack id: SHA-256 of the canonical
 *                                    manifest, which pins every pack file)
 *
 * corridor.json holds what the engine road follows: the start pose, the steer
 * table, the lane and roadside runs, the edge under every node and the
 * junctions the road crosses. The loader fetches it with route.json, the
 * manifest and the pack's licence files, checks every link of the chain and
 * decodes the corridor into the tables the facade serves (WorldRoads.js).
 *
 * It fails closed: a missing file, a wrong hash, files that disagree or a
 * table the engine cannot run is an error { ok: false, code, file, message }.
 * The facade then keeps the engine from building any road and shows a
 * blocking overlay (ldShowOverlay); nothing falls back to another road.
 * Codes: fetch_failed, hash_mismatch, bad_json, bad_format,
 * unsupported_version, bad_chain, bad_content.
 *
 * The pack's data, network.json and areas.json (WP16), come in the same
 * fetch and are checked against the manifest verified here (pack.js
 * decodeWorldPack, which re-checks the pack id): the map scenery stands its
 * buildings and side streets from them. They fail closed like the rest.
 *
 * A draft route (`map:draft`, chain/draft.js) brings its route.json and
 * corridor.json in its pin (`pin.files`, from this browser's storage); they
 * are not fetched, and every check below still runs: the pin's hashes are the
 * draft's own, so what a draft cannot fake is the pack, which is fetched and
 * checked against the pack id the corridor names.
 *
 * Bundled into world.js in one scope with registry.js (checkSegments,
 * checkPose, WORLD_LIMITS, worldLaneWidth, expandWorldSegments) and the
 * world-plan modules; top-level names are prefixed LD_ / ld.
 */

import { pkSha256Hex, pkCanonicalJson } from '../../packages/world-plan/src/pack/hash.js';
import { decodeWorldPack } from '../../packages/world-plan/src/pack/pack.js';
import { createProjection } from '../../packages/world-plan/src/projection.js';
import { checkLaneSegments, compileStamps } from '../../packages/world-plan/src/stamps.js';
import { checkDecoSegments, compileDeco } from '../../packages/world-plan/src/deco.js';

const LD_CORRIDOR_FORMAT = 'prompt-drive/corridor';
const LD_ROUTE_FORMAT = 'prompt-drive/route';
const LD_PACK_FORMAT = 'prompt-drive/world';
const LD_FORMAT_VERSION = 1;

/** Pack files the loader checks besides the manifest (the licence travels with the data). */
const LD_PACK_FILES = ['LICENSE', 'NOTICE.md'];

/** The pack's data, for the map scenery (WP16): fetched last, checked after the chain. */
const LD_DATA_FILES = ['network.json', 'areas.json'];

/** decodeWorldPack codes as the loader reports them. */
const LD_PACK_CODES = { missing_file: 'fetch_failed', pinned_mismatch: 'hash_mismatch' };

/** Highest steer quantisation step a corridor may use (corridor/steer.js uses 1e4). */
const LD_MAX_QUANT = 1e6;

function ldFail(code, file, message) {
  return { ok: false, code: code, file: file, message: message };
}

/** SHA-256 of a text file: its LF-normalised text (worlds-plan.md O.2). */
function ldTextSha(text) {
  return pkSha256Hex(String(text).replace(/\r\n/g, '\n'));
}

/** SHA-256 of a JSON value's canonical form. */
function ldJsonSha(value) {
  return pkSha256Hex(pkCanonicalJson(value));
}

/** 'ingolstadt-01@2026.12' -> { id, version } */
function ldSplitName(name) {
  const at = String(name).indexOf('@');
  return { id: String(name).slice(0, at), version: String(name).slice(at + 1) };
}

/** Where the chain of map `name` lives, relative to the page. */
function ldUrls(name, pin, base) {
  const m = ldSplitName(name);
  const w = ldSplitName(pin.world);
  const mapDir = base + 'maps/' + m.id + '/' + m.version + '/';
  const worldDir = base + 'worlds/' + w.id + '/' + w.version + '/';
  const urls = {
    'corridor.json': mapDir + 'corridor.json',
    'route.json': mapDir + 'route.json',
    'manifest.json': worldDir + 'manifest.json',
  };
  for (const f of LD_PACK_FILES) urls[f] = worldDir + f;
  for (const f of LD_DATA_FILES) urls[f] = worldDir + f;
  return urls;
}

/**
 * Decode the pack's data against the manifest the chain check accepted
 * (texts holds every pack file). { ok: true, world } or a failure.
 */
function ldDecodePack(pin, texts, hashes) {
  const files = { 'manifest.json': texts['manifest.json'] };
  for (const f of LD_PACK_FILES.concat(LD_DATA_FILES)) files[f] = texts[f];
  const res = decodeWorldPack(files, { expect: pin.worldSha256, hashes: hashes || null });
  if (res.ok) return { ok: true, world: res.world };
  const file = res.file || 'manifest.json';
  return ldFail(LD_PACK_CODES[res.code] || res.code, file, res.message);
}

/**
 * SHA-256 of the pack files' text as decodeWorldPack hashes it first (a JSON
 * file less its final newline, another with LF line ends), by the browser's
 * own digest (WP26: about half a second less on a 10 x 10 km pack). Resolves
 * to { name: hex }, empty where the page has no crypto.subtle; never rejects.
 */
function ldPreHashes(texts) {
  const subtle = typeof crypto !== 'undefined' && crypto && crypto.subtle && typeof TextEncoder !== 'undefined' ? crypto.subtle : null;
  if (!subtle) return Promise.resolve({});
  const names = LD_PACK_FILES.concat(LD_DATA_FILES);
  const enc = new TextEncoder();
  const hex = (buf) => Array.from(new Uint8Array(buf), (b) => (b < 16 ? '0' : '') + b.toString(16)).join('');
  return Promise.all(
    names.map((f) => {
      const t = String(texts[f]);
      const body = LD_DATA_FILES.indexOf(f) >= 0 ? (t.endsWith('\n') ? t.slice(0, -1) : t) : t.replace(/\r\n/g, '\n');
      return Promise.resolve()
        .then(() => subtle.digest('SHA-256', enc.encode(body)))
        .then(hex)
        .catch(() => null);
    }),
  )
    .then((list) => {
      const out = {};
      names.forEach((f, i) => {
        if (typeof list[i] === 'string') out[f] = list[i];
      });
      return out;
    })
    .catch(() => ({}));
}

function ldParse(text, file) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    return ldFail('bad_json', file, file + ': ' + (e && e.message ? e.message : e));
  }
}

function ldIsInt(v) {
  return Number.isSafeInteger(v);
}

function ldStrOrNull(v) {
  return v === null || typeof v === 'string';
}

/**
 * Decode a verified corridor into the tables the facade serves. Returns
 * { ok: true, value } or a bad_content failure. Every table is checked the
 * way a test world's is, so a corridor can never feed the engine what a
 * hand-written table could not.
 */
function ldDecodeCorridor(c) {
  const bad = (message) => ldFail('bad_content', 'corridor.json', message);
  const st = c.steer;
  if (!st || typeof st.quant !== 'number' || !(st.quant > 0) || st.quant > LD_MAX_QUANT || !Array.isArray(st.runs)) {
    return bad('steer must be { quant, runs: [[count, quanta], ...] }');
  }
  const segments = [];
  for (let s = 0; s < st.runs.length; s++) {
    const run = st.runs[s];
    if (!Array.isArray(run) || run.length !== 2 || !ldIsInt(run[1])) return bad('steer run ' + s + ' must be [count, integer quanta]');
    // The same division as the corridor builder's march (q / STEER_QUANT).
    segments.push([run[0], run[1] / st.quant]);
  }
  const seg = checkSegments(segments);
  if (!seg.ok) return bad('steer: ' + seg.message);
  const table = expandWorldSegments(seg.value);
  if (c.nodes !== table.length) return bad('nodes is ' + c.nodes + ' but the steer table has ' + table.length);

  const lanes = checkLaneSegments(c.lanes);
  if (!lanes.ok) return bad('lanes: ' + lanes.message);
  const deco = checkDecoSegments(c.deco);
  if (!deco.ok) return bad('deco: ' + deco.message);
  const pose = checkPose(c.pose0);
  if (!pose.ok) return bad('pose0: ' + pose.message);

  for (const key of ['spawnNode', 'startNode', 'routeEndNode']) {
    if (!ldIsInt(c[key]) || c[key] < 0 || c[key] > WORLD_LIMITS.nodes) return bad(key + ' must be a node index');
  }
  if (c.startNode !== WORLD_LIMITS.straightStart || c.spawnNode >= c.startNode) {
    return bad('the road must start straight: startNode ' + WORLD_LIMITS.straightStart + ', spawnNode before it');
  }
  if (c.routeEndNode < c.startNode) return bad('routeEndNode is before startNode');

  let projection;
  try {
    projection = createProjection(c.origin);
  } catch (e) {
    return bad('origin: ' + (e && e.message ? e.message : e));
  }

  // Edges: the list in route order and, per node, the index of its edge.
  const ed = c.edges;
  if (!ed || !Array.isArray(ed.list) || !Array.isArray(ed.runs) || ed.list.length === 0) return bad('edges must be { list, runs }');
  const edges = [];
  for (let i = 0; i < ed.list.length; i++) {
    const e = ed.list[i];
    if (!Array.isArray(e) || e.length !== 5 || typeof e[0] !== 'string' || (e[1] !== 1 && e[1] !== -1) || !ldStrOrNull(e[2]) || !ldStrOrNull(e[3]) || !ldStrOrNull(e[4])) {
      return bad('edge ' + i + ' must be [id, dir ±1, name, ref, class]');
    }
    edges.push({ id: e[0], dir: e[1], name: e[2], ref: e[3], cls: e[4] });
  }
  let edgeNodes = 0;
  for (const run of ed.runs) {
    if (!Array.isArray(run) || run.length !== 2 || !ldIsInt(run[0]) || run[0] < 1 || !ldIsInt(run[1]) || run[1] < 0 || run[1] >= edges.length) {
      return bad('edge runs must be [count, index into edges.list]');
    }
    edgeNodes += run[0];
    if (edgeNodes > WORLD_LIMITS.nodes) return bad('edge runs cover too many nodes');
  }
  if (edgeNodes < c.routeEndNode) return bad('edge runs end at node ' + edgeNodes + ', before routeEndNode ' + c.routeEndNode);
  const edgeOf = new Int32Array(edgeNodes);
  let k = 0;
  for (const run of ed.runs) {
    for (let n = 0; n < run[0]; n++) edgeOf[k++] = run[1];
  }

  // Junctions the road crosses: [node, OSM node id], several per node possible.
  if (!Array.isArray(c.junctions)) return bad('junctions must be [[node, vertex], ...]');
  const junctionsAt = new Map();
  for (const j of c.junctions) {
    if (!Array.isArray(j) || j.length !== 2 || !ldIsInt(j[0]) || j[0] < 0 || j[0] >= edgeNodes || !ldIsInt(j[1])) {
      return bad('junctions must be [[node, vertex], ...] on the route');
    }
    if (!junctionsAt.has(j[0])) junctionsAt.set(j[0], []);
    junctionsAt.get(j[0]).push(j[1]);
  }

  const width = worldLaneWidth(WORLD_KIND_TERRAIN.map);
  return {
    ok: true,
    value: {
      segments: seg.value,
      table: table,
      lanes: lanes.value,
      stamps: compileStamps(lanes.value, width),
      deco: deco.value,
      decoCompiled: compileDeco(deco.value),
      pose0: pose.value,
      spawnNode: c.spawnNode,
      startNode: c.startNode,
      routeEndNode: c.routeEndNode,
      nodes: table.length,
      origin: { lat: c.origin.lat, lon: c.origin.lon },
      projection: projection,
      edges: edges,
      edgeOf: edgeOf,
      junctions: c.junctions.length,
      junctionsAt: junctionsAt,
      report: c.report && typeof c.report === 'object' ? JSON.parse(JSON.stringify(c.report)) : null,
    },
  };
}

/**
 * Check the fetched files of map `name` against its pin. `texts` maps file
 * names to their text. Returns { ok: true, map } or a failure.
 */
function ldVerifyChain(name, pin, texts) {
  const m = ldSplitName(name);
  const w = ldSplitName(pin.world);

  // 1. The corridor is the file this build pins.
  const corridorSha = ldTextSha(texts['corridor.json']);
  if (corridorSha !== pin.corridorSha256) {
    return ldFail('hash_mismatch', 'corridor.json', 'corridor.json is ' + corridorSha + '; this build pins ' + pin.corridorSha256);
  }
  const cp = ldParse(texts['corridor.json'], 'corridor.json');
  if (!cp.ok) return cp;
  const c = cp.value;
  if (!c || c.format !== LD_CORRIDOR_FORMAT) return ldFail('bad_format', 'corridor.json', 'corridor.json is not a ' + LD_CORRIDOR_FORMAT + ' file');
  if (c.format_version !== LD_FORMAT_VERSION) return ldFail('unsupported_version', 'corridor.json', 'corridor.json format_version ' + c.format_version + ' (this build reads ' + LD_FORMAT_VERSION + ')');
  if (!c.map || c.map.id !== m.id || c.map.version !== m.version) return ldFail('bad_chain', 'corridor.json', 'corridor.json is map ' + (c.map ? c.map.id + '@' + c.map.version : '?') + ', not ' + name);
  if (!c.world || c.world.id !== w.id || c.world.version !== w.version || c.world.sha256 !== pin.worldSha256) {
    return ldFail('bad_chain', 'corridor.json', 'corridor.json pins world ' + (c.world ? c.world.id + '@' + c.world.version + ' ' + c.world.sha256 : '?') + '; this build pins ' + pin.world + ' ' + pin.worldSha256);
  }
  if (c.route !== pin.routeSha256) return ldFail('bad_chain', 'corridor.json', 'corridor.json pins route ' + c.route + '; this build pins ' + pin.routeSha256);
  if (c.hand !== pin.hand) return ldFail('bad_chain', 'corridor.json', 'corridor.json drives on the ' + c.hand + '; this build pins ' + pin.hand + '-hand traffic');

  // 2. The route is the one the corridor was built from.
  const rp = ldParse(texts['route.json'], 'route.json');
  if (!rp.ok) return rp;
  const r = rp.value;
  const routeSha = ldJsonSha(r);
  if (routeSha !== c.route) return ldFail('hash_mismatch', 'route.json', 'route.json is ' + routeSha + '; corridor.json pins ' + c.route);
  if (!r || r.format !== LD_ROUTE_FORMAT || r.format_version !== LD_FORMAT_VERSION) return ldFail('bad_format', 'route.json', 'route.json is not a ' + LD_ROUTE_FORMAT + ' v' + LD_FORMAT_VERSION + ' file');
  if (!r.world || r.world.sha256 !== c.world.sha256) return ldFail('bad_chain', 'route.json', 'route.json was built on another world pack than corridor.json');

  // 3. The pack is the one both were built on; its licence files are its own.
  const mp = ldParse(texts['manifest.json'], 'manifest.json');
  if (!mp.ok) return mp;
  const man = mp.value;
  const packSha = ldJsonSha(man);
  if (packSha !== pin.worldSha256) return ldFail('hash_mismatch', 'manifest.json', 'the world pack is ' + packSha + '; this build pins ' + pin.worldSha256);
  if (!man || man.format !== LD_PACK_FORMAT || man.format_version !== LD_FORMAT_VERSION) return ldFail('bad_format', 'manifest.json', 'manifest.json is not a ' + LD_PACK_FORMAT + ' v' + LD_FORMAT_VERSION + ' manifest');
  if (man.id !== w.id || man.version !== w.version) return ldFail('bad_chain', 'manifest.json', 'manifest.json is world ' + man.id + '@' + man.version + ', not ' + pin.world);
  const files = man.files && typeof man.files === 'object' ? man.files : {};
  for (const f of LD_PACK_FILES) {
    if (!files[f] || typeof files[f].sha256 !== 'string') return ldFail('bad_format', 'manifest.json', 'manifest.json does not list ' + f);
    const sha = ldTextSha(texts[f]);
    if (sha !== files[f].sha256) return ldFail('hash_mismatch', f, f + ' is ' + sha + '; manifest.json pins ' + files[f].sha256);
  }
  const o = man.projection && man.projection.origin;
  if (!o || !c.origin || o.lat !== c.origin.lat || o.lon !== c.origin.lon) {
    return ldFail('bad_chain', 'corridor.json', 'corridor.json and manifest.json name different projection origins');
  }

  // 4. Tables the engine can run.
  const dec = ldDecodeCorridor(c);
  if (!dec.ok) return dec;

  // 5. The pack's data (WP16): network and areas as the manifest pins them.
  const pack = ldDecodePack(pin, texts);
  if (!pack.ok) return pack;
  const lic = man.licence && typeof man.licence === 'object' ? man.licence : {};
  return {
    ok: true,
    map: Object.assign(dec.value, {
      name: name,
      draft: !!pin.draft,
      hand: c.hand,
      world: { id: w.id, version: w.version, sha256: packSha },
      route: routeSha,
      corridor: corridorSha,
      licence: { id: typeof lic.id === 'string' ? lic.id : null, attribution: typeof lic.attribution === 'string' ? lic.attribution : null },
      osmBase: man.source && typeof man.source.osmBase === 'string' ? man.source.osmBase : null,
      pack: { network: pack.world.network, areas: pack.world.areas },
    }),
  };
}

/**
 * Fetch and check the chain of map `name` (pinned by `pin`). Resolves to
 * { ok: true, map } or { ok: false, code, file, message }; never rejects.
 * opts.fetch replaces window.fetch (tests), opts.base the URL prefix.
 */
function loadMapWorld(name, pin, opts) {
  const o = opts || {};
  const fetchFn = o.fetch || (typeof fetch === 'function' ? fetch : null);
  const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  const elapsed = () => Math.round(((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0) * 10) / 10;
  if (!fetchFn) return Promise.resolve(ldFail('fetch_failed', 'corridor.json', 'this page cannot fetch files'));
  const urls = ldUrls(name, pin, o.base == null ? './' : String(o.base));
  const names = Object.keys(urls);
  const fetchOne = (f) =>
    Promise.resolve()
      .then(() => fetchFn(urls[f]))
      .then((res) => {
        if (!res || !res.ok) return ldFail('fetch_failed', f, urls[f] + ': HTTP ' + (res ? res.status : '?'));
        return res.text().then((text) => ({ ok: true, text: text }));
      })
      .catch((e) => ldFail('fetch_failed', f, urls[f] + ': ' + (e && e.message ? e.message : e)));
  // A draft's chain files travel in its pin.
  const own = pin.files && typeof pin.files === 'object' ? pin.files : {};
  const one = (f) => (typeof own[f] === 'string' ? Promise.resolve({ ok: true, text: own[f] }) : fetchOne(f));
  return Promise.all(names.map(one)).then((got) => {
    const texts = {};
    for (let i = 0; i < names.length; i++) {
      // Report the first missing file in chain order.
      if (!got[i].ok) return Object.assign(got[i], { ms: elapsed() });
      texts[names[i]] = got[i].text;
    }
    let res;
    try {
      res = ldVerifyChain(name, pin, texts);
    } catch (e) {
      res = ldFail('bad_content', 'corridor.json', 'unreadable chain: ' + (e && e.message ? e.message : e));
    }
    if (res.ok) res.map.ms = elapsed();
    else res.ms = elapsed();
    return res;
  });
}

/**
 * Fetch and check the pack of open world `name` (WP20): no chain, the pack
 * alone, pinned by `pin.worldSha256` (the SHA-256 of its canonical manifest)
 * with its licence files and data as the manifest pins them. Resolves to
 * { ok: true, open: { name, world, licence, osmBase, ms } } or
 * { ok: false, code, file, message, ms }; never rejects. opts as loadMapWorld.
 */
function loadOpenWorld(name, pin, opts) {
  const o = opts || {};
  const fetchFn = o.fetch || (typeof fetch === 'function' ? fetch : null);
  const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  const elapsed = () => Math.round(((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0) * 10) / 10;
  if (!fetchFn) return Promise.resolve(Object.assign(ldFail('fetch_failed', 'manifest.json', 'this page cannot fetch files'), { ms: 0 }));
  const w = ldSplitName(pin.world);
  const dir = (o.base == null ? './' : String(o.base)) + 'worlds/' + w.id + '/' + w.version + '/';
  const names = ['manifest.json'].concat(LD_PACK_FILES, LD_DATA_FILES);
  const fetchOne = (f) =>
    Promise.resolve()
      .then(() => fetchFn(dir + f))
      .then((res) => {
        if (!res || !res.ok) return ldFail('fetch_failed', f, dir + f + ': HTTP ' + (res ? res.status : '?'));
        return res.text().then((text) => ({ ok: true, text: text }));
      })
      .catch((e) => ldFail('fetch_failed', f, dir + f + ': ' + (e && e.message ? e.message : e)));
  return Promise.all(names.map(fetchOne)).then((got) => {
    const texts = {};
    for (let i = 0; i < names.length; i++) {
      if (!got[i].ok) return Object.assign(got[i], { ms: elapsed() });
      texts[names[i]] = got[i].text;
    }
    return ldPreHashes(texts).then((hashes) => ldOpenChecked(name, pin, w, texts, hashes, elapsed));
  });
}

/** loadOpenWorld's checks once the files are in: the pinned manifest, then the pack. */
function ldOpenChecked(name, pin, w, texts, hashes, elapsed) {
  let res;
  try {
    const mp = ldParse(texts['manifest.json'], 'manifest.json');
    if (!mp.ok) return Object.assign(mp, { ms: elapsed() });
    const man = mp.value;
    const packSha = ldJsonSha(man);
    if (packSha !== pin.worldSha256) return Object.assign(ldFail('hash_mismatch', 'manifest.json', 'the world pack is ' + packSha + '; this build pins ' + pin.worldSha256), { ms: elapsed() });
    if (!man || man.id !== w.id || man.version !== w.version) return Object.assign(ldFail('bad_chain', 'manifest.json', 'manifest.json is world ' + (man ? man.id + '@' + man.version : '?') + ', not ' + pin.world), { ms: elapsed() });
    res = ldDecodePack(pin, texts, hashes);
    if (res.ok) {
      const lic = man.licence && typeof man.licence === 'object' ? man.licence : {};
      res = {
        ok: true,
        open: {
          name: name,
          world: res.world,
          sha256: packSha,
          licence: { id: typeof lic.id === 'string' ? lic.id : null, attribution: typeof lic.attribution === 'string' ? lic.attribution : null },
          osmBase: man.source && typeof man.source.osmBase === 'string' ? man.source.osmBase : null,
        },
      };
    }
  } catch (e) {
    res = ldFail('bad_content', 'manifest.json', 'unreadable pack: ' + (e && e.message ? e.message : e));
  }
  if (res.ok) res.open.ms = elapsed();
  else res.ms = elapsed();
  return res;
}

// --- Page furniture: the fail-closed overlay and the map-data credit --------

const LD_OVERLAY_ID = 'pd-world-load-error';
const LD_CREDIT_ID = 'pd-world-credit';

function ldEl(tag, style, text) {
  const n = document.createElement(tag);
  if (style) n.style.cssText = style;
  if (text != null) n.textContent = text;
  return n;
}

/**
 * Cover the page with a blocking notice: the map or open world did not load
 * and the engine will not build a road. `info` = { spec, code, file, message };
 * `actions` = { retry(), rural() }. Returns the element, or null without a
 * document.
 */
function ldShowOverlay(info, actions) {
  if (typeof document === 'undefined' || !document.body) return null;
  const old = document.getElementById(LD_OVERLAY_ID);
  if (old) old.remove();
  const root = ldEl('div', 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;' +
    'background:rgba(16,18,22,0.94);color:#f2f2f2;font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:16px;box-sizing:border-box');
  root.id = LD_OVERLAY_ID;
  root.setAttribute('role', 'alertdialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', LD_OVERLAY_ID + '-title');
  const box = ldEl('div', 'max-width:560px;width:100%;background:#22262d;border:1px solid #3a404a;border-radius:10px;padding:22px 24px;box-shadow:0 10px 40px rgba(0,0,0,0.5)');
  const open = /^open:/.test(String(info.spec));
  const title = ldEl('div', 'font-size:19px;font-weight:600;margin-bottom:8px', open ? 'This open world could not be loaded' : 'This map world could not be loaded');
  title.id = LD_OVERLAY_ID + '-title';
  const what = ldEl('div', 'margin-bottom:12px;color:#c9ced6', open
    ? 'Prompt Drive drives an open world only on the exact pack this build pins, so it stopped before building any street.'
    : 'Prompt Drive drives a map world only on the exact files this build pins, so it stopped before building any road.');
  const spec = ldEl('div', 'font:13px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;background:#16191e;border-radius:6px;padding:10px 12px;margin-bottom:16px;white-space:pre-wrap;word-break:break-word');
  spec.textContent = info.spec + '\n' + info.code + (info.file ? ' (' + info.file + ')' : '') + ': ' + info.message;
  const btns = ldEl('div', 'display:flex;gap:10px;flex-wrap:wrap');
  const btn = (text, primary, fn) => {
    const b = ldEl('button', 'font:inherit;padding:8px 14px;border-radius:6px;cursor:pointer;border:1px solid ' + (primary ? '#5b8def' : '#4a505b') + ';background:' + (primary ? '#3d6fd6' : '#2c313a') + ';color:#fff', text);
    b.type = 'button';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      b.disabled = true;
      fn();
    });
    return b;
  };
  btns.append(btn('Drive the rural road instead', true, actions.rural), btn('Try again', false, actions.retry));
  box.append(title, what, spec, btns);
  root.appendChild(box);
  // Keys and clicks stay here: the game must not start behind the notice.
  for (const type of ['keydown', 'keyup', 'keypress', 'mousedown', 'pointerdown', 'wheel']) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  document.body.appendChild(root);
  return root;
}

/**
 * Map-data credit in a corner while a map world runs (worlds-plan.md Q.7):
 * the splash credits the data, but it is hidden while driving. Top left: the
 * bottom corners hold the menu bars and the odometer and speedometer. It
 * lives in the engine's render panel (`#game-main`, a stacking context at
 * z-index 8) above the canvas and below the HUD bars (z-index 100) and the
 * pause and update screens; until that panel exists it waits in the body
 * just above it, and ldPlaceCredit() moves it in.
 */
function ldPlaceCredit() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(LD_CREDIT_ID);
  if (!el) return;
  const panel = document.getElementById('game-main');
  const parent = panel || document.body;
  if (!parent) return;
  el.style.zIndex = panel ? '50' : '9';
  if (el.parentElement !== parent) parent.appendChild(el);
}

function ldShowCredit(licence, draft) {
  if (typeof document === 'undefined' || !document.body || document.getElementById(LD_CREDIT_ID)) return null;
  const lic = licence || {};
  const osm = lic.id === 'ODbL-1.0' && /OpenStreetMap/.test(String(lic.attribution || ''));
  const root = ldEl('div', 'position:absolute;left:6px;top:4px;font:11px/1.3 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;' +
    'color:rgba(255,255,255,0.82);text-shadow:0 0 3px rgba(0,0,0,0.9);pointer-events:none;user-select:none');
  root.id = LD_CREDIT_ID;
  // A draft route is marked wherever the map credit shows.
  if (draft) {
    const tag = ldEl('span', 'display:inline-block;margin-right:6px;padding:0 4px;border-radius:3px;background:rgba(200,120,0,0.85);color:#fff;text-shadow:none;font-weight:600', 'DRAFT ROUTE, NOT PINNED');
    root.append(tag);
  }
  if (osm) {
    root.append('Map data © ');
    const a = ldEl('a', 'color:inherit;pointer-events:auto', 'OpenStreetMap contributors');
    a.href = 'https://www.openstreetmap.org/copyright';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    root.append(a, ' (ODbL)');
  } else {
    root.append('Map data: ' + (lic.attribution || 'see the world pack licence') + (lic.id ? ' (' + lic.id + ')' : ''));
  }
  document.body.appendChild(root);
  ldPlaceCredit();
  return root;
}
