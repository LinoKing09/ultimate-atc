# Changelog

All notable changes to this project are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- **Everyday airliner procedures**, compared with ICAO, EU, UK, German and FAA rules in the new page [Realism](docs/realism.md). New on the ground and on the runway:
  - **Silent hand-offs**: `monitor tower 118.805` / `standby for tower` - the crew listens there without calling and waits for you. Ground run by the simulator does it too once two departures wait for your runway. `when vacated contact ground`, `when airborne contact radar`, `when ready contact tower`: the crew changes by itself at that moment.
  - **Crews that are not ready**: about 6 % of the airliners (18 % after a short taxi) need another minute or two at the holding point (cabin, take-off data, checklist), light piston aircraft do their engine run-up there. They say so (`negative, we are not ready yet, ...`), the simulator's Tower takes the next one, and they call `now ready for departure`. `are you ready for immediate departure`, `report when ready for departure`, `line up and wait, be ready for immediate departure`.
  - **Tight gaps**: `take off immediately or vacate runway` / `or hold short of runway`; `expedite vacating`, `take first left`, `take second right`, `cross runway 25 without delay`, `report vacated`, `report airborne`; `continue approach, prepare for possible go-around`.
  - `runway 26L, land after the A320` at Gatwick (a United Kingdom procedure: by day, in good visibility).
  - **Wind checks**: in gusts and crosswinds some crews ask for the wind on final; `wind 260 degrees 18 knots gusting 30` on its own answers it (`WIND` in the quick-action bar).
  - **Follow**: `follow the A320 [from your left]` now means taxi behind it to the same runway or apron (it was a give way before); `taxi slower`, `resume normal taxi speed`.
  - **Start-up times**: `start-up at 1435`, `expect start-up at 1435`, `expect 10 minutes delay due traffic`.
  - `heavy` and `super` as part of the callsign: in the first call to each station, at US airports in every transmission. Wake turbulence of the A380 (category J) on departure and approach.
  - `caution jet blast`, `caution work in progress on taxiway N`.
- **Turn-arounds.** An airliner that has parked stays on its stand while there is room and leaves again as its next flight - 25-40 minutes later at a low-cost airline, 75-130 for a wide-body - mostly back to where it came from. The flight plan shows when; the traffic keeps its rate.
- **Go-around on the crew's decision** (special event, 0.8 % of the approaches; scenario event `G`): unstable approach, a flap or gear indication, birds on final - no penalty. After any go-around the airliner is back on final 8-12 minutes later with its callsign and stand, instead of being gone.
- **More read-back mistakes.** A wrong **initial climb** in a clearance read-back (`negative, climb via SID to altitude 5000 feet`). With *Crew mistakes on the ground*: a **missing hold short** (`..., roger` - `read back hold short instructions`) and a **wrong frequency** (`negative, 118.805`; uncorrected, the crew is gone for a minute).
- Aircraft menus with all of these; the short forms of the *Real* menus too.
- Soak test: `SOAK_RUNWAY`, `SOAK_POSITIONS` and `SOAK_FIRST_SEED` run a single runway set, position set or range of seeds.
- **VFR zone crossings.** A new kind of VFR flight crosses the control zone without landing: `Stuttgart Tower, DEABC, Cessna 172, VFR from Schwaebisch Hall to Lahr, 3 minutes before SIERRA, 2800 feet, information Q, request to cross control zone from SIERRA to WHISKEY` (`XING` in the list). Clear the route and, if you like, the altitude: `cleared to cross control zone from sierra to whiskey, overhead, not above 2500 feet, report overhead` (also `cross control zone via sierra and whiskey`; a list of points - Sylt `via hotel whiskey and lima` - is the first point in, the last one out). The flight crosses overhead the aerodrome above the circuit (Stuttgart 2800 ft, Sylt 1500 ft, Jackson Hole 8000 ft), reports `DEABC, overhead` if asked and asks for the frequency change at its exit point. The entry and exit points are at least 90 degrees round the zone apart. Jackson Hole has the Class D transition: `..., request transition to the north` - `transition approved [, at or below 8500]`. The aircraft menu has *Cross control zone* (per exit point, with or without *report overhead*) and *Transition approved*; the simulator's Tower and the soak test's controller clear them.
- **Special VFR.** Below the VFR minima of the control zone - a visibility below 5000 m or a ceiling below 1500 ft (FAA 3 SM and 1000 ft) - VFR flights may only fly with special VFR, down to 1500 m and 600 ft (FAA 1 SM); below that there are none. Fewer VFR flights come (30 %), departures and arrivals only; they ask for it (`..., request special VFR to enter control zone for landing`, `..., ready for departure, via WHISKEY, request special VFR`) and refuse an entry or take-off clearance without it (`unable, the weather is below VFR minima, request special VFR`). Give it with the clearance: `enter control zone via sierra, special VFR`, `special VFR approved, runway 25 cleared for take-off`, FAA `enter left downwind runway 19, maintain special VFR conditions`. **One at a time**: a special VFR clearance while another special VFR flight is in the zone is a warning and costs 15 points; the simulator's Tower holds the others before their point or at the holding point. The flights stay 200 ft below the clouds (a lower circuit). `SVFR` after the ATIS letter and a *Special VFR* row in the briefing show it. In 15 % of the sessions the low overcast of the random weather brings it.
- **Scenario option *Low cloud*** (`L`): mist and an overcast at 700-1300 ft (2000-4500 m) for the whole session - special VFR practice (scenario builder: *Low cloud*, at the airports with VFR flights).
- Soak test: `SOAK_LOW_CLOUD=1` runs every session in low cloud; the report counts the zone crossings and fails on a special VFR clearance while another one is in the zone.

### Changed

- **Cologne/Bonn: exit T of runway 24 also leads right onto D.** Arrivals for the aprons along D and A turned left onto T only, stopped nose to nose with cargo departures coming down T and needed a tug - now they take the way that keeps clear.
- The simulator's Ground no longer routes a departure into the end of an exit where an arrival is about to vacate, or back along the taxiway stretch on which another departure follows close behind.
- Departure spacing behind an A380, and one minute more from an intersection.

### Fixed

- A departure with a medical emergency close to the holding point no longer runs head-on into the departure taxiing right behind it on a single taxiway (Jackson Hole A): the AI Ground sends it back the way that keeps clear of that traffic - turned around on the spot when the way ahead meets it - and the soak test's controller answers the emergency at once (round the loop of D at Jackson Hole) instead of letting it taxi on into the holding point.

## [2.1.0] - 2026-12-14

**VFR flights** come to the simulator: light aircraft fly circuits with touch-and-go, stop-and-go and low approaches, enter and leave the control zone via the reporting points of the visual approach charts, and make local flights at Stuttgart, Sylt and Jackson Hole - with the ICAO and FAA phraseology, a tutorial lesson, traffic information and wake turbulence cautions. New special events (blocked taxiway, bird strike, engine start problems), optional crew mistakes and radio mishaps, traffic by time of day, night restrictions at Memmingen, Jackson Hole and San Diego, and more of the game in the settings.

### Added

- **VFR flights** at Stuttgart and Jackson Hole (option *VFR flights* in the start dialog and the settings, on by default; scenario code option `V`; never in the IFR tutorials). Light aircraft - Cessna 172, Piper Archer, Diamond DA40, Cirrus SR22, registration callsigns like `DEABC` - fly between 07:00 and 20:00 local time: **arrivals** call before the control zone (`Stuttgart Tower, DEABC, Cessna 172, VFR from Schwaebisch Hall, 3 minutes before SIERRA, 2500 feet, information Q, request to enter control zone for landing`) and enter via a **reporting point** (`enter control zone via sierra, not above 3000 feet, report sierra`; without it they orbit before the point), **circuit training** flights fly circuits with **touch-and-goes**, **departures** leave via an exit point and ask for the frequency change at the edge of the zone (`squawk VFR, frequency change approved`, +5), **local flights** come back 20-45 minutes later (via the same point when they can). In the circuit: `join left downwind runway 25`, `make straight-in runway 25`, `report downwind`, `extend downwind`, `turn base now`, `number 2, follow the Cessna on downwind` (the crew keeps its own spacing: it turns base once the traffic is far enough ahead), `make one orbit right`, `cleared touch and go runway 25` (+3), `cleared for the option`, `leave control zone via whiskey`. Jackson Hole uses the FAA forms (no entry clearance in Class D: `enter left downwind runway 19`, `report midfield left downwind`, `left turn southbound approved`, squawk 1200). Stuttgart has the compulsory reporting points W, E, S, L, O of its control zone (after the DVO LuftVO and the VATSIM Germany knowledge base) and a circuit south of the runway (estimated); the aircraft park on apron **GA2** (`taxi to apron GA2`), at Jackson Hole at **the FBO**. The scope draws the reporting points and the circuit, the aircraft menu has the VFR instructions, the lists show the apron instead of internal position ids, the scope numbers the positions of the apron and names it once; airborne, a VFR flight's tag shows the reporting point or the leg of the circuit (`DWN 25 T/G`) instead of an approach. The simulator's Tower clears VFR arrivals in and fits them between the other traffic (extending the downwind; at 4 NM with still no gap an orbit), Tower's timing counts the VFR flights in the circuit, and IFR arrivals come onto the final only behind them. The VFR flights have their own random numbers: with the option off - or a scenario code without `V` - the IFR traffic is exactly as before. See [VFR flights](docs/simulation.md#vfr-flights) and [phraseology](docs/phraseology.md#vfr-flights-tower).
- **VFR tutorial**: a new lesson at Stuttgart as Tower - an arrival via SIERRA, a circuit training flight with a touch-and-go and a departure leaving the zone via WHISKEY.
- **Traffic information.** Tell any aircraft about traffic around it, in any of the parts the phraseology has: `DEABC traffic 2 o'clock, 3 miles, opposite direction, Airbus A320 on final runway 25, 2000 feet[, report traffic in sight]` (also `Cessna on downwind`, `departing runway 25`, `at sierra`, `climbing`, FAA `southbound, Boeing 737, 8500`). The crew looks for the aircraft that fits the description - type, clock position, distance, altitude, where it is - and answers `traffic in sight` if it can see it (an airliner from 4 NM, a light aircraft from 2.5 NM, less in poor visibility) or `looking out` (FAA `looking`); it reports the traffic in sight once it does, or `negative contact` after 30 s if nothing fits. +2 once per pair of aircraft when the traffic is within 5 NM and 1500 ft. As Tower the aircraft menu has *Traffic information* with the phrase ready for each aircraft close by.
- **Wake turbulence caution.** A light aircraft that lands, flies a touch-and-go, stop-and-go or low approach, or takes off less than 2 minutes after a heavier aircraft on the same runway needs `caution wake turbulence[, departing A330]` (also in front of the clearance: `caution wake turbulence, departing A330, runway 25, cleared to land`): +2 with it, without it a warning and a tip in the debriefing. The aircraft menu offers it when it applies.
- **Number of circuits**: `make two more circuits` (`one more circuit`, `make another circuit`, FAA `make one more closed traffic`) keeps a circuit training flight in the circuit - a flight that planned its full stop flies on -, `this will be your last circuit` / `last circuit, full stop` / `make full stop` (FAA `make this a full stop`) ends it with a full stop landing. In the aircraft menu under *Circuits*.
- **Stop-and-go and low approach**: `cleared stop and go runway 25` - the aircraft lands, brakes to a stop on the runway, waits 15 s and takes off again; `cleared low approach runway 25` - it flies down to about 50 ft over the threshold and climbs away without touching down (+3 each, like a touch-and-go). Circuit training crews now and then ask for one themselves (`DEABC, downwind runway 25, for stop and go`); `cleared for the option` leaves it to them. The tag shows `S/G` or `L/A`, the menu has them under *Other clearance*, and the simulator's Tower spaces the circuit with their runway times (100 s, 40 s).
- **How many VFR flights**: the option *VFR flights* is now *Off*, *Few* (half as many), *Normal* (the default) or *Many* (twice as many) - in the start dialog, the settings (also while you play) and the scenario builder; scenario code `V`, `V1` few, `V3` many.
- **Scenario preset *Sunday at the airfield***: light to medium airline traffic from 14:00 local and many VFR flights - circuits with touch-and-go, stop-and-go and low approaches, traffic information and wake turbulence cautions between the airliners. Offered at the airports with VFR data (Stuttgart, Jackson Hole).
- **Blocked taxiway** (special event, about once in 4 hours at the default level; scenario event `T`): airport operations close a stretch of one taxiway between two junctions for 15-30 minutes - a broken-down tug, a fuel spill, debris (FOD), a disabled vehicle: `Airport operations: taxiway H closed between N and M (a fuel spill) for about 20 minutes. Crews refuse routes through it.` The stretch (80-600 m, no holding point or runway exit) always has a way round it without a runway crossing, and mostly lies on a route traffic is taxiing along. It is drawn in red, routes go round it, a `via` list through it gets `unable, taxiway H closed between N and M`, and a crew on your frequency already cleared that way stops 40 m short of it: `a fuel spill on taxiway H ahead, holding position, request new taxi instructions` (with no way round ahead: `no way round ahead, request turn around with a tug and new taxi instructions` - a route that needs the turn is then accepted with a tug). The simulator's positions re-route their traffic at once. Not at airports without such a stretch (Nuremberg, Memmingen, Sylt, St. Maarten, La Paz).
- **Bird strike** (special event, 0.4 % of take-offs and landings at the default level; scenario event `B`): a departure reports it after lift-off and continues (`all engines normal, continuing`) or - 35 %, not while you work Approach - declares PAN PAN with engine vibrations and returns: it comes back on final 8-12 minutes later as an arrival with priority. An arrival reports one after landing. Then the runway is **inspected**: 2 minutes after the report the airport operations vehicle (`OPS INSPECTION` on the scope) drives the runway for 3-5 minutes once nobody is on it - crews refuse to line up or take off, Approach spaces the arrivals 10 NM apart, and an arrival still on final goes around (no penalty).
- **Maintenance notice on the start screen.** While work on the simulator is in progress, a yellow-orange box with a spinning circle in the top right corner of the Connect screen says *Maintenance ongoing* (with a line about the work). It is switched in `public/maintenance.json`, which the start screen reads when it opens - no new code is needed to switch it on or off.
- **Night flying restrictions at Memmingen and Jackson Hole** (scenario option `N`, the *Night shift* preset). Memmingen after the airport's operating hours: scheduled departures until 22:00 local, delayed ones until 23:00, landings until 23:00 and delayed ones until 23:30 - for every aircraft; the night rules can now let delayed departures go after the scheduled ones end (a message at 22:00, the curfew from 23:00). Jackson Hole keeps the airport's voluntary noise curfew (no landings or take-offs 21:30-07:00, also the tower hours): the simulator applies it, and the messages and crews call it the voluntary noise curfew. *Night shift* starts at 21:15 at Memmingen and at 20:45 at Jackson Hole.
- **Traffic by time of day** - only when you choose it (*by time of day* under Traffic in the start dialog, *Traffic by time of day* in the settings, scenario code option `D`; off by default, never in tutorials). The traffic follows the clock at the airport: the density you choose is that of the busy hours, and each local hour has its own factor for departures and arrivals - the morning departure wave of the based aircraft from 06:00, the evening arrival wave before the curfew, quiet hours, nothing in a curfew (Stuttgart, Nuremberg, Bremen and Memmingen 00:00-06:00; San Diego no departures before 06:00). Leipzig/Halle has the DHL night - an inbound wave from 22:00, an outbound wave 02:00-05:00, only freighters - and Cologne/Bonn the UPS hub at night; Phuket stays busy around the clock, Wellington has commuter peaks, St. Maarten its midday jets. The profiles are estimates from timetables and operating hours (`traffic.daily`, `src/data/trafficProfiles.ts`). The toolbar shows the local time with it, switching it in a session plans the next flights again, and the new preset **Rush hour** starts at the airport's busiest hour (Stuttgart 16:00, San Diego 08:00, Leipzig/Halle 02:00). Off, a seed gives the same traffic as before.
- **Hold short after vacating.** Tower can tell a landing aircraft where to stop after vacating: `vacate via F, hold short of S` (FAA: `turn left at B7, hold short of B`, also later in the landing roll). The crew accepts if its exit leads there and it can stop with its tail behind the runway holding point and its nose clear of the taxiway (40 m from its centre line), plans only exits where it can, and reports `runway 25 vacated via F, holding short of S`. Where the taxiway lies too close behind the runway it says `unable to hold short of B at B7, we would not be clear of the runway` - at San Diego B lies only 46-59 m behind the holding points of B5-B9. FAA `remain this frequency` and `stay with me` are understood now (until now `say again`); a crew used to answer a hold short on final with `unable, we are not taxiing`.
- **San Diego: cargo and general aviation ramps.** FedEx and UPS now park on the air cargo ramp (**F1-F5**, the OpenStreetMap positions of taxilane F) and business jets on the general aviation (FBO) ramp along taxiway J (**J1-J5**, drawn by hand, approximate): they taxi in and out there - no pushback, the crews call `request taxi`. The north apron (N1-N10) is now for overflow and overnight parking: the stand of any flight whose own kind of stand is full, and where tugs tow aircraft from the gates. Stands can now be marked as overflow positions (`use: 'remote'`): they come after a flight's own kind of stand and before the cargo stands.
- **US airports: EDCT instead of CTOT.** At San Diego and Jackson Hole a departure slot is an **EDCT** (expect departure clearance time) from the Command Center: the departure list's column, the clearance menu (`..., EDCT 1435`), the hints and the messages say EDCT, and the take-off must be within **5 minutes either side** of it (a CTOT allows -5 / +10 minutes) - a flight that misses it gets a new EDCT. You can say `EDCT 1435` or `expect departure clearance time 1435` (also in a clearance and by voice).
- **San Diego: departure curfew.** With the night flying restrictions of a scenario (`N`, *Night restrictions* in the scenario builder) no aircraft may take off at San Diego between 23:30 and 06:30 local - turboprops neither (San Diego County Regional Airport Authority Code 9.40) - while arrivals keep landing all night. Departures still on the ground at 23:30 are postponed to the morning or taxi back to a stand, crews refuse a take-off clearance in the curfew (`unable, night curfew, departures are not permitted until 0630 local`), and the morning wave is ready for 06:30. The *Night shift* preset now starts 45 minutes before each airport's curfew and describes its rules (Bremen 21:45, Wellington 23:15, San Diego 22:45; Stuttgart unchanged at 22:15).
- **Crews make mistakes on the ground** - only when you choose it (*Crew mistakes on the ground* in the start dialog or the settings, off by default; never in tutorials): about 4 % of the departures you clear to a holding point read back the neighbouring entry of the same runway on the same side of it (`Taxi to holding point C` for B) - correct it within 40 s (`negative, taxi to holding point B`, +5) or the crew taxis there (-10); and with special events about 3 % of your taxi clearances end with a wrong turn: the crew turns onto another taxiway at a junction, stops and reports `sorry, we turned onto taxiway X by mistake, request instructions`.
- **Radio mishaps** - only when you choose it (*Radio mishaps* in the start dialog or the settings, off by default; never in tutorials). **Blocked transmissions**: when crews wait to call, now and then two press the button at the same moment (2 % of such calls, 3 % with three or more waiting, at most one every 30 s; never read-backs or urgent calls). Nobody understands either - the message window shows `(blocked - two stations transmitting at the same time)` and, with the pilot voices on, you hear the squeal of the two carriers. Answer `blocked, say again` (also `station calling, say again`, or `say again` right after it; the button in the message line, ALL STN) and both call again at once, one after the other; unanswered, each calls again after 6-12 s. **Say again**: now and then a crew misses part of a long instruction and asks for it again (`Say again the taxi instructions, Lufthansa 5AB`; 3 % of instructions of 14 words or more, 6 % from 22 words, not twice within 3 minutes) - nothing is executed until you repeat it.
- **Engine start problems** (special event, 2 % of departures at the default level): after the pushback a crew cannot start an engine. Mostly it takes 3-7 minutes: the crew reports `we have a problem with the start of engine number 2, we need about 5 minutes, we will call you back` (status `TECH`), waits where the pushback ended - in the way of others - and calls `engines running, ready for taxi`. In 30 % the engine will not start at all: the crew asks `request tow back onto stand 14` (request `TOW`), you answer `tow back onto stand 14 approved` (also in the aircraft menu), a tug comes within 2-5 minutes, and the flight goes back to maintenance with a new TOBT 20-40 minutes later. The AI Ground approves the tow back on its own.
- **More of the game in the settings** (SETTINGS / F2, with the new parts *Crews and radio* and *Weather and procedures*). **Pilot reminders**: how soon crews and vehicle drivers call again when you do not answer - *Patient* after 2-3 minutes, *Normal* after 60-90 s (as before), *Impatient* after 30-45 s; their other waiting times before a reminder (at the holding point, lined up, holding short) change the same way. **Wrong read-backs**: switch off the wrong squawks in clearance read-backs (and, in the realistic mode, the wrong headings and levels on the radar). **Slot regulations**: *None*, *Some* (about 1 in 8 departures with a CTOT, as before) or *Many* (about 1 in 3). **Wind changes**: off keeps the wind as it is for the whole session. **Pause on incidents**: the simulation pauses by itself on a collision or runway incursion (or also on a go-around). And the **traffic mix** and **wide-bodies** of the session - so far only from a scenario code - can be changed while you play. The defaults are the simulator's behaviour so far, a seed keeps its traffic with every option, and a saved session keeps its options and replays their changes.
- **VFR flights at Sylt** (EDXW): light aircraft park on Apron 4 (`taxi to apron 4`, simulator positions A4/1-4 north of the apron lane, via L and L3) and use the five routes of the control zone at not above 2000 ft - which points are ways in and out depends on the runway in use (the airport's pilot information): with 14 in via NOVEMBER or HOTEL, WHISKEY and out via LIMA or SIERRA 2, SIERRA 1; with 32 in via LIMA, SIERRA 1, SIERRA 2 or ECHO (Hindenburgdamm) and out via NOVEMBER or WHISKEY, HOTEL. **Routes with two points** are flown whole (arrivals on to the inner point before they join, departures over it to the exit point), said in the order flown (`enter control zone via hotel, whiskey, report whiskey`, `leave control zone via whiskey, hotel`) and drawn dotted on the scope; the aircraft menu offers them. Circuits north-east of the runway at 1000 ft (left-hand 14, right-hand 32), away from Westerland; departures 32 keep the runway heading to the west coast (2 NM) before they turn. Positions and circuits are estimated (marked in the airport documentation). New VFR airfields: Wyk auf Foehr, Helgoland, Heide-Buesum, Sankt Peter-Ording, Husum, Flensburg, Sonderborg, Esbjerg, Kiel, Uetersen. Airport data: reporting points get `useByRunway`, `via` and `use: 'via'`, the VFR data `climbOutNm` (see the airport data guide).

### Changed

- **The simulator's Tower no longer lines a departure up in front of one rolling towards it.** It lined the next departure up "behind" a departure already rolling even when that one was still further up the runway, coming towards an intersection entry - after a rejected take-off at Stuttgart a departure at D was lined up while the one from A rolled through, and they collided. It now waits until the rolling one is 50 m past the entry.
- Soak test: it fails when an aircraft taxis into a blocked stretch of taxiway, and counts the taxiway blocks and bird strikes of each session; the scripted Tower gives no take-off clearance while the runway is inspected or an emergency is within 8 NM. The scripted Ground turns a departure stopped short of a blocked taxiway with no way round ahead (`turn around, taxi to runway ...`) and, after a wrong turn, sends a departure returning to a stand to a stand (it sent it to the runway). The summary line gives the session length and the rates per hour with `SOAK_HOURS`.
- **Departures before the circuit.** Once a departure has been ready at the holding point for 90 s, the simulator's Tower extends the downwind of VFR flights that would land within 4 minutes (at 4 NM an orbit), so the departure gets its gap between the IFR arrivals: with many VFR flights at Stuttgart an A330 waited 21 minutes at K while the circuit took every gap.
- **Exit choice: blocked exits.** An aircraft taxiing past the end of an exit no longer counts as blocking it (only one standing or slower than 4 kt), and when every exit a landing aircraft could still make is blocked it keeps them rather than plan one it cannot make - at Jackson Hole 19 an A321 planned A3, right behind its touchdown, because a light aircraft waited behind A1, and taxied back round B1 against the departures. With standard taxi flows a crew no longer brakes hard for an earlier exit against the flow when the exit at the runway end leads on with it (Jackson Hole 19: on to A1 for stand 3, not A2 and south on A head-on into the departures).
- Soak test: `SOAK_VFR=many` (or `few`) sets the amount of VFR flights, and the scripted Tower orders an orbit at the end of the extended downwind, as the simulator's Tower does.
- **Light aircraft roll out slowly.** After touchdown a light aircraft (wake category L, not a business jet) brakes to 20 kt and turns off at the first exit that leads on to where it is going, instead of rolling on to a far exit at speed; to an exit more than 900 m beyond the touchdown (the first one blocked by a departure holding at it) it rolls on at 35 kt. Where the airport has standard taxi flows it takes the first exit from which it taxis on with them, if it makes one.
- **Jackson Hole: one direction on taxiway A.** A is the only parallel taxiway: with runway 19 in use the traffic on it goes north (departures to A4, arrivals from the south end to the ramps), with 01 south (a simulator convention after the layout). The light aircraft for the FBO now roll on to A1 on 19 instead of turning off at A3 and taxiing back south against the departures - they met them nose to nose on A.
- Go-around: an arrival on short final also goes around for an arrival just ahead of it on the same final that has not touched down yet (it will still be on the runway).
- Traffic by time of day: Nuremberg has a profile of its own - it has no night ban, holiday flights leave from the early morning (some at 03:00) and the late arrivals come until midnight (it shared the curfew profile of Stuttgart before); Jackson Hole has no traffic in its voluntary noise curfew (21:30-07:00), the first departures leave at 07:00.
- Departure slots: the message of a new slot names who gives it by region - the Network Manager in Europe, the Command Center at US airports, the Bangkok ATFMU at Phuket, elsewhere flow management (it was the Network Manager everywhere but in the US).
- **Landing roll: touchdown at ground speed.** In the flare the ground speed now falls to the touchdown speed - the final approach speed less 5 kt, less the headwind component of the surface wind (a tailwind adds to it), plus the gust increment the crew keeps to the touchdown - instead of touching down at the full final approach speed in still air. Roll-outs are shorter into the wind and longer with a tailwind. Where the airport has standard taxi flows, crews plan their exit by their stand and brake firmly (2.5 m/s², autobrake medium) for an earlier exit with the flows when it shortens their way by at least 400 m. At San Diego (runway 27) no airliner used to make an exit before B8, a 737-800 braking gently made none at all; now Terminal 1 arrivals make the rapid exit B7 (most regional jets and A320s, a 737-800 six times in ten). San Diego's angled exits B7 and B8 (and B2 for runway 9) are rapid exits now.
- **San Diego: arrivals for Terminal 2 roll on to B10.** Where an airport has standard taxi flows, crews now plan an exit from which they can taxi on to their stand with the flows, if they can make one - also a wide-body that brakes harder because none of the exits it makes normally leads on to its stand. At San Diego with west traffic (runway 27) the arrivals for Terminal 2 and the west remote positions no longer turn off at B7 or B8 and taxi back west on B against the departures: a wide-body vacating at B7 stood with its nose across B, the departures queued behind it, and the two ended up nose to nose (a gridlock in the soak test). At Stuttgart, Cologne/Bonn, Leipzig/Halle and Phuket every exit already leads on with the flows - nothing changes there.
- **San Diego: exits that end against the flow.** The ends of B6, B8 and B9 run beside B heading west: an arrival waiting there for Ground blocked B for the departures taxiing east (a nose-to-nose deadlock with a departure from Terminal 2 East). An exit lane closer than 25 m beside a taxiway with a standard flow now counts as that taxiway: Terminal 2 arrivals roll on to B10.
- Soak test: the scripted controller as Ground holds a departure, like the AI Ground, while an aircraft landing or less than 4 minutes out could vacate along its way the other way (Jackson Hole: A is the only taxiway), lets a crew leave a taxi-out position only while nothing taxis close by (two light aircraft leaving neighbouring FBO positions blocked each other), waits for an aircraft being towed back onto its stand however long the tug takes, and taxies VFR flights only to the GA positions.
- Soak test: the scripted controller checks all traffic coming the other way on a route (not only the first aircraft it meets) and waits for it - traffic that waits behind the aircraft because of it is no reason to wait, traffic in front of it, facing it, is - and approves a tow only when no traffic comes the other way on the tow's route (at most 4 minutes, as for a taxi): at Gatwick it towed an aircraft head-on into taxiing traffic.
- Soak test: radio mishaps are on (the scripted controller answers blocked transmissions, repeats an instruction a crew asks for again and approves a tow back), and `SOAK_EVENT_LEVEL=0-4` sets how often special events happen (default: rare).
- Soak test: every session starts at a fixed local time (by seed 08:00, 13:00, 18:00, 11:00 on a summer day, `SOAK_START=HHMM` for another) instead of the real time of day, so its results can be reproduced - the time of day changes the traffic, the night rules and the slots. An arrival under the radar counts as stuck in the air when it still has no approach clearance 45 minutes after it appeared (one that went around and flies a transition back is on its way). The scripted controllers of the soak test give the take-off clearance only at the holding point, a crossing to an aircraft stopped before a runway, a turnaround to a wide-body that cannot reach its stand forwards, hold a departure's taxi while an aircraft pushes back onto its way or a crew waits on it to return to its stand, hold a runway crossing while traffic comes the other way just behind the runway, and send a go-around back via an RNAV transition.
- **A-CDM start-up sequence per runway**: each runway in use for take-offs has its own TSAT sequence (a TSAT every 2 minutes per runway) - parallel runways now release departures independently instead of sharing one sequence for the whole airport (under heavy traffic with the simulator's positions: München 18 -> 30 departures per hour, with somewhat fewer arrivals - 56 -> 60 movements in all; Leipzig/Halle 25 -> 30 departures).

### Fixed

- Tests: the hand-over test that compares a take-over in pieces with a direct one gives both the same start time (they took the real clock a few seconds apart and could start on either side of a minute, with slightly different traffic).
- Tests: every test gets a 30 s time limit (`testTimeout`). The deployment to GitHub Pages runs the tests too, and on its slower runner a one-hour simulation test without its own limit took more than the default 5 s - the deployment failed, so the site (and the maintenance notice) stayed at the old version.
- A wrong turn caught in time: a crew that got a new route before it noticed its wrong turn reported that wrong turn at the end of the new route instead of parking or reporting at the holding point (it stayed there, asking for instructions). A new route now replaces the wrong turn.
- The simulator's Tower now resolves head-on conflicts of aircraft taxiing on its frequency (as the AI Ground does on its own): a departure handed over on the way to the holding point that turned back to its stand with a medical emergency stood nose to nose with the next departure for good (Stuttgart, you on Approach).
- A crew still in the air answers `contact ground` with `confirm contact Ground, we are still airborne` instead of leaving the Tower frequency before landing.
- Ground: an aircraft that has pushed back and is starting its engines on the taxilane now counts as standing in the way - traffic coming the other way stops at the junction before it instead of meeting it nose to nose (Jackson Hole: a light aircraft against a business jet starting up).
- Ground: the lead-in lines of small stands (a general aviation apron) no longer count as junctions where traffic coming the other way could wait for an airliner - only a junction both aircraft fit into does.

- After a go-around the exit Tower had given with `vacate via` no longer applies to the next landing.
- Tows: a tug no longer tows an airliner from its gate to a business jet position (any stand without pushback used to be a candidate); it tows to an overflow stand or a stand without pushback of the same kind.
- Ground: three or more aircraft waiting for each other no longer stay stuck for good (Nürnberg: one yielding at a junction to an aircraft queueing behind a second, which yielded to the first) - the one yielding to an aircraft that cannot move anyway goes first.
- Landing roll: a crew that cannot make any exit with its normal braking brakes harder for the first one that leads on to its stand, instead of rolling on into a pocket (Sylt runway 32: an A320 rolled onto L, too narrow for it, when D was blocked, and stayed there facing a dead end).
- Landing roll: a crew no longer turns off into traffic coming the other way - an exit whose taxiway an aircraft taxiing out will come along the other way is skipped if another one ahead is left (Memmingen 24: an arrival vacated via N nose to nose with a departure taxiing out on N to its holding point, a deadlock with no way out; it rolls on to R or W now). And braking harder because no exit can be made normally only pays off for an exit from which the way on is shorter than from the runway end (Jackson Hole 19: an airliner braked hard for A2, turned north there, then taxied round the loop at B1 back south into a departure; it rolls on to A1 now).
- Jackson Hole: arrivals vacating at A2 or A3 take the fillet towards their stand (both lead on to A, as the chart shows); A2 only led north, away from the terminal. A2 also meets A head-on, straight towards the ramp (the paved T junction between its fillets, which OpenStreetMap leaves out): an arrival for positions 6-8 no longer taxis round a loop to reach its position between the two fillets.
- Landing roll: crews no longer take an exit from which the way on to the stand (roll-out and taxi) is a detour of more than 400 m compared with a later exit - they roll on; and when no exit can be made with normal braking, of the branches at the runway end the one with the shortest way on is taken (Jackson Hole 19: an arrival turned north at A2, taxied round the loop at B1 and met a departure nose to nose on A).
- A crew's call could be lost when an older call of it, no longer valid, was still waiting for a gap on a busy frequency: after a wrong turn at Stuttgart the crew never reported it and stood on the wrong taxiway for good. A call that no longer applies now gives way to the new one.
- `turn around, taxi ...`: the route preview (and the conflict check behind it) planned the route without the turnaround, so it showed `cannot turn around here` for the very instruction that turns the aircraft; and the message window left out `turn around`.
- After a rejected take-off the crew says in its "runway vacated" call to Tower whether it has to return to the stand or can depart again (Tower without a Ground of its own, or with Ground staffed by you, used to send it back to the runway).
- On a busy frequency an arrival's call to Tower queued behind every start-up, pushback and taxi request: with one controller on Delivery, Ground and Tower at München the queue grew to 15 calls and arrivals reached the runway without a landing clearance (74 go-arounds in the 12 sessions of the soak test, 19 in 2.0.0). An arrival's initial call and short final call now go ahead of the calls made up to 120 s before them (never of calls waiting longer): 18 go-arounds - a longer head start would hold up the ground calls too long under heavy traffic.
- A `cross runway` clearance given at a holding point also released a later crossing of the same runway on the route: at Leipzig/Halle a departure routed out and back across 08R/26L (S1 - H1 ... H5 - S5) crossed again at H5 six minutes later without stopping, in front of a landing aircraft (a collision in the heavy soak test). A crossing clearance is now for that crossing only.
- A flight that missed its CTOT while still taxiing (held up in the queue) got a new slot 20-40 minutes later and then waited at the holding point for all that time, blocking the departures behind it (a wide-body at Gatwick M1). Once it reaches the holding point the ready message to the Network Manager now brings a slot 8-15 minutes later, as for a flight that was ready when it missed its slot.
- A crew that had asked to pass a slot flight and later reported a wrong turn lost that report (the request was cleared once the slot flight had gone): it waited on the wrong taxiway for good.
- Aircraft waiting to cross a runway in use now get a gap from the simulated Approach like waiting departures (6 NM, 8 NM with four or more waiting) - under heavy traffic at Leipzig/Halle arrivals waited for good before runway 08R/26L.
- AI Ground: a head-on conflict whose only ways out lead across a runway (Leipzig/Halle S3 / T under heavy traffic) is resolved across the runway after 5 minutes, as a Ground controller would coordinate the crossing with Tower - it used to stay stuck for good.
- An airliner that could make none of the exits leading on to the stands with normal braking rolled on into a holding area or a pocket it could not get out of (Gatwick J1, a wide-body at the runway end and an A320 vacating north into the J1 loop): the crew now brakes harder (up to 3 m/s²) for the first exit that leads on - a wide-body when no normal exit leads on to its stand, an aircraft over 25 m wingspan when every normal exit leads into such a pocket. The AI Ground gives an arrival whose stand cannot be reached from its exit another free stand.
- A pushback could be cancelled (aircraft towed back) after a new departure had appeared on the stand it left - the two blocked each other for good (Phuket). A stand now stays occupied until the pushback from it is complete (it used to count as free after the first 30 m), so a new departure no longer appears on it while the pushback may still be cancelled (Leipzig/Halle under heavy traffic: a pushback blocked by an arriving aircraft behind it could then not be towed back). `cancel pushback` is refused while the stand is taken all the same (`unable, stand 16 is occupied now`), and the conflict resolution does not offer it then.
- A departure with a medical emergency on the way out no longer turns back head-on into a queue of departures on a single taxiway (Cologne/Bonn A under heavy traffic: no way out for anybody): the emergency happens once there is a way back to a stand - its own or a free one nearby - without traffic coming the other way, and not at all at the holding point. The AI Ground's check for traffic coming the other way now also sees an aircraft right behind on the same stretch of taxiway (it only looked from the next junction on: a crew turning back at the Cologne/Bonn crossing of 06/24 met the wide-body taxiing behind it nose to nose).
- A-CDM: a crew that asked for start-up shortly before its TSAT, but got the approval only after the TSAT had passed (busy frequency), was moved to the end of the sequence - often 25-30 minutes later. A TSAT now stays valid for 5 minutes after it has passed (the A-CDM TSAT window).
- Runway incursion: a crossing in front of a light aircraft on a slow final (a Cessna 2 NM out at 65 kt, almost two minutes away) counted as an incursion, although the simulator's own Tower clears crossings while the next arrival is more than 90 s away. An arrival within 2.5 NM now counts only when it is less than 90 s from the threshold - airliners as before.
- Soak test controller: two aircraft waiting to cross runways towards each other on a single taxiway (Sylt: D between runway 14 at L and runway 24 at A2 - a departure returning to its stand and an arrival) were both cleared after the maximum wait and met nose to nose; it now looks along the whole way on and lets the one that asked first cross first.

## [2.0.0] - 2026-11-20

From a tower simulator with many airports to an **airport and terminal area simulator**: the Approach / Departure position at Stuttgart is complete (one controller can work everything from Delivery to Approach), Cologne/Bonn and Leipzig/Halle hold up under heavy traffic, every airport passes the chart checks, and the pilot voices are on by default. All criteria of the [Road to 2.0](docs/roadmap.md#road-to-20) are met; statistics in [benchmarks.md](docs/benchmarks.md#200-released-2026-11-20).

### Added

- **Flight plan window (FPL)** for every aircraft (*Flight plan (FPL)* in the aircraft menu, `FPL` with *Real* menus): flight rules, type and wake, aerodromes, TOBT / TSAT / CTOT, RFL, route, alternate and remarks - RFL, route, alternate and remarks can be amended - and, for departures, what you **assign** for your next clearance: SID (with its runway), initial climb and squawk (`NEXT` for the next free code). The clearance menu and *Send DCL* use the assigned values, the lists show them (SID, ASSR); the crew acts only on what you say. Invalid values (a code in use, 7700, a SID of a runway not in use) are refused. After take-off a departure climbs to the initial climb of its clearance.
- **Voice-only mode: the crews report it themselves.** No command line any more, no sender in the message window and no flashing tag for a call - you know who called only from what you heard. A rejected take-off (`stopping`), a go-around (`going around`) and a medical emergency (`PAN PAN` three times on the first call to Tower) come only from the crew on your frequency, no system message. Arrivals with a medical emergency now declare it on their first call to Tower in every mode.
- **Sequencing aid on the radar**: every arrival on the final shows the distance to the arrival ahead under its target - amber below the SOP spacing (Stuttgart 6 NM), red below the minimum (3 NM or the wake turbulence minimum). The INBOUND list has the place in the landing sequence of the runway (`SEQ`) and that spacing (`SPC`, `!` below the minimum).
- **München apron entries** N1-N4 and S1-S8 as taxi destinations: `taxi to N3` (also spoken, and in the taxi menu under *Apron entry*) takes an aircraft to the holding position line at the apron entry, where it reports `holding at N3, request further taxi` - shorter instructions in and out of the aprons. Airport data: `apronEntries`.
- **Taxi to a runway entry by its name**: `taxi to A6`, `taxi to entry A6` or `taxi to intersection B10 runway 08R` (also spoken, "taxi to alpha six") is short for `taxi to holding point A6` - handy at München with its many entries; the crew reads back the full form. Only names of runway holding points count, not plain taxiways.
- **Chart checks as a test** (`tests/chartChecks.test.ts`, 2.0 criterion 7): every dead end of the taxi graph at every airport is explained (stand, holding point, pad, closed, parking position, or listed with what the aerodrome chart shows there), and no taxiway is named after a stand. All aprons of OpenStreetMap on the aerodromes were checked against the drawn areas.
- **Soak test with the radar staffed**: `npm run soak` also runs Approach alone and every position from Delivery to Approach at the airports with a terminal airspace (Stuttgart), with a scripted radar controller (`tests/radarBot.ts`: assume, identify, clear for the approach via the transition, slow down a follower too close, transfer and hand-off to Tower and Center). It fails on an arrival that has not landed after 45 minutes, too.
- **Annotations (scratchpad) for every aircraft**: *Annotation* (`NOTE`) in every aircraft menu, or a click on the `RMK` column of the lists, opens a small text field - at most 40 characters, e.g. `EXP RWY 07, WAIT GAP`. The note appears in the aircraft's tag (ground radar and radar) and in the `RMK` column; a click on it edits it, *Clear* removes it. Only a note: the crew does not hear it. A saved session keeps it.
- **Right click without the browser menu**: the browser's context menu no longer opens anywhere in the simulator (text fields keep it for copy and paste).
- **Approach tutorial** (Connect dialog: *Tutorial -> Approach*): a guided first session as Langen Radar at Stuttgart - assume a track Center offers, `identified` and a descent with the QNH, vectors for a downwind, base and intercept with the ILS clearance, the hand-over of the track to Tower, a departure climbed to its release level and handed to Center, and an arrival cleared via the RNAV transition. Steps with a right moment (the turn onto base at 16 NM, the intercept 3 NM before the centre line) show in the panel what to wait for, then *Now!*. Played automatically by the tutorial test like the other lessons.

- **More runways at Cologne/Bonn in the ATIS editor** (VATSIM Germany SOP): **31R + 24** - take-offs 31R, landings 24 on the crossing runway (the highest capacity), and **31R + 31L** - landings on 31L for light and medium aircraft (code C) next to the main runway, with dependent or staggered approaches. Both are optional combinations (also in the scenario builder); the default stays 13L/31R.
- **Crossing runways**: take-offs and landings depend on each other at the intersection - a departure passes it before the next arrival to the other runway is at 1 NM final, else that arrival goes around. The AI Tower plans line-ups and take-offs for it; RMCA warns you.
- **Stop bars in low visibility procedures**: red stop bars at the runway holding points (CAT II/III positions) of the runways in use at the airports with CAT II/III operations. Crews never pass a lit bar, even when cleared - they report `stop bar still lit`. Your line-up, take-off and crossing clearances switch the bar off (default), or switch each one by hand with a click on the ground scope (Settings: *Stop bars*); the AI Tower and Ground switch them with their clearances. A bar lights again once its aircraft is on the runway, or after 90 s.
- Airport data: optional runway combinations with fixed role splits, allowed approach modes and a wingspan limit per runway; runways for landings only (never in use alone).

### Changed

- **Realistic mode (voice only): no routes of the aircraft** on the ground radar and the radar - neither the cleared taxi routes nor the route lines of SIDs, STARs and direct-tos, not even for the selected aircraft; the `ROUTES` button and *Show route* are hidden.

- **Saved sessions say clearly when they come back differently.** A session is rebuilt by replaying it from its start, so one saved by an earlier version of the simulator can differ (e.g. an aircraft at another altitude). The check of the rebuilt traffic now also covers altitudes, headings, cleared levels and frequencies; a session that differs gets a clear note (message window and scope) naming the version that saved it, and the list of saved sessions marks sessions of another version.

- **Heavy traffic is heavier**: *heavy* now means 26 departures and 22 arrivals per hour (was 22 / 18), *medium to heavy* 20 / 17 (was 18 / 15), and both start **busy** with an empty airport: 70 % of an hour's departures on the stands with ready times in the first 15 minutes (first calls 45 s apart), and 2 or 3 arrivals already on final, 7 NM apart (fewer at small airports, wider where the airport needs more spacing) - instead of building up over half an hour.
- **Gate holding by the AI Ground**: with 6 departures to a runway already pushing back, taxiing or waiting, the next one stays on its stand - under heavy traffic the queue no longer fills the taxiways until they lock up.
- **Pilot voices (TTS) are on by default** (tested on the iPad); your stored choice is kept.

### Fixed

- A crew holding short of a runway on its way that was still reading back something when it stopped never asked for the crossing and waited there for good; it now asks after 20 s.
- A crew that had reported "blocked" on the way and then reached its holding point kept that request and never called "ready for departure" (so it was never handed to Tower).
- Gatwick: four stand lead-in lines carried the stand number as a taxiway name (10, 41, 68, 159) - they are unnamed lines on the chart.
- Stuttgart: the aprons of the US Army airfield south of the 07 end are drawn (from OpenStreetMap, not used).

- Follow-me cars were run over: an aircraft taxiing towards a car that holds (or stands) on its way - the one it leads, or any other - drove through it. Aircraft now stop 10 m behind a car in their way and go on once it has driven off.
- A crew stopped for opposite traffic that got an instruction just as its way cleared no longer stays silent: the read-back was dropped together with its waiting "blocked" call, and the frequency was free for others while the controller waited for it.
- Menus (e.g. **DCT** on the radar) seemed not to react: an instruction picked while another crew was still reading back was dropped, with only a line in the message window. It now waits (note *Frequency busy* on the scope) and goes out by itself as soon as the frequency is free.

- Radar: selecting an aircraft no longer starts the hand-over of its track by itself (the quick-action bar ran the `XFER` entry while it built its buttons) - for arrivals not yet cleared for the approach that showed the red note *Tower takes arrivals that are cleared for the approach* every time, for departures it offered the track to Center unasked.
- Radar, take-over start: a departure already above the initial climb (e.g. at 8000 ft) no longer descends back to 5000 ft - the controller before you has cleared it to the release level of its sector and identified it.

- Stands whose lead-in lines pass a neighbour (Cologne/Bonn C01 past C02): no aircraft is put on the neighbour while the stand behind it is occupied any more - it blocked that stand's pushback for good.
- **Köln/Bonn and Leipzig under heavy traffic** (soak test with heavy traffic and Tower alone, the AI running Ground): no collisions, no aircraft stuck for good any more.
  - A new departure no longer appears on a stand while an aircraft moving close by sweeps over it (a B747-8 pushed back from the stand next to it hit it).
  - The planned medical emergency of a departure happens 40 s into the taxi also while the simulator runs Ground: the AI Ground taxis it back to a stand (it used to wait until the aircraft reached your Tower frequency, deep in the queue to the runway, and blocked it).
  - After a rejected take-off the AI Ground taxis the aircraft on (it handed it straight back to Tower because its old route to the holding point was still on record), and the crew reminds Tower that it has vacated like a landed aircraft.

## [1.9.0] - 2026-11-11

### Added

- **Measuring tool on touch screens** (iPad, phone): press and hold an empty place on the radar scope, slide to the end point and lift; from an aircraft *Measure from here* (`MEAS`) in its menu, then tap the end point or another aircraft. A tap on an empty place removes it. With the mouse a second double click on an aircraft now measures between the two targets (the line follows both).

- **Radar, second realism round**:
  - **Hand-over of tracks to Tower and Center like EuroScope**: start the transfer (*Hand-over to ...* / `XFER`), the next controller accepts after a few seconds (tag `>TWR`, then `TWR`), then `contact ...`; a crew sent on without it costs 2 points.
  - **Tag families**: full tags for your tracks, short ones for the others, a detailed one (type / wake, squawk, origin or SID) for the selected or hovered track; tags place themselves so they do not overlap.
  - **Pilot behaviour**: a reaction time of 3-6 s before turns and level changes; in a descent of more than 1000 ft/min the speed comes off only slowly ("go down or slow down").
  - **Read-back errors on the radar - only in the voice-only (realistic) mode**: 5 % of the heading and level instructions are read back wrong and flown that way; repeat the instruction to correct it (+5), otherwise a missed read-back (-10).
- **Push-to-talk blocks the frequency**: while you hold PTT / MIC no pilot starts a transmission.
- **Speech recognition**: spoken numbers for speeds (`one eight zero knots`), `flight level one hundred`, `I L S` / `R N P` spelled, and more mis-hearings of radar phrases corrected (`turn write`, `the send`, `heading to seven zero`, `nots`, `clear ILS`); more radar phrases in the recogniser's grammar.

- **Realism pass for the radar (Approach / Departure)**:
  - **True airspeed and wind aloft**: assigned speeds are indicated airspeeds, the true airspeed grows by 2 % per 1000 ft, and the wind aloft (derived from the surface wind: veering, stronger with height) moves the aircraft - on a heading they drift, on their own navigation and the localizer the crews correct for it. Tags and lists show the ground speed, the speed vector the track; the scope shows the wind at 5000 ft and FL100.
  - **Track hand-over like EuroScope**: Center *offers* each arrival (tag flashing `H/O`) and sends the crew over only after you have assumed the track (click the tag, *Accept hand-off* / `ASSUME`); an offer ignored for 150 s comes anyway (-5).
  - **Sector lists** `INBOUND` and `OUTBOUND` on the radar (levels, cleared levels, ground speed, heading or next fix, approach, distance to go, next sector).
  - **Measuring tool**: double click on the scope or an aircraft for bearing, distance and flying time.
  - Crews kept high near the airport ask: `request descent`.
- **Real menu style at every position**: with *Settings -> Aircraft menus -> Real* the Delivery, Ground and Tower menus are short too (`PUSH`, `TAXI`, `LUAW 25`, `T/O 25`, `LAND 25`, `GND 118.605`).

- **Performance window** (*Settings -> Performance -> Open performance window*, or **F6**): live statistics of the app over the last ~5 seconds - frame rate with a rating, frame time (average, 95 %, maximum), slow frames over 50 ms, how long the simulation and the drawing of the scope take per frame, the real simulation rate against the one set, aircraft, radio messages, scope canvas size, JS memory and processor cores. *Performance -> Overlay* shows a short line with the frame rate and frame times on the scope.

- **SIDs, STARs and RNAV transitions (Approach / Departure, Stuttgart)**: departures fly the waypoints of their SID, arrivals their STAR (TEKSI via BABEG) and - with an approach clearance on their own navigation, or `via LBU 25 transition` - the RNAV transition to final (LBU, BADSO, REUTL, TEKSI for runways 25 and 07: downwind, base, final to UNSER / VATER). Routes after the AIP route descriptions and transition charts (2012 edition, the latest public one) with the published waypoint positions.
- **Routes on the radar** (like EuroScope's "show route"): the selected aircraft shows its route as white lines through the fixes ahead with their names; *Show route* (`ROUTE`) keeps it drawn.
- **Aircraft menus: Simple or Real** (*Settings -> Aircraft menus*): Simple as before (each entry is the full phrase); Real short like EuroScope (`ALT` > `-FL080`, `HDG` > `L` > `L250`, `SPD` > `-200`, `DCT` > `LBU`, `TRANS`, `APP` > `ILS25`) - the full phrase still goes on the radio. Radar menus only for now.

- **Approach / Departure position (prototype, Stuttgart)**: staff **Langen Radar** (EDDS_APP 125.050, with the southern departure sector 119.200) on a **EuroScope-style radar scope** - north up, range rings, the extended centre line with mile ticks, navaids and fixes, the published holdings, targets that move once per radar sweep (4 s) with a history trail and a one-minute speed vector, and EuroScope data tags (callsign; level, trend and cleared level; speed, heading or next fix and the approach clearance) whose items open the level, heading, speed, direct and approach menus. Arrivals are handed over by Center before their entry fix (LBU, TEKSI, REUTL, BADSO; real fix positions) and call `Langen Radar, ..., flight level 128, descending flight level 100, information R`; without vectors they fly the STAR to their IAF (LBU or STG) and hold there. New instructions: `identified`, `turn left heading 250`, `fly heading`, `continue present heading`, `descend altitude 5000 feet, QNH 1013`, `climb flight level 140`, `maintain`, `reduce speed 180 knots`, `no speed restrictions`, `proceed direct LBU`, `hold over LBU`, `cleared ILS / RNP / localizer approach runway 25` (localizer intercept with a standard rate turn; without a heading the crew joins the final on its own), `report established`, `contact Stuttgart Tower 118.805`, `contact Langen Radar 131.300`. Crews query levels in the transition layer and other impossible instructions, report `too high for the approach` and go around from an unstable approach. Departures call after take-off, fly direct to their SID exit fix and go to their Center sector (BAD 131.300, DKB 125.200) with the SOP release levels; go-arounds come back to you. **STCA** (3 NM / 1000 ft, one minute ahead) and **MSAW** (minimum vectoring altitude) alerts, new score items, radar phrases for the speech recogniser, radar buttons in the mobile quick-action bar. Combined with Tower, Ground or Delivery, `RADAR` / **F4** switches between the radar and the ground radar. Without a staffed Approach nothing changes. Sources: OurAirports navaids, published fix positions, VATSIM Germany SOP EDDS (see docs/airports/EDDS.md).

- **Three new scope styles** (*Settings -> Scope style*): **Modern** (a modern A-SMGCS look: slate background, cyan departures, gold arrivals, darkened edges), **Phosphor** (an old radar screen: green on black with glow, scan lines and a slow radar sweep - off with reduced motion) and **Map** (like an aerodrome chart: green grass, grey concrete, yellow-on-black designators, blue departures, brown arrivals). They draw aircraft and tags like PHX.
- **Control modes** (*Settings -> Control -> Instructions*): **Both** (as before: type, speak, use the menus and the quick-action bar) and **Realistic (Beta)**. In the realistic mode instructions are given only by voice: no command line (it only shows what the microphone hears), no SEND / ROGER / SAY AGAIN / ALL STN buttons and no quick-action bar - a large **PTT** button takes their place - and the menus give no instructions; a DCL (PDC) on Delivery, hand-off requests and CATC acknowledgements still work. The lists are no longer filled in from the radio: you enter the request (`TAXI`, `RDY` ...), the ground state (`PUSH`, `TAXI`, `L/U`, `T/O` ...), the clearance flag, where the aircraft is cleared to and the landing clearance yourself by clicking the cells (or in the aircraft's strip menu), and the tags show what you entered. The marks are kept in saved sessions. **Only text** is shown greyed out and follows later.
- **Two new interface themes**: **Glass** (dark slate with translucent, blurred panels and rounded corners, made for Modern) and **Phosphor console** (green on black, made for Phosphor).

### Fixed

- **Deployments to GitHub Pages cancelled**: with both speech models the site was about 170 MB, and GitHub Pages took longer than the 10 minutes of the deployment to sync the files. The public site now serves only the small speech model (about 40 MB, the default); *Large* falls back to it there with a hint (a local build can still have both: `npm run voice-model -- --all`).

- **PTT / MIC only worked when held a second time on the iPad**: Safari lets the audio of the own speech recogniser start only from the release of a tap, not from pressing the button, so the first press recorded nothing. Now every tap, click or key press starts (or resumes) the audio beforehand, the release of PTT / MIC starts it too, and in the realistic mode the speech model loads and the microphone opens at the start of the session (first tap), so the first press records at once. If a press still recorded nothing, a hint says so instead of nothing happening.
- **MIC stopped working with the pilot voices (TTS) on** (iPad): the speech synthesis took the audio over and ended or muted the microphone, which the app kept open between transmissions - it then recorded silence. A microphone that went dead is now noticed (its track ended or muted, or no sound within 0.6 s of the press) and opened again, so the transmission is recorded.
- **Pilot voices cut off mid-sentence** after using MIC / PTT with the pilot voices on: transmissions stopped by a press were still counted as being spoken (Safari reports no end for them), and from three on every new pilot transmission cut off the one being read. Stopped transmissions are now forgotten (and any not reported finished after 30 s).
- **PTT / MIC unreliable with the pilot voices on (iPad)**: taps no longer start the audio or the microphone while a pilot is being read (that cut the voice off), and with the pilot voices on the iPad opens the microphone at every press and lets it go after the transmission, so the speech synthesis cannot silence it. The PTT button says when to speak: **WAIT** while the microphone opens, **TX** while recording.
- **"Nothing was recorded" on the iPad with the pilot voices on**: the pilot voices interrupt the audio the own speech recogniser listens through, and a press of PTT / MIC cannot start it again. The microphone is now also recorded directly while you transmit; when the live audio missed (part of) the transmission, that recording is recognised after the release - the instruction appears a moment later instead of being lost.
- **"line up and wait" heard as "land and wait"** (also "land up and wait", "line and wait", "lined up and wait"): understood as line up and wait.

## [1.8.0] - 2026-11-04

### Added

- **`disregard`**: what was said before it in a transmission is cancelled (ICAO) - `..., disregard` alone sends nothing and clears the command line, `..., disregard, DLH5AB hold position` sends only what follows; spoken (also shown live while you speak) or typed. Both speech recognisers know the word.
- **Speech recognition learns from your corrections**: a recognised instruction you correct - in the command line before sending, or sent again corrected within 30 s - teaches the own and the browser's recogniser the words they keep getting wrong for your voice. A word is replaced once corrected 3 times and in at least 75 % of the times it was heard (a word that is mostly right is never replaced); stored in the browser, *Settings -> Learnt corrections* shows them and forgets them.
- **Large speech model** (optional): *Settings -> Speech model -> Large (128 MB)*, vosk-model-en-us-0.22-lgraph, after a warning - it downloads about 128 MB and, in our tests, was not more accurate and needed several seconds per transmission.

### Changed

- **The own speech recogniser hears radio phrases, not just radio words**: its grammar are the radio phrases of the session - the phraseology in its order and the session's callsigns, holding points, taxiways, stands, runways, frequencies, SIDs and destinations - so inside a phrase the words come only in their order ("feet bird", "taxi two holding point" can no longer come out). Measured with 20 synthesised instructions (two voices) at Stuttgart: 20 of 20 understood exactly (with noise 19 of 20), with the word list before 12 (9), without a grammar 1 (0) - see `docs/benchmarks.md`.
- **Nothing said is lost**: the own recogniser keeps the last 0.35 s before the key press (the callsign is often spoken while the key goes down) and everything said while its model is still loading.

### Fixed

- **MIC sometimes had to be pressed two or more times**: released before the own speech recogniser was ready (the first time, while its model loads and the microphone opens), the transmission was dropped; pressed again while the last one was still being finished, that one was lost; released with the finger slid off the button, it went on recording until the next press. Now what was said is always recognised (the audio is kept until the recogniser is ready), a new press first sends the last transmission, and the release always reaches the button. MIC shows its state: amber (microphone opening), red (recording), dimmed (finishing).
- **iPad: the pilot voices were silent** (since the voices that sang and laughed were left out): the filter also left out Apple's Eloquence voices (Eddy, Flo, Reed, Sandy, Shelley, Rocko, Grandma, Grandpa) - normal voices, and on many iPads the only English ones installed - so a voice that was not installed was chosen, and iOS stays silent then. Now only the effect voices are left out; on iOS only installed voices are used, else the system's default voice; and a voice that has not started speaking after 2.5 s is left out for the session and the text is spoken by the default voice. *Settings -> Pilot voices -> Test* now shows what happened: which voice, how many are usable, whether it started (if it was spoken but not heard: on iPad and iPhone the silent mode mutes the pilot voices).
## [1.7.4] - 2026-11-03

### Added

- **Loading screen** after Connect: the airport, your positions and what is being prepared, with a spinner that keeps turning and, for a take-over start, a progress bar (*Taking over the traffic ... 40 %*) - München with traffic in progress took about 3-4 s with no sign of life. The 20 minutes of the take-over now run in pieces of 60 s (the same result); tutorials and restored sessions use the same screen.
- **Own speech recogniser**: speech recognition no longer needs the browser's (Google / Apple) - by default it runs in the app itself: **Vosk** (Kaldi as WebAssembly, vosk-browser) with the English model vosk-model-small-en-us-0.15 (Apache 2.0), served with the site. It is limited to the **radio vocabulary** of the session as its grammar, so it can recognise nothing but radio words; radio words its model does not know are said with words it knows and joined again (Eurowings = "euro wings", QNH = "q n h", CTOT = "see tot"). The model (about 40 MB) loads at the first transmission and then works offline; the audio stays on the device. *Settings -> Speech recognition*: **Own (offline)** or **Browser**; if the model cannot be loaded, the browser's recogniser takes over. `npm run voice-model` downloads the model for development; the GitHub Pages build fetches it.

### Changed

- **Speech recognition is back on**: `MIC` (in the toolbar next to `TTS`; hold it, or tap to start and again to stop) and the push-to-talk keys (`^` / `` ` ``, Right Ctrl, Insert); *Send voice automatically* and *Recognition accent* are in the settings again.
- **Speech recognition knows the radio vocabulary**: every recognised word that is no word of the radio is replaced by the radio word that sounds most like it (a sound key in the manner of Metaphone: `texi` -> taxi, `charly` -> charlie, `holding paint` -> holding point, two words for one: `a proved` -> approved). The vocabulary is the phraseology the parser understands, the phonetic alphabet and numbers, and from the session the airline radio names, stations, SIDs, destinations and taxiway words - `cleared to Frankfurt` stays. Of the recogniser's alternatives, as heard and as snapped, the one with the most radio words that the parser understands best is used. Where the browser supports contextual biasing (newer Chrome, `SpeechRecognitionPhrase`), the recogniser is told the radio phrases and names to expect. New phrase fixes: `clear for take of` -> cleared for take-off, `line up and weight`, `whole short of`, `clear to land`. (`MIC` stays greyed out until speech recognition is switched on again.)

## [1.7.3] - 2026-11-02

### Added

- **SEND waits for the read-back**: after an instruction SEND is locked (greyed, dashed) until the addressed pilot has read back, at most 5 s after your transmission (was 6 s); a click explains why. **`break break`** in front of a transmission cuts in anyway (`break break DLH5AB hold position`) and unlocks SEND as you type it. Menus and quick buttons wait the same way.

### Changed

- **The radio-discipline pause starts when the reading has finished**: a transmission's airtime is now counted from its spoken form at the pace of the pilot voices (`0.4 s + 0.32 s per spoken word`; `Eurowings two two Alpha Sierra` is five words, was two), the 5 s wait after a pilot's call starts at its end, and at 1x with the pilot voices on the simulation waits for a voice that still reads (at most 3 s). Once the controller answers, the 5 s wait is over (only the 2 s gap for the read-back remains). Scripted and simulated controllers answer from the end of a call.
- **Contact Ground on Tower** for every aircraft that is physically on the taxiways (clear of the runway): also a departure that rolls off after a rejected take-off, or one waiting at a holding point (was: only taxiing aircraft and arrivals).

### Fixed

- **Calls no longer get lost on a busy frequency**: a call that could not get through within 45 s was dropped - for a call made only once (an aircraft stopped at a runway to request crossing it) for good, and the aircraft waited there for the rest of the session with everybody behind it (Cologne/Bonn in fog: one departure in an hour). A call now stays queued while the aircraft still waits where it called from.
- **Rolled out and stuck on the runway**: an aircraft whose exit was blocked (a departure waiting at that holding point) re-planned its roll-out standing still - with a speed limit of zero, so it never moved again and blocked the runway (Memmingen: after a rejected take-off, with the departures behind it). It now rolls on at taxi speed at least.
- **Nose to nose with an arrival at its vacate point**: a departure taxied up to an arrival that stood on the taxiway waiting for its taxi clearance, and the two blocked each other with no junction between them (San Diego, taxiway B). Crews now stop short of the last junction before an aircraft standing in their way facing them, as they do for moving opposite traffic.
- **Resolve conflict: tug turnarounds** were not offered when the aircraft waiting at the holding point the turned aircraft was going to (however far away) lay on its way, or when the way to the next junction led past the other aircraft; the turnaround now keeps clear of the traffic within 250 m and is made on the spot where needed. A freshly turned aircraft is no longer turned straight back by the next resolution (the guard looked at the tug's time, which was cleared when the tug left).
- **Dependent parallel approaches with staggered thresholds** (Leipzig: 0.5 NM): Approach measured the 1.5 NM diagonal to each aircraft's own threshold, so two arrivals could end up side by side on the finals (1.1 NM apart); the stagger is now added.

## [1.7.2] - 2026-11-02

### Added

- **Pilot voices are back** (`TTS` in the toolbar, *Voice* in the settings: on/off with a *Test* button, volume, speed): every pilot transmission is read aloud, each callsign with its own voice.
- **Radio noise** under the pilot voices: a quiet hiss while a pilot transmits, with a short squelch at the end (settings: *Radio noise*, on by default; follows the voice volume).
- Text-to-speech says **runways with their side** (`two six right`, was `two six Romeo`), **altitudes in thousands and hundreds** (`five thousand feet`, `four thousand five hundred feet`) and abbreviations letter by letter (`Q-N-H`, `I-L-S`, `R-V-R`). At high simulation rates, transmissions that are still waiting are dropped, so the voices never fall minutes behind the radio.

### Changed

- **Radio discipline**: after a pilot's call the others wait 5 s before they call (the controller can answer first), and 2 s after a controller transmission (the gap for the read-back) - several requests no longer come in right after each other. Read-backs and urgent reports (`stopping`) do not wait.
- `MIC` is in the toolbar next to `TTS`; it stays **greyed out**: speech recognition is switched off until it has been tested on the iPad.
- The **version** is shown on the start screen (`ULTIMATE ATC v1.7.2` in the Connect dialog), next to the name in the toolbar and in the title of the help window.

### Fixed

- **Pilot voices that sang or laughed**: Apple's effect voices (*Bells*, *Good News*, *Cellos*, *Organ*, *Hysterical* ...) were only left out by their English names; on a device in another language (German: *Glocken*, *Gute Nachrichten*, *Hysterisch* ...) they were used for pilots. They are now recognised by their identifier.
- Pilot voices at a strangely low pitch and slow: for about half of the callsigns the pitch came out as low as 0.4 (a sign error); every pilot now speaks within 0.92-1.08 of the normal pitch.

## [1.7.1] - 2026-11-02

### Added

- **CAT II/III holding positions at every CAT II/III airport**: in fog (low visibility procedures) departures and runway crossings now also wait at the CAT II/III holding positions at **Stuttgart** (every holding point, A-K, W and Y, about 150 m from the runway), **Cologne/Bonn** (runway 13L/31R: A, A1-A5, A7), **Leipzig/Halle** (A1-A9, S1-S10, H1, H5, H7, H8), **Nuremberg** (A, B, C/F, J) and **Bremen** (A, C, D, M), as before at München and Gatwick. The scope draws them faint, and as full bars `K CAT III` in fog. The positions come from OpenStreetMap (`holding_position:type=ILS`). Airport data: `lvpHoldingPoints` also takes a list of nodes, for holding points that taxiways from several sides join behind, each with its own line (Leipzig).

## [1.7.0] - 2026-11-02

### Added

- **Interface themes** (SETTINGS > *Interface theme*): **EuroScope** (the look so far, default), **Midnight** (deep navy blue, cyan accents), **Light** (light grey and white for daylight - goes well with the PHX day scope), **Amber console** (amber on black) and **High contrast** (black, white and yellow, thicker borders). The theme colours the toolbar, the lists, the message area, the command line, menus, dialogs and the Connect dialog; the scope keeps its own scope style, so both combine freely. With a PHX scope style the list callsigns take the departure / arrival colours in every theme; the light grey PHX list windows belong to the EuroScope theme. All interface colours are now tokens in `src/style.css`.
- **Rejected take-off with a reason**: on your Tower frequency the crew says `stopping` at once. The reason comes with the vacated report and the call to Ground (`we rejected take-off due to a bird strike`). You can also ask for it with **`say reason`** (*Say reason* in the Tower and Ground aircraft menus). The reason is one of eight: engine failure warning, bird strike, airspeed disagree, bleed fault caution or tyre pressure warning (the aircraft returns to the stand), take-off configuration warning, cabin door warning or a seat that slid back in the cockpit (it taxis for another departure). After a `stop immediately` the crew asks for another departure.
- **Jackson Hole (KJAC)**: the airport inside Grand Teton National Park at 6451 ft - one runway 1/19 (6300 ft) with the ILS on 19 only, parallel taxiway A with A1-A4 (C off A1 at hot spot 1), eleven positions on the terminal ramp, SIDs ALPIN5 (19) and DIVYD2 (1), Jackson Ground with the clearances and Salt Lake Center, FAA phraseology; SkyWest, United, Delta, American, Alaska and many business jets. After the FAA airport diagram, departure procedures and NASR data (public domain) on OpenStreetMap. See [docs/airports/KJAC.md](docs/airports/KJAC.md).
- **Low visibility procedures (LVP)** with the new scenario option **Fog** (code `F`, preset *Fog*): visibility 150-500 m, runway visual range per runway (`R26R/0225N`), sky obscured at 100-200 ft. With a runway visual range below 550 m or a ceiling below 200 ft LVP are in force: the ATIS says `low visibility procedures in operation` (`LVP IN OPS`) with the runway visual range, the toolbar shows `LVP`, the briefing explains it. Departures and runway crossings wait at the **CAT II/III holding positions** (München A2-A15 / B1-B15, Gatwick J2, H2, G2, C3, M3, A3 - drawn as full bars `A3 CAT III`, the normal holding points faint) and line up from there; Approach spaces arrivals at least 6 NM (8 NM with departures waiting), the AI Tower wants departures airborne 50 s earlier before the next arrival, and everybody taxis at 10 kt at most. Airport data: `lvpHoldingPoints`.
- **Frequencies per runway**: München Ground and Tower work on their northern and southern frequencies (Ground 121.980 / 121.830, Tower 118.705 / 120.505), Leipzig Tower on 121.105 / 125.955 for the northern runway - the aircraft of each runway are sent to and read back their own one (`contact tower 120.505`), the toolbar shows both, and either reaches the position (airport data: `runwayFrequencies`).

### Fixed

- **Quick-action bar on the phone**: a tap on a button (e.g. TAXI) sometimes did nothing and had to be repeated - the bar replaced all its buttons whenever one of them changed its state (GIVE WAY, RESOLVE, HOLD / CONT coming and going while traffic moves), and a button replaced between finger down and finger up never gets the tap. The buttons now stay and only change their state; the bar is rebuilt only for another aircraft or position.
- The **Taxi to** menu opens faster at large airports: the *hold short of* limits of a route are worked out when its sub-menu opens, and the holding points of runways not in use for take-offs are under *Other runways* (at München the menu worked out about 140 routes before it appeared).
- München documentation: A-CDM is in use (it said not modelled).
- Fog: the runway visual range now always stays below the LVP limit (it could reach 750 m with the sky obscured at 200 ft - no LVP, depending on the time of day; this also broke the deployment of the web version).

## [1.6.0] - 2026-10-31

### Added

- **Rolling take-off**: an aircraft cleared for take-off at the holding point or while lining up no longer stops on the runway first - once aligned with the centre line it rolls straight into the take-off, or slows down a little first (4-7 kt), each crew its own way.
- **München (EDDM)**: the Lufthansa hub with two parallel 4 km runways used at the same time for take-offs and landings and **independent parallel approaches**. The runway follows the direction (AIP): departures to the north and north-east from the northern runway, to the south from the southern one, to the north-west from 26L or 08L; arrivals from the north on the northern runway, from the south on the southern one. All holding points of the aerodrome chart (A1-A15, B1-B15; CAT II/III positions drawn as hold lines), the intersection take-offs, the high-speed turn-offs of the HIRO procedure (crossing each other before the runway), 221 stands of the AIP list at Terminal 1, Terminal 2 and its satellite, general aviation and cargo, 16 RNAV SIDs per runway, Lufthansa-heavy traffic at twice Stuttgart's rate. See [docs/airports/EDDM.md](docs/airports/EDDM.md).
- Airport data: parallel runways can assign the runway by direction (`departureSectors` / `arrivalSectors`: the bearing of the destination or origin); `buildLayout` options `maxStripM` and `stripsAlongTaxiway` for long high-speed turn-offs.
- The parser reads taxiway designators with a word the airport has (München **B12WEST**): typed `B12WEST`, spoken `bravo one two west`.

### Fixed

- **Resolve conflict** (and the AI Ground) no longer offers a way out that the crew would fly straight through the other aircraft: a re-route is checked as the crew reads it, including its first stretch, and for two aircraft that block each other nose to nose the tug turnaround is offered as well (was: only when there was no re-route at all). A turnaround must not lead into other traffic (it turned the middle one of three aircraft on a taxiway into the one behind it), and nothing is resolved while the aircraft one is stuck behind moves off or within a minute of a tug turnaround (a departure was turned around just as its way cleared). Two aircraft nose to nose on an apron lane with unnamed links beside them (München apron 3) were stuck for good.
- The AI Ground also holds a pushback while the next 400 m of a taxiing aircraft's route run past the **lane in front of the stand** (where the pushback ends up, up to 150 m from the stand) - at München apron 3 (125 m) it pushed an aircraft into the way of an arrival.

## [1.5.2] - 2026-10-30

### Added

- **All holding position lines of the charts on the scope**: besides the runway holding points the scope draws the other holding positions OpenStreetMap maps - CAT II/III holding points, those of a runway that is not used, intermediate holding positions - as thin, faint bars with their designator (London Gatwick J2-J7, H2 / H3, G2 / G3, C3, A2 / A3, M3; Wellington Z1-Z6). Drawn only.
- **Parallel runway operation in the ATIS** (first step towards 1.6): with parallel runways the ATIS editor sets how they share the traffic - **mixed** (take-offs and landings on both), **segregated** (landings on one, take-offs on the other) or **semi-mixed** (one mixed, the other for take-offs only), each way round - and the approach mode - **independent**, **dependent** (1.5 NM diagonal between the finals) or **staggered** (3 NM); modes the runway spacing does not allow (ICAO: 1035 m independent, 915 m dependent) are greyed out. The ATIS says it (`arrival runway 26R, departure runway 26L`, D-ATIS `ARR RWY 26R` / `DEP RWY 26L`, `independent parallel approaches in progress`; FAA `simultaneous parallel approaches in use`), the toolbar shows `ARR 26R DEP 26L`, and the simulation follows it: Approach puts arrivals only on the runways for landings and spaces the finals after the chosen mode, departures get a runway for take-offs, a new operation re-assigns the departures on their stands and the arrivals further out, Delivery's crews query a SID of a runway for landings only.

### Changed

- **ATIS editor: the runways as a list** instead of drop-down lists - one row per runway with check boxes *In use*, *Landings* and *Take-offs* (mixed, segregated and semi-mixed operation follow from them), the head-/tailwind and crosswind, the approach and the TORA of each runway; the approach mode as buttons, the information letter as a stepper (◀ / ▶, arrow keys or the letter).
- **No more browser drop-down lists**: few choices are buttons (settings: data tags, scope orientation, scope style; scenario builder: runway in use), longer lists open the app's own list (recognition accent, scheduled event), with arrow keys, Enter and Escape.
- The speed vector line in front of an aircraft on the ground shows only above 40 kt (take-off and landing roll), no longer while taxiing (was 20 kt).
- An aircraft lined up and waiting (without a take-off clearance) now keeps another departure from lining up only when it stands less than **100 m** behind that one's runway entry (was 150 m).

## [1.5.1] - 2026-10-30

### Fixed

- **Lists on the phone**: dragging the departure and arrival lists by the title bar works with the finger (the browser no longer takes the gesture for scrolling), and an expanded list can be collapsed again - its `_` button lay under the other, collapsed list or outside the screen. The list touched last now lies on top, a list is never wider than the screen (the table scrolls inside it), lists stay on the screen when dragged or when the phone is turned, and a tap on the title bar collapses or expands a list on touch screens.

## [1.5.0] - 2026-10-30

### Added

- **London Gatwick (EGKK)** - the busiest single runway in the world, the first airport in the United Kingdom: runway 08R/26L (3317 m, both thresholds displaced) with up to 55 movements an hour (traffic 1.4 times Stuttgart's per density step), departures from M1, A1, B1, C1 (26L) and J1, H1, G1 (08R) with the take-off runs of the AIP, the rapid exits ER, FR, GR and D, CR, BR; the standby runway 08L/26R drawn (arrivals cross it without a clearance); J along the north side, K and L between the piers, the South Terminal (Piers 1-3) and the North Terminal (Piers 4-6) with all 187 stands of the AIP stand list, remote and cargo stands. Gatwick Delivery, Ground, Tower and Director; the RNAV SIDs X from 26L and Z from 08R to twelve fixes. Traffic of easyJet, British Airways, Wizz Air UK, TUI, Jet2, Vueling, Emirates, Qatar, Turkish, WestJet, Cathay Pacific, JetBlue and others (new operators EZY, WUK, TOM, EXS, ICE, TAP, RAM; 22 new destinations). Built from OpenStreetMap and the UK AIP (NATS); stand sizes estimated. See `docs/airports/EGKK.md`.
- OpenStreetMap import: runway parts before a displaced threshold mapped as ways of their own without a `ref` (`runway=displaced_threshold`) take the `ref` of the runway they continue.
- **Continue taxi on Tower**: the Tower menu has *Hold position* and *Continue taxi* for every aircraft taxiing on its frequency (vacated arrivals and crossings too, not only departures), and `CONT` in the mobile quick-action bar of the Tower also means *continue taxi* on the ground after `hold position` or a hold-short (on final it stays *continue approach*). `HOLD` is greyed out while the aircraft already holds.
- **Saved sessions**: `SAVE` stores the session in the browser under a name or downloads it as a file; it is also kept automatically every 2 minutes and when you leave as the *Autosave*. *Continue* in the Connect dialog (*Saved sessions*, *Load file...*) rebuilds it - the simulation is repeated from its seed with every action of the controller at the step it happened - and continues it paused, with messages, score and statistics. Up to 20 sessions per browser.
- **Time on position**: `ON 0:42:10` in the toolbar counts your time controlling in this session (real time, without pauses). It is added up in the browser - in total, per airport and per position, with the number of sessions and the simulated traffic time - for the account statistics to come; the Connect dialog shows the total.
- **COORD: Ground sends departures to the earliest intersection**: a fourth coordination switch (free, while the simulator runs Ground) has the AI Ground taxi each departure to the earliest intersection it accepts instead of the full length; it switches the asking on and goes off with it.
- **Hold-short limits in the taxi menu**: every destination of *Taxi to* / *Taxi to stand* has a sub-menu *Hold short of H*, *Hold short of N*, ... along its route (`taxi to holding point A via M, H, N, A, hold short of taxiway H`); clicking the destination itself still sends the whole route (touch: second tap). Each limit is checked like a typed instruction and previewed on hover.
- **TRANSFER** in the ATIS editor: copies wind, gusts and QNH of the latest METAR into the form.
- **Take over another position during the session**: `+` next to your frequencies in the toolbar lists the Delivery, Ground and Tower positions of the airport you do not staff yet; the one you pick is combined with yours from then on, and crews with an open request on it call you again within half a minute.
- **Handbook (PDF)**: `docs/handbook/ultimate-atc-handbook.pdf`, the player documentation as one printable A4 book in the colours and font of the app - cover, contents, getting started, user guide with an annotated screen and screenshots of every dialog, tutorials, phraseology, scenarios, all airports with an overview picture, systems, tower operations, simulation model and glossary. Built with `npm run handbook` (`scripts/handbook.mjs`); the screenshots come from `scripts/handbook-shots.mjs`.
- **Soak test at every airport** (2.0 criterion "no dead ends"): `npm run soak` now runs every airport, every runway direction (parallel runways together) and two staffings (Ground alone; all positions), 3 seeds of one hour each (`SOAK_SEEDS`, `SOAK_AIRPORT`), with a scripted controller (`tests/bot.ts`) that works like a careful but simple controller. It fails on a collision or an aircraft that has not moved for 20 minutes and reports where and why. All 156 sessions pass (with San Diego, Phuket, Wellington, Quito, St. Maarten, La Paz and London Gatwick). The scripted controller holds pushbacks while four departures are queueing (gate hold, one at a time), waits for opposite traffic per call, gives up a stand the crew reported blocked, sends arrivals vacating on Tower to a stand without opposite traffic and does not hold a departure for traffic that waits behind it.
- **The wind changes during the session**: every routine METAR brings a new surface wind (up to 40 degrees and 5 kt from the last one, drawn back towards the prevailing wind of the session, gusts from 15 kt on); the actual wind in the toolbar turns to it during the 15 minutes before the observation. With more than 5 kt tailwind on the runway in use the METAR message suggests a runway change. Tutorials keep their wind.
- **San Diego (KSAN)** - the first airport outside Europe (North America, 2.0 criterion "the world map comes alive"): runway 9/27 with both thresholds displaced, taxiways A, B, C with the connectors B1-B10 and C1-C6, Terminal 1 (gates placed approximately - not yet in OpenStreetMap), Terminal 2 East and West, west remote and north apron; Lindbergh Clearance Delivery, Ground and Tower, SoCal Departure; SIDs PADRZ2, ZZOOO4, ECHHO2, MMOTO2, SAYOW2; US traffic (Southwest, Alaska, United, American, Delta, ... and British Airways, Lufthansa, Japan Airlines, cargo) and N-registered business jets. See `docs/airports/KSAN.md`.
- **Phuket (VTSP)** - the first airport in Asia (2.0 criterion "the world map comes alive"): runway 09/27 with the 100 m displacement area before the 27 threshold (departures 27 from J 3100 m, H 3000 m, G 2500 m), the parallel taxiway P, the rapid exits E and F, the closed taxiways C and D, Aprons A, B and D with every stand at its AIP position (code C to E, the L / R positions inside 12, 14 and 32-34), the apron lanes T1-T7; Phuket Delivery, Ground, Tower and Approach; the RNAV SIDs 1A / 1B to eleven fixes; ILS only on 27. Traffic of Thai and Asian carriers, long-haul from the Gulf, Russia, India, Korea and Australia (new operators and types A333, B789, B77W). Simulator conventions: the apron lanes are a loop (in on T2, out on T1), arrivals 27 roll on to A, arrivals 09 vacate onto the western fillet of F. See `docs/airports/VTSP.md`.
- OpenStreetMap import: buildings and aprons are labelled with their English name (`name:en`) where OSM has one.
- Data format: `snap` for stands whose position comes from the AIP when OpenStreetMap has no lead-in line - the lane node is put on the nearest of the given taxiways.
- **FAA phraseology** at US airports (`phraseology: 'faa'`): `runway 27, taxi via B`, `runway 9 at B8, taxi via B`, `push back approved, tail east`, `cleared to ... then as filed, climb via SID except maintain 5000, departure frequency 125.15`, `wind 250 at 8`, `turn left at B5`, `cross runway 27 at C6`, `contact ground point niner`, `altimeter 2992`. Pilots answer in US wording (`clear of runway 27 at B5`, `holding short at B1, ready`, `ready to push`, `then as filed`, `takeoff`, `Departure 125.150` spoken with "point"), say runways without a leading zero and need no start-up approval (Delivery hands them to Ground when they are ready to push); datalink clearances are PDC. METAR and ATIS in US format (statute miles, `CLR`, altimeter `A2992`, "Advise on initial contact you have information K"); the toolbar shows `A2992`. Help window and phraseology reference have an FAA section.
- **La Paz (SLLP)** - at 13314 ft the highest airport in the simulator: runway 10/28 (4000 m, 1.55 % slope) with **no parallel taxiway** - departures 10 enter at A and backtrack almost 3 km to the turning area at threshold 10, arrivals 28 backtrack to A; departures 28 from B at the east end. The main apron with stands 1-7; the presidential, auxiliary and air force aprons drawn. La Paz Ground (with the clearances), Tower and Approach; 19 SIDs to the fixes of the area chart (four from runway 28 only), every departure climbs to 17000 ft first. Traffic of Boliviana de Aviación (new operator BOV), Avianca, Copa, LATAM and American. Built from OpenStreetMap and an older edition of the AIP Bolivia published by IVAO Bolivia (the current one needs a login); taxiway C could not be placed, stand sizes estimated. See `docs/airports/SLLP.md`.
- **St. Maarten (TNCM)** - the landing over Maho Beach: runway 10/28 (2300 m, threshold 10 displaced 100 m) with **no parallel taxiway** - A to E lead from the aprons straight to the runway; departures 10 from A (full length) or B-E with the remaining runway of the chart, departures 28 and arrivals 10 **backtrack** on the runway to and from E, D or C. Aprons A (wide-bodies at the terminal), B, C and E with the stands of the eAIP; F, G, H and West (general aviation, helicopters) drawn. Juliana Delivery and Tower (no Ground), the SIDs MODOR2 (jets) and BOPAT2 (turboprops) from runway 10, radar vectors from runway 28. Traffic of Winair (new types DHC6, AT45), American, Delta, United, JetBlue, Air Canada, Air France, KLM, Copa and Caribbean Airlines. Built from OpenStreetMap and the Dutch Caribbean eAIP; stand sizes estimated. See `docs/airports/TNCM.md`.
- **Quito (SEQM)** - the first airport in South America (2.0 criterion "the world map comes alive": every continent of the airport menu now has an airport): runway 18/36, 4098 m at 7910 ft, the parallel taxiways A and B with the links J, H, G, F, E, the rapid exits A1-A3, the commercial apron along C with every stand at its AIP position (C extended north to the new stands 13-16 and 57-60, which OpenStreetMap does not have yet), the cargo apron for the flower freighters up to the B747-8; general aviation and maintenance aprons drawn. Quito Ground (with the clearances), Tower and Approach; the RNAV SIDs of runway 36 to ten fixes (A and B versions), every departure climbs to 17000 ft. OpenStreetMap names corrected after the AIP charts (its H is C, its F is B). Traffic of LATAM, Avianca, Copa, the US carriers, Iberia, Air Europa, KLM and cargo (LATAM Cargo, Cargolux, Atlas, Kalitta). See `docs/airports/SEQM.md`.
- **Radar vectors instead of a SID**: a runway without a SID can give its departures radar vectors (`vectors` in the SID list, Quito 18) - "cleared to Guayaquil, radar vectors, flight planned route, climb 17000 feet". After a runway change the crews and the strips take the SID planned for their destination from the new runway when the old one has none to their first fix.
- **Wellington (NZWN)** - the first airport in Australia / Oceania (2.0 criterion "the world map comes alive"): runway 16/34 with the take-off runs behind both displaced thresholds (1945 m from A1, 1921 m from A11), the parallel taxiway A with the links A1-A11, B with B5-B10, R, S, T, U to the pier lanes C and D, the pushback holding zones Z1-Z6, the south, south-west and north-west piers and the main apron with the stands of OpenStreetMap; the Western Apron across the runway is drawn. Wellington Delivery, Ground, Tower and Approach; SIDs for jets (ATVEV1Q, UPLUD1P / 1R) and for turboprops by direction (IDVAL1Q, AGROR1Q, UPROG1Q, IPKEP1P, URGEV1P). Traffic of Air New Zealand (A320 / A321 and ATR 72), Jetstar, Qantas, Fiji Airways, Air Chathams and Sounds Air (new types C208 and PC12). Built from OpenStreetMap, Wellington Airport facts and the VATNZ procedures (the AIP New Zealand allows personal use only); stand sizes and intersection take-off runs are estimates. See `docs/airports/NZWN.md`.
- Data format: SIDs can be limited to jets or turboprops (`aircraft`). After a runway change to a runway without a SID to the flight plan's first fix, the crews accept the SID planned for their destination from the new runway.
- **Take over a busy airport**: the Connect dialog has a *Start* choice - *Empty airport* (as before) or *Take over*: the simulator works every position for 20 minutes first, so you relieve the controller before you with aircraft already pushing back, taxiing, queueing and on approach. The clock shows the chosen start time, the score starts at zero, and the crews on your frequencies call again with their next request. The choice is remembered.
- **Turning around on purpose**: `turn around, taxi to stand 208` - the route starts the other way round (an airliner needs a tug). *Resolve conflict* uses it for its turn-around options.
- **Resolve conflict** offers more ways out: another entry of the runway the departure accepts (an intersection) or another free stand nearby for an arrival, when its own destination cannot be reached; the turn-arounds are always offered as the last resort.
- Data format: `noseStopM` for stands whose position is the nose wheel stop position, `largeAircraftTaxiways` (centre lines smaller aircraft avoid), taxi flows `north` / `south` across the runway.
- **Road to 2.0** in `docs/roadmap.md`: the agreed criteria for the next major version (Approach / Departure, the large airports under heavy traffic, an airport on every continent, changing weather and low visibility, voice on the iPad, the soak test at every airport, quality).
- **Road to 3.0** in `docs/roadmap.md` (proposal): multiplayer with several human controllers on a server, coordination between them, Frankfurt with the Apron position, performance, robust sessions, quality - with a requirements list and open questions.

### Changed

- **Tidy take-over**: with *Take over* the controller before you hands over a tidy picture - departures already airborne are with Radar, an arrival within 4 NM has its landing clearance (if the runway is free), departures taxiing to the runway on Tower frequency have called and wait in their sequence (no flashing, no reminders while others are ahead), and the other crews call over the next 15-225 s instead of all in the first minute (1-5 calls in the first minute instead of 5-12).
- The take-off run a crew needs is drawn from the session seed per aircraft (no longer from the traffic's random sequence when it is first asked), so that opening a menu can never change the traffic of a saved session.
- **Departures pass a slot flight waiting at the holding point**: a departure taxiing to a holding point where a slot flight waits (window more than 2 minutes away) is sent to another holding point of the runway that it accepts and reaches without turning around - by the simulator on its positions, on your frequency the crew asks for it (`... is waiting for its slot at holding point A, request taxi to holding point B`).
- **Slot flights wait on the stand, not at the runway**: the AI Ground approves push and start for a flight with a CTOT only from 2 minutes before its TSAT (A-CDM) or, without A-CDM, from CTOT - 10 min - before, they stood 10-13 minutes (median) at the holding point and blocked the queue. Without A-CDM crews say their CTOT in the pushback request (`request pushback, CTOT 1045`), and the *Pushback approved* menu shows `CTOT 1045: not before 1035`.
- **Departures in the sequence stop reminding Tower**: a departure that was heard (`roger`, `standby`, `number N`) does not call again every 4 minutes while other departures are ahead of it for the runway or its slot window is not open yet.
- **Tower no longer taxis arrivals to their stand**: *Taxi to stand* on Tower frequency is replaced by *Taxi, hold short of* - on along the way to the stand up to a taxiway (`taxi via E, N, hold short of taxiway L`), the rest is Ground's.
- **`roger` no longer resets the waiting time**: it only stops the flashing (and the pilot waits 4 minutes before calling again); the request stays open, its time in the `REQ` column runs on and counts when you answer it. `standby` works as before.
- **Quick-action bar standardised** (mobile mode): every position has a fixed set of buttons in a fixed order - Delivery `CLR DCL RB OK SQWK START GND`, Ground `PUSH TAXI HOLD CONT H/S CROSS GIVE WAY FLWM RESOLVE TOW TWR`, Tower `TAXI LUP B/T T/O HOLD STOP CROSS CONT LAND G/A VAC GND RDR`, then `INFO ACK REQ H/O MENU` everywhere (`ROGER` stays in the sidebar, `standby` in `MENU`, to keep the bar short) - whatever the aircraft is doing; buttons that do not apply are greyed out instead of left away. The bar shows the position. New buttons: `SQWK`, `H/S`, `CROSS` and `GIVE WAY` on Ground, `VAC` on Tower; follow-me cars always show `PROCEED HOLD CONT BASE MENU`.
- **Menus of the quick-action bar pick instead of transmitting**: a choice in `TAXI`, `CLR`, `SQWK`, `RESOLVE`, `MENU`, ... is written into the command line like a phrase button and sent with SEND together with the other picked phrases (e.g. a taxi route + `hold position`). A second choice from the same menu replaces the first.

- **Intersection departures at the new airports**: entries the charts show but the simulator did not offer can now be taxied to - San Diego B2 (runway 27), B5 and C5 (9); Phuket F (27) and B (09); Wellington A4 (16) and A8 (34); Quito A1 (36), A3 and A2 (18). Their take-off runs are measured on the map (marked in the airport pages).
- **ATIS editor** tidied up: information and runway in one row, wind with gusts and the head-/crosswind in one row, the METAR changes in one yellow line; the preview shows only the D-ATIS text (the spoken text unfolds on demand), and the runway-change note appears only when you select another runway.
- **US airports show the altimeter only**: the ATIS editor takes the altimeter setting in inches (`29.92`) instead of the QNH in hPa; the value is kept exactly.
- **Stands and taxi routes after the soak test**: Bremen stands 12-17 and 12A and Cologne/Bonn A25-A35 stand behind their AIP nose wheel stop positions, clear of taxilanes S and L; at Cologne/Bonn aircraft below 36 m keep to the blue and orange guide lines (the centre lines M and N only for short links); at Leipzig/Halle the bridges E7 (northbound) and E8 (southbound) are one-way.
- **Arrivals without a stand** taxi to the nearest free stand they can reach without turning around; the exit is chosen for one of the nearest stands that fit. A landing aircraft whose exit is blocked by an aircraft waiting at its holding point (to cross the runway there) takes another exit instead of waiting on the runway.
- **Taxiing past parked aircraft**: an aircraft parked on its stand is passed with wingtip clearance (`0.3 · (spans) + 4 m` instead of `0.38 · (spans) + 6 m`).
- **Opposite traffic in narrow parts**: the aircraft that goes first never has the waiting one in its way, and the waiting one stops clear of the other's way.
- The AI Ground does not repeat a re-route that did not solve a conflict, and gives nothing to an aircraft whose tug is coming.
- **Pushback direction**: without a `facing`, crews face the shortest way to the runway that follows the standard taxi flows, if there is one (before: the shortest way at all).
- **Resolve conflict** (AI Ground, scripted controller) does not act while the other aircraft rolls on without being held up by this one - it is passing where two lanes meet; a turn-around with a tug was given needlessly.
- **Crossings before departures** (AI Tower): an aircraft that has waited two minutes to cross the runway gets the next gap - no departure lines up meanwhile; nor while a crossing clearance is being read back or for 30 s after it until the aircraft is on the runway.
- **Fanned stand lead-in lines**: a stand whose lead-in line passes a parked aircraft on a neighbouring stand (one stand behind another) is not free - the crews would see the wingtip conflict.
- **More heavies** only while a stand for a wide-body is free; otherwise the new flight is a normal one (airports with few wide-body stands).
- A flight that misses its CTOT while ready at the holding point gets a new slot in 8-15 minutes (otherwise 20-40).
- **Documentation navigation**: the README lists the documentation grouped (Play, Airports, How it works, Development, Project, Print) - one row *Airports* with all ICAO codes instead of one line per airport. New overview pages `docs/README.md` and `docs/airports/README.md` (all airports in one table), and every page starts with a breadcrumb (`Documentation › Airports › EDDK`).

### Fixed

- Release benchmark (Tower): the scripted controller cleared a crossing or a second take-off in the same second as a take-off, before the crew had read the first clearance back; it now waits 15 s after its own runway clearance (see `docs/benchmarks.md`).
- **Conditional line-up behind landing traffic** works: `behind landing EWG7TK, line up and wait behind` (also from the Tower menu, *Behind ... line up and wait*) and `behind the landing A320, ...` got `Negative contact` because the crew only looked for traffic on the ground. Now an arrival on final (within 8 NM) can be the condition; the departure lines up once it has landed and rolled past its entry (or left the runway before it). On the ground, the traffic of a conditional clearance (`behind DLH5AB, push and start approved`) only counts as passed once its route ahead no longer comes close.
- **Two-letter taxiways** in a taxi instruction (`via AN, AS`, `via november alpha`) were not read: the route ended before them, or the crew answered "unable". They are read wherever the airport has them.
- `number 2 for pushback` (taxi, departure) and `expect ... in N minutes` stop the flashing of the aircraft like `standby` - before, it kept flashing (orange once the request was older than a minute) although the crew waits.
- **No line-up in front of a departure rolling from behind**: a departure cleared at an intersection (San Diego B2) entered the runway while the one from the full-length entry B1 was cleared for take-off and already rolling towards it - a collision. Aircraft taking off (or cleared and lined up) behind the entry now keep it from lining up.
- **Intersection departure in front of a waiting one** (San Diego: cleared at B2 while another departure stands lined up at B1): the crew did not enter the runway, because the one at B1 stood within 400 m - now an aircraft lined up and waiting more than 150 m behind the entry (without a take-off clearance) no longer keeps it from lining up. And a departure cleared for take-off no longer rolls while another one is still lining up onto the runway in front of it (it only checked aircraft already on the runway).
- **The AI Ground takes on aircraft Tower left at a clearance limit** (e.g. San Diego: `taxi via B, hold short of taxiway B4`, then `contact ground`): before, a departure stood there for good. Now, after 15 s, the AI Ground gives `continue taxi` after a hold-short or hold position, or a new route at a clearance limit - with a tug turnaround if the only way needs a U-turn.
- **Crossing with an aircraft lined up and waiting** is no runway incursion any more (and no RMCA alert): only a departure cleared for take-off, lining up or rolling makes a crossing an incursion.
- A departure lined up without a take-off clearance and without an open request (e.g. lined up by the simulator before you took over) no longer waits silently on the runway: after 2-3 minutes lined up it calls `lined up runway 25, ready for departure` (not sooner).
- *Taxi to* menu: a route without taxiways (the aircraft is already at the holding point) no longer says `via ,`.
- **Line-up paths**: aircraft turn onto the runway in one round curve instead of pivoting at a corner where the lead-in line has a short last leg. Where a taxiway meets the runway pointing backwards (angled exits used as entries: San Diego C2 / C3, Nuremberg B and E, Leipzig/Halle A5, Memmingen N, Cologne/Bonn A5), the aircraft rolls a little the other way and turns around on the runway instead of making an impossible hairpin turn; a backtrack from a taxiway that points the take-off way starts with such a turn. Phuket J: departures 27 follow the lead-in line onto the centre line instead of turning back to the end of the displacement area.
- At an airport without a Ground position (St. Maarten) the Delivery menu offered "Contact Ground" (the crews asked "say again station"): it is "Contact Tower" there.
- A departure at a holding point used with a backtrack was not lined up without one even when the published take-off run from there was enough for it (a fixed 1500 m was required).
- A second departure could be cleared to backtrack while the first one was still turning on to the runway: lining-up aircraft now count as occupying the runway.
- Arrivals that backtrack after landing take the exit with the shortest way on to their stand, not simply the nearest one.
- Stand names with two letters or a letter before and after the number (`R2S`, `24AN`, "romeo 2 sierra", "24 alpha november") are understood; before, the crew asked "say again clearance limit".
- An aircraft taxiing on a parallel taxiway noticed a landing aircraft only once it had turned off - and stopped with its nose in the exit (San Diego B9 onto B): the arrival stood with its tail at the runway and both waited for good. Taxiing traffic now gives way to an aircraft clearing the runway from touchdown on.
- A crossing was considered free while the AI Tower was lining up a departure (it had no line-up clearance flag): the crossing aircraft entered the runway in front of it.
- A departure that rejected its take-off and taxied out again lined up on its own at the holding point (the old line-up clearance was still set) and waited there.
- The "more heavies" scenario option crashed at Sylt (no wide-body operators there).
- An arrival vacating at Sylt runway 32 to the north (L) without a stand got a stand it could only reach by turning around, stopped on the exit and blocked the runway.
- *Resolve conflict* offered `taxi to stand 208 via` (an empty via list) when the route needs no taxiway names.

## [1.4.0] - 2026-10-23

Two runways at the same time and Leipzig/Halle, Cologne/Bonn and Bremen, METAR and a full ATIS, hold short and rapid exits as on the charts, lenient crews.

### Added

- **Parallel runways in use at the same time**: airports with parallel runways (`parallelRunways`) use both for take-offs and landings. Each aircraft gets the runway of its apron (or size, or the nearest one); Approach spaces each final on its own and keeps the diagonal separation between the finals (dependent 1.5 NM, staggered 3 NM, independent none); the AI Tower works each runway on its own (independent parallel departures, line-up, occupancy, crossings and incursions per runway); a SID of the other runway (Delivery) or a holding point of it (Ground) moves a departure there. The ATIS names both runways (`dependent parallel approaches in progress`), the ATIS editor and the scenario builder offer the parallel runways or each one alone, scenario codes write them as `26R.26L`, the toolbar shows `RWY 26R 26L`, the briefing lists entries and exits of each runway.
- **Leipzig/Halle (EDDP)**, München FIR: runways 08L/26R and 08R/26L in parallel, 128 stands at their AIP positions on the aprons 1-5 (the DHL hub on apron 4 after the VATSIM Germany bays), Delivery, Ground and Tower, SIDs with the runway letter (N, S, Q, E), A-CDM and DCL, two thirds cargo (European Air Transport, DHL Air UK, AeroLogic, ASL, Kalitta, Atlas, Polar, MNG, Star Air). Layout from OpenStreetMap, runway data, declared distances, stand positions and parallel runway operations from the DFS AIP (facts only), procedures after VATSIM Germany. See `docs/airports/EDDP.md`.
- Airport menu: the proposed single-runway airports as *Coming soon* - North America: Aspen, Jackson Hole, Key West (United States), St. Maarten; South America: Buenos Aires Aeroparque, La Paz, Porto Alegre, Medellín, Quito; Asia: Nagoya Chubu, Penang, Colombo, Taipei Songshan, Phuket; Australia / Oceania: Gold Coast, Hobart, Queenstown - with their countries and FIRs.
- **Cologne/Bonn (EDDK)**, Langen FIR: runway 13L/31R (3815 m) for all take-offs and landings, 06/24 and 13R/31L drawn and crossed - departures 31R cross runway 24 on A next to the reference point (holding points AN / AS). 138 stands at their AIP positions on the aprons A-F and W, sizes after the VATSIM Germany stand data; Delivery, Ground and Tower; taxi flows (31R: A outbound, E inbound); A-CDM and DCL. Layout from OpenStreetMap; runway data, declared distances, stand positions, taxiway widths and limits from the DFS AIP (AIRAC 2026OCT01, facts only); procedures and SIDs (F / R / B) after the VATSIM Germany SOP. A quarter of the traffic is cargo: UPS, FedEx and DHL / European Air Transport with B747-8, B747-400, B777F, B767, A300 and B757 to Louisville, Memphis, Philadelphia, Bangalore and Guangzhou. See `docs/airports/EDDK.md`.
- **Bremen (EDDW)**, Bremen FIR: runway 08/26 (2040 m), 21 stands at their AIP positions (01-11 pushback, 12-17 taxi in / taxi out, wide-bodies on 12A and 18A), Ground (also clearances) and Tower, holding point F for runway 26 at the CAT II/III position (noise rule), 6 NM arrival spacing, night rules of the AIP. The Beluga take-off runways beyond both thresholds, runway 23 and the Airbus taxiways are drawn. See `docs/airports/EDDW.md`.
- **Coloured guide lines** are taxiways of their own: at Cologne/Bonn M BLUE / M ORANGE and N BLUE / N ORANGE next to the centre lines M and N (two aircraft up to 36 m side by side; blue outbound, orange inbound in the simulator). The parser takes the colour after the letter: `via november blue, mike blue`, `hold short of mike orange`. The OSM importer appends the `colour` of a guide line to its taxiway name.
- **Cargo airlines** (`cargo` in `src/data/airlines.ts`) park on the cargo stands first and use other stands only when no cargo stand is free. New operators: UPS, FedEx, European Air Transport (DHL), Sundair, Corendon; new types: A300-600F, B747-400F, B747-8F, B777F; new destinations for the long-haul freighters.
- Airport data: `layoutEdges()` selects the imported edges of whole areas (polygons) or raw taxiway names for `drawOnly`, `edgeNames` or `edgeMaxWingspanM`; `drawOnly` taxiways keep their names on the scope.
- Airport menu: continent **Australia / Oceania** - Australia (Brisbane FIR YBBB, Melbourne FIR YMMM) and New Zealand (New Zealand FIR NZZC) with the planned airports Sydney, Melbourne, Perth, Brisbane, Auckland and Wellington (*Coming soon*).
- **Airport recipe** in `docs/airport-data.md`: sources first (AIP, charts, VATSIM Germany procedures, OpenStreetMap, traffic), the chart's target list as tests, build, digitise, check visually and in the simulation, document. `scripts/georef.mjs` fits chart pixels to coordinates (with the residual of every control point) and converts traced outlines into airport data - the charts stay on your machine.

- **METAR**: a weather observation at minute 20 and 50 of every hour, from the session seed (CAVOK, few / scattered, broken or overcast cloud, visibility, rain, mist or snow, temperature after the month and the time of day, a QNH that rises or falls during the session); a SPECI at each phase of a thunderstorm; cold with snow in de-icing scenarios. A new METAR shows in the message window and says what differs from the ATIS; the toolbar shows the ATIS letter in red until you broadcast a new one.
- **ATIS** as D-ATIS text and spoken (`... Transition level 70. Wind 250 degrees 8 knots, CAVOK, temperature 12, dew point 6, QNH 1018. Trend nosig. Information K out.`), with notices: navigation aids out of service, the runway of each apron and of the large aircraft with parallel runways, closed taxiways, de-icing, A-CDM in progress, DCL out of service, windshear. The ATIS editor shows the latest METAR, is pre-filled with its QNH and previews the new ATIS in both forms.
- **Old ATIS letters**: crews listen to the ATIS 2-8 minutes before their first call, so after a new ATIS some report the old letter. `information K is current, QNH 1018` (aircraft menu, quick-action bar) or the ALL STN broadcast corrects them; a crew that leaves your frequency with an old letter costs 3 points (new score table row and debriefing tip). `QNH 1018` alone is understood too.
- Airport data: `climate` (monthly mean temperatures) for the METAR.

- **Intermediate holding positions** from the charts (OpenStreetMap `holding_position:type=intermediate`, e.g. Leipzig/Halle): `hold short of taxiway X` stops there, with the nose at the line.

- **Cologne/Bonn apron U** (maintenance and general aviation): U10-U26 at their AIP positions, reached across runway 13R/31L at B / P and along P; business jets park there.
- **Bremen runway 05/23** (700 m, VFR take-offs only) is drawn as a runway; it was a plain line ending in the grass.

### Changed

- **Taxiways that ended in nothing**: aprons at the end of drawn-only taxiways are imported too (Cologne/Bonn apron L at the 24 end); Leipzig/Halle K leads to the noise abatement facility and G2 to its pad (they were pruned as dead ends), and the stub P south-east of H1 is drawn closed, as on the chart.
- **Hold short** without a holding position: the aircraft stops with its nose 40 m from the centre line of the other taxiway, measured from where its route leaves its own taxiway - it stopped 40 m before the junction node, which at junctions mapped with fillets (Leipzig N / E7) was in the middle of the junction.
- **Lenient crews**: a via list that leaves out a connecting taxiway is no longer refused; the crew adds it (at most two taxiways, 600 m between the named ones; after the last one, one taxiway on to the destination) and reads back the whole route.
- **Rapid exits that fork before their holding points** (OpenStreetMap: a branch with a runway holding position of its own) keep both branches behind the one holding point of the chart: at Leipzig/Halle S2, S3 and S4 (landing 26L) now lead onto T east as well as west; the import pruned the second branch as a dead end. Memmingen C and D get their second fillet onto P. Of the branches of one exit, the landing crew takes the one towards its stand.
- **Turning off rapid exits either way**: from one taxiway onto another the router allows turns up to 175 degrees (OpenStreetMap often lacks the fillet for the other direction, e.g. Cologne/Bonn A1 onto A); automatic routes use them only if there is no other way. Exit paths follow the exit's own taxiway instead of a one-way fillet (Leipzig S3). Vacated arrivals stop with the nose clear of the taxiway ahead instead of in the junction.
- Landing: crews prefer an exit from which they can taxi on to their stand without turning around, and backtrack to one marked for it if none ahead does (Sylt: airliners that roll on to L backtrack to D).
- Opposite traffic on lanes beside each other too close for both wingspans (Leipzig apron 4) or without a junction between them: the crew further from the narrow part waits short of it until the other has passed (they met and blocked each other for good).
- See-and-avoid only checks traffic within reach of the look-ahead (faster with many aircraft on the ground, same behaviour).
- Sidebar: **SAY AGAIN** instead of STANDBY - the selected aircraft (or the pilot who called last) repeats its last transmission. `standby` stays in the aircraft menu and on the command line.
- **Compact data tags when zoomed out**: with the whole airport in view (the typical Tower picture, e.g. on an iPad) tags show only the callsign, `*` for a request and `PAN`; the selected (tapped) aircraft and the one under the mouse get the full tag. *Settings -> Data tags -> Always full* keeps the full tags.
- Pushback: without a `facing`, a direction that would need a 180 degree turn afterwards (towards the dead end of a taxilane) is only taken if there is no other.
- Landing: an arrival does not take an exit where a departure is holding at the holding point (an exit that is also a departure entry); it waited on the runway for good.
- Automatic routes keep the taxi flows only if that does not mean crossing a runway more often (a detour round the other side of the airport).
- AI Ground: crossings of a runway that is not in use are cleared with that runway's name (it named the runway in use, which the crew refused); the Ground and Tower menus offer `Cross runway` with the runway the aircraft holds short of.
- OSM importer: a guide line colour is no longer appended twice when the ref already names it (`L orange`).

### Fixed

- **Taxi instructions at Cologne/Bonn (and Bremen, Leipzig/Halle)**: every taxi instruction of the aircraft menu got `unable`. OpenStreetMap maps the fillets of many junctions as short unnamed ways; the proposed route listed them as empty via taxiways and the router did not allow unnamed edges between two via taxiways. Short unnamed links (up to 150 m) are now allowed anywhere on a via route and never listed in it. A test sends the menu's taxi instruction to every departure and arrival at every airport and runway direction.
- Parser: taxilane names with a dot (`Z4.1`, said `zulu 4 point 1`) are understood.
- OSM layouts: a pushback stand at the dead end of a taxilane (Cologne/Bonn D30, Leipzig/Halle apron 4) is pushed back from the node before it; it was pushed out facing the dead end.

## [1.3.1] - 2026-10-22

The airport menu step by step, with animations and *Coming soon* where there is no airport yet.

### Changed

- Airport menu: it always starts with the continents (it opened with the way to the selected airport expanded); each column slides in with a short animation after a choice in the previous one, its entries fade in one after another, and the dialog and the open columns glide to their new centred place. The selected airport is marked in its column. No animation with the system setting *reduce motion*.
- Airport menu: *Coming soon* wherever there is no airport yet (continents, countries, FIRs, the planned airports) instead of the number of planned airports; the airport column ends with a lit stop bar and *END OF LIST* instead of the legend of the traffic bars (their meaning is in the tooltip).

### Fixed

- Tests: the one-hour sessions at Nuremberg and Sylt get a 30 s time limit like the other long simulation tests (with all test files running in parallel, the Nuremberg one could exceed the default 5 s).

## [1.3.0] - 2026-10-22

The airport menu of the Connect dialog: continent, country and FIR, airport - with the runways and the traffic level of each airport.

### Added

- **Airport menu** in the Connect dialog: the airport field opens columns to the right of the dialog, each next to the previous one so an earlier choice can still be changed - continent (Europe, North America, South America, Asia), country with its FIR, for Germany the FIRs (Bremen EDWW, Langen EDGG, München EDMM), airport with its runways and traffic bars (1-4, from the movements per hour at medium traffic). The dialog and the menu are centred together; picking an airport closes the menu. Keyboard: arrow keys, Enter, Escape. Planned airports are listed but cannot be selected.
- Airport data: `fir` (ICAO code of the FIR), continents, countries and FIRs in `src/data/regions.ts`.

### Changed

- A shared scenario link selects the airport of its scenario in the Connect dialog (it showed an error until the airport was picked by hand).
- Phones: the Connect dialog puts the labels above the fields, so nothing is cut off at the right edge.
- Project rules: before every release the user is asked for the version number (patch, minor or major), with a suggestion; minor and patch releases are no longer published without asking.

## [1.2.1] - 2026-10-22

Complete layouts for Sylt and Nuremberg and every airport checked against the DFS AIP (AIRAC 2026OCT01: text pages, aerodrome, ground movement, approach and SID charts - used as a reference only, facts read by hand). Published as 1.3.0 at first and renumbered to 1.2.1; 1.3.0 is the airport menu above.

### Added

- **Sylt: every taxiway of the aerodrome chart** (AMDT 06/26): besides A, C, D, I and P now **B** (5.7 t), **E**, **F**, **G** (to the glider site), **L**, **L1** (Apron 3), **L3** and **M**, the lanes of Apron 2, Apron 3 and Apron 4, with their holding points (B, G and L at runway 14/32; M, P, E and F at runway 06/24). Weight-limited taxiways (B, Apron 4: 5.7 t; I: 2 t) are for light aircraft, which the simulator does not have. **Apron 3** gets business jet positions N1-N3: general aviation from 15 t or 19 m wingspan must park there (AIP); arrivals 32 vacate via L, departures 14 line up from L.
- **Nuremberg: the general aviation lanes** S3 (to Apron G2 / G2A), S4 west (FAI apron) and **T2** (aprons U1 / U2), code B, and the **GA aprons** OSM does not have, digitised from the ground movement chart: the rest of Apron G2 / G2A, the J corridor ("Entry GAT"), the strips along S3 / S4 and at Hangar 8, the FAI and Aero-Dienst aprons; G3 is grass parking and no longer drawn as an apron.
- **Sylt: the closed parts of the aerodrome chart**, digitised by hand: G along the east side and its links to the 24 end and runway 14/32, E south of runway 06/24, the 80 m wide **former runway** (closed east of 14/32, C runs on its western part) with the links and the loop around it, the stub west of D and the turning pad at A. Crosses are never drawn on a runway in use.
- **Buildings and aprons**: the OSM importer now takes every building on the aerodrome (also buildings mapped as multipolygons, such as the Nuremberg terminal, and hangars just outside a boundary drawn too tightly), paved taxiway areas and helipads. Nuremberg shows the terminal, hangars 2-8, Halle A, the maintenance and Aero-Dienst buildings and 70 more; Sylt the Apron 3 and Apron 4 hangars and the general aviation buildings; Memmingen 91 buildings instead of 35 (re-imported, the taxi graph is unchanged). **Stuttgart** gets the real building outlines from OpenStreetMap (141 buildings: terminals 0-4, hangars, cargo, the tower ...) instead of a few rough rectangles - `osm-import.mjs --buildings-only` for airports whose taxi graph is built by hand.
- Airport data: **`pavement`** lines - paved surfaces outside the taxi graph, drawn like taxiways but never routed (links inside a runway strip that would bypass the holding points; closed taxiways that lead nowhere, drawn with crosses and refused by crews). `buildLayout()` options `drawOnly`, `keepNodes` and `edgeMaxWingspanM` (limits that change along a taxiway); taxiways not connected to the runway are drawn as pavement.
- Airport data: **published approaches per runway end** (`approaches`). A runway without an ILS is flown as an RNP approach whatever the ILS switches say (Approach spaces such arrivals like non-precision approaches, the ATIS reports no ILS outage, the scope labels the centre line `RNP`); a localizer-only approach needs published localizer minima. Sylt: runway 14 has an RNP approach only (it was flown as an ILS). Stuttgart 07: the localizer approach is for aircraft up to 5.7 t, so airliners fly RNP when the ILS 07 fails.
- Stuttgart: intersections **F** (2020 m) and **E** (1400 m) for runway 07; Nuremberg: intersection **D** (1900 m) for runway 10.

### Changed

- **AIP declared distances** on every entry: Sylt C 1748 m; Nuremberg A / F 2700, B 1962, E 2300 m; Memmingen W 2630, R 2175, N 1570 m (06) and N 1070 m without the backtrack (24, the crew now says `1070 metres available from N`).
- **Taxiway widths after the AIP** (AD 2.8): Sylt 15 m (C 12 m), Nuremberg 22.5-23 m (N2 18 m, N4 21 m, the GA lanes 10.5 m), Memmingen R 23 m, N / W 18 m, the south side 12 m, Stuttgart 30 m for the main taxiways (C, E, G, Y 23 m, W, Z 22.5 m).
- Code letter limits from the AIP: Stuttgart G, E and C code D (52 m); Nuremberg J code C from F to M4 (code D / E only cross it between M3 and M4 / N4) and code B south of M4; Sylt: business jets of 19 m and more no longer use Apron 2 and the grass taxiway I.
- Nuremberg: the link from the east end of the apron to A, B and N2 is **M2** (ground movement chart; was named A).
- Memmingen: **P is closed west of P4** (crosses on the charts; it was open up to the 06 end), R meets the runway about 475 m from the 06 end (was 455 m).
- Thresholds, elevations and reference points from the AIP: Sylt (elevation 52 ft, threshold 14 32 ft / 32 31 ft, the ARP on the 14/32 centre line), Nuremberg (1044 ft, thresholds 1020 / 1044 ft), Memmingen (2079 ft, threshold 24 2053 ft).
- Stuttgart: de-icing pad **DP2** takes code E plus the B747-8 (68.5 m, AIP AD 2.20; was 80 m); KRH also for Pirmasens (ETIP).
- Building names on the scope: each name once (on the largest building that carries it), largest buildings first; a name that would cover a stand number, a taxiway designator or another name is left out; unnamed buildings get no label.
- Briefings and airport pages: approaches, declared distances, hot spots (Sylt M / P at the 06 end, Nuremberg M3 / M2), AIP sources.
- Production build: the generated airport data (OSM layouts and buildings) is a JavaScript file of its own, so the code bundle stays below the bundler's size warning.

### Fixed

- Sylt: runway 06/24 is 45 m wide (was 30 m); the threshold elevations of 14 and 32 were swapped.
- Nuremberg briefing: the parallel taxiway lies south of the runway (it said north).
- Memmingen briefing: stand 6 is a taxi-in / taxi-out position in the simulator (it said pushback).

## [1.2.0] - 2026-10-21

Real-world overhaul and EuroScope fidelity: every airport and procedure checked against real data (OpenStreetMap, OurAirports, VATSIM Germany data, published charts as a reference only), SIDs by destination, Stuttgart TORA, de-icing pads and stands as published, and a PHX scope style modelled on the VATSIM Germany ground radar.

### Added

- **PHX scope style** (settings: *Scope style*, default *PHX night*; also *PHX day* and *Classic*): the look of the VATSIM Germany EuroScope ground radar, modelled on the DFS PHOENIX tower display - its map colours (grass, aprons, taxiways, holding points, de-icing pads), **departures blue, arrivals yellow**, radar returns drawn as raw video with an SSR symbol and **history dots**, label boxes, the PHX ground states (`SUG`, `PBG`, `TXG` / `TX`, `ALU`, `DEP`, `ONB`) and list windows with grey title bars. *Classic* keeps the previous colours and EuroScope states. See [user guide](docs/user-guide.md#colours).
- **SIDs by destination**: flight plans are filed via the SID towards the destination (new SID fields `towards` - a sector of initial great-circle bearings - and `destinations` for fixes that serve only certain airports), with positions of all destinations from OurAirports (`data/destinations.ts`). The data validation checks that every destination has a SID.
- **Stuttgart: all real exit fixes** with their current designators - 25: ABTAL4B, DKB9B, ETASA4B, GEBNO7B, KRH5B, KUNOD2B, OKIBA4B, ROTWE5B, SUL3B, TAGIK4B, VESID4B; 07: the H SIDs - with the VATSIM Germany Delivery restrictions (ETASA only to Frankfurt and nearby, KRH to Saarbruecken, Karlsruhe / Baden-Baden and nearby, SUL to Zurich, Friedrichshafen and nearby, DKB to Nuremberg and Schwaebisch Hall, GEBNO not planned automatically).
- Stuttgart: southern departures (ROTWE, SUL, KUNOD, ABTAL) contact **sector Reutlingen 119.200**, the others **Langen Radar 125.050** (new SID field `frequency`); crews read back the frequency of their sector.
- Stuttgart: **published TORA per entry** (new fields `toraM` on runway ends and departure entries) - 25: A 3045, B 2435, C 2175, D 1990, **E 1665 (new)**; 07: K / Y 3345, I 3090, W 2520, H 2515, **G 2210 (new)** - shown in the briefing and used by the crews.
- Airport data: `runwayCrossings` (automatic routes cross a runway only there) and `avoidTaxiways` (used by automatic routes only if there is no other way); Stuttgart crosses only between **K and Y** and keeps off the military taxiway **Z**.
- Stuttgart: stand **44**, wide-body positions **9A, 24A, 26A, 28A** and the **Apron South layout since AIRAC 2512** (100-104 code D, 206 / 207 code E-F).
- Nuremberg: SID **SULUS** (north-west).
- Departure / arrival lists: cells with a function (callsign, type, SID, squawk, clearance flag, cleared-to point, state) open it with a click, like the tag items.

### Changed

- **Tags** laid out like the VATSIM Germany ground labels: callsign with runway (departures) or stand (arrivals), type and wake category with the ground state, SID (clickable) and the cleared-to point; airborne aircraft show altitude, speed and SID or approach.
- **Lists** in the VATSIM Germany column order: departures REQ, C/S, STND, TSAT, CTOT, ATYP, W, ADES, RWY, SID, ASSR, C, INT, TAXI, STS, FRQ; arrivals REQ, C/S, ATYP, W, ADEP, RWY, APCH, SEQ, LND, DIST, STND, STS, FRQ.
- Stuttgart **de-icing pads DP1-DP4** at their real positions: entered from N and left onto S in their direction (DP1 / DP3 westbound, DP2 / DP4 eastbound), wingspan limits DP1 65 m, DP2 80 m, DP3 / DP4 36 m.
- Stuttgart stand sizes after the stand data: 9 up to 60.5 m (9A up to 65 m), 11 code D, 48 30 m, 51 / 53 / 55 / 56 45 m, 52 / 54 code D, 65 29 m, 71A / 74A code E-F (80 m, the only stands for an A380 diversion); the holding bays P1 / P2 follow OpenStreetMap.
- **Magnetic variation** of all airports from the World Magnetic Model (2026): Stuttgart 3.9°, Nuremberg 4.3°, Memmingen 4.1°, Sylt 3.9°.
- Nuremberg and Memmingen SIDs are planned by the direction of the destination (Memmingen: UMTEX south-west, KPT east and south, LUPOL west and north).
- **Stand allocation**: narrow-bodies are spread over all stands up to code D (52 m) instead of always the smallest one that fits; **alternative stand positions** (a larger stand overlapping a smaller one, e.g. 9A, 71A) stay free for the aircraft that need them.
- The command line placeholder shows an example for the airport and position.
- Briefing: TORA of every entry and the wingspan limit of every de-icing pad.

### Fixed

- Sylt: the runway rotation (`ROT`) aligns the scope with the main runway 14/32 instead of 06/24.
- Phraseology: "1 mile final" instead of "1 miles final".
- Stuttgart: TORA 25 was measured from the runway geometry (3345 m); the published value is 3045 m.

## [1.1.1] - 2026-10-14

### Added

- Airport data: **permanently closed taxiway parts** (`closed: true` on an edge, `closedEdges` / closed `addEdges` in `buildLayout()`): drawn with black crosses like on the aerodrome chart, never used by routes; crews refuse a route via a taxiway that is closed everywhere (`unable, taxiway S closed`). Unnamed apron lanes get no designator label.
- **More realistic taxiway drawing**: taxiways are drawn as rounded chains (bends with the radius taxiing aircraft fly) instead of straight pieces with corners, junctions and runway entries get fillets (widened corners), and taxiways have their own **widths**. Memmingen after the chart (N / W 23 m, R 27 m, the south side and S 15 m, GA lanes 12 m), Nuremberg from OSM (A-D, F 20 m). The OSM importer reads `width` tags; `buildLayout()` takes `widthM` per taxiway.
- Airport data: **curved edges** (`shape` points). Runway strips built by `buildLayout()` keep the curve of the taxiway instead of a straight line from the holding point to the runway: aircraft taxi, line up and vacate along it. Memmingen W now has its turn towards the runway (holding point W lies before it); the strips at Nuremberg and Sylt follow their fillets too.

### Changed

- **Realistic speeds on final**: arrivals no longer fly the whole final at their final approach speed. They intercept at 170-190 kt, reduce to 160 kt from 7-8.5 NM and keep it until 4 NM (the usual Approach instruction), then slow down to Vapp - stabilised at about 3 NM / 1000 ft. Approach spaces arrivals so the spacing is met at the threshold (compression on final), ETAs follow the profile. `resume normal speed` returns to the profile, `reduce to final approach speed` slows down at once; crews refuse a speed they could not reduce from in time. Speed menu: 180 kt until 6 NM, 170 kt until 5 NM, 160 / 150 kt until 4 NM. Release benchmark (Stuttgart, automatic controller): 11.7 departures / 6.6 arrivals per hour instead of 14.0 / 7.2 - arrivals now take longer on final, so the runway is free for departures less often; Tower benchmark 11.3 / 10.2 (11.2 / 10.6). No collisions, incursions or go-arounds. Measured on the commits before and after this change: the drop comes from it alone.
- **Memmingen: complete layout after the aerodrome chart.** All taxiways and aprons are now in the simulator: **R** (between the aprons and the runway, 2175 m take-off run for 06; an intersection for 06 and an exit for 24), the south side **P**, **P4**, **C**, **D**, **E**, the GA lanes, Apron 3 and **Apron 4** (small aircraft only, 24 m wingspan limit), and the parts the chart marks closed (crosses): **S**, P east of E, the loops around both runway ends and the branches to Apron 4. The OSM positions were checked against the chart's intersection take-off distances (within a few metres); what OSM lacks was digitised by hand from the chart (approximate).
- Memmingen checked against the AIP aerodrome and ground movement charts (as a reference only): terminal stands are **P11 / P12** (were 1 / 2), runway length 2630 m; the position of holding point W (before the turn towards the runway) matches.

## [1.1.0] - 2026-10-14

Winter operations, three more airports and runway backtracking: de-icing as a scenario condition, the Stuttgart holding bays P1/P2 and de-icing pads DP1-DP4, Nuremberg, Memmingen and Sylt from OpenStreetMap.

### Added

- **De-icing** (winter operations): scenario option `I` (scenario builder: *Conditions* -> *De-icing*), preset *Winter morning*. Every departure up to 52 m wingspan has to be de-iced on one of the de-icing pads before take-off: the crew asks `ready for taxi, request de-icing`, you taxi it to a pad (`taxi to de-icing pad DP2 via N`, or `taxi to de-icing` for a free one), it is de-iced for 6-10 minutes (status `DEICE`) and reports `de-icing complete on DP2, ready for taxi`. Crews refuse the runway before the de-icing and refuse an occupied pad. ATIS, briefing and the *Taxi to* menu (pads first) show it; the AI Ground de-ices too and releases de-iced aircraft from the pads only while fewer than 3 departures taxi to the runway. See [scenarios](docs/scenarios.md#de-icing).
- **Stuttgart: holding bays P1/P2** at the 25 end (bypass from N to S, code C) and the **de-icing pads DP1-DP4** between N and S, at estimated positions ([EDDS](docs/airports/EDDS.md#holding-bays-and-de-icing-pads)). New airport data field `deicingPads`, checked by the data validation.
- **Nuremberg (EDDN)**: layout from OpenStreetMap, procedures after the VATSIM Germany SOP - runway 28 preferred, parallel taxiway F / A, terminal stands with pushback, remote and cargo stands taxi-in / taxi-out, business jet stands, taxiway restrictions; Ground gives the clearances (datalink common, no A-CDM). About 60 % of Stuttgart's traffic. See [EDDN](docs/airports/EDDN.md).
- **Memmingen (EDJA)**: layout from OpenStreetMap, procedures after the VATSIM Germany SOP. Only the taxiways airliners may use (W, N); departures 24 and landings 06 **backtrack** on the runway. Ground gives the clearances (no Delivery). Ryanair / Wizz Air traffic at about a third of Stuttgart's rate. See [EDJA](docs/airports/EDJA.md).
- **Backtracking**: `backtrack runway 24, line up and wait` / `enter runway 24 and backtrack` / `backtrack runway 24, cleared for take-off` - the departure taxis along the runway to its end, turns around on the runway and departs from the full length; `backtrack, vacate via N` - an arrival turns around after landing and backtracks to an exit behind it. Airports mark entries and exits used that way (`backtrack`); crews ask for it (`request backtrack`) and refuse a line-up without it when the runway ahead is too short. The AI Tower backtracks on its own, Approach spaces arrivals wider on such runways. Tower menu and quick-action bar (`B/T`).
- **Sylt (EDXW)**: layout from OpenStreetMap, procedures after the VATSIM Germany SOP - a Tower-only airport (Sylt Tower also does the ground movements and clearances), runway 14/32 in use, departures 32 cross runway 06/24 on the way to the 32 end, arrivals vacate at the far end, three airliner stands and a business jet apron. A quarter of Stuttgart's traffic. See [EDXW](docs/airports/EDXW.md).
- **OpenStreetMap importer** `scripts/osm-import.mjs` and `buildLayout()` for airport layouts from OSM (ODbL), see [airport data](docs/airport-data.md#importing-from-openstreetmap).
- Airport data: `traffic.rateFactor` (movements relative to Stuttgart), `wind` (wind distribution at session start), stand `use` (airline / ga / cargo), `traffic.standReserve` (the last free stands are kept for arrivals; Approach releases an arrival only when a stand is free), `runwayOps[].arrivalSpacingNm`, lettered stand ids (`G1`, `stand golf 1`), holding points of a second runway (crossings) in `buildLayout()`, initial climb as a flight level when it is above the transition altitude (`climb via SID to flight level 70`).

### Changed

- Roadmap: the wishes for after 1.0 are now a "1.x" section in the [roadmap](docs/roadmap.md).
- Project rules: minor and patch releases (1.x.y) may be published without asking.
- The AI Ground keeps a departure on its stand while its way out would meet an arrival coming the other way on a taxiway (single taxiways like Memmingen N). Stuttgart benchmark unchanged (Tower benchmark: 10.6 instead of 10.5 arrivals per hour).
- Connect dialog: only the positions the airport has are offered (Memmingen has no Delivery); the tutorials are Stuttgart-only; scenario presets adapt to the airport (runway, closures, night rules, de-icing).

### Fixed

- An arrival that lands while every stand is taken gets a stand as soon as one becomes free (before, it kept none).
- A runway crossing request names the runway that is actually crossed, and is withdrawn when the aircraft is moving again.
- At an airport without a Ground position, the Tower's ground instructions (taxi, pushback, crossings) are accepted on the Tower frequency.

## [1.0.0] - 2026-10-13

The first full version: Delivery, Ground and Tower at Stuttgart, alone and combined, with tutorials for each position, training scenarios with conditions (night flying restrictions, closed taxiways, thunderstorm), traffic sliders and a final review. Statistics: [benchmarks](docs/benchmarks.md#major-release-statistics) (chart: `docs/images/benchmarks-1.0.svg`), review: [release report](docs/release-1.0-report.md).

### Added

- Benchmark chart for the release (`docs/images/benchmarks-1.0.svg`) in the benchmarks page and the README.
- **Release report for 1.0** ([docs/release-1.0-report.md](docs/release-1.0-report.md)): criteria, checks, fixes, realism review, open points; 1.0 candidate statistics in `docs/benchmarks.md`.

- **Sliders** with five steps: traffic density (light ... heavy, also in the settings), special events (never, very rare, rare, occasional, often - also in the settings), and in the scenario builder the traffic mix (departure rush ... balanced ... arrival rush) and the share of heavies (normal, 10, 20, 35, 50 %). Scenario codes store the in-between steps as four digits (`EDDS-25-4214-X-...`); the letter form (`MB2`) is kept whenever it fits, so older codes stay valid and unchanged.

- **Tutorials** for Delivery, Ground and Tower (Connect dialog, *Tutorial*): a guided first session with a fixed traffic situation; a panel on the scope explains each step in a few words, *Show me* puts the example instruction into the command line, steps continue on their own when done; *Back* shows the previous step again, *Next* goes on, *Skip tutorial* ends it; the panel disappears when the tutorial is finished; *Live traffic* afterwards. The Delivery lesson includes a readback error to catch and a datalink clearance. Every lesson is played automatically by a test.

- **Scenario conditions** in the scenario builder (*Conditions*) and the scenario code: an optional sixth part with tokens such as `T2215.N.CE.CS` (codes without it stay valid):
  - **Start time** in local airport time (`T2215`; Stuttgart: Europe/Berlin).
  - **Night flying restrictions** (`N`, Stuttgart: no jet departures 23:00-06:00, no landings 23:30-06:00, delayed landings until 24:00): traffic plans around the curfew (morning wave from 06:00, delayed arrivals only), messages before and at each boundary, jets still on the ground at 23:00 are postponed to the morning or ask to taxi back to the stand (-10 if they were ready in time), crews refuse take-off in the curfew; local time in the toolbar.
  - **Closed taxiways** (`CE`, `CS` ...): red and hatched on the scope, in the ATIS, the briefing and a NOTAM message; routes and AI avoid them, their holding points and exits are closed, crews answer `unable, taxiway S closed`; the builder (and the Connect dialog) refuse closures that cut stands off.
- **Thunderstorm** scheduled event (`S`): 5 minutes warning (gusts, 8 NM arrival spacing, half the arrivals), 15 minutes overhead (tailwind gust front, no pushbacks or take-offs - lightning and windshear -, go-arounds at 1 NM with more than 10 kt tailwind or in windshear, no penalty), then the wind settles from the new direction.
- Presets *Night shift*, *Construction works* and *Thunderstorm*.
- Gusts in the wind (toolbar `070/18G32KT`, ATIS editor, ATIS text, clearances `gusting 32 knots`).

- Stuttgart reference data (research with sources and confidence) in the airport page; values adopted from it are listed below.
- COORD: Ground can ask every departure for the **earliest intersection** it accepts - shown as `INT D` in the tag and the `INT` column of the departure list.
- Tower can ask departures `advise able for departure from intersection B` (*Able intersection?* in the Tower menu), like Ground.
- **Coordination** (`COORD` in the toolbar): ask Approach for no more arrivals or Ground (when run by the simulator) to hold all departures, to make room - 2 points per minute each while it is on.
- Tower can give taxi instructions to vacated arrivals (*Taxi to stand*, `TAXI` in the quick-action bar), not only to departures.
- The take-off menu updates its hint (runway occupied, spacing countdown, next arrival) live while it is open.
- Reloading or closing the page asks first: end the session with DISCONNECT, the debriefing is not saved.
- **ROGER**: `roger` (sidebar button, quick-action bar) acknowledges a call without a read-back - the aircraft stops flashing and the pilot waits 4 minutes before calling again (2 minutes after `standby`, which also stops the flashing now).
- **Request hand-off** for aircraft still with a simulator-run position (aircraft menu, `REQ H/O`): a departure taxiing on Ground, an arrival on final with Approach, a vacated arrival with Tower, a cleared departure with Delivery.
- Tower: *Taxi to* another holding point for departures still taxiing (e.g. to the intersection B); *Contact Radar* for every aircraft in the air, also after a go-around (it was missing in the quick-action bar).
- Arrivals appear 12 NM out on Approach frequency and are handed to Tower at 8-10 NM; departures stay on the scope until 10 NM (about the size of the Stuttgart control zone).
- More natural movement: every crew taxis at its own pace (±15 %, drifting a little), brakes differently after landing (1.2-2.0 m/s²) and now and then rolls on to the next exit.

### Changed

- Mobile quick-action bar: one-time instructions disappear once given (`RB OK` after the readback is confirmed, *continue approach* and the take-off clearance on Tower, `HOLD` while holding); `CONT` (continue taxi) only while the aircraft waits for it.

- The red flashing CATC alert on the ground comes only when **both** aircraft are rolling towards each other; an aircraft standing still (holding, waiting, stopped) no longer makes the other one flash. A pair that stops briefly and rolls on is not announced again within 60 s. The route preview still warns about standing traffic.

- Runway 07 taxi flows as in the VATSIM Germany SOP: N westbound (arrivals to the aprons), S eastbound (N is always used against the runway direction).
- SIDs with the real first fixes and letters (KRH, ETASA, SUL, ROTWE; B = runway 25, H = runway 07), e.g. `ETASA4B` (numbers approximate).
- IFR clearances in the German form: `cleared to Frankfurt, ETASA4B departure, flight planned route, climb via SID to altitude 5000 feet, squawk 2312` (the short form is still understood).
- Approach hands arrivals to Tower at 8-10 NM (they appear at 12 NM); the session wind is westerly 60 % of the time (Stuttgart's long-term average).
- The AI Ground hands departures to Tower earlier and not always at the same spot: 700-1400 m before the holding point (each flight differently); far out the crew calls `taxiing to holding point A`.
- A requested hand-off takes 4-10 s of coordination before the crew changes frequency.
- **Pilot voices (TTS) and speech recognition (MIC) are switched off** for now (hidden; the code stays).
- Without a landing clearance an arrival asks again at one mile (`one mile final, request landing clearance`) and goes around only just before the threshold (0.15 NM) instead of at 0.5 NM.
- The AI Ground hands a departure to Tower early only once it is on one of the last two taxiways of its route (runway 07 via M, L2, K: from L2 on, no longer already on M).
- MIC works like a push-to-talk key on touch screens: hold it while you speak, or tap to start and tap again to stop.

### Fixed

- The ATIS always said `transition level 70`; it now follows the QNH (transition altitude 5000 ft: FL60 from 1013 hPa, FL70 below).

- Landing aircraft crept along the exit at 10 kt and stayed in the protected runway area for up to a minute, so the next arrival sometimes went around: they now keep their exit speed until they are behind the holding point. More arrivals and departures per hour as a result (benchmark 14.0 / 7.2, Tower benchmark 11.2 / 10.5).
- Two departures from K and Y (the same runway point at the 07 end) cleared at the same moment lined up nose to nose and blocked the runway for good; an aircraft lining up onto a point nearby now blocks the line-up.
- A departure at the holding point whose take-off was refused (thunderstorm) never called again; it now reminds Tower after 150 s. Reminders on the way to the holding point say `taxiing to holding point A` instead of `holding point , ready for departure`.

- A rejected take-off (also on `stop immediately`) brakes at once down to taxi speed and takes the next exit, instead of rolling on at the speed it had.
- Touch screens: sub-menus no longer open on top of their menu where the same tap selected an entry of both (e.g. *Able intersection* and *Intersection B*); they open on a tap, beside the menu or below the row, and a tap right after a menu opened is ignored. Menus are never wider than the screen.

- Tower: a departure from an intersection (e.g. B) no longer counts the runway as occupied by an aircraft lined up behind it at the full-length entry (A): it may line up and take off first. The full-length departure still waits while the intersection departure is on the runway in front of it.

- A departure cleared for take-off on its runway did not take off after the ATIS had changed the runway in use: it now takes off from the runway in its clearance.
- Arrivals already talking to Tower went back to Approach when the runway in use changed.
- A new departure could appear on a drive-through stand that another departure was still taxiing out of (collision).
- Speech recognition on the iPad: Safari ended the recognition at the first short pause and dropped the last phrase when stopped. It is now restarted until you release MIC, everything heard is kept, and the last unfinished phrase is used too.
- iPad / iPhone: pilot voices (TTS) still silent. The unlock now runs on a real tap (click / end of touch - Safari ignores touchstart), switching TTS on speaks a confirmation, only voices installed on the device are used (no effect voices), stuck speech queues are cleared, utterances are kept until they have been spoken, and the speech engine is reset after the microphone. New *Test* button in the settings.

## [0.8.0] - 2026-10-10

Combined positions with Tower, pilots who resolve simple conflicts, and a debriefing after each session.

### Added

- **Debriefing** (0.8): DISCONNECT opens a debriefing of the session - what earned and what cost points, answer times and the longest waits, incidents and warnings, and advice for the next session - with *Continue session* or *End session*.
- **Combined positions with Tower** (0.8): staff Ground + Tower, Delivery + Tower or all three. Aircraft change frequency as on split positions; after `contact ground` a vacated arrival calls you on Ground for its taxi.
- **Extended runway centrelines** on the scope (as on a EuroScope map): 15 NM from each threshold with NM ticks, the runway in use brighter; marked `LOC U/S` with the localizer off.
- **Tower speed control** on final: `maintain 160 knots until 4 miles`, `reduce speed to 150 knots`, `reduce to final approach speed`; and **immediate take-off**: `cleared for immediate take-off` / `cleared for take-off, no delay`. Both in the Tower menu.
- **All stations** broadcasts: `all stations, information B is now current`, `... runway 25 in use`, `... standby` (holds every open request), `... expect delays` - no read-back. ALL STN in the sidebar (a menu; in mobile mode phrase buttons in the quick-action bar).
- `report position` / `say position` to a follow-me (`On taxiway N, leading DCEEO`) or an aircraft on the ground.
- **Acknowledge CATC alerts**: *Acknowledge CATC alert* in the aircraft menu (`ACK` in the quick-action bar) stops the red flashing of a head-on alert you have checked; a new conflict of the same aircraft alerts again.
- Tower phraseology `continue approach, expect late landing clearance` (also in the Tower menu).
- **Sidebar** next to the message window: a large SEND button on top, MIC, STANDBY and ALL STN.
- **Switch your frequencies off and on**: click a frequency in the toolbar (e.g. `EDDS_DEL 121.915`) to hand that position to the simulator - pilots waiting on it are answered by the AI - and click again to take it back. At least one frequency stays on. New AI Delivery for crews still waiting for their clearance.

### Changed

- **Pilots resolve simple conflicts** (0.8): crews who see opposite traffic on their taxiway stop short of the junction between them and ask Ground (`opposite traffic on taxiway N, ... holding short of G, request instructions`), so one can turn off there instead of meeting nose to nose; an aircraft already in the other one's lane goes first, the other waits before entering it (no more stand-offs on connectors like H). The release benchmark rises from 12.8 to 13.3 departures and 5.5 to 6.3 arrivals per hour.
- `continue` to an aircraft on final means `continue approach` (not "continue taxi").
- The AI Ground hands departures to Tower on the way to the holding point (last 600 m) when nothing is left to coordinate on the ground and no CTOT is to be waited for, instead of only once they have stopped there; their first call is `approaching holding point A, ready for departure`.
- A departure does not line up while another aircraft is lined up or on the runway near its entry.
- Tower: *Contact Ground* is offered for an arrival right after touchdown, not only once it has vacated; the crew calls Ground after vacating.
- Tugs are no longer drawn at the nose of aircraft (pushback, tow, turnaround): on the ground radar they merge with the aircraft.
- Follow-me cars move smoothly: they accelerate and brake, turn at a limited rate, wait at the meeting point instead of jumping in front of the aircraft, and are drawn between simulation steps.
- Shorter menus: explanatory hints such as `- not yours`, `into a tight gap` or `as requested` are gone; hints only show live data (distances, times, warnings).
- Mobile mode: the quick-action bar picks phrases instead of sending them at once - tap several (e.g. `RB OK` and `START`) and send them together with **SEND**.

### Fixed

- Pilots and vehicles always call the station of the frequency they are on (with combined positions they used to address the primary station, e.g. "Stuttgart Tower" on Ground frequency).
- Speech recognition: after sending or clearing a command the spoken text no longer reappears in the command line (Safari re-sends earlier results; they are now ignored), and SEND switches the microphone off.
- iPad: pilot voices (TTS) were not heard - Safari needs speech to be started from a tap (the first tap now unlocks it), and pausing speech while you transmit left it paused for good; pilot messages now wait and are spoken afterwards.
- iPad: list rows sometimes needed two taps - the lists were rebuilt every 250 ms and a tap during a rebuild was lost. Rows are now updated in place.
- A crew cleared for take-off before its CTOT window no longer refuses and blocks the runway: it takes off, and the early take-off counts as a slot violation (-10). The take-off menu warns `CTOT: not before ...`.
- CATC: aircraft routed head-on now only flash red when at least one of them is on your frequency, not for conflicts between traffic the simulator handles.
- With both Ground and Tower run by the simulator (Delivery only), aircraft that had to cross the runway waited at the runway holding point forever; the AI Ground now lets them cross when the runway is free.

## [0.7.0] - 2026-10-09

The Tower position at Stuttgart.

### Added

- **Tower position** (`EDDS_TWR` 118.805, staffed on its own; combined positions with Tower come with 0.8). Ground and Delivery are run by the simulator, Approach brings the arrivals onto final.
  - Departures call `ready for departure` at the holding point: `line up and wait runway 25` (also `behind landing EWG7TK, line up and wait behind`), `wind 250 degrees 8 knots, runway 25, cleared for take-off`, `hold position, cancel take-off` / `stop immediately`. After take-off the crew asks for a frequency change: `contact radar 119.200`.
  - Arrivals call on final (`ILS approach runway 25`): `cleared to land`, `continue approach`, `go around`, `vacate via E`; without a landing clearance they go around at 0.5 NM. After vacating they report it: `contact ground`.
  - Runway crossings: the AI Ground hands crossing aircraft to Tower at the runway holding point.
  - The departure spacing (2 min behind a heavy or on the same SID fix, 1 min diverging) is checked at the start of each take-off roll; RMCA warns about take-off and landing clearances onto an occupied runway. Crews refuse a take-off before CTOT -5 min and do not roll with traffic on the runway.
  - Tower menu (with spacing / runway / next-arrival hints), quick-action bar, `SEQ` and `LND` columns in the arrivals list, request codes `RDY`, `LDG`, `VACD`, `RDR`, a Tower section in the EDDS briefing and the help window.
  - Score: +10 per departure handed to Radar and per arrival handed to Ground, -10 per separation loss, -5 per missed hand-off or instructed go-around.

### Fixed

- The AI Ground could get stuck in a circle of aircraft blocking each other (a pushback onto a taxiway with traffic behind it); it now cancels the pushback in such a circle.
- *Resolve conflict* could offer a detour across the runway (for example to holding point K via Z, R and Y); such options now come last and are marked *crosses runway*, and the AI Ground never uses them.
- A Tower benchmark (20 sessions with a scripted Tower controller) is part of `npm run benchmark`; see [docs/benchmarks.md](docs/benchmarks.md).

## [0.6.2] - 2026-10-09

Radio phraseology for vehicles and radio discipline.

### Added

- **Vehicle phraseology**: follow-me cars are radio stations (`Follow-me 1`, `Follow-me 2`). After `follow the follow-me` the driver asks `request proceed to DCEEO at taxiway F`; you answer `proceed [to DCEEO] [via ...]`. When the job is done it asks `request return to base` (`return to base` / `proceed to base`). `hold position`, `continue` and `standby` work for vehicles; tugs also understand `proceed`. Vehicles get "proceed", aircraft "taxi". Help window (new *Vehicles* table), aircraft-style menu, quick-action bar and Tab selection for vehicles; the list is now called **VEHICLES** and also shows the follow-me cars.
- **Radio discipline**: after your instruction nobody else calls until the addressed station has read back (at most 6 s after your transmission).

### Changed

- Tugs are only shown with vehicle tracking (their ADS-B squitter) switched on: on the surface movement radar alone, a tug at the nose merges with the aircraft's return.
- ATIS editor: the hint "Runway 07 would be into wind" is gone; wind direction and speed turn red when the tailwind on the selected runway is above 5 kt.

## [0.6.1] - 2026-10-09

Ground vehicles (tugs, tows, follow-me), ILS and vehicle tracking in the systems window, a calmer session start, and an A-CDM fix.

### Added

- **Tugs on the scope**: an orange tug at the nose of every aircraft being pushed back or towed, or waiting for a turnaround.
- **Tows**: 15 % of the aircraft on contact stands are towed to a remote stand after their turnaround. The tug driver calls Ground (`Stuttgart Ground, Tug 5, request tow Eurowings A320 from stand 14 to stand 45`, ICAO PANS-ATM wording); you answer `tow approved [to stand ...] [via ...]`. The tug pushes the aircraft off the stand and tows it at up to 10 kt; hold position, give way and runway crossings work as for aircraft. New `TOWS` list, aircraft menu and `TOW` quick-action button; +5 points per tow.
- **Follow-me**: `follow the follow-me [to stand 14]` sends one of two follow-me cars from the fire station; it drives to the aircraft (the aircraft waits), leads it 35 m ahead and turns off at the stand entry. Crews unfamiliar with the airport ask for one after vacating (`request follow-me to the stand`, `FLWM` in the list).
- **Vehicle tracking** (ADS-B squitter) in the systems window: with it, follow-me cars and tows are shown with their callsign; without it they are unlabelled targets.
- **Resolve conflict** also covers aircraft blocking each other at an angle, for example a pushback into a taxiing aircraft's way, and then offers `cancel pushback`.
- **Glossary** ([docs/glossary.md](docs/glossary.md)): deadlock, gridlock, head-on, follow-me, tow, TOBT, TSAT, CTOT, A-SMGCS and other terms.
- **ILS in the systems window**: localizer (LOC) and glide path (GP) of the runway in use. Without the glide path arrivals fly localizer approaches, without the localizer RNP approaches; both are spaced at least 5 NM on final. The ATIS names the approach procedure (`ILS approach runway 25`, `RNP approach runway 25, ILS runway 25 out of service`), and the arrivals list has a new `APCH` column.
- **Position colours** in the Connect dialog (once selected): Delivery dark blue, Ground green (Tower red when it comes). Below the buttons a label reads *Single Position* or, highlighted in purple, **Combined Position**; the toolbar shows your stations in their colours with `COMBINED`.

### Fixed

- **A-CDM TSATs kept sliding later**: a flight that missed its TSAT took the next slot and bumped a flight that was still on time, which bumped the next one, and so on - with a busy apron no crew called for pushback any more. Valid TSATs now stay; late flights get the next free slot after them (as in real A-CDM). The release benchmark went from 10.9 to 12.8 departures per hour.
- The AI Ground (and the resolve logic) re-routed both aircraft of a head-on conflict, so both turned around and met again; each conflict is now resolved once.

### Changed

- **Calmer session start**: the initial departures no longer all call at once. Their first calls (clearance request on Delivery, pushback on Ground) are at least 90 s apart, and their ready times get denser towards the end of the first 25 minutes, so the traffic builds up gradually.

- **Occupied stands are noticed where it is realistic**: crews no longer answer a taxi instruction with "stand 14 is occupied" - they can't know that on the runway exit. They accept it, see the stand when taxiing in, stop about 150 m before it and ask for another stand (`stand 14 is occupied, request another stand`); an aircraft just pushing back from it is waited for. Crews still refuse a stand that is too small for their aircraft (they know that from their stand charts). The command-line preview warns you in orange when the stand you type is taken; the AI Ground re-allocates blocked arrivals.

## [0.6.0] - 2026-10-08

Clearance Delivery at Stuttgart, the systems window and realistic handling of head-on conflicts.

### Added

- **Delivery position at EDDS** (`EDDS_DEL` 121.915): departures call about 10 minutes before off-block for their **IFR clearance** (`cleared to Frankfurt via KRH2W departure, climb 5000 feet, squawk 2312`), read it back - now and then with a **wrong squawk** you have to catch (`negative, squawk 2312`, otherwise `readback correct`) - ask for **start-up** and then for the frequency for pushback (`contact ground 118.605`). Crews query missing or wrong parts (wrong runway's SID, SID not matching the flight plan, wrong clearance limit, missing squawk or climb).
- **CTOT slots**: 12 % of the departures have a calculated take-off time (column CTOT, `CTOT 1435` or in the clearance). Take-off must be within -5 / +10 minutes; Tower holds early flights at the holding point; a missed slot gives a new CTOT (-10 points).
- **A-CDM**: a pre-departure sequencer gives every departure a TSAT (from its TOBT, its CTOT and 90 s spacing); crews call for start-up (Delivery) or pushback (Ground) at their TSAT. New list columns IFR, SQ, TSAT, CTOT.
- **Datalink clearances (DCL)**: about 4 in 10 airline crews request their clearance by datalink (`DCL` in the list); send it from the aircraft menu, no voice and no readback.
- **Combined positions** in the Connect dialog: click several positions (Delivery + Ground). Positions you don't staff are run by the simulator; a new **AI Ground** works when you only staff Delivery.
- **Systems window** (`SYSTEMS` / F3, [docs/systems.md](docs/systems.md)): status and on/off switches for **A-SMGCS** (surveillance, runway monitoring and conflict alerting RMCA, conflicting ATC clearances CATC, routing service), **A-CDM** and **DCL**. Switching off simulates maintenance or a failure (no data tags, no alerts, no route proposals, no TSAT, voice-only clearances). New optional `systems` and `initialClimbFt` fields in the airport data format.
- **A-SMGCS alerts**: CATC warns in the preview (orange) and in the *Taxi to* menu before you transmit a route that meets other traffic head-on, and flashes aircraft whose cleared routes meet head-on; RMCA alerts when an aircraft cleared to cross approaches an occupied runway or one with an arrival less than 60 s out.
- **Resolve conflict** (aircraft menu, `RESOLVE` in the mobile quick-action bar): when two aircraft face each other, turn one off via a junction (checked against the other's route) or - if there is no junction left - order a **tug** that takes 5-10 minutes, as in real operations.
- Delivery phraseology in the help window, a Delivery section in the EDDS briefing, the Delivery menu and quick-action bar (`CLR`/`DCL`, `RB OK`, `START`, `GND`).
- Score: +10 per clearance delivered, +5 per wrong readback caught, -10 per wrong readback missed, -10 per missed CTOT.

### Changed

- The tug for a stuck airliner takes **5-10 minutes** (was 100-160 s); the pilot says how long.
- Ground: with A-CDM, departures call for pushback at their TSAT (2 minutes before), not at their ready time.
- Parked departures show `CLRD` (cleared) or `----` (no clearance yet) as ground status.
- **EDDS standard taxi flows: N eastbound, S westbound** for both runway directions (departures from the aprons use N and never cross S, arrivals from the exits use S and never cross N). Briefing, typical routes and documentation updated.
- **Automatic routes follow the taxi flows strictly** (pilots' own routes, the Taxi to menu, the quick-action bar): they only use a taxiway against the flow when there is no other way without turning around. Before, going against the flow was only made more expensive.
- "Tablet mode" is called **mobile mode** again (still optimised for the iPad).

### Fixed

- An automatic route could prefer a 180 degree turn (impossible for airliners) over a short stretch against a flow.

## [0.5.0] - 2026-10-08

Foundations for more positions and airports, real Stuttgart traffic, tablet mode, scenarios and the airport briefing.

### Added

- **Real Stuttgart traffic mix**: operators, fleets and destinations follow the airport's statistics (Eurowings about 40 %, SunExpress, TUIfly, Pegasus, the Lufthansa group, Turkish, Condor, British Airways, KLM, Air France, Austrian, business aviation; Palma, Antalya, Istanbul, Pristina, London, Barcelona, Berlin, Hamburg as the busiest destinations). New `traffic` section in the airport data format; see [EDDS](docs/airports/EDDS.md#traffic).
- **Station roles and combined positions (core)**: the simulation asks for the station of a role (delivery / ground / tower) instead of fixed station types, and the user can staff several stations at once (`SimConfig.positions`). This is the basis for Delivery, Tower and combined positions.
- **Airport data checks** (`validateAirport`): every airport is checked by the tests for broken references, unreachable stands or holding points, unknown operators or aircraft types, and briefing mistakes.
- **Soak test in CI**: every push simulates 20 hours of traffic and fails on any collision.
- **Scenario codes and scenario builder** ([docs/scenarios.md](docs/scenarios.md)): choose what to train - runway, density, traffic mix (balanced / departure push / arrival rush), more heavies, random events and scheduled events (medical emergency arrival/departure, rejected take-off, wind shift at a chosen minute) - from presets or by hand. The code (e.g. `EDDS-25-HD1-M10R20W30-K7Q2M`) goes into the Connect dialog's Scenario field, and a link with `?scenario=...` pre-fills it. The same code always gives the same session.
- Observed surface wind: a scenario wind shift changes the toolbar wind (and the ATIS editor's pre-filled wind) until you broadcast a new ATIS.
- **Airport briefing**: a new tab in the help window (and `BRIEFING` in the toolbar) with the airport's local procedures for your position - your job, standard taxi flows, departures, arrivals, typical routes, stands, hot spots - plus live facts from the data: the runway in use with its holding points, exits and flows, and all frequencies. New optional `briefing` and `lengthM` fields in the airport data format; EDDS has a full briefing.
- **Clear button** (×) in the command line.
- Long taxiways (N, S, M) show their designator repeatedly (about every 600 m) when zoomed in, so you can tell them apart on a close-up of the apron.
- **Release benchmark and soak test** (`npm run benchmark`, `npm run soak`): 20 one-hour sessions on both runways with an automatic controller. [docs/benchmarks.md](docs/benchmarks.md) compares all versions since 0.1 (departures per hour x2.9, collisions 11 → 0, go-arounds 53 → 2) and tracks the simulated traffic hours; major releases get a statistics section there.
- Test files report how many hours of traffic they simulated.
- Roadmap: proposed criteria and path to version 1.0.

### Changed

- Mobile mode is now **tablet mode**, optimised for the iPad.
- Smoother touch navigation: two fingers pan and zoom at the same time, one finger also pans when the drag starts on an aircraft, no jump after a pinch, no hover hit-testing for touch.
- The page itself can no longer scroll, bounce or zoom (only the scope zooms).
- The command line is a plain-text editable field instead of a form `<input>`, so Safari on iPad no longer adds AutoFill buttons and form arrows to the keyboard bar.
- The help window has tabs: *Airport briefing*, *Phraseology*, *Controls*. F1 opens the tab used last.
- The Connect dialog's "Scenario seed" field is now "Scenario" and takes a seed or a scenario code.
- **EDDS stand sizes corrected** from the current ground movement chart and the parking/docking chart: stands 9, 19, 24 and 29 are code C stands (no wide-bodies); new wide-body positions **71A and 74A** overlapping 71+72 and 74+75; taxilane M east of H is code C only (new optional `maxWingspanM` on taxi edges, respected by the routing).
- Ground separation is about 4 times faster than in 0.4.0 (paths of other aircraft are sampled once per step).

### Fixed

- **Wide-bodies no longer park wing-to-wing with their neighbours**: a stand is only used (automatically, in the stand menu or by your instruction) if there is enough wingtip clearance to the aircraft on the neighbouring stands (4.5 m code C, 7.5 m code D and larger). Pilots answer e.g. `stand 72 is blocked, not enough wingtip clearance to the A332 on stand 71A`.
- An aircraft taxiing to a stand now reserves it, so nobody else is sent there.
- Gridlock when an arrival from a shallow-angle exit (F) crossed a parallel taxiway in front of a departure: aircraft now look 400 m along the other's path, oncoming traffic is never treated as "following", and an aircraft that stands in another's way is never driven into.
- iPad: tapping the command line pushed the whole page up; the layout now shrinks to the area above the keyboard bar.
- With a hardware keyboard on iPad, the first typed letter was lost ("taxi" became "axi").

## [0.4.0] - 2026-10-08

Settings, mobile mode and better ground handling.

### Added

- **Settings menu** (`SETTINGS` in the toolbar or F2), applied live and stored in the browser: device layout, interface size, tag size, scope orientation, routes, pilot voices (on/off, volume, speed), automatic voice transmission, recognition accent, traffic density and special events.
- **Mobile mode** (phone-laptop slider in the settings; touch-only devices start in it): + / - / home zoom buttons, first tap selects an aircraft and the second tap (or a long press) opens its menu, quick-action bar for the selected aircraft (PUSH, TAXI, HOLD, CONT, TWR, MENU), larger touch targets and tags, sub-menus open with a tap, lists start collapsed on narrow screens.
- **Intersection departures like in real operations**: `advise able for departure from intersection D` / `are you able intersection D`. The crew compares the take-off run available with what its aircraft type needs (new per-type figure, varied per flight) and answers `affirm, able intersection D` or `negative, we require full length`; a taxi instruction to an intersection that is too short gets `unable intersection D, we require full length`. Aircraft menu: *Able intersection?*.
- **AI Tower handles stranded departures**: a departure handed to Tower that stopped short of the holding point (for example after `hold short of taxiway A` instead of `taxi to holding point A`) is taxied on to the holding point if it is close, or sent back to Ground.
- Pilots blocked for over a minute by an aircraft that waits for instructions call `we are blocked by X, waiting on the taxiway ahead, request instructions`.
- Cancelling a pushback that is already moving tows the aircraft back onto the stand.
- Tug turnaround: an airliner that has been stuck for 30 s accepts a route that needs a 180 degree turn and waits 100-160 s for a tug.

### Changed

- **Airliners (wingspan above 25 m) no longer turn around on the spot**: a route that needs a 180 degree turn (for example `taxi to holding point A via N` while facing west) is answered with `unable, we are facing west and cannot turn around here, say again route`.
- Ground separation: traffic behind an aircraft no longer blocks it, and crossing or merging paths are resolved by a priority rule (the aircraft that would arrive later waits outside the other one's lane; the decision is kept until the conflict is over).
- EDDS: the vacate points behind exits F and G were moved off taxiway S, so an arrival waiting there no longer blocks traffic on S.

### Fixed

- A whole area could lock up when a landed aircraft waited at its vacate point on taxiway S.
- An aircraft pulling out in front of approaching traffic could give way to the traffic behind it, which then ran into it (collision).
- `blocked` requests stayed open (with reminders) after the traffic had moved on.

## [0.3.0] - 2026-10-07

Real EDDS layout.

### Added

- **EDDS digitised from the AIP aerodrome charts** (AD 2 EDDS 2-5 / 2-7, AMDT 10/26):
  - real taxiways: parallels N and S, O, M, L2, L3, rapid exits I/H/F/D/B, connectors K/Y, G, E, C, A, W, south taxiways Z/R/V,
  - real holding point names (A-K, W, Y),
  - real stands: 9-19, 24-36, 40-48 and 50-56 (drive-through), 60-65, 71-75, Apron South 100-107,
  - aprons, terminals and other buildings.
- **Scope rotation** (`ROT` button): runway horizontal like the aerodrome chart (default) or north-up.
- **Standard taxi flows** per runway in use (EDDS 25: S eastbound, N westbound; 07: both westbound). Automatic routes and menu suggestions follow them.
- Drive-through stands: no pushback, the aircraft leaves forwards.

### Changed

- Holding points are named after their taxiway (`holding point A`) instead of the old invented `G1`, `F2` ...
- Business jets prefer stands 60-65; Apron South (cargo) is used when Apron North is full.

### Fixed

- A node a few metres behind the aircraft was treated as "ahead", so a route could silently reverse direction.

## [0.2.0] - 2026-10-07

Feedback round 1.

### Added

- MIT license (`LICENSE`).
- **ATIS editor**: click `RWY`, `ATIS`, wind or QNH in the toolbar to set the runway in use, wind, QNH and the information letter. Runway changes re-plan departures that are not yet taxiing (runway and SID) and re-sequence arrivals further out than 3.5 NM. The ATIS no longer changes on its own.
- **Extended phraseology**:
  - `cancel pushback` / `stop pushback` / `continue pushback`,
  - conditional clearances (`behind the A320 passing from left to right, ...`, `when clear of DLH5AB, ...`),
  - queue positions (`number 2 for pushback`),
  - expected delays (`expect pushback in 5 minutes`),
  - incomplete taxi instructions with a clearance limit (`taxi via N, hold short of F`),
  - `along` as a synonym for `via`.
- **Voice control for voice-only operation**:
  - the best of up to five recognition alternatives is used,
  - fuzzy telephony and flight-number matching,
  - corrections for common misrecognitions, number words ("twenty five") and "point" in frequencies,
  - the pilot who called last is addressed when no callsign was understood and nothing is selected,
  - pilots stop speaking while you transmit,
  - additional push-to-talk keys: Right Ctrl and Insert.
- **EuroScope-like tags**: tag items are clickable (callsign/type: flight plan card with the radiotelephony callsign, cleared-to: taxi menu, status: aircraft menu). Hovering over the callsign shows the telephony (e.g. `SPEEDBIRD 947`), which is also shown in front of the command line.
- **Special events** (Connect dialog, default on): medical emergencies on arrival (2%) and while taxiing out (1%), with a bonus for parking within 6 minutes; rejected take-offs (1.5%).
- Aircraft menu: stop / cancel pushback, `number ... for ...`.
- Research documentation on tower operations and separation minima (`docs/tower-operations.md`).

### Changed

- **AI Tower rewritten**:
  - departure separation (2 min behind heavy, 1 min on diverging / 2 min on the same SID route),
  - line-up behind landing or rolling traffic,
  - immediate departures,
  - take-off when the next arrival is about 2 NM or more away,
  - RRSM-like landing behind a departure,
  - blocked exits are skipped.

  In a two-hour heavy-traffic test the mean wait at the holding point dropped from ~5.5 min to under 2 min, with no go-arounds.
- **Approach spacing**: wake turbulence minima; 4 NM base, 6 NM gaps when departures are waiting, 8 NM with a long queue.
- The runway is no longer chosen in the Connect dialog; it follows the wind (ATIS).
- Taxi routing no longer plans turns sharper than 150° or U-turns. A turn-around on the spot is only used as a last resort.
- Landing aircraft on their exit now keep visual separation like taxiing aircraft.

### Fixed

- Arrivals briefly turned back towards the runway when they got their taxi instruction.
- After a pushback facing west, aircraft wanted to taxi the "wrong way" (requiring a 180° turn) instead of via D, N.

## [0.1.0] - 2026-10-07

First playable version: **Ground position at Stuttgart (EDDS)**.

### Added

- Browser application (TypeScript, Vite) with a EuroScope-style ground radar scope: aerodrome chart, aircraft silhouettes, draggable data tags, zoom and pan, route display.
- Connect dialog to choose airport, position, active runway, traffic density and scenario seed (only EDDS / Ground enabled so far).
- Departure and arrival lists with status, frequency and pending-request timers.
- Message window with a single-frequency radio model, plus a command line with history and live parse and route preview.
- ICAO phraseology parser: pushback (with facing), start-up, taxi with `via` routes to holding points, runways and stands, hold short, cross runway, hold position, continue, give way, expedite, contact/monitor, standby, say again. Accepts ICAO callsigns, telephony callsigns, the selected aircraft, and spoken numbers and letters.
- Right-click aircraft menus that generate proper phraseology, with route preview on hover.
- AI pilots: pushback and taxi requests, read-backs, "unable"/"confirm" replies, reminders, see-and-avoid on the ground, deadlock reports.
- AI Tower: final approach, landing roll-out and exit choice, departure sequencing, line-up and take-off, go-arounds, runway incursion detection.
- Traffic generator with three densities, realistic operators and callsigns, and stand allocation.
- EDDS airport data: real runway coordinates and frequencies, approximate taxiway network, 35 stands, holding points, rapid exits.
- Text-to-speech for pilots and push-to-talk speech recognition for the controller (Web Speech API).
- Score and incident statistics.
- Documentation: README, getting started, user guide, phraseology reference, EDDS airport page, simulation model, architecture, airport data format, roadmap, contributing guide.
- GitHub Actions: CI (type check, tests, build) and GitHub Pages deployment.
