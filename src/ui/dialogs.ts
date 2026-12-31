import { perform, type SavedSession } from '../core/session';
import { vfrDataOf } from '../core/vfr';
import { APP_VERSION } from '../version';
import { deleteSession, downloadSession, formatDuration, listSessions, loadStats, readSessionFile } from './sessionStore';
import type { AirportData, StationType } from '../core/airport/types';
import { allowedApproachModes, roleOf, rolesAllowed, runwayEndsOf, runwaySetOf, sameRoles, usableAlone, usRunway, type ParallelUse } from '../core/runways';
import { segmented, stepper } from './pickers';
import type { ParallelApproachMode } from '../core/airport/types';
import { altimeterOf, formatMetar, qnhFromAltimeter } from '../core/met';
import { describeScenario, parseScenarioCode, type Scenario } from '../core/scenario';
import { closureProblems } from '../core/airport/validate';
import { DENSITIES, EVENT_LEVELS, densityIndex, type VfrAmount } from '../core/levels';
import { vfrPicker } from './vfrPicker';
import { levelSlider } from './levelSlider';
import { TUTORIAL_AIRPORT, TUTORIALS, type TutorialId } from '../core/tutorial';
import { HANDOVER_S, type Density, type Simulation } from '../core/simulation';
import { regionOf } from '../data/regions';
import { airportPicker, runwayList, trafficBars } from './airportPicker';
import { h } from './dom';
import { showMaintenance } from './maintenance';
import { renderBriefing } from './briefing';
import { showScenarioBuilder } from './scenarioBuilder';
import type { Settings } from './settings';

export const REPO_URL = 'https://github.com/linoking09/ultimate-atc';

const POSITIONS: { type: StationType; label: string; available: boolean }[] = [
  { type: 'DEL', label: 'Delivery', available: true },
  { type: 'GND', label: 'Ground', available: true },
  { type: 'TWR', label: 'Tower', available: true },
  // Prototype: at airports with terminal airspace data (Stuttgart).
  { type: 'APP', label: 'Approach / Departure', available: true },
  { type: 'CTR', label: 'Radar / Center', available: false },
];

export interface LoginResult {
  airport: AirportData;
  position: StationType;
  /** All staffed positions (combined positions). */
  positions: StationType[];
  density: Density;
  /** Random special events, step 0-4 (never ... often). */
  eventLevel: number;
  /** Crew mistakes on the ground (only when chosen; not in tutorials, a saved session keeps its own). */
  crewMistakes?: boolean;
  /** Radio mishaps: blocked transmissions, crews asking for a long instruction again (only when chosen, not in tutorials). */
  radioMishaps?: boolean;
  /** Traffic by time of day (the airport's daily profile; a scenario code brings its own, not in tutorials). */
  dailyTraffic?: boolean;
  /** VFR flights (at airports with VFR data; a scenario code brings its own, not in tutorials) and how many. */
  vfrTraffic?: boolean;
  vfrAmount?: VfrAmount;
  /** An empty airport, or taking over traffic in progress. */
  start: 'empty' | 'handover';
  seed?: number;
  /** Training scenario from a scenario code (overrides density and events). */
  scenario?: Scenario;
  /** Guided tutorial (sets position and traffic itself). */
  tutorial?: TutorialId;
  /** A saved session to continue (everything else comes from it). */
  saved?: SavedSession;
}

/** EuroScope-like "connect" dialog: pick airport, position and traffic. The runway follows the wind (ATIS). */
export function showLogin(airports: AirportData[], settings: Settings, initialScenario?: string): Promise<LoginResult> {
  return new Promise((resolve) => {
    // The airport: from a shared scenario link, else the last one used.
    const shared = initialScenario ? parseScenarioCode(initialScenario) : undefined;
    let selected = shared && !('error' in shared) && airports.some((a) => a.icao === shared.airport) ? shared.airport : airports.some((a) => a.icao === settings.airport) ? settings.airport : airports[0].icao;
    // The airport field opens the airport menu to the right of the dialog (continent, country, FIR, airport).
    const airportBtn = h('button.airport-field', { type: 'button', title: 'Choose the airport: continent, country and FIR, airport', 'aria-haspopup': 'true' });
    const renderAirportField = () => {
      const ap = airport();
      const r = regionOf(ap.fir);
      airportBtn.replaceChildren(
        h('span.pi-text', {}, h('span.pi-label', { text: `${ap.icao} - ${ap.name}` }), h('span.pi-detail', { text: `${r ? `${r.country.name}, ${r.fir.name} (${r.fir.icao})` : ap.country} - RWY ${runwayList(ap)}` })),
        trafficBars(ap),
        h('span.pi-arrow', { text: '▸' }),
      );
    };
    const picker = airportPicker(
      airports,
      (icao) => {
        selected = icao;
        closePicker();
        renderAirportField();
        update();
      },
      () => [form],
    );
    const closePicker = () => {
      picker.close();
      airportBtn.classList.remove('open');
      airportBtn.focus();
    };
    airportBtn.addEventListener('click', () => {
      if (picker.isOpen()) closePicker();
      else {
        airportBtn.classList.add('open');
        picker.open(selected);
      }
    });

    // Several positions can be staffed together (combined positions, e.g. Delivery + Ground).
    const positions = new Set<StationType>((settings.positions?.length ? (settings.positions as StationType[]) : [settings.position as StationType]).filter((t) => POSITIONS.some((p) => p.type === t && p.available)));
    if (!positions.size) positions.add('GND');
    const posButtons = POSITIONS.map((p) => {
      const b = h(`button.pos-${p.type}`, {
        type: 'button',
        text: p.label,
        disabled: !p.available,
        title: !p.available ? 'Planned for a later version' : 'Click to staff this position; select several for combined positions',
      });
      b.addEventListener('click', () => {
        if (positions.has(p.type) && positions.size > 1) positions.delete(p.type);
        else positions.add(p.type);
        posButtons.forEach((x, i) => x.classList.toggle('active', positions.has(POSITIONS[i].type)));
        update();
      });
      if (positions.has(p.type)) b.classList.add('active');
      return b;
    });
    /** Staffed positions in their natural order; the primary one is the highest (Ground before Delivery). */
    const selectedPositions = (): StationType[] => POSITIONS.filter((p) => positions.has(p.type)).map((p) => p.type);

    let density: Density = settings.density;
    let eventLevel = settings.eventLevel;
    const densitySlider = levelSlider(DENSITIES.map((d) => d.label), densityIndex(density), (i) => (density = DENSITIES[i].value));
    const eventsSlider = levelSlider(EVENT_LEVELS.map((e) => e.label), eventLevel, (i) => (eventLevel = i));
    const mistakesBox = h('input', { type: 'checkbox' });
    mistakesBox.checked = settings.crewMistakes;
    const mishapsBox = h('input', { type: 'checkbox' });
    mishapsBox.checked = settings.radioMishaps;
    const dailyBox = h('input', { type: 'checkbox' });
    dailyBox.checked = settings.dailyTraffic;
    let vfrOn = settings.vfrTraffic;
    let vfrAmount = settings.vfrAmount;
    const vfrChoicePicker = vfrPicker(vfrOn, vfrAmount, (on, amount) => ((vfrOn = on), (vfrAmount = amount)));
    // Start: an empty airport, or traffic in progress taken over from the controller before you.
    let start = settings.start;
    const startButtons = (
      [
        ['empty', 'Empty airport', 'Departures on their stands, the first arrivals on approach - the traffic builds up (from Medium to heavy on it is busy from the start)'],
        ['handover', 'Take over', `Take over from the controller before you: the simulator works the airport for ${HANDOVER_S / 60} minutes first, so aircraft are already taxiing, holding, landing and pushing back`],
      ] as const
    ).map(([value, text, title]) => {
      const b = h('button', { type: 'button', text, title });
      b.classList.toggle('active', start === value);
      b.addEventListener('click', () => {
        start = value;
        startButtons.forEach((x) => x.classList.toggle('active', x === b));
      });
      return b;
    });
    const seedInput = h('input', { type: 'text', placeholder: 'random', spellcheck: 'false', autocomplete: 'off', value: initialScenario ?? '' });
    const builderBtn = h('button', { type: 'button', text: 'Scenario builder...', title: 'Choose what to train and get a scenario code' });
    const scenarioInfo = h('div.sub.scenario-info');
    const callsign = h('span');
    const combined = h('div.combined');
    const notice = h('div.notice');

    const airport = () => airports.find((a) => a.icao === selected)!;
    /** The seed field takes a plain number (seed) or a scenario code. */
    const readSeedField = (): { seed?: number; scenario?: Scenario; error?: string } => {
      const v = seedInput.value.trim();
      if (!v) return {};
      if (/^\d+$/.test(v)) return { seed: Number(v) };
      const sc = parseScenarioCode(v);
      if ('error' in sc) return { error: sc.error };
      if (sc.airport !== airport().icao) return { error: `This scenario is for ${sc.airport}` };
      if (sc.closedTaxiways?.length) {
        const problems = closureProblems(airport(), sc.closedTaxiways);
        if (problems.length) return { error: `Taxiway closure not possible: ${problems[0]}` };
      }
      return { seed: sc.seed, scenario: sc };
    };
    const updateScenario = () => {
      const r = readSeedField();
      densitySlider.input.disabled = eventsSlider.input.disabled = !!r.scenario;
      // A scenario code brings its own density and events: show them.
      densitySlider.set(densityIndex(r.scenario?.density ?? density));
      eventsSlider.set(r.scenario?.eventLevel ?? eventLevel);
      scenarioInfo.textContent = r.error
        ? r.error
        : r.scenario
          ? `Scenario: ${describeScenario(r.scenario)}`
          : 'A number (seed) repeats the same traffic; a scenario code also sets runway, traffic, events, start time, night rules, traffic by time of day, closed taxiways, de-icing and fog.';
      scenarioInfo.style.color = r.error ? 'var(--danger)' : '';
      connect.disabled = !!r.error;
    };
    seedInput.addEventListener('input', updateScenario);
    builderBtn.addEventListener('click', async () => {
      const code = await showScenarioBuilder(airport(), seedInput.value.trim() || undefined);
      if (code) {
        seedInput.value = code;
        updateScenario();
      }
    });
    const update = () => {
      const ap = airport();
      // Only the positions this airport has (Memmingen: no Delivery; Sylt: Tower only).
      POSITIONS.forEach((p, i) => {
        const radarMissing = p.type === 'APP' && !ap.airspace;
        const has = p.available && ap.stations.some((st) => st.type === p.type) && !radarMissing;
        posButtons[i].disabled = !has;
        posButtons[i].title = !p.available
          ? 'Planned for a later version'
          : has
            ? p.type === 'APP'
              ? 'Approach / Departure: the radar scope - vectors, levels, ILS clearances, hand-offs to Tower and Center'
              : 'Click to staff this position; select several for combined positions'
            : radarMissing
              ? `Approach / Departure: so far only at airports with terminal airspace data (Stuttgart)`
              : `${ap.name} has no ${p.label} position - it is covered by the next position up`;
        if (!has) positions.delete(p.type);
      });
      if (!positions.size) positions.add(POSITIONS.find((p) => p.available && ap.stations.some((st) => st.type === p.type))?.type ?? 'TWR');
      posButtons.forEach((x, i) => x.classList.toggle('active', positions.has(POSITIONS[i].type)));
      // The tutorials are written for Stuttgart.
      for (const b of tutorialButtons) {
        b.disabled = ap.icao !== TUTORIAL_AIRPORT;
        b.title = b.disabled ? `The tutorials take place at ${TUTORIAL_AIRPORT}` : b.dataset.summary ?? '';
      }
      updateScenario();
      const sts = selectedPositions()
        .map((t) => ap.stations.find((s) => s.type === t))
        .filter((s) => !!s);
      callsign.textContent = sts.length ? sts.map((st) => `${st!.callsign} ${st!.frequency} "${st!.name}"`).join(' + ') : '-';
      const many = selectedPositions().length > 1;
      combined.classList.toggle('on', many);
      combined.textContent = many ? 'Combined Position' : 'Single Position';
      notice.textContent = ap.dataNotice;
    };

    const connect = h('button.primary', { type: 'submit', text: 'Connect' });
    // Tutorials: a guided first session for each position (fixed traffic, step by step).
    const tutorialButtons = TUTORIALS.map((t) => {
      const b = h(`button.pos-${t.position}`, { type: 'button', text: t.title, title: t.summary });
      b.dataset.summary = t.summary;
      b.addEventListener('click', () => {
        const ap = airports.find((x) => x.icao === TUTORIAL_AIRPORT) ?? airport();
        overlay.remove();
        resolve({ airport: ap, position: t.position, positions: [t.position], density: 'light', eventLevel: 0, start: 'empty', tutorial: t.id });
      });
      return b;
    });
    // Saved sessions: continue one stored in this browser, or one from a downloaded file.
    const resolveSaved = (s: SavedSession) => {
      const ap = airports.find((x) => x.icao === s.airport);
      if (!ap) return `Unknown airport ${s.airport}.`;
      overlay.remove();
      resolve({ airport: ap, position: s.config.position, positions: s.config.positions ?? [s.config.position], density: s.config.density, eventLevel: s.config.eventLevel ?? 0, start: s.config.start ?? 'empty', saved: s });
      return undefined;
    };
    const savedBtn = h('button', { type: 'button' });
    const updateSavedBtn = () => {
      const n = listSessions().length;
      savedBtn.textContent = `Saved sessions (${n})`;
      savedBtn.disabled = !n;
    };
    updateSavedBtn();
    savedBtn.addEventListener('click', () => showSavedSessions(resolveSaved, updateSavedBtn));
    const fileInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
    const fileBtn = h('button', { type: 'button', text: 'Load file...', title: 'Continue a session you downloaded (SAVE > Download)' });
    const fileError = h('div.sub.error');
    fileBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        const err = resolveSaved(await readSessionFile(file));
        if (err) fileError.textContent = err;
      } catch (e) {
        fileError.textContent = (e as Error).message;
      }
      fileInput.value = '';
    });
    const totals = loadStats();
    const statsLine = totals.controlSeconds >= 60 ? `Your time on position: ${formatDuration(totals.controlSeconds)} in ${totals.sessions} session${totals.sessions === 1 ? '' : 's'} (${formatDuration(totals.simulatedSeconds)} of traffic).` : '';
    const form = h(
      'form.dialog',
      {},
      h('div.dtitle', {}, h('span', { text: 'Connect' })),
      h(
        'div.dbody',
        {},
        h('h1', {}, 'ULTIMATE ATC', h('span.version', { text: `v${APP_VERSION}` })),
        h('div.sub', { text: 'Air traffic control simulator - EuroScope style, ICAO phraseology (FAA at US airports).' }),
        h(
          'div.grid',
          {},
          h('label', { text: 'Airport' }),
          airportBtn,
          h('label', { text: 'Position' }),
          h('div.positions', {}, ...posButtons),
          h('span'),
          combined,
          h('label', { text: 'Callsign' }),
          callsign,
          h('label', { text: 'Traffic' }),
          densitySlider.el,
          h('span'),
          h('label', { title: 'Off unless chosen: the density is that of the busy hours, and the traffic follows the clock at the airport (local time) - the morning wave of departures, the evening wave of arrivals, quiet hours, little or nothing at night (a cargo hub busy at night)' }, dailyBox, ' by time of day (waves, quiet hours, night)'),
          h('label', {
            text: 'VFR flights',
            title: 'Normal unless chosen: light aircraft fly VFR between 07:00 and 20:00 local time at airports with VFR data (Stuttgart, Sylt, Jackson Hole) - arrivals and departures via the reporting points, circuits with touch-and-go, stop-and-go and low approaches, local flights. Few: half as many, Many: twice as many',
          }),
          vfrChoicePicker.el,
          h('label', { text: 'Special events' }),
          eventsSlider.el,
          h('label', { text: 'Crew mistakes' }),
          h('label', { title: 'Off unless chosen: now and then a crew reads back the wrong holding point (correct it within 40 s) or a wrong frequency (20 s), or leaves "hold short of runway" out of its read-back, and with special events a crew takes a wrong turn and reports it' }, mistakesBox, ' wrong or incomplete read-backs, wrong turns on the ground'),
          h('label', { text: 'Radio mishaps' }),
          h('label', { title: 'Off unless chosen: now and then two pilots call at the same moment and block each other (you hear a squeal - answer \"blocked, say again\"), and a crew asks you to say a long instruction again' }, mishapsBox, ' blocked transmissions, crews asking to say it again'),
          h('label', { text: 'Start' }),
          h('div.positions.start', {}, ...startButtons),
          h('label', { text: 'Scenario' }),
          h('div.rangerow', {}, seedInput, builderBtn),
          h('label', { text: 'Tutorial' }),
          h('div.positions', {}, ...tutorialButtons),
          h('label', { text: 'Continue' }),
          h('div.positions', {}, savedBtn, fileBtn, fileInput),
        ),
        fileError,
        h('div.sub', { text: 'New here? A tutorial guides you step by step through a first session as Delivery, Ground, Tower or Approach, or with VFR flights (about 5-15 minutes each).' }),
        scenarioInfo,
        h('div.sub', { text: 'The runway in use is chosen from the wind. You can change it at any time in the ATIS (click ATIS in the toolbar).' }),
        notice,
        statsLine ? h('div.sub', { text: statsLine }) : null,
        h('div.actions', {}, h('a', { href: `${REPO_URL}#readme`, target: '_blank', rel: 'noopener', text: 'Documentation' }), connect),
      ),
    );
    // The dialog and the airport menu next to it, centred together.
    const row = h('div.login-row', {}, form, picker.el);
    const overlay = h('div.overlay', {}, row);
    overlay.addEventListener('click', (e) => {
      if (picker.isOpen() && (e.target === overlay || e.target === row || e.target === picker.el)) closePicker();
    });
    overlay.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && picker.isOpen()) {
        e.preventDefault();
        closePicker();
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = readSeedField();
      if (r.error) return;
      overlay.remove();
      resolve({
        airport: airport(),
        // The primary position is the highest one staffed (Ground before Delivery).
        position: selectedPositions().at(-1)!,
        positions: selectedPositions(),
        density: r.scenario?.density ?? density,
        eventLevel: r.scenario?.eventLevel ?? eventLevel,
        crewMistakes: mistakesBox.checked,
        radioMishaps: mishapsBox.checked,
        dailyTraffic: dailyBox.checked,
        vfrTraffic: vfrOn,
        vfrAmount,
        start,
        seed: r.seed,
        scenario: r.scenario,
      });
    });
    document.body.append(overlay);
    // Work on the simulator in progress: a notice in the top right corner of the start screen.
    showMaintenance(overlay);
    renderAirportField();
    update();
    connect.focus();
  });
}

/** The saved sessions of this browser: continue, download or delete one. */
function showSavedSessions(onLoad: (s: SavedSession) => string | undefined, onChange: () => void): void {
  const body = h('div.saved-list');
  const error = h('div.sub.error');
  const close = h('button', { type: 'button', text: 'Close' });
  const dialog = h('div.dialog.saved-sessions', {}, h('div.dtitle', {}, h('span', { text: 'Saved sessions' })), h('div.dbody', {}, body, error, h('div.actions', {}, close)));
  const overlay = h('div.overlay.saved-overlay', {}, dialog);
  const render = () => {
    const list = listSessions();
    body.replaceChildren(
      ...(list.length
        ? list.map((s) => {
            const load = h('button.primary', { type: 'button', text: 'Continue' });
            const dl = h('button', { type: 'button', text: 'Download', title: 'Save it as a file (to keep it, or to continue on another device)' });
            const del = h('button', { type: 'button', text: '\u00d7', title: 'Delete' });
            load.addEventListener('click', () => {
              const err = onLoad(s);
              if (err) error.textContent = err;
              else overlay.remove();
            });
            dl.addEventListener('click', () => downloadSession(s));
            del.addEventListener('click', () => {
              deleteSession(s.id);
              onChange();
              render();
            });
            const saved = new Date(s.savedAt);
            return h(
              'div.saved-row',
              {},
              h(
                'div.saved-info',
                {},
                h('b', { text: s.name }),
                h('span.dim', { text: `${s.summary.positions} - ${s.summary.utc}Z - score ${s.summary.score} - on position ${formatDuration(s.controlSeconds, true)} - saved ${saved.toLocaleDateString()} ${saved.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` }),
                // Rebuilt by replaying it: a session of another version may come back differently.
                ...(s.appVersion !== APP_VERSION ? [h('span.warn', { text: `Saved by ${s.appVersion ? `version ${s.appVersion}` : 'an earlier version'} - this is ${APP_VERSION}: the traffic may differ when restored`, title: 'A saved session holds its start and your actions; it is rebuilt by replaying them. After an update of the simulation the replay can run differently.' })] : []),
              ),
              load,
              dl,
              del,
            );
          })
        : [h('div.sub', { text: 'No saved sessions in this browser.' })]),
    );
  };
  close.addEventListener('click', () => overlay.remove());
  render();
  document.body.append(overlay);
}

const TOWER_REFERENCE: [string, string][] = [
  ['line up and wait runway 25', 'Departure at (or taxiing to) the holding point: enter the runway and wait. Not a take-off clearance.'],
  ['behind landing EWG7TK, line up and wait behind', 'Conditional line-up: the departure enters the runway once the landing aircraft has passed.'],
  ['wind 250 degrees 8 knots, runway 25, cleared for take-off', 'Take-off clearance (from the holding point or while lining up it rolls into the take-off without stopping). Mind the spacing: 2 min behind a heavy or on the same SID, 1 min on diverging SIDs. CTOT flights not before CTOT -5 min (an earlier take-off is a slot violation). Refused while a thunderstorm is overhead, and for jets in the night curfew.'],
  ['hold position, cancel take-off / stop immediately', 'Cancel a take-off clearance; during the roll below 80 kt the crew stops.'],
  ['say reason', 'After a rejected take-off ("stopping"): the crew tells why it stopped and whether it needs to return to the stand or can depart again (also in the aircraft menu, Tower and Ground).'],
  ['Bird strike (special event)', 'A departure reports it after lift-off ("all engines normal, continuing", or PAN PAN with engine vibrations: it returns on final 8-12 min later - give it priority), an arrival after landing. About 2 min after the report the runway is inspected for 3-5 min (OPS INSPECTION on the runway) once nobody is on it: crews do not line up or take off then, an arrival still on final goes around (no penalty).'],
  ['wind 250 degrees 8 knots, runway 25, cleared to land', 'Landing clearance. Without one the arrival goes around at 0.5 NM.'],
  ['continue approach, expect late landing clearance', 'The landing clearance will come late (runway not free yet). Not a landing clearance: clear it to land before the threshold.'],
  ['continue approach / go around', 'Landing clearance later ("continue" alone works too on final) / the arrival climbs away (costs less than a go-around the crew has to make).'],
  ['maintain 160 knots until 4 miles / reduce to final approach speed', 'Speed control on final to fine-tune the gaps between arrivals. Without it arrivals fly about 180 kt on the intercept and 160 kt until 4 NM, then their final approach speed. "resume normal speed" cancels an instruction.'],
  ['cleared for immediate take-off / cleared for take-off, no delay', 'Brisk line-up and roll without waiting - for tight gaps.'],
  ['line up and wait runway 25, be ready for immediate departure', 'The crew runs its checks on the way: after the take-off clearance it rolls at once. "are you ready for immediate departure" asks first - a crew that is not ready says so and how long it needs.'],
  ['report when ready for departure', 'Some crews reach the holding point before the cabin is ready (more often after a short taxi), light aircraft do their engine run-up there: "negative, cabin not ready yet, we need two more minutes". They do not line up before.'],
  ['take off immediately or vacate runway / or hold short of runway', 'A tight gap: the crew goes at once or clears the runway (stays at the holding point).'],
  ['when airborne contact radar 125.050', 'With the line-up or take-off clearance: the departure changes to Radar by itself (no call to you). "report airborne": "Lufthansa 5AB, airborne".'],
  ['monitor ground 118.605 / monitor tower 118.805 / standby for tower', 'A silent hand-off: the crew listens there without calling and waits for your next instruction. With two departures waiting already, Ground run by the simulator hands the next ones over that way - call them when it is their turn.'],
  ['when vacated contact ground 118.605', 'To an arrival cleared to land or rolling out: it goes to Ground by itself once it is clear of the runway.'],
  ['prepare for possible go-around', 'With "continue approach": the crew is prepared - a go-around costs no more than one you instruct.'],
  ['runway 26L, land after the A320', 'United Kingdom only (Gatwick): by day, with good visibility and a dry runway an arrival may land behind the one still rolling out.'],
  ['wind 260 degrees 18 knots gusting 30', 'The wind on its own: in gusts or a strong crosswind some crews ask for it on final ("wind check").'],
  ['vacate via E', 'The exit the arrival should take after landing (if it can still reach it; not over a closed taxiway). "take first left", "take second right": the exits on that side it can make.'],
  ['expedite vacating / expedite crossing', 'Traffic close behind: firm braking and the first exit it can make / across the runway without delay. "report vacated" for a call when it is clear.'],
  ['backtrack runway 24, line up and wait', 'Backtrack (airports without a taxiway to the runway end, e.g. Memmingen N for 24): the departure taxis along the runway to its end, turns around on it and lines up for the full length. Also "enter runway 24 and backtrack" or with "cleared for take-off". The runway is occupied all that time.'],
  ['backtrack, vacate via N', 'An arrival that has rolled past its exit turns around on the runway and backtracks to it (Memmingen runway 06: N).'],
  ['vacate via F, hold short of S', 'The arrival stops clear of S after vacating, if its exit leaves room for that behind the runway holding point (otherwise: unable).'],
  ['contact radar 125.050 / contact ground 118.605', 'Departures to Radar after take-off (the take-off menu offers the frequency of the SID: at Stuttgart the southern departures go to 119.200), arrivals to Ground once they have vacated.'],
  ['cross runway 25', 'Runway crossing for an aircraft Ground handed over at the runway holding point; it reports the runway vacated.'],
];

const VEHICLE_REFERENCE: [string, string][] = [
  ['Follow-me 1, proceed [to DCEEO] [via N, F]', 'The follow-me drives to the aircraft it was assigned to (it asks: "request proceed to DCEEO at taxiway F"). Vehicles get "proceed", aircraft "taxi".'],
  ['Follow-me 1, report position', 'The driver reports where the car is (also to an aircraft on the ground: "DLH5AB report position").'],
  ['all stations, information B is now current / standby', 'Broadcast (ALL STN in the sidebar): nobody reads it back. "all stations, standby" puts every open request on hold.'],
  ['Follow-me 1, return to base / proceed to base', 'The follow-me drives back to the fire station (it asks when the job is done).'],
  ['Follow-me 1, hold position / continue', 'Stop / drive on. While leading, the aircraft behind it stops too.'],
  ['Tug 5, tow approved [to stand 45] [via M, N]', 'Approve a tow ("proceed" works too). Hold position, continue, hold short, cross runway and give way work as for aircraft.'],
];

const DELIVERY_REFERENCE: [string, string][] = [
  ['cleared to Frankfurt, ETASA4B departure, flight planned route, climb via SID to altitude 5000 feet, squawk 2312', 'IFR clearance: clearance limit (destination), SID of the runway in use, initial climb, squawk. Add "CTOT 1435" if the flight has a slot. The crew reads it back - check the squawk.'],
  ['readback correct', 'Confirm a correct readback.'],
  ['negative, squawk 2312 / negative, climb via SID to altitude 5000 feet', 'Correct a wrong readback: a wrong squawk (or assign a new code), a wrong initial climb.'],
  ['start-up approved', 'Approve engine start; with A-CDM at the TSAT (-5/+5 min), the crew calls when it is due. "start-up at 1435" approves it for that time.'],
  ['expect start-up at 1435 / expect 10 minutes delay due traffic', 'No approval: the crew waits and calls again then.'],
  ['CTOT 1435', 'Tell the crew its calculated take-off time (ATFM slot: take-off from -5 to +10 minutes). US airports: EDCT 1435 (expect departure clearance time: take-off within 5 minutes of it).'],
  ['contact ground 118.605', 'Hand a cleared departure to Ground for pushback.'],
  ['Aircraft menu: Send DCL', 'Datalink clearance (DCL) for crews that requested it by datalink: no voice transmission and no readback.'],
];

const REFERENCE: [string, string][] = [
  ['pushback approved [facing east|west]', 'Approve pushback. Without "facing" the pilot picks the direction towards the runway.'],
  ['push and start approved [facing ...]', 'Pushback and engine start in one go.'],
  ['start-up approved', 'Approve engine start on the stand.'],
  ['cancel pushback / stop pushback / continue pushback', 'Cancel a pushback (a moving aircraft is towed back onto the stand), stop a moving pushback, resume it.'],
  ['tow back onto stand 14 approved', 'Special event: after the pushback an engine will not start ("unable to start engine number 1, ... request tow back onto stand 14", REQ TOW). A tug comes within 2-5 min and tows the aircraft back; the flight gets a new TOBT after maintenance. A start problem the crew can fix ("we need about 5 minutes", status TECH) needs no answer: it calls "engines running, ready for taxi" (a taxi instruction given meanwhile is kept for then).'],
  ['Blocked taxiway (special event)', 'Airport operations close a stretch of taxiway for 15-30 min (drawn in red, hatched). Crews refuse routes through it ("unable, taxiway H closed between N and M"); one already cleared that way stops short of it and asks "request new taxi instructions" - give it a route round it. With no way round ahead an airliner asks for a tug to turn it: a route that needs the turn is then accepted.'],
  ['taxi to N3 (München apron entries N1-N4, S1-S8)', 'To the holding position line at the apron entry; there the crew asks for further taxi. Also in the taxi menu under Apron entry.'],
  ['taxi to A6 (entry A6 / intersection B10 runway 08R)', 'Short form: taxi to the runway holding point (entry) of that name, with the automatic route or via taxiways - the crew reads back "taxi to holding point A6".'],
  ['taxi to holding point A [runway 25] via L2, S', 'Taxi to a runway holding point along the given taxiways. Two-letter taxiways (Gatwick AN, NA) typed as they are or spoken letter by letter ("november alpha"); München B12WEST typed in one word or spoken "bravo one two west".'],
  ['taxi to runway 25 via L2, S', 'Taxi to the runway; the pilot picks the full-length holding point.'],
  ['Taxi to menu: destination > Hold short of L2', 'Click a destination for the whole route; its sub-menu limits it ("..., hold short of taxiway L2"). Tower only taxis a vacated arrival on to such a limit, the stand is Ground\'s.'],
  ['taxi to stand 14 via N, L2', 'Taxi an arrival to its stand. Lettered stands: "taxi to stand G1" / "stand golf 1" (Sylt), "stand R2S" / "stand romeo 2 sierra", "stand 24 alpha november" (Wellington).'],
  ['turn around, taxi to stand 208', 'The route starts the other way round: an airliner needs a tug for it (several minutes), a small aircraft turns on the spot. Resolve conflict uses it.'],
  ['taxi to de-icing pad DP2 via N', 'Winter scenarios (de-icing): taxi a departure that requests de-icing to a pad first (DP1-DP4; "taxi to de-icing" = a free pad). Status DEICE for 6-10 min, then "de-icing complete, ready for taxi" - now taxi it to the runway. Before that, crews refuse the runway.'],
  ['taxi to runway 13L via N blue, M blue', 'Coloured guide lines for parallel taxiing are taxiways of their own (Cologne/Bonn: M BLUE, M ORANGE, N BLUE, N ORANGE next to the centre lines M and N): say the colour after the letter, "via mike blue".'],
  ['taxi via S, hold short of E', 'Incomplete taxi instruction: the clearance limit is the hold-short point.'],
  ['(closed taxiway in the route)', 'Taxiways closed by the scenario are red and hatched on the scope and in the ATIS: the crew answers "unable, taxiway S closed". Give a route around them. Parts with black crosses (e.g. Memmingen S, Sylt G) are closed permanently, as on the aerodrome chart.'],
  ['advise able for departure from intersection D', 'Ask whether the crew can depart from an intersection ("are you able intersection D" works too). Answer: "affirm, able" or "negative, we require full length".'],
  ['... hold short of taxiway D | runway 25', 'Add a hold-short point to a route (or send it on its own). The aircraft stops at the dashed intermediate holding line of the charts, otherwise with its nose 40 m from the centre line of D.'],
  ['cross runway 25', 'Clear an aircraft holding short of the runway to cross (also as part of a taxi instruction). The clearance is for that crossing only: a route that crosses the same runway again stops there again.'],
  ['read back hold short instructions / confirm holding short of runway 25', 'A crew that leaves the runway hold short out of its read-back ("... roger") must be asked for it (option crew mistakes; not asked within 40 s: -10).'],
  ['negative, 118.805', 'Correct a wrong frequency in a read-back within 20 s (option crew mistakes). Uncorrected, the crew is gone for a minute and comes back: "no contact on 118.850, say again the frequency".'],
  ['caution jet blast / caution work in progress on taxiway N', 'Information; the crew answers "roger".'],
  ['negative, taxi to holding point B', 'Correct a wrong holding point in a taxi read-back ("Taxi to holding point C" for B; only with the option crew mistakes on the ground). Uncorrected after 40 s, the crew taxis to the holding point it read back.'],
  ['(crew reports a wrong turn)', '"Sorry, we turned onto taxiway X by mistake, holding on X, request instructions": the crew stops on the wrong taxiway - give it a new taxi instruction from there (option crew mistakes, special events on).'],
  ['behind the A320 passing left to right, ...', 'Conditional clearance (also "behind DLH5AB", "when clear of the Boeing"). The pilot waits for the traffic.'],
  ['hold position', 'Stop immediately.'],
  ['continue taxi', 'Resume after hold position / hold short of a taxiway.'],
  ['follow the A320 [from your left]', 'Taxi behind other traffic along its way to the same runway or apron ("follow DLH5AB" works too). If the traffic is behind the crew or going elsewhere, it says so.'],
  ['taxi slower / resume normal taxi speed', 'To space out aircraft that meet at a junction.'],
  ['give way to DLH5AB', 'Wait until the named traffic has passed, then continue.'],
  ['number 2 for pushback | taxi | departure', 'Queue position; the pilot waits without reminding you, and the aircraft stops flashing.'],
  ['expect pushback in 5 minutes', 'Expected delay; the pilot waits that long.'],
  ['contact tower [118.805]', 'Hand the aircraft over to Tower (do this at or before the holding point). "monitor tower" is the silent hand-off, "when ready, contact tower" lets a crew with checks to do change by itself.'],
  ['follow the follow-me [to stand 14]', 'A follow-me car comes and leads the aircraft (crews unfamiliar with the airport ask for one).'],
  ['standby', 'Acknowledge a request; the pilot waits two minutes before calling again.'],
  ['expedite taxi', 'Taxi a bit faster.'],
  ['information K is current, QNH 1018', 'To a crew that reported an old ATIS letter (aircraft menu). After a new ATIS, "all stations, information K is now current" (ALL STN) reaches everybody on your frequency.'],
  ['SAY AGAIN (sidebar) / say again', 'The selected aircraft (or the last caller) repeats its last transmission.'],
  ['blocked, say again', 'After a blocked transmission (two stations at once: a squeal, "(blocked ...)" in the messages; option radio mishaps): the two call again, one after the other. Also "station calling, say again", "last station, say again", or "say again" without a callsign right after it; the button in the message window and ALL STN send it. Unanswered, each calls again after 6-12 s.'],
  ['(crew asks "say again the taxi instructions")', 'The crew did not get all of a long instruction (option radio mishaps): nothing was executed - say it again.'],
  ['Aircraft menu: Acknowledge CATC alert', 'You have checked the head-on alert and the aircraft will not meet (e.g. one stops or turns off before): the flashing stops until that conflict is over.'],
  ['Aircraft menu: Resolve conflict with ...', 'Two aircraft face each other on a taxiway (A-SMGCS CATC alert: flashing red while both roll towards each other): turn one off via a junction, send it to another entry (departure) or a free stand nearby (arrival), or turn it around (a tug for an airliner, several minutes).'],
];

/** Approach / Departure (radar). */
const RADAR_REFERENCE: [string, string][] = [
  ['identified [, descend altitude 5000 feet, QNH 1013]', 'Answers the first call of an arrival or departure (C/I in the tag).'],
  ['turn left heading 250 / turn right heading 070 / fly heading 250', 'Vectors (degrees magnetic): the STAR, a direct-to or a holding are cancelled.'],
  ['continue present heading', 'Keep the present heading (read back with it).'],
  ['descend altitude 5000 feet, QNH 1013 / descend flight level 80 / climb flight level 140', 'Altitudes up to the transition altitude, flight levels from the transition level; the crew queries anything else.'],
  ['reduce speed 180 knots / no speed restrictions', 'Speed control (on final also "maintain 160 knots until 4 miles").'],
  ['proceed direct LBU / hold over LBU', 'Own navigation to a fix / a holding there.'],
  ['turn right heading 220, cleared ILS approach runway 25', 'Intercept heading and approach clearance (also RNP, localizer). Without a heading the crew flies to the final on its own.'],
  ['report established', 'The crew reports established on the localizer.'],
  ['via LBU 25 transition, cleared ILS approach runway 25', 'RNAV transition to final (downwind, base, final). An approach clearance without a heading flies the transition too.'],
  ['contact Stuttgart Tower 118.805', 'Arrival to Tower - by 6 NM final.'],
  ['contact Langen Radar 131.300 / 125.200', 'Departure to its Center sector (BAD / DKB) before it leaves your airspace (30 NM).'],
];

/** VFR flights (Tower; airports with VFR data: Stuttgart, Sylt). */
const VFR_REFERENCE: [string, string][] = [
  ['enter control zone via sierra, not above 3000 feet, report sierra', 'Entry clearance for a VFR arrival that calls outside the zone ("... 3 minutes before SIERRA, 2500 feet, information Q, request to enter control zone for landing"). Without it the aircraft orbits before the point. Reporting points are the diamonds on the scope (zoom out).'],
  ['enter control zone via hotel, whiskey, report whiskey', 'Sylt: routes with two points (HOTEL - WHISKEY, SIERRA 1 - SIERRA 2) - name both in the order flown; out "leave control zone via whiskey, hotel". Which points are ways in and out depends on the runway (14: in NOVEMBER, HOTEL; out LIMA, SIERRA; 32: in LIMA, SIERRA, ECHO; out NOVEMBER, HOTEL). The dotted line on the scope joins the two points.'],
  ['join left downwind runway 25 [, report downwind]', 'How to join the circuit: downwind, base ("join right base runway 25") or "make straight-in runway 25". Also the answer to its report at the point. Stuttgart: circuits south of the runway, Sylt north-east of it (dashed on the scope).'],
  ['report downwind / report base / report final / report echo', 'A position report. On the downwind every flight reports by itself with its intention ("for full stop landing", "for touch and go", "for stop and go", "for low approach").'],
  ['cleared touch and go runway 25 / cleared for the option', 'Circuit training: land and take off again without stopping (+3 points). "runway 25, cleared to land" makes it a full stop landing. The option leaves it to the crew.'],
  ['cleared stop and go runway 25 / cleared low approach runway 25', 'Stop-and-go: land, stop on the runway, take off again. Low approach: down to about 50 ft over the threshold and climb away without touching down (+3 points each).'],
  ['make two more circuits / this will be your last circuit / make full stop', 'The number of circuits from the one flown now; the last one ends with a full stop landing.'],
  ["traffic 2 o'clock, 3 miles, Airbus A320 on final runway 25, 2000 feet", 'Traffic information (any of its parts; also opposite direction, Cessna on downwind, climbing): "traffic in sight" or "looking out" - later "traffic in sight" or "negative contact" if nothing fits. +2 once per pair within 5 NM and 1500 ft. The aircraft menu has it ready (Traffic information).'],
  ['caution wake turbulence, departing A330', 'For a light aircraft that lands, flies a low approach or takes off less than 2 minutes behind a heavier one on the same runway (+2; without it a warning). Also in front of the clearance.'],
  ['extend downwind [, I will call your base] / turn base now', 'Sequencing in the circuit: far out on the extended downwind the crew asks "request base".'],
  ['number 2, follow the Cessna on downwind / number 2, follow DEXYZ', 'Follow the traffic ahead (by callsign or type: cessna, piper, diamond, cirrus, a320 ...): the crew extends the downwind until it is far enough ahead, then turns base.'],
  ['make one orbit right / make right-hand circuits', 'A 360-degree turn for spacing / the other circuit side.'],
  ['leave control zone via whiskey', 'Departures: the exit point (they call "ready for departure, via WHISKEY"; circuit flights: "for circuits").'],
  ['squawk VFR, frequency change approved', 'At the edge of the zone the departure asks for the frequency change: release it with the VFR code (7000; +5 points).'],
  ['cleared to cross control zone from sierra to whiskey, overhead, not above 2500 feet, report overhead', 'Zone crossing ("request to cross control zone from SIERRA to WHISKEY", XING in the list): it flies overhead the aerodrome above the circuit and leaves at the last point (Sylt: "via hotel whiskey and lima"). "report overhead": "DEABC, overhead".'],
  ['enter control zone via sierra, special VFR / special VFR approved, runway 25 cleared for take-off', 'Special VFR (SVFR after the ATIS letter): below 5000 m visibility or a 1500 ft ceiling (down to 1500 m and 600 ft) VFR flights need it with the entry or take-off clearance. One at a time in the zone (a second one: -15).'],
  ['contact ground', 'After landing ("runway vacated"): Ground taxies it to the general aviation apron (Stuttgart GA2; at Sylt you are Ground too: "taxi to apron 4").'],
];

/** FAA VFR forms (Jackson Hole). */
const FAA_VFR_REFERENCE: [string, string][] = [
  ['enter left downwind runway 19', 'Class D: no entry clearance - the instruction how to enter is given ("make straight-in runway 19", "enter right base runway 19").'],
  ['report midfield left downwind / report two mile final', 'Position reports.'],
  ['make left closed traffic / make a right three sixty', 'Pattern work / a 360 for spacing.'],
  ['runway 19, cleared for the option', "Touch-and-go, stop-and-go or low approach at the pilot's choice (what it asked for); also cleared stop and go, cleared low approach."],
  ['make one more closed traffic / make this a full stop', 'The number of circuits / the last one with a full stop.'],
  ["traffic 10 o'clock, 2 miles, southbound, Boeing 737, 8500 / caution wake turbulence", 'Traffic information ("looking" / "traffic in sight") and the wake turbulence caution behind a heavier aircraft (+2 each).'],
  ['left turn southbound approved / southbound departure approved', 'Departure direction (the reporting areas NORTH, SOUTH, WEST).'],
  ['frequency change approved', 'At the edge of the Class D: release the departure (VFR code 1200). Arrivals park at the FBO.'],
  ['transition approved [, at or below 8500]', 'A flight crossing the Class D ("request transition to the north", XING in the list): overhead the airport above the pattern, out to the north.'],
  ['enter left downwind runway 19, maintain special VFR conditions / special VFR approved', 'Special VFR (SVFR after the ATIS letter): below 3 SM or a 1000 ft ceiling (down to 1 SM and 600 ft) with the pattern entry, transition or take-off clearance - one at a time.'],
];

/** FAA forms (US airports, San Diego). */
const FAA_REFERENCE: [string, string][] = [
  ['runway 27, taxi via B', 'Taxi to the runway (the runway in front is the clearance limit); "runway 9 at B8, taxi via B" to an intersection.'],
  ['push back approved, tail east', 'Pushback facing west ("tail" = the opposite of "facing"). There is no start-up approval: crews call Delivery "ready to push, request frequency", then Ground "ready to push".'],
  ['cleared to Guayaquil, radar vectors, flight planned route, climb 17000 feet, squawk 4321', 'IFR clearance without a SID (Quito runway 18): radar vectors; typed, "RV" works as the SID too.'],
  ['cleared to KSFO airport, PADRZ2 departure, then as filed, climb via SID except maintain 5000, departure frequency 125.15, squawk 1234', 'IFR clearance; "then as filed", "expect FL350 10 minutes after departure" and the departure frequency are accepted. Datalink clearances are PDC.'],
  ['runway 27 at B1, line up and wait / wind 250 at 8, runway 27, cleared for takeoff', 'Tower; runways without a leading zero ("runway 9").'],
  ['turn left at B5 / cross runway 27 at C6', 'Vacate via B5; crossing where the crew holds. "exit next left", "turn right next taxiway", "exit left when able" for the next exit on that side.'],
  ['turn left at B5, hold short of A, remain this frequency', 'Vacate via B5 and stop clear of A (B is too close behind the runway for that at San Diego: unable); the crew stays with you.'],
  ['contact ground point niner / contact SoCal Departure', 'Hand-offs: abbreviated frequency, Departure.'],
  ['altimeter 2992 / information K is current, altimeter 2992', 'Altimeter setting in inches (toolbar A2992, ATIS editor 29.92 - no hPa at US airports); the METAR and ATIS are in US format.'],
];

const KEYS: [string, string][] = [
  ['Enter', 'Transmit the command line'],
  ['Esc', 'Clear the command line / deselect / close menus'],
  ['Tab', 'Select the next aircraft with a pending request (longest waiting first)'],
  ['Up / Down', 'Command history'],
  ['Mouse wheel', 'Zoom'],
  ['Drag (left or right button)', 'Pan the scope; drag a tag to move it'],
  ['Left click', 'Select aircraft (commands without callsign go to the selection)'],
  ['Right click', 'Aircraft menu (pushback, taxi, handoff, ...)'],
  ['Double click on list row', 'Centre the scope on the aircraft'],
  ['Click a tag item', 'Callsign: flight plan + telephony; cleared-to: taxi menu; status: aircraft menu'],
  ['Flight plan (FPL) in the aircraft menu', 'The flight plan window: filed data (type, aerodromes, TOBT / TSAT, RFL, route, alternate, remarks - amend RFL, route, alternate, remarks) and what you assign for the clearance: SID, initial climb, squawk (NEXT: the next free code). The clearance menu and the DCL use the assigned values; the crew acts only on what you say'],
  ['Annotation (aircraft menu, or the RMK column)', 'A short note of yours for the aircraft (at most 40 characters, e.g. EXP RWY 07): shown in its tag and in the RMK column of the lists; a click on it edits it. Only a note - the crew does not hear it'],
  ['Menu instruction while a crew reads back', 'The frequency is busy: the instruction waits (note "Frequency busy") and goes out by itself as soon as the read-back has come. Typed instructions wait for SEND to unlock, or start with "break break"'],
  ['Click a red stop bar (fog, Tower)', 'Low visibility procedures: the stop bars at the runway holding points are lit red; crews never pass a lit bar. Your line-up, take-off and crossing clearances switch it off (Settings: Stop bars), or click on the bar to switch it off or on by hand (green dashed: off). It lights again once the aircraft is on the runway, or after 90 s'],
  ['Click ATIS / RWY / wind in the toolbar', 'Edit the ATIS (the runways as a list: tick the runways in use and what each is used for - landings, take-offs -, with parallel runways the approach mode; optional runway combinations such as Cologne/Bonn 31R take-offs + 24 landings (crossing runways) or 31L landings for code C; a runway for landings only is never in use alone; wind and gusts, QNH, information letter; TRANSFER copies wind and QNH from the METAR). The wind changes with the weather: a new METAR every 30 minutes, the ATIS letter turns red when it no longer matches, and a tailwind above 5 kt brings a runway change hint. "TS" after the wind: thunderstorm - no pushbacks or take-offs while it is overhead, windshear go-arounds (no penalty)'],
  ['2215L after the UTC time', 'Local time, shown with night flying restrictions or traffic by time of day (the traffic follows the local clock: waves, quiet hours, little at night; at Leipzig/Halle the DHL night) (Stuttgart: jets must be airborne by 2300 local, landings until 2330, delayed flights until 2400; San Diego: no departures 2330-0630, landings at any time; Memmingen: scheduled departures until 2200, delayed ones until 2300; Jackson Hole: a voluntary noise curfew 2130-0700)'],
  ['Space (command line empty)', 'Pause / resume'],
  ['Home', 'Reset the scope view'],
  ['ROT (toolbar)', 'Rotate the scope: runway horizontal like the aerodrome chart / north-up'],
  ['BRIEFING (toolbar)', 'Airport briefing: your position, runway in use, flows, entries and exits, typical routes, stands, hot spots'],
  ['x (command line)', 'Clear the command line'],
  ['ROGER (sidebar) / roger', 'Acknowledge the call of the selected aircraft (or the last caller): no read-back, it stops flashing and waits 4 minutes before calling again; the request stays open, its waiting time runs on.'],
  ['Aircraft menu: Request hand-off to TWR / GND', 'Ask the position the simulator runs for an aircraft now (e.g. a departure still with Ground, an arrival still with Approach).'],
  ['COORD (toolbar)', 'Landline to Approach / Ground: no more arrivals, or hold all departures, to make room. -2 points per minute each while it is on.'],
  ['Tutorial panel (tutorials only)', 'Shows the current step. "Show me" selects the aircraft and puts the example instruction into the command line; Back shows the previous step again, Next goes on (or skips the task), Skip tutorial ends it and starts live traffic; tap the title to fold it away. The panel disappears when the tutorial is finished. Start a tutorial in the Connect dialog.'],
  ['Start (Connect dialog)', 'Empty airport: the session starts with only the parked aircraft. Take over: the simulator works the airport for 20 minutes first, so you take over traffic that is already taxiing, departing and on approach; the crews on your frequency call you again with their next request'],
  ['SAVE (toolbar)', 'Save the session (or download it as a file); continue it with "Saved sessions" or "Load file..." in the Connect dialog. Also kept automatically as the Autosave. ON 0:42:10 next to the clock is your time on position.'],
  ['DISCONNECT (toolbar)', 'Debriefing of the session (what earned and what cost points, answer times, incidents, advice), then continue or end the session'],
  ['Hand-over to Tower / Center (radar menu, XFER)', 'Transfer the track first: the tag shows >TWR, then TWR when accepted - then "contact ...". Without it the hand-off is not coordinated (-2)'],
  ['Holding PTT / MIC', 'While you hold it no pilot starts a transmission'],
  ['Realistic (voice-only) mode on the radar', 'Crews now and then read back a wrong heading or level and fly it: listen, and repeat the instruction to correct it'],
  ['Flashing tag with H/O (radar)', 'Center offers the arrival: click the tag (or Accept hand-off / ASSUME in its menu) to assume it - then the crew calls you'],
  ['Double click on the radar scope', 'Measuring tool: bearing, distance and (from an aircraft) flying time to the mouse; double click again pins it (on an aircraft: follows both), a third one or Esc removes it'],
  ['Touch: press and hold an empty place on the radar', 'Measuring tool: slide to the end point and lift; from an aircraft: Measure from here (MEAS) in its menu, then tap the end point or another aircraft; a tap on an empty place removes it'],
  ['INBOUND / OUTBOUND lists (radar)', 'Sector lists like in EuroScope: levels (AFL / CFL), ground speed, heading or next fix, approach, distance to go, landing sequence SEQ and spacing to the arrival ahead SPC (! below the minimum), next sector'],
  ['Number under an arrival on final (radar)', 'Spacing to the arrival ahead (NM): amber below the SOP spacing, red below the minimum (3 NM or wake turbulence)'],
  ['Select an aircraft (radar)', 'Its route is drawn in white through every fix ahead (SID, STAR, transition); Show route / ROUTE in its menu keeps it drawn'],
  ['Settings > Aircraft menus', 'Simple: entries are the full phrases; Real: short like EuroScope (ALT > -FL080, HDG > L > L250)'],
  ['F6 / SETTINGS > Performance', 'Performance window: frame rate, frame times, slow frames, simulation and drawing time, real simulation rate, canvas size, memory; an overlay line on the scope can be switched on there'],
  ['F4 / RADAR (toolbar)', 'Approach combined with a tower position: switch between the radar scope and the ground radar'],
  ['Radar tag (Approach)', 'Line 1 callsign (aircraft menu); line 2 level, trend, cleared level (level menu); line 3 speed (speed menu), heading or next fix (heading / direct menu), approach clearance (approach menu). Square: yours, diamond: others, yellow flashing: waiting for you, red: STCA. The picture updates every 4 s (radar sweep), with a history trail and a one-minute speed vector.'],
  ['F3 / SYSTEMS (toolbar)', 'Systems window: status of A-SMGCS (surveillance, RMCA, CATC, routing), A-CDM, DCL and the ILS (localizer, glide path); switch them on or off. A runway without an ILS (Sylt 14) is always flown as an RNP approach'],
  ['MIC (hold) / ^ ` / Right Ctrl / Insert (hold)', 'Push-to-talk: speak the instruction, it is sent when you release. The own speech recogniser hears only radio words and works offline (the model loads at the first transmission); SETTINGS > Voice > Speech recognition'],
  ['... disregard [, new instruction]', 'Cancels what was said before it: alone nothing is sent and the command line is cleared, else only what follows is sent (spoken or typed)'],
  ['break break ...', 'After an instruction SEND is locked until the read-back has come (at most 5 s); "break break" in front of a transmission cuts in anyway'],
  ['TTS (toolbar)', 'Pilot voices: the pilots read their transmissions aloud (volume, speed and a test in SETTINGS > Voice)'],
  ['F2 / SETTINGS (toolbar)', 'Settings: mobile or PC layout, interface and tag size, scope style, interface theme, control mode (Both / Realistic), pause on incidents; the game: traffic density, traffic mix and wide-bodies of the session, slot regulations, special events, pilot reminders (patient ... impatient), wrong read-backs, crew mistakes, radio mishaps, wind changes, stop bars'],
  ['Realistic mode (SETTINGS > Control, beta)', 'Instructions only by voice: hold PTT / MIC or a push-to-talk key and speak. No command line, no quick-action bar, the menus give no instructions (a DCL / PDC still works). You keep the lists yourself: click REQ, STS, C, TAXI / STND or LND (or right-click the aircraft) to enter the request, ground state, clearance flag, cleared-to or landing clearance'],
  ['Mobile mode: tap / tap again / long press', 'Select the aircraft / open its menu (or the tag item) / open its menu; + and - buttons zoom'],
  ['Mobile mode: quick-action bar', 'The same buttons for every aircraft of a position (DEL, GND, TWR), greyed out what does not apply; buttons and menu choices are picked into the command line and sent together with SEND'],
];

export type HelpTab = 'briefing' | 'phraseology' | 'controls';
let lastHelpTab: HelpTab = 'briefing';

/** Help window with tabs: airport briefing, phraseology, controls. */
export function showHelp(sim: Simulation, tab: HelpTab = lastHelpTab): void {
  document.querySelector('.overlay.help')?.remove();
  const close = h('button', { type: 'button', text: 'Close' });
  const body = h('div.dbody');
  const pages: Record<HelpTab, { label: string; render: () => HTMLElement }> = {
    briefing: { label: `Airport briefing ${sim.config.airport.icao}`, render: () => renderBriefing(sim) },
    phraseology: {
      label: 'Phraseology',
      render: () =>
        h(
          'div',
          {},
          h('p', {
            text:
              'Delivery: departures call for their IFR clearance about 10 minutes before off-block (or request it by datalink), then for start-up; clear them, check the readback, approve start-up and hand them to Ground. ' +
              'Ground: departures call for pushback and taxi; you hand them to Tower at the runway holding point. ' +
              'Arrivals call Ground after vacating the runway; taxi them to a stand. Keep traffic moving, avoid conflicts and never let anyone onto the runway without a clearance. ' +
              'Tower: departures call ready for departure at the holding point, arrivals call on final; line them up, clear them for take-off or to land, keep the departure spacing, and hand departures to Radar and arrivals to Ground.',
          }),
          h('p', {
            text:
              'Type instructions in ICAO phraseology. The callsign can be the ICAO code (DLH5AB), the radiotelephony callsign (Lufthansa 5AB), or omitted if an aircraft is selected. Several instructions can be combined in one transmission.',
          }),
          h('h2', { text: 'Ground' }),
          h('table.ref', {}, ...REFERENCE.map(([a, b]) => h('tr', {}, h('td', { text: a }), h('td', { text: b })))),
          h('h2', { text: 'Tower' }),
          h('table.ref', {}, ...TOWER_REFERENCE.map(([a, b]) => h('tr', {}, h('td', { text: a }), h('td', { text: b })))),
          h('h2', { text: 'Delivery' }),
          h('table.ref', {}, ...DELIVERY_REFERENCE.map(([a, b]) => h('tr', {}, h('td', { text: a }), h('td', { text: b })))),
          ...(sim.airspace
            ? [
                h('h2', { text: 'Approach / Departure (radar)' }),
                h('p', {
                  text: 'Arrivals are handed over by Center at their entry fix and fly the STAR to the IAF (holding there without a clearance); vector them onto the final and hand them to Tower. Departures call after take-off; climb them and hand them to Center. Keep 3 NM or 1000 ft (STCA) and stay above the minimum vectoring altitude (MSAW).',
                }),
                h('table.ref', {}, ...RADAR_REFERENCE.map(([a, b]) => h('tr', {}, h('td', { text: a }), h('td', { text: b })))),
              ]
            : []),
          ...(vfrDataOf(sim)
            ? [
                h('h2', { text: 'VFR flights (Tower)' }),
                h('p', {
                  text: 'Light aircraft flying by sight (option VFR flights in the Connect dialog or the settings: Off, Few, Normal, Many; 07:00-20:00 local). Arrivals call before the control zone, circuit flights and departures call ready at the holding point; Ground taxies them to and from the GA apron. Their tags show VFR and, in the air, the reporting point or the leg of the circuit (DWN 25, BASE 25, T/G for a touch-and-go next, S/G a stop-and-go, L/A a low approach), and the aircraft menu has their instructions. Tutorial: VFR.',
                }),
                h('table.ref', {}, ...(sim.faa ? FAA_VFR_REFERENCE : VFR_REFERENCE).map(([a, b]) => h('tr', {}, h('td', { text: a }), h('td', { text: b })))),
              ]
            : []),
          ...(sim.faa
            ? [
                h('h2', { text: 'FAA phraseology (US)' }),
                h('p', { text: 'At this airport the FAA forms apply too, and the pilots answer in US wording ("clear of runway 27 at B5", "holding short at B1, ready", "then as filed").' }),
                h('table.ref', {}, ...FAA_REFERENCE.map(([a, b]) => h('tr', {}, h('td', { text: a }), h('td', { text: b })))),
              ]
            : []),
          h('h2', { text: 'Vehicles' }),
          h('table.ref', {}, ...VEHICLE_REFERENCE.map(([a, b]) => h('tr', {}, h('td', { text: a }), h('td', { text: b })))),
          h('p', { text: 'Radio discipline: after an instruction nobody else calls until the addressed station has read back.' }),
        ),
    },
    controls: {
      label: 'Controls',
      render: () =>
        h(
          'div',
          {},
          h('table.ref', {}, ...KEYS.map(([a, b]) => h('tr', {}, h('td', {}, h('kbd', { text: a })), h('td', { text: b })))),
          h('h2', { text: 'Colours' }),
          h('p', {
            text: 'PHX scope style (default, SETTINGS): departures blue, arrivals yellow, vehicles green; dimmed: on another frequency (Tower, or an AI Delivery / Ground). The aircraft shape is the radar return, the small square the transponder (SSR) symbol with history dots behind it. Modern, Phosphor and Map: the same, in their own colours. Classic style: white on your frequency, grey on another. Both: flashing (white / yellow) = waiting for your answer, orange after one minute; flashing red = CATC head-on alert; magenta "PAN" = emergency; red = incident. The colours around the scope (toolbar, lists, menus, dialogs) follow the interface theme in SETTINGS: EuroScope, Glass, Midnight, Light, Amber console, Phosphor console or High contrast.',
          }),
          h('h2', { text: 'Tags and lists' }),
          h('p', {
            text: 'Tag: callsign + runway (departures) or stand (arrivals); type, wake category and ground state; SID and where the aircraft is cleared to, speed. Click the items: callsign / type = flight plan, SID = clearance (Delivery) or flight plan, cleared-to = taxi menu, ground state = aircraft menu. Zoomed out, tags show only the callsign (* = request); select or tap an aircraft for its full tag (Settings: Data tags). List cells with a function (C/S, ATYP, SID, ASSR, C, TAXI / STND, STS, REQ) open it with a click, like in EuroScope.',
          }),
          h('p', {
            text: 'Ground states (PHX / EuroScope): SUG / ST-UP start-up given, PBG / PUSH pushback, TXG / TAXI taxi out, TX / TAXI taxi in, H/P at the holding point, ALU / L/U lined up, DEP / DEPA departing, ONB / PARK on blocks; also RQST, CLRD, DEICE, HOLD, HS-R, VAC, VACD, APP, LAND, G/A, TECH (engine start problem).',
          }),
          h('p', {}, 'Full documentation: ', h('a', { href: REPO_URL, target: '_blank', rel: 'noopener', text: REPO_URL })),
        ),
    },
  };
  const tabButtons = (Object.keys(pages) as HelpTab[]).map((key) => {
    const b = h('button', { type: 'button', text: pages[key].label, role: 'tab' });
    b.addEventListener('click', () => show(key));
    return { key, b };
  });
  const show = (key: HelpTab) => {
    lastHelpTab = key;
    for (const t of tabButtons) t.b.classList.toggle('active', t.key === key);
    body.replaceChildren(pages[key].render());
    body.scrollTop = 0;
  };
  const overlay = h(
    'div.overlay.help',
    {},
    h(
      'div.dialog.wide',
      {},
      h('div.dtitle', {}, h('span', { text: `Help - ${sim.config.airport.stations.filter((st) => sim.userControls(st.type)).map((st) => st.name).join(' + ')}` }), h('span.dim', { text: `Ultimate ATC v${APP_VERSION}` }), close),
      h('div.tabs', { role: 'tablist' }, ...tabButtons.map((t) => t.b)),
      body,
    ),
  );
  const done = () => overlay.remove();
  close.addEventListener('click', done);
  overlay.addEventListener('click', (e) => e.target === overlay && done());
  document.body.append(overlay);
  show(tab);
}

/**
 * ATIS editor: the controller sets the runway in use, wind, QNH and the information letter (pre-filled
 * from the latest METAR). The preview shows the new ATIS as D-ATIS text and spoken; applying it
 * broadcasts it.
 */
export function showAtisEditor(sim: Simulation): void {
  const a = sim.atis;
  // Information letter: a stepper (A-Z), pre-set to the next letter.
  const LETTERS = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
  const letter = stepper(LETTERS, a.letter === 'Z' ? 'A' : String.fromCharCode(a.letter.charCodeAt(0) + 1), () => update());

  // Runways: one row per runway end that can be used, with check boxes for "in use", landings and take-offs.
  const ap = sim.config.airport;
  const allEnds = ap.runwayOps.map((o) => o.runway);
  const sets = (ap.parallelRunways ?? []).map((p) => p.ends);
  /** The runway combination of the ends in use (with its allowed role splits, wingspan limits ...). */
  const setInUse = () => (inUse.length > 1 ? runwaySetOf(ap, inUse) : undefined);
  /** Roles of the ends in use as the core wants them (ends not listed mixed). */
  const rolesNow = (): ParallelUse['roles'] => {
    const r: ParallelUse['roles'] = {};
    for (const e of inUse) {
      const x = roles.get(e)!;
      if (!x.ldg) r[e] = 'departures';
      else if (!x.to) r[e] = 'arrivals';
    }
    return r;
  };
  /** Combinations with fixed role splits (e.g. 31R take-offs, 24 landings): the first split when it is put in use. */
  const applyFirstRoles = () => {
    const first = setInUse()?.roles?.[0];
    if (!first) return;
    for (const e of inUse) roles.set(e, { ldg: first[e] !== 'departures', to: first[e] !== 'arrivals' });
  };
  let inUse = runwayEndsOf(a.runway);
  /** Landings / take-offs per runway end in use. */
  const roles = new Map<string, { ldg: boolean; to: boolean }>();
  for (const e of inUse) roles.set(e, { ldg: roleOf(a.use, e) !== 'departures', to: roleOf(a.use, e) !== 'arrivals' });
  /** The runway key of the ends in use, in the order of their parallel runway set ("26R+26L"). */
  const keyOf = () => (inUse.length > 1 ? (sets.find((st) => inUse.every((e) => st.includes(e)))!.filter((e) => inUse.includes(e)).join('+')) : inUse[0]);
  const APPROACHES: { value: ParallelApproachMode; label: string; title: string }[] = [
    { value: 'independent', label: 'Independent', title: 'No separation between the finals (runways at least 1035 m apart)' },
    { value: 'dependent', label: 'Dependent', title: '1.5 NM diagonal between the finals (runways at least 915 m apart)' },
    { value: 'staggered', label: 'Staggered', title: '3 NM between the finals' },
  ];
  const appr = segmented<ParallelApproachMode>(APPROACHES, a.use?.approaches ?? sim.checkedUse(keyOf(), undefined)?.approaches ?? 'staggered', () => update());
  const apprRow = h('div.atis-form', {}, h('label', { text: 'Approaches' }), h('div.span3', {}, appr.el));
  const useOf = (): ParallelUse | undefined => {
    if (inUse.length < 2) return undefined;
    return sim.checkedUse(keyOf(), { roles: rolesNow(), approaches: appr.get() });
  };
  const rwyTable = h('table.rwy-table');
  const box = (checked: boolean, disabled: boolean, title: string, onToggle: (on: boolean) => boolean) => {
    const el = h('input', { type: 'checkbox', title, disabled });
    el.checked = checked;
    // The handler says whether the change is allowed; else the box springs back.
    el.addEventListener('change', () => {
      if (!onToggle(el.checked)) el.checked = !el.checked;
      update();
    });
    return el;
  };
  const toggleInUse = (e: string, on: boolean): boolean => {
    if (on) {
      const candidate = [...inUse, e];
      // Another combination with a runway in use (Cologne/Bonn: from 31R + 24 to 31R + 31L).
      const other = sets.find((st) => st.includes(e) && inUse.some((x) => st.includes(x)));
      if (sets.some((st) => candidate.every((x) => st.includes(x)))) inUse = candidate;
      else if (other) inUse = other.filter((x) => x === e || inUse.includes(x));
      // A runway for landings only is never the only one in use.
      else if (usableAlone(ap, e)) inUse = [e];
      else return false;
      for (const x of [...roles.keys()]) if (!inUse.includes(x)) roles.delete(x);
      roles.set(e, { ldg: true, to: true });
      applyFirstRoles();
      // The approach mode published for the combination (Cologne/Bonn 31R + 31L: dependent).
      const mode = sim.checkedUse(keyOf(), undefined)?.approaches;
      if (mode) appr.set(mode);
      return true;
    }
    if (inUse.length < 2) return false;
    const rest = inUse.filter((x) => x !== e);
    if (rest.length === 1 && !usableAlone(ap, rest[0])) return false;
    inUse = rest;
    roles.delete(e);
    // One runway left: it takes landings and take-offs.
    if (inUse.length === 1) roles.set(inUse[0], { ldg: true, to: true });
    return true;
  };
  const toggleRole = (e: string, role: 'ldg' | 'to', on: boolean): boolean => {
    const x = roles.get(e)!;
    const next = { ...x, [role]: on };
    if (!next.ldg && !next.to) return false;
    const all = inUse.map((y) => (y === e ? next : roles.get(y)!));
    if (!all.some((y) => y.ldg) || !all.some((y) => y.to)) return false;
    // Take-offs only where the runway has departure entries, and only the role splits the combination allows.
    if (next.to && !usableAlone(ap, e)) return false;
    const old = roles.get(e)!;
    roles.set(e, next);
    if (!rolesAllowed(setInUse(), rolesNow())) {
      roles.set(e, old);
      return false;
    }
    return true;
  };
  const renderRunways = (wind: { direction: number; speedKt: number }) => {
    // One runway, or a combination with one fixed role split: the landing / take-off boxes are fixed.
    const single = inUse.length < 2 || (setInUse()?.roles?.length ?? 2) < 2;
    rwyTable.replaceChildren(
      h('tr', {}, ...['Runway', 'In use', 'Landings', 'Take-offs', 'Wind', 'Approach', 'TORA'].map((t) => h('th', { text: t }))),
      ...allEnds.map((e) => {
        const used = inUse.includes(e);
        const x = roles.get(e);
        const c = sim.windComponents(e, wind);
        const hw = Math.round(c.headwind);
        const windCell = h('td.wind', { text: `${hw >= 0 ? `head ${hw}` : `tail ${-hw}`} / x ${Math.abs(Math.round(c.crosswind))}` });
        windCell.classList.toggle('bad', hw < -5);
        const end = sim.airport.runwayEnd(e);
        const row = h(
          'tr',
          {},
          h('td.rwy', { text: sim.faa ? usRunway(e) : e }),
          h('td', {}, box(used, false, used ? 'In use - untick to take it out of use' : usableAlone(ap, e) ? 'Put in use (with its parallel or crossing runway, or instead of the runway in use)' : 'For landings only: put it in use together with its runway combination', (on) => toggleInUse(e, on))),
          h('td', {}, used ? box(!!x?.ldg, single, 'Landings on this runway', (on) => toggleRole(e, 'ldg', on)) : ''),
          h('td', {}, used ? box(!!x?.to, single, 'Take-offs from this runway', (on) => toggleRole(e, 'to', on)) : ''),
          windCell,
          h('td.dim', { text: used ? sim.approachTypeFor(e) : '' }),
          h('td.dim', { text: end ? `${Math.round(end.tora)} m` : '' }),
        );
        row.classList.toggle('on', used);
        return row;
      }),
    );
    // The approach mode only matters with more than one runway for landings; modes the spacing allows.
    const set = setInUse();
    const allowed = allowedApproachModes(sim.airport, inUse).filter((m) => !set?.approachModes || set.approachModes.includes(m));
    appr.setOptions(APPROACHES.map((o) => ({ ...o, disabled: !allowed.includes(o.value), title: allowed.includes(o.value) ? o.title : `${o.title} - these runways are too close` })));
    const ldg = inUse.filter((e) => roles.get(e)?.ldg).length;
    apprRow.hidden = ldg < 2;
  };
  // Pre-filled with the actual surface wind (it may have changed since the last broadcast).
  const dir = h('input', { type: 'number', min: '0', max: '360', step: '10', value: String(sim.observedWind.direction) });
  const spd = h('input', { type: 'number', min: '0', max: '60', value: String(sim.observedWind.speedKt) });
  const gust = h('input', { type: 'number', min: '0', max: '80', value: sim.observedWind.gustKt ? String(sim.observedWind.gustKt) : '', placeholder: '-' });
  const windOf = () => {
    const g = Number(gust.value) || 0;
    const speedKt = Number(spd.value) || 0;
    return { direction: Number(dir.value) || 0, speedKt, ...(g > speedKt ? { gustKt: g } : {}) };
  };
  // US airports: the altimeter setting in inches of mercury only (kept as hPa inside).
  const qnh = sim.faa
    ? h('input', { type: 'number', min: '28', max: '31', step: '0.01', value: (Number(altimeterOf(sim.metar.qnh)) / 100).toFixed(2) })
    : h('input', { type: 'number', min: '950', max: '1060', value: String(sim.metar.qnh) });
  const qnhOf = () => (Number(qnh.value) ? (sim.faa ? qnhFromAltimeter(Number(qnh.value)) : Number(qnh.value)) : a.qnh);
  const qnhHint = h('span.hint');
  const datis = h('pre.datis');
  const spoken = h('div.spoken');
  // Only when the runway changes: what happens to the traffic.
  const notice = h('div.notice', {
    text: 'Runway change: departures not yet taxiing get the new runway and SID, Approach re-sequences arrivals beyond 3.5 NM onto the runways for landing. Aircraft already taxiing keep their route - re-route them.',
  });
  const update = () => {
    const wind = { direction: Number(dir.value) || 0, speedKt: Number(spd.value) || 0 };
    renderRunways(wind);
    const use = useOf();
    const key = keyOf();
    const draft = { letter: letter.get(), runway: key, wind: windOf(), qnh: qnhOf(), updatedAt: sim.time, metar: sim.metar, use };
    datis.textContent = sim.atisDatis(draft).join('\n');
    spoken.textContent = sim.atisText(draft);
    // Tailwind above 5 kt on a runway in use: wind direction and speed in red (as in the toolbar).
    const tail = inUse.some((e) => sim.windComponents(e, wind).headwind < -5);
    for (const el of [dir, spd]) el.classList.toggle('bad', tail);
    qnhHint.textContent = sim.faa ? 'inHg' : 'hPa';
    notice.hidden = key === a.runway && (!use || (!!a.use && use.approaches === a.use.approaches && sameRoles(use.roles, a.use.roles, inUse)));
  };
  [dir, spd, gust, qnh].forEach((el) => el.addEventListener('input', update));
  update();
  // TRANSFER: wind (with gusts) and QNH of the latest METAR into the form.
  const transfer = h('button', { type: 'button', text: 'TRANSFER', title: 'Copy wind, gusts and QNH of the METAR into the ATIS' });
  transfer.addEventListener('click', () => {
    const m = sim.metar;
    dir.value = String(m.wind.direction);
    spd.value = String(m.wind.speedKt);
    gust.value = m.wind.gustKt ? String(m.wind.gustKt) : '';
    qnh.value = sim.faa ? (Number(altimeterOf(m.qnh)) / 100).toFixed(2) : String(m.qnh);
    update();
  });

  const apply = h('button.primary', { type: 'submit', text: 'Broadcast ATIS' });
  const cancel = h('button', { type: 'button', text: 'Cancel' });
  const diffs = sim.atisDifferences;
  const form = h(
    'form.dialog.atis-editor',
    {},
    h('div.dtitle', {}, h('span', { text: `ATIS ${sim.config.airport.icao}` }), h('span.dim', { text: `current: information ${a.letter}` })),
    h(
      'div.dbody',
      {},
      h('div.metar-row', {}, h('div.metar', { text: formatMetar(sim, sim.metar) }), transfer),
      ...(diffs.length ? [h('div.sub.changed', { text: `Changed since information ${a.letter}: ${diffs.join(', ')}` })] : []),
      h(
        'div.atis-form',
        {},
        h('label', { text: 'Information' }),
        h('div.span3', {}, letter.el),
        h('label', { text: 'Wind' }),
        h('div.wind', {}, dir, h('span', { text: '°' }), spd, h('span', { text: 'kt gust' }), gust),
        h('label', { text: sim.faa ? 'Altimeter' : 'QNH' }),
        h('div.wind', {}, qnh, qnhHint),
      ),
      rwyTable,
      apprRow,
      notice,
      datis,
      h('details.spoken', {}, h('summary', { text: 'Spoken text' }), spoken),
      h('div.actions', {}, cancel, apply),
    ),
  );
  const overlay = h('div.overlay', {}, form);
  cancel.addEventListener('click', () => overlay.remove());
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    perform(sim, { k: 'atis', change: { letter: letter.get(), runway: keyOf(), use: useOf(), wind: windOf(), qnh: qnhOf() } });
    overlay.remove();
  });
  document.body.append(overlay);
  apply.focus();
}
