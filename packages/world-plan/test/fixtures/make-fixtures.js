// Synthetic OSM fixtures for the importer tests (worlds-plan.md WP12).
//
// Each fixture is a small Overpass JSON response in the shape osm/query.js
// asks for (road ways `out body`, their nodes, restriction relations, areas
// with `out geom`), written by hand here in local metres and converted to
// WGS84 at FIXTURE_ORIGIN. None of it is OpenStreetMap data.
//
//   node test/fixtures/make-fixtures.js      rewrite the *.osm.json files
//
// test/osm.test.js checks that the committed files match this script.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProjection } from '../../src/projection.js';

/** Projection origin of every fixture (a point in Ingolstadt; the data is made up). */
export const FIXTURE_ORIGIN = Object.freeze({ lat: 48.7651, lon: 11.4237 });

const proj = createProjection(FIXTURE_ORIGIN);
const r7 = (v) => Math.round(v * 1e7) / 1e7;

// A fixture under construction. Positions are (east, north) in metres.
function fixture() {
  const at = new Map();
  const nodeTags = new Map();
  const used = new Set();
  const ways = [];
  const rels = [];
  const ll = (id) => {
    const p = at.get(id);
    if (!p) throw new Error('fixture: unknown node ' + id);
    const g = proj.toWgs84(p[0], -p[1]);
    return { lat: r7(g.lat), lon: r7(g.lon) };
  };
  const geom = (ids) => ids.map(ll);
  const lines = new Map();
  return {
    /** A node at (east, north) metres, with optional tags. */
    pt(id, e, n, tags) {
      at.set(id, [e, n]);
      if (tags) nodeTags.set(id, tags);
    },
    /** A road way (`out body`: node ids; its nodes are output too). */
    road(id, nodes, tags) {
      for (const n of nodes) used.add(n);
      ways.push({ type: 'way', id, nodes, tags });
    },
    /** An area way (`out geom`: node ids and inline geometry). */
    area(id, nodes, tags) {
      ways.push({ type: 'way', id, nodes, geometry: geom(nodes), tags });
    },
    /** An untagged member way of a multipolygon (only its geometry is output). */
    line(id, nodes) {
      lines.set(id, nodes);
    },
    /** A multipolygon relation: members [[wayId, role], ...] with inline geometry. */
    multi(id, members, tags) {
      rels.push({
        type: 'relation',
        id,
        members: members.map(([ref, role]) => ({ type: 'way', ref, role, geometry: geom(lines.get(ref)) })),
        tags: Object.assign({ type: 'multipolygon' }, tags),
      });
    },
    /** A turn restriction from way `from` via node `via` to way `to`. */
    restriction(id, kind, from, via, to) {
      rels.push({
        type: 'relation',
        id,
        members: [
          { type: 'way', ref: from, role: 'from' },
          { type: 'node', ref: via, role: 'via' },
          { type: 'way', ref: to, role: 'to' },
        ],
        tags: { type: 'restriction', restriction: kind },
      });
    },
    done() {
      const nodes = Array.from(used)
        .sort((a, b) => a - b)
        .map((id) => Object.assign({ type: 'node', id }, ll(id), nodeTags.has(id) ? { tags: nodeTags.get(id) } : {}));
      return {
        version: 0.6,
        generator: 'prompt-drive world-plan test fixture',
        osm3s: {
          timestamp_osm_base: '2026-01-01T00:00:00Z',
          copyright: 'Synthetic test data for Prompt Drive. Not OpenStreetMap data.',
        },
        elements: nodes.concat(ways, rels),
      };
    },
  };
}

// Points on a circle (east, north) at `count` equal steps from angle 0, counter-clockwise.
function ring(f, firstId, count, r, cx = 0, cn = 0) {
  const ids = [];
  for (let k = 0; k < count; k++) {
    const a = (2 * Math.PI * k) / count;
    f.pt(firstId + k, cx + r * Math.cos(a), cn + r * Math.sin(a));
    ids.push(firstId + k);
  }
  return ids;
}

const BUILDERS = {
  // A primary road with a residential street joining it from the south.
  't-junction'(f) {
    f.pt(1, -100, 0);
    f.pt(2, 0, 0);
    f.pt(3, 100, 0);
    f.pt(4, 0, -30);
    f.pt(5, 0, -60);
    f.road(101, [1, 2, 3], { highway: 'primary', lanes: '2', maxspeed: '50', name: 'Hauptstraße' });
    f.road(102, [2, 4, 5], { highway: 'residential' });
  },

  // A signalled crossroads. 201 + 202 meet at node 11, which is the via node of
  // a restriction (kept); 203 + 206 meet at 14 with equal tags (merged); 204 +
  // 205 meet at 22 with different limits (kept).
  'four-way'(f) {
    f.pt(10, -200, 0);
    f.pt(11, -100, 0);
    f.pt(12, 0, 0, { highway: 'traffic_signals' });
    f.pt(13, 100, 0);
    f.pt(14, 0, -100);
    f.pt(17, 0, -200);
    f.pt(22, 0, 100);
    f.pt(23, 0, 200);
    const ow = { highway: 'secondary', name: 'Ost-West-Straße' };
    f.road(201, [10, 11], ow);
    f.road(202, [11, 12, 13], ow);
    f.road(203, [12, 14], { highway: 'tertiary' });
    f.road(204, [12, 22], { highway: 'tertiary' });
    f.road(205, [22, 23], { highway: 'tertiary', maxspeed: '30' });
    f.road(206, [14, 17], { highway: 'tertiary' });
    f.restriction(2001, 'no_left_turn', 204, 12, 202);
    f.restriction(2002, 'only_straight_on', 201, 11, 202);
  },

  // A 12 m roundabout (collapses to one vertex) with four approaches; the
  // south approach passes a mini roundabout (never merged away).
  'roundabout-small'(f) {
    const r = ring(f, 31, 8, 12);
    f.road(301, r.concat([r[0]]), { highway: 'secondary', junction: 'roundabout' });
    f.pt(39, -100, 0);
    f.pt(41, 100, 0);
    f.pt(42, 0, 100);
    f.pt(43, 0, -100);
    f.pt(44, 0, -200, { highway: 'mini_roundabout' });
    f.pt(45, 0, -300);
    const res = { highway: 'residential' };
    f.road(302, [39, r[4]], res);
    f.road(303, [r[0], 41], res);
    f.road(304, [r[2], 42], res);
    f.road(305, [r[6], 43], res);
    f.road(306, [43, 44], res);
    f.road(307, [44, 45], res);
  },

  // A 40 m roundabout drawn as two ways (kept as one-way ring edges) with three approaches.
  'roundabout-large'(f) {
    const r = ring(f, 51, 16, 40);
    const tags = { highway: 'secondary', junction: 'roundabout' };
    f.road(401, r.slice(0, 9), tags);
    f.road(402, r.slice(8).concat([r[0]]), tags);
    const out = (id, k) => {
      const a = (2 * Math.PI * k) / 16;
      f.pt(id, 140 * Math.cos(a), 140 * Math.sin(a));
    };
    out(67, 2);
    out(68, 6);
    out(69, 12);
    const ter = { highway: 'tertiary' };
    f.road(403, [67, r[2]], ter);
    f.road(404, [r[6], 68], ter);
    f.road(405, [r[12], 69], ter);
  },

  // A dual carriageway: one-way 501 eastbound (south side) and 502 westbound,
  // a two-way street across both and a one-way street leaving 501.
  'oneway-pair'(f) {
    f.pt(70, -150, -6);
    f.pt(71, 0, -6);
    f.pt(80, 100, -6);
    f.pt(72, 150, -6);
    f.pt(73, 150, 6);
    f.pt(74, 0, 6);
    f.pt(75, -150, 6);
    f.pt(76, 0, -100);
    f.pt(77, 0, 100);
    f.pt(78, 100, -100);
    f.road(501, [70, 71, 80, 72], { highway: 'primary', oneway: 'yes', lanes: '2' });
    f.road(502, [73, 74, 75], { highway: 'primary', oneway: 'yes', lanes: '2' });
    f.road(503, [76, 71, 74, 77], { highway: 'residential' });
    f.road(504, [80, 78], { highway: 'residential', oneway: 'yes' });
  },

  // Lane tags: 601 and 602 are the same road drawn towards each other
  // (lanes:forward / backward swap, so they merge); 603 total lanes only; 604
  // too many lanes (clamped); 605, 606 carriageway widths (606 clamped).
  'asymmetric-lanes'(f) {
    f.pt(81, -200, 0);
    f.pt(82, 0, 0);
    f.pt(83, 200, 0);
    f.road(601, [81, 82], { highway: 'secondary', lanes: '3', 'lanes:forward': '2', 'lanes:backward': '1', width: '9.6' });
    f.road(602, [83, 82], { highway: 'secondary', lanes: '3', 'lanes:forward': '1', 'lanes:backward': '2', width: '9.6' });
    f.pt(84, -200, -50);
    f.pt(85, 200, -50);
    f.road(603, [84, 85], { highway: 'secondary', lanes: '3' });
    f.pt(86, -200, -100);
    f.pt(87, 200, -100);
    f.road(604, [86, 87], { highway: 'secondary', 'lanes:forward': '6' });
    f.pt(88, -200, -150);
    f.pt(89, 200, -150);
    f.road(605, [88, 89], { highway: 'residential', width: '5' });
    f.pt(90, -200, -200);
    f.pt(91, 200, -200);
    f.road(606, [90, 91], { highway: 'residential', width: '4 m' });
  },

  // `oneway=-1`: 701 is drawn eastwards but travelled westwards; its
  // backward tags become the edge's forward values. 702 continues two-way.
  'oneway-reverse'(f) {
    f.pt(92, -100, 0);
    f.pt(93, 0, 0);
    f.pt(94, 100, 0);
    f.road(701, [92, 93], { highway: 'secondary', oneway: '-1', 'lanes:backward': '2', maxspeed: '50', 'maxspeed:backward': '30' });
    f.road(702, [93, 94], { highway: 'secondary' });
  },

  // Areas: a courtyard building (multipolygon, outer drawn as two ways), a
  // clockwise building with a height, an L-shape, a footprint with repeated
  // and collinear points, a tiny shed, two broken outlines, and zones.
  courtyard(f) {
    f.pt(1, -20, -20);
    f.pt(2, 20, -20);
    f.pt(3, 20, 20);
    f.pt(4, -20, 20);
    f.line(8011, [1, 2, 3]);
    f.line(8012, [3, 4, 1]);
    f.pt(5, -8, -8);
    f.pt(6, 8, -8);
    f.pt(7, 8, 8);
    f.pt(8, -8, 8);
    f.line(8013, [5, 6, 7, 8, 5]);
    f.multi(801, [[8011, 'outer'], [8012, 'outer'], [8013, 'inner']], { building: 'apartments', 'building:levels': '4', 'roof:shape': 'flat' });
    // Clockwise seen from above.
    f.pt(11, 40, -10);
    f.pt(12, 40, 10);
    f.pt(13, 60, 10);
    f.pt(14, 60, -10);
    f.area(802, [11, 12, 13, 14, 11], { building: 'yes', height: '9.5' });
    // L-shape.
    f.pt(21, -60, -10);
    f.pt(22, -40, -10);
    f.pt(23, -40, 0);
    f.pt(24, -50, 0);
    f.pt(25, -50, 10);
    f.pt(26, -60, 10);
    f.area(803, [21, 22, 23, 24, 25, 26, 21], { building: 'house' });
    // A 10 m square with a repeated corner and a point halfway along a side.
    f.pt(31, 30, 40);
    f.pt(32, 35, 40);
    f.pt(33, 40, 40);
    f.pt(34, 40, 50);
    f.pt(35, 30, 50);
    f.area(804, [31, 32, 33, 33, 34, 35, 31], { building: 'garage' });
    // A 1 m shed: too small.
    f.pt(41, 70, 40);
    f.pt(42, 71, 40);
    f.pt(43, 71, 41);
    f.pt(44, 70, 41);
    f.area(810, [41, 42, 43, 44, 41], { building: 'shed' });
    // Broken: an open way and a relation whose outer does not close.
    f.pt(51, -30, 40);
    f.pt(52, -20, 40);
    f.pt(53, -20, 50);
    f.area(808, [51, 52, 53], { building: 'yes' });
    f.line(8091, [51, 52]);
    f.line(8092, [52, 53]);
    f.multi(809, [[8091, 'outer'], [8092, 'outer']], { building: 'yes' });
    // Zones: residential land use (relation), a park and a pond.
    f.pt(61, -200, -200);
    f.pt(62, 200, -200);
    f.pt(63, 200, 200);
    f.pt(64, -200, 200);
    f.line(8051, [61, 62, 63, 64, 61]);
    f.multi(805, [[8051, '']], { landuse: 'residential' });
    f.pt(71, 100, 100);
    f.pt(72, 150, 100);
    f.pt(73, 150, 150);
    f.pt(74, 100, 150);
    f.area(806, [71, 72, 73, 74, 71], { leisure: 'park' });
    f.pt(81, 110, 110);
    f.pt(82, 130, 110);
    f.pt(83, 120, 130);
    f.area(807, [81, 82, 83, 81], { natural: 'water' });
  },

  // A bridge and a tunnel cross a street without shared nodes: no junctions.
  'layer-crossing'(f) {
    f.pt(9001, -100, 0);
    f.pt(9002, 100, 0);
    f.pt(9003, 0, -100);
    f.pt(9004, 0, 100);
    f.pt(9005, -100, 50);
    f.pt(9006, 100, 50);
    f.road(901, [9001, 9002], { highway: 'primary', bridge: 'yes', layer: '1' });
    f.road(902, [9003, 9004], { highway: 'residential' });
    f.road(903, [9005, 9006], { highway: 'secondary', tunnel: 'yes', layer: '-1' });
  },

  // Access tags: the most specific motor-vehicle tag decides.
  'private-access'(f) {
    f.pt(10001, -100, 0);
    f.pt(10002, 0, 0);
    f.pt(10003, 100, 0);
    f.pt(10004, 0, 100);
    f.pt(10005, 0, -100);
    f.pt(10006, 0, -200);
    f.pt(10008, -200, 100);
    f.pt(10009, -100, 100);
    f.road(1001, [10001, 10002], { highway: 'residential' });
    f.road(1002, [10002, 10003], { highway: 'residential', access: 'private' });
    f.road(1003, [10002, 10004], { highway: 'service' });
    f.road(1004, [10002, 10005], { highway: 'residential', access: 'no', motor_vehicle: 'yes' });
    f.road(1005, [10005, 10006], { highway: 'residential', motor_vehicle: 'private' });
    f.road(1006, [10008, 10009], { highway: 'residential', access: 'destination' });
  },

  // A small town for the router and corridor tests (WP13): a 600 m grid with
  // a one-way street, a turn restriction, a dead end, a chamfered corner, a
  // curved road (R = 200 m drawn every 5 degrees), a service road, land-use
  // zones and a few buildings. It is also the world of the sample map
  // maps/fixture-town-01.
  town(f) {
    f.pt(11001, -300, -300);
    f.pt(11002, -300, -150);
    f.pt(11003, -300, 0);
    f.pt(11004, -300, 150);
    f.pt(11005, -300, 294);
    f.pt(11006, -294, 300);
    f.pt(11010, 0, 300);
    f.pt(11011, 300, 300);
    f.pt(11012, 500, 300);
    f.pt(11020, -150, 0);
    f.pt(11021, 0, 0, { highway: 'traffic_signals' });
    f.pt(11022, 150, 0);
    f.pt(11023, 300, 0);
    f.pt(11030, 0, -300);
    f.pt(11031, 300, -300);
    f.pt(11040, -150, -100);
    f.pt(11041, 150, -40);
    f.road(1101, [11001, 11002, 11003, 11004, 11005], { highway: 'primary', lanes: '4', maxspeed: '50', name: 'Westring' });
    f.road(1102, [11005, 11006, 11010, 11011, 11012], { highway: 'residential', maxspeed: '30', name: 'Nordweg' });
    f.road(1103, [11003, 11020, 11021], { highway: 'secondary', lanes: '2', maxspeed: '50', name: 'Marktstraße' });
    f.road(1104, [11021, 11022, 11023], { highway: 'secondary', lanes: '2', maxspeed: '50', name: 'Marktstraße' });
    f.road(1105, [11030, 11021], { highway: 'tertiary', name: 'Mittelstraße' });
    f.road(1106, [11021, 11010], { highway: 'tertiary', oneway: 'yes', name: 'Mittelstraße' });
    f.road(1107, [11031, 11023, 11011], { highway: 'tertiary', maxspeed: '30', name: 'Oststraße' });
    f.road(1108, [11001, 11030, 11031], { highway: 'residential', maxspeed: '30', name: 'Südweg' });
    f.road(1109, [11020, 11040], { highway: 'residential', name: 'Sackgasse' });
    f.road(1110, [11022, 11041], { highway: 'service' });
    // Bogenstraße: a quarter circle from (300, -300) to (500, -100), then north.
    const bogen = [11031];
    for (let k = 1; k <= 18; k++) {
      const a = (k * 5 * Math.PI) / 180;
      f.pt(11100 + k, 300 + 200 * Math.sin(a), -100 - 200 * Math.cos(a));
      bogen.push(11100 + k);
    }
    f.pt(11130, 500, 0);
    f.pt(11131, 500, 150);
    f.road(1111, bogen.concat([11130, 11131, 11012]), { highway: 'secondary', lanes: '2', maxspeed: '70', name: 'Bogenstraße' });
    f.restriction(1190, 'no_left_turn', 1103, 11021, 1106);
    // Zones and buildings.
    const box = (id0, x0, n0, x1, n1) => {
      f.pt(id0, x0, n0);
      f.pt(id0 + 1, x1, n0);
      f.pt(id0 + 2, x1, n1);
      f.pt(id0 + 3, x0, n1);
      return [id0, id0 + 1, id0 + 2, id0 + 3, id0];
    };
    f.area(1150, box(11500, -360, -360, -20, 360), { landuse: 'residential' });
    f.area(1151, box(11510, 20, -60, 280, 60), { landuse: 'commercial' });
    f.area(1152, box(11520, 320, -360, 600, 360), { landuse: 'industrial' });
    let b = 0;
    for (const [x, n] of [[-270, 15], [-240, 15], [-210, 15], [-270, -25], [-240, -25], [60, 15], [90, 15], [120, -25], [100, 315], [130, 315], [160, 315], [190, 315]]) {
      f.area(1160 + b, box(11600 + 4 * b, x, n, x + 20, n + 12), { building: 'yes' });
      b++;
    }
  },
};

/** Fixture names, in file order. */
export const FIXTURE_NAMES = Object.freeze(Object.keys(BUILDERS));

/** Overpass JSON of one fixture. */
export function buildFixture(name) {
  const f = fixture();
  BUILDERS[name](f);
  return f.done();
}

/**
 * Overpass JSON of an ad-hoc network: `build(f)` calls f.pt / f.road / ...
 * as the builders above do. For tests that need a layout no file fixture has.
 */
export function buildWith(build) {
  const f = fixture();
  build(f);
  return f.done();
}

/** File text of one fixture: one element per line, LF. */
export function fixtureText(name) {
  const j = buildFixture(name);
  const head = Object.assign({}, j);
  delete head.elements;
  const top = JSON.stringify(head, null, 2).slice(0, -2);
  return top + ',\n  "elements": [\n' + j.elements.map((e) => '    ' + JSON.stringify(e)).join(',\n') + '\n  ]\n}\n';
}

export const FIXTURE_DIR = path.dirname(fileURLToPath(import.meta.url));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const name of FIXTURE_NAMES) {
    const file = path.join(FIXTURE_DIR, name + '.osm.json');
    fs.writeFileSync(file, fixtureText(name));
    console.log('wrote', path.relative(process.cwd(), file));
  }
}
