// Local metric projection between WGS84 and the engine's world frame.
//
// WGS84 (lat, lon, h) -> ECEF -> ENU (east, north, up) at a pinned origin.
// The engine frame is x = east, z = south, y = up: north is -z. Mapping north
// to +z would mirror the map, because the engine's +normal (the driver's
// right) is (-sin a, cos a) for heading a with direction (cos a, sin a).
//
// Heading `a` (radians, the engine's node.a) and compass bearing (degrees
// clockwise from north) are related by bearing = a + 90 deg.

const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const DEG = Math.PI / 180;

function toEcef(latDeg, lonDeg, h) {
  const phi = latDeg * DEG;
  const lam = lonDeg * DEG;
  const sp = Math.sin(phi);
  const cp = Math.cos(phi);
  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sp * sp);
  return {
    x: (n + h) * cp * Math.cos(lam),
    y: (n + h) * cp * Math.sin(lam),
    z: (n * (1 - WGS84_E2) + h) * sp,
  };
}

function fromEcef(x, y, z) {
  const lon = Math.atan2(y, x);
  const p = Math.hypot(x, y);
  let phi = Math.atan2(z, p * (1 - WGS84_E2));
  let h = 0;
  for (let k = 0; k < 6; k++) {
    const sp = Math.sin(phi);
    const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sp * sp);
    h = p / Math.cos(phi) - n;
    phi = Math.atan2(z, p * (1 - (WGS84_E2 * n) / (n + h)));
  }
  return { lat: phi / DEG, lon: lon / DEG, h };
}

/**
 * Create a projection pinned at `origin` ({ lat, lon } in degrees, optional
 * `h` in metres). The origin maps to world (0, 0, 0).
 */
export function createProjection(origin) {
  const lat0 = origin ? origin.lat : undefined;
  const lon0 = origin ? origin.lon : undefined;
  const h0 = origin && origin.h != null ? origin.h : 0;
  if (
    !Number.isFinite(lat0) || !Number.isFinite(lon0) || !Number.isFinite(h0) ||
    Math.abs(lat0) > 89 || Math.abs(lon0) > 180
  ) {
    throw new Error('createProjection: origin needs finite lat (|lat| <= 89) and lon');
  }
  const o = toEcef(lat0, lon0, h0);
  const sphi = Math.sin(lat0 * DEG);
  const cphi = Math.cos(lat0 * DEG);
  const slam = Math.sin(lon0 * DEG);
  const clam = Math.cos(lon0 * DEG);

  return {
    origin: { lat: lat0, lon: lon0, h: h0 },
    /**
     * WGS84 -> world. `y` is height above the tangent plane at the origin; a
     * flat world ignores it (the ground drops about d^2 / 2R, 0.7 m at 3 km).
     */
    toLocal(lat, lon, h = 0) {
      const p = toEcef(lat, lon, h);
      const dx = p.x - o.x;
      const dy = p.y - o.y;
      const dz = p.z - o.z;
      const east = -slam * dx + clam * dy;
      const north = -sphi * clam * dx - sphi * slam * dy + cphi * dz;
      const up = cphi * clam * dx + cphi * slam * dy + sphi * dz;
      return { x: east, y: up, z: -north };
    },
    /**
     * World -> WGS84. Pass the `y` that toLocal returned for an exact round
     * trip; with y = 0 a point 3 km from the origin moves by about 0.3 mm.
     */
    toWgs84(x, z, y = 0) {
      const east = x;
      const north = -z;
      const up = y;
      const dx = -slam * east - sphi * clam * north + cphi * clam * up;
      const dy = clam * east - sphi * slam * north + cphi * slam * up;
      const dz = cphi * north + sphi * up;
      return fromEcef(o.x + dx, o.y + dy, o.z + dz);
    },
  };
}

/** Engine heading (radians) -> compass bearing in [0, 360) degrees. */
export function headingToBearing(a) {
  const b = (a / DEG + 90) % 360;
  return b < 0 ? b + 360 : b;
}

/** Compass bearing (degrees) -> engine heading in (-PI, PI]. */
export function bearingToHeading(bearingDeg) {
  let a = (bearingDeg - 90) * DEG;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}
