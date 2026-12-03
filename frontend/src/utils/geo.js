/**
 * Geospatial calculation helpers.
 */

const EARTH_RADIUS_M = 6_371_000;
const DEG_TO_RAD = Math.PI / 180;

function haversineMeters(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * DEG_TO_RAD) *
      Math.cos(lat2 * DEG_TO_RAD) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Great-circle distance between two coordinates in kilometers using Haversine formula.
 */
export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return 0;
  return parseFloat((haversineMeters(lat1, lon1, lat2, lon2) / 1000).toFixed(1));
}

/**
 * Total polyline length in meters across an array of [lat, lon] coordinate pairs.
 */
export function calculatePolylineDistanceM(points) {
  if (!Array.isArray(points) || points.length < 2) return 0;

  let totalM = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [lat1, lon1] = points[i];
    const [lat2, lon2] = points[i + 1];
    if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) continue;
    totalM += haversineMeters(lat1, lon1, lat2, lon2);
  }
  return totalM;
}
