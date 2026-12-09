import type { DailyTraffic } from '../core/airport/types';

/**
 * Traffic by time of day (the option *Traffic by time of day*, see `traffic.daily` in the airport data): factors on
 * the departure and arrival rates of the density for each local hour 0-23. 1 is the density chosen - the busy hours;
 * a wave goes above it, quiet hours below, a curfew is 0. The shapes are estimated from typical timetables and the
 * airports' operating hours and night rules: they are not a real schedule.
 */

// Hour (local):                      0     1     2     3     4     5     6     7     8     9    10    11    12    13    14    15    16    17    18    19    20    21    22    23

/**
 * A German airport with a night curfew (Stuttgart, Bremen, Memmingen): the based aircraft leave in a morning wave from
 * 06:00 and come back in an evening wave until the curfew; no movements at night.
 */
export const EUROPE_CURFEW: DailyTraffic = {
  source: 'Estimated: morning departure wave of the based aircraft from 06:00, evening arrival wave until the night curfew',
  departures: [0, 0, 0, 0, 0, 0, 1.5, 1.3, 1.0, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 1.0, 1.0, 1.0, 1.0, 0.9, 0.8, 0.6, 0.3, 0],
  arrivals: [0, 0, 0, 0, 0, 0, 0.2, 0.6, 0.9, 1.0, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 1.0, 1.0, 1.0, 1.0, 1.1, 1.3, 1.1, 0.3],
};

/**
 * Nuremberg: no night ban (quieter aircraft may fly at night) - holiday flights leave from the early morning (some at
 * 03:00), the late arrivals come until midnight.
 */
export const NUREMBERG: DailyTraffic = {
  source: 'Estimated: no night ban - holiday departures from the early morning (some at 03:00), a morning wave at 06:00, late arrivals until midnight',
  departures: [0.2, 0.1, 0.2, 0.3, 0.4, 0.9, 1.4, 1.2, 1.0, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 1.0, 1.0, 1.0, 1.0, 0.9, 0.8, 0.6, 0.4, 0.3],
  arrivals: [0.5, 0.3, 0.2, 0.1, 0.1, 0.2, 0.3, 0.6, 0.9, 1.0, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 1.0, 1.0, 1.0, 1.0, 1.1, 1.2, 1.0, 0.8],
};

/**
 * A hub or a big base with night quotas (München, London Gatwick): busy from the first wave at 06:00 to the last
 * arrivals before midnight, a few early long-haul arrivals before 06:00.
 */
export const EUROPE_HUB: DailyTraffic = {
  source: 'Estimated: hub waves through the day, first departures from 06:00, night quota movements before 06:00 and after 23:00',
  departures: [0.1, 0, 0, 0, 0, 0.2, 1.3, 1.2, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 0.8, 0.5, 0.2],
  arrivals: [0.3, 0.1, 0, 0, 0.1, 0.4, 0.7, 0.9, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.1, 0.9, 0.6],
};

/**
 * Cologne/Bonn: the Eurowings base by day and the UPS hub (with FedEx and DHL) by night - inbound cargo from 21:00,
 * outbound before 06:00.
 */
export const COLOGNE: DailyTraffic = {
  source: 'Estimated: passenger flights by day (morning departure wave), the UPS hub wave at night (inbound 21:00-01:00, outbound 02:00-06:00)',
  departures: [0.4, 0.5, 0.8, 0.9, 0.9, 0.8, 1.3, 1.2, 1.0, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 1.0, 1.0, 1.0, 0.9, 0.8, 0.6, 0.4, 0.4],
  arrivals: [0.8, 0.7, 0.4, 0.3, 0.3, 0.3, 0.4, 0.6, 0.9, 1.0, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 1.0, 1.0, 1.0, 1.0, 1.1, 1.2, 1.1, 1.0],
  cargo: [0.9, 0.9, 0.9, 0.9, 0.9, 0.8, 0.3, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.3, 0.5, 0.7, 0.8],
};

/**
 * Leipzig/Halle: the DHL hub - the inbound wave from 22:00 to 01:30, the outbound wave from 02:00 to 05:00, almost
 * only cargo at night; by day holiday flights and some cargo.
 */
export const DHL_HUB: DailyTraffic = {
  source: 'Estimated: DHL hub waves (inbound 22:00-01:30, outbound 02:00-05:00, almost only cargo), holiday flights and cargo by day',
  departures: [0.3, 0.6, 1.4, 1.6, 1.4, 0.7, 0.5, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.5, 0.4, 0.3, 0.3],
  arrivals: [1.4, 1.3, 0.6, 0.2, 0.2, 0.3, 0.4, 0.5, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.7, 1.1, 1.5],
  cargo: [1, 1, 1, 1, 1, 0.9, 0.5, 0.3, 0.3, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.5, 0.7, 0.9, 1],
};

/** An island airport open by day (Sylt): flights from about 08:00 to 20:00, most around midday. */
export const ISLAND_DAY: DailyTraffic = {
  source: 'Estimated: operating hours by day, most flights around midday',
  departures: [0, 0, 0, 0, 0, 0, 0, 0.3, 0.8, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.8, 0.5, 0.2, 0, 0, 0],
  arrivals: [0, 0, 0, 0, 0, 0, 0, 0.3, 0.7, 1.0, 1.1, 1.1, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 0.7, 0.5, 0.2, 0, 0, 0],
};

/**
 * St. Maarten: island hoppers from the morning, the jets from North America and Europe around midday and in the
 * afternoon (the landings over Maho Beach), little in the evening and nothing at night.
 */
export const CARIBBEAN_DAY: DailyTraffic = {
  source: 'Estimated: regional flights from the morning, the big jets from North America and Europe between 11:00 and 16:00, quiet at night',
  departures: [0, 0, 0, 0, 0, 0, 0.2, 0.5, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.2, 1.1, 1.0, 0.8, 0.6, 0.4, 0.2, 0.1, 0, 0],
  arrivals: [0, 0, 0, 0, 0, 0, 0.1, 0.5, 0.7, 0.9, 1.1, 1.2, 1.2, 1.1, 1.0, 0.9, 0.8, 0.6, 0.5, 0.3, 0.2, 0.1, 0, 0],
};

/**
 * San Diego: no departures in the curfew (23:30-06:30), then the first bank; arrivals all day, the last ones after
 * midnight, red-eye departures to the east before the curfew.
 */
export const SAN_DIEGO: DailyTraffic = {
  source: 'Estimated: departure curfew 23:30-06:30 (first bank at 06:30, red-eyes before 23:30), arrivals until after midnight',
  departures: [0, 0, 0, 0, 0, 0, 0.6, 1.4, 1.2, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 0.8, 0.7, 0.6, 0.6, 0.3],
  arrivals: [0.3, 0.1, 0, 0, 0, 0.05, 0.2, 0.5, 0.8, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 0.8, 0.6],
};

/**
 * Jackson Hole: nothing in the voluntary noise curfew (21:30-07:00, the tower hours as well), the first departures to
 * the hubs at 07:00, arrivals from late morning to the evening.
 */
export const MOUNTAIN_RESORT: DailyTraffic = {
  source: 'Estimated: voluntary curfew and tower hours 21:30-07:00, first departures to the hubs (Denver, Salt Lake City) at 07:00, arrivals from late morning to the evening, business jets by day',
  departures: [0, 0, 0, 0, 0, 0, 0, 1.2, 1.1, 0.9, 0.9, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 0.7, 0.5, 0.3, 0.1, 0, 0],
  arrivals: [0, 0, 0, 0, 0, 0, 0, 0.3, 0.7, 0.9, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 0.8, 0.6, 0.3, 0, 0],
};

/** Phuket: a holiday airport open around the clock - busy all day, long-haul flights at night as well. */
export const HOLIDAY_24H: DailyTraffic = {
  source: 'Estimated: busy all day, long-haul and Asian flights through the night',
  departures: [0.5, 0.6, 0.5, 0.3, 0.2, 0.3, 0.6, 0.9, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 0.8, 0.8, 0.8, 0.7],
  arrivals: [0.6, 0.5, 0.4, 0.3, 0.3, 0.4, 0.6, 0.8, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 0.9, 0.8, 0.7],
};

/** Wellington: domestic commuter peaks in the morning and the late afternoon, the curfew from midnight to 06:00. */
export const NZ_COMMUTER: DailyTraffic = {
  source: 'Estimated: domestic peaks 06:00-09:00 and 16:00-19:00, noise curfew midnight to 06:00',
  departures: [0, 0, 0, 0, 0, 0, 1.2, 1.3, 1.1, 0.8, 0.7, 0.7, 0.7, 0.7, 0.7, 0.8, 1.0, 1.1, 1.1, 0.9, 0.7, 0.5, 0.3, 0.1],
  arrivals: [0, 0, 0, 0, 0, 0, 0.3, 0.9, 1.1, 1.0, 0.8, 0.7, 0.7, 0.7, 0.7, 0.8, 0.9, 1.0, 1.1, 1.1, 1.0, 0.8, 0.5, 0.3],
};

/**
 * Quito and La Paz: a morning wave of domestic departures, flights all day, the long-haul flights and the cargo in
 * the evening and at night.
 */
export const ANDES: DailyTraffic = {
  source: 'Estimated: morning wave of domestic departures, flights all day, international and cargo flights in the evening and at night',
  departures: [0.4, 0.3, 0.2, 0.1, 0.2, 0.6, 1.2, 1.2, 1.0, 0.9, 0.9, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 0.9, 0.9, 0.8, 0.8, 0.7, 0.5],
  arrivals: [0.4, 0.3, 0.2, 0.1, 0.1, 0.2, 0.5, 0.9, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 0.9, 0.8, 0.6],
};
