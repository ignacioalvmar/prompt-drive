/**
 * Draft routes: an unpinned map chain kept in the browser (world-viewer.html).
 *
 * The world viewer routes through a world pack in the page, with the same
 * router and corridor builder as `world:route` (chain/chain.js), and stores
 * the resulting route.json and corridor.json texts as one draft under
 * localStorage key WORLD_DRAFT_KEY. The game drives it with `?map=draft`
 * (world `map:draft`): the loader takes the two chain files from the draft
 * instead of fetching them, and still fetches the pack and checks every link,
 * the pack's own hashes included. A draft is not pinned by this build
 * (WORLD_MAPS), so it is a development tool: content sessions refuse it and
 * the page marks it. Committing it means running `world:route` and pinning the
 * result like any other map.
 *
 * Stored text (JSON):
 *   { format: WORLD_DRAFT_FORMAT, format_version: 1, created, label,
 *     files: { 'route.json': <text>, 'corridor.json': <text> } }
 *
 * Plain ES module, no I/O. Bundled into world.js in one scope with
 * src/world/ and the other world-plan modules: top-level names are
 * WORLD_DRAFT_* / *WorldDraft, internals DR_ / dr.
 */
import { pkSha256Hex, pkCanonicalJson } from '../pack/hash.js';

export const WORLD_DRAFT_FORMAT = 'prompt-drive/world-draft';
export const WORLD_DRAFT_FORMAT_VERSION = 1;

/** localStorage key of the one draft a browser keeps. */
export const WORLD_DRAFT_KEY = 'pd-world-draft';

/** Largest draft text accepted (a 30 km route is about 0.1 MB). */
export const WORLD_DRAFT_MAX_BYTES = 2 * 1024 * 1024;

const DR_SHA_RE = /^[0-9a-f]{64}$/;
const DR_MAP_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const DR_VERSION_RE = /^\d{4}\.\d{2}(\.\d+)?$/;

function drFail(code, message) {
  return { ok: false, code: code, message: message };
}

function drParse(text, what) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    return drFail('bad_draft', what + ' is not JSON (' + (e && e.message ? e.message : e) + ')');
  }
}

/**
 * Draft text of a built chain. `input` = `{ files: { 'route.json',
 * 'corridor.json' }, label?, created? }` (files as buildMapChain returns them).
 */
export function encodeWorldDraft(input) {
  const inp = input || {};
  const files = inp.files || {};
  return JSON.stringify({
    format: WORLD_DRAFT_FORMAT,
    format_version: WORLD_DRAFT_FORMAT_VERSION,
    created: typeof inp.created === 'string' ? inp.created : null,
    label: typeof inp.label === 'string' ? inp.label : null,
    files: { 'route.json': String(files['route.json']), 'corridor.json': String(files['corridor.json']) },
  });
}

/**
 * Read a draft text. Returns `{ ok: true, value }` or `{ ok: false, code:
 * 'bad_draft' | 'unsupported_version', message }`. `value` = `{ label,
 * created, map: '<id>@<ver>', world: '<id>@<ver>', worldSha256, hand,
 * routeSha256, corridorSha256, length, waypoints, files }`: what the loader
 * needs to check and drive the chain as it would a pinned one. The links
 * between the files (route hash, pack hash, origin) are left to the loader,
 * which checks them for every map.
 */
export function decodeWorldDraft(text) {
  if (typeof text !== 'string' || !text) return drFail('bad_draft', 'no draft');
  if (text.length > WORLD_DRAFT_MAX_BYTES) return drFail('bad_draft', 'the draft is larger than ' + WORLD_DRAFT_MAX_BYTES + ' bytes');
  const p = drParse(text, 'the draft');
  if (!p.ok) return p;
  const d = p.value;
  if (!d || typeof d !== 'object' || d.format !== WORLD_DRAFT_FORMAT) return drFail('bad_draft', 'not a ' + WORLD_DRAFT_FORMAT + ' text');
  if (d.format_version !== WORLD_DRAFT_FORMAT_VERSION) {
    return drFail('unsupported_version', 'draft format_version ' + d.format_version + ' (this build reads ' + WORLD_DRAFT_FORMAT_VERSION + ')');
  }
  const files = d.files && typeof d.files === 'object' ? d.files : {};
  const routeText = files['route.json'];
  const corridorText = files['corridor.json'];
  if (typeof routeText !== 'string' || typeof corridorText !== 'string') return drFail('bad_draft', 'the draft holds no route.json and corridor.json');
  const cp = drParse(corridorText, 'corridor.json');
  if (!cp.ok) return cp;
  const rp = drParse(routeText, 'route.json');
  if (!rp.ok) return rp;
  const c = cp.value || {};
  const r = rp.value || {};
  if (c.format !== 'prompt-drive/corridor') return drFail('bad_draft', 'corridor.json is not a prompt-drive/corridor file');
  if (r.format !== 'prompt-drive/route') return drFail('bad_draft', 'route.json is not a prompt-drive/route file');
  const map = c.map || {};
  const world = c.world || {};
  if (!DR_MAP_RE.test(String(map.id)) || !DR_VERSION_RE.test(String(map.version))) return drFail('bad_draft', 'corridor.json names no map <id>@<version>');
  if (!DR_MAP_RE.test(String(world.id)) || !DR_VERSION_RE.test(String(world.version)) || !DR_SHA_RE.test(String(world.sha256))) {
    return drFail('bad_draft', 'corridor.json names no world pack <id>@<version> and its SHA-256');
  }
  if (c.hand !== 'left' && c.hand !== 'right') return drFail('bad_draft', 'corridor.json names no traffic hand');
  if (!DR_SHA_RE.test(String(c.route))) return drFail('bad_draft', 'corridor.json names no route hash');
  const route = r.route || {};
  const request = r.request || {};
  return {
    ok: true,
    value: {
      label: typeof d.label === 'string' ? d.label : null,
      created: typeof d.created === 'string' ? d.created : null,
      map: map.id + '@' + map.version,
      world: world.id + '@' + world.version,
      worldSha256: world.sha256,
      hand: c.hand,
      routeSha256: c.route,
      corridorSha256: pkSha256Hex(corridorText.replace(/\r\n/g, '\n')),
      length: typeof route.length === 'number' ? route.length : null,
      waypoints: Array.isArray(request.waypoints) ? request.waypoints.length : null,
      files: { 'route.json': routeText, 'corridor.json': corridorText },
    },
  };
}

/** SHA-256 of a route.json text as a corridor pins it (canonical JSON). */
export function worldDraftRouteSha(routeText) {
  return pkSha256Hex(pkCanonicalJson(JSON.parse(routeText)));
}
