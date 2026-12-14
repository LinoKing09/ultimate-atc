[Documentation](README.md) › Benchmarks

# Benchmarks and release statistics

Every **major release** (1.0, 2.0, ...) gets a statistics section here that shows how much faster, safer and better the simulator has become since the previous major release. Minor releases are measured too, so the trend is visible.

- [How it is measured](#how-it-is-measured)
- [Results by version](#results-by-version)
- [Speech recognition](#speech-recognition)
- [Simulated traffic](#simulated-traffic)
- [Major release statistics](#major-release-statistics)

---

## How it is measured

`npm run benchmark` runs the **release benchmark** (`tests/benchmark.test.ts`): 20 sessions of one hour (runways 25 and 07, seeds 1-10, medium traffic, no special events) with the same simple automatic controller in every version:

- approves pushbacks when nothing taxis within 250 m, sends departures to the runway with the shortest route (`taxi to runway 25`), sends arrivals to their suggested stand, hands departures to Tower when they ask,
- never sequences, never re-routes, never resolves a deadlock.

So the numbers measure the **simulation**, not good controlling: a human controller does much better. They are comparable between versions because the controller and the sessions are always the same. `npm run soak` runs a harder test (since 1.5): every airport, every runway direction, Ground alone and all positions together - at airports with a terminal airspace also Approach alone and every position from Delivery to Approach (since 2.0, with the scripted radar controller of `tests/radarBot.ts`) -, with special events and more heavies in every third session, answered by a more careful scripted controller (`tests/bot.ts`: it waits for opposite traffic, holds pushbacks at the gate while four departures are queueing and resolves conflicts like the AI Ground). It fails on any collision, on any aircraft that has not moved for 20 minutes (stuck for good) and on an arrival under the radar still without an approach clearance 45 minutes after it appeared. Every session starts at a fixed local time on a summer day (by seed 08:00, 13:00, 18:00, 11:00), so a failure can be run again (`SOAK_START=2215` starts every session at 22:15). Options: `SOAK_AIRPORT=EDDK` (one airport), `SOAK_SEEDS=3`, `SOAK_DENSITY=heavy` (default medium), `SOAK_AI_GROUND=1` (also Tower alone, the AI running Ground), `SOAK_HOURS=2` (session length).

| Measure | Meaning |
| ------- | ------- |
| Departures / h | Departures airborne per hour (average of 20 sessions) |
| Arrivals / h | Arrivals parked per hour |
| Collisions, incursions, go-arounds | Total over all 20 hours |
| Deadlock calls / h | Pilot calls "opposite traffic" / "blocked by" per hour (the automatic controller never answers them, so a deadlock keeps calling) |
| Computing time | CPU time per simulated hour (Node.js 22, one core of a 2.1 GHz Xeon). The browser at 8x needs 8 simulated hours per real hour |

## Results by version

Measured on 2026-10-08 with the same benchmark for every version (older versions checked out from git):

| Version | Departures / h | Arrivals / h | Collisions | Incursions | Go-arounds | Deadlock calls / h | Computing time / sim. hour |
| ------- | -------------: | -----------: | ---------: | ---------: | ---------: | -----------------: | -------------------------: |
| 0.1.0   | 4.7  | 3.6 | 11 | 0 | 53 | 16.0 | 1.4 s |
| 0.2.0   | 10.2 | 5.7 | 0  | 0 | 0  | 13.1 | 1.9 s |
| 0.3.0   | 13.0 | 5.1 | 0  | 0 | 0  | 13.9 | 1.9 s |
| 0.4.0   | 13.4 | 5.2 | 0  | 0 | 0  | 10.2 | 13.8 s |
| 0.4.0 + fixes (before 0.5) | 13.6 | 6.0 | 0 | 0 | 2 | 8.9 | 3.7 s |
| 0.5.0   | 12.3 | 6.7 | 0  | 0 | 2  | 8.9  | 3.0 s |
| 0.6.0   | 11.1 | 6.0 | 0  | 0 | 2  | 8.6  | 2.9 s |
| 0.6.1   | 12.8 | 5.5 | 0  | 0 | 1  | 9.0  | 4.0 s |
| 0.6.2   | 12.8 | 5.5 | 0  | 0 | 1  | 9.0  | 3.8 s |
| 0.7.0   | 12.8 | 5.5 | 0  | 0 | 1  | 9.0  | 4.4 s |
| 0.8.0   | 13.3 | 6.3 | 0  | 0 | 0  | 12.0 | 4.3 s |
| **1.0.0** (2026-10-13) | 14.0 | 7.2 | 0 | 0 | 0 | 11.3 | 6.2 s |
| 1.1.0 (2026-10-14) | 14.0 | 7.2 | 0 | 0 | 0 | 11.3 | 3.0 s |
| 1.1.1 (2026-10-14) | 11.7 | 6.6 | 0 | 0 | 0 | 11.1 | 4.3 s |
| 1.2.0 (2026-10-21) | 13.1 | 6.6 | 0 | 0 | 0 | 9.8 | 3.7 s |
| 1.2.1 (2026-10-22) | 13.1 | 6.6 | 0 | 0 | 0 | 9.8 | 4.0 s |
| 1.3.0 (2026-10-22) | 13.1 | 6.6 | 0 | 0 | 0 | 9.8 | 4.1 s |
| 1.3.1 (2026-10-22) | 13.1 | 6.6 | 0 | 0 | 0 | 9.8 | 5.4 s |
| 1.4.0 (2026-10-23) | 13.0 | 6.3 | 0 | 0 | 0 | 10.4 | 3.0 s |
| 1.5.0 (2026-10-30) | 13.1 | 6.5 | 0 | 0 | 0 | 9.7 | 3.7 s |
| 1.5.1 (2026-10-30) | 13.1 | 6.5 | 0 | 0 | 0 | 9.7 | 4.1 s |
| 1.5.2 (2026-10-30) | 13.1 | 6.5 | 0 | 0 | 0 | 9.7 | 3.1 s |
| 1.6.0 (2026-10-31) | 13.1 | 6.5 | 0 | 0 | 0 | 9.7 | 4.9 s |
| 1.7.0 (2026-11-02) | 13.1 | 6.5 | 0 | 0 | 0 | 9.7 | 4.4 s |
| 1.7.1 (2026-11-02) | 13.1 | 6.5 | 0 | 0 | 0 | 9.3 | 4.9 s |
| 1.7.2 (2026-11-02) | 12.7 | 7.0 | 0 | 0 | 0 | 9.7 | 5.3 s |
| 1.7.3 (2026-11-02) | 10.8 | 6.5 | 0 | 0 | 0 | 9.8 | 5.8 s |
| 1.7.4 (2026-11-03) | 10.8 | 6.5 | 0 | 0 | 0 | 9.8 | 3.4 s |
| 1.8.0 (2026-11-04) | 10.8 | 6.5 | 0 | 0 | 0 | 9.8 | 5.2 s |
| 1.9.0 (2026-11-11) | 10.8 | 6.5 | 0 | 0 | 0 | 9.8 | 4.4 s |
| **2.0.0** (2026-11-20) | 10.8 | 6.5 | 0 | 0 | 0 | 9.8 | 4.3 s |
| 2.1.0 (2026-12-14) | 13.3 | 7.7 | 0 | 0 | 0 | 8.3 | 2.9 s |

**Since 0.1** (0.5.0 compared with 0.1.0): 2.6 times as many departures, 1.9 times as many arrivals per hour, no more collisions (11 → 0) and go-arounds (53 → 2) in 20 hours, 44 % fewer deadlock calls. In 0.5.0 the real Stuttgart traffic mix replaced the generic one (more Eurowings and Turkish traffic, fewer small regional jets), which shifts the departure and arrival numbers slightly; the benchmark sessions are otherwise identical. v0.4.0 introduced the crossing-priority rule, which made the simulation about 7 times slower; caching the sampled paths brought it back to 3.7 s per simulated hour (less than 1 % of a CPU core at 1x).

Soak test (0.5.0, 20 h with special events and more heavies in every third session): 11.8 departures and 6.9 arrivals per hour, no collisions, no incursions, 2 go-arounds, 3.9 s computing time per simulated hour. It now runs in CI on every push.

**0.6.0**: A-CDM and CTOTs make the departure flow more realistic, not faster: crews call for pushback 2 minutes before their TSAT instead of at their ready time, 12 % of the departures have a CTOT and wait for it (on the stand via the TSAT, at the holding point if early), and the sequencer spaces start-ups by 90 s. That costs about 1 departure per hour in the benchmark (the automatic controller is still Ground only; Delivery is AI). Soak test 0.6.0: 12.2 departures and 7.2 arrivals per hour, no collisions, no incursions, 2 go-arounds, 3.1 s computing time per simulated hour.

**0.6.1**: the A-CDM fix (TSATs no longer slide later) brings departures up from 11.1 to 12.8 per hour. Arrivals are slightly lower because tows now keep remote stands occupied for 20-40 minutes and slow tows share the apron; the calmer session start also means fewer departures in the first minutes. The automatic controller approves tows like pushbacks (nothing taxiing within 250 m) - tows are new in 0.6.1. Computing time is higher because of the vehicles and the extra checks. Soak test 0.6.1: 11.2 departures and 6.7 arrivals per hour, no collisions, no incursions, 1 go-around, 5.4 s computing time per simulated hour.

**0.6.2** (vehicle radio, radio discipline): same traffic results as 0.6.1. Soak test 0.6.2: 11.3 departures and 6.8 arrivals per hour, no collisions, no incursions, 1 go-around.

**0.8.0** (pilots resolve simple conflicts): an aircraft already in the other one's lane now always goes first, so two aircraft no longer stop nose to nose on a connector like H (stand-offs at intersections dropped from 6 to 0 in the 20 hours). Departures rise from 12.8 to 13.3 and arrivals from 5.5 to 6.3 per hour. Deadlock calls rise from 9.0 to 12.0 per hour because crews who see opposite traffic in time now stop short of the junction between them and call (`opposite traffic on taxiway N ... request instructions`) - the automatic controller never answers, but a controller (or the AI Ground) can now turn one of them off at that junction instead of ordering a tug. Soak test 0.8.0: 12.1 departures and 6.8 arrivals per hour, no collisions, no incursions, 1 go-around, 6.3 s computing time per simulated hour.

**1.0.0** (scenario conditions, tutorials, review fixes): landing aircraft now keep their exit speed until they are behind the holding point instead of creeping at 10 kt inside the runway area. That frees the runway sooner: departures rise from 13.7 to 14.0 and arrivals from 6.8 to 7.2 per hour compared with the state before the review (13.3 / 6.3 in 0.8.0). Computing time is higher (6.2 s per simulated hour) because of the night, weather and closure checks and the extended conflict checks. Soak test (1.0.0): 12.9 departures and 7.0 arrivals per hour, no collisions, no incursions, **2 go-arounds** (before the review fixes: 5) - both caused by the same random rejected take-off (the aircraft blocked the runway, and later its second departure attempt). Without special events no go-around was left in any of the diagnostic runs.

**1.1.0** (P1/P2, de-icing pads, de-icing scenario option): the benchmark sessions do not use de-icing, and the new taxiways and pads do not change a single route - the results are identical to 1.0.0. Soak test (1.1.0): 12.9 departures and 7.0 arrivals per hour, no collisions, no incursions, 2 go-arounds (the same rejected take-off as in 1.0.0). With de-icing (not part of the benchmark; AI Ground and the scripted Tower controller, 5 sessions of 2 h per runway, second hour): 9.4 departures per hour on runway 25 (10.4 without de-icing) and 8.4 on runway 07 (13.6 without) - every departure spends 6-10 minutes on a pad, and on runway 07 the de-iced departures share taxiway N with the arrivals.

The second part of 1.1.0 (Nuremberg, Memmingen, Sylt, runway backtracking; released as 1.2.0 at first and folded into 1.1.0) leaves the benchmark at Stuttgart, where nothing is backtracked and the stand reserve is off - the Ground results are identical (the computing time of 3.0 s instead of 5.8 s comes from a less busy machine, not from the code). The AI Ground now keeps a departure on its stand while its way out would meet opposite traffic; at Stuttgart that changes one route in 20 hours (Tower benchmark: 10.6 instead of 10.5 arrivals per hour). Soak test (1.1.0 with the airports): 12.9 departures and 7.0 arrivals per hour, no collisions, no incursions, 2 go-arounds (the same rejected take-off as in 1.0.0). The new airports are covered by their own tests: one hour per runway direction with a scripted controller, no collisions (Nuremberg as Ground, Memmingen with backtracks, Sylt as the only Tower position).

**1.1.1** (realistic speeds on final, Memmingen after the aerodrome chart, rounded taxiway drawing): arrivals no longer fly the whole final at their approach speed but 160 kt down to 4 NM and then slow down, and Approach spaces them so the spacing is met at the threshold. They take longer from the final approach fix to the runway, so the automatic controller finds fewer gaps for departures: 11.7 instead of 14.0 departures and 6.6 instead of 7.2 arrivals per hour, Tower benchmark 11.3 / 10.2 (11.2 / 10.6). Benchmarked on the commits just before and after the speed change (14.0 / 7.2 and 11.7 / 6.6): the drop comes from it alone; the Memmingen and drawing changes do not touch Stuttgart. Still no collisions, incursions or go-arounds.

**1.2.0** (real-world overhaul, PHX scope style): 13.1 instead of 11.7 departures per hour, arrivals unchanged at 6.6, 9.8 instead of 11.1 deadlock calls per hour; Tower benchmark 11.7 / 9.9 (11.3 / 10.2). Benchmarked on the data commit and on the release: the scope, tag and list changes do not change a single number, the differences come from the data. Flight plans are now drawn destination first and filed via the SID towards it, so the 20 sessions get a different random traffic sample; departures after one another still fly the same exit fix (2 minutes spacing instead of 1) as often as before, a quarter of the time, so the SIDs themselves do not speed up the flow. Automatic routes cross the runway only between K and Y and keep off Z, the stand allocation spreads narrow-bodies over all stands up to code D (without that rule: 13.0 / 6.8, so it is not the cause), and the published TORA values and the new intersections E / G change which entries crews accept. No collisions, incursions or go-arounds. Soak test (1.2.0): 12.1 departures and 7.5 arrivals per hour, no collisions, no incursions, **no go-arounds** (1.1.0: 2, from one rejected take-off that the new traffic sample no longer contains), 11.3 deadlock calls per hour.

**1.2.1** (complete Sylt and Nuremberg layouts, buildings, AIP check of all airports; published as 1.3.0 at first): the Ground and Tower results are identical to 1.2.0 (13.1 / 6.6 and 11.7 / 9.9 per hour, no collisions, incursions or go-arounds); benchmarked on the data commit and on the release. At Stuttgart the buildings are scenery, the published approaches only matter when the ILS fails (never in the benchmark, which has no special events), and the widths, code letter limits and the intersections F / E for runway 07 do not change a single number. The computing time of 4.0 s instead of 3.7 s is within the variation of the machine (3.8 s on the data commit). Soak test (1.2.1): 12.0 departures and 7.5 arrivals per hour (1.2.0: 12.1 / 7.5), no collisions, no incursions, no go-arounds, 11.1 deadlock calls per hour (11.3); it has more wide-bodies than the benchmark, and these now keep off G, E and C (code D after the AIP). Sylt and Nuremberg are covered by their own tests (routes on the new taxiways, the light-aircraft limits, the published approaches) and by the one-hour sessions per runway direction that the test suite runs at every airport.

**1.3.0** (airport menu in the Connect dialog): the simulation is unchanged, the Ground and Tower results are identical to 1.2.1 (13.1 / 6.6 and 11.7 / 9.9 per hour, no collisions, incursions or go-arounds; 4.1 s computing time per simulated hour). Soak test (1.3.0): 12.0 departures and 7.5 arrivals per hour, no collisions, no incursions, no go-arounds, 11.1 deadlock calls per hour.

**1.3.1** (airport menu step by step): the simulation is unchanged, the results are identical to 1.3.0. The computing time of 5.4 s per simulated hour (soak test 6.3 s) comes from the machine: other jobs were running on it during the measurement. Soak test (1.3.1): 12.0 departures and 7.5 arrivals per hour, no collisions, no incursions, no go-arounds, 11.1 deadlock calls per hour.

**1.4.0** (parallel runways, three new airports, METAR and ATIS, hold short and rapid exits as on the charts): slightly fewer arrivals parked (6.3 instead of 6.6 per hour) - arrivals now stop clear of the parallel taxiway after vacating and hold short at the intermediate holding positions, and crews meeting on lanes too close for both wingspans wait; the automatic controller never re-routes them. Computing time is lower (3.0 s per simulated hour): see-and-avoid only checks traffic within reach. Still no collisions, incursions or go-arounds.

**1.5.0** (seven new airports, saved sessions, taking over a busy airport, smoother line-ups): at Stuttgart the Ground results hardly change (13.1 / 6.5 per hour, 9.7 deadlock calls per hour, no collisions, incursions or go-arounds). The Tower benchmark rises from 11.4 to 12.9 departures per hour: slot flights now wait on the stand instead of at the holding point, so they no longer block the queue. Its scripted controller got a fix: it cleared a crossing (or a second take-off) in the same second as a take-off, because `runwayBusy()` only sees a clearance once the crew has read it back - with the new departure flow this happened 3 times in the 20 hours (2 incursions and a separation loss caused by the scripted controller, correctly detected by the simulation). It now waits 15 s after its own runway clearance. Soak test (1.5.0, every airport, runway direction and staffing, one seed): all 52 sessions without collisions or aircraft stuck for good; London Gatwick with three seeds: 11.2 departures and 12.6 arrivals per hour, 5.5 s computing time per simulated hour.

**1.5.1** (lists on the phone): the simulation is unchanged, the Ground and Tower results are identical to 1.5.0 (13.1 / 6.5 and 12.9 / 10.3 per hour, no collisions, incursions, go-arounds or separation losses; 4.1 s computing time per simulated hour).

**1.5.2** (parallel runway use in the ATIS, the runways as a list in the ATIS editor, own selection controls, all hold lines of the charts on the scope): the Ground and Tower results are identical to 1.5.0 (13.1 / 6.5 and 12.9 / 10.3 per hour, no collisions, incursions, go-arounds or separation losses) - Stuttgart has one runway, so the new parallel operation does not apply, and the rest is display. Leipzig in segregated operation is covered by its own test (one hour, landings and take-offs each on their own runway, no collisions).

**1.7.0** (Jackson Hole, low visibility procedures, frequencies per runway, interface themes, reasons for rejected take-offs): the Ground and Tower results are identical to 1.6.0 (13.1 / 6.5 and 12.8 / 10.9 per hour, no collisions, incursions, go-arounds or separation losses; 4.4 s computing time per simulated hour). The benchmark runs without fog and without special events, and the frequencies per runway apply only at München and Leipzig, so none of the simulation changes reach these sessions. The interface themes are display only.

**1.7.1** (CAT II/III holding positions at Stuttgart, Cologne/Bonn, Leipzig/Halle, Nuremberg and Bremen): the benchmark runs without fog, so the CAT II/III positions are never used, but at Stuttgart they are new nodes on the taxiways K, I, H, G, F, E, D, C, B, A, W and Y, which changes the smoothed taxi paths a little: 9.3 instead of 9.7 deadlock calls per hour, Tower benchmark 11.0 instead of 10.9 arrivals handed to Ground per hour; departures and arrivals unchanged (13.1 / 6.5), no collisions, incursions, go-arounds or separation losses. The LVP tests (fog, one hour each at München, Gatwick, Stuttgart, Leipzig/Halle and Cologne/Bonn) find no collisions.

**1.7.2** (radio discipline, pilot voices back, version on the start screen): pilots now leave the controller 5 s to answer after another pilot's call and 2 s after a controller transmission, instead of calling 0.6 s after each other. The calls of a busy minute come in more slowly, which shifts the order in which the automatic controller (it answers every call at once) gets them: 12.7 instead of 13.1 departures and 7.0 instead of 6.5 arrivals per hour - more arrivals get their taxi-in clearance before the next pushback, and 9.7 instead of 9.3 deadlock calls per hour. Tower benchmark 12.8 / 10.9 (12.8 / 11.0). No collisions, incursions, go-arounds or separation losses. The computing time of 5.3 s per simulated hour is partly from the machine: the test suite ran during part of the measurement. The voices, the radio noise and the version display are browser only.

**1.7.3** (SEND waits for the read-back, airtime of the spoken words, fixes for exceptional cases): 10.8 instead of 12.7 departures and 6.5 instead of 7.0 arrivals per hour, 9.8 deadlock calls per hour; Tower benchmark 12.6 / 11.8 (12.8 / 10.9). No collisions, incursions, go-arounds or separation losses. Measured variants on the release code show where the departures go: a pilot's call now counts from its **end** - the automatic controller (it answers 3 s after a call) used to answer while the pilot was still talking, and answers about 4-5 s later now (with the call time at the start again: 12.3 departures per hour); the airtime counted from the spoken words (`Eurowings two two Alpha Sierra` five words, was two) makes the frequency busier (with the old airtime: 11.3); the new rule that crews stop short of a junction before an aircraft standing in their way changes nothing here (without it: 10.8). So the simulation is not slower - the measuring controller answers like a real one now. The soak test of every airport finds no collision and no aircraft stuck for good (before the fixes of this release: three sessions with stuck aircraft, at Memmingen, San Diego and Stuttgart).

**1.7.4** (own speech recogniser, speech recognition back on, loading screen): the simulation is unchanged, the Ground and Tower results are identical to 1.7.3 (10.8 / 6.5 and 12.6 / 11.8 per hour, no collisions, incursions, go-arounds or separation losses; 3.4 s computing time per simulated hour on a less busy machine). The take-over start now runs in pieces for the loading screen with the same result (tested).

**1.9.0** (Approach / Departure prototype at Stuttgart: radar scope, SIDs / STARs / transitions, wind aloft, track hand-overs; Real menu style, performance window, measuring tool): the Ground and Tower results are identical to 1.8.0 (10.8 / 6.5 and 12.6 / 11.8 per hour, no collisions, incursions, go-arounds or separation losses; 4.4 s computing time per simulated hour) - the radar flies aircraft only when you staff Approach, and the changes to the final approach (an arrival above the glide path catches up, an unstable approach goes around) do not touch arrivals that start on the glide path. The radar position itself is checked by its own tests (`tests/radar.test.ts`): an hour of heavy traffic with a scripted Approach controller, every arrival flying its STAR and transition onto the ILS, departures to Center, no collisions; a saved radar session replays exactly.

**2.0.0** (Approach / Departure complete: sequencing aid, tutorial, soak test with the radar; heavier heavy traffic with a busy start; gate holding by the AI Ground; crews that ask for a crossing again and drop a stale "blocked" request; chart checks): the Ground results are identical to 1.9.0 (10.8 / 6.5 per hour, 9.8 deadlock calls per hour; 4.3 s computing time per simulated hour) - the benchmark runs at medium traffic, where neither the new heavy rates nor gate holding (6 departures to a runway already on the way) come into play. Tower benchmark 12.9 / 11.4 instead of 12.6 / 11.8: the changes that reach these sessions are the gate holding of the AI Ground and the crews that ask for a crossing again or call ready after a stale "blocked" request; which of them shifts the numbers was not measured separately. No collisions, incursions, go-arounds, separation losses or missed hand-offs.

**2.1.0** (VFR flights at Stuttgart, Sylt and Jackson Hole, new special events, crew mistakes and radio mishaps as options, traffic by time of day, a new landing roll): 13.3 instead of 10.8 departures and 7.7 instead of 6.5 arrivals per hour, 8.3 instead of 9.8 deadlock calls per hour; Tower benchmark 13.9 / 9.9 instead of 12.9 / 11.4. No collisions, incursions, go-arounds, separation losses or missed hand-offs. The benchmark sessions have no VFR flights, special events, crew mistakes or radio mishaps (all off unless chosen). To find the cause, the benchmark was run on nine commits of this release cycle (the 2.0.0 release gives 10.8 / 6.5 again, so the start time of the sessions does not matter). The gain comes from the **landing roll**: aircraft now touch down at their ground speed instead of their airspeed (12.3 / 7.1) and roll straight to their exit without detours (13.6 / 7.5), so they leave the runway sooner and the automatic controller finds more gaps for departures. The A-CDM sequence per runway and the other ground changes leave the Ground results at 10.8 / 6.3. On the Tower benchmark the same two commits bring the departures to 13.6 per hour and the arrivals handed to Ground down to 10.3 per hour; why fewer arrivals reach Ground was not analysed. The VFR flights and the later changes move the numbers only slightly (13.3-13.4 / 7.4-7.7). Soak test (2.1.0, every airport, runway direction and staffing, three seeds, with VFR flights, 204 h): no collisions, no aircraft stuck for good. The soak test counted one runway incursion: at Sylt, a crossing 2 NM ahead of a Cessna on a slow final. That led to the time-based incursion rule of this release.

**1.8.0** (speech recognition of radio phrases, learning from corrections, `disregard`, MIC and pilot voice fixes): the simulation is unchanged, the Ground and Tower results are identical to 1.7.4 (10.8 / 6.5 and 12.6 / 11.8 per hour, no collisions, incursions, go-arounds or separation losses; 5.2 s computing time per simulated hour). How well the speech recogniser understands: see [Speech recognition](#speech-recognition).

### Tower benchmark (since 0.7)

The same 20 sessions with you as **Tower** (Ground and Delivery run by the simulator) and a simple scripted Tower controller: it clears arrivals to land inside 4 NM when nobody is lined up, clears a departure for take-off when the runway is free, the next arrival is more than 110 s away, the departure spacing is met and its CTOT window is open, hands departures to Radar and arrivals to Ground when they ask, and clears crossings when the runway is free and the next arrival is more than 90 s away - never within 15 s of its own last take-off or crossing clearance (since 1.5: the crew reads a clearance back a few seconds later, and until then the runway does not count as busy).

| Version | Departures / h | Arrivals to Ground / h | Collisions | Incursions | Go-arounds | Separation losses | Missed hand-offs |
| ------- | -------------: | ---------------------: | ---------: | ---------: | ---------: | ----------------: | ---------------: |
| 0.7.0 | 11.4 | 10.1 | 0 | 0 | 0 | 0 | 0 |
| 0.7.x (early hand-off to Tower) | 10.3 | 10.8 | 0 | 0 | 0 | 0 | 0 |
| 0.8.0 | 11.2 | 10.3 | 0 | 0 | 0 | 0 | 0 |
| **1.0.0** (2026-10-13) | 11.2 | 10.5 | 0 | 0 | 0 | 0 | 0 |
| 1.1.0 (2026-10-14) | 11.2 | 10.6 | 0 | 0 | 0 | 0 | 0 |
| 1.1.1 (2026-10-14) | 11.3 | 10.2 | 0 | 0 | 0 | 0 | 0 |
| 1.2.0 (2026-10-21) | 11.7 | 9.9 | 0 | 0 | 0 | 0 | 0 |
| 1.2.1 (2026-10-22) | 11.7 | 9.9 | 0 | 0 | 0 | 0 | 0 |
| 1.3.0 (2026-10-22) | 11.7 | 9.9 | 0 | 0 | 0 | 0 | 0 |
| 1.3.1 (2026-10-22) | 11.7 | 9.9 | 0 | 0 | 0 | 0 | 0 |
| 1.4.0 (2026-10-23) | 11.4 | 9.9 | 0 | 0 | 0 | 0 | 0 |
| 1.5.0 (2026-10-30) | 12.9 | 10.3 | 0 | 0 | 0 | 0 | 0 |
| 1.5.1 (2026-10-30) | 12.9 | 10.3 | 0 | 0 | 0 | 0 | 0 |
| 1.5.2 (2026-10-30) | 12.9 | 10.3 | 0 | 0 | 0 | 0 | 0 |
| 1.6.0 (2026-10-31) | 12.8 | 10.9 | 0 | 0 | 0 | 0 | 0 |
| 1.7.0 (2026-11-02) | 12.8 | 10.9 | 0 | 0 | 0 | 0 | 0 |
| 1.7.1 (2026-11-02) | 12.8 | 11.0 | 0 | 0 | 0 | 0 | 0 |
| 1.7.2 (2026-11-02) | 12.8 | 10.9 | 0 | 0 | 0 | 0 | 0 |
| 1.7.3 (2026-11-02) | 12.6 | 11.8 | 0 | 0 | 0 | 0 | 0 |
| 1.7.4 (2026-11-03) | 12.6 | 11.8 | 0 | 0 | 0 | 0 | 0 |
| 1.8.0 (2026-11-04) | 12.6 | 11.8 | 0 | 0 | 0 | 0 | 0 |
| 1.9.0 (2026-11-11) | 12.6 | 11.8 | 0 | 0 | 0 | 0 | 0 |
| **2.0.0** (2026-11-20) | 12.9 | 11.4 | 0 | 0 | 0 | 0 | 0 |
| 2.1.0 (2026-12-14) | 13.9 | 9.9 | 0 | 0 | 0 | 0 | 0 |

Since the AI Ground hands departures over before the holding point, the scripted controller (which only clears aircraft that have reached the holding point) sees queues on its own frequency that the AI Ground no longer manages; departures dropped by about 1 per hour, arrivals rose slightly. In 0.8.0 the lane priority on the ground brings departures back to 11.2 per hour.

The first run of this benchmark found two problems that were fixed for the release: conflict resolution could send a departure on a detour across the runway (now never chosen by the AI Ground and shown last in the menu), and the AI Ground could not get out of a circle of aircraft blocking each other around a pushback.

## Speech recognition

How well the own speech recogniser understands instructions, measured on 2026-11-03 in Chromium (headless): 10 typical instructions at Stuttgart (push and start, taxi to a holding point via taxiways, take-off and landing clearances, hold short, a frequency change, taxi to a stand, line up, an IFR clearance with SID and squawk, give way), each spoken by two synthetic voices (Piper text-to-speech, US and British English), clean and with white noise at 10 dB signal-to-noise ratio. A transmission counts as understood when the parser gets exactly the same callsign and instructions from it as from the written instruction (after joining back and snapping to the vocabulary, as in the app).

| Recogniser (model vosk-model-small-en-us-0.15) | Clean (of 20) | Noisy (of 20) |
| ---------------------------------------------- | ------------: | ------------: |
| No grammar (any English)                       | 1             | 0             |
| Grammar of radio words (1.7.4)                 | 12            | 9             |
| **Grammar of radio phrases**                   | **20**        | **19**        |
| Radio phrases, large model (en-us-0.22-lgraph) | 18            | 15            |

Typical errors of the word grammar: "feet bird" for Speedbird, "euro in" for Eurowings, "taxi two holding point", "contact tal"; the phrase grammar's one error: the SID name "kunod" heard as "hundred" in noise. The large model needed about 10 s of computing per instruction (the small one about 1 s) and loaded in about 7 s (the small one 2 s). Synthetic voices are cleaner than a real one through a laptop or tablet microphone, so real results will be lower - the comparison between the grammars is what counts.

## Simulated traffic

How many hours of traffic have been simulated while developing and testing the simulator. Since this page exists, every test file reports its simulated hours (`[simulated traffic] ... h` in the test output; a full `npm test` run currently simulates about **36 h**, plus 20 h for the soak test in CI).

| Period | Simulated traffic | Note |
| ------ | ----------------: | ---- |
| v0.1 - v0.4 (development, before counting) | ~100 h | estimate: test suite runs and debugging harnesses |
| after v0.4 (tablet mode, scenarios, briefing, stand fixes) | ~130 h | estimate: test suite runs, debugging, soak tests |
| version benchmark, 2026-10-08 | 120 h | measured: 5 versions x 20 h, plus a repeat of the current version |
| soak tests, 2026-10-08 | 60 h | measured: 3 runs x 20 h |
| 0.5.0 development | ~70 h | estimate: test suite runs (8.5 h each) and debugging |
| 0.5.0 release benchmark and soak test | 40 h | measured: 2 x 20 h |
| 0.6.0 development (systems, conflicts, Delivery) | ~60 h | estimate: test suite runs (about 9 h each) and debugging |
| 0.6.0 release benchmark and soak test | 40 h | measured: 2 x 20 h |
| 0.6.0 - 0.6.1 benchmark and soak runs (bisecting, tuning) | 240 h | measured: 7 benchmark and 5 soak runs of 20 h |
| 0.6.0 - 0.6.1 development | ~135 h | estimate: test suite runs (about 10 h each) and debugging harnesses |
| 0.6.2 - 0.7.0 benchmark, Tower benchmark and soak runs | 160 h | measured: 3 benchmark runs (Ground and Tower) and 2 soak runs of 20 h |
| 0.6.2 - 0.7.0 development | ~60 h | estimate: test suite runs and debugging harnesses |
| after 0.7.0 (Tower benchmark runs while tuning the early hand-off) | 72 h | measured: 3 Tower benchmark runs of 20 h, 3 diagnostic runs of 4 h |
| 0.8.0 development and release (combined positions, opposite traffic, debriefing) | 288 h | measured: 4 benchmark runs and 4 soak runs of 20 h, 3 deadlock analysis runs of 20 h, combined-position test runs (28 h) |
| 0.8.0 development | ~100 h | estimate: test suite runs (about 11 h each) and debugging harnesses |
| Total up to 0.8.0 | ~1680 h | of which 1020 h exactly measured |
| 0.9 / 1.0: benchmark runs (Ground + Tower) | 400 h | measured: 10 runs of 2 x 20 h (after each change, plus comparisons) |
| 0.9 / 1.0: soak tests | 60 h | measured: 3 runs of 20 h |
| 0.9 / 1.0: diagnostic runs (all positions, scenarios, go-around analysis, traces) | ~140 h | estimate from the run lengths |
| 0.9 / 1.0: test-suite runs | ~450 h | estimate: about 30 runs, growing from 9 to 24 h each (one run now simulates 24 h) |
| **Total up to 1.0.0** | **~2730 h** | of which 1480 h exactly measured |
| 1.1: benchmark and soak runs | 160 h | measured: 3 benchmark runs (Ground + Tower) and 2 soak runs |
| 1.1: de-icing diagnostic runs | 160 h | measured: one 1-h and five 2-h comparisons (AI Ground, with and without de-icing) |
| 1.1: test-suite runs and traces | ~130 h | estimate |
| 1.1 (airports): benchmark and soak runs | 160 h | measured: 3 benchmark runs (Ground + Tower) and 1 soak run |
| 1.1 (airports): airport diagnostic runs (EDDN, EDJA, EDXW: 1-h sessions per runway and seed while tuning) | ~150 h | estimate from the run lengths |
| 1.1 (airports): test-suite runs | ~600 h | estimate: about 20 runs of up to 35 h each |
| **Total up to 1.1.0** | **~4090 h** | of which 1960 h exactly measured |
| 1.1.1: release benchmark and the two comparison runs (before / after the speed change) | 120 h | measured: 3 runs of 2 x 20 h |
| 1.1.1: test-suite runs and diagnostics | ~250 h | estimate: about 7 runs of 35 h each, plus the 40 extra speed-profile sessions |
| **Total up to 1.1.1** | **~4460 h** | of which 2080 h exactly measured |
| 1.2.0: release benchmark, two comparison runs (data commit, data commit without the stand pool) and the soak test | 140 h | measured: 3 runs of 2 x 20 h and one soak run of 20 h |
| 1.2.0: test-suite runs and diagnostics (scripted controllers on several seeds, stand allocation, de-icing routes) | ~350 h | estimate: about 10 runs of 35 h each |
| **Total up to 1.2.0** | **~4950 h** | of which 2220 h exactly measured |
| 1.2.1: release benchmark and soak test, and the same on the data commit | 120 h | measured: 2 runs of 2 x 20 h and 2 soak runs of 20 h |
| 1.2.1: test-suite runs (layouts, routes on the new taxiways, approaches) | ~300 h | estimate: about 8 runs of 36 h each |
| **Total up to 1.2.1** | **~5370 h** | of which 2340 h exactly measured |
| 1.3.0: release benchmark and soak test | 60 h | measured: 2 x 20 h and one soak run of 20 h |
| 1.3.0: test-suite runs | ~110 h | 3 runs of 36.5 h |
| **Total up to 1.3.0** | **~5540 h** | of which 2400 h exactly measured |
| 1.3.1: release benchmark and soak test | 60 h | measured: 2 x 20 h and one soak run of 20 h |
| 1.3.1: test-suite runs | ~110 h | 3 runs of 36.5 h |
| **Total up to 1.3.1** | **~5710 h** | of which 2460 h exactly measured |
| 1.4.0 - 1.5.0: release benchmark and the Tower benchmark runs that found the scripted-controller race (8 commits bisected) | 280 h | measured: two full runs (80 h), 10 Tower runs of 20 h |
| 1.4.0 - 1.5.0: soak tests (every airport, from 1.5 on) | ~450 h | measured runs of 52-156 h each, partly estimated |
| 1.4.0 - 1.5.0: test-suite runs and airport diagnostics (seven new airports) | ~1300 h | estimate: about 30 runs of 40 h each, plus diagnostic sessions |
| **Total up to 1.5.0** | **~7700 h** | of which about 2900 h exactly measured |
| 1.5.1: release benchmark (Ground + Tower) and the Tower benchmark runs of this release cycle (bisecting the same scripted-controller race) | 220 h | measured: 2 full runs (80 h), 7 Tower runs of 20 h |
| **Total up to 1.5.1** | **~7920 h** | of which about 3120 h exactly measured |
| 1.5.2: release benchmark, test-suite runs and the Leipzig soak | ~200 h | measured: 40 h benchmark, 4 h soak; test-suite runs (about 40 h each) estimated |
| **Total up to 1.5.2** | **~8120 h** | of which about 3165 h exactly measured |
| 1.6.0: soak tests of every airport (München, the ground-conflict fixes and the rolling take-off; 5 full runs and partial runs while bisecting) | ~1090 h | measured: 5 runs of 174 h, partial runs of 12-48 h |
| 1.6.0: release benchmark and the Tower benchmark comparisons (pushback check) | 200 h | measured: 2 full runs (80 h), 3 runs of 40 h |
| 1.6.0: test-suite runs and diagnostics | ~350 h | estimate: about 8 runs of 40 h each, plus debugging sessions |
| **Total up to 1.6.0** | **~9760 h** | of which about 4450 h exactly measured |
| 1.7.0: release benchmark (Ground + Tower, run twice: before and after the rejected take-off reasons) | 80 h | measured: 2 full runs of 2 x 20 h |
| 1.7.0: test-suite runs | ~120 h | estimate: 3 runs of about 40 h |
| **Total up to 1.7.0** | **~9960 h** | of which about 4530 h exactly measured |
| 1.7.1: release benchmark (Ground + Tower) and the LVP tests (5 airports in fog, run twice) | 50 h | measured: 1 full run of 2 x 20 h, 10 runs of 1 h |
| 1.7.1: test-suite runs | ~120 h | estimate: 3 runs of about 40 h |
| **Total up to 1.7.1** | **~10130 h** | of which about 4580 h exactly measured |
| After 1.7.1: benchmark of the withdrawn release 1.7.2 (Ground + Tower) | 40 h | measured: 1 full run of 2 x 20 h |
| After 1.7.1: test-suite runs | ~80 h | estimate: 2 runs of about 40 h |
| 1.7.2: release benchmark (Ground + Tower) | 40 h | measured: 1 full run of 2 x 20 h |
| 1.7.2: test-suite runs | ~80 h | estimate: 2 runs of about 40 h |
| **Total up to 1.7.2** | **~10370 h** | of which about 4660 h exactly measured |
| 1.7.3: release benchmark (Ground + Tower) and three Ground benchmark variants | 100 h | measured: 1 full run of 2 x 20 h, 3 runs of 20 h |
| 1.7.3: soak tests of every airport (three full runs while fixing, one comparison) | ~560 h | measured: 3 runs of 174 h, 12 h for the comparison at San Diego, partly cut short |
| 1.7.3: test-suite runs and diagnostics | ~400 h | estimate: about 10 runs of 40 h each |
| **Total up to 1.7.3** | **~11430 h** | of which about 5320 h exactly measured |
| 1.7.4: release benchmark (Ground + Tower) | 40 h | measured: 1 full run of 2 x 20 h |
| 1.7.4: test-suite runs | ~120 h | estimate: 3 runs of about 40 h |
| **Total up to 1.7.4** | **~11590 h** | of which about 5360 h exactly measured |
| 1.8.0: release benchmark (Ground + Tower) | 40 h | measured: 1 full run of 2 x 20 h |
| 1.8.0: test-suite runs | ~200 h | estimate: 5 runs of about 40 h |
| **Total up to 1.8.0** | **~11830 h** | of which about 5400 h exactly measured |
| 1.9.0: release benchmark (Ground + Tower) | 40 h | measured: 1 full run of 2 x 20 h |
| 1.9.0: test-suite runs (with the radar tests) and radar diagnostic sessions | ~650 h | estimate: about 15 runs of about 42 h, plus about 20 h of radar diagnostics |
| **Total up to 1.9.0** | **~12520 h** | of which about 5440 h exactly measured |
| 2.0.0: soak tests at medium traffic (every airport, with the radar setups) | 532 h | measured: 2 full runs of 216 h, plus about 100 h of an interrupted one |
| 2.0.0: soak tests with heavy traffic at Cologne/Bonn, Leipzig/Halle and Stuttgart | 388 h | measured: Cologne/Bonn 264 h, Leipzig/Halle 108 h, Stuttgart with the radar 16 h |
| 2.0.0: release benchmark (Ground + Tower) | 40 h | measured: 1 full run of 2 x 20 h |
| 2.0.0: test-suite runs and diagnostics (heavy traffic, runway capacity, dead ends) | ~690 h | estimate: about 14 runs of about 45 h, plus about 60 h of diagnostic sessions |
| **Total up to 2.0.0** | **~14170 h** | of which about 6400 h exactly measured |
| 2.1.0: soak tests of every airport (VFR flights, special events, ground fixes) | 2720 h | measured: 12 runs of 204 h, one of 272 h with many special events |
| 2.1.0: soak runs of single airports and diagnostic runs (Stuttgart, Jackson Hole, Sylt, San Diego and others) | ~1300 h | measured from the run logs |
| 2.1.0: release benchmark (Ground + Tower) and nine benchmark runs on earlier commits (what changed the numbers) | 400 h | measured: 10 runs of 2 x 20 h |
| 2.1.0: test-suite runs | ~1200 h | estimate: about 30 runs of about 40 h |
| **Total up to 2.1.0** | **~19790 h** | of which about 10820 h exactly measured |

From now on each benchmark, soak test and test-suite run adds its measured hours here when results are recorded.

## Major release statistics

### 1.0.0 (released 2026-10-13)

![Release benchmark from 0.1 to 1.0: throughput, safety, deadlock calls and computing time](images/benchmarks-1.0.svg)

Measured on 2026-10-13 (see also the [release report](release-1.0-report.md)). 1.0 is compared with **0.4.0**, the first version with a complete Ground position and the baseline of the release benchmark, and with 0.1.0.

| Measure (release benchmark, 20 x 1 h) | 0.1.0 | 0.4.0 | 1.0.0 | Change since 0.4 |
| ------------------------------------- | ----: | ----: | ------------: | ---------------- |
| Departures airborne / h               | 4.7   | 13.4  | 14.0          | +4 %             |
| Arrivals parked / h                   | 3.6   | 5.2   | 7.2           | +38 %            |
| Collisions (20 h)                     | 11    | 0     | 0             | -                |
| Incursions (20 h)                     | 0     | 0     | 0             | -                |
| Go-arounds (20 h)                     | 53    | 0     | 0             | -                |
| Deadlock calls / h                    | 16.0  | 10.2  | 11.3          | +11 % (crews call earlier since 0.8, see above) |
| Computing time / simulated hour       | 1.4 s | 13.8 s | 6.2 s        | -55 %            |

- **Since 0.1**: 3 times as many departures and twice as many arrivals per hour, no collisions (11 → 0) and no go-arounds (53 → 0) in the 20 benchmark hours.
- **Since 0.4**: Delivery and Tower became playable (alone and combined), with A-CDM, CTOTs, DCL, systems, coordination, night rules, closures, thunderstorms, tutorials and a debriefing - and the simulation still got faster than 0.4 (13.8 → 6.2 s per simulated hour).
- **Tower position** (since 0.7): 11.4 → 11.2 departures and 10.1 → 10.5 arrivals handed to Ground per hour with the scripted Tower controller, never a collision, incursion, go-around, separation loss or missed hand-off.
- **Soak test** (special events, more heavies): 0.5.0 11.8 / 6.9 per hour, 2 go-arounds → 1.0.0 12.9 / 7.0 per hour, 2 go-arounds (both from one rejected take-off), never a collision.
- **Simulated traffic** up to 1.0.0: about **2730 hours** (1480 h exactly measured), see [Simulated traffic](#simulated-traffic).

### 2.0.0 (released 2026-11-20)

![Release benchmark from 1.0 to 2.0: Ground and Tower throughput per version](images/benchmarks-2.0.svg)

Measured on 2026-11-20. 2.0 is compared with **1.0.0**, the previous major release.

| Measure | 1.0.0 | 2.0.0 | Change |
| ------- | ----: | ----: | ------ |
| **Ground benchmark** (20 x 1 h): departures airborne / h | 14.0 | 10.8 | -23 % (since 1.7.3 the controller answers when a call has ended, see above) |
| Arrivals parked / h | 7.2 | 6.5 | -10 % |
| Deadlock calls / h | 11.3 | 9.8 | -13 % |
| Collisions / incursions / go-arounds (20 h) | 0 / 0 / 0 | 0 / 0 / 0 | - |
| Computing time / simulated hour | 6.2 s | 4.3 s | -31 % |
| **Tower benchmark** (20 x 1 h): departures airborne / h | 11.2 | 12.9 | +15 % |
| Arrivals handed to Ground / h | 10.5 | 11.4 | +9 % |
| Separation losses / missed hand-offs (20 h) | 0 / 0 | 0 / 0 | - |
| **Soak test**, medium traffic | Stuttgart, 20 h | 16 airports, 216 h | 0 collisions, 0 aircraft stuck for good in both |
| **Soak test**, heavy traffic | - | Cologne/Bonn 48 h, Leipzig/Halle 24 h | 0 collisions, 0 aircraft stuck for good |
| Airports | 1 | 16 | on every continent of the airport menu |
| Positions | Delivery, Ground, Tower | + Approach / Departure (Stuttgart) | top-down from Delivery to Approach |
| Tutorials | 3 | 4 | + Approach |

- **Since 1.0**: 15 more airports (Germany, Europe, the Americas, Asia, Oceania; FAA phraseology at the US airports), parallel and crossing runways in use at the same time, low visibility procedures with stop bars, weather that changes during the session, saved sessions and take-over starts, the own offline speech recogniser and the pilot voices on by default - and the radar position with SIDs, STARs, RNAV transitions, EuroScope track hand-overs, sector lists, a sequencing aid, STCA and MSAW.
- **Ground benchmark**: fewer movements per hour than 1.0, mostly because the measuring controller has answered like a real one since 1.7.3 (it waits for the end of a call; with the old timing 1.7.3 measured 12.3 departures per hour) and because calls take their real airtime. The simulation needs a third less computing time.
- **Tower benchmark**: 15 % more departures with the same scripted Tower controller, never a collision, incursion, go-around, separation loss or missed hand-off.
- **Soak tests**: the medium soak grew from one airport (20 h) to every airport, every runway direction and every staffing including the radar (216 h); the heavy soak of the large cargo airports found and fixed two crew errors on the way to 2.0. The radar setups count a few separation losses because the scripted radar controller clears every arrival straight onto its transition without sequencing.
- **Simulated traffic** up to 2.0.0: about **14170 hours** (6400 h exactly measured), see [Simulated traffic](#simulated-traffic).
