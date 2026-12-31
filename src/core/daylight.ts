import type { Simulation } from './simulation';

/**
 * Daylight at the airport: the elevation of the sun from its position (latitude, longitude) and the date and time of the
 * session (the low-precision formulae of the Astronomical Almanac, good to a few hundredths of a degree). Aviation counts
 * the night from the end of evening civil twilight (sun 6 degrees below the horizon) to the beginning of the morning one
 * (ICAO Annex 2, SERA Article 2 no. 97); sunrise and sunset are the upper edge of the sun on the horizon (-0.83 degrees).
 */

const RAD = Math.PI / 180;

/** Elevation of the sun (degrees) at a place and time. */
export function sunElevationDeg(lat: number, lon: number, epochMs: number): number {
  const d = epochMs / 86400000 + 2440587.5 - 2451545.0; // days since J2000.0
  const g = (357.529 + 0.98560028 * d) * RAD; // mean anomaly
  const q = 280.459 + 0.98564736 * d; // mean longitude
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD; // ecliptic longitude
  const e = (23.439 - 0.00000036 * d) * RAD; // obliquity
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const lst = (gmst * 15 + lon) * RAD;
  const h = lst - ra;
  return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(h)) / RAD;
}

/** Sunrise / sunset: the sun's upper edge on the horizon, with refraction. */
export const SUNSET_DEG = -0.833;
/** End of civil twilight: the aviation night begins. */
export const CIVIL_TWILIGHT_DEG = -6;

function sunAt(sim: Simulation, t = sim.time): number {
  const ref = sim.config.airport.arp;
  return sunElevationDeg(ref.lat, ref.lon, sim.startEpochMs + t * 1000);
}

/** Between sunrise and sunset. */
export function isDaylight(sim: Simulation, t = sim.time): boolean {
  return sunAt(sim, t) > SUNSET_DEG;
}

/** The aviation night: from the end of evening civil twilight to the beginning of the morning one. */
export function isAviationNight(sim: Simulation, t = sim.time): boolean {
  return sunAt(sim, t) < CIVIL_TWILIGHT_DEG;
}
