// Journey source of the map layer (plan section D, M2): the buildings of a
// journey's suburban and urban legs.
//
// Each such leg gets its own suburb or urban source (source-suburb.js,
// source-urban.js) in the leg's own frame: its node 0 is the leg's first node
// (the compiler starts every leg on a whole node, on the axis heading), its
// steers are the journey's from there on, and its plan seed names the leg, so
// two suburban legs do not repeat each other. This source moves node indices
// between the journey and the legs, keeps every leg's chunks inside the leg
// (none in its first chunk, none within `gapBefore` nodes of its end, an
// urban leg none past the cut where its lattice walk ends), and gives the map
// layer chunk ids on the journey's own chunk grid (the leg's first chunk
// index plus the local one; legs never share an id because their chunks stay
// apart).
//
// It offers the suburb source's interface (align once per leg as the engine
// reaches the leg, planTo, prune, gapAt, pavedAt, wanted, items,
// findBuilding, state), so the facade drives it as it drives one suburb.
// A live edit (WorldRoads journeyEdit) builds a new journey source for the
// edited legs and has it adopt the old one's chunks that end before the
// road it takes back (adopt), so the buildings round the car stay.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

/**
 * Journey source. opts: {
 *   seed        the journey's seed
 *   chunkNodes  nodes per chunk (SUBURB_CHUNK = URBAN_CHUNK)
 *   legs        [{ index, kind ('suburban' | 'urban'), node0, node1 (null on
 *               the last leg), cut (node of an urban leg's last corner, or
 *               null), walk (an urban leg's lattice walk) }]
 *   startOf(index, node0)  live node of a leg's first node, or null while
 *               the road has not reached it (a leg after a native rural
 *               leg, T2: its start is known only once the road joins it);
 *               default: node0
 *   steerAt(k), widthAt(k), outerAt(k)  over journey nodes
 *   onChunk(c, rec)  as the suburb source's, with journey node indices
 *   gapBefore   nodes before a leg's end without buildings
 * }
 */
function createJourneySource(opts) {
  const o = opts || {};
  const cn = o.chunkNodes;
  const gapBefore = o.gapBefore > 0 ? o.gapBefore : 0;
  const startOf = typeof o.startOf === 'function' ? o.startOf : (i, n) => n;
  const legs = o.legs.map((l) => {
    // Last local node a chunk may hold, or Infinity on an endless leg.
    let hi = l.node1 == null ? Infinity : l.node1 - gapBefore - l.node0;
    if (l.cut != null) hi = Math.min(hi, l.cut - l.node0);
    // The leg's first live node (its frame's node 0), or null.
    const start = () => {
      const n = startOf(l.index, l.node0);
      return typeof n === 'number' && isFinite(n) ? n : null;
    };
    const shift = (k) => k + start();
    const sub = {
      seed: String(o.seed) + '/leg' + l.index,
      steerAt: (k) => o.steerAt(k + start()),
      widthAt: (k) => o.widthAt(k + start()),
      outerAt: (k) => o.outerAt(k + start()),
      onChunk: (c, rec) => {
        if (!o.onChunk) return;
        o.onChunk(c, {
          buildings: rec.buildings.map((b) => ({ outer: b.outer, k1: shift(b.k1) })),
          paves: rec.paves,
          stub: rec.stub,
          k1: shift(rec.k1),
        });
      },
    };
    if (l.kind === 'urban') sub.walk = l.walk || null;
    const src = l.kind === 'urban' ? createUrbanSource(sub) : createSuburbSource(sub);
    return {
      index: l.index,
      kind: l.kind,
      hi,
      src,
      get n0() {
        return start();
      },
      get base() {
        const n = start();
        return n === null ? null : Math.floor(n / cn);
      },
    };
  });
  // Legs the road has reached (their start is known).
  const live = () => legs.filter((L) => L.n0 !== null);

  /** The leg whose chunk id `id` is, with its local chunk, or null. */
  function legOfId(id) {
    const ls = live();
    for (let i = ls.length - 1; i >= 0; i--) {
      const L = ls[i];
      if (id >= L.base + 1) return { L, c: id - L.base };
    }
    return null;
  }

  /** The leg holding journey node k inside its building window, or null. */
  function legAt(k) {
    const ls = live();
    for (let i = ls.length - 1; i >= 0; i--) {
      const L = ls[i];
      if (k >= L.n0) return k - L.n0 <= L.hi ? L : null;
    }
    return null;
  }

  return {
    kind: 'journey',
    chunkNodes: cn,
    version: legs.length ? legs[0].src.version : 0,
    seed: String(o.seed),
    align(node) {
      if (!node || !Number.isInteger(node.i)) return false;
      let any = false;
      for (const L of live()) {
        if (L.src.aligned()) {
          any = true;
          continue;
        }
        if (node.i < L.n0) continue;
        if (L.src.align({ i: node.i - L.n0, p: node.p, a: node.a })) any = true;
      }
      return any;
    },
    // Aligned when every leg the road has reached is placed: a leg ahead is
    // aligned from the first of its nodes the facade sees.
    aligned: () => false,
    // Some leg is placed: a node at or before the last one seen then means
    // the engine started the road over.
    started: () => legs.some((L) => L.src.aligned()),
    unalign() {
      for (const L of legs) L.src.unalign();
    },
    planTo(k, from) {
      let n = 0;
      for (const L of live()) {
        if (!L.src.aligned()) continue;
        const lk = Math.min(k - L.n0, L.hi);
        if (lk < cn) continue;
        n += L.src.planTo(lk, Math.max(cn, from - L.n0));
      }
      return n;
    },
    prune(k) {
      let n = 0;
      for (const L of live()) n += L.src.prune(k - L.n0);
      return n;
    },
    gapAt(side, k) {
      const L = legAt(Math.floor(k));
      return L ? L.src.gapAt(side, k - L.n0) : false;
    },
    pavedAt(x, z) {
      for (const L of legs) if (L.src.pavedAt(x, z)) return true;
      return false;
    },
    wanted(k, ahead, behind) {
      const out = [];
      for (const L of live()) {
        if (!L.src.aligned()) continue;
        const lk = k - L.n0;
        // Ahead no further than the leg's window, so no chunk past it is planned.
        const a = Math.min(ahead, L.hi - lk);
        if (lk + a < cn || lk - behind > L.hi + 80) continue;
        for (const c of L.src.wanted(lk, a, behind)) if (c >= 1) out.push(L.base + c);
      }
      return out;
    },
    items(id) {
      const r = legOfId(id);
      const rec = r && r.L.src.items(r.c);
      return rec ? { buildings: rec.buildings, streets: rec.streets, k1: rec.k1 + r.L.n0 } : null;
    },
    findBuilding(id) {
      for (const L of live()) {
        const f = L.src.findBuilding(id);
        if (f) return { b: f.b, c: L.base + f.c };
      }
      return null;
    },
    _legs: () => legs,
    /**
     * Take over the placement and chunks of an older journey source's legs
     * (same index, kind and start) that end before live node k. Returns the
     * chunks kept.
     */
    adopt(other, k) {
      const old = other && typeof other._legs === 'function' ? other._legs() : [];
      let n = 0;
      for (const L of legs) {
        const O = old.find((x) => x.index === L.index && x.kind === L.kind);
        if (!O || !O.src.aligned() || O.n0 === null || O.n0 !== L.n0) continue;
        n += L.src.adopt(O.src, k - L.n0);
      }
      return n;
    },
    hashes(from, to) {
      // The first building leg's chunk hashes, in its own frame.
      return legs.length ? legs[0].src.hashes(from, to) : [];
    },
    state() {
      const per = legs.map((L) => Object.assign({ leg: L.index, node0: L.n0 }, L.src.state()));
      let chunks = 0;
      let kept = 0;
      let streets = 0;
      let violations = 0;
      for (const s of per) {
        chunks += s.chunks;
        kept += s.buildings.kept;
        streets += s.streets.streets;
        violations += s.violations;
      }
      return {
        kind: 'journey',
        seed: String(o.seed),
        chunkNodes: cn,
        chunks,
        buildings: { kept },
        streets: { streets },
        legs: per,
        violations,
      };
    },
  };
}
