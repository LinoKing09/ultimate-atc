[Documentation](README.md) › Glossary

# Glossary

Terms used in the simulator and in this documentation. Real-world terms are explained the way the simulator uses them; where the simulator simplifies, the linked page says how.

| Term | Meaning |
| ---- | ------- |
| **A-CDM** | Airport Collaborative Decision Making: airlines, handlers, airport and ATC share their times (TOBT, TSAT, CTOT). See [systems](systems.md). |
| **A-SMGCS** | Advanced Surface Movement Guidance and Control System: surface surveillance plus safety nets (RMCA, CATC) and routing. See [systems](systems.md). |
| **Altimeter** | US name of the QNH, in inches of mercury: "altimeter 2992" (= 1013 hPa). Used at US airports (San Diego). |
| **ATIS** | Automatic Terminal Information Service: recorded broadcast with runway, wind, QNH and approach procedure, identified by a letter (information R). |
| **CATC** | Conflicting ATC clearances: the A-SMGCS alert for clearances that conflict; in the simulator, taxi routes that meet head-on. |
| **Circuit** | The traffic circuit (US: traffic pattern) VFR flights fly beside the runway: upwind, crosswind, downwind (parallel to the runway, against the landing direction), base and final - left-hand or right-hand by the direction of the turns. See [VFR flights](simulation.md#vfr-flights). |
| **Clearance limit** | The point an aircraft is cleared to and must not pass: the destination of a taxi instruction or a hold-short point; in an IFR clearance, the destination airport. |
| **Combined position** | One controller staffing several positions at once (for example Delivery + Ground). |
| **Control zone** | Controlled airspace around an aerodrome from the ground up (CTR; US: Class D surface area): VFR flights need Tower's clearance (US: two-way radio contact) to enter it. |
| **CTOT** | Calculated take-off time: an ATFM slot from the Network Manager; take-off from CTOT -5 to +10 minutes. |
| **DCL** | Departure clearance by datalink instead of voice. |
| **Deadlock** | Two (or more) aircraft that block each other so that none of them can move on by itself - typically two aircraft nose to nose on a taxiway (**head-on**) or each waiting for the other at an intersection. Since 0.8 crews who see opposite traffic in time stop short of the junction between them and ask, so that one can turn off there. Otherwise the pilots report it after 60 s (`we have opposite traffic ahead, request instructions`); only the controller can resolve it (re-route one, *Resolve conflict*, a tug). See [simulation model](simulation.md#pilot-see-and-avoid). |
| **EDCT** | Expect departure clearance time: the US counterpart of the CTOT (the pilots at San Diego say EDCT). |
| **Gridlock** | A deadlock that has spread: several aircraft stuck in a chain behind a deadlock or blocking each other's way out, so that a whole area (a taxiway, an apron exit) stops. Used informally in the changelog for traffic jams of early versions; the simulator itself detects and reports deadlocks. |
| **FAA phraseology** | The radio phraseology of the US (FAA JO 7110.65): "runway 27, taxi via B", "then as filed", runways without a leading zero. See [phraseology](phraseology.md#faa-phraseology-us-airports). |
| **Follow-me** | A car (yellow, "FOLLOW ME" sign) that leads an aircraft to its stand or along a route, for crews unfamiliar with the airport or in low visibility. "Follow the follow-me". |
| **Head-on** | Two aircraft on the same taxiway in opposite directions (routes meeting at more than 135 degrees). Airliners cannot turn around on a taxiway, so it ends in a deadlock unless one turns off in time. |
| **Holding point** | Runway holding position where departures wait before entering the runway (EDDS: A, B, C, D for runway 25; K, Y, I, H, W for runway 07). |
| **IAF** | Initial approach fix: where a STAR ends and the approach begins (Stuttgart: LBU, STG). Without a clearance beyond it the arrival holds there. |
| **ILS / LOC / GP** | Instrument landing system with localizer (lateral guidance) and glide path (vertical guidance). Without them: localizer-only or RNP approaches. |
| **Intercept heading** | A heading given with the approach clearance that meets the final course at about 30 degrees, so the crew can capture the localizer ("turn right heading 220, cleared ILS approach runway 25"). |
| **Incursion** | An aircraft entering the runway without a clearance, or while it is occupied - a serious incident (-50 points). |
| **MSAW** | Minimum safe altitude warning: the radar alert for an aircraft under vectors below the minimum vectoring altitude (MVA). |
| **MVA** | Minimum vectoring altitude: the lowest altitude Approach may vector to (Stuttgart about 4000 ft, FL70 over the Black Forest). |
| **PDC** | Pre-departure clearance: the US datalink clearance (DCL elsewhere). |
| **Proceed** | The instruction word for vehicles ("Follow-me 1, proceed to DCEEO via N, F"); aircraft get "taxi". |
| **Radio discipline** | Only one station talks at a time; after an instruction the addressed station reads back before anyone else calls. |
| **Reporting point** | A point on the ground (a motorway junction, a bridge, a tower) where VFR flights enter and leave the control zone, named with a letter (`S` = SIERRA). |
| **RMCA** | Runway monitoring and conflict alerting: A-SMGCS alert for aircraft approaching an occupied runway. |
| **RNP approach** | Approach with satellite navigation (no ILS needed). |
| **SID** | Standard instrument departure: the published departure route from the runway to the first fix (exit fix) of the flight plan. The simulator uses the real designators; each flight plan goes via the exit fix towards its destination. |
| **Squawk** | The four-digit transponder code (octal digits 0-7) assigned in the IFR clearance. |
| **Stand** | Aircraft parking position. |
| **STAR** | Standard arrival route from the entry fix to the IAF. The simulator flies it as a direct line. |
| **STCA** | Short-term conflict alert: the radar alert for two aircraft that are, or within a minute will be, closer than 3 NM and 1000 ft. |
| **Transition level / altitude** | Below the transition altitude (Stuttgart 5000 ft) levels are altitudes on QNH, from the transition level (FL60 or FL70 by the QNH) flight levels. Levels in between are not assigned. |
| **Touch-and-go** | A landing in which the aircraft does not stop but takes off again at once - circuit training. "Cleared for the option" (US) leaves it to the pilot: touch-and-go, stop-and-go or full stop. |
| **Tow** | Moving an aircraft without its own engines by a tug, e.g. from a contact stand to a remote stand. The tug driver talks to Ground: "request tow ... from stand 14 to stand 45" - "tow approved via ...". |
| **TOBT** | Target off-block time: when the airline expects the aircraft to be ready (the simulator's ready time). |
| **TSAT** | Target start-up approval time from the A-CDM pre-departure sequencer; start-up is approved at the TSAT. |
| **Tug** | Towing vehicle: pushes aircraft off the stand, and turns an airliner around when it is stuck (5-10 minutes in the simulator). |
| **VFR** | Visual flight rules: flying by sight, not on an instrument procedure - here light aircraft entering the control zone via reporting points and flying the circuit (as opposed to the IFR airliners). VFR squawk 7000 (US 1200). |
