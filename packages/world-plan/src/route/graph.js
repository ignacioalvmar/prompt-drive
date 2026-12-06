// The route graph of a world's road network (worlds-plan.md §4.6, WP13).
//
// A route runs over directed arcs. Arc 2i runs edge i from `from` to `to`;
// arc 2i + 1 runs it backwards and exists only for a two-way edge (one-way
// edges were turned to run in their travel direction at import). Only
// routable edges get arcs, but every edge counts towards a vertex's degree,
// so a service road still makes a junction.
//
// A turn is the change of heading from the arc that arrives at a vertex to
// the arc that leaves it, each heading taken over the ROUTE_HEADING_SPAN
// metres next to the vertex, so digitising noise right at a junction does not
// decide it. Headings are engine headings (x east, z south, a = atan2(dz, dx)):
// a positive turn is to the right, a negative one to the left.
//
// Turn restrictions (WP12 stores them as tagged) are used only when they fit
// the network: one `from` way, one `via` node that is a vertex, one `to` way,
// a `no_*` or `only_*` type, and ways that really end at that vertex. Anything
// else is ignored and listed in `warnings`. `no_u_turn` adds nothing, since a
// route never turns back on the edge it came in on. When the `to` way runs on
// through the via node, it leaves it in two directions; the direction in the
// type picks one: the leftmost exit for `*_left_turn`, the rightmost for
// `*_right_turn`, the straightest for `*_straight_on`.
//
// Coordinates come in as integer decimetres and are used in metres here.

/** Metres over which an arc's heading next to a vertex is measured. */
export const ROUTE_HEADING_SPAN = 15;

/** Signed difference b - a of two headings, in (-PI, PI]. */
export function headingDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

function flip(h) {
  return h === null ? null : h > 0 ? h - Math.PI : h + Math.PI;
}

/** Points of an edge's geometry in metres, [[x, z], ...]. */
export function edgePoints(edge) {
  const g = edge.geom;
  const pts = [];
  for (let k = 0; k < g.length; k += 2) pts.push([g[k] / 10, g[k + 1] / 10]);
  return pts;
}

/** Length of a polyline [[x, z], ...] in metres. */
export function polylineLength(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dz = pts[i][1] - pts[i - 1][1];
    s += Math.sqrt(dx * dx + dz * dz);
  }
  return s;
}

// Heading from pts[0] to the point `span` metres along; null if the polyline
// never gets 5 cm away.
function headingOver(pts, span) {
  let acc = 0;
  const x0 = pts[0][0];
  const z0 = pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dz = pts[i][1] - pts[i - 1][1];
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d > 0 && acc + d >= span) {
      const t = (span - acc) / d;
      return Math.atan2(pts[i - 1][1] + t * dz - z0, pts[i - 1][0] + t * dx - x0);
    }
    acc += d;
  }
  const last = pts[pts.length - 1];
  const ex = last[0] - x0;
  const ez = last[1] - z0;
  return ex * ex + ez * ez < 0.0025 ? null : Math.atan2(ez, ex);
}

/**
 * Build the route graph of `network` (a world's network, as importOsm or
 * decodeWorldPack return it). Returns
 * `{ network, vertices: Map(id -> vertex), arcs, warnings, endWay, startWay,
 * turn, allowed, reverseOf }` where a vertex is `{ id, x, z, kind, degree,
 * out: [arc], in: [arc] }` (metres) and `arcs[2i]` / `arcs[2i + 1]` is
 * `{ index, edge, id, dir, from, to, len, h0, h1 }` or undefined.
 */
export function createRouteGraph(network) {
  const vertices = new Map();
  for (const v of network.vertices) {
    vertices.set(v.id, { id: v.id, x: v.x / 10, z: v.z / 10, kind: v.kind, degree: 0, out: [], in: [] });
  }
  const arcs = new Array(network.edges.length * 2);
  network.edges.forEach((e, i) => {
    vertices.get(e.from).degree++;
    vertices.get(e.to).degree++;
    if (!e.routable) return;
    const pts = edgePoints(e);
    const len = polylineLength(pts);
    const h0 = headingOver(pts, ROUTE_HEADING_SPAN);
    const back = flip(headingOver(pts.slice().reverse(), ROUTE_HEADING_SPAN));
    const fwd = { index: 2 * i, edge: i, id: e.id, dir: 1, from: e.from, to: e.to, len, h0, h1: back };
    arcs[2 * i] = fwd;
    vertices.get(e.from).out.push(fwd);
    vertices.get(e.to).in.push(fwd);
    if (!e.oneway) {
      const rev = { index: 2 * i + 1, edge: i, id: e.id, dir: -1, from: e.to, to: e.from, len, h0: flip(back), h1: flip(h0) };
      arcs[2 * i + 1] = rev;
      vertices.get(e.to).out.push(rev);
      vertices.get(e.from).in.push(rev);
    }
  });

  const edges = network.edges;
  // The way an arc runs on where it ends, and where it starts.
  const endWay = (a) => {
    const w = edges[a.edge].ways;
    return a.dir > 0 ? w[w.length - 1] : w[0];
  };
  const startWay = (a) => {
    const w = edges[a.edge].ways;
    return a.dir > 0 ? w[0] : w[w.length - 1];
  };

  const rules = new Map();
  const warnings = [];
  for (const r of network.restrictions) {
    const m = /^(no|only)_/.exec(r.type);
    let reason = null;
    if (!m) reason = 'unknown_type';
    else if (r.via.ways.length) reason = 'via_way';
    else if (r.via.nodes.length !== 1 || r.from.length !== 1 || r.to.length !== 1) reason = 'not_simple';
    else {
      const v = vertices.get(r.via.nodes[0]);
      if (!v) reason = 'via_not_vertex';
      else if (!v.in.some((a) => endWay(a) === r.from[0]) || !v.out.some((b) => startWay(b) === r.to[0])) reason = 'ways_not_at_via';
    }
    if (reason) {
      warnings.push({ code: 'restriction_ignored', id: r.id, type: r.type, reason });
      continue;
    }
    if (r.type === 'no_u_turn') continue;
    const v = r.via.nodes[0];
    if (!rules.has(v)) rules.set(v, []);
    const way = /_(left_turn|right_turn|straight_on|u_turn)$/.exec(r.type);
    rules.get(v).push({ id: r.id, only: m[1] === 'only', from: r.from[0], to: r.to[0], way: way ? way[1] : null });
  }

  /** Turn from arc a into arc b at a.to (radians, + right); 0 when a heading is unknown. */
  const turn = (a, b) => (a.h1 === null || b.h0 === null ? 0 : headingDiff(a.h1, b.h0));

  /** Is b arc a run the other way (a U-turn)? */
  const reverseOf = (a, b) => a.edge === b.edge && a.dir !== b.dir;

  // The exits from arc a onto the `to` way of rule r, narrowed by its direction.
  const targets = (a, r) => {
    const cand = vertices.get(a.to).out.filter((b) => startWay(b) === r.to && (r.way === 'u_turn') === reverseOf(a, b));
    if (cand.length < 2 || !r.way || r.way === 'u_turn') return cand;
    let best = cand[0];
    let key = Infinity;
    for (const b of cand) {
      const t = turn(a, b);
      const k = r.way === 'left_turn' ? t : r.way === 'right_turn' ? -t : Math.abs(t);
      if (k < key) {
        key = k;
        best = b;
      }
    }
    return [best];
  };

  /** Do the turn restrictions at a.to allow arc a -> arc b? */
  const allowed = (a, b) => {
    const list = rules.get(a.to);
    if (!list) return true;
    const wa = endWay(a);
    for (const r of list) {
      if (r.from !== wa) continue;
      const hit = targets(a, r).indexOf(b) >= 0;
      if (r.only ? !hit : hit) return false;
    }
    return true;
  };

  return { network, vertices, arcs, warnings, rules, endWay, startWay, turn, allowed, reverseOf };
}
