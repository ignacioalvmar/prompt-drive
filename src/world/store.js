/**
 * World configuration store: the user's *intent* for the next load.
 *
 * The engine reads the world once, when the page loads, and builds the whole
 * road from it, so a change here takes effect on the next load
 * (`WorldRoads.apply()` reloads, like `LaneRoads.apply()`). The store holds a
 * canonical config (see registry.js) and persists it in localStorage.
 */

const WORLD_STORAGE_KEY = 'pd-world-config';

const WORLD_DEFAULTS = { kind: 'rural' };

function copyWorld(cfg) {
  return JSON.parse(JSON.stringify(cfg));
}

/** Tiny observable store: get / set / reset / subscribe, with persistence. */
class WorldStore {
  constructor() {
    this._listeners = new Set();
    this._cfg = this._load();
  }

  _load() {
    let raw = null;
    try {
      raw = localStorage.getItem(WORLD_STORAGE_KEY);
    } catch (_e) {
      /* storage may be unavailable */
    }
    if (!raw) return copyWorld(WORLD_DEFAULTS);
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (_e) {
      parsed = null;
    }
    const res = normaliseWorld(parsed);
    if (res.ok) return res.value;
    console.warn('WorldRoads: ignoring stored world (' + (res.message || 'unreadable') + '); using rural');
    return copyWorld(WORLD_DEFAULTS);
  }

  _save() {
    try {
      if (this._cfg.kind === 'rural') localStorage.removeItem(WORLD_STORAGE_KEY);
      else localStorage.setItem(WORLD_STORAGE_KEY, JSON.stringify(this._cfg));
    } catch (_e) {
      /* storage may be unavailable */
    }
  }

  /** Stored configuration (a copy). */
  get() {
    return copyWorld(this._cfg);
  }

  /**
   * Replace the stored world with a spec string or config object.
   * Returns { ok: true, value } or { ok: false, code, message }; on error the
   * stored world is unchanged.
   */
  set(input, opts) {
    const res = normaliseWorld(input);
    if (!res.ok) return res;
    const changed = JSON.stringify(res.value) !== JSON.stringify(this._cfg);
    this._cfg = res.value;
    if (changed) {
      // { persist: false }: this page only (the world viewer's 3D pane).
      if (!(opts && opts.persist === false)) this._save();
      this._emit();
    }
    return { ok: true, value: this.get() };
  }

  /** Back to the native rural road. */
  reset() {
    return this.set(WORLD_DEFAULTS);
  }

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    const snap = this.get();
    for (const fn of this._listeners) {
      try {
        fn(snap);
      } catch (_e) {
        /* a bad listener must not break the others */
      }
    }
  }
}
