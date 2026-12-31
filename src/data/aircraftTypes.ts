/**
 * Aircraft performance and dimension data used by the simulation.
 * Values are rounded public figures - good enough for a simulator, not for
 * engineering.
 */
export type WakeCategory = 'L' | 'M' | 'H' | 'J';
export type Silhouette = 'jet' | 'widebody' | 'turboprop' | 'bizjet' | 'regional' | 'piston';

export interface AircraftType {
  icao: string;
  name: string;
  wake: WakeCategory;
  wingspanM: number;
  lengthM: number;
  silhouette: Silhouette;
  /** Normal straight-line taxi speed in knots. */
  taxiSpeedKt: number;
  /** Rotation speed in knots. */
  vrKt: number;
  /** Final approach speed in knots. */
  approachSpeedKt: number;
  /** Initial climb rate in ft/min. */
  climbFpm: number;
  /**
   * Typical take-off run length the crew wants available at Stuttgart weights, in metres.
   * Rough planning figure (not performance data); each flight varies it by -10 % / +15 %.
   */
  minRunwayM: number;
  /** Cruise speed in knots (light aircraft flying VFR, see core/vfr.ts). */
  cruiseKt?: number;
  /** How the crew names its type on the first call ("Cessna 172"), light aircraft only. */
  radioName?: string;
}

const types: AircraftType[] = [
  { icao: 'A319', name: 'Airbus A319', wake: 'M', wingspanM: 35.8, lengthM: 33.8, silhouette: 'jet', taxiSpeedKt: 18, vrKt: 135, approachSpeedKt: 128, climbFpm: 2800, minRunwayM: 1800 },
  { icao: 'A320', name: 'Airbus A320', wake: 'M', wingspanM: 35.8, lengthM: 37.6, silhouette: 'jet', taxiSpeedKt: 18, vrKt: 145, approachSpeedKt: 135, climbFpm: 2500, minRunwayM: 2100 },
  { icao: 'A20N', name: 'Airbus A320neo', wake: 'M', wingspanM: 35.8, lengthM: 37.6, silhouette: 'jet', taxiSpeedKt: 18, vrKt: 143, approachSpeedKt: 134, climbFpm: 2600, minRunwayM: 2000 },
  { icao: 'A321', name: 'Airbus A321', wake: 'M', wingspanM: 35.8, lengthM: 44.5, silhouette: 'jet', taxiSpeedKt: 18, vrKt: 155, approachSpeedKt: 142, climbFpm: 2300, minRunwayM: 2400 },
  { icao: 'A21N', name: 'Airbus A321neo', wake: 'M', wingspanM: 35.8, lengthM: 44.5, silhouette: 'jet', taxiSpeedKt: 18, vrKt: 153, approachSpeedKt: 140, climbFpm: 2400, minRunwayM: 2300 },
  { icao: 'B737', name: 'Boeing 737-700', wake: 'M', wingspanM: 35.8, lengthM: 33.6, silhouette: 'jet', taxiSpeedKt: 18, vrKt: 140, approachSpeedKt: 132, climbFpm: 2800, minRunwayM: 1900 },
  { icao: 'B738', name: 'Boeing 737-800', wake: 'M', wingspanM: 35.8, lengthM: 39.5, silhouette: 'jet', taxiSpeedKt: 18, vrKt: 150, approachSpeedKt: 142, climbFpm: 2500, minRunwayM: 2300 },
  { icao: 'B38M', name: 'Boeing 737 MAX 8', wake: 'M', wingspanM: 35.9, lengthM: 39.5, silhouette: 'jet', taxiSpeedKt: 18, vrKt: 150, approachSpeedKt: 142, climbFpm: 2600, minRunwayM: 2300 },
  { icao: 'B752', name: 'Boeing 757-200', wake: 'M', wingspanM: 38.1, lengthM: 47.3, silhouette: 'jet', taxiSpeedKt: 18, vrKt: 145, approachSpeedKt: 135, climbFpm: 3000, minRunwayM: 2100 },
  { icao: 'E190', name: 'Embraer E190', wake: 'M', wingspanM: 28.7, lengthM: 36.2, silhouette: 'regional', taxiSpeedKt: 17, vrKt: 135, approachSpeedKt: 128, climbFpm: 2600, minRunwayM: 1800 },
  { icao: 'E195', name: 'Embraer E195', wake: 'M', wingspanM: 28.7, lengthM: 38.7, silhouette: 'regional', taxiSpeedKt: 17, vrKt: 138, approachSpeedKt: 130, climbFpm: 2500, minRunwayM: 1900 },
  { icao: 'E295', name: 'Embraer E195-E2', wake: 'M', wingspanM: 35.1, lengthM: 41.5, silhouette: 'regional', taxiSpeedKt: 17, vrKt: 138, approachSpeedKt: 130, climbFpm: 2500, minRunwayM: 1900 },
  { icao: 'CRJ9', name: 'Bombardier CRJ900', wake: 'M', wingspanM: 24.9, lengthM: 36.2, silhouette: 'regional', taxiSpeedKt: 17, vrKt: 140, approachSpeedKt: 135, climbFpm: 2800, minRunwayM: 1900 },
  { icao: 'DH8D', name: 'Dash 8 Q400', wake: 'M', wingspanM: 28.4, lengthM: 32.8, silhouette: 'turboprop', taxiSpeedKt: 15, vrKt: 115, approachSpeedKt: 120, climbFpm: 2200, minRunwayM: 1400 },
  { icao: 'AT76', name: 'ATR 72-600', wake: 'M', wingspanM: 27.1, lengthM: 27.2, silhouette: 'turboprop', taxiSpeedKt: 14, vrKt: 105, approachSpeedKt: 112, climbFpm: 1600, minRunwayM: 1300 },
  // Light and small turboprops (Winair at St. Maarten, Sounds Air at Wellington).
  { icao: 'DHC6', name: 'DHC-6 Twin Otter', wake: 'L', wingspanM: 19.8, lengthM: 15.8, silhouette: 'turboprop', taxiSpeedKt: 12, vrKt: 70, approachSpeedKt: 85, climbFpm: 1600, minRunwayM: 500 },
  { icao: 'AT45', name: 'ATR 42-500', wake: 'M', wingspanM: 24.6, lengthM: 22.7, silhouette: 'turboprop', taxiSpeedKt: 14, vrKt: 105, approachSpeedKt: 110, climbFpm: 1800, minRunwayM: 1200 },
  { icao: 'C208', name: 'Cessna 208 Caravan', wake: 'L', wingspanM: 15.9, lengthM: 12.7, silhouette: 'turboprop', taxiSpeedKt: 12, vrKt: 70, approachSpeedKt: 85, climbFpm: 900, minRunwayM: 700 },
  { icao: 'PC12', name: 'Pilatus PC-12', wake: 'L', wingspanM: 16.3, lengthM: 14.4, silhouette: 'turboprop', taxiSpeedKt: 12, vrKt: 80, approachSpeedKt: 95, climbFpm: 1600, minRunwayM: 800 },
  { icao: 'A332', name: 'Airbus A330-200', wake: 'H', wingspanM: 60.3, lengthM: 58.8, silhouette: 'widebody', taxiSpeedKt: 16, vrKt: 150, approachSpeedKt: 140, climbFpm: 2200, minRunwayM: 2800 },
  { icao: 'B763', name: 'Boeing 767-300', wake: 'H', wingspanM: 47.6, lengthM: 54.9, silhouette: 'widebody', taxiSpeedKt: 16, vrKt: 150, approachSpeedKt: 140, climbFpm: 2200, minRunwayM: 2800 },
  // Freighters (Cologne/Bonn cargo hub).
  { icao: 'A306', name: 'Airbus A300-600F', wake: 'H', wingspanM: 44.8, lengthM: 54.1, silhouette: 'widebody', taxiSpeedKt: 16, vrKt: 150, approachSpeedKt: 138, climbFpm: 2000, minRunwayM: 2500 },
  { icao: 'B744', name: 'Boeing 747-400F', wake: 'H', wingspanM: 64.4, lengthM: 70.7, silhouette: 'widebody', taxiSpeedKt: 16, vrKt: 165, approachSpeedKt: 150, climbFpm: 1800, minRunwayM: 3000 },
  { icao: 'B748', name: 'Boeing 747-8F', wake: 'H', wingspanM: 68.4, lengthM: 76.3, silhouette: 'widebody', taxiSpeedKt: 16, vrKt: 168, approachSpeedKt: 155, climbFpm: 1700, minRunwayM: 3100 },
  { icao: 'B77L', name: 'Boeing 777F', wake: 'H', wingspanM: 64.8, lengthM: 63.7, silhouette: 'widebody', taxiSpeedKt: 16, vrKt: 165, approachSpeedKt: 150, climbFpm: 2000, minRunwayM: 2900 },
  { icao: 'B739', name: 'Boeing 737-900', wake: 'M', wingspanM: 35.8, lengthM: 42.1, silhouette: 'jet', taxiSpeedKt: 18, vrKt: 155, approachSpeedKt: 148, climbFpm: 2400, minRunwayM: 2500 },
  { icao: 'B39M', name: 'Boeing 737 MAX 9', wake: 'M', wingspanM: 35.9, lengthM: 42.2, silhouette: 'jet', taxiSpeedKt: 18, vrKt: 152, approachSpeedKt: 146, climbFpm: 2500, minRunwayM: 2400 },
  { icao: 'E75L', name: 'Embraer E175', wake: 'M', wingspanM: 26.0, lengthM: 31.7, silhouette: 'regional', taxiSpeedKt: 17, vrKt: 130, approachSpeedKt: 125, climbFpm: 2600, minRunwayM: 1700 },
  { icao: 'A359', name: 'Airbus A350-900', wake: 'H', wingspanM: 64.8, lengthM: 66.8, silhouette: 'widebody', taxiSpeedKt: 16, vrKt: 150, approachSpeedKt: 140, climbFpm: 2300, minRunwayM: 2800 },
  { icao: 'B788', name: 'Boeing 787-8', wake: 'H', wingspanM: 60.1, lengthM: 56.7, silhouette: 'widebody', taxiSpeedKt: 16, vrKt: 150, approachSpeedKt: 140, climbFpm: 2300, minRunwayM: 2800 },
  { icao: 'A333', name: 'Airbus A330-300', wake: 'H', wingspanM: 60.3, lengthM: 63.7, silhouette: 'widebody', taxiSpeedKt: 16, vrKt: 155, approachSpeedKt: 140, climbFpm: 2100, minRunwayM: 2800 },
  { icao: 'B789', name: 'Boeing 787-9', wake: 'H', wingspanM: 60.1, lengthM: 62.8, silhouette: 'widebody', taxiSpeedKt: 16, vrKt: 155, approachSpeedKt: 145, climbFpm: 2200, minRunwayM: 2900 },
  { icao: 'B77W', name: 'Boeing 777-300ER', wake: 'H', wingspanM: 64.8, lengthM: 73.9, silhouette: 'widebody', taxiSpeedKt: 16, vrKt: 165, approachSpeedKt: 150, climbFpm: 2000, minRunwayM: 3000 },
  // Wake turbulence category SUPER.
  { icao: 'A388', name: 'Airbus A380-800', wake: 'J', wingspanM: 79.8, lengthM: 72.7, silhouette: 'widebody', taxiSpeedKt: 15, vrKt: 155, approachSpeedKt: 138, climbFpm: 1700, minRunwayM: 3000 },
  { icao: 'C56X', name: 'Cessna Citation Excel', wake: 'L', wingspanM: 17.2, lengthM: 16.0, silhouette: 'bizjet', taxiSpeedKt: 15, vrKt: 105, approachSpeedKt: 115, climbFpm: 3500, minRunwayM: 1200 },
  // Light piston aircraft (VFR flights, see core/vfr.ts).
  { icao: 'C172', name: 'Cessna 172 Skyhawk', wake: 'L', wingspanM: 11.0, lengthM: 8.3, silhouette: 'piston', taxiSpeedKt: 10, vrKt: 55, approachSpeedKt: 65, climbFpm: 700, minRunwayM: 450, cruiseKt: 110, radioName: 'Cessna 172' },
  { icao: 'P28A', name: 'Piper PA-28 Archer', wake: 'L', wingspanM: 10.8, lengthM: 7.3, silhouette: 'piston', taxiSpeedKt: 10, vrKt: 60, approachSpeedKt: 70, climbFpm: 650, minRunwayM: 500, cruiseKt: 115, radioName: 'Piper Archer' },
  { icao: 'DA40', name: 'Diamond DA40 Diamond Star', wake: 'L', wingspanM: 11.6, lengthM: 8.1, silhouette: 'piston', taxiSpeedKt: 10, vrKt: 59, approachSpeedKt: 70, climbFpm: 900, minRunwayM: 450, cruiseKt: 130, radioName: 'Diamond Star' },
  { icao: 'SR22', name: 'Cirrus SR22', wake: 'L', wingspanM: 11.7, lengthM: 7.9, silhouette: 'piston', taxiSpeedKt: 11, vrKt: 70, approachSpeedKt: 80, climbFpm: 1200, minRunwayM: 550, cruiseKt: 170, radioName: 'Cirrus SR22' },
  { icao: 'CL35', name: 'Bombardier Challenger 350', wake: 'M', wingspanM: 21.0, lengthM: 20.9, silhouette: 'bizjet', taxiSpeedKt: 15, vrKt: 115, approachSpeedKt: 120, climbFpm: 3500, minRunwayM: 1500 },
];

export const AIRCRAFT_TYPES = new Map(types.map((t) => [t.icao, t]));

export function aircraftType(icao: string): AircraftType {
  const t = AIRCRAFT_TYPES.get(icao);
  if (!t) throw new Error(`Unknown aircraft type ${icao}`);
  return t;
}
