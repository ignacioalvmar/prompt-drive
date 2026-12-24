/**
 * Go / no-go sweep for native rural journey legs (plan section D, stage T2),
 * on the offline engine harness (engine-harness.js): every (seed, spec) is
 * loaded from node 0 and driven `drive` nodes at the game's pace, then
 * loaded again at a resume node. Per run it reports
 *
 *   ok          the load finished and the road kept `mt` nodes ahead
 *   proximity   violations of both SELF_PROXIMITY rules (turn aware) over
 *               the whole road driven, split into those that involve a
 *               journey-made node (entry, guided, bail) and native-only ones
 *   resume      nodes whose (x, z, a) differ between the two loads
 *   runtime     latches, waits, forced latches, hand-backs, bail-outs (floor,
 *               stall, fence) and the most gate calls without a new farthest node
 *
 * Usage: node test/world/journey-sweep.js [--seeds N] [--from I] [--drive N]
 *        [--resume N] [--spec journey:...]... [--json]
 * With --json every run is printed as one JSON line, then { summary }.
 * Also required by journey-rural.test.js for a few seeds.
 */
'use strict';
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createEngine } = require('./engine-harness.js');

const repo = path.join(__dirname, '..', '..');

const SPECS = [
  'journey:rural@2km>suburban@1500m>urban@1km>highway',
  'journey:highway@3km>rural@2km>suburban',
  'journey:suburban@1500m>urban@1km>rural',
];

function seedOf(i) {
  // Eight hex digits, as the engine's own seeds look.
  let h = (i + 1) * 2654435761;
  h = (h ^ (h >>> 15)) >>> 0;
  return h.toString(16).padStart(8, '0');
}

// Every node the road kept, by index (later snapshots win: retracted nodes
// are replaced by the ones built after them).
function snapshot(e, into) {
  for (let n = e.state.si.head; n; n = n.next) into.set(n.i, { x: n.p.x, z: n.p.z, a: n.a });
}

async function runOne(seed, spec, opts) {
  const o = opts || {};
  const drive = o.drive || 3000;
  const search = spec === 'rural' ? '?world=rural' : '?world=' + encodeURIComponent(spec);
  const e = createEngine({ seed: seed, search: search });
  const t0 = Date.now();
  const load = e.load();
  const out = { seed: seed, spec: spec, ok: load.ok, ms: 0 };
  if (!load.ok) {
    out.reason = load.reason;
    return out;
  }
  const nodes = new Map();
  snapshot(e, nodes);
  const consts = e.consts();
  let driven = 0;
  while (driven < drive) {
    const step = Math.min(250, drive - driven);
    e.drive(step);
    driven += step;
    snapshot(e, nodes);
  }
  const si = e.state.si;
  out.tail = si.tail.i;
  out.vehicle = si.vehicleIndex;
  // The road kept the safe horizon ahead of the car (a stall may cost a
  // few nodes of the full one).
  out.ok = si.tail.i >= si.vehicleIndex + consts.xt;
  out.ms = Date.now() - t0;
  const journey = spec === 'rural' ? null : JSON.parse(JSON.stringify(e.state.WR.journey()));
  out.runtime = journey && journey.runtime ? journey.runtime.stats : null;
  out.segments = journey && journey.runtime ? journey.runtime.segments : null;
  out.errors = e.logs.error.filter((m) => !/^Midline reset violation/.test(m)).length;
  out.resetViolations = e.logs.error.length - out.errors;

  // Self-proximity over the road the car drove past (final nodes only).
  const wp = await import(pathToFileURL(path.join(repo, 'packages/world-plan/index.js')).href);
  const last = si.vehicleIndex;
  const list = [];
  for (let i = 0; i <= last; i++) {
    const p = nodes.get(i);
    if (!p) break;
    list.push(p);
  }
  const made = (i) => {
    if (!out.segments) return false;
    let seg = out.segments[0];
    for (const s of out.segments) if (s.k0 < i) seg = s;
    return seg.mode !== 'native';
  };
  out.proximity = {};
  for (const name of Object.keys(wp.SELF_PROXIMITY)) {
    const r = wp.checkSelfProximity(list, wp.SELF_PROXIMITY[name], { excursion: true, report: 200 });
    const journeyMade = r.sample.filter((v) => made(v.i) || made(v.j)).length;
    out.proximity[name] = { violations: r.violations, journey: journeyMade, worst: r.worst };
  }

  // Resume: load again at node `resume`, drive on to the same node, and
  // compare the nodes both kept behind the car (final in both: the
  // generator never retracts behind the car).
  if (o.resume && o.resume < drive) {
    const e2 = createEngine({ seed: seed, search: search, initialNode: o.resume });
    const l2 = e2.load();
    let diff = 0;
    let compared = 0;
    let first = null;
    if (l2.ok) {
      const kept = new Map();
      snapshot(e2, kept);
      let left = last - e2.state.si.vehicleIndex;
      while (left > 0) {
        const step = Math.min(250, left);
        e2.drive(step);
        left -= step;
        snapshot(e2, kept);
      }
      const end = Math.min(last, e2.state.si.vehicleIndex);
      for (const [i, q] of kept) {
        const p = nodes.get(i);
        if (!p || i > end) continue;
        compared++;
        if (p.x !== q.x || p.z !== q.z || p.a !== q.a) {
          diff++;
          if (first === null || i < first) first = i;
        }
      }
    }
    out.resume = { ok: l2.ok, at: o.resume, compared: compared, diff: diff, first: first };
  }
  return out;
}

async function sweep(opts) {
  const o = opts || {};
  const specs = o.specs || SPECS;
  const results = [];
  for (let i = o.from || 0; i < (o.from || 0) + (o.seeds || 10); i++) {
    const seed = seedOf(i);
    for (const spec of specs) {
      const r = await runOne(seed, spec, o);
      results.push(r);
      if (o.onResult) o.onResult(r);
    }
  }
  return results;
}

function summarise(results) {
  const by = {};
  for (const r of results) {
    const s = (by[r.spec] = by[r.spec] || { runs: 0, failed: 0, hard: 0, cosmetic: 0, hardJourney: 0, cosmeticJourney: 0, resumeDiff: 0, latches: 0, waited: 0, forced: 0, handbacks: 0, floor: 0, stall: 0, fence: 0, idleMax: 0, ruralLegs: 0, ms: 0 });
    s.runs++;
    if (!r.ok) s.failed++;
    s.ms += r.ms;
    if (r.proximity) {
      s.hard += r.proximity.hard.violations;
      s.cosmetic += r.proximity.cosmetic.violations;
      s.hardJourney += r.proximity.hard.journey;
      s.cosmeticJourney += r.proximity.cosmetic.journey;
    }
    if (r.resume && (!r.resume.ok || r.resume.diff)) s.resumeDiff++;
    if (r.runtime) {
      s.latches += r.runtime.latches;
      s.waited += r.runtime.waited;
      s.forced += r.runtime.forced;
      s.handbacks += r.runtime.handbacks;
      s.floor += r.runtime.bails.floor || 0;
      s.stall += r.runtime.bails.stall;
      s.idleMax = Math.max(s.idleMax, r.runtime.idleMax || 0);
      s.fence += r.runtime.bails.fence;
    }
    s.ruralLegs += (r.spec.match(/rural/g) || []).length;
  }
  return by;
}

module.exports = { runOne, sweep, summarise, seedOf, SPECS };

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt = { specs: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--seeds') opt.seeds = +args[++i];
    else if (a === '--from') opt.from = +args[++i];
    else if (a === '--drive') opt.drive = +args[++i];
    else if (a === '--resume') opt.resume = +args[++i];
    else if (a === '--spec') opt.specs.push(args[++i]);
    else if (a === '--json') opt.json = true;
  }
  if (!opt.specs.length) delete opt.specs;
  opt.onResult = (r) => {
    if (opt.json) {
      // One line per run (segments dropped), so a long sweep can be read as it goes.
      console.log(JSON.stringify(Object.assign({}, r, { segments: undefined })));
      return;
    }
    const p = r.proximity ? 'hard ' + r.proximity.hard.violations + '/' + r.proximity.hard.journey + ' cos ' + r.proximity.cosmetic.violations + '/' + r.proximity.cosmetic.journey : '';
    const rt = r.runtime ? 'L' + r.runtime.latches + ' W' + r.runtime.waited + ' F' + r.runtime.forced + ' H' + r.runtime.handbacks + ' Fl' + r.runtime.bails.floor + ' S' + r.runtime.bails.stall + ' B' + r.runtime.bails.fence + ' idle' + r.runtime.idleMax : '';
    const res = r.resume ? ' resume ' + r.resume.diff + '/' + r.resume.compared : '';
    console.log(r.seed, r.spec.slice(8), r.ok ? 'ok' : 'FAIL', r.ms + 'ms', p, rt, res, r.errors ? 'errors ' + r.errors : '');
  };
  sweep(opt).then((res) => {
    const s = summarise(res);
    if (opt.json) console.log(JSON.stringify({ summary: s }));
    else console.log(JSON.stringify(s, null, 1));
  });
}
