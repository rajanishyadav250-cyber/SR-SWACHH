import { SCIT_CAMPUS_CENTER } from '../types.ts';

export const SCIT_GEOFENCE_RADIUS_METERS = 300;

/**
 * Computes exact surface distance between two WGS84 coordinates in meters.
 */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function evaluateScitGeofence(lat: number, lng: number): {
  insideCampus: boolean;
  distanceMeters: number;
  radiusMeters: number;
} {
  const distanceMeters = haversineMeters(
    lat,
    lng,
    SCIT_CAMPUS_CENTER.lat,
    SCIT_CAMPUS_CENTER.lng
  );
  return {
    insideCampus: distanceMeters <= SCIT_GEOFENCE_RADIUS_METERS,
    distanceMeters,
    radiusMeters: SCIT_GEOFENCE_RADIUS_METERS,
  };
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}
