[Documentation](README.md) › Contributing

# Contributing

## Workflow

1. Create a branch from `main`. While you work on the simulator, set `"active": true` in `public/maintenance.json` on `main` (the start screen shows *Maintenance ongoing* with a spinning circle in its top right corner; the file is read at runtime, `src/ui/maintenance.ts`) and back to `false` when your work is published.
2. Make your change. Keep the simulation core (`src/core`) free of DOM access.
3. **Update the documentation** (see below) and add an entry under `## [Unreleased]` in `CHANGELOG.md`.
4. Run the checks:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```
   Every test has a 30 s time limit (`testTimeout` in `vite.config.ts`; the simulation tests run up to three times slower on the GitHub runners, and the Pages deployment runs `npm test` too). A test that needs longer gives its own limit.
5. Open a pull request. CI runs the same checks.

## Documentation rules

The documentation is part of the product and must always describe the current state:

| If you change ...                                    | update ...                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------- |
| the parser, commands, read-backs or pilot calls      | `docs/phraseology.md`, the help dialog in `src/ui/dialogs.ts` |
| UI elements, keyboard shortcuts, colours, lists, tags | `docs/user-guide.md`, the help dialog                        |
| AI behaviour, timings, traffic, score                | `docs/simulation.md` (numbers must match the code)            |
| scenario codes, presets, scheduled events            | `docs/scenarios.md`                                           |
| tutorial lessons (`src/core/tutorial.ts`)            | `docs/tutorials.md`; keep `tests/tutorial.test.ts` passing    |
| module structure, data flow                          | `docs/architecture.md`                                        |
| the airport data format                              | `docs/airport-data.md`                                        |
| an airport's layout                                  | `docs/airports/<ICAO>.md`                                     |
| features, status                                     | `README.md`, `docs/roadmap.md`                                |
| anything that changes simulation behaviour or speed  | run `npm run benchmark` before a release, add the results to `docs/benchmarks.md` |
| anything                                             | `CHANGELOG.md`                                                |

All code, comments, UI text and documentation are written in **English**.

## Code style

- TypeScript strict mode; avoid `any` and non-null assertions where a check is cheap.
- Small, focused modules; comments explain *why*, not *what*.
- Units: metres, seconds, m/s internally; knots and feet only at the edges (data tables, display). Use the constants in `core/geo.ts`.
- Headings in degrees true (0 = north, clockwise).
- Use the seeded RNG (`sim.rng`), never `Math.random()`, inside the simulation, so scenarios stay reproducible.

## Tests

- Unit tests for pure logic (parser, routing, geometry).
- Scenario tests drive the `Simulation` directly with `sim.transmit(...)` and `sim.tick(...)` (see `tests/simulation.test.ts`). Use `generateTraffic: false` and spawn aircraft with `sim.traffic.spawnDeparture/spawnArrival` for deterministic setups.
- New airports need a data-consistency test (every stand reaches every departure holding point, exits exist).
- `npm run soak` (also in CI) runs one hour of traffic at every airport, every runway direction, with Ground alone and with all positions (with a terminal airspace also Approach alone and Delivery to Approach), 3 seeds each, answered by the scripted controllers in `tests/bot.ts` and `tests/radarBot.ts`. It fails on a collision, an aircraft stuck for 20 minutes or one taxiing into a blocked stretch of taxiway (special event), and prints where and why, with the taxiway blocks and bird strikes of each session (`SOAK_AIRPORT=EDDK npm run soak` for one airport, `SOAK_SEEDS=6` for more sessions, `SOAK_EVENT_LEVEL=4` for special events *often*, `SOAK_VFR=many` (or `few`) for the amount of VFR flights, `SOAK_RUNWAY=31R+24` for one runway set, `SOAK_POSITIONS=GND+TWR` for one set of positions, `SOAK_FIRST_SEED=9` to start at another seed - several processes can share the seeds of a long run). The sessions run with crew mistakes, radio mishaps and VFR flights on (Stuttgart, Sylt, Jackson Hole: the scripted Tower clears the VFR flights in, sequences the circuit as the simulator's Tower does (`extend downwind` while turning base would bring a flight too close to other traffic or a departure has been waiting at the holding point for 90 s, `turn base now` once it would not, an orbit at the end of the extended downwind), gives touch-and-goes and landings on the downwind (or on base after an extension), releases them at the edge of the zone and taxies them only to the GA positions; as Ground it holds a departure, like the AI Ground, while an aircraft landing or less than 4 minutes out could vacate along its way the other way, lets a crew leave a taxi-out position only while nothing taxis close by, and waits for an aircraft being towed back onto its stand without a time limit; a runway crossing waits (at most 4 minutes) while the way on meets traffic coming the other way - also further on, where two crossings lead towards each other on a single taxiway (Sylt D): the one that asked first crosses first; a VFR arrival still outside the zone after 45 minutes counts as stuck): the scripted controllers correct wrong squawks and initial climbs, answer wind checks, give a crew the frequency it lost, answer blocked transmissions, repeat an instruction a crew asks for again, approve a tow back after an engine start problem, give a crew stopped short of a blocked taxiway a new route (with `turn around` when there is none ahead), send a departure returning to a stand (medical emergency) to a stand after a wrong turn, and give no take-off clearance while the runway is inspected after a bird strike or an emergency is within 8 NM (a wrong holding point is left uncorrected - the crew taxis there). A new airport is part of it automatically.

## Handbook

`docs/handbook/ultimate-atc-handbook.pdf` is built from the Markdown documentation; rebuild it when the player documentation or the UI changes noticeably (at least before a release):

1. Screenshots: start the app (`npm run dev`) and run `node scripts/handbook-shots.mjs [--url http://localhost:5173/]`. It drives the app with Playwright and writes `docs/images/handbook/*.jpg` and `shots.json` (the screen regions numbered in the user guide figure).
2. Book: `npm run handbook`. `scripts/handbook.mjs` renders the chapters (list `chapters` in the script) with `marked` into one HTML page in the colours and font of the app and prints it to PDF with Playwright. Breadcrumbs and local tables of contents are removed, links between pages become links inside the book, links to pages the book leaves out (developer documentation, sections such as *Tests*) go to GitHub.

Playwright is not a dependency of the project: set `PLAYWRIGHT` to its module and `CHROMIUM` to a browser executable if needed, for example `PLAYWRIGHT=/path/to/playwright/index.mjs CHROMIUM=/path/to/chrome npm run handbook`. A new player page belongs in `chapters`; a new screenshot in both scripts.
