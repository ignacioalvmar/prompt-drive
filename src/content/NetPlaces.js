/**
 * Places on an open world's network for the content service (worlds-plan.md
 * WP25). On the rural road and on a map world every place is a node of one
 * road and its distance is the arc between nodes (RoadGraph). An open world
 * has a street network instead: a place is `<edge id>@<metres>` (a POI's
 * `location.road_node_id`), and distances are the legal way by road, which
 * WorldRoads works out on the pack's route graph (open/places.js).
 *
 * Distances from the car are cached for DIST_TTL_MS (one Dijkstra answers
 * every place at once), and a place's position for the session.
 */

const DIST_TTL_MS = 250;

function npNow() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

export class NetPlaces {
  constructor() {
    this.places = new Map(); // id -> place or null
    this._dist = null; // { t, from, d }
    this._ids = [];
  }

  _wr() {
    return typeof window !== 'undefined' ? window.WorldRoads : null;
  }

  /** The ids every distance query answers (the pack's POI places). */
  setIds(ids) {
    this._ids = Array.from(new Set((ids || []).filter((v) => typeof v === 'string')));
    this._dist = null;
  }

  /** A place id's position on the map ({ id, edge, along, x, y, heading, name }), or null when it is not on the network. */
  place(id) {
    if (typeof id !== 'string') return null;
    if (this.places.has(id)) return this.places.get(id);
    const wr = this._wr();
    const r = wr && wr.openPlace ? wr.openPlace(id) : null;
    const p = r && r.ok ? r.value : null;
    // A place the pack is not ready for yet is asked again next time.
    if (r && (r.ok || r.code !== 'not_ready')) this.places.set(id, p);
    return p;
  }

  /** Where the car is: { id, edge, along, dir, x, y } or null. */
  vehicle() {
    const wr = this._wr();
    const r = wr && wr.openCarPlace ? wr.openCarPlace() : null;
    return r && r.ok ? r.value : null;
  }

  /** Network distance (m) from the car to place `id`, or null. */
  fromVehicle(id) {
    const t = npNow();
    if (!this._dist || t - this._dist.t > DIST_TTL_MS || !(id in this._dist.d)) {
      const ids = this._ids.indexOf(id) >= 0 ? this._ids : this._ids.concat([id]);
      const wr = this._wr();
      const r = wr && wr.openDistances ? wr.openDistances(ids) : null;
      this._dist = { t, d: r && r.ok ? r.value.d : {}, from: r && r.ok ? r.value.from : null };
      if (!(id in this._dist.d)) this._dist.d[id] = null;
    }
    const v = this._dist.d[id];
    return v == null ? null : v;
  }

  /** Network distances (m) from place `from` to each place in `ids`: { id: m | null }. */
  fromPlace(from, ids) {
    const wr = this._wr();
    const r = wr && wr.openDistances ? wr.openDistances(ids, from) : null;
    return r && r.ok ? r.value.d : {};
  }

  /** The way from the car through `ids`: { length, legs, line, arcs, drive } or null; `drive` hands it to the autopilot. */
  path(ids, drive) {
    const wr = this._wr();
    const r = wr && wr.openPath ? wr.openPath(ids, { drive: !!drive }) : null;
    return r && r.ok ? r.value : null;
  }

  /** Drop a route the autopilot follows (it drives on by its own choices). */
  dropDrive() {
    const wr = this._wr();
    try {
      if (wr && wr.openRoute) wr.openRoute(null);
    } catch (_e) {}
  }

  /** Whether the open world's autopilot is driving. */
  autopilot() {
    const wr = this._wr();
    try {
      const o = wr && wr.open ? wr.open() : null;
      return !!(o && o.drive && o.drive.active);
    } catch (_e) {
      return false;
    }
  }
}
