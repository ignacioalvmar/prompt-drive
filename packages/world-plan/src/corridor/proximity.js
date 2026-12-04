// Self-proximity check of a corridor (worlds-plan.md §5, Appendix A, WP9).
//
// The engine builds terrain only in cells along its one road, and a cell
// keeps the node of the pass that built it. A road that comes back within
// `distance` of itself before `minNodes` nodes have passed meets cells still
// shaped for its first pass: the terrain covers the road (Appendix E.8). Two
// rules follow (SELF_PROXIMITY in constants.js): closer than 40 m needs 120
// nodes in between (hard), closer than 70 m needs 320 (cosmetic: distant
// terrain may pop over the road).
//
// Nodes up to `localNodes` apart along the road are the same pass, not a
// return: by default ceil(distance / STEP), the nodes a straight road needs
// to cover the distance. That suits gentle roads (highway). Corner-heavy
// roads (map routes, WP13) add the turn-aware rule `excursion`: a close pair
// is a return only when the road between them first went farther from the
// earlier node than the later node is, by more than excursionTol +
// excursionRel * distance, that is, when it went away and came back. A corner
// of up to 90 degrees moves steadily away from the nodes before it, and one of
// 105 degrees (THETA_MAX) comes back by at most 3.4 % of the distance, so its
// two legs are one pass; a hairpin, a loop or a block that the road goes
// round is a return.
//
// This file is free of imports and I/O.

/**
 * nodes: array of { x, z } (index = node index - first), rule: { distance,
 * minNodes, localNodes? }, opts: { first = 0, step = 10, report = 10,
 * excursion = false, excursionTol = 1, excursionRel = 0.1 }. Returns { ok, checked, violations,
 * worst: { i, j, d } | null, sample: [...], nearest: { i, j, d } | null }
 * where nearest is the closest pair that is not the same pass, at any
 * separation. With `excursion`, nearest only counts pairs below minNodes.
 */
export function checkSelfProximity(nodes, rule, opts) {
  const o = opts || {};
  const first = o.first || 0;
  const step = o.step || 10;
  const report = o.report == null ? 10 : o.report;
  const excursion = !!o.excursion;
  const tol = o.excursionTol == null ? 1 : o.excursionTol;
  const rel = o.excursionRel == null ? 0.1 : o.excursionRel;
  const D = rule.distance;
  const D2 = D * D;
  const local = rule.localNodes != null ? rule.localNodes : Math.ceil(D / step);
  // Did the road between nodes n and m get farther from n than m is?
  const wentAway = (n, m, d) => {
    const p = nodes[n];
    const r = d + tol + rel * d;
    const lim = r * r;
    for (let k = n + 1; k < m; k++) {
      const ex = nodes[k].x - p.x;
      const ez = nodes[k].z - p.z;
      if (ex * ex + ez * ez > lim) return true;
    }
    return false;
  };
  const cell = D;
  const grid = new Map();
  const key = (cx, cz) => cx * 73856093 + cz * 19349663;
  for (let n = 0; n < nodes.length; n++) {
    const p = nodes[n];
    const k = key(Math.floor(p.x / cell), Math.floor(p.z / cell));
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(n);
  }
  let violations = 0;
  let checked = 0;
  let worst = null;
  let nearest = null;
  const sample = [];
  for (let n = 0; n < nodes.length; n++) {
    const p = nodes[n];
    const cx = Math.floor(p.x / cell);
    const cz = Math.floor(p.z / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = grid.get(key(cx + dx, cz + dz));
        if (!list) continue;
        for (let t = 0; t < list.length; t++) {
          const m = list[t];
          if (m - n <= local) continue;
          const q = nodes[m];
          const ex = q.x - p.x;
          const ez = q.z - p.z;
          const d2 = ex * ex + ez * ez;
          if (d2 >= D2) continue;
          const d = Math.sqrt(d2);
          if (excursion && (m - n >= rule.minNodes || !wentAway(n, m, d))) continue;
          checked += 1;
          if (!nearest || d < nearest.d) nearest = { i: first + n, j: first + m, d: d };
          if (m - n < rule.minNodes) {
            violations += 1;
            if (!worst || d < worst.d) worst = { i: first + n, j: first + m, d: d };
            if (sample.length < report) sample.push({ i: first + n, j: first + m, d: d });
          }
        }
      }
    }
  }
  return { ok: violations === 0, checked: checked, violations: violations, worst: worst, sample: sample, nearest: nearest };
}
