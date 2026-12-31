[Documentation](README.md) › Realism

# Realism: real procedures and the simulator

How do airliners and general aviation really work with Delivery, Ground, Tower and Approach - and what of it does the simulator show? This page compares the two, procedure by procedure, with the sources. The numbers the code uses are in the [simulation model](simulation.md), every instruction is in the [phraseology](phraseology.md).

> The sources are public documents, read as a reference: ICAO / EU phraseology (SERA), the UK radiotelephony manual CAP 413, the German radiotelephony rules (NfL), the FAA controller handbook (JO 7110.65), DFS leaflets, SKYbrary. Where no public figure exists (how many crews are not ready at the holding point?), the value is an assumption and marked as one in the simulation model. The simulator is a game: it is not suitable for real training.

- [Clearance and start-up](#clearance-and-start-up)
- [Taxiing](#taxiing)
- [Departures at the runway](#departures-at-the-runway)
- [Arrivals](#arrivals)
- [Turn-arounds](#turn-arounds)
- [Read-backs and mistakes](#read-backs-and-mistakes)
- [Differences by region](#differences-by-region)
- [What the simulator leaves out](#what-the-simulator-leaves-out)
- [Sources](#sources)

## Clearance and start-up

| In reality | In the simulator |
| ---------- | ---------------- |
| The crew asks for its IFR clearance before start-up, by voice or datalink (DCL, PDC); it reads back destination, SID, initial climb and squawk, and the controller has to correct a wrong element [1][4] | Yes. Wrong squawks and wrong initial climbs in the read-back |
| A-CDM: start-up within TSAT -5 / +5 minutes; slot flights take off within CTOT -5 / +10 [9] | Yes, with the TSAT sequence |
| `START-UP AT (time)`, `EXPECT START-UP AT (time)`, `START UP AT OWN DISCRETION` when there is a delay [1] | Yes |
| Crews say the ATIS letter in the first call; an old one is corrected | Yes |

## Taxiing

| In reality | In the simulator |
| ---------- | ---------------- |
| A taxi clearance names the clearance limit and the route; crossing a runway always needs its own clearance [1][3] | Yes |
| `FOLLOW (description of other aircraft)` and `GIVE WAY TO` keep the sequence at junctions [1] | Yes: the crew takes the way of the traffic it follows |
| `EXPEDITE TAXI`, `TAXI SLOWER` [1] | Yes |
| "Hold short" and runway clearances are always read back in full; `roger` is not enough - the controller must ask again [2][3] | Yes, as a mistake to catch (option *Crew mistakes on the ground*) |
| Ground monitors the taxi route, wrong turns happen; the most frequent cause of runway incursions is a missing or misunderstood read-back [8] | Wrong turns, wrong holding points, missing hold short (options); A-SMGCS alerts |
| Busy airports keep the frequencies quiet with silent hand-offs: `MONITOR (unit) (frequency)`, `STANDBY FOR (unit)` - the crew listens and does not call [1][2] | Yes, by you and by the simulator's Ground when departures queue |

## Departures at the runway

| In reality | In the simulator |
| ---------- | ---------------- |
| `REPORT WHEN READY`, `ARE YOU READY`: a crew can be at the holding point without being ready (cabin, performance data after a runway change) [1][2] | Yes |
| Light aircraft do an engine run-up near the holding point | Yes |
| `LINE UP. BE READY FOR IMMEDIATE DEPARTURE`; `TAKE OFF IMMEDIATELY OR VACATE RUNWAY`, `... OR HOLD SHORT OF RUNWAY` [1] | Yes |
| A conditional line-up names the traffic and repeats the condition at the end: `BEHIND LANDING A320, LINE UP AND WAIT BEHIND` [1][4] | Yes |
| Wake turbulence: 2 minutes behind a heavy, 3 behind an A380 (heavy: 2), one more from an intersection [6] | Yes |
| The crew stays with Tower until told otherwise; `WHEN AIRBORNE CONTACT ...` spares a call; `REPORT AIRBORNE` in low visibility [1] | Yes |
| Rejected take-offs, bird strikes, engine start problems | Yes, as rare special events |

## Arrivals

| In reality | In the simulator |
| ---------- | ---------------- |
| Landing clearance only when the runway is, or surely will be, free; else `CONTINUE APPROACH`, `EXPECT LATE LANDING CLEARANCE`, `PREPARE FOR POSSIBLE GO AROUND` [1][2] | Yes |
| United Kingdom: `LAND AFTER` by day behind an aircraft still rolling out; United States: a landing clearance with traffic ahead (`NUMBER TWO, CLEARED TO LAND`) [2][3] | Yes, at Gatwick and the US airports |
| Crews ask for the wind (`WIND CHECK`) in gusts | Yes |
| 1-3 of 1000 approaches end in a go-around, mostly for an unstable approach or an occupied runway; an airliner is back on final after about 10-15 minutes [7] | The crew's own decision at 0.8 % of the approaches (more often than in reality, so that you meet it at all; none with special events *never*); it comes back 8-12 minutes later |
| `TAKE FIRST LEFT`, `VACATE VIA`, `EXPEDITE VACATING`; `REPORT VACATED` in low visibility; the crew may change to Ground only when told: `WHEN VACATED CONTACT GROUND` [1] | Yes |

## Turn-arounds

An airliner earns money in the air: EUROCONTROL counts a median of 52 minutes on the ground for medium jets (31 to 93 for eight out of ten) and 60 to 150 for heavies; low-cost airlines plan 25-30 minutes [5]. In the simulator an arrival stays on its stand and leaves again as its next flight, with ground times by kind of operator. Aircraft that night-stop, and those towed to a remote stand, do not come back in the session.

## Read-backs and mistakes

SERA.8015 (e) lists what must be read back: route clearances, clearances and instructions to enter, land on, take off from, hold short of, cross, taxi and backtrack on any runway, runway in use, altimeter settings, SSR codes, levels, headings, speeds and transition levels. A controller who does not hear a mistake lets it happen. The simulator makes the same ones now and then - wrong squawk, wrong initial climb and, as an option, a wrong holding point, a missing hold short, a wrong frequency - and what follows is what would follow: the crew flies or taxis what it read back.

## Differences by region

| Region | What is different |
| ------ | ----------------- |
| Germany | Clearances with `climb via SID to altitude ...`, conditional line-ups with `behind` twice, start-up by Delivery, pushback by Ground or Apron |
| United Kingdom | `land after`, transition altitude 6000 ft, holding points named like the entries |
| United States | `runway 27, taxi via B`, `cleared for takeoff`, landing clearances in sequence, `heavy` in every transmission, EDCT instead of CTOT, no start-up approval, Class D without an entry clearance |

## What the simulator leaves out

- Two crews and ground staff talk to each other (push-back crew, de-icing coordinator) without you.
- Real minima depend on the state, the runway and the wake turbulence scheme (many airports use RECAT-EU pairs or time-based separation); the simulator uses the ICAO categories.
- Coordination with neighbouring positions is by button, not by telephone.

## Sources

1. ICAO / EU phraseology: Commission Implementing Regulation (EU) No 923/2012 (SERA), Appendix 1 to AMC1 SERA.14001 - https://regulatorylibrary.caa.co.uk/923-2012/Content/SERA%20AMC%20GM/Appendix%201%20to%20AMC1%20SERA%2014001.htm
2. UK CAA: *CAP 413 Radiotelephony Manual*, edition 24 (2026) - https://www.caa.co.uk/publication/download/18165
3. FAA: *JO 7110.65 Air Traffic Control*, chapter 3 (3-7-2 taxi and read-back of hold short instructions, 3-10-6 anticipating separation), 2-4-14 (heavy and super) - https://www.faa.gov/air_traffic/publications/atpubs/atc_html/chap3_section_7.html
4. DFS / NfL: *Bekanntmachung über die Sprechfunkverfahren* (German radiotelephony procedures) - https://www.dhv.de/media/seiten/04_flugbetrieb/LuftraumLuftrecht/Flugfunk/Sprechfunkverfahren.pdf
5. EUROCONTROL: *Standard Inputs for Economic Analyses*, turn-around time - https://ansperformance.eu/economics/cba/standard-inputs/latest/chapters/turnaround_time.html
6. SKYbrary: *Airbus A380 Wake Vortex Guidance* - https://skybrary.aero/articles/airbus-a380-wake-vortex-guidance ; *Mitigation of Wake Turbulence Hazard* - https://skybrary.aero/articles/mitigation-wake-turbulence-hazard
7. Flight Safety Foundation: *Go-Around Decision-Making and Execution Project, Final Report* (2017) - https://flightsafety.org/go-around-final-report-public/ ; SKYbrary: *Missed Approach* - https://skybrary.aero/articles/missed-approach
8. DFS: *Runway incursions at Hannover* (safety information for IFR pilots, 2025) - https://dfs.de/homepage/de/medien/ifr-vfr-informationen/ifr-informationen/16-05-2024-ifr-pilot-infos-2023-24-25/safety-info-haj-runway-incursions-ifr.pdf?cid=j4r
9. EUROCONTROL: *Airport CDM Implementation Manual* (TSAT, CTOT windows) - https://www.eurocontrol.int/publication/airport-collaborative-decision-making-cdm-implementation-manual
