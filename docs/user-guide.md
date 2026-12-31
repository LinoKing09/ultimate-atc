[Documentation](README.md) › User guide

# User guide

This guide explains the controller client screen by screen. It covers the **Delivery**, **Ground** (since v0.6) and **Tower** (since v0.7) positions at **EDDS** - each alone or combined (since v0.8 also with Tower) - and the **Approach / Departure** position (radar, Stuttgart only).

- [1. Connecting](#1-connecting)
- [2. Screen layout](#2-screen-layout)
- [3. The scope](#3-the-scope)
- [4. Aircraft tags and colours](#4-aircraft-tags-and-colours)
- [5. Departure and arrival lists](#5-departure-and-arrival-lists)
- [6. Messages and the command line](#6-messages-and-the-command-line)
- [7. Aircraft menu](#7-aircraft-menu)
- [8. Keyboard and mouse reference](#8-keyboard-and-mouse-reference)
- [9. Voice](#9-voice)
- [10. Your job as Ground](#10-your-job-as-ground)
- [11. Your job as Delivery](#11-your-job-as-delivery)
- [12. Your job as Tower](#12-your-job-as-tower)
- [12a. Your job as Approach / Departure](#12a-your-job-as-approach--departure)
- [12b. VFR flights](#12b-vfr-flights)
- [13. Score](#13-score)
- [14. Tips](#14-tips)

---

## 1. Connecting

When the app starts, the **Connect** dialog opens. It works like the connect dialog in EuroScope or a VATSIM login:

| Field             | Meaning                                                                                              |
| ----------------- | ---------------------------------------------------------------------------------------------------- |
| **Airport**       | Airport to control: Stuttgart (EDDS), Cologne/Bonn (EDDK), Nuremberg (EDDN), Leipzig/Halle (EDDP, two parallel runways), München (EDDM, two parallel runways), Bremen (EDDW), Memmingen (EDJA), Sylt (EDXW), San Diego (KSAN), Jackson Hole (KJAC), Phuket (VTSP), Wellington (NZWN), Quito (SEQM), La Paz (SLLP), St. Maarten (TNCM) or London Gatwick (EGKK). The field shows the airport with its country, FIR, runways and traffic bars; click it to open the **airport menu** to the right of the dialog (see below). |
| **Position**      | Controller position: **Delivery**, **Ground**, **Tower** and - **at Stuttgart** - **Approach / Departure** (the radar; the button is greyed out at airports without terminal airspace data); Center is planned. Only the positions the airport has are offered (Nuremberg, Bremen and Memmingen: no Delivery, Ground gives the clearances; Sylt: Tower only). A selected position is coloured (Delivery dark blue, Ground green, Tower red). Click several to staff them together (**combined positions**, for example Delivery + Ground, Ground + Tower or all three, as one controller does at night): the label below the buttons changes from *Single Position* to a purple **Combined Position**, and the toolbar shows all your stations in their colours with `COMBINED`. Positions you don't staff are run by the simulator. |
| **Callsign**      | Shows the resulting station callsigns, frequencies and radio names, for example `EDDS_DEL 121.915 "Stuttgart Delivery" + EDDS_GND 118.605 "Stuttgart Ground"`. |
| **Traffic**       | Slider in five steps: light, light to medium, medium, medium to heavy, heavy (see [simulation model](simulation.md#traffic-generation)). Below it **by time of day** (checkbox, off by default): the density is that of the airport's busy hours and the traffic follows the clock at the airport - the morning wave of departures, the evening wave of arrivals, quiet hours, little or nothing at night, a cargo hub busy at night (see [Traffic by time of day](scenarios.md#traffic-by-time-of-day)). Kept for the next session; a scenario code brings its own (`D`). Below that **VFR flights** (*Off*, *Few*, *Normal*, *Many*; *Normal* by default): light aircraft fly VFR at the airports with VFR data - Stuttgart, Sylt and Jackson Hole - between 07:00 and 20:00 local time, *Few* half as many, *Many* twice as many (see [VFR flights](#12b-vfr-flights)); a scenario code brings its own (`V`, `V1` few, `V3` many). |
| **Special events** | Slider: how often medical emergencies (arrivals and departures), rejected take-offs, engine start problems, blocked taxiways and bird strikes happen - *never*, *very rare*, *rare* (default), *occasional*, *often*. See [simulation model](simulation.md#special-events). |
| **Crew mistakes** | Checkbox, off by default: crews on the ground now and then read back the wrong holding point or a wrong frequency, leave `hold short of runway` out of their read-back and, with special events, take a wrong turn (see [Your job as Delivery](#11-your-job-as-delivery)). Also in the settings during a session. |
| **Radio mishaps** | Checkbox, off by default: now and then two pilots call at the same moment and block each other (a squeal - answer `blocked, say again`), and a crew asks you to say a long instruction again (see [Message window](#message-window)). Also in the settings during a session. |
| **Start**         | **Empty airport** (default): the session starts with the parked aircraft only, the first departures call for their clearance and the first arrivals are on approach. **Take over**: you relieve the controller before you - the simulator works every position for 20 minutes first, so aircraft are already pushing back, taxiing, queueing at the holding points and on approach. The clock shows the start time you chose and the score starts at zero. The controller before you hands over a tidy picture: departures already airborne are with Radar, an arrival on short final has its landing clearance (if the runway is free), departures taxiing to the runway have called and wait in their sequence, and the other crews call you over the next few minutes, not all at once. See [simulation model](simulation.md#time). |
| **Scenario**      | Optional. A **number** is a seed: the same seed with the same settings gives the same traffic. A **scenario code** (for example `EDDS-25-MB0-M10-K7Q2M`) also fixes the runway, traffic mix and scheduled events, and optionally the start time, night flying restrictions and closed taxiways. **Scenario builder...** creates one from presets or your own choices. Leave it empty for a random session. See [Scenarios and seeds](scenarios.md). |
| **Tutorial**      | *Delivery*, *Ground*, *Tower*, *Approach*, *VFR*: starts a guided first session for that position (VFR: Tower with VFR flights) right away (fixed traffic, a panel explains each step and shows the instruction). See [Tutorials](tutorials.md). |
| **Continue**      | **Saved sessions (n)** lists the sessions saved in this browser - name, positions, simulation time, score, time on position, when saved - with *Continue*, *Download* (as a file) and `×` (delete). **Load file...** continues a downloaded session (also on another device). See [Saving sessions](#saving-sessions). |

**Airport menu.** The menu opens in columns, each to the right of the previous one, so you can still change an earlier choice while the later columns are open: **Continent** (Europe, North America, South America, Asia, Australia / Oceania) → **Country** with its FIR (for example *United Kingdom - London FIR (EGTT)*) → for Germany the **FIR** (Bremen FIR EDWW, Langen FIR EDGG, München FIR EDMM) → **Airport**. Each airport shows its runways and **traffic bars**: four bars for the busiest airports (Leipzig/Halle about 29, Stuttgart and Cologne/Bonn about 26 movements per hour at medium traffic), one for the quietest (Sylt, about 7); hover for the number. Airports that are not available yet (Frankfurt, London Heathrow; Los Angeles, Aspen, Jackson Hole, Key West; Buenos Aires Aeroparque, Porto Alegre, Medellín; Nagoya Chubu, Penang, Colombo, Taipei Songshan; Sydney, Melbourne, Perth, Brisbane, Gold Coast, Hobart, Auckland, Queenstown) are listed as *Coming soon* and cannot be selected; continents, countries and FIRs without an airport say *Coming soon* too. The airport column ends with a lit stop bar - the row of red lights at a holding point - and *END OF LIST*. The menu always starts with the continents, whichever airport is selected: each column slides in with a short animation after a choice in the previous one (the dialog moves aside, so everything stays centred), and the selected airport is marked when you reach its column. Picking an airport closes the menu, so only the Connect dialog is left. Keyboard: arrow keys up / down within a column, right opens the next column, left goes back, Enter picks, Escape (or a click beside the menu) closes it without a change. The dialog and the menu are centred together; on a narrow screen the row scrolls sideways to the newest column. A shared scenario link selects its airport.

![Connect dialog with the airport menu open: Europe, Germany, Langen FIR, Stuttgart](images/screenshot-connect.png)

There is no runway selection: the session starts with a random wind, and the **runway in use is the one with the most headwind** (runway 25 at EDDS unless the tailwind on it is above 3 kt; at Leipzig/Halle both parallel runways of that direction). The wind changes during the session with the weather (a new METAR every 30 minutes); when the tailwind on the runway in use grows above 5 kt, the METAR message suggests a runway change. You change the runway, wind, QNH and ATIS letter during the session in the [ATIS editor](#atis-editor).

After **Connect** a **loading screen** shows the airport, your positions and what is being prepared (*Preparing the airport and the traffic*, *Taking over the traffic ... 40 %* with a progress bar for a take-over start, *Drawing the aerodrome chart*) - a large airport with traffic in progress takes a few seconds (München: about 2 s on a PC, longer on a tablet). Tutorials and restored sessions show it too (*Rebuilding the session from its start ... %*).

Below, once you have controlled for a minute, your **totals** over all sessions in this browser: `Your time on position: 12 h 05 min in 8 sessions (15 h 40 min of traffic)`.

### Saving sessions

`SAVE` in the toolbar stores the session under a name (pre-set to airport, positions and time, `EDDS GND+TWR 1432Z`) in the browser, or offers it as a **file** (*Download file*) to keep it or to continue on another device. The session is also kept automatically every 2 minutes and when you leave the page, as **Autosave**. To continue, pick it under *Saved sessions* (or *Load file...*) in the Connect dialog: the traffic is rebuilt from the start of the session - the simulation is repeated with the same seed and everything you did at the moment you did it, which takes a few seconds for a long session - and the session continues **paused** (press Space). The message window, score, statistics and your time on position continue where they were. Tutorials are not saved. Up to 20 sessions are kept in the browser (the oldest go first).

**After an update of the simulator** a saved session can come back differently: it holds its start and your actions, not the positions of the aircraft, and a changed simulation may fly the same actions another way (an aircraft at another altitude, on another stand). The simulator checks the rebuilt traffic against what was saved - positions, phases, score, and since 1.9.1 also altitudes, headings, cleared levels and frequencies - and says so when it differs (a note in the message window and on the scope); the list of saved sessions marks the ones saved by another version. Finish a session you care about before you reload the page for an update, or expect to sort the traffic out again.

The yellow notice shows how accurate the airport data is. While work on the simulator is in progress, a yellow-orange box with a spinning circle in the top right corner of the start screen says **Maintenance ongoing** - the simulator may change while you play (switched in `public/maintenance.json`, read when the start screen opens). Press **Connect** to start. The session begins immediately and the clock runs. Open the [airport briefing](#airport-briefing) (`BRIEFING`) to learn the local procedures.

## 2. Screen layout

![Overview](images/screenshot-overview.png)

```
+--------------------------------------------------------------------------------------+
| ULTIMATE ATC | EDDS_GND 118.605 | RWY 25 | ATIS E | 250/08KT | Q1013 | 14:32:10Z |  |
|   ON II 1x 2x 4x 8x | TTS MIC ROUTES ROT |       SCORE ... | HELP | DOCS | SAVE | DISCONNECT |
+--------------------------------------------------------------------------------------+
| [DEPARTURES list]                                              [ARRIVALS list]       |
|                                                                                      |
|                          ground radar scope                                          |
|                                                                                      |
+--------------------------------------------------------------------------------------+
| message window (radio log)                                                           |
| [DLH5AB] > command line ......................... preview ................ SEND      |
+--------------------------------------------------------------------------------------+
```

### Toolbar

| Element               | Description                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| `EDDS_GND 118.605`    | Your station(s) and frequency, in the position colour (several plus `COMBINED` with combined positions). **Click a frequency to switch it off**: the simulator takes the position over (pilots waiting on it are answered by the AI) and it is shown dashed with `OFF`; click again to take it back. At least one frequency stays on. **`+`** (while the airport has a Delivery, Ground or Tower position you do not staff) **takes over another position** during the session: its frequency is yours from then on (combined), and crews with an open request on it call you again within half a minute. |
| `RWY 25`              | Runway in use (with parallel runways both, `RWY 26R 26L`; with a runway for landings or take-offs only `ARR 26R DEP 26L`). Click to open the [ATIS editor](#atis-editor). |
| `ATIS E`              | Current ATIS letter. Pilots report it on first contact. Red: a newer METAR differs from it (the tooltip says what) - broadcast a new ATIS. `LVP` after it: low visibility procedures in force ([fog](scenarios.md#fog-low-visibility-procedures)); `SVFR`: below the VFR minima, VFR flights only with special VFR ([low cloud](scenarios.md#low-cloud-special-vfr)). Click to open the ATIS editor. |
| `250/08KT`            | Surface wind (magnetic), with gusts `070/18G32KT`. Shown in red if the tailwind on the runway in use is above 5 kt, and with `TS` while a [thunderstorm](scenarios.md#thunderstorm) is active. Click to edit. |
| `Q1013`               | QNH in hPa (US airports: `A2992`, the altimeter setting in inches). Click to edit.               |
| `14:32:10Z`           | Simulation time in UTC. The session starts at the current real time, or at a scenario's start time. With [night flying restrictions](scenarios.md#start-time-and-night-flying-restrictions) or [traffic by time of day](scenarios.md#traffic-by-time-of-day) the local time follows (`2215L`). |
| `ON 0:42:10`          | Your **time on position** in this session: real time while the simulation runs (not while paused or while the page is hidden). It is added up over all sessions for your statistics (the tooltip and the Connect dialog show the total; also per airport and position, kept in this browser for the account statistics to come). A continued session goes on from its saved time. |
| `II` / `>`            | Pause / resume. **Space** does the same when the command line is empty.                         |
| `1x 2x 4x 8x`         | Simulation rate. Pilots and Tower run faster too; text-to-speech gets slightly faster.          |
| `TTS`                 | Pilots read their transmissions aloud (text-to-speech), see [Voice](#9-voice). |
| `ULTIMATE ATC v1.7.2` (example) | The name and the version of the simulator (also on the start screen and in the help window). |
| `MIC`                 | Push-to-talk speech recognition: hold it while you speak, or tap to start and again to stop - see [Voice](#9-voice). **Amber**: the microphone is opening (the first time the speech model loads - what you say is kept), **red**: recording, **dimmed**: the recogniser finishes. |
| `ROUTES`              | Shows the cleared taxi routes of all aircraft on your frequency. The selected aircraft's route is always shown. |
| `ROT`                 | Rotates the scope: the main runway **horizontal** like the aerodrome chart (default; Stuttgart 07 on the left, Sylt 14) or north-up. |
| `BRIEFING`            | Opens the [airport briefing](#airport-briefing).                                               |
| `SYSTEMS`             | Opens the [systems window](#systems-window) (also **F3**). Reads `SYSTEMS (n OFF)` in orange while systems are off. |
| `COORD`               | **Coordination** by landline with the positions the simulator runs: *Langen Radar: no more arrivals* (Approach releases no new arrivals onto the final; those already on final continue) and *Stuttgart Ground: hold all departures* (no more pushbacks; aircraft already taxiing continue; only while the simulator runs Ground). Use it to make room, e.g. to clear a queue or a blocked runway. Each costs **2 points per minute** while it is on. A third switch (no cost) has Ground ask every departure for the **earliest intersection** it accepts: shown as `INT D` (or `INT FULL`) in the tag and in the `INT` column of the departure list; a fourth has Ground also **send them there** (taxi to that intersection instead of the full length; it switches the asking on); the button reads `COORD (ARR+DEP HOLD)` in orange. Click again to resume. |
| `SETTINGS`            | Opens the [settings menu](#settings) (also **F2**).                                             |
| `SCORE ...`           | Score, departures handed off (`DEP`), arrivals parked (`ARR`) and incidents (`INC`). See [Score](#13-score). |
| `HELP`                | Help window with the tabs *Airport briefing*, *Phraseology* and *Controls* (also **F1**; it opens on the tab you used last). |
| `DOCS`                | Opens this documentation on GitHub.                                                             |
| `SAVE`                | Saves the session - see [Saving sessions](#saving-sessions). |
| `DISCONNECT`          | Ends the session properly - reloading or closing the page asks first, because the debriefing is not saved (the session itself is kept as the Autosave). Opens the **debriefing** (the simulation pauses): *Continue session* goes back, *End session* returns to the Connect dialog. See [Debriefing](#debriefing). |

### ATIS editor

Click `RWY`, `ATIS`, the wind or `Q...` in the toolbar to edit the ATIS. The top shows the latest METAR (`METAR EDDS 010950Z 25008KT CAVOK 21/11 Q1018 NOSIG`, new at minute 20 and 50 of every hour) and, in yellow, what changed since the current information (`Changed since information N: visibility 6000`); the title shows the current letter.

| Field           | Meaning                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------ |
| Information     | The new ATIS letter, pre-set to the next one: `◀` / `▶` (or the arrow keys, or type the letter) |
| Wind            | Direction, speed and gusts (`-` = none; broadcast as `gusting 32 knots`) in one row. Direction and speed turn red when a runway in use has more than 5 kt tailwind |
| **TRANSFER**    | Next to the METAR: copies its wind (with gusts) and QNH into the form |
| QNH             | Pressure setting in hPa, pre-filled from the METAR. At US airports the field is **Altimeter** in inches of mercury (`30.30`) - the only unit shown there |

Below the fields, **every runway** of the airport is a row:

| Column      | Meaning |
| ----------- | ------- |
| In use      | Tick to put the runway in use. With its parallel runway (Leipzig/Halle 26R and 26L) or a runway of an optional combination (Cologne/Bonn 31R + 24, 31R + 31L) both stay in use; any other runway replaces the one in use. Untick one of two to use the other alone. A runway for landings only (Cologne/Bonn 24, 31L) cannot be in use alone - its box springs back |
| Landings / Take-offs | For runways in use: what the runway is used for. One runway alone takes both. With two: both ticked on both = mixed operation; landings on one, take-offs on the other = segregated; one mixed, the other take-offs only = semi-mixed - see [parallel runways](simulation.md#parallel-runways). At least one runway stays for landings and one for take-offs (a box that would break that springs back). Combinations with one fixed split (Cologne/Bonn 31R take-offs + 24 landings, 31L landings only) set the boxes themselves - see [runway combinations](simulation.md#runway-combinations-and-crossing-runways) |
| Wind        | Head- or tailwind and crosswind for that runway with the wind in the form (`head 9 / x 4`); red above 5 kt tailwind |
| Approach    | The approach flown to it with the navigation aids that are on (`ILS`, `LOC`, `RNP`) |
| TORA        | Take-off run available from the runway end |

**Approaches** (only with more than one runway for landings): **Independent**, **Dependent** (1.5 NM diagonal between the finals) or **Staggered** (3 NM) - modes the runway spacing does not allow are greyed out.

Below that the dialog previews the new ATIS as D-ATIS text, with the METAR's visibility, clouds, temperature and trend and the notices (closed taxiways, de-icing, A-CDM, DCL out of service, windshear, the runway of each apron with parallel runways); **Spoken text** unfolds the spoken version. When you change the runways in use or what they are used for, a short yellow note says what happens to the traffic (see *Runway change* below). **Broadcast ATIS** publishes it. It appears in the message window, and crews that listen to the ATIS from now on quote the new letter. The ATIS does not change on its own.

Crews that listened before the broadcast still report the old letter (`..., information D, request pushback` with E current): the aircraft menu then offers `Information E is current` (`information E is current, QNH 1018`), or broadcast `all stations, information E is now current` with **ALL STN**. A crew that leaves your frequency with an old letter costs 3 points.

**Runway change**: departures that are not yet taxiing get the new runway and a matching SID. Arrivals further out than 3.5 NM are re-sequenced onto the new final by Approach; arrivals closer in still land on the old runway. Aircraft that are already taxiing keep their clearance, so re-route them to a holding point of the new runway. If an aircraft ends up at the wrong end, Tower sends it back to you.

### Airport briefing

`BRIEFING` in the toolbar opens the help window on the **Airport briefing** tab. You can open it at any time; it always shows the current state:

- **At a glance**: airport, your position and frequency, elevation, runways, transition altitude.
- **Now**: runway in use, ATIS letter, wind and QNH, the full-length and intersection holding points, the arrival exits and the taxi flows of the runway in use; with a scenario also closed taxiways, the night flying restrictions (with the local time), low visibility procedures in fog, special VFR below the VFR minima and an active thunderstorm.
- **Local procedures** for your position: your job, standard taxi flows, departures (entries, push directions, typical routes), arrivals (exits, vacating, typical routes), stands, hot spots and pitfalls.
- **Frequencies** of all stations, and the data accuracy notice.

Every airport added in the future comes with its own briefing.

### Settings

`SETTINGS` in the toolbar (or **F2**) opens the settings menu. Changes apply immediately, also in the middle of a session, and are stored in the browser. The menu has the parts *Display*, *Voice*, *Control*, *Traffic*, *Crews and radio*, *Weather and procedures* and *Performance*; pointing at a setting's name shows what it does.

| Setting                  | Effect                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| Device (phone - laptop slider) | **Mobile** or **PC** layout, see [Mobile mode](#mobile-mode). Touch-only devices start in mobile mode. |
| Interface size           | Size of the text and buttons (80-160 %)                                                    |
| Tag size                 | Size of the aircraft data tags on the scope (80-200 %)                                     |
| Data tags                | **Compact when zoomed out** (default): with the whole airport in view, tags show only the callsign - see [tags](#4-aircraft-tags-and-colours); **Always full** |
| Aircraft menus           | **Simple** (default): menu entries are the full phrases; **Real**: short like EuroScope (`ALT` > `-FL080`, `LUAW 25`, `T/O 25`, `GND 118.605`) at every position |
| Scope orientation        | Runway horizontal (like the chart) or north-up - the same as `ROT`                         |
| Scope style              | **PHX night** (default), **PHX day**, **Modern**, **Phosphor**, **Map** or **Classic** - see [Scope styles](#scope-styles) |
| Interface theme          | Colours of the toolbar, lists, menus and dialogs: **EuroScope** (default), **Glass**, **Midnight**, **Light**, **Amber console**, **Phosphor console** or **High contrast** - see [Interface themes](#interface-themes) |
| Show cleared routes      | The same as `ROUTES`                                                                       |
| Pilot voices (TTS)       | The same as `TTS`                                                                          |
| Voice volume / speed     | Volume and speaking rate of the pilot voices                                               |
| Radio noise              | A quiet hiss under the pilot voices, with a short squelch at the end of each transmission (on by default) |
| Send voice automatically | Transmit the recognised instruction when you release push-to-talk; off = check and press Enter |
| Recognition accent       | English accent the speech recogniser expects (US, UK, Australia, India, Ireland)           |
| Instructions (Control)   | **Both** (default) or **Realistic (Beta)** - see [Realistic mode](#realistic-mode-beta); *Only text* is greyed out (follows later) |
| Pause on incidents       | **Never** (default), **Collision, incursion** or **Also go-arounds** (the ones you did not instruct): the simulation pauses by itself when that happens, so that you can look at what went wrong - Space (or `>`) continues |
| Traffic density          | Slider in five steps from light to heavy; applies to traffic generated from now on         |
| Traffic by time of day   | Checkbox (off by default): the traffic follows the clock at the airport (local time), the density is that of its busy hours - see [Traffic by time of day](scenarios.md#traffic-by-time-of-day). Changes this session from now on (the flights already planned are planned again) and is kept for new sessions; not in tutorials |
| VFR flights              | *Off*, *Few*, *Normal* (default), *Many*: VFR flights at Stuttgart, Sylt and Jackson Hole (07:00-20:00 local) - see [VFR flights](#12b-vfr-flights). Changes this session from now on (flights already on the way stay) and is kept for new sessions |
| Traffic mix              | This session only (a scenario code brings its own; not in tutorials): departure rush, more departures, balanced, more arrivals, arrival rush - see [Scenarios](scenarios.md#scenario-codes); applies to new traffic |
| Wide-bodies              | This session only (not in tutorials): the share of new flights that are wide-bodies, from the operators' fleets (normal) up to 50 %; applies to new traffic |
| Slot regulations         | How many departures have a CTOT (ATFM slot; at US airports an EDCT): **None**, **Some** (about 1 in 8, default) or **Many** (about 1 in 3) - applies to new departures |
| Special events           | Slider: never, very rare, rare, occasional, often                                          |
| Pilot reminders          | How soon a crew (or a vehicle driver) calls again when you do not answer: **Patient** after 2-3 minutes, **Normal** after 60-90 s (default), **Impatient** after 30-45 s - also the waiting times before a crew reminds you at the holding point, lined up or holding short |
| Wrong read-backs         | Checkbox (on by default): now and then a crew reads back the squawk or the initial climb of its clearance wrongly - in the realistic mode also a heading or a level on the radar. Off: every read-back is right |
| Crew mistakes on the ground | Checkbox (off by default): wrong holding points and frequencies in read-backs, a missing `hold short of runway`, wrong turns |
| Radio mishaps            | Checkbox (off by default): blocked transmissions, crews asking to say a long instruction again |
| Wind changes             | Checkbox (on by default): the wind turns and freshens slowly during a session, towards each new weather report. Off: it stays as it is (the ATIS editor can still set it); switched on again, it changes from the next weather report on |
| Stop bars                | *Switched by your clearances* (default: line-up, take-off and crossing clearances switch the stop bar off) or *Switched by hand* (click on the bar on the ground scope) - low visibility procedures only |
| Performance              | **Overlay**: a small line on the scope with frames per second, frame time, simulation and drawing time. **Open performance window** (also **F6**): live statistics over the last ~5 s - frame rate with a rating (smooth / usable / slow), frame time (average, 95 %, maximum), slow frames (> 50 ms), simulation and drawing time per frame, the real simulation rate against the one set, aircraft and vehicles, radio messages, scope canvas size and pixel ratio, JS memory (Chromium browsers), processor cores. Measured only in your browser |

**Reset to defaults** restores everything except the airport and position (and the traffic mix and wide-bodies of the session). A [saved session](#saving-sessions) keeps the options it was played with until you change one; a tutorial keeps its own.

### Interface themes

*Interface theme* in the settings colours everything around the scope - the toolbar, the departure and arrival lists, the message area, the command line, menus and dialogs (the Connect dialog too). The scope itself keeps its [scope style](#scope-styles), so both can be combined freely.

| Theme | Look | Goes well with |
| ----- | ---- | -------------- |
| **EuroScope** (default) | The dark blue-grey EuroScope look of Ultimate ATC; with a PHX scope style the lists get the VATSIM Germany window colours (light grey title bars) | PHX night, Classic |
| **Midnight** | Deep navy blue with cyan accents | PHX night |
| **Glass** | Dark slate with translucent, blurred panels, rounded corners and a sans-serif font - a modern A-SMGCS workstation | Modern |
| **Light** | Light grey and white with dark text and blue accents - for daylight and screens in the sun | PHX day, Map |
| **Amber console** | Amber text on black, like an old radar console | PHX night |
| **Phosphor console** | Green text on black with a slight glow, like a phosphor radar console | Phosphor |
| **High contrast** | Black, white and yellow, thicker borders, white title bars - for poor screens and eyes | PHX night, Classic |

With a PHX scope style the callsigns in the lists take the tag colours in every theme (departures blue, arrivals yellow, in shades that are readable on the theme), and traffic on other frequencies is dimmed.

### Systems window

`SYSTEMS` (or **F3**) shows the status of the airport's systems - A-SMGCS (surveillance, runway monitoring RMCA, conflicting clearances CATC, routing service), A-CDM, datalink clearances (DCL) and the ILS (localizer, glide path) - with a lamp and an ON/OFF switch each. Switch a system off to train working without it (maintenance, failure). What each system does and what changes when it is off: [Airport and ATC systems](systems.md).

### Mobile mode

Mobile mode is made for touch screens, above all the **iPad** (a phone screen is too small to control comfortably):

- **+ / - / home buttons** on the right of the scope zoom in, out and reset the view.
- **One finger** pans the scope (also when the drag starts on an aircraft), **two fingers** pan and zoom at the same time. The page itself never scrolls, bounces or zooms.
- **Tap once** on an aircraft to select it. **Tap it again** to open its menu; a second tap on a tag item opens that item's function (flight plan, taxi destinations, aircraft menu). A **long press** opens the menu directly. A single tap therefore never sends anything by accident.
- A **quick-action bar** for the selected aircraft. It has **the same buttons in the same order for every aircraft of a position**, whatever the aircraft is doing; a button that does not apply right now stays in its place, greyed out. The bar shows the callsign and the position (`DEL`, `GND`, `TWR`) - the frequency the aircraft is on, or for an aircraft still with a simulator-run position the one of yours it comes to next:

  | Position | Buttons |
  | -------- | ------- |
  | `DEL` | `CLR` (IFR clearance, or amend it), `DCL` (send the datalink clearance), `RB OK` (readback correct), `SQWK` (negative squawk / new code), `START` (start-up approved), `GND` (contact Ground; `TWR` where there is no Ground) |
  | `GND` | `PUSH` (push and start approved), `TAXI` (taxi to / taxi to stand), `HOLD` (hold position, while it may move), `CONT` (continue taxi, while it waits for it: hold position, hold short, give way), `H/S` (hold short of), `CROSS` (cross runway), `GIVE WAY`, `FLWM` (follow the follow-me), `RESOLVE` (head-on conflict), `TOW` (tow approved), `TWR` (contact Tower) |
  | `TWR` | `TAXI`, `LUP` (line up and wait), `B/T` (backtrack, line up and wait), `T/O` (cleared for take-off), `HOLD` (hold position, while it may move), `STOP` (stop immediately), `CROSS`, `CONT` (continue approach on final; continue taxi on the ground after `hold position` or a hold-short), `LAND` (cleared to land), `G/A` (go around), `VAC` (vacate via), `GND` (contact Ground), `RDR` (contact Radar) |
  | every position | `INFO A` (information A is current, when the crew has an old letter), `ACK` (acknowledge the CATC alert; GND and TWR), `REQ H/O` (request hand-off), `MENU` (the whole aircraft menu) |

  `ROGER` is the button in the sidebar, `standby` is in `MENU` - to keep the bar short. Approach and Radar will get a bar of their own. **Phrase buttons are picked, not sent**: a tap highlights the button and writes the phrase into the command line, a second tap removes it; **SEND** transmits all picked phrases as one transmission, e.g. `RB OK` + `START` + `GND` gives `readback correct, start-up approved, contact ground 121.900`. **Buttons that open a menu** (`CLR`, `DCL`, `SQWK`, `TAXI`, `H/S`, `GIVE WAY`, `RESOLVE`, `VAC`, `MENU`) **pick too**: what you choose in the menu is written into the command line and the button is highlighted, so `TAXI` + `HOLD` gives `taxi to holding point A via N, hold position` with one SEND. A second choice from the same menu replaces the first (one taxi route); from `MENU` you can pick several. Only what is not said on the radio happens at once: a datalink clearance (`DCL`), a hand-off request, *Centre view*. The right-click menus on the desktop still transmit at once.

**Menus on touch screens**: a sub-menu opens with a tap (not when the finger merely passes over a row) next to its menu, or below the tapped row if there is no room beside it. A tap right after a menu opened is ignored, so one tap never selects an entry of the menu that just appeared.
- Larger buttons, menu entries, list rows, symbol hit areas and tags; sub-menus open with a tap. List rows react to the first tap (they are updated in place, never rebuilt under your finger).
- On narrow screens (portrait) the departure and arrival lists start collapsed so the scope has room. Tap a list's title bar to expand or collapse it, drag it with the finger to move it.
- The command-line preview is hidden; use voice (`MIC`), the menus or a keyboard.

**iPad with a hardware (Bluetooth) keyboard**: just start typing, the first letter already goes into the command line. Tapping the command line does not push the page up any more: the layout shrinks to the area above the keyboard bar. The command line is not a form field, so Safari shows no AutoFill buttons (passwords, cards, contacts) and no form arrows for it. The small bar iPadOS shows at the bottom while a hardware keyboard is connected (language switch, shortcuts) belongs to the system and cannot be removed by a web page; iPadOS can hide the shortcut part under *Settings > General > Keyboard > Shortcuts*.

### Realistic mode (beta)

*Settings -> Control -> Instructions -> Realistic (Beta)* makes the work as on a real position:

- **Instructions only by voice**: hold **PTT** (it shows **WAIT** while the microphone opens and **TX** while it records) (the large button right of the message window, where SEND was), `MIC`, or a push-to-talk key (`^` / `` ` ``, Right Ctrl, Insert) and speak; the transmission is sent when you release (always, whatever *Send voice automatically* says). The command line only shows what the microphone hears - nothing can be typed. `SEND`, `ROGER`, `SAY AGAIN`, `ALL STN` and the mobile quick-action bar are gone: say `roger`, `say again`, `all stations ...` instead. If the frequency waits for a read-back, the transmission is dropped - say it again, or start with `break break`.
- **The menus give no instructions.** What is not said on the radio stays: **Send DCL (datalink)** - the PDC on Delivery -, *Request hand-off*, *Acknowledge CATC alert*, the flight plan, *Centre view*, *Reset tag position*. Follow-me cars too get their instructions only by voice.
- **Annotations** work as in the other modes (see [annotations](#annotations)).
- **No command line, nothing that tells who called**: the command line is gone (it showed whom the microphone and the selection pointed at), the message window shows the pilots' transmissions without the sender, and on the scopes no tag flashes for a call (the `*` / `C/I` marks and the request colours are gone) - you know who called only from what you heard. The crews report what happens to them on your frequency and nothing else tells you: a **rejected take-off** (`stopping`), a **go-around** (`going around`), a **medical emergency** (`PAN PAN, PAN PAN, PAN PAN, Stuttgart Tower, Lufthansa 4AB, medical emergency on board, ...`), a **bird strike** (`we had a bird strike during the take-off ...`). The *Airport operations* messages about a blocked taxiway or a runway inspection still come. The incidents still count in the score and the debriefing.
- **No routes on the scopes**: the cleared taxi routes on the ground radar, the route lines (SID, STAR, direct-to) on the radar and the route previews are not drawn - not even for the selected aircraft; `ROUTES` and *Show route* / `ROUTE` are gone. You keep the routes in your head, as on a real position.
- **You keep the lists by hand**, like a strip board or the EuroScope lists. Nothing is filled in from the radio: the lists, tags and Tab show only what you entered. Click (tap) a cell, or right-click the aircraft for its strip menu:

  | Cell | What you enter |
  | ---- | -------------- |
  | `REQ` | What the crew asked for: `CLR` (IFR clearance), `STUP` (start-up), `PUSH`, `TAXI` (ready for taxi), `RDY` (ready for departure), `XRWY` (runway crossing); arrivals `LDG`, `VACD`, `TXIN`; tows `TOW`. The time since you noted it runs on, the cell flashes (red after 60 s) until you clear it |
  | `STS` | Ground state: departures `CLRD`, `ST-UP`, `PUSH`, `TAXI`, `H/P` (at the holding point), `L/U`, `T/O` (cleared for take-off), `DEPA`; arrivals `APP`, `LAND`, `VAC`, `TAXI`, `PARK`; tows `PUSH`, `TAXI`, `PARK` - shown with the PHX names in the PHX scope styles (`SUG`, `PBG`, `TXG` / `TX`, `ALU`, `DEP`, `ONB`) |
  | `C` | Clearance flag: a click switches it on or off |
  | `TAXI` / `STND` | Where you cleared it to: a holding point or runway of the departure runways in use (de-icing pads when the aircraft needs de-icing), or a stand (the assigned one, the tow's, and the free stands nearby) |
  | `LND` | Landing clearance: a click switches it on or off |

  Each menu ends with *Clear*. The tag on the scope shows the same state and cleared-to, and `*` for a request you noted. The marks are only notes: they never change what the aircraft do, and a saved session shows them again.

The speech model loads and the microphone opens when the session starts (or with your first tap), so the first press of PTT already records - the browser may ask for the microphone then. Not available in a tutorial (it works with the command line), and not without speech recognition.

## 3. The scope

The scope is a ground radar showing the aerodrome chart. By default it is rotated like the official aerodrome chart, with the runway horizontal; **ROT** switches to north-up.

### Scope styles

*Scope style* in the [settings](#settings) chooses the look:

- **PHX night** (default) and **PHX day**: like the EuroScope ground radar of VATSIM Germany, which is modelled on the **DFS PHOENIX** tower display used at German airports - a dark green-black background (day: light green), dark grey aprons, grey taxiways, a lighter grey runway, amber holding points, white taxiway designators; aircraft as **radar returns** (olive green) with a small **SSR symbol** (the transponder square) and five **history dots** behind moving targets; tags in boxes, **departures blue, arrivals yellow**, vehicles green, traffic on other frequencies dimmed; the PHX ground states (`SUG`, `PBG`, `TXG` ...). With the *EuroScope* [interface theme](#interface-themes) the lists get the PHX window colours (light grey title bars).
- **Modern**: a modern A-SMGCS look - slate blue-grey background, cyan departures, gold arrivals, the edges of the scope slightly darkened. Best with the *Glass* interface theme.
- **Phosphor**: an old phosphor radar screen - everything in shades of green on black with a slight glow, scan lines and a slow radar sweep (switched off when the system asks for reduced motion). Best with the *Phosphor console* interface theme. The glow costs some drawing time on slower tablets.
- **Map**: like an aerodrome chart - green grass, grey concrete, yellow-on-black designators like the signs at the taxiways, blue departures, brown arrivals. Best with the *Light* interface theme.

Modern, Phosphor and Map draw aircraft and tags like PHX (radar returns, SSR symbol, history dots, PHX ground states), in their own colours.

- **Classic**: the colours of Ultimate ATC before 1.2 (blue-grey background, black runway, white / grey silhouettes) with the EuroScope ground states (`ST-UP`, `PUSH`, `TAXI` ...).

| Element                                | Drawn as (PHX; classic in brackets)                                            |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| Runway                                 | Grey strip (classic: black) with a dashed centre line, threshold bars and designators |
| Taxiways and taxilanes                 | Grey bands in their real width (where the airport data has it) with a thin yellow centre line; bends are rounded like the taxiway centre lines, junctions and runway entries have fillets (widened corners) |
| Taxiway designators                    | White (classic: yellow) letters in dark boxes (`N`, `S`, `R`, `D` ...). Long taxiways (N, S, M) repeat their designator about every 600 m when you zoom in |
| Closed taxiways                        | Red, hatched, designator in red (scenario option, see [closed taxiways](scenarios.md#closed-taxiways)) |
| Permanently closed taxiway parts       | Grey pavement with black crosses, as on the aerodrome chart; a taxiway closed everywhere has a grey designator (Memmingen S, the loops around the runway ends, Sylt G north of the glider site track) |
| Paved areas inside a runway strip      | Drawn like taxiways (Sylt: between D, L and F at the 14 end, between D, M, P and A at the 06 end), but routes go through the holding points |
| De-icing pads                          | Outlined squares (PHX: blue) with the pad name (`DP1` ... `DP4`), with thin lead lines from N to S |
| Runway holding positions               | Thick amber bar across the taxiway, labelled with the holding point (`A`, `K`, `W` ...) |
| CAT II/III holding position (fog)      | Full amber bar labelled `A3 CAT III` while low visibility procedures are in force: departures wait here; the normal holding point behind it is drawn faint |
| Stop bar (fog)                         | Red line across the taxiway at the runway holding position while lit; green dashed while switched off for an aircraft. On Tower a click on it switches it ([stop bars](scenarios.md#fog-low-visibility-procedures)) |
| Other holding position lines           | Thin, faint amber bar: the CAT II/III holding points (outside fog), those of a runway that is not used (Gatwick J2-J7, H2 / H3, G2 / G3, C3, A3, M3) and intermediate holding positions - labelled with their designator where the chart has one. Drawn only: you cannot taxi aircraft to them as holding points |
| Stands                                 | Thin yellow lead-in line plus the stand number                                 |
| Aprons                                 | Dark grey areas (classic: slightly lighter than the background); also paved taxiway areas and helipads |
| Buildings                              | Dark blue-grey (classic: brown) areas: every building on the aerodrome (OpenStreetMap). Named ones are labelled when you zoom in - each name once, the largest buildings first; a name that would cover a stand number, a taxiway designator or another name is left out |
| VFR reporting points (airports with VFR flights) | Small diamonds with the name - Stuttgart and Sylt with the spelling alphabet (`SIERRA`, `WHISKEY`, `SIERRA 1`), Jackson Hole the directions (`NORTH`, `SOUTH`, `WEST`); each is used for entering, leaving or both, some only with one runway (Stuttgart: LIMA with 25, OSCAR with 07; Sylt: in with one runway, out with the other). A dotted line joins the two points of a route (Sylt: HOTEL - WHISKEY, SIERRA 1 - SIERRA 2). Zoom out to see them |
| VFR traffic circuit                    | Dashed outline beside each runway end in use: the crosswind, downwind and base legs of the standard circuit |
| Scale bar                              | Bottom left                                                                    |

Details appear and disappear depending on zoom: centre lines and stand numbers only show when zoomed in. The positions of a parking area without numbered stands (Stuttgart apron GA2, the Jackson Hole FBO) show their number, the area its name once.

**Navigation**

- **Mouse wheel**: zoom around the mouse cursor. On touch screens, pinch with two fingers.
- **Drag** on empty space, with the left or right mouse button: pan.
- **Home**: reset the view to the whole airport.
- **Double-click a list row**, or use *Centre view* in the aircraft menu: centre on an aircraft.

**Routes on the scope**

- The **selected aircraft's** cleared route is a solid cyan line. With `ROUTES` on, the routes of all aircraft taxiing on your frequency are dashed lines.
- Small squares mark where the aircraft will stop: **red** = runway holding point without a crossing clearance, **yellow** = hold short of a taxiway, **cyan/grey** = destination.
- While you type a taxi instruction, the resulting route is previewed as a **green dashed line**.

## 4. Aircraft tags and colours

Every aircraft is drawn as a top-down shape at real size (with a minimum size, so it stays visible when zoomed out) - in the PHX styles as the radar return with the SSR symbol - and carries a data tag laid out like the ground labels of VATSIM Germany:

```
DLH5AB 25 PAN *    callsign + departure runway (arrivals: stand); "PAN" = emergency, "*" = waiting for your answer
A320 M TXG         aircraft type + wake category + ground state
ROTWE5B A 15 #2    SID (departures) + where it is cleared to (A = holding point, S14 = stand 14, HS F = hold short of F, >14 = suggested stand) + ground speed in knots + queue number ("number 2 for ...")
```

Like in EuroScope, **the tag items are clickable**. Hovered items are highlighted:

| Item                          | Left click                                                              |
| ----------------------------- | ----------------------------------------------------------------------- |
| Callsign                      | Flight plan card: **radiotelephony callsign** (e.g. `SPEEDBIRD 947`), type, route, SID, runway, squawk, stand, frequency |
| Aircraft type                 | Same flight plan card                                                   |
| SID                           | On your Delivery frequency the clearance menu (IFR clearance with the SID, squawk, start-up), otherwise the flight plan card |
| Cleared-to (`A`, `S14`, `---`), arrival stand | Taxi menu: holding points for departures, stands for arrivals; at München also the apron entries N1-N4 / S1-S8 (*Apron entry*) |
| Ground state (`TXG`, `RQST`, ...) | The full [aircraft menu](#7-aircraft-menu)                          |

**Hovering over the callsign** adds a line with the radiotelephony callsign below it, so you know how to address the aircraft. The selected aircraft's telephony is also shown in front of the command line (`[BAW947 SPEEDBIRD 947]`).

Airborne aircraft (arrivals on final, departures after take-off) show callsign, type and wake category, altitude in hundreds of feet and speed (`A034 140`), and the approach and runway (`ILS 25`) or the SID - a VFR flight instead the reporting point it flies to (`VFR >S`), the leg it joins (`>DWN 25`) or flies (`UPW`, `XWD`, `DWN`, `DWN EXT` extended, `BASE`, `FIN`; `T/G` a touch-and-go next, `S/G` a stop-and-go, `L/A` a low approach) or `ORBIT` -, plus a speed vector line (30 seconds ahead). On the ground the speed vector shows only above 40 kt - on the take-off and landing roll, never while taxiing.

**Compact tags when zoomed out**: below a zoom of 0.6 pixels per metre (about the whole airport in view, the typical Tower picture) every tag shows only the **callsign**, with `*` for a pending request and `PAN` for an emergency, like the minimal (untagged) label of EuroScope. The **selected** aircraft - tap it on a tablet - and the one under the mouse get the full tag; zoom in and all tags are full again. *Settings -> Data tags -> Always full* switches this off. To keep the apron readable, parked aircraft with no pending request only get a tag when you zoom in or select them. **Drag a tag** with the mouse to move it; *Reset tag position* in the aircraft menu puts it back.

### Annotations

Every aircraft can carry a short note of yours (EuroScope: scratchpad), in every control mode: *Annotation* (`NOTE` with *Real* menus) in its menu, or a click on the `RMK` column of the lists, opens a text field - at most **40 characters**, shown in capitals, e.g. `EXP RWY 07`, `WAIT GAP`, `VIA L, N`. Enter or *Save* keeps it, *Clear* removes it. The note appears as an extra line in the aircraft's tag on the ground radar and the radar (a click on it edits it) and in the `RMK` column. It is only a note: the crew does not hear it and nothing changes. A saved session keeps it.

### Extended centrelines

From each runway threshold an extended centreline runs 15 NM outwards with a tick every NM and a longer tick every 5 NM (like the approach path / ILS localizer course lines on a EuroScope map). The runway in use is drawn solid and brighter, the other dashed. With the localizer switched off in the systems window, the line is marked `LOC U/S`; a runway without an ILS (Sylt 14) is marked with its approach, `RNP`. Zoom out to see the arrivals on final.

### Ground status codes

The PHX styles use the ground states of the DFS PHOENIX display (as in the VATSIM Germany EuroScope profile), the classic style the EuroScope names:

| PHX     | Classic | Meaning                                                     |
| ------- | ------- | ----------------------------------------------------------- |
| `----`  | `----`  | Parked on the stand, no IFR clearance yet                   |
| `CLRD`  | `CLRD`  | Parked, IFR clearance received                              |
| `RQST`  | `RQST`  | Parked, with a request (clearance, start-up, pushback, taxi) |
| `PBG`   | `PUSH`  | Pushback in progress (pushback given)                       |
| `SUG`   | `ST-UP` | Start-up given, or pushback complete and starting engines   |
| `TECH`  | `TECH`  | Engine start problem after the pushback (special event): the crew works on it where the pushback ended, or waits for the tow back onto its stand |
| `TXG`   | `TAXI`  | Taxiing out (departure)                                     |
| `TX`    | `TAXI`  | Taxiing in (arrival, tow)                                   |
| `DEICE` | `DEICE` | Being de-iced on a de-icing pad (scenario option [de-icing](scenarios.md#de-icing)) |
| `HOLD`  | `HOLD`  | Holding position on your instruction                        |
| `HS-R`  | `HS-R`  | Holding short of a runway, waiting for a crossing clearance |
| `H/P`   | `H/P`   | At the runway holding point (destination)                   |
| `ALU`   | `L/U`   | Lined up on the runway (Tower)                              |
| `DEP`   | `DEPA`  | Departing (take-off roll and climb)                         |
| `APP`   | `APP`   | On final approach                                           |
| `LAND`  | `LAND`  | Landing roll                                                |
| `VAC`   | `VAC`   | Vacating the runway                                         |
| `VACD`  | `VACD`  | Vacated, waiting for taxi instructions                      |
| `ONB`   | `PARK`  | Arrived on the stand (on blocks)                            |
| `G/A`   | `G/A`   | Going around                                                |

### Colours

| Colour (PHX; classic)        | Meaning                                                         |
| ---------------------------- | --------------------------------------------------------------- |
| Blue tag (classic: white)    | Departure on your frequency                                     |
| Yellow tag (classic: white)  | Arrival on your frequency                                       |
| Green tag (classic: white)   | Tow (an aircraft moved by a tug) on your frequency              |
| Dimmed (classic: grey)       | On another frequency (Tower, or a position run by the simulator) |
| Olive shape + small square   | PHX: the radar return and the SSR (transponder) symbol; the dots behind a moving target are its last positions (every 2 s). Without A-SMGCS surveillance only the radar return is shown |
| Flashing red                 | A-SMGCS CATC: two aircraft rolling towards each other on cleared routes that meet head-on (not when one of them stands still; see [Resolve conflict](#7-aircraft-menu)); *Acknowledge CATC alert* in the aircraft menu (`ACK` in the quick-action bar) stops the flashing when you know they will not meet |
| Flashing white (classic: yellow) | Waiting for your answer (a request is pending); `roger` / `standby` / `number 2 for ...` / `expect ... in N minutes` (or ROGER in the sidebar) stops it until the pilot calls again. After `roger` the waiting time in the `REQ` column runs on (the request is still open); `standby` starts it again |
| Flashing orange              | Waiting for more than a minute                                  |
| Flashing magenta, `PAN`      | Emergency (medical) - give priority                             |
| Red                          | Involved in a collision                                         |
| Framed tag, light box (classic: cyan circle) | Selected aircraft                               |
| Yellow box `FOLLOW-ME 1`     | Follow-me car (the label needs vehicle tracking in the [systems window](#systems-window)) |

## 5. Departure and arrival lists

The lists work like EuroScope's departure and arrival lists, with the columns in the order of the VATSIM Germany profile (the request and its waiting time first). Aircraft waiting for you are sorted to the top, the longest-waiting first. Drag a list by its title bar (mouse or finger; it stays on the screen); the `_` button collapses it - on a touch screen a tap on the title bar does too. The list you touched last lies on top of the other one, and a list is never wider than the screen (the table scrolls sideways inside it), so its `_` button can always be reached. **Cells with a function** (underlined when the mouse is over them) open it with a click, like the items of a data tag: `REQ` and `STS` the aircraft menu, `C/S` and `ATYP` the flight plan card, `SID`, `ASSR` and `C` the clearance menu (on your Delivery frequency; otherwise the flight plan card), `TAXI` / `STND` the taxi menu.

**DEPARTURES**

| Column | Content                                                                            |
| ------ | ---------------------------------------------------------------------------------- |
| REQ    | Pending request and how long the pilot has been waiting                            |
| C/S    | Callsign (PHX: in the departure colour)                                            |
| STND   | Stand (empty once pushed back)                                                     |
| TSAT   | Target start-up approval time from the A-CDM sequencer (empty with A-CDM off)      |
| CTOT   | Calculated take-off time (ATFM slot) if the flight has one; at US airports **EDCT** (expect departure clearance time) |
| ATYP   | ICAO aircraft type                                                                 |
| W      | Wake turbulence category (L, M, H)                                                 |
| ADES   | Destination                                                                        |
| RWY    | Departure runway                                                                   |
| SID    | Standard instrument departure of the flight plan (towards the destination), or the one you cleared |
| ASSR   | Assigned squawk                                                                    |
| C      | `✓` once the crew has its IFR clearance (EuroScope clearance flag)                 |
| INT    | Earliest intersection the crew accepts (when Ground asks, see `COORD`)             |
| TAXI   | Where the aircraft is cleared to taxi (holding point)                              |
| STS    | Ground state (see above)                                                           |
| FRQ    | Frequency the pilot is on: `DEL`, `GND` or `TWR`                                   |

**ARRIVALS**

| Column | Content                                                                            |
| ------ | ---------------------------------------------------------------------------------- |
| REQ, C/S, ATYP, W | as above (C/S in the arrival colour)                                    |
| ADEP   | Origin airport                                                                     |
| RWY    | Landing runway                                                                     |
| APCH   | Approach procedure while on final: `ILS`, `LOC` (localizer only) or `RNP` (ILS switched off, or none published for the runway, e.g. Sylt 14) - see the [systems window](#systems-window) |
| SEQ    | Position in the arrival sequence on final (1 = next to land)                       |
| LND    | `CLR` once the arrival is cleared to land (Tower)                                   |
| DIST   | Distance to the threshold while on final; afterwards the exit used                 |
| STND   | Cleared stand, or the **suggested stand in brackets** (from the stand allocation)  |
| STS, FRQ | as above                                                                         |

Request codes in the `REQ` column:

| Code   | The pilot ...                                               |
| ------ | ----------------------------------------------------------- |
| `PUSH` | requests pushback                                           |
| `TAXI` | is ready for taxi (after pushback, or on a taxi-out stand)  |
| `TXIN` | has vacated the runway and needs taxi instructions          |
| `RDY`  | is at the holding point, ready for departure (hand over to Tower!) |
| `XRWY` | is holding short of a runway on the route, requesting to cross |
| `BLKD` | is stuck in front of opposing traffic and needs instructions |
| `RTE?` | needs further instructions (route problem, long hold short) |
| `CLR`  | requests its IFR clearance by voice (Delivery)              |
| `DCL`  | requests its IFR clearance by datalink - send it from the aircraft menu |
| `STUP` | is ready for start-up (with A-CDM: at its TSAT)             |
| `FREQ` | has start-up and asks for the frequency for pushback (`contact ground`) |
| `FLWM` | has vacated and asks for a follow-me to the stand           |
| `TOW`  | a tug asks to tow an aircraft to another stand; a departure whose engine will not start asks to be towed back onto its stand (`tow back onto stand 14 approved`) |
| `RDY`  | (Tower) at the holding point, ready for departure           |
| `LDG`  | (Tower) on final, expects the landing clearance             |
| `VACD` | (Tower) has vacated the runway (after landing or a crossing), expects `contact ground` |
| `RDR`  | (Tower) airborne, asks for the frequency change to Radar    |

**VEHICLES** (only shown while vehicles are at work): tows - callsign of the tug (`TUG5`), the towed aircraft and its type, from and to stand, status, frequency, request - and follow-me cars: callsign (`FME1`), the aircraft it works for, status (`ASSG` assigned, `PROC` proceeding to the aircraft, `LEAD` leading, `DONE` waiting to return, `RTB` returning to base, `HOLD`) and request (`PROC` wants to proceed, `RTB` wants to return to base).

Click a row to select the aircraft, double-click to centre the scope on it, right-click for the [aircraft menu](#7-aircraft-menu).

## 6. Messages and the command line

### Sidebar

Right of the message window, from the top: a large **SEND** button, **ROGER** (acknowledges the call of the selected aircraft, or of the pilot who called last: no read-back, the aircraft stops flashing and the pilot waits 4 minutes before calling again; the request stays open, so its waiting time runs on - for example the departures queuing at the holding point), **SAY AGAIN** (the selected aircraft, or the pilot who called last, repeats its last transmission - `standby` is in the aircraft menu and on the command line) and **ALL STN** - broadcasts to all stations: `information B is now current, QNH 1013`, `runway 25 in use`, `standby` (puts every open request on hold) and `expect delays`; right after a blocked transmission also `blocked, say again`. Nobody reads a broadcast back. On the desktop ALL STN opens a menu; in mobile mode the quick-action bar shows the broadcasts as phrase buttons (pick one or more, then SEND). Tab still selects the next aircraft with a pending request.

### Message window

Shows all radio traffic on your frequency plus system messages:

| Colour        | Line                                                                        |
| ------------- | --------------------------------------------------------------------------- |
| Light blue    | Your transmissions (`EDDS_GND`)                                             |
| White         | Pilot transmissions                                                         |
| Grey italic   | System information (for example ATIS changes)                               |
| Red bold      | Incidents (collisions, runway incursions, go-arounds) and warnings (A-SMGCS alerts RMCA and CATC, readback errors not caught, missed CTOTs) |
| Yellow        | Hints for you, not transmitted (for example "DLH5AB is not on your frequency") |
| White italic  | A blocked transmission (option *radio mishaps*): `(blocked - two stations transmitting at the same time)` with the button **BLOCKED, SAY AGAIN** |

Click a line to select the aircraft it belongs to.

There is **one frequency**: only one station talks at a time. Pilots wait until the frequency is free, and read-backs come before new calls. After your instruction **SEND is locked** until the read-back has come (at most 5 s after your transmission; greyed, dashed): the addressed pilot answers first. To cut in anyway, start with `break break` (`break break DLH5AB hold position`) - SEND unlocks as soon as you type it. An instruction you pick in a **menu** (or a tag field) while a read-back is pending is not lost: a short note says *Frequency busy*, and it goes out by itself as soon as the read-back has come (several picks for the same aircraft in one transmission). Your own transmissions go out immediately, so avoid "stepping on" a pilot by answering too fast in a busy situation.

**Radio mishaps** (option in the Connect dialog and the settings, off by default; never in tutorials): when several crews wait to call, now and then two of them press the button at the same moment and block each other. Nobody understands either: the message window shows `(blocked - two stations transmitting at the same time)`, and with the pilot voices on you hear the squeal of the two carriers. Answer `blocked, say again` (the button in the line, ALL STN, or `station calling, say again`): the two call again at once, one after the other. Unanswered, each calls again on its own after 6-12 s. Now and then a crew also misses part of a long instruction (a taxi route over several taxiways, an IFR clearance) and asks `Say again the taxi instructions, Lufthansa 5AB` - nothing was executed, say it again. If you let most blocked transmissions go unanswered, the debriefing reminds you.

### Command line

Type an instruction and press **Enter** (or click **SEND**). The full grammar is in the [phraseology reference](phraseology.md); at US airports (San Diego) the **FAA forms** apply as well - `runway 27, taxi via B`, `push back approved, tail east`, `altimeter 2992` - and the pilots answer in US wording ([FAA phraseology](phraseology.md#faa-phraseology-us-airports)). In short:

```
[callsign] instruction[, instruction ...]
DLH5AB pushback approved facing east
Lufthansa 5AB, taxi to holding point A via L2, S, hold short of taxiway H
taxi to stand 14 via N R          <- goes to the selected aircraft
```

- The **target** on the left (`[DLH5AB]`) is the selected aircraft. It receives instructions without a callsign.
- The **preview** on the right shows how your text was understood:
  - **green**: understood, and the route (if any) is valid. The route is drawn on the scope.
  - **orange**: understood and valid, but there is a catch: the A-SMGCS (CATC) warns that the route meets other traffic head-on (`-- CATC: head-on with EWG7TK on N`), or the stand is taken (`-- stand 14 taken by DLH5AB`; the crew will accept it and only notice when it gets there). You can still transmit it.
  - **red**: understood, but it won't work, for example `unable to follow route via S`, or the aircraft is not on your frequency.
  - **grey** `? ...`: words that were not understood.
- When you transmit, the message window shows your instruction in clean phraseology. For example, `dlh5ab taxi a via l2 s` becomes `Lufthansa 5AB, taxi to holding point A via L2, S`, unless parts of it were not understood; then your raw text is shown.
- **Up / Down** browse the history of your last 50 transmissions. **Esc** clears the line, or deselects if the line is already empty.
- The **×** button right of the text clears the line (it appears as soon as there is text; in mobile mode the keyboard stays open).
- Typing anywhere on the page focuses the command line.

## 7. Aircraft menu

Right-click an aircraft symbol, its tag, or its list row to open the menu (the browser's own context menu never opens in the simulator, except in text fields). Items are disabled when they don't make sense in the current state. Every aircraft menu has *Annotation* (see [annotations](#annotations)).

| Item                          | Sends                                              | Available when                                |
| ----------------------------- | -------------------------------------------------- | --------------------------------------------- |
| Pushback approved -> facing    | `pushback approved [facing east/west/...]`         | Departure parked on a pushback stand          |
| Push and start approved -> ... | `push and start approved [facing ...]`            | same                                          |
| Start-up approved             | `start-up approved`                                | Parked                                        |
| Taxi to -> holding point       | `taxi to holding point A via ...` (shortest route, following the standard flows) - the holding points of the runways in use for take-offs, those of the other runways under *Other runways*; with de-icing the pads come first (`De-icing DP2`, occupied pads greyed out) while the departure still needs de-icing | Departure after pushback, or on a taxi-out stand |
| Taxi to stand -> stand         | `taxi to stand 14 via ...` (assigned stand first, then free stands nearby) | Arrival on the ground, or a departure returning to a stand |
| Stop pushback / Cancel pushback | `stop pushback` / `cancel pushback`              | During pushback                               |
| Able intersection? -> intersection | `advise able for departure from intersection D` | Departure on the ground; the hint shows the answer once given |
| Hold position                 | `hold position`                                    | Taxiing                                       |
| Continue taxi                 | `continue taxi`                                    | Taxiing                                       |
| Follow -> traffic              | `follow the A320` / `follow DLH5AB`                | Traffic ahead on the way to the same runway or apron |
| Taxi speed                    | `expedite taxi`, `taxi slower`, `resume normal taxi speed` | Taxiing                              |
| Ready for departure?          | `are you ready for immediate departure`, `report when ready for departure` | Departure taxiing or at the holding point |
| Expect delay -> 5 / 10 / 15 / 20 minutes | `expect 10 minutes delay due traffic`    | A request is pending                          |
| Hold short of -> taxiway       | `hold short of taxiway D`                          | Taxiways the remaining route joins or crosses |
| Cross runway 25               | `cross runway 25`                                  | A runway holding point is ahead on the route  |
| Give way to -> traffic         | `give way to EWG7TK`                               | Other ground traffic (not parked) within 800 m |
| Resolve conflict with ... -> option | a re-route (`taxi to holding point A via ...`, another entry or a free stand nearby), a turn-around (`turn around, taxi to ...`) for one of the two, or `cancel pushback` | Two aircraft block each other (see below) |
| Follow the follow-me          | `follow the follow-me` (to the allocated stand if the aircraft has no route yet) | Aircraft on the ground, not parked |
| Tow approved to stand 45 / Tow approved to stand -> stand | `tow approved` / `tow approved to stand 52` | A tug on a stand (tow request) |
| Contact Tower 118.805         | `contact tower 118.805`; its sub-menu: `monitor tower` (silent hand-off), `when ready contact tower` | Departure taxiing or at the holding point |
| Number ... for pushback/taxi/departure | `number 2 for pushback`                   | A request is pending                          |
| Standby                       | `standby`                                          | A request is pending                          |
| Say again                     | `say again`; its sub-menu on the ground: `read back hold short instructions` | always              |
| Centre view                   | -                                                  | always                                        |
| Reset tag position            | -                                                  | always                                        |

**Hovering over a destination** in the *Taxi to* sub-menus draws the proposed route on the scope. The hint on the right shows the `via` list that will be transmitted, and `! head-on EWG7TK` when the A-SMGCS (CATC) sees a conflict. **Clicking the destination** sends the whole route; its own sub-menu **limits the route**: *Hold short of H*, *Hold short of N*, ... for every taxiway along it (`taxi to holding point A via M, H, N, A, hold short of taxiway H`) - hover one to see how far the aircraft will go; on a touch screen the first tap opens the sub-menu, a second tap on the destination sends the whole route. A slot flight's *Pushback approved* entries show its CTOT and, if it is too early, from when it fits (`CTOT 1045: not before 1035`). With the routing service off, the menu offers the destinations without a route. Menu actions are transmitted exactly like typed text, so they show up in the message window and get a read-back.

**Resolve conflict**: when two aircraft face each other on a taxiway, the menu (and `RESOLVE` in the mobile quick-action bar) offers the ways out a real Ground controller has: one aircraft turns off via another taxiway while the other waits (each option is checked to keep clear of the other aircraft's route, as the crew will fly it) - if its own destination cannot be reached that way, to another entry of its runway (a departure, if it accepts the take-off run) or to a free stand nearby (an arrival) - or, last, one aircraft turns around (`turn around, taxi to ...`) - also offered for two aircraft standing nose to nose, never into other traffic: an airliner needs a **tug** for it. Airliners cannot make a U-turn on a taxiway, so the tug takes 5 to 10 minutes (the pilot tells you the expected time). Hover an option to see its route.

**Follow-me cars** (right-click the car or its row in the VEHICLES list) have their own menu: *Proceed to DCEEO*, *Return to base*, *Hold position*, *Continue*, *Standby* - see the [vehicle phraseology](phraseology.md#vehicles). In mobile mode the quick-action bar always shows `PROCEED`, `HOLD`, `CONT`, `BASE` and `MENU` (greyed out what does not apply). **Tab** also selects vehicles with a pending request.

**On Tower frequency** (you staff Tower) the menu offers the Tower clearances: *Taxi to* (another holding point, for example the intersection B, while the departure is still taxiing), *Taxi, hold short of* (a vacated arrival you keep on your frequency: on along its way to the stand up to a taxiway, `taxi via E, N, hold short of taxiway L` - taxiing it to the stand is Ground's job), *Able intersection?* (`advise able for departure from intersection B`), *Line up and wait runway 25*, *Behind ... line up and wait* (behind a landing aircraft), *Cleared for take-off* (with the wind; the hint shows - updated live while the menu is open - whether the runway is occupied, how long the departure spacing still needs, or when the next arrival comes), *Cleared for immediate take-off*, *Backtrack runway 24, line up and wait* / *Backtrack runway 24, cleared for take-off* (from a holding point away from the runway end, e.g. Memmingen N; hint `requested` when the crew asked for it), *Speed* (180 kt until 6 NM, 170 kt until 5 NM, 160 / 150 kt until 4 NM, reduce to final approach speed; without an instruction arrivals fly 160 kt until 4 NM), *Cancel take-off* / *Stop immediately*, *Hold position* and *Continue taxi* (for every aircraft taxiing on your frequency - departures, vacated arrivals, crossings; *Continue taxi* is active while it holds position, holds short or gives way), *Cleared to land*, *Continue approach*, *Continue, expect late landing clearance*, *Go around*, *Vacate via*, *Cross runway 25*, *Contact Ground* (for every aircraft on the ground that is clear of the runway - also a departure rolling off after a rejected take-off, or one waiting at a holding point; arrivals already right after touchdown) and *Contact Langen Radar* (for every aircraft in the air: departures and go-arounds). In mobile mode the quick-action bar of the Tower shows `TAXI`, `LUP`, `B/T`, `T/O`, `HOLD`, `STOP`, `CROSS`, `CONT`, `LAND`, `G/A`, `VAC`, `GND` and `RDR` (see [mobile mode](#mobile-mode)), and `WIND` when a crew asks for the wind.

The sub-menus of these items have the variants controllers use every day: *Line up and wait* - `..., be ready for immediate departure` -, *Ready for departure?*, *Cleared for immediate take-off* - `take off immediately or vacate runway` (`or hold short of runway` at the holding point) -, *Contact Radar* on the ground - `when airborne contact radar` -, *Cleared to land* - at Gatwick `land after the A320` -, *Continue approach* - `prepare for possible go-around` -, *Vacate via* - `take first left`, `take second right`, `expedite vacating` -, *Cross runway* - `without delay`, `report vacated` - and *Contact Ground* - `when vacated contact ground`, `monitor ground`. *Wind* gives a wind report on its own. What each of them does: [phraseology](phraseology.md#tower).

**Request hand-off**: for an aircraft that is still with a position the simulator runs (shown as *On GND frequency*), the menu (and `REQ H/O` in the quick-action bar) offers *Request hand-off to TWR* (or GND) when it would come to you next: a departure taxiing on Ground (to you as Tower), an arrival on final still with Approach, a vacated arrival still with Tower (to you as Ground), a cleared departure still with Delivery. The position hands it over after a few seconds of coordination (the item reads *Hand-off requested* meanwhile) and the crew calls you.

**On Delivery frequency** the menu offers instead:

| Item                            | Sends                                                                                  | Available when                         |
| ------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------- |
| Send DCL (datalink) -> SID       | Datalink clearance (no voice), squawk shown in the hint                                | The crew requested its clearance by DCL |
| IFR clearance -> SID             | `cleared to Frankfurt, ETASA4B departure, flight planned route, climb via SID to altitude 5000 feet, squawk 2101[, CTOT 1435]`. The SID of the flight plan's first fix is listed first; the squawk is the next free code | Departure on Delivery frequency (*Amend IFR clearance* once cleared) |
| Readback correct                | `readback correct`                                                                     | Cleared                                |
| Squawk -> ...                    | `negative, squawk 2101` (correct a wrong readback) or a new code                       | Cleared                                |
| Initial climb -> ...             | `negative, climb via SID to altitude 5000 feet` (correct a wrong readback)             | Cleared                                |
| Start-up approved               | `start-up approved` (the hint shows the TSAT); its sub-menu: `start-up at 1435`, `expect start-up at 1435` | Cleared, still on the stand |
| CTOT 1435                       | `CTOT 1435`                                                                            | The flight has a CTOT                  |
| Contact Ground 118.605          | `contact ground 118.605`                                                               | Cleared                                |

## 8. Keyboard and mouse reference

| Input                                   | Action                                                         |
| --------------------------------------- | -------------------------------------------------------------- |
| **Enter**                               | Transmit the command line                                      |
| **Esc**                                 | Clear the command line / deselect / close menus                |
| **Tab**                                 | Select the next aircraft with a pending request, longest-waiting first |
| **Up / Down**                           | Command history                                                |
| **Space** (command line empty)          | Pause / resume                                                 |
| **Home**                                | Reset the scope view                                           |
| **F1**                                  | Help                                                           |
| **F2**                                  | Settings                                                       |
| **F3**                                  | Systems window                                                 |
| **F6**                                  | Performance window (frame rate, frame times, simulation and drawing time) |
| **F4** / `RADAR` / `GROUND` (toolbar)   | Approach combined with a tower position: switch between the radar scope and the ground radar |
| **Hold the key left of `1`** (`^` / `` ` ``), **Right Ctrl** or **Insert** | Push-to-talk (speech recognition)          |
| Mouse wheel / pinch                     | Zoom                                                           |
| Drag (left or right button)             | Pan; drag a tag to move it                                     |
| Left click                              | Select aircraft (or deselect when clicking empty space); on a tag item: that item's function |
| Right click                             | Aircraft menu                                                  |
| Double click (list)                     | Centre on aircraft                                             |
| Mobile mode: tap / tap again / long press | Select / menu (or tag item) / menu                           |

## 9. Voice


### Pilots speaking (TTS)

The pilot voices are **on by default**; **TTS** in the toolbar switches them off and on. Every pilot transmission is read aloud with the browser's speech synthesis. Each callsign always gets the same voice, pitch (within 8 % of normal) and speaking rate, so you can tell pilots apart. Effect voices that sing, laugh or whisper (Apple's *Bells*, *Good News*, *Hysterical* ..., also with translated names) are never used. On iPad and iPhone only voices installed on the device are used (else the system's default voice), and a voice that does not start speaking within 2.5 s is left out for the session - the text is spoken by the default voice. **Settings -> Pilot voices -> Test** shows what happened: the voice used, how many voices are usable, and whether it started; if it says *spoken* but you hear nothing, check the volume and the **silent mode**: on iPad and iPhone the silent mode mutes the pilot voices (the radio noise can still be heard). A quiet **radio noise** runs under each transmission, with a short squelch at the end (*Settings -> Radio noise*). At 1x the radio waits for the voices: the other pilots call only once a transmission has been read to the end (the simulation pauses for a moment if a voice reads slower than expected, at most 3 s). Designators are spelled phonetically: "Lufthansa five Alpha Bravo, taxi to holding point Golf one"; runways with their side ("runway two six right"), altitudes in thousands and hundreds ("climb five thousand feet", "passing four thousand five hundred feet"), abbreviations letter by letter ("Q-N-H", "I-L-S"). At high simulation rates the voices speak faster; if they still fall behind the radio, the waiting transmissions are dropped and the newest one is spoken.

On the **iPad** (and iPhone) TTS is off until you switch it on (in mobile mode the toolbar scrolls sideways - `TTS` is in it, or use the settings). Safari only lets a page speak after a tap: switching `TTS` on speaks a short confirmation (`Stuttgart Ground, pilot voices on`), and the first tap anywhere unlocks the voices too. **Settings -> Pilot voices -> Test** speaks a radio check. Only voices installed on the device are used (Apple's effect voices are left out). Speech follows the media volume and is muted while the iPad is in silent mode (Control Centre bell icon, or the side switch on older iPads) - if the test phrase stays silent, check those first.

### You speaking (speech recognition)

With the pilot voices on, the iPad would take an open microphone away while a pilot speaks: there the own recogniser opens the microphone at every press and lets it go after the transmission - MIC shows amber (PTT **WAIT**) for a moment, start speaking when it turns red (**TX**). Elsewhere a microphone that went silent is noticed and opened again at the next press. If the iPad still keeps the live audio from the recogniser, the transmission is recorded as well and recognised after you release (the words then appear only after the release).

**Two speech recognisers** (*Settings -> Speech recognition*):

- **Own (offline)** - the default: a speech recogniser running in the app itself (Vosk, WebAssembly), not the browser's. It is limited to the **radio phrases** of the session - the phraseology the parser understands in its order ("taxi to holding point", "push and start approved facing"), and the callsigns ("tuijet nine mike delta"), holding points, taxiways, stands, runways, frequencies, SIDs and destinations of the session - so it can recognise **nothing but radio words, and inside a phrase only in its order**: "texi", "feet bird" or "taxi two holding point" cannot come out. Between the phrases you are free (digits, letters and short replies stand alone). Words its model does not know are said with words it knows and joined again (Eurowings = "euro wings", QNH = "q n h", CTOT = "see tot", Juliett = "juliet"). The model (about 40 MB) loads at your first transmission (*Loading the speech model ...*, a few seconds) and then works offline; the audio never leaves your device. The microphone stays open after the first transmission (the browser asks once). English (US) model; the *Recognition accent* setting does not apply. If the model cannot be loaded, the browser's recogniser takes over. What you say while the model is still loading (first transmission) is kept and recognised once it is ready, and the last 0.35 s before you press the key too - the callsign is often spoken while the key goes down.
  - **Speech model**: *Small (40 MB)* - the default - or *Large (128 MB)*. The large one asks before it is used: it downloads about 128 MB, and in our tests it was not more accurate and needed several seconds per transmission (see [Benchmarks](benchmarks.md#speech-recognition)). The public site (GitHub Pages) serves only the small model - there *Large* falls back to the small one with a hint; a local build has both with `npm run voice-model -- --all`.
  - **Learnt corrections**: when you correct a recognised instruction - edited in the command line before sending, or sent again corrected within 30 s - the app learns the words the recogniser keeps getting wrong for your voice ("eight" where you said "hotel"). A word is replaced in later transmissions once you have corrected it **3 times** and in at least 75 % of the times it was heard, so a word that is mostly right (it is a radio word too) is never replaced. Stored in this browser only; *Forget* in the settings clears it.
- **Browser** - the speech recognition of Chrome, Edge or Safari (online, any English, the accent of the settings).

Hold a push-to-talk key and speak your instruction: the key left of `1` (`^` on German, `` ` `` on US keyboards), **Right Ctrl** or **Insert**. On a touch screen **hold MIC** while you speak (release ends the transmission, like a push-to-talk key), or tap MIC once to start and tap again to stop. Safari (iPad) ends its recognition at every short pause; the simulator restarts it at once and keeps everything you said until you release or tap MIC again (at most 60 s). For example: *"Lufthansa five alpha bravo, taxi to holding point golf one via november golf"*. The recognised text appears in the command line while you speak and is transmitted when you release the key.

The goal is to work **by voice only**. Several things help with recognition errors:

- **Alternatives**: the recogniser returns up to five alternatives per phrase. The simulator parses all of them and transmits the one that makes the most sense: known callsign, understood instructions, valid route. If it picks an alternative, the message window shows what it heard (`Heard "..." - using the alternative "..."`).
- **Forgiving callsigns**: telephony designators are matched even when slightly misrecognised ("Lufthanza", "Euro wings", "speed bird"). If the flight number is off by one character, or left out and only one aircraft of that airline is on frequency, the right aircraft is still found.
- **Radio vocabulary**: words that are no radio words are replaced by the radio word that sounds most alike ("texi" -> taxi, "a proved" -> approved); the session's airline names, stations, SIDs and destinations belong to the vocabulary. Where the browser supports it (newer Chrome), the recogniser itself is told to expect these words. See [Spoken input](phraseology.md#spoken-input).
- **Typical misrecognitions** are corrected: "push back" -> pushback, "gulf" -> golf, "run way" -> runway, "holding position" -> holding point, "twenty five" -> 25, "point" -> decimal in frequencies, "to"/"for" -> 2/4 after "runway", "stand" and "number". See [phraseology.md](phraseology.md#spoken-input).
- **MIC never loses a transmission**: released while the speech model is still loading or the microphone opening, what you said is recognised as soon as it is ready; pressed again while the last one is still being finished, that one is sent first; released with the finger slid off the button, the transmission still ends. The button shows it: amber (opening), red (recording), dimmed (finishing).
- **Disregard**: say `disregard` and what you said before it is cancelled - alone (`..., disregard`) nothing is sent and the command line is cleared, followed by another instruction (`..., disregard, Lufthansa five alpha bravo hold position`) only that one is sent. Already while you speak the command line shows only what comes after it.
- **No callsign heard and nothing selected**: the instruction goes to the pilot who called last and is still waiting for an answer.
- **Pilots stop talking** while your push-to-talk key is pressed (or MIC is on), so the microphone doesn't hear them; what they said meanwhile is spoken afterwards (the last three messages).
- **Sent or cleared is gone**: after SEND, Enter, `×` or Escape the text you spoke does not come back into the command line, even while the microphone is still on. SEND also switches the microphone off.
- Works in Chrome, Edge and Safari (Web Speech API, also on the iPad). The MIC button is disabled in browsers without it.
- If recognition still gets a word wrong, edit the text in the command line and press Enter.

## 10. Your job as Ground

Responsibilities in this simulator:

- **Departures** come to you with their IFR clearance and, with A-CDM, at their TSAT. If you don't staff Delivery, the simulator runs it: the crews already have their clearance and ask you for start-up with the pushback. Departures on drive-through stands (EDDS 40-48, 50-56) don't need a pushback; they call `request taxi` and leave forwards.
  1. Approve **pushback** (and start-up), choosing a facing direction that fits the traffic.
  2. When the pilot is **ready for taxi**, give a **taxi route to a runway holding point**. For runway 25 that is normally `A` (full length); `B`, `C` and `D` are intersection departures. For runway 07 it is `K` (or `Y` from the south), `I`, `H` and `W` are intersections.
  3. **Hand the aircraft over to Tower** (`contact tower 118.805`) when it is at or close to the holding point. Tower then lines it up and clears it for take-off on its own.
- **Arrivals** are landed by Tower. After vacating, they switch to you and call `vacated runway 25 via E`. **Taxi them to a stand.** The suggested stand is shown in brackets; you can give any free stand that is big enough.
- **Runway crossings**: some routes cross the runway, for example from the south apron or for arrivals that vacated to the south. Aircraft stop at the runway holding point and request crossing. Clear them with `cross runway 25` **only when the runway is free**: no arrival on short final, nobody lining up or rolling. An aircraft lined up and waiting (no take-off clearance) is fine - crossing traffic may pass in front of it, but clear the take-off only once the crossing aircraft has vacated. Otherwise you cause a runway incursion and possibly a go-around.
- **Keep traffic flowing**: avoid head-on encounters on the same taxiway (the A-SMGCS warns you; see *Resolve conflict* in the [aircraft menu](#7-aircraft-menu)), give way instructions at intersections, and don't push an aircraft onto a taxilane where another one is taxiing. Conditional clearances help here: `behind the A320 passing from left to right, push and start approved facing east`.
- **Busy hours**: give queue positions (`number 2 for pushback`) or expected delays (`expect pushback in 5 minutes`). The pilots then wait without reminding you, and the aircraft stops flashing.
- **Special events**: a crew may declare **PAN PAN (medical emergency)**. Arrivals call after vacating; departures call while taxiing and want to return to a stand. Give them a direct route to a free stand. If they are on the stand within 6 minutes of the call, you get +15 points. After a **rejected take-off**, the crew says `stopping` (on your Tower frequency), vacates the runway and calls you with the reason (`we rejected take-off due to a bird strike`). It wants to go back to a stand or to taxi for another departure, depending on the reason. Ask with `say reason` (*Say reason* in the aircraft menu) at any time. After the pushback a crew may report an **engine start problem** (status `TECH`): `we have a problem with the start of engine number 2, we need about 5 minutes, we will call you back` - it stays where the pushback ended, in the way of others, until it calls `engines running, ready for taxi` (a taxi instruction given meanwhile is kept for then). Now and then the engine will not start at all: the crew asks `request tow back onto stand 14` (request `TOW`) - answer `tow back onto stand 14 approved` (aircraft menu); a tug comes within 2-5 minutes and the flight goes back to maintenance with a new TOBT. Airport operations may **block a stretch of taxiway** for 15-30 minutes (a broken-down tug, a fuel spill, debris): it is drawn in red, crews refuse routes through it (`unable, taxiway H closed between N and M`), and a crew already cleared that way stops short of it and asks `request new taxi instructions` - give it a route round it. If there is none ahead, an airliner asks for a tug (`no way round ahead, request turn around with a tug`): a route that needs the turn is then accepted. After a **bird strike** (a departure reports it after lift-off, an arrival after landing) the runway is **inspected**: about 2 minutes after the report a vehicle (`OPS INSPECTION`) drives the runway for 3-5 minutes, as soon as nobody is on it. Keep the runway free for it: crews do not line up or take off then, and an arrival still on final goes around (no penalty). Now and then the departure has engine vibrations and returns: it comes back on final 8-12 minutes later with PAN PAN - give it priority.

## 11. Your job as Delivery

Clearance Delivery (EDDS: `Stuttgart Delivery` 121.915) gives departures their IFR clearance, a squawk and the start-up, then hands them to Ground. If you don't staff Ground, the simulator runs it (pushback, taxi, hand-off to Tower).

1. **Clearance request**: about 10 minutes before off-block (TOBT) the crew calls: `Stuttgart Delivery, Eurowings 51WM, A319, stand 45, information R, request clearance to Berlin`. Crews of datalink-equipped aircraft (about 4 in 10, airline flights only) request it silently: the list shows `DCL` in the REQ column.
2. **IFR clearance**: clearance limit (the destination), SID, initial climb, squawk: `cleared to Berlin, OKIBA4B departure, flight planned route, climb via SID to altitude 5000 feet, squawk 2101`. Pick the SID of the **runway in use** that leads to the **first fix of the flight plan** (the aircraft menu lists it first; flight plans go via the exit fix towards the destination, see [EDDS SIDs](airports/EDDS.md#sids)). If something is missing or wrong, the crew queries it (`confirm OKIBA4H departure, information R says runway 25 in use`). For a DCL request use *Send DCL* in the aircraft menu: no voice, no readback, the crew answers WILCO.
   **Flight plan window (FPL)**: *Flight plan (FPL)* in the aircraft menu (`FPL` with *Real* menus; also from the flight plan menu of the SID / ASSR cells) shows what the airline filed - flight rules, type and wake, aerodromes, TOBT / TSAT / CTOT, the requested flight level (RFL), route, alternate and remarks - and lets you amend RFL, route, alternate and remarks. Below that you **assign** what your clearance will give: the **SID** (of a runway in use for departures; it brings its runway), the **initial climb** (2000-25000 ft; empty: the SID's) and the **squawk** (`NEXT`: the next free code). Assigned values are not said - the lists show them (SID, ASSR), the clearance menu and *Send DCL* use them, and the crew acts only on what you say; after the clearance they are used up. *Now* shows the clearance the crew has, its transponder code, stand and frequency. The departure climbs to the initial climb of its clearance after take-off. Codes in use by another aircraft, 7500 / 7600 / 7700 and similar codes, SIDs of runways not in use and implausible values are refused with a note in the window.
3. **Readback**: listen to it. About 4 % of crews read back a wrong squawk (two digits swapped) or a wrong initial climb (1000 ft or 10 flight levels off; none with *Wrong read-backs* switched off in the settings). Correct it with `negative, squawk 2101` or `negative, climb via SID to altitude 5000 feet`; otherwise say `readback correct`. A wrong readback that you let pass costs 10 points, a caught one gives 5. If you switch on *Crew mistakes on the ground* (start dialog or settings, off by default), crews make mistakes on Ground too: about 4 % read back the wrong holding point (`Taxi to holding point C` when you said B - correct it with `negative, taxi to holding point B` within 40 s, or they taxi there), and with special events now and then a crew turns onto the wrong taxiway, stops there and asks for instructions. With the same option about 6 % leave the hold short of a runway out of their read-back (`..., roger`): ask for it (`read back hold short instructions`) within 40 s, and 3 % read back a wrong frequency: `negative, 118.805` within 20 s - else they are gone for a minute (+5 when you catch either, -10 when not).
4. **CTOT**: flights with an ATFM slot show it in the CTOT column. Keep them on the stand until about CTOT - 10 min (without A-CDM the crew says its CTOT when it asks for pushback, and the *Pushback approved* menu shows from when it fits); one that waits at the holding point anyway blocks the queue - crews behind it ask for another holding point where there is one. Include it in the clearance (`..., CTOT 1435`) or tell the crew separately (`CTOT 1435`). The aircraft must take off between CTOT -5 and +10 minutes; Tower holds it at the holding point until it fits. A missed slot gives a new CTOT 20 to 40 minutes later (8 to 15 minutes if the flight is ready at the holding point) and -10 points.
5. **Start-up**: with A-CDM the crew calls at its TSAT (`ready for start-up, TSAT 1452`): `start-up approved`. Without A-CDM it calls when ready. Start-up needs the clearance first.
6. **Hand-off**: the crew asks for the frequency for pushback: `contact ground 118.605`.

With **combined positions** (Delivery + Ground, Ground + Tower, or all three) you do all the jobs; the aircraft still change frequency as on split positions: Delivery -> Ground (`contact ground`), Ground -> Tower at the holding point (`contact tower`), Tower -> Ground after vacating (`contact ground`; the crew then calls you on Ground for the taxi to the stand). Runway crossings you may clear on either frequency - you are Tower too, so no coordination is needed.

## 12. Your job as Tower

Stuttgart Tower (118.805) owns runway 07/25. When you staff Tower, Ground and Delivery are run by the simulator, Approach (Langen Radar) brings the arrivals onto final.

1. **Departures** reach the holding point with the AI Ground and call: `Stuttgart Tower, Lufthansa 5AB, holding point A, ready for departure`. Give `line up and wait runway 25` (it lines up and waits) or straight away `wind 250 degrees 8 knots, runway 25, cleared for take-off`. Line up behind landing traffic with `behind landing EWG7TK, line up and wait behind`. Cleared for take-off before it has lined up, the aircraft rolls into the take-off without stopping (some crews slow down a little first). A crew with a take-off clearance does not roll while someone is on the runway in front of it. Not every crew is ready when it reaches the holding point (about 6 %, more after a short taxi; light aircraft do their engine run-up there): it says so and calls again when it is - ask `are you ready for immediate departure` before you use a tight gap. Ground run by the simulator hands departures over **silently** (`monitor tower`) while two or more already wait for the runway: they are in your list and wait for your call.
2. **Spacing**: 2 minutes behind a heavy (3 from an intersection), 2 minutes behind a departure on the same SID fix, 1 minute on diverging SIDs - counted from the previous departure being airborne. Taking off earlier counts as a separation loss (-10). The take-off menu shows how long you still have to wait. CTOT flights may only go from CTOT -5 minutes: the take-off menu warns you, but a crew you clear earlier takes off and it counts as a slot violation (-10).
3. **After take-off** the crew asks for a frequency change: `contact radar 125.050` (+10) - at Stuttgart the southern departures (ROTWE, SUL, KUNOD, ABTAL) go to 119.200; the take-off menu offers the right frequency. If it leaves the control zone (4000 ft above the airport) still on your frequency, it costs 5 points.
4. **Arrivals** call on final: `Stuttgart Tower, Eurowings 7TK, ILS approach runway 25` (or LOC / RNP if the ILS is switched off). Clear them in time: `wind 250 degrees 8 knots, runway 25, cleared to land`. Without a landing clearance the crew goes around at 0.5 NM (an incident, -15); `continue approach` tells it the clearance comes later; `go around` sends it around (-5). `vacate via E` asks for a particular exit, `take first left` for the first one on that side, `expedite vacating` for the first one it can make. Now and then (special events) a crew goes around on its own decision - no penalty; it is back on final after about ten minutes.
5. **After landing** the crew reports `runway 25 vacated via E`: `contact ground 118.605` (+10). Until then it waits at the vacate point - and Tower cannot use an exit whose vacate point is occupied. You can also hand it over earlier, right after touchdown (*Contact Ground* in the menu, `GND` in the quick-action bar): it then calls Ground itself once it has vacated.
6. **Runway crossings**: Ground hands aircraft that must cross the runway over at the runway holding point (`holding short runway 25 at W, request crossing`). `cross runway 25` only when nobody is landing or taking off; after crossing the crew reports the runway vacated, then `contact ground`.

The A-SMGCS runway monitoring (RMCA) warns when you give a take-off or landing clearance while the runway is occupied.

## 12a. Your job as Approach / Departure

*Stuttgart only.* As **Langen Radar** (EDDS_APP 125.050, the southern departure sector 119.200 combined) you work the terminal area: arrivals from Center to the final, departures from Tower to Center. Tower, Ground and Delivery are run by the simulator unless you staff them too (then `RADAR` / `GROUND` in the toolbar or **F4** switches the scopes).

**The radar scope** (EuroScope style, north up, about 64 NM across): range rings every 10 NM, a dashed circle for your airspace (30 NM, not the real TMA boundary), the runway and the extended centre line of the landing runway with a tick every mile (long every 5 NM, 18 NM long), the published holdings dashed, navaids (hexagon) and fixes (triangle) with their names. The picture updates once per radar sweep (**4 s**); every target has a history trail of its last 6 positions and a **one-minute speed vector**. Your aircraft (on your frequency) have a square symbol and white tags, the others a diamond and green tags; a crew waiting for your answer flashes yellow (`C/I` = first call not answered yet), an **STCA** conflict flashes red, an emergency is magenta. At the bottom left: a 10 NM scale and the bearing / distance of the mouse from the airport.

**Track states** (as in EuroScope): Center **offers** an arrival before it enters your airspace - its tag flashes with `H/O`. Click the tag (or *Accept hand-off* / `ASSUME` in its menu) to **assume** it; only then Center sends the crew to your frequency. Your tracks are white with a square symbol, the others green with a diamond.

**Tags** come in three sizes like EuroScope's tag families: the full tag for your tracks and those offered to you, a short one (callsign, level, ground speed) for everybody else, and a detailed one with a fourth line (type / wake, squawk, origin or SID, distance on final) for the selected or hovered track. Tags you have not moved place themselves so that they do not cover each other. Handing a track on works like accepting one: *Hand-over to Tower / Langen Radar* (`XFER`) in the menu - the tag shows `>TWR` until the next controller has accepted it, then `TWR`: now send the crew over with `contact ...`.

**Sector lists**: `INBOUND` (arrivals in the air: request or `H/O`, type, wake, origin, runway, level `AFL`, cleared level `CFL`, ground speed, assigned speed, heading or next fix, approach, distance to go, the place in the landing sequence of its runway `SEQ` and the spacing to the arrival ahead on the final `SPC` - `2.7!` below the minimum - frequency) and `OUTBOUND` (departures: destination, SID, levels, requested level `RFL`, ground speed, heading or fix, the next sector with its frequency). Click a row to select the aircraft, double click to centre on it, right click for its menu; drag the title bar to move a list, `_` collapses it.

**Sequencing aid**: every arrival on the final shows the distance to the arrival ahead under its target (NM) - white, **amber** below the spacing of the SOP (Stuttgart 6 NM), **red** below the minimum (3 NM radar, or the wake turbulence minimum behind a heavy). Slow the follower down or take it off the final before it gets red.

**Measuring tool**: double click on the scope (or on an aircraft) and move the mouse: bearing (magnetic) and distance, from an aircraft also the flying time at its ground speed. A second double click pins the end point - on an aircraft the line then follows both targets (e.g. the spacing of two arrivals on final); a third one or **Esc** removes the line. **On a touch screen** (iPad, phone): press and hold an empty place on the scope for half a second, then slide the finger to the end point and lift it; from an aircraft: *Measure from here* (`MEAS`) in its menu, then tap the end point or another aircraft. A tap on an empty place removes the line. The status line at the bottom shows the **wind aloft** at 5000 ft and FL100 - aircraft on a heading drift with it.

**Routes** (EuroScope "show route"): the selected aircraft shows its route as white lines through every fix still ahead - SID, STAR, RNAV transition or direct-to - with the waypoint names (RNAV waypoints such as DS531 appear only there); dashed while it flies a heading. *Show route* / `ROUTE` in its menu keeps the route drawn when another aircraft is selected.

**Menus** (*Settings -> Aircraft menus*): **Simple** - each entry is the phrase that is said (`Descend flight level 80`, `Turn left heading 250`); **Real** - short like EuroScope, at every position (`PUSH`, `TAXI`, `LUAW 25`, `T/O 25`, `LAND 25`, `GND 118.605`); on the radar: `HDG` > `L` > `L250`, `ALT` > `-FL080` / `+FL140` / `-A5000` (+ climb, - descend, = maintain), `SPD` > `-200`, `DCT` > `LBU`, `TRANS` > `LBU25 ILS25`, `APP` > `ILS25`, `TWR 118.805`, `BAD 131.300`. Either way the full phrase goes on the radio.

**The tag** (EuroScope style), each item clickable:

```
EWG7AB C/I        callsign (click: aircraft menu), C/I or * = request
128↓100           level (hundreds of feet), trend, cleared level (click: level menu)
280 TEKSI I25     ground speed or assigned speed S220 (speed menu), heading H250 / next fix / HLD LBU (heading or direct menu), approach clearance I25 (approach menu)
A320/M LTAI 7.4NM selected or hovered: type / wake, origin (departures: SID), distance on final
```

**Arrivals** (see [simulation](simulation.md#approach--departure-radar)):

1. Center offers them before their entry fix (tag flashing `H/O`): click the tag to assume. They then call (LBU from the north, TEKSI east, REUTL south, BADSO west), descending to FL100 (TEKSI FL110): `Langen Radar, Eurowings 7AB, flight level 128, descending flight level 100, information R`. Answer: `Eurowings 7AB, Langen Radar, identified, descend altitude 5000 feet, QNH 1013`.
2. Without vectors they fly the STAR to their IAF (LBU or STG) and hold there. `cleared ILS approach runway 25` without a heading (or `via LBU 25 transition`) sends them along the RNAV transition: downwind, base and final - on the downwind you usually shorten it with vectors. Vector them onto a downwind and base (`turn left heading 070`), descend them (not below the MVA: 4000 ft, FL70 over the Black Forest), slow them down (`reduce speed 180 knots`) and space them: the SOP asks for **6 NM** at touchdown (12 NM in low visibility), wake turbulence more behind a heavy.
3. Give an intercept heading of about 30° with the approach clearance: `turn right heading 220, cleared ILS approach runway 25` (the menu's *Approach* and *Heading* offer it). Intercept at or below the glide path (5000 ft at 11 NM for runway 25) - established too high, the crew asks for new vectors. `cleared ILS approach runway 25` without a heading: the crew flies to the final on its own (an intercept point 11 NM out).
4. Hand them to Tower by 6 NM: `contact Stuttgart Tower 118.805` (+10). At 5 NM the crew asks for it; at 2.5 NM it changes over on its own (-5).
5. Go-arounds come back to you climbing to 5000 ft on the runway heading - vector them around for another approach.

**Departures**: they call after take-off (`Langen Radar, Eurowings 4AB, KUNOD2B departure, passing 2800 feet, climbing 5000 feet`) and fly direct to their SID exit fix. `identified, climb flight level 140`, keep them clear of the arrivals, then hand them to Center before 30 NM: `contact Langen Radar 131.300` (sector BAD) or `125.200` (sector DKB: DKB, GEBNO, OKIBA) - the menu offers the right one with its release level (+10; leaving your airspace on your frequency -5).

**Alerts**: STCA (less than 3 NM and 1000 ft, or closing to it within a minute): -25 for a real loss of separation. MSAW (cleared and descending below the MVA): -15.

Not modelled yet on the radar: wind on the final approach, altitude and speed constraints on the procedures. See [roadmap](roadmap.md#road-to-20).

## 12b. VFR flights

At Stuttgart, Sylt and Jackson Hole, with the option **VFR flights** on (*Normal* by default; *Few* or *Many* in the start dialog and the settings; the preset *Sunday at the airfield* brings many of them), light aircraft (Cessna 172, Piper Archer, Diamond DA40, Cirrus SR22) fly by sight between 07:00 and 20:00 local time. As **Tower** you work them; as Ground you taxi them between the general aviation apron (Stuttgart **GA2**, Sylt **Apron 4**, Jackson Hole **the FBO**: `taxi to apron GA2 via N`, `taxi to apron 4`) and the runway - at Sylt, the only position, you are Tower and Ground in one. The lists show their apron (`GA2`) instead of the internal position, their tags `VFR` while they fly in the circuit. The *VFR* tutorial walks you through it.

1. **Arrivals** call outside the control zone: `Stuttgart Tower, DEABC, Cessna 172, VFR from Schwaebisch Hall, 3 minutes before SIERRA, 2500 feet, information Q, request to enter control zone for landing`. Clear them in: `DEABC enter control zone via sierra, not above 3000 feet, report sierra` - without it they orbit before the point. At the point (`DEABC, SIERRA`) tell them how to join: `join left downwind runway 25, report downwind` (or `join base`, `make straight-in runway 25`). Jackson Hole (FAA): no entry clearance - `enter left downwind runway 19`.
2. **In the circuit** every flight reports on the downwind with its intention: `DEABC, downwind runway 25, for full stop landing` / `..., for touch and go` (now and then `for stop and go` or `for low approach`). Clear it to land (`runway 25, cleared to land`) or for what it wants (`cleared touch and go runway 25`, `cleared stop and go`, `cleared low approach`, `cleared for the option`: +3 each). Space it with the IFR arrivals: `extend downwind` (the crew asks for base 2 NM beyond the threshold), `turn base now`, `number 2, follow the A320 on final`, `make one orbit right`. Without a clearance it goes around into the circuit. `make two more circuits` keeps it in the circuit, `this will be your last circuit` (or `make full stop`) ends the training with a full stop.
   **Traffic information** keeps the light aircraft clear of the others: `DEABC traffic 2 o'clock, 3 miles, Airbus A320 on final runway 25, 2000 feet` - the crew answers `traffic in sight` or `looking out` (and reports it in sight later; `negative contact` if nothing fits); +2 per pair of aircraft within 5 NM and 1500 ft. A light aircraft that lands or takes off less than 2 minutes behind an airliner on the same runway needs `caution wake turbulence, departing A330` (+2; a missing one is a warning and a tip in the debriefing).
3. **Departures and circuit flights** call ready at the holding point: `..., ready for departure, via WHISKEY` / `..., for circuits`. Take-off as usual. A departure flies to its exit point and asks there for the frequency change: `squawk VFR, frequency change approved` (+5; without it, it leaves on your frequency: -5). `leave control zone via lima` changes the exit point.
4. **After landing**: `runway 25 vacated via E` - `contact ground`.
5. **Sylt** (you are Tower and Ground): the ways in and out change with the runway - with 14 in via NOVEMBER or HOTEL, WHISKEY, out via LIMA or SIERRA 2, SIERRA 1; with 32 in via LIMA, SIERRA 1, SIERRA 2 or ECHO, out via NOVEMBER or WHISKEY, HOTEL. On a two-point route name both points in the order they are flown (`enter control zone via hotel, whiskey, not above 2000 feet, report whiskey`; `leave control zone via whiskey, hotel`). Circuits north-east of the runway at 1000 ft; from WHISKEY and NOVEMBER a straight-in 14 over the sea (`make straight-in runway 14`) keeps them off the town. Departures 32 keep the runway heading to the coast before they turn. After landing: `taxi to apron 4` (crossing runway 14/32 or 06/24 on the way).
6. **Zone crossings** fly through the zone without landing: `Stuttgart Tower, DEABC, Cessna 172, VFR from Schwaebisch Hall to Lahr, 3 minutes before SIERRA, 2800 feet, information Q, request to cross control zone from SIERRA to WHISKEY` (the request shows as `XING`). Clear the route and, if you like, an altitude: `DEABC cleared to cross control zone from sierra to whiskey, overhead, not above 2500 feet, report overhead` (Sylt: `via hotel whiskey and lima`; Jackson Hole: `transition approved`). It flies overhead the aerodrome above the circuit (Stuttgart 2800 ft, Sylt 1500 ft, Jackson Hole 8000 ft) - give the circuit traffic information about it - and asks for the frequency change at its exit point like a departure.
7. **Special VFR**: when the METAR is below the VFR minima of the zone (visibility below 5000 m or a ceiling below 1500 ft; FAA 3 SM and 1000 ft) but not below 1500 m and 600 ft (FAA 1 SM), VFR flights may fly only with special VFR - fewer of them come, departures and arrivals only. They ask for it (`..., request special VFR to enter control zone for landing`, `..., ready for departure, via WHISKEY, request special VFR`), and you give it with the clearance: `DEABC enter control zone via sierra, special VFR`, `DEFGH special VFR approved, runway 25 cleared for take-off` (FAA `..., maintain special VFR conditions`). **One at a time**: the next one only once the last has landed or left the zone (else a warning and -15). They fly 200 ft below the clouds. The scenario option *Low cloud* (`L`) gives such weather for the whole session; in fog no VFR flight comes at all.

The aircraft menu has the VFR instructions (Enter control zone via, Join, Report, Extend downwind, Turn base now, Number 2 follow, Cleared touch and go / to land, Other clearance - stop-and-go, low approach, the option -, Circuits - make 1/2/3 more circuits, full stop, last circuit -, Orbit, Leave control zone via, Frequency change approved; for a zone crossing Cross control zone - per exit point, with or without *report overhead* - or, FAA, Transition approved; below the VFR minima the clearances carry *special VFR*, and a departure has *Special VFR approved*), and, as Tower, for an aircraft in the air or on its way to the runway *Traffic information* (the aircraft within 5 NM and 1500 ft, nearest first, with the phrase ready) and, for a light aircraft behind a heavier one, *Caution wake turbulence*; the scope shows the reporting points and the circuit. The phrases: [Phraseology - VFR flights](phraseology.md#vfr-flights-tower).

## 13. Score

| Event                                                       | Points |
| ----------------------------------------------------------- | -----: |
| Departure handed over to Tower                              |    +10 |
| Arrival parked on a stand                                   |    +10 |
| IFR clearance delivered (departure handed from Delivery to Ground) |    +10 |
| Tow brought to its stand                                    |     +5 |
| Tower: departure handed to Radar after take-off             |    +10 |
| Tower: arrival handed to Ground after vacating              |    +10 |
| Tower: departure left the control zone on your frequency (also a VFR flight without "frequency change approved") |     -5 |
| Tower: VFR flight released at the edge of the control zone (`frequency change approved`) |     +5 |
| Tower: touch-and-go, stop-and-go or low approach in the circuit on your frequency |     +3 |
| Traffic information about traffic within 5 NM and 1500 ft (once per pair) |     +2 |
| Tower: wake turbulence caution to a light aircraft behind a heavier one (2 minutes, same runway) |     +2 |
| Tower: take-off with too little departure spacing           |    -10 |
| Tower: go-around you instructed                             |     -5 |
| Tower: special VFR clearance while another special VFR flight is in the control zone |    -15 |
| Approach: arrival handed to Tower on final                  |    +10 |
| Departure: departure handed to Center                       |    +10 |
| Approach / Departure: hand-off the crew had to make itself (Tower at 2.5 NM, Center at the airspace boundary) |     -5 |
| Approach / Departure: loss of radar separation (STCA, 3 NM / 1000 ft) |    -25 |
| Approach: aircraft cleared below the minimum vectoring altitude (MSAW) |    -15 |
| Per minute Approach holds all arrivals / Ground holds all departures for you (`COORD`) | -2 |
| Wrong readback caught and corrected                         |     +5 |
| Wrong readback not caught                                   |    -10 |
| CTOT missed or violated (no take-off inside -5 / +10 minutes; EDCT: 5 minutes either side) |    -10 |
| Night rules: departure ready in time that missed the curfew  |    -10 |
| Medical emergency on a stand within 6 minutes of the call   |    +15 |
| "Say again" (pilot did not understand)                      |     -2 |
| Crew left your frequency with an old ATIS letter            |     -3 |
| Slow answer: per 15 s of waiting beyond the first 30 s      |     -1 |
| Go-around caused by an occupied runway (or, as Tower, a missing landing clearance) |    -15 |
| Runway incursion                                            |    -50 |
| Collision                                                   |   -100 |

### Debriefing

`DISCONNECT` opens the debriefing of your session before you leave:

- your positions, the time worked, the score, departures airborne, requests answered, the **average answer time** and the five longest waits,
- **What went well**: everything that earned points (count and points), largest first,
- **What cost points**: everything that lost points, largest loss first,
- the **incidents** (collisions, incursions, go-arounds) and the last system **warnings** (RMCA/CATC alerts, missed CTOTs, separation, missed hand-offs) with the time since the session start,
- **For the next session**: advice for what cost the most (for example answering sooner with `standby` or queue numbers, waiting for the departure spacing, clearing arrivals to land in time).

*Continue session* goes back to work (the simulation resumes), *End session* returns to the Connect dialog.

## 14. Tips

- Use **Tab** to work through requests in order. Then you only need to type the instruction, without the callsign.
- Hover over destinations in the **Taxi to** menu to compare routes before you send one. The suggestions (also those of the quick-action bar in mobile mode) follow the airport's **standard taxi flows** (at EDDS: N eastbound, S westbound), see the [airport page](airports/EDDS.md#standard-taxi-flows) and the airport briefing.
- Plan **pushback direction** with the departure runway in mind. For runway 25 the holding point A is at the east end, so departures from the terminal usually push facing **east** and taxi via L2 or H onto S (the standard flow for 25). If you don't specify, the pilot picks the direction with the shortest taxi.
- Use **`standby`** if you can't answer right away. The pilot then waits two minutes before calling again, instead of reminding you every minute (*Pilot reminders* in the settings makes the crews more patient or more impatient).
- If two aircraft meet **head-on** on a taxiway, neither can pass. Crews who see the other aircraft in time stop short of the junction between them and ask (`opposite traffic on taxiway N ... holding short of G`): *Resolve conflict* then offers a turn-off at that junction. Prevent it by holding one at an intersection; the orange CATC warning in the preview tells you before you transmit. If it happens anyway, use *Resolve conflict*: turn one off via a junction, or - last resort - a tug (5 to 10 minutes).
- Run at **2x or 4x** during quiet phases and pause (**Space**) when it gets busy.
