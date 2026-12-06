// Draft routes (chain/draft.js): the text the world viewer stores and the game
// drives as map:draft. A draft round-trips, names its chain by its own hashes,
// and anything that is not a draft of this format is refused.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  WORLD_DRAFT_FORMAT, WORLD_DRAFT_FORMAT_VERSION, WORLD_DRAFT_KEY, WORLD_DRAFT_MAX_BYTES,
  encodeWorldDraft, decodeWorldDraft, worldDraftRouteSha,
} from '../src/chain/draft.js';
import { pkSha256Hex } from '../src/pack/hash.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const MAP_DIR = path.join(ROOT, 'maps/ingolstadt-01/2026.12');
const ROUTE_TEXT = fs.readFileSync(path.join(MAP_DIR, 'route.json'), 'utf8');
const CORRIDOR_TEXT = fs.readFileSync(path.join(MAP_DIR, 'corridor.json'), 'utf8');
const FILES = { 'route.json': ROUTE_TEXT, 'corridor.json': CORRIDOR_TEXT };

test('a draft round-trips and names its chain by its own hashes', () => {
  const text = encodeWorldDraft({ files: FILES, label: 'Ring road', created: '2026-12-04T12:00:00.000Z' });
  const obj = JSON.parse(text);
  assert.equal(obj.format, WORLD_DRAFT_FORMAT);
  assert.equal(obj.format_version, WORLD_DRAFT_FORMAT_VERSION);
  assert.equal(WORLD_DRAFT_KEY, 'pd-world-draft');
  const res = decodeWorldDraft(text);
  assert.equal(res.ok, true, res.message);
  const d = res.value;
  const corridor = JSON.parse(CORRIDOR_TEXT);
  assert.equal(d.label, 'Ring road');
  assert.equal(d.created, '2026-12-04T12:00:00.000Z');
  assert.equal(d.map, 'ingolstadt-01@2026.12');
  assert.equal(d.world, 'ingolstadt-01@2026.12');
  assert.equal(d.worldSha256, corridor.world.sha256);
  assert.equal(d.hand, 'right');
  assert.equal(d.routeSha256, corridor.route, 'the route hash the corridor pins');
  assert.equal(d.routeSha256, worldDraftRouteSha(ROUTE_TEXT), 'which is the route text\'s');
  assert.equal(d.corridorSha256, pkSha256Hex(CORRIDOR_TEXT), 'the corridor by its LF text, as the loader hashes it');
  assert.equal(d.length, JSON.parse(ROUTE_TEXT).route.length);
  assert.equal(d.waypoints, 3);
  assert.deepEqual(d.files, FILES, 'the files travel unchanged');
  // CRLF does not change the corridor's identity.
  const crlf = decodeWorldDraft(encodeWorldDraft({ files: { 'route.json': ROUTE_TEXT, 'corridor.json': CORRIDOR_TEXT.replace(/\n/g, '\r\n') } }));
  assert.equal(crlf.value.corridorSha256, d.corridorSha256);
  assert.equal(decodeWorldDraft(encodeWorldDraft({ files: FILES })).value.label, null);
});

test('anything else is refused, with a reason', () => {
  const good = JSON.parse(encodeWorldDraft({ files: FILES }));
  const variant = (fn) => {
    const o = JSON.parse(JSON.stringify(good));
    fn(o);
    return decodeWorldDraft(JSON.stringify(o));
  };
  const corridor = (fn) => variant((o) => {
    const c = JSON.parse(o.files['corridor.json']);
    fn(c);
    o.files['corridor.json'] = JSON.stringify(c);
  });
  const cases = [
    ['empty', decodeWorldDraft(''), 'bad_draft'],
    ['not text', decodeWorldDraft(null), 'bad_draft'],
    ['not JSON', decodeWorldDraft('{'), 'bad_draft'],
    ['too large', decodeWorldDraft(' '.repeat(WORLD_DRAFT_MAX_BYTES + 1)), 'bad_draft'],
    ['another format', variant((o) => (o.format = 'prompt-drive/world')), 'bad_draft'],
    ['a later version', variant((o) => (o.format_version = 2)), 'unsupported_version'],
    ['no corridor', variant((o) => delete o.files['corridor.json']), 'bad_draft'],
    ['no route', variant((o) => (o.files['route.json'] = 7)), 'bad_draft'],
    ['corridor not JSON', variant((o) => (o.files['corridor.json'] = 'nope')), 'bad_draft'],
    ['route not a route', variant((o) => (o.files['route.json'] = '{"format":"x"}')), 'bad_draft'],
    ['corridor not a corridor', corridor((c) => (c.format = 'prompt-drive/route')), 'bad_draft'],
    ['no map name', corridor((c) => (c.map = { id: 'Bad Id', version: '2026.12' })), 'bad_draft'],
    ['no world hash', corridor((c) => (c.world.sha256 = 'abc')), 'bad_draft'],
    ['no hand', corridor((c) => (c.hand = 'middle')), 'bad_draft'],
    ['no route hash', corridor((c) => (c.route = null)), 'bad_draft'],
  ];
  for (const [name, res, code] of cases) {
    assert.equal(res.ok, false, name);
    assert.equal(res.code, code, name + ': ' + res.message);
    assert.equal(typeof res.message, 'string', name);
  }
});
