[Documentation](README.md) › Phraseology

# Phraseology reference

Ultimate ATC understands controller instructions written or spoken in **ICAO phraseology** (ICAO Doc 4444 / Doc 9432 style, as used on VATSIM) - and at US airports (San Diego) the **FAA** forms as well, see [FAA phraseology](#faa-phraseology-us-airports). This page lists everything the parser understands, what the pilots read back, and what the pilots say on their own.

The parser lives in [`src/core/phraseology/parser.ts`](../src/core/phraseology/parser.ts). Its behaviour is covered by [`tests/parser.test.ts`](../tests/parser.test.ts).

- [General rules](#general-rules)
- [Callsigns](#callsigns)
- [Instructions](#instructions)
- [Combining instructions](#combining-instructions)
- [Pilot read-backs and replies](#pilot-read-backs-and-replies)
- [Pilot calls](#pilot-calls)
- [Spoken input](#spoken-input)
- [FAA phraseology (US airports)](#faa-phraseology-us-airports)
- [Not supported (yet)](#not-supported-yet)

---

## General rules

- **Case and punctuation don't matter.** `DLH5AB Taxi To Holding Point A, via L2, S.` and `dlh5ab taxi to holding point a via l2 s` are the same.
- **Filler words are ignored:** `roger`, `please`, `thanks`, `good day`, `bye`, `correction`, `the`, `and` ...
- **Words that are not understood** are listed in the preview (`ignored: ...`). If nothing at all is understood, the pilot replies `Say again, <callsign>?` (-2 points).
- **Designators** can be typed (`A`, `L2`, `25`, `118.805`) or spelled in words (`alpha`, `lima two`, `two five`, `one one eight decimal eight zero five`). Taxilanes with a dot (Leipzig `Z4.1`) are typed `z4.1` or said `zulu 4 point 1`.

## Callsigns

The callsign can be written in any of these ways:

| Form                                        | Example                              |
| ------------------------------------------- | ------------------------------------ |
| ICAO callsign                               | `DLH5AB`, `THY1734`, `DCMGB`         |
| Radiotelephony designator + flight number   | `Lufthansa 5AB`, `Turkish 1734`, `Wizz Air 12AB` |
| Spelled out                                 | `Lufthansa five alpha bravo`         |
| Flight number only, if unique               | `5AB`, `1734`                        |
| At the end of the transmission              | `pushback approved, DLH5AB`          |
| **Omitted**: the selected aircraft is used  | `taxi to stand 14 via N, R`          |

Radiotelephony designators of the simulated operators:

| ICAO | Telephony   | ICAO | Telephony  | ICAO | Telephony |
| ---- | ----------- | ---- | ---------- | ---- | --------- |
| AFR  | Airfrans    | DLH  | Lufthansa  | RYR  | Ryanair   |
| AUA  | Austrian    | EWG  | Eurowings  | SWR  | Swiss     |
| BAW  | Speedbird   | ITY  | Itarrow    | SXS  | Sunexpress |
| CFG  | Condor      | KLC  | City       | THY  | Turkish   |
| CLH  | Hansaline   | KLM  | KLM        | TUI  | Tuijet    |
| PGT  | Sunturk     | VLG  | Vueling    | WZZ  | Wizz Air  |

US operators (San Diego):

| ICAO | Telephony   | ICAO | Telephony  | ICAO | Telephony |
| ---- | ----------- | ---- | ---------- | ---- | --------- |
| AAL  | American    | HAL  | Hawaiian   | SKW  | Skywest   |
| ACA  | Air Canada  | JAL  | Japanair   | SWA  | Southwest |
| ASA  | Alaska      | JBU  | Jetblue    | UAL  | United    |
| DAL  | Delta       | MXY  | Moxy       | UPS  | UPS       |
| FDX  | Fedex       | NKS  | Spirit Wings | WJA | Westjet  |
| FFT  | Frontier Flight | QXE | Horizon  | SCX  | Sun Country |

Asian operators and long-haul traffic (Phuket):

| ICAO | Telephony   | ICAO | Telephony  | ICAO | Telephony |
| ---- | ----------- | ---- | ---------- | ---- | --------- |
| AFL  | Aeroflot    | IGO  | Ifly       | QTR  | Qatari    |
| AIQ  | Thai Asia   | JST  | Jetstar    | SIA  | Singapore |
| AXM  | Red Cap     | KAL  | Koreanair  | TGW  | Scooter   |
| BKP  | Bangkok Air | MAS  | Malaysian  | THA  | Thai      |
| CES  | China Eastern | NOK | Nok Air   | TLM  | Mentari   |
| CPA  | Cathay      | ETD  | Etihad     | TVJ  | Thaiviet Jet |
| UAE  | Emirates    | VJC  | Vietjet    |      |           |

Latin America and long-haul (Quito):

| ICAO | Telephony   | ICAO | Telephony  | ICAO | Telephony |
| ---- | ----------- | ---- | ---------- | ---- | --------- |
| LNE  | Aerolane    | AVA  | Avianca    | IBE  | Iberia    |
| GLG  | Aerogal     | CMP  | Copa       | AEA  | Europa    |
| LPE  | Lanperu     | LCO  | Lan Cargo  | CLX  | Cargolux  |

**Radar vectors instead of a SID** (Quito runway 18, which has no SID in the simulator): `cleared to Guayaquil, radar vectors, flight planned route, climb 17000 feet, squawk 4321` - typed, `RV` works as the SID too. The crew reads back "radar vectors"; departures on radar vectors are spaced 2 minutes apart like departures on the same SID.

Bolivia (La Paz): `BOV` - Boliviana.

Caribbean (St. Maarten):

| ICAO | Telephony   | ICAO | Telephony  | ICAO | Telephony |
| ---- | ----------- | ---- | ---------- | ---- | --------- |
| WIA  | Windward    | BWA  | Caribbean  | ACA  | Air Canada |

At St. Maarten there is no Ground: Delivery hands the crews to the Tower (`contact tower`), which also gives the taxi instructions.

United Kingdom (London Gatwick):

| ICAO | Telephony | ICAO | Telephony | ICAO | Telephony      |
| ---- | --------- | ---- | --------- | ---- | -------------- |
| EZY  | Easy      | WUK  | Wizz Go   | TOM  | Tomson         |
| EXS  | Channex   | ICE  | Iceair    | TAP  | Air Portugal   |
| RAM  | Royalair Maroc |  |         |      |                |

Two-letter taxiways (Gatwick AN, AS, NA, QA, BR, ER, FR, GR, ...) are typed as they are (`taxi to holding point M1 via J, AN, AS`) or spoken letter by letter (`via november alpha, papa, kilo`). Designators with a word (München B12WEST) are typed in one word or spoken with it: `via B12, B12WEST, S7` or `via bravo one two, bravo one two west, sierra seven`.

New Zealand (Wellington):

| ICAO | Telephony   | ICAO | Telephony  | ICAO | Telephony |
| ---- | ----------- | ---- | ---------- | ---- | --------- |
| ANZ  | New Zealand | FJI  | Pacific    | SDA  | Sounds    |
| CVA  | Chatham     | QFA  | Qantas     | JST  | Jetstar   |

Stands with letters are said letter by letter in the phonetic alphabet: `taxi to stand romeo 2 sierra` (R2S), `stand 24 alpha november` (24AN); typed, `stand R2S` works too.

General aviation aircraft use their registration as callsign, for example `DCMGB`, spoken "Delta Charlie Mike Golf Bravo"; in the US an N-number such as `N436GR`, spoken "November four three six Golf Romeo".

## Instructions

Notation: `[optional]`, `a | b` = alternatives, `X` = taxiway, `HP` = holding point, `RWY` = runway designator, `STAND` = stand number.

### Pushback and start-up

| You say                                                      | Effect                                                                                       |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `pushback approved` / `push back approved` / `push approved` | Pushback. The pilot chooses the facing that gives the shortest taxi to the departure runway. |
| `pushback approved facing east` (`face west`, `nose north`)  | Pushback so the nose points in that direction afterwards                                     |
| `pushback approved tail east`                                | Same with the tail direction (tail east = facing west)                                       |
| `push and start approved [facing ...]`                       | Pushback with engine start during the push. The aircraft is ready for taxi sooner.           |
|                                                              | While a thunderstorm is overhead, ground handling has stopped: `unable, ground handling has stopped, lightning alert` (also for taxi from a drive-through stand). |
| `start-up approved` / `startup approved`                     | Engine start on the stand. Combine with a later pushback; it shortens the start-up after the push. |
| `cancel pushback` / `pushback cancelled`                     | Before the tug moves: the pushback is cancelled, the aircraft stays on the stand. Already moving: the tug **tows the aircraft back onto the stand**. Either way it calls again in 1-2.5 minutes. |
| `stop pushback` / `stop the push`                            | The push stops immediately (read-back `stopping pushback`)                                   |
| `continue pushback` / `continue push`                        | Resumes a stopped pushback                                                                   |
| `tow back onto stand 14 approved` / `tow back approved` / `tow approved` | To a crew whose engine will not start (special event, it asks `request tow back onto stand 14`): a tug comes (2-5 minutes) and tows the aircraft back onto its stand. Back there the flight goes to maintenance and gets a new TOBT 20-40 minutes later. `cancel pushback` does the same. |

Notes:

- Facing is matched to the nearest compass direction of the taxilane: at EDDS terminal stands (taxilane M), `east` means towards L2 / H and `west` towards L3.
- A pilot who hasn't called yet and is still boarding replies `negative, we are still boarding, we will call you when ready`.
- Stands without pushback (none at EDDS yet) reply `no pushback required ...`.

### Taxi

```
taxi [to] DESTINATION [via|along X [,] X ...] [hold short of ...] [cross runway RWY]
taxi via X X ... to DESTINATION
taxi via|along X [,] X ..., hold short of TAXIWAY|runway RWY        (incomplete taxi instruction)
```

| Destination                                    | Example                                          |
| ---------------------------------------------- | ------------------------------------------------ |
| Holding point                                  | `taxi to holding point A via L2, S`              |
| Holding point with runway                      | `taxi to holding point D runway 25 via H, S`     |
| Correcting a wrong holding point in the read-back | `negative, taxi to holding point B` - with the option *Crew mistakes on the ground* about 4 % of crews read back the neighbouring entry (`Taxi to holding point C`); not corrected within 40 s they taxi there |
| Apron entry (München N1-N4, S1-S8)             | `taxi to N3`, `taxi to S5 via S` - to the holding position line at the apron entry; there the crew reports `holding at N3, request further taxi` |
| Runway entry by its name (short form)          | `taxi to A6`, `taxi to entry A6`, `taxi to intersection B10 runway 08R` - the same as `taxi to holding point A6`; only names of runway holding points (not plain taxiways); the crew reads back the full form |
| Runway (the pilot picks the full-length holding point on the shortest route) | `taxi to runway 25 via N` |
| Runway at an intersection                      | `taxi to runway 25 at D`                         |
| Stand                                          | `taxi to stand 14 via N, R` (also `gate 14`, `parking position 14`; lettered stands `stand G1` / `stand golf 1`) |
| De-icing pad (scenario option [de-icing](scenarios.md#de-icing)) | `taxi to de-icing pad DP2 via N` (also `de-icing position 2`, `deicing pad delta papa 2`; `taxi to de-icing via N` = the free pad nearest to the aircraft) |

**The `via` list** must name the taxiways in the order they are used. The router finds the shortest path that follows exactly these taxiways. Taxiways that controllers usually leave out may be omitted:

- the apron taxilane the aircraft starts on (for example `R` after pushback at the terminal),
- the taxiway the aircraft is currently on,
- the taxilane or taxiway the destination lies on (for example `M` for a terminal stand, `A` for holding point A).

**Coloured guide lines** for parallel taxiing are taxiways of their own: at Cologne/Bonn `M BLUE` / `M ORANGE` and `N BLUE` / `N ORANGE` next to the yellow centre lines M and N. Say the colour after the letter: `taxi to runway 13L via november blue, mike blue` or `via N BLUE, M BLUE`; `hold short of mike orange` works the same way.

So after a pushback from stand 14 facing east, `taxi to holding point A via L2, S` is accepted and gives the route M -> L2 -> S -> A. Without any `via`, the pilot takes the **shortest route**, avoiding runway crossings where possible. This is convenient, but not proper phraseology.

**Left-out taxiways**: crews are not pedantic. If the via list leaves out a connecting taxiway (`taxi to holding point A via S` from stand 14, where L2 links M and S), the crew takes the obvious connection - at most two added taxiways and 600 m between the ones you named; after the last one it follows one taxiway to the destination - and reads back the whole route: `Taxi to holding point A via M, L2, S, Lufthansa 5AB`. Check the read-back.

If the route is impossible, the pilot replies `unable to follow route via S, say again route`. An unknown taxiway gives `confirm taxiway Q, we can't find it`. A taxiway closed by the scenario (shown red and hatched, in the ATIS) gives `unable, taxiway S closed` - also for a holding point or `vacate via` on it; see [closed taxiways](scenarios.md#closed-taxiways). The live preview in the command line shows these problems **before** you transmit.

**Incomplete taxi instructions** (clearance limit): `taxi via S, hold short of E` or `taxi along R, D, N, hold short of runway 25`. There is no destination; the aircraft taxis along the via taxiways and stops at the hold-short point, which is the clearance limit: at the intermediate holding position before the junction with E where the charts have one, otherwise with the nose 40 m from the centre line of E; or at the runway holding point. The read-back is `Taxi via S, hold short of taxiway E, ...`. Then give the rest of the route with a normal taxi instruction. `continue taxi` at a clearance limit gets `confirm where to taxi`.

**No turning around on the spot**: an airliner (wingspan above 25 m) cannot make a 180 degree turn on a taxiway. If the route you give would need one, for example `taxi to holding point A via N` for an aircraft facing west on N when A is to the east, the pilot replies `unable, we are facing west and cannot turn around here, say again route`. Give a route that continues in the direction the aircraft is facing, or loops around. Smaller aircraft (business jets, CRJ900) can turn around. Exceptions:

- at a runway holding point (there is room to turn), and
- when the aircraft has been **stuck** for over 30 seconds (blocked by other traffic): a route that needs a turn is accepted, the pilot reads it back with `we need a tug to turn around, expect about 7 minutes`, and starts taxiing 5-10 minutes later. Use this to solve a [deadlock](glossary.md) when there is no junction left to turn off (the *Resolve conflict* menu offers it).
- when it stopped short of a [blocked taxiway](simulation.md#special-events) (special event): with no way round ahead it asks for the tug itself.

**Turning around on purpose**: `turn around, taxi to stand 208` (or `taxi to stand 208, turn around`) - the route starts the other way round. An airliner needs a tug for it (`... we need a tug to turn around, expect about 7 minutes`), a smaller aircraft turns on the spot. *Resolve conflict* uses it when an aircraft can only get out of a conflict by turning around; without it the crew would take a route forwards that leads back into the conflict.

**Intersection departures**: ask first, as in real operations:

| You say                                                         | Pilot replies                                              |
| --------------------------------------------------------------- | ---------------------------------------------------------- |
| `advise able for departure from intersection D` / `are you able intersection D` / `confirm able to depart from D` | `Affirm, able intersection D, ...` or `Negative, we require full length, ...` |

The crew compares the take-off run available from that intersection (the published value where the airport data has one, e.g. Stuttgart 25 from C 2175 m) with what their aircraft needs today (a figure per type, e.g. A320 about 2100 m, A330 about 2800 m, Citation about 1200 m, varied per flight by -10 % / +15 %). An aircraft that is not able replies `unable intersection D, we require full length` when you send it to that holding point anyway. Asking for a holding point that is not an entry to the runway in use gets `confirm intersection X, it is not an entry to runway 25`. The aircraft menu has *Able intersection?* for the intersections of the runway in use.

**Stand assignments**: the crew knows from its stand charts whether its aircraft fits (`unable, stand 22 is too small for us`), but not whether the stand is free - it accepts the instruction and only finds out when it sees the stand. About 150 m before it, it stops and calls: `Stuttgart Ground, Eurowings 7TK, stand 14 is occupied, request another stand` (or `stand 72 is blocked, not enough wingtip clearance to the A332 on stand 71A, request another stand`). An aircraft just pushing back from the stand (or taxiing onto the one next door) is waited for without a call. You can see it before: the preview warns in orange (`-- stand 14 taken by DLH5AB`).

**During pushback or start-up** a taxi instruction is accepted and read back. The aircraft starts taxiing once its engines are running.

### Hold short, hold, continue

| You say                                        | Effect                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `hold short of taxiway D` / `hold short D`     | Stops before the route joins or crosses taxiway D: at the intermediate holding position of the charts (the dashed line before the junction) where there is one, otherwise with the nose 40 m from the centre line of D - clear of traffic on D |
| `hold short of runway 25`                      | Cancels a crossing clearance; the aircraft stops at the runway holding point              |
| `hold position` / `hold` / `stop`              | Stops immediately                                                                          |
| `continue taxi` / `continue`                   | Cancels *hold position*, *give way* and the current or next *hold short of taxiway*       |
| `expedite taxi`                                | Taxis about 5 kt faster                                                                    |
| `taxi slower` / `reduce taxi speed`              | Taxis at 60 % of its normal pace, to space out aircraft that meet at a junction             |
| `resume normal taxi speed`                     | Cancels *expedite* or *taxi slower*                                                        |
| `read back hold short instructions` / `confirm [you are] holding short of runway 25` | Asks for a hold short the crew left out of its read-back (option *Crew mistakes on the ground*) |
| `caution jet blast` / `caution work in progress on taxiway N` / `caution birds on taxiway N` | Information; the crew answers `roger` |

Hold short can be part of the taxi instruction (`taxi to holding point A via L2, S, hold short of taxiway H`) or sent on its own to an aircraft that is already taxiing. `continue taxi` does **not** clear an aircraft across a runway. The pilot then asks `confirm cleared to cross runway 07/25`.

### Runway crossing

| You say                    | Effect                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------- |
| `cross runway 25`          | Clears the aircraft to cross runway 07/25 at the holding point it is waiting at, or at the next one on its route - that crossing only: a route that crosses the same runway again later stops there again |
| `taxi ... , cross runway 25` | Crossing clearance as part of the taxi instruction                                         |

Every runway holding position on a route is a **mandatory stop** unless a crossing clearance was given. Aircraft never enter the runway on their own. Read the [simulation model](simulation.md#runway-incursions-and-go-arounds) to see when a crossing counts as an incursion.

### Conditional clearances

```
behind TRAFFIC [description], INSTRUCTION
when clear of TRAFFIC [description], INSTRUCTION
after TRAFFIC [has passed], INSTRUCTION
```

`TRAFFIC` is a callsign in any form (`behind DLH5AB`, `behind Lufthansa 5AB`) or `the` + an aircraft type: `the A320`, `the A321`, `the 737`, `the Boeing`, `the Airbus`, `the Embraer`, `the Dash`, `the ATR`, `the jet`, `the heavy`. The description after the traffic ("passing from left to right", "on M", "coming out of L2") is read back but not interpreted.

```
DLH5AB, behind the A320 passing from left to right, push and start approved, facing east
EWG7TK, when clear of the Boeing, taxi to holding point A via L2, S
```

- The pilot has to **identify the traffic**: a callsign must be on the ground or landing (on final within 8 NM, or rolling out); a type must match a moving (not parked) aircraft within 1500 m - or, with `the landing ...` / `the arriving ...`, an aircraft on final - and the nearest one is taken. If not, the reply is `Negative contact with the A320, say again` and nothing is executed.
- Pushbacks, taxi instructions, crossings, *continue*, line-ups and take-offs then wait until the traffic **has passed**: it came closest and is now at least 40 m further away again, clear of the wingtips, and its route ahead no longer comes close. They also start if the traffic stops more than 300 m away, or after at most 4 minutes.
- **Behind landing traffic** (`behind landing EWG7TK, line up and wait behind`, `behind the landing A320, line up and wait behind`): the departure waits while the arrival is on final and lines up once it has landed and rolled past the departure's entry (or left the runway before it). After a go-around the condition no longer applies.
- The read-back starts with the condition: `Behind the A320 passing from left to right, push and start approved, facing east, Lufthansa 5AB`.

### Give way / follow

| You say                                   | Effect                                                                                    |
| ----------------------------------------- | ----------------------------------------------------------------------------------------- |
| `give way to EWG7TK [from the left]`      | The aircraft stops until the named traffic has passed (see conditional clearances), then continues on its own |
| `follow EWG7TK` / `follow the A320 [from your left]` / `follow company traffic` | Taxi behind that traffic: the crew takes its way to the same runway or apron and keeps behind it. Unable if the traffic is behind the crew, parked, or coming the other way. For final and the circuit see [VFR flights](#vfr-flights-tower) |

Words after the callsign ("from the left", "passing left to right") are ignored. The callsign of the traffic can be in any form listed under [Callsigns](#callsigns).

### Follow-me and tows

| You say | Effect |
| ------- | ------ |
| `follow the follow-me` / `follow follow-me 1` | A follow-me car drives from its base to the aircraft and leads it along its route (ICAO: FOLLOW (description of vehicle)). Without a route of its own (just vacated) the aircraft is led to its allocated stand. |
| `follow the follow-me to stand 14 [via N, L2]` / `taxi to stand 14 via N, follow the follow-me` | The same with a destination |
| `Tug 5, tow approved [to stand 45] [via M, N]` | Approves a tow (ICAO PANS-ATM: TOW APPROVED VIA (routing)). Without a destination the tug tows to the stand it asked for. A tug on a stand that needs a pushback pushes the aircraft off first. |
| `Tug 5, hold position` / `continue` / `hold short of ...` / `cross runway 25` / `give way to ...` | As for aircraft |

Tugs are addressed by their callsign: `Tug 5` (TUG5). They refuse `pushback approved` (`we are a tow, request tow approval`) and hand-offs (`we stay on your frequency until the tow is complete`).

### Vehicles

Vehicles on the manoeuvring area are controlled like aircraft, with one difference in wording: vehicles get **"proceed"**, aircraft get "taxi" (vehicles are never "cleared"). Callsigns: `Follow-me 1` / `Follow-me 2` (FME1, FME2) and `Tug 1` ... `Tug 9` (TUG1 ...).

| You say | Effect | Read-back |
| ------- | ------ | --------- |
| `Follow-me 1, proceed [to DCEEO] [via N, F]` | The follow-me drives to the aircraft it is assigned to (along the taxiways you give, otherwise the shortest way) | `Proceeding to DCEEO via N, F, Follow-me 1` |
| `Follow-me 1, proceed to base [via ...]` / `return to base` / `return to the fire station` | Drives back to its base (job finished, or cancelled) | `Proceeding to base, Follow-me 1` / `Returning to base, Follow-me 1` |
| `Follow-me 1, report position` / `say position` | Where the car is and what it does | `On taxiway N, leading DCEEO, Follow-me 1` / `At the base, Follow-me 1` |
| `Follow-me 1, hold position` | Stops (while leading: the aircraft behind it stops too) | `Holding position, Follow-me 1` |
| `Follow-me 1, continue` | Drives on | `Continuing, Follow-me 1` |
| `Follow-me 1, standby` | Acknowledges the request; the driver waits a little longer before asking again | - |
| `Tug 5, proceed [to stand 45] [via M, N]` | Same as `tow approved` | `Tow approved to stand 45 via M, N, Tug 5` |

Calls from vehicles:

| Situation | Example |
| --------- | ------- |
| Follow-me assigned to an aircraft (after `follow the follow-me`) | `Stuttgart Ground, Follow-me 1, request proceed to DCEEO at taxiway F` |
| Follow-me has brought the aircraft to its stand | `Stuttgart Ground, Follow-me 1, DCEEO is at the stand, request return to base` |
| Tow request | `Stuttgart Ground, Tug 5, request tow Eurowings A320 from stand 14 to stand 45` |

A follow-me only drives onto the taxiways after your `proceed`; the aircraft waits until the car is in front of it. Unanswered vehicles call again like pilots (every 60-90 s, up to five times). When the AI runs Ground (you staff Delivery only), vehicles do not call: their requests are approved automatically.

### Tower

| You say | Effect |
| ------- | ------ |
| `line up and wait [runway 25]` | Departure at (or taxiing to) the holding point lines up and waits. It is not a take-off clearance. |
| `line up and wait [runway 25], be ready for immediate departure` | The crew runs its checks on the way: after the take-off clearance it rolls at once |
| `are you ready for [immediate] departure` / `report when ready [for departure]` | Not every crew is ready at the holding point (cabin, take-off data, checklists; light aircraft do their engine run-up there): `Affirm, ready for immediate departure` or `Negative, cabin not ready yet, we need two more minutes`. It does not line up before |
| `behind landing EWG7TK, line up and wait behind` / `behind the landing A320, line up and wait behind` | Conditional line-up: the departure enters the runway once the landing aircraft has passed. |
| `[wind 250 degrees 8 knots [gusting 25 knots],] [runway 25,] cleared for take-off` | Take-off clearance. From the holding point the aircraft lines up and rolls without stopping. The wind is information only. In a thunderstorm overhead the crew refuses (`unable, thunderstorm overhead with windshear, we will wait until it has passed`); a jet in the night curfew refuses take-off and line-up (`unable, night curfew, jet departures are not permitted until 0600 local`). |
| `hold position, cancel take-off [, I say again, cancel take-off]` / `stop immediately` | Cancels a take-off clearance; during the roll the crew stops below 80 kt (`unable, we are taking off` above). |
| `disregard` | Cancels what was said before it in the transmission (ICAO: consider that transmission as not sent): `..., disregard` alone sends nothing and clears the command line; `..., disregard, DLH5AB hold position` sends only what follows. Spoken or typed. |
| `say reason` / `report reason [for the rejected take-off]` | After a rejected take-off: the crew gives the reason and says whether it returns to the stand or can depart again (also on Ground). Without a rejected take-off: `negative, no problem on board`. |
| `[wind ...,] [runway 25,] cleared to land` | Landing clearance (required, otherwise the crew goes around at 0.5 NM) |
| `continue approach` (also just `continue` to an aircraft on final) | The landing clearance comes later |
| `continue approach, expect late landing clearance` (also `expect late landing clearance` alone) | The landing clearance will come late, for example because a departure is still rolling or an arrival is vacating. Common practice at European airports; it is **not** a landing clearance - the crew reads back `continue approach, expect late landing clearance` and still needs `cleared to land` |
| `continue approach, prepare for possible go-around` | The crew is prepared: a go-around it then has to make costs no more than one you instruct |
| `runway 26L, land after the A320` | **United Kingdom only** (CAP 413; Gatwick): by day and in good visibility an arrival may land behind the one still rolling out ahead - the crew keeps the distance |
| `wind 260 degrees 18 knots gusting 30` | A wind report on its own. In gusts and strong crosswinds some crews ask for it on final (`Eurowings 7TK, wind check`) |
| `maintain 160 knots until 4 miles` / `reduce speed to 150 knots` / `speed 170 knots` | Speed control on final (default until 4 NM, then the crew slows to its approach speed). Without it, arrivals fly 170-190 kt on the intercept and 160 kt until 4 NM anyway. Below the approach speed: `unable, our minimum speed is 135 knots`; above 210 kt or inside the given distance: unable; too fast to slow down by 2.5 NM: `unable 180 knots until 4 miles, we could not be stabilised` (180 kt until 6 NM works) |
| `reduce to final approach speed` | The crew slows to its final approach speed at once (to open a gap to the next arrival) |
| `resume normal speed` | Cancels a speed instruction: back to the normal speeds on final (160 kt until 4 NM) |
| `cleared for immediate take-off` / `cleared for take-off, no delay` | Take-off into a tight gap: brisk line-up and roll without waiting |
| `take off immediately or vacate runway` / `take off immediately or hold short of runway` | For a tight gap: the crew goes at once, or leaves the runway / stays at the holding point if it cannot make it |
| `[when] airborne contact radar 125.050` | With the line-up or take-off clearance: the departure changes by itself at 800 ft, without a call to you |
| `report airborne` | The crew calls after lift-off: `Lufthansa 5AB, airborne` |
| `go around [, I say again, go around]` | The arrival goes around |
| `vacate via E` | The exit to take after landing (used if it can still be reached; an exit marked for backtracking behind the aircraft is reached by turning around on the runway) |
| `take first left` / `take second right` / `vacate first convenient right` | The first (second) exit on that side the arrival can make |
| `expedite vacating` / `vacate without delay` | Traffic close behind: firm braking and the first exit it can make |
| `report vacated` | The crew calls when it is clear of the runway |
| `when vacated contact ground 118.605` | The arrival changes to Ground by itself once it is clear of the runway |
| `backtrack runway 24, line up and wait` / `backtrack runway 24` / `enter runway 24 and backtrack` / `backtrack runway 24, cleared for take-off` | **Backtrack**: the departure enters the runway at an intersection, taxis along it against the take-off direction to the runway end, turns around on the runway and lines up for a full-length departure. The runway is occupied all the time. From a holding point at the runway end: `unable to backtrack from W, we are at the runway end`. Where the airport uses an entry with a backtrack (Memmingen N for 24) the crew asks for it (`holding point N, ready for departure, request backtrack`) and refuses a plain line-up if the runway ahead is too short (`unable, we require a backtrack for departure, 1009 metres available from N`) |
| `backtrack, vacate via N` | Arrival: after landing turn around on the runway and backtrack to N (the exit is behind it) |
| `vacate via F, hold short of S` | Arrival: after vacating stop clear of S (nose 40 m from its centre line) - `unable` when the exit does not leave room for that between the runway holding point and S. The crew reports `runway 25 vacated via F, holding short of S` |
| `contact radar [125.050]` / `contact Langen Radar 119.200` / `contact departure` | Departure to Radar after take-off (`confirm contact Radar, we are not airborne yet` on the ground). Every radar frequency of the airport is accepted (Stuttgart: 125.050, and 119.200 for the southern SIDs); without a frequency the crew reads back the one of its SID |
| `contact ground [118.605]` | Arrival to Ground - from touchdown on (it calls Ground once vacated; still in the air: `confirm contact Ground, we are still airborne`) - or a crossing aircraft once it has vacated |
| `cross runway 25` | Crossing for an aircraft Ground handed over at the runway holding point |
| `cross runway 25 without delay` / `expedite crossing` / `cross runway 25, report vacated` | Quicker across / a call when it is clear |

A wrong runway is queried: `confirm runway 07, we are departing runway 25`. A departure with a CTOT that is not due yet still takes off when cleared (as a real crew would; slot compliance is the controller's job): the take-off counts as a slot violation. The take-off menu warns `CTOT: not before 1430!`.

### VFR flights (Tower)

At airports with VFR data (Stuttgart, Sylt; Jackson Hole with the FAA forms below) and with the option **VFR flights** on, light aircraft fly by sight between 07:00 and 20:00 local time. They enter and leave the control zone via the **reporting points** (Stuttgart: the compulsory reporting points W, E, S, L, O - said with the spelling alphabet, `sierra` = S; Sylt: N, H, W, L, S1, S2, E - `sierra 1` = S1) and fly the **traffic circuit** (Stuttgart: south of the runway - left-hand for 25, right-hand for 07; Sylt: north-east of it - left-hand for 14, right-hand for 32). Callsigns are registrations (`DEABC`, said as written).

**Routes with two points** (Sylt): HOTEL - WHISKEY and SIERRA 1 - SIERRA 2 run from the edge of the zone to an inner point. Name both, in the order they are flown: in `enter control zone via hotel, whiskey [, report whiskey]`, out `leave control zone via whiskey, hotel` (one point - `via hotel` - is understood too; the crew flies the whole route either way). Two points that are not one route: `unable, ... are not one route`. Which points are ways in and out depends on the runway in use (Sylt 14: in via NOVEMBER or HOTEL, WHISKEY, out via LIMA or SIERRA 2, SIERRA 1; 32: in via LIMA, SIERRA 1, SIERRA 2 or ECHO, out via NOVEMBER or WHISKEY, HOTEL).

| You say | Effect |
| ------- | ------ |
| `enter control zone via sierra [, not above 3000 feet] [, report sierra]` / `cleared to enter the control zone via sierra` / `enter control zone via hotel, whiskey, report whiskey` | Entry clearance for an arrival (or a local flight coming back) outside the zone. Without it the crew orbits right before the point. With `not above` it stays at or below that altitude. An unknown point: `unable, we don't know reporting point X`. On a two-point route the report comes at the point you name (`report whiskey`: the inner one). |
| `join left downwind runway 25` / `join right-hand downwind runway 07` / `join base runway 25` / `make straight-in [approach] runway 25` | How to join the circuit (without a side: the standard side of the runway). Also the answer to the report at the point. To a flight already on the downwind, `join base` turns it onto base now. A departure leaving the zone: `unable, we are leaving the control zone`. |
| `report downwind` / `report base` / `report final` / `report sierra` | Asks for a position report. On the downwind every flight reports anyway, with its intention: `DEABC, downwind runway 25, for full stop landing` (or `for touch and go`, `for stop and go`, `for low approach`). |
| `extend downwind [, I will call your base]` | No base turn until you say so; 2 NM beyond the threshold the crew asks `extended downwind runway 25, request base`, at 4 NM it turns by itself. On base already: `unable, we are already on base`. |
| `turn base now` | The base turn at once (on the downwind). |
| `number 2, follow the Cessna on downwind` / `number 2, follow DEXYZ` / `follow the A320 on final` | Follow the traffic landing ahead - by callsign or by type (`cessna`, `piper`, `diamond`, `cirrus`, an ICAO type): the crew reads back `number 2, traffic in sight` and turns base once the traffic is far enough ahead to be off the runway when it lands (it extends the downwind until then). Nothing ahead: `negative contact, say again the traffic`. |
| `cleared touch and go runway 25` / `[runway 25,] cleared for the option` | Touch-and-go: it lands, rolls on and takes off into the next circuit (+3 points). Without it a circuit flight that wanted a touch-and-go goes around at the end of the final. `cleared for the option` leaves the choice to the crew (touch-and-go, stop-and-go or low approach - what it asked for). |
| `cleared stop and go runway 25` / `runway 25, cleared low approach` | Stop-and-go: it lands, brakes to a stop on the runway, waits 15 s and takes off again; low approach: it flies down the final to about 50 ft over the threshold and climbs away into the circuit without touching down (each +3 points). Circuit crews now and then ask for one themselves (`..., downwind runway 25, for stop and go`). |
| `make two more circuits` / `[make] one more circuit` / `make another circuit` (FAA `make one more closed traffic`) | The number of circuits from the one it flies now: a flight that planned a full stop flies on (touch-and-go). Read-back `two more circuits`. Landed already: `negative, we have landed, full stop`; a flight leaving the zone: `unable`. |
| `this will be your last circuit` / `last circuit, full stop` / `make full stop` (FAA `make this a full stop`) | The circuit it flies now is the last one: it lands with a full stop (clear it to land). |
| `[wind ...,] runway 25, cleared to land` | A full stop landing (a circuit flight with circuits left reads back `..., full stop`). Without a clearance the crew goes around into the circuit (`going around, no landing clearance received`). |
| `make one orbit right` / `orbit left` / `make right-hand circuits [runway 07]` | A 360-degree turn for spacing / the circuit side. |
| `traffic 2 o'clock, 3 miles, opposite direction, Airbus A320 on final runway 25, 2000 feet [, report traffic in sight]` | Traffic information, in any of its parts: clock position, distance, direction (`opposite direction`, `same direction`, `crossing left to right`, `southbound`, ...), type (`Airbus A320`, `Cessna 172`, `Cessna`, `A320`, `helicopter`), where (`on final`, `on downwind`, `departing runway 25`, `at sierra`), altitude, `climbing` / `descending`. The crew looks for the aircraft that fits: `traffic in sight` if it sees it (an airliner from 4 NM, a light aircraft from 2.5 NM, less in poor visibility), else `looking out` (FAA `looking`) and `traffic in sight` once it sees it - or `negative contact` after 30 s if nothing fits. +2 points once per pair when the traffic is within 5 NM and 1500 ft. Also to IFR flights. |
| `caution wake turbulence [, departing A330]` | Wake turbulence caution to a light aircraft that lands, flies a low approach or takes off less than 2 minutes behind a heavier aircraft (medium or more) on the same runway: +2 points; without it the debriefing warns. Also in front of another instruction (`caution wake turbulence, departing A330, runway 25, cleared to land`). |
| `leave control zone via whiskey` / `leave control zone via whiskey, hotel` | A departure or local flight: the exit point - on a two-point route the exit point last (a circuit flight: `negative, we stay in the circuit`). |
| `squawk VFR, frequency change approved` (or `squawk 7000, ...`) | At the edge of the zone a departure asks `DEFGH, WHISKEY, leaving the control zone, request frequency change`: release it (+5 points). `squawk VFR` is 7000 (FAA: 1200). Without the release it leaves on your frequency (-5). |
| `cleared to cross control zone from sierra to whiskey, overhead [, not above 2500 feet] [, report overhead]` / `cross control zone via sierra and whiskey` / `cleared to cross control zone via hotel whiskey and lima` | **Zone crossing** for a flight that asked `..., request to cross control zone from SIERRA to WHISKEY`: it flies from the first point overhead the aerodrome (above the circuit) to the last one and asks there for the frequency change. Another way in or out than it asked for is fine; not in and out at the same point, not via an inner point (`unable, WHISKEY is not at the edge of the control zone`). A crossing does not land: `join ...` gets `negative, we are crossing the control zone, not landing`. |
| `report overhead` | The crossing reports `DEABC, overhead` over the aerodrome. |
| `..., special VFR` / `special VFR approved` | **Special VFR** below the VFR minima (visibility below 5000 m or ceiling below 1500 ft, down to 1500 m and 600 ft): with the entry, crossing or exit (`enter control zone via sierra, special VFR`), or alone in front of the take-off clearance (`special VFR approved, runway 25 cleared for take-off`; said after it, it counts first too). Without it the crew says `unable, the weather is below VFR minima, request special VFR`. One special VFR flight in the zone at a time: clearing a second one costs 15 points. |
| `contact ground` | After landing (`runway 25 vacated via E`): Ground taxies it to the general aviation apron. |

**Ground:** light aircraft park on aprons without numbered positions - the controller names the area (`taxi to apron GA2 [via N]`, also `apron golf alpha 2`; Jackson Hole `taxi to the FBO`) and the simulator picks the position. VFR departures call for taxi with their plan: `Stuttgart Ground, DEFGH, Piper Archer, apron GA2, information Q, VFR to Lahr via WHISKEY, request taxi` (`request taxi for circuits`, `VFR local flight via ECHO, request taxi`). There is no clearance and no start-up approval.

**Pilot calls (Tower):**

| Situation | Example |
| --------- | ------- |
| Arrival outside the zone | `Stuttgart Tower, DEABC, Cessna 172, VFR from Schwaebisch Hall, 3 minutes before SIERRA, 2500 feet, information Q, request to enter control zone for landing` |
| At the point (when asked to report it) | `DEABC, SIERRA` |
| On the downwind | `DEABC, downwind runway 25, for full stop landing` / `..., for touch and go` / `..., for stop and go` / `..., for low approach` |
| On final without a clearance | `DEABC, final runway 25` (`..., touch and go`, `..., low approach`) |
| Traffic information | `traffic in sight` / `looking out` (FAA `looking`), later `DEABC, traffic in sight` or `DEABC, negative contact` |
| Far out on the extended downwind | `DEABC, extended downwind runway 25, request base` |
| Ready at the holding point | `Stuttgart Tower, DEXYZ, holding point A, ready for departure, for circuits` / `..., ready for departure, via WHISKEY` |
| At the exit point | `DEFGH, WHISKEY, leaving the control zone, request frequency change` |
| Zone crossing outside the zone | `Stuttgart Tower, DEABC, Cessna 172, VFR from Schwaebisch Hall to Lahr, 3 minutes before SIERRA, 2800 feet, information Q, request to cross control zone from SIERRA to WHISKEY`; overhead (when asked) `DEABC, overhead` |
| Below the VFR minima | `..., request special VFR to enter control zone for landing`; on the ground `..., special VFR to Lahr via WHISKEY, request taxi`, `..., ready for departure, via WHISKEY, request special VFR` |
| Vacated | `DEABC, runway 25 vacated via E`; reminder `..., runway vacated, request taxi to apron GA2` |

### Approach / Departure (radar)

*Prototype, Stuttgart.* Only to aircraft on your radar frequency (Langen Radar). Headings are magnetic, three digits.

| You say | Read-back / effect |
| ------- | ------------------ |
| `identified` / `radar contact` | Answers the first call (`C/I`); no read-back. Usually followed by an instruction in the same transmission: `DLH5AB, Langen Radar, identified, descend altitude 5000 feet, QNH 1013` |
| `turn left heading 250` / `turn right heading 070` | `Left heading 250` - turns that way; the STAR, a direct-to or a holding are cancelled |
| `fly heading 250` | `Heading 250` (shortest turn) |
| `continue present heading` | `Continue present heading 274` |
| `descend altitude 5000 feet[, QNH 1013]` / `descend flight level 80` / `descend to FL80` | `Descending 5000 feet, QNH 1013` |
| `climb flight level 140` | `Climbing flight level 140` |
| `maintain 5000 feet` / `maintain flight level 80` | `Maintaining ...` (not `maintain 160 knots`, which is a speed) |
| `reduce speed 220 knots` / `increase speed 250 knots` / `speed 200` / `reduce 180 knots` | `Speed 220 knots`; below its minimum speed: `unable 150 knots, our minimum speed is 157 knots` |
| `no speed restrictions` / `resume normal speed` | `No speed restrictions` - its own speeds again |
| `maintain 160 knots until 4 miles` (on final) | As Tower: `160 knots until 4 miles` |
| `proceed direct LBU` / `direct TEKSI` / `fly direct STG` | `Direct LBU`; also spoken letter by letter (`lima bravo uniform`) |
| `hold over LBU [as published]` / `hold at LBU` | `Hold over LBU` - flies to the fix and holds there |
| `cleared ILS approach runway 25` / `cleared ILS 25` / `cleared RNP approach runway 07` / `cleared localizer approach runway 25` | `Cleared ILS approach runway 25` - captures the localizer from its heading, or (without a heading) flies to the final on its own. Usually with an intercept heading: `turn left heading 280, cleared ILS approach runway 25` |
| `report established [on the localizer]` | `Wilco` - reports `established localizer runway 25` |
| `via LBU 25 transition[, cleared ILS approach runway 25]` / `cleared TEKSI 25 transition` / `proceed via transition LBU 25` | `Via LBU 25 transition` - flies the RNAV transition to final (downwind, base, final to the FAF); a runway not in use: `confirm LBU 07 transition, the ATIS gives runway 25 for landing` |
| `contact Stuttgart Tower 118.805` | Arrival to Tower: `Tower 118.805, goodbye` |
| `contact Langen Radar 131.300` | Departure to its Center sector: `Langen Radar 131.300, goodbye` |

The crew queries what it cannot fly: an altitude above the transition altitude (`confirm flight level 70`), a flight level below the transition level (`confirm altitude 4000 feet, the transition level is flight level 60`), `climb` to a lower level (`confirm descend, we are at flight level 100`), a level above a departure's cruising level, a fix it does not know (`unable, confirm fix ABCDE`), an approach the runway does not have or that is not available (`unable ILS, the ILS runway 25 is not available, we can accept the RNP approach`), level or direct-to instructions on final (`unable, we are established on final runway 25`). A heading on final breaks the approach off (back to vectors, at least at the MVA).

### Clearance delivery

| You say | Effect |
| ------- | ------ |
| `cleared to Frankfurt, ETASA4B departure, flight planned route, climb via SID to altitude 5000 feet, squawk 2312` | IFR clearance (German form; the short form `cleared to Frankfurt via ETASA4B departure, climb 5000 feet, squawk 2312` works too). Clearance limit: destination name (`Frankfurt`, `Paris Charles de Gaulle`) or ICAO code (`EDDF`). SID: designator, also spelled (`echo tango alpha sierra alpha four bravo`). Optional: `runway 25`, `CTOT 1435`. Altitude: `5000 feet`, `five thousand feet`, `flight level 70`, also after `maintain`. Also `..., ETASA4B departure, ...` without `via`. |
| `readback correct` / `read back correct` | Confirms a readback |
| `squawk 2312` / `negative, squawk 2312` | Assigns (or corrects) a squawk code (octal digits 0-7) |
| `negative, climb via SID to altitude 5000 feet` / `negative, altitude 5000 feet` / `negative, flight level 70` | Corrects a wrong initial climb in the read-back |
| `CTOT 1435` / `slot 1435` | Tells the crew its calculated take-off time (at US airports `EDCT 1435` / `expect departure clearance time 1435`) |
| `start-up approved` | Start-up (needs the clearance) |
| `start-up at 1435` / `start-up at own discretion` | Start-up approved for that time (the crew asks for the Ground frequency a minute before) / approved now |
| `expect start-up at 1435` / `expect 10 minutes delay due traffic` | No approval: the crew waits and calls again |
| `contact ground 118.605` | Hand-off to Ground (needs the clearance) |

`cleared to cross runway 25` is a crossing clearance, not an IFR clearance. A datalink clearance (DCL) is sent from the aircraft menu, not by voice.

### Frequency change

| You say                                                  | Effect                                                         |
| -------------------------------------------------------- | -------------------------------------------------------------- |
| `contact tower 118.805` / `contact Stuttgart Tower 118.805` | Hand-off to Tower. The pilot reads back and changes frequency. |
| `contact tower`                                          | Same; the pilot fills in the frequency                         |
| `monitor tower 118.805` / `standby for tower 118.805`    | Silent hand-off: the crew changes the frequency and listens there without calling. Tower calls it when it is its turn; not called for 4 minutes (an arrival on Ground: 1 minute), it speaks up |
| `when ready contact tower` / `when vacated contact ground` / `when airborne contact radar` | The crew changes by itself at that moment |
| `negative, 118.805` / `tower is on 118.805`              | Corrects a wrong frequency in the read-back (option *Crew mistakes on the ground*) |
| `frequency change approved`                              | Departures: switch to Tower                                    |

A wrong frequency gets `confirm frequency 118.700 for Tower`. Departures that are still on the stand or pushing back reply `confirm contact Tower, we are not yet taxiing`. Station words understood: `tower`, `ground`, `apron`, `delivery`/`clearance`, `approach`/`radar`/`director`, `departure`, `center`/`centre`.

### Other

| You say          | Effect                                                                         |
| ---------------- | ------------------------------------------------------------------------------ |
| `standby`        | Acknowledges a request; the pilot doesn't call again for 2 minutes            |
| `roger`          | Acknowledges a call without an instruction (no read-back); the pilot doesn't call again for 4 minutes and stops flashing on the scope; the request stays open (its waiting time runs on) |
| `number 2 [for pushback\|start-up\|taxi\|departure]` | Queue position in busy periods. The pilot reads it back (`Number 2 for pushback`) and waits 60 s + 45 s per position before reminding you. The number is shown in the tag (`#2`) and in the list. |
| `expect pushback\|start-up\|taxi\|departure in 5 minutes` | Expected delay. The pilot waits that long (plus 20 s) before reminding you. |
| `say again`      | The pilot repeats their last transmission                                      |
| `blocked, say again` / `station calling, say again` / `last station, say again` | After a **blocked transmission** (option *radio mishaps*: two stations called at the same time, you heard a squeal): both stations call again at once, one after the other. Within 30 s of the squeal a plain `say again` without a callsign does the same. Unanswered, they call again on their own after 6-12 s. With no blocked call waiting: `No blocked transmission to repeat`. |
| `information K is current[, QNH 1018]` | To a crew that reported an old ATIS letter: they read back `Information K, QNH 1018`. A letter that is not broadcast gets `confirm information J, the ATIS is broadcasting information K`. `QNH 1018` alone is read back too. |
| `report position` / `say position` (aircraft on the ground) | The pilot reports where it is: `Taxiing on taxiway N`, `At holding point A`, `On stand 14` |
| `all stations, ...` | Broadcast to everybody on your frequencies, no read-back: `all stations, information B is now current, QNH 1013`, `all stations, runway 25 in use`, `all stations, expect delays`. `all stations, standby` puts every open request on hold for 2 minutes. Sent as `All stations, Stuttgart Ground, ...` |
| `line up ...`, `cleared for take-off`, `cleared to land` (to an aircraft on Ground frequency) | Not Ground's job. The pilot asks `confirm, we are on Ground frequency, contact Tower?` |

## Radio discipline

After an instruction the frequency belongs to the station you addressed: **nobody else calls until it has read back** (at most 5 s after your transmission has ended; then waiting calls may go ahead). Until then **SEND is locked**; start a transmission with `break break` to cut in anyway (`break break DLH5AB hold position`). If you address a second station before the first one has answered, the frequency is kept for the second one, and the first answers afterwards. After a pilot's call the others leave you **5 s** to answer before they call, and **2 s** after your transmission - so requests do not come in right after each other.

With the option **radio mishaps** (start dialog or settings, off by default) the frequency is less tidy: when two crews are waiting to call, now and then both press the button at once (2% of such calls, 3% on a crowded frequency, at most one every 30 s; never a read-back or an urgent call). You hear a squeal and the message window shows `(blocked - two stations transmitting at the same time)`. Answer `blocked, say again` (the button in the message window, or ALL STN): both call again one after the other. Now and then a crew also misses a long instruction and asks `Say again the taxi instructions, Lufthansa 5AB` (`Say again the clearance`, `Say again your last transmission`): repeat it. Neither happens in tutorials.

## Combining instructions

Several instructions can be sent in one transmission, in any order:

```
DLH5AB push and start approved facing east
EWG7TK taxi to holding point A via L2, S, hold short of taxiway H
THY1734 hold position, give way to DLH5AB
CFG123 cross runway 25, taxi to stand 206 via Y, V
```

The pilot reads back all instructions in one transmission. If one of them can't be executed, that part is answered with the reason (for example `unable ...`), and the others are still executed.

## Pilot read-backs and replies

Read-backs repeat the safety-relevant parts and end with the callsign:

| Instruction                                         | Read-back                                                           |
| --------------------------------------------------- | ------------------------------------------------------------------- |
| `pushback approved facing east`                     | `Pushback approved, facing east, Lufthansa 5AB`                     |
| `push and start approved`                           | `Push and start approved, Lufthansa 5AB`                            |
| `taxi to runway 25 via L2, S`                       | `Taxi to holding point A runway 25 via L2, S, Lufthansa 5AB` (the chosen holding point is named) |
| `taxi to stand 14 via N, L2, hold short of taxiway H` | `Taxi to stand 14 via N, L2, hold short of taxiway H, Eurowings 7TK` |
| `cross runway 25`                                   | `Cross runway 25, Turkish 1734`                                     |
| `hold position`                                     | `Holding position, Lufthansa 5AB`                                   |
| `continue taxi`                                     | `Continue taxi, Lufthansa 5AB`                                      |
| `give way to EWG7TK`                                | `Give way to Eurowings 7TK, Lufthansa 5AB`                          |
| `contact tower`                                     | `Tower 118.805, goodbye, Lufthansa 5AB`                             |
| `monitor tower`                                     | `Monitoring Tower 118.805, Lufthansa 5AB`                           |
| `line up and wait runway 25`                        | `Line up and wait runway 25, Lufthansa 5AB`                         |
| `wind 250 degrees 8 knots, runway 25, cleared for take-off` | `Cleared for take-off runway 25, Lufthansa 5AB`             |
| `runway 25, cleared to land`                        | `Cleared to land runway 25, Eurowings 7TK`                          |
| `go around`                                         | `Going around, Eurowings 7TK`                                       |
| `maintain 160 knots until 4 miles`                  | `160 knots until 4 miles, Eurowings 7TK`                            |
| `cleared for immediate take-off`                    | `Cleared for immediate take-off runway 25, Lufthansa 5AB`           |
| `hold position, cancel take-off`                    | `Holding position, take-off cancelled, Lufthansa 5AB`               |
| `contact radar 125.050`                             | `Radar 125.050, goodbye, Lufthansa 5AB`                             |
| `tow approved` (to a tug)                           | `Tow approved to stand 45, Tug 5`                                   |
| `tow back onto stand 14 approved` (engine will not start) | `Tow back onto stand 14, Lufthansa 5AB`                       |
| `taxi to runway 25` while the engine will not start | `Unable, engine number 2 will not start, request tow back onto stand 14, Lufthansa 5AB` |
| a long instruction (option radio mishaps, now and then) | `Say again the taxi instructions, Lufthansa 5AB` (`Say again the clearance`, `Say again your last transmission`) - repeat it |
| `follow the follow-me` (just vacated)               | `Follow the follow-me to stand 14, DCEEO`                           |
| `cleared to Frankfurt, ETASA4B departure, flight planned route, climb via SID to altitude 5000 feet, squawk 2312` | `Cleared to Frankfurt, ETASA4B departure, flight planned route, climb via SID to altitude 5000 feet, squawk 2312[, CTOT 1435], Lufthansa 5AB` - now and then with a **wrong squawk**: correct it |
| IFR clearance with a missing or wrong part          | `Confirm ETASA2H departure, information R says runway 25 in use, ...` / `Confirm clearance limit, our destination is Frankfurt` / `Request squawk` / `Confirm initial climb` |
| `squawk 2312`                                       | `Squawk 2312, Lufthansa 5AB`                                        |
| `readback correct`                                  | *(no read-back)*                                                    |
| `start-up approved` without a clearance             | `Negative, we have no clearance yet, Lufthansa 5AB`                 |
| `taxi to runway 25` before the de-icing             | `Negative, we require de-icing first, Lufthansa 5AB`                |
| `taxi to de-icing pad DP1` with DP1 occupied        | `De-icing pad DP1 is occupied, request another pad, Lufthansa 5AB`  |
| `taxi to de-icing` with every pad taken            | `All de-icing pads are occupied, request instructions, Lufthansa 5AB` |
| a taxi instruction while being de-iced              | `Negative, de-icing in progress, about 4 more minutes, Lufthansa 5AB` |
| a route that needs a tug                            | `Taxi to ..., we need a tug to turn around, expect about 7 minutes, Lufthansa 5AB` |
| `expedite taxi`                                     | `Expediting, Lufthansa 5AB`                                         |
| `follow the A320`                                   | `Follow the A320, Lufthansa 5AB`                                    |
| `standby`                                           | *(no read-back)*                                                    |
| `information K is current, QNH 1018`                | `Information K, QNH 1018, Lufthansa 5AB`                            |
| `number 2 for pushback`                             | `Number 2 for pushback, Condor 11`                                  |
| `cancel pushback`                                   | `Pushback cancelled, Lufthansa 5AB`                                 |
| `taxi via S, hold short of E`                       | `Taxi via S, hold short of taxiway E, Lufthansa 5AB`                |
| `advise able for departure from intersection D`     | `Affirm, able intersection D, Lufthansa 5AB` / `Negative, we require full length, ...` |
| `behind DLH5AB, taxi to ...`                        | `Behind Lufthansa 5AB, taxi to ..., Eurowings 7TK`                  |

## Pilot calls

Pilots on your frequency call on their own:

| Situation                                               | Example                                                                                |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Clearance request (Delivery, first contact, 10 min before off-block) | `Stuttgart Delivery, Lufthansa 5AB, A320, stand 14, information E, request clearance to Frankfurt` (DCL crews: no call, `DCL` in the list) |
| Start-up request (Delivery; with A-CDM at the TSAT)     | `Stuttgart Delivery, Lufthansa 5AB, stand 14, ready for start-up, TSAT 1452`            |
| After start-up approval (Delivery)                      | `Stuttgart Delivery, Lufthansa 5AB, start-up approved, request frequency for pushback`  |
| Departure ready (first contact)                         | `Stuttgart Ground, Lufthansa 5AB, stand 14, information E, request pushback` (sometimes `request push and start`). The letter is the one the crew listened to 2-8 minutes earlier - after a new ATIS it can be the old one |
| Pushback and start-up complete                          | `Lufthansa 5AB, ready for taxi` (with de-icing: `ready for taxi, request de-icing`)    |
| Engine start problem after the pushback (special event) | `Stuttgart Ground, Lufthansa 5AB, we have a problem with the start of engine number 2, we need about 5 minutes, we will call you back` (with a taxi instruction already given: `..., unable to taxi yet, ...`); once fixed `Lufthansa 5AB, engines running, ready for taxi`. A taxi instruction given while it waits is kept for then. |
| Engine will not start at all (special event)            | `Stuttgart Ground, Lufthansa 5AB, unable to start engine number 1, we have to return to the stand, request tow back onto stand 14` - answer `tow back onto stand 14 approved` |
| Blocked transmission (option radio mishaps)             | A squeal and `(blocked - two stations transmitting at the same time)` - answer `blocked, say again` |
| (De-icing) De-icing on the pad finished                 | `Stuttgart Ground, Lufthansa 5AB, de-icing complete on DP2, ready for taxi`            |
| Arrival has vacated the runway (first contact)          | `Stuttgart Ground, Eurowings 7TK, vacated runway 25 via E` (crews unfamiliar with the airport add `, request follow-me to the stand`) |
| (Tower) Departure handed over on the way to the holding point | `Stuttgart Tower, Lufthansa 5AB, approaching holding point A, ready for departure` |
| (Tower) Departure at the holding point (if not called before) | `Stuttgart Tower, Lufthansa 5AB, holding point A, ready for departure` |
| (Tower) Arrival on final (first contact)                 | `Stuttgart Tower, Eurowings 7TK, ILS approach runway 25` (LOC / RNP when the ILS is off or the runway has none, e.g. Sylt 14); reminder `2 miles final runway 25` |
| (Tower) No landing clearance at 0.5 NM                   | `Eurowings 7TK, going around, no landing clearance received` |
| (Tower) Arrival has vacated                              | `Eurowings 7TK, runway 25 vacated via E` |
| (Tower) Crossing handed over by Ground                   | `Stuttgart Tower, Condor 11, holding short runway 25 at W, request crossing`; afterwards `Condor 11, runway 25 vacated` |
| (Tower) Departure airborne, still on Tower               | `Lufthansa 5AB, passing 2800 feet, request frequency change` |
| Tug ready to tow an aircraft to a remote stand          | `Stuttgart Ground, Tug 5, request tow Eurowings A320 from stand 14 to stand 45` (ICAO: REQUEST TOW (company) (type) FROM (location) TO (location)) |
| Departure at the holding point and still with you       | `Lufthansa 5AB, holding point A, ready for departure`                                 |
| Departure not ready yet at the holding point              | Answer to a line-up or take-off clearance: `Negative, we are not ready yet, cabin crew still securing the cabin, two more minutes`; it calls when it is ready |
| Wind check on final (gusts or strong crosswind, Tower)   | `Eurowings 7TK, wind check` - answer `wind 260 degrees 18 knots gusting 30` |
| Go-around on the crew's decision (special event)         | `Eurowings 7TK, going around, unstable approach` (or a flap or gear indication, speed, birds on final) |
| Back from a wrong frequency (option crew mistakes)       | `Stuttgart Ground, Lufthansa 5AB, back with you, no contact on 118.850, say again the frequency` |
| Runway holding point on the route, no crossing clearance | `Turkish 1734, holding short runway 25 at W`                                        |
| Opposite traffic seen in time (stops short of a junction) | `Lufthansa 5AB, opposite traffic on taxiway N, Eurowings 7TK, holding short of G, request instructions` |
| Head-on with other traffic for over a minute            | `Lufthansa 5AB, we have opposite traffic ahead, EWG7TK, request instructions`          |
| Took a wrong turn (option crew mistakes, with special events) | `Lufthansa 5AB, sorry, we turned onto taxiway H by mistake, holding on H, request instructions` - give a new taxi instruction |
| Taxiway blocked ahead (special event), stopped short of it | `Lufthansa 5AB, a fuel spill on taxiway H ahead, holding position, request new taxi instructions` - give a route round it (with no way round ahead: `..., holding position, no way round ahead, request turn around with a tug and new taxi instructions` - a route that needs the turn is accepted, read back with `we need a tug to turn around`); a `via` list through the closed stretch gets `Unable, taxiway H closed between N and M, Lufthansa 5AB` |
| Stopped for over a minute behind an aircraft that waits for instructions (for example at a vacate point) | `Lufthansa 5AB, we are blocked by Eurowings 7TK, waiting on the taxiway ahead, request instructions` |
| Departure on Tower frequency stuck short of the holding point and far from it | `Stuttgart Ground, Lufthansa 5AB, Tower sent us back to you, we are short of the holding point, request taxi` |
| Held short of a taxiway for over two minutes            | `Lufthansa 5AB, holding short of D, request to continue`                               |
| Tower refused the departure (too little runway left)    | `Stuttgart Ground, Lufthansa 5AB, tower sent us back, not enough runway at K for departure 25, request taxi` |
| Medical emergency, arrival (after vacating)             | `Stuttgart Ground, Eurowings 7TK, PAN PAN, medical emergency on board, vacated runway 25 via E, request expedited taxi to the stand, ambulance requested` |
| Medical emergency, departure (while taxiing)            | `Stuttgart Ground, Lufthansa 5AB, PAN PAN, PAN PAN, PAN PAN, medical emergency on board, request immediate return to the stand, ambulance required` |
| Night curfew missed (jet still taxiing at 2300 local)   | `Stuttgart Ground, Eurowings 1AB, we have missed the night curfew, request taxi back to stand 12` |
| Thunderstorm, go-around on final                        | `Lufthansa 5AB, going around, windshear` (or `..., tailwind out of limits`) |
| Bird strike, departure (25 s after lift-off, Tower)     | `Lufthansa 5AB, we had a bird strike during the take-off from runway 25, all engines normal, continuing`, or `PAN PAN, PAN PAN, PAN PAN, Lufthansa 5AB, bird strike on departure, engine vibrations, we will return to land, request vectors` |
| Bird strike, returning on final                         | `PAN PAN, PAN PAN, PAN PAN, Stuttgart Tower, Lufthansa 5AB, returning after a bird strike, engine vibrations, ILS approach runway 25, request priority landing` |
| Bird strike, arrival (after touch-down)                 | `Eurowings 7TK, for your information, we had a bird strike on short final runway 25` |
| Runway inspection after a bird strike                   | Line-up or take-off clearance: `Unable, there is a vehicle on the runway, the runway inspection is in progress` (while it is due: `Unable, runway inspection due, the vehicle is waiting to enter the runway`); on final: `Lufthansa 5AB, going around, vehicle on the runway` |
| Rejected take-off (at once, on your Tower frequency)    | `Lufthansa 5AB, stopping` |
| Rejected take-off (after vacating, Tower)               | `Stuttgart Tower, Lufthansa 5AB, we rejected take-off due to a bird strike, runway 25 vacated via D` |
| Rejected take-off (after vacating)                      | `Stuttgart Ground, Lufthansa 5AB, we rejected take-off due to a bird strike, vacated runway 25 via D, request taxi back to the stand` (or `..., due to a take-off configuration warning, problem solved, ..., request taxi for another departure`) |
| `say reason` after a rejected take-off                  | `Rejected take-off due to a bird strike, we need to return to the stand for an inspection, Lufthansa 5AB` (or `..., problem solved, we can depart again, ...`) |

If you don't answer, pilots **call again** after 60-90 seconds, up to five times (*Pilot reminders* in the settings: after 2-3 minutes with *Patient*, 30-45 s with *Impatient*). Reminders are shorter: `Stuttgart Ground, Lufthansa 5AB, stand 14, request pushback`. `standby` stops the reminders for two minutes, `roger` for four. A departure Tower has heard does not remind it while it sees other departures ahead of it in the sequence (or its slot is not due yet). Without A-CDM a slot flight adds its CTOT to the pushback request: `..., request pushback, CTOT 1045`. A crew taxiing to a holding point where a slot flight waits asks once for another one: `..., Turkish 480 is waiting for its slot at holding point A, request taxi to holding point B`.

### Radar calls (Approach / Departure)

| When | The crew says |
| ---- | ------------- |
| Handed over by Center | `Langen Radar, Eurowings 7AB, flight level 128, descending flight level 100, information R` |
| After take-off | `Langen Radar, Eurowings 4AB, KUNOD2B departure, passing 2800 feet, climbing 5000 feet` |
| Kept at a high level near the airport | `Eurowings 7AB, request descent` |
| End of the STAR, no clearance | `Langen Radar, Eurowings 7AB, entering the hold over LBU, flight level 100, request further instructions` |
| Too high when established | `... too high for the approach, maintaining 5000 feet, heading 252, request vectors for a new approach` |
| 5 NM final, still with you | `Langen Radar, Eurowings 7AB, 5 miles final runway 25, request frequency change` |
| Go-around | `Langen Radar, Eurowings 7AB, going around, climbing 5000 feet, heading 252` |

**Spoken radar phrases**: numbers digit by digit (`heading two seven zero`, `one eight zero knots`, `flight level eight zero`, `flight level one hundred`), `I L S` / `R N P` letter by letter; common mis-hearings are corrected (`turn write` -> right, `the send` -> descend, `heading to seven zero` -> 270, `nots` -> knots, `clear ILS` -> cleared ILS).

## Spoken input

Speech recognition (see the [user guide](user-guide.md#9-voice)) produces plain words, which are normalised before parsing:

| Spoken                                       | Becomes   |
| -------------------------------------------- | --------- |
| `zero` ... `nine`, `niner`, `tree`, `fife`, `won`, `ate` | `0` ... `9` |
| `ten` ... `ninety`, `twenty five`            | `10` ... `90`, `25` |
| `to`/`too`, `for` after `runway`, `stand`, `gate`, `number`, `in` | `2`, `4` |
| `alpha` (`alfa`) ... `zulu`, `x-ray`         | `a` ... `z` |
| `two five`                                   | `25` (after `runway`) |
| `lima two`                                   | `L2`      |
| `one one eight decimal eight zero five`, `... point ...` | `118.805` |
| `lufthansa five alpha bravo`                 | `DLH5AB`  |
| `clear for take of`, `line up and weight`, `whole short of`, `holding paint` | `cleared for take off`, `line up and wait`, `hold short of`, `holding point` |

**Own speech recogniser** (default): Vosk is given the **radio phrases** of the session as its grammar (`core/phraseology/radioPhrases.ts`): the phraseology in its order, and the session's callsigns, holding points, taxiways, stands (spelled and as numbers: `stand one four`, `stand fourteen`), runways, frequencies, SIDs (`kunod two bravo departure`) and destinations. Vosk learns from them which word may follow which; between phrases anything goes, and only digits, the phonetic alphabet and short replies stand alone - it recognises nothing else. Radio words its model does not know (its lexicon of about 152,000 words is read from the model) are said with words it knows and joined after recognition: a list of how radio words are said (`qnh` = `q n h`, `ctot` = `see tot`, `xray` = `x ray`, `juliett` = `juliet`, `eurowings` = `euro wings`, `airfrans` = `air france`, `koeln` = `cologne`), else a word that sounds alike, else a split into known words (`hansaline` = `hansa line`). Speech that is no radio word comes out as `[unk]` and is dropped - or as the radio words that sound most like it.

**Radio vocabulary**: before parsing, every word of a spoken transmission that is no word of the radio is replaced by the radio word that sounds most like it (a small Metaphone sound key: `texi` -> taxi, `charly` -> charlie; or two words heard for one: `a proved` -> approved). The vocabulary is the phraseology the parser understands, the phonetic alphabet and the numbers, and from the session the radiotelephony names of the operators present, the station names, the SID names, the destinations and words in taxiway names - so `cleared to Frankfurt` stays. Numbers, single letters and words with nothing close stay as they are. Of the recogniser's alternatives, each as heard and as snapped, the one with the most radio words that the parser understands best is used. Browsers that support contextual biasing (`SpeechRecognitionPhrase`, newer Chrome with on-device recognition) are told the radio phrases and names to expect as well.

Frequent misrecognitions are corrected before parsing:

| Heard                                                      | Becomes                 |
| ---------------------------------------------------------- | ----------------------- |
| `push back`, `pushed back`, `push bag`                     | `pushback`              |
| `start up`, `stand by`                                     | `startup`, `standby`    |
| `run way`, `holding points`, `hold in point`, `holding position` | `runway`, `holding point` |
| `gulf`, `eco`, `charley`, `mic`, `fox trot`, `x ray`       | `golf`, `echo`, `charlie`, `mike`, `foxtrot`, `xray` |
| `approve`, `improved`, `phasing`                           | `approved`, `facing`    |
| `euro wings`, `speed bird`, `sun express`, `hansa line`, `luft hansa`, `air france`, `tui jet`, `ryan air`, `wiz air` | the telephony designator |

**Fuzzy callsigns**: a telephony word within 1-2 letters of the correct spelling is accepted ("lufthanza"). If the flight number doesn't match exactly, the aircraft of that operator whose flight number is at most one character off is used. If only one aircraft of that operator is on the frequency, it is used even without a flight number.

**Alternatives**: the client parses up to five recognition alternatives and transmits the one that scores best: recognised callsign, number of understood instructions, valid taxi route, no unknown words.

## FAA phraseology (US airports)

At US airports (`phraseology: 'faa'` in the airport data, so far San Diego KSAN) you work with the FAA forms (FAA JO 7110.65). The ICAO forms above are still understood, so mixing does no harm.

| You say | Meaning |
| ------- | ------- |
| `runway 27, taxi via B` | Taxi to runway 27 (the runway in front is the clearance limit) |
| `runway 9 at B8, taxi via B` | Taxi to the intersection B8 of runway 9 |
| `push back approved, tail east` | Pushback facing west (`tail` = the opposite of `facing`) |
| `cleared to KSFO airport, PADRZ2 departure, then as filed, climb via SID except maintain 5000, expect FL350 10 minutes after departure, departure frequency 125.15, squawk 1234` | IFR clearance; `then as filed`, `expect ...` and the departure frequency are accepted (the crew notes them) |
| `runway 27 at B1, line up and wait` | Line up |
| `wind 250 at 8, runway 27, cleared for takeoff` | Take-off clearance (wind in the FAA form `250 at 8`) |
| `cross runway 27 at C6` | Crossing where the crew holds |
| `turn left at B5` | Vacate via B5 (a landing aircraft) |
| `turn left at B5, hold short of A` | Vacate via B5 and stop clear of A (see `hold short of` after `vacate via`); San Diego's B lies too close behind the runway for that: `unable to hold short of B` |
| `remain this frequency` / `stay with me` | Understood, nothing to read back: the crew stays with you anyway until you hand it over |
| `contact ground point niner` | Hand-off with the abbreviated frequency |
| `contact SoCal Departure` / `contact departure` | Hand-off to Departure (Approach) |
| `altimeter 2992` / `altimeter 29.92`, `information K is current, altimeter 2992` | Altimeter setting in inches of mercury |

**Runways** are written and said without a leading zero ("runway 9"); typing `runway 09` works too.

**VFR (Jackson Hole):** in Class D airspace there is no entry clearance - two-way radio contact is enough, and the controller says how to enter the pattern. There are no published reporting points: the crews report a direction and distance (`NORTH`, `SOUTH`, `WEST`).

| You say | Meaning |
| ------- | ------- |
| `enter left downwind runway 19` / `enter right base runway 19` / `make straight-in runway 19` | How to enter the traffic pattern |
| `report midfield left downwind` / `report two mile final` | Position reports |
| `make left closed traffic [runway 19]` / `make a right three sixty` | Pattern work / a 360 for spacing |
| `runway 19, cleared for the option` / `cleared touch and go` / `cleared stop and go` / `cleared low approach` | The option leaves it to the crew (what it asked for: touch-and-go, stop-and-go or low approach) |
| `make one more closed traffic` / `make this a full stop` | The number of circuits / the last one |
| `left turn southbound approved` / `right turn to the west approved` / `southbound departure approved` | Departure direction |
| `frequency change approved` / `squawk VFR` | Release at the edge of the Class D; the VFR code is 1200 |
| `transition approved` / `class delta transition approved [, at or below 8500]` | The crew asked `..., request transition to the north`: it crosses the Class D overhead the airport (above the pattern) and leaves to the north |
| `..., maintain special VFR conditions` / `special VFR approved` | Special VFR below 3 SM or 1000 ft (down to 1 SM and 600 ft): with the pattern entry, the transition or the take-off clearance - one at a time |

The pilots: `Jackson Tower, N123AB, Cessna 172, 10 miles south, 8500 feet, with information K, landing`, `N123AB, midfield left downwind runway 19, full stop`, `N123AB, leaving the Class Delta to the south, request frequency change`; on the ground `Jackson Ground, N123AB, Cessna 172, at the FBO, with information K, VFR to Idaho Falls, departure to the west, request taxi`.

**What the pilots say differently** (the same calls as elsewhere, in US wording):

| ICAO wording | FAA wording |
| ------------ | ----------- |
| `Taxi to holding point B9 runway 09` | `Taxi to runway 9 at B9` |
| `holding point B1, ready for departure` | `holding short at B1, ready` |
| `runway 27 vacated via B5` | `clear of runway 27 at B5` |
| `flight planned route, climb via SID to altitude 5000 feet` | `then as filed, climb via SID except maintain 5000` |
| `request pushback` / `request push and start` | `ready to push` |
| `QNH 1018`, `CTOT 1234` | `altimeter 3006`, `EDCT 1234` |
| `Radar 125.150, goodbye` | `Departure 125.150, goodbye` (frequencies spoken with "point") |

**Slots:** a departure slot is an **EDCT** (expect departure clearance time) from the Command Center - the column, the clearance (`..., EDCT 1435`) and the messages say EDCT - and the take-off must be within **5 minutes either side** of it (a CTOT allows -5 / +10 minutes).

**No start-up approval:** after the clearance, the crew calls Delivery when ready - `stand 36, ready to push, request frequency` - and you hand it to Ground (`contact ground`), where it calls `ready to push`. Datalink clearances are called **PDC** (pre-departure clearance).

**ATIS and weather:** the METAR has the US format (`METAR KSAN 251150Z 11007KT 10SM SCT030 14/10 A2983`: visibility in statute miles, `CLR` for no clouds, altimeter in inches, no trend); the ATIS starts with the weather, gives the altimeter in inches, "ILS approach runway 9 in use, departing runway 9" and ends with "Advise on initial contact you have information K". The toolbar shows `A2983` instead of the QNH, and the ATIS editor takes the altimeter in inches (`29.83`) - hPa do not appear at US airports.

## Not supported (yet)

- Taxi via a runway (backtrack), `line up runway 25 at D` (intersection line-up by Tower).
- `follow` with real follow-the-leader behaviour.
- Expected-start-up phrases with a time (`expect start-up at 1452`); use `expect start-up in 5 minutes`.
- Clearance amendments in parts (`climb amended ...`) - give the full clearance again.
- Radar: turns by degrees (`turn left by 20 degrees`), `expedite descent`, `when ready descend`, `cleared via <STAR>`, `resume own navigation`, `descend via` constraints, `squawk ident`, the Director position.
- Non-English phraseology (German "Rollkontrolle" phrases).
- VFR: traffic information from the crews (`traffic in sight` only answers yours), special VFR with a holding instruction (`hold at sierra, expect special VFR in 5 minutes`).
- FAA: progressive taxi, `monitor` hand-offs without a call, and US runway designators in the flight strips and menus (they keep "09"; the toolbar, the ATIS and the pilots say "9").
