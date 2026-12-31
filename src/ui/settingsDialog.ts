import type { Simulation } from '../core/simulation';
import { h } from './dom';
import { DENSITIES, EVENT_LEVELS, HEAVY_SHARES, MIXES, densityIndex, mixIndex, type TrafficMix, type VfrAmount } from '../core/levels';
import { vfrPicker } from './vfrPicker';
import { PILOT_REMINDERS, SLOT_LEVELS } from '../core/options';
import { levelSlider } from './levelSlider';
import { dropdown, segmented } from './pickers';
import { UI_THEMES, defaultSettings, saveSettings, type Settings } from './settings';

const PHONE_ICON =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="18.5" r="1" fill="currentColor"/></svg>';
const LAPTOP_ICON =
  '<svg viewBox="0 0 24 24" width="26" height="22" aria-hidden="true"><rect x="4" y="5" width="16" height="11" rx="1" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M2 19h20" stroke="currentColor" stroke-width="1.8"/></svg>';

/** Recognition languages offered in the settings (accents of English). */
const VOICE_LANGS: [string, string][] = [
  ['en-US', 'English (US)'],
  ['en-GB', 'English (UK)'],
  ['en-AU', 'English (Australia)'],
  ['en-IN', 'English (India)'],
  ['en-IE', 'English (Ireland)'],
];

/**
 * In-game settings menu. Every change is applied immediately (via `apply`)
 * and stored in the browser.
 */
export function showSettings(
  sim: Simulation,
  settings: Settings,
  apply: () => void,
  opts: {
    /** Whether the pilot voices and the speech recognition work here (their rows are greyed out otherwise). */
    tts: boolean;
    mic: boolean;
    hidden?: boolean;
    micHidden?: boolean;
    /** Speaks a test phrase; resolves with what happened (which voice, whether it started). */
    test?: () => Promise<string> | void;
    /** What the speech recogniser learnt from your corrections: [heard, replaced by]; forget() clears it. */
    corrections?: { list: () => [string, string][]; forget: () => void };
    /** Why the realistic control mode cannot be chosen now (no speech recognition, a tutorial), if so. */
    realisticBlocked?: string;
    /** Opens the performance window. */
    performance?: () => void;
    /**
     * This session's traffic mix and share of wide-bodies (a scenario's): changed right away, not stored; and its
     * traffic by time of day (changed right away, and stored as the choice for new sessions). None in a tutorial.
     */
    session?: {
      mix: () => TrafficMix;
      heavyLevel: () => number;
      setMix: (mix: TrafficMix) => void;
      setHeavyLevel: (level: number) => void;
      dailyTraffic: () => boolean;
      setDailyTraffic: (on: boolean) => void;
      vfrTraffic: () => boolean;
      vfrAmount: () => VfrAmount;
      setVfrTraffic: (on: boolean, amount: VfrAmount) => void;
    };
  },
): void {
  if (document.querySelector('.overlay')) return;
  const changed = () => {
    saveSettings(settings);
    apply();
  };

  // ---------------------------------------------------------------- controls
  const check = (key: 'tts' | 'radioNoise' | 'voiceAutoSend' | 'showRoutes' | 'crewMistakes' | 'radioMishaps' | 'wrongReadbacks' | 'windChanges', disabled = false) => {
    const el = h('input', { type: 'checkbox', disabled });
    el.checked = settings[key];
    el.addEventListener('change', () => {
      settings[key] = el.checked;
      changed();
    });
    return el;
  };
  // Traffic by time of day: this session's (and kept for new ones), or only the choice for new sessions.
  const dailyTrafficBox = () => {
    const el = h('input', { type: 'checkbox' });
    el.checked = opts.session ? opts.session.dailyTraffic() : settings.dailyTraffic;
    el.addEventListener('change', () => {
      settings.dailyTraffic = el.checked;
      opts.session?.setDailyTraffic(el.checked);
      changed();
    });
    return el;
  };
  // VFR flights: this session's (and kept for new ones), or only the choice for new sessions.
  const vfrTrafficBox = () =>
    vfrPicker(opts.session ? opts.session.vfrTraffic() : settings.vfrTraffic, opts.session ? opts.session.vfrAmount() : settings.vfrAmount, (on, amount) => {
      settings.vfrTraffic = on;
      settings.vfrAmount = amount;
      opts.session?.setVfrTraffic(on, amount);
      changed();
    }).el;
  const ttsRow = () => {
    const test = h('button', { type: 'button', text: 'Test', disabled: !opts.tts, title: 'Speak a test phrase' });
    const result = h('div.test-result');
    test.addEventListener('click', () => {
      result.textContent = 'Speaking ...';
      void Promise.resolve(opts.test?.()).then((r) => (result.textContent = r ?? ''));
    });
    return h('div', {}, h('span', {}, check('tts', !opts.tts), ' ', test), result);
  };
  const range = (key: 'uiScale' | 'tagScale' | 'ttsRate' | 'ttsVolume', min: number, max: number, step: number, fmt: (v: number) => string) => {
    const el = h('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
    el.value = String(settings[key]);
    const out = h('span.val', { text: fmt(settings[key]) });
    el.addEventListener('input', () => {
      settings[key] = Number(el.value);
      out.textContent = fmt(settings[key]);
      changed();
    });
    return h('div.rangerow', {}, el, out);
  };
  // A few choices as buttons, more as the app's own drop-down list.
  const select = <T extends string>(value: T, options: [T, string][], set: (v: T) => void) =>
    (options.length <= 3 ? segmented : dropdown)(options.map(([v, label]) => ({ value: v, label })), value, (v) => {
      set(v);
      changed();
    }).el;
  const pct = (v: number) => `${Math.round(v * 100)} %`;

  // Control mode: Only text is not available yet (greyed out); Realistic needs speech recognition.
  const modeRow = () =>
    segmented(
      [
        { value: 'text', label: 'Only text', disabled: true, title: 'Instructions only typed - coming later' },
        { value: 'both', label: 'Both', title: 'Typed, by voice, from the menus and the quick-action bar' },
        {
          value: 'realistic',
          label: 'Realistic (Beta)',
          disabled: !!opts.realisticBlocked && settings.controlMode !== 'realistic',
          title: opts.realisticBlocked ?? 'Only by voice; you keep the lists by hand; no routes on the scopes',
        },
      ],
      settings.controlMode,
      (v) => {
        settings.controlMode = v;
        changed();
      },
    ).el;

  // Model of the own speech recogniser: the large one only after a warning (download, speed).
  const modelRow = () => {
    const warn = h('div.model-warn');
    warn.hidden = true;
    const seg = segmented(
      [
        { value: 'small', label: 'Small (40 MB)' },
        { value: 'large', label: 'Large (128 MB)' },
      ],
      settings.voiceModel,
      (v) => {
        if (v === 'large') {
          seg.set('small');
          warn.hidden = false;
          return;
        }
        warn.hidden = true;
        settings.voiceModel = v;
        changed();
      },
    );
    const yes = h('button', { type: 'button', text: 'Download 128 MB and use it' });
    const no = h('button', { type: 'button', text: 'Cancel' });
    yes.addEventListener('click', () => {
      settings.voiceModel = 'large';
      seg.set('large');
      warn.hidden = true;
      changed();
    });
    no.addEventListener('click', () => (warn.hidden = true));
    warn.append(
      h('div', {
        text: 'The large model downloads about 128 MB at your next transmission (on a mobile connection too). The public site (GitHub Pages) does not serve it - there the small one is used. In our tests it was not more accurate than the small one and needed several seconds per transmission - the instruction comes later; not recommended on a tablet or phone.',
      }),
      h('div.actions', {}, no, yes),
    );
    return h('div', {}, seg.el, warn);
  };
  // What the speech recogniser learnt from your corrections.
  const correctionsRow = () => {
    const c = opts.corrections!;
    const out = h('span.val');
    const forget = h('button', { type: 'button', text: 'Forget' });
    const show = () => {
      const list = c.list();
      out.textContent = list.length ? `${list.length}: ${list.slice(0, 4).map(([a, b]) => `"${a}" -> ${b}`).join(', ')}${list.length > 4 ? ' ...' : ''}` : 'none yet';
      forget.disabled = !list.length;
    };
    forget.addEventListener('click', () => {
      c.forget();
      show();
    });
    show();
    return h('span', {}, out, ' ', forget);
  };

  // Device switch: phone on the left, laptop on the right.
  const device = h('input', { type: 'range', min: '0', max: '1', step: '1', class: 'device-slider', 'aria-label': 'Device layout: mobile or PC' });
  device.value = settings.device === 'mobile' ? '0' : '1';
  const phone = h('span.devicon', { html: PHONE_ICON, title: 'Mobile (touch: iPad, tablet, phone)' });
  const laptop = h('span.devicon', { html: LAPTOP_ICON, title: 'PC (mouse and keyboard)' });
  const deviceLabel = h('span.val');
  const syncDevice = () => {
    phone.classList.toggle('on', settings.device === 'mobile');
    laptop.classList.toggle('on', settings.device === 'pc');
    deviceLabel.textContent = settings.device === 'mobile' ? 'Mobile' : 'PC';
  };
  const setDevice = (d: Settings['device']) => {
    settings.device = d;
    device.value = d === 'mobile' ? '0' : '1';
    syncDevice();
    changed();
  };
  device.addEventListener('input', () => setDevice(device.value === '0' ? 'mobile' : 'pc'));
  phone.addEventListener('click', () => setDevice('mobile'));
  laptop.addEventListener('click', () => setDevice('pc'));
  syncDevice();

  const section = (title: string, ...rows: [string, HTMLElement, string?][]) =>
    h(
      'div',
      {},
      h('h2', { text: title }),
      h('div.grid', {}, ...rows.flatMap(([label, el, hint]) => [h('label', { text: label, title: hint }), el])),
    );

  const close = h('button.primary', { type: 'button', text: 'Close' });
  const reset = h('button', { type: 'button', text: 'Reset to defaults' });
  const perfButton = () => {
    const b = h('button', { type: 'button', text: 'Open performance window', disabled: !opts.performance });
    b.addEventListener('click', () => {
      document.querySelector('.overlay')?.remove();
      opts.performance?.();
    });
    return b;
  };

  const dialog = h(
    'div.dialog.settings',
    {},
    h('div.dtitle', {}, h('span', { text: 'SETTINGS' })),
    h(
      'div.dbody',
      {},
      h('div.sub', { text: 'Changes apply immediately and are stored in this browser.' }),
      section(
        'Display',
        ['Device', h('div.device', {}, phone, device, laptop, deviceLabel), 'Mobile: +/- zoom buttons, larger touch targets, tap twice (or long-press) for the aircraft menu, quick-action bar'],
        ['Interface size', range('uiScale', 0.8, 1.6, 0.05, pct)],
        ['Tag size', range('tagScale', 0.8, 2, 0.05, pct)],
        [
          'Data tags',
          select(settings.tagDetail, [
            ['compact', 'Compact when zoomed out'],
            ['full', 'Always full'],
          ], (v) => (settings.tagDetail = v)),
          'Compact: zoomed out to the whole airport, the tags show only the callsign (and * for a request); select (tap) an aircraft, or point at it with the mouse, for its full tag',
        ],
        [
          'Aircraft menus',
          select(settings.menuStyle, [
            ['simple', 'Simple (full phrases)'],
            ['real', 'Real (EuroScope, short)'],
          ], (v) => (settings.menuStyle = v)),
          'Simple shows every entry as the phrase that is said ("Descend flight level 80", "Line up and wait runway 25"); Real is short like EuroScope ("ALT" > "-FL080", "HDG" > "L250", "LUAW 25", "T/O 25", "GND 118.605") - the full phrase is only on the radio',
        ],
        [
          'Scope orientation',
          select(settings.runwayAligned ? 'runway' : 'north', [
            ['runway', 'Runway horizontal'],
            ['north', 'North up'],
          ], (v) => (settings.runwayAligned = v === 'runway')),
        ],
        [
          'Scope style',
          select(settings.scopeStyle, [
            ['phx-night', 'PHX night'],
            ['phx-day', 'PHX day'],
            ['modern', 'Modern'],
            ['phosphor', 'Phosphor'],
            ['map', 'Map'],
            ['classic', 'Classic'],
          ], (v) => (settings.scopeStyle = v)),
          'PHX: the EuroScope ground radar of VATSIM Germany, modelled on the DFS PHOENIX tower display - departures blue, arrivals yellow, radar returns with an SSR symbol and history dots, PHX ground states (SUG, PBG, TXG, TX, ALU, DEP, ONB). Modern: a calm slate-grey ground radar like current tower displays. Phosphor: a green radar tube with glow, scan lines and a sweep. Map: the airport as seen from above (grass, concrete, asphalt). Classic: the colours of Ultimate ATC before 1.2',
        ],
        [
          'Interface theme',
          select(settings.uiTheme, UI_THEMES, (v) => (settings.uiTheme = v)),
          'Colours of the toolbar, lists, menus and dialogs: EuroScope (default; with a PHX scope style the lists look like the VATSIM Germany windows), Glass (modern, translucent rounded windows - goes well with the Modern scope), Midnight (deep blue), Light (for daylight - goes well with the PHX day and Map scopes), Amber console (amber on black), Phosphor console (green - goes with the Phosphor scope) or High contrast (black, white and yellow)',
        ],
        ['Show cleared routes', check('showRoutes')],
      ),
      ...(opts.hidden
        ? []
        : [
          section(
            'Voice',
            ['Pilot voices (TTS)', ttsRow()],
            ['Voice volume', range('ttsVolume', 0, 1, 0.05, pct)],
            ['Voice speed', range('ttsRate', 0.7, 1.5, 0.05, pct)],
            ['Radio noise', check('radioNoise', !opts.tts), 'A quiet hiss under the pilot voices, with a short squelch at the end of each transmission'],
            ...(opts.micHidden
              ? []
              : ([
                ['Send voice automatically', check('voiceAutoSend', !opts.mic), 'Transmit the recognised instruction as soon as you release push-to-talk'],
                [
                  'Speech recognition',
                  select(settings.voiceEngine, [
                    ['vosk', 'Own (offline)'],
                    ['browser', 'Browser'],
                  ], (v) => (settings.voiceEngine = v)),
                  'Own: a speech recogniser in the app (Vosk), limited to the radio vocabulary - it hears only radio words; the model (about 40 MB) loads at the first transmission and then works offline. Browser: the speech recognition of Chrome, Edge or Safari (online, any English).',
                ],
                ['Speech model', modelRow(), 'For the own speech recogniser'],
                ...(opts.corrections
                  ? [['Learnt corrections', correctionsRow(), 'Words the speech recogniser keeps getting wrong for you: learnt when you correct a recognised instruction (edited before sending, or sent again corrected within 30 s), used after 3 corrections'] as [string, HTMLElement, string?]]
                  : []),
                ['Recognition accent', select(settings.voiceLang, VOICE_LANGS, (v) => (settings.voiceLang = v)), 'For the browser\'s speech recognition'],
              ] as [string, HTMLElement, string?][])),
          ),
          ]),
      section(
        'Control',
        [
          'Instructions',
          modeRow(),
          'Both: type, speak, or use the menus and the quick-action bar; the lists fill in from the radio. Realistic (Beta): instructions only by voice (MIC or a push-to-talk key) - no command line, no quick-action bar, the menus give no instructions (except a DCL / PDC on Delivery), and you keep the lists by hand like on a real strip board: request, ground state, clearance flag, cleared-to and landing clearance. Only text: coming later.',
        ],
        [
          'Pause on incidents',
          select(settings.pauseOn, [
            ['off', 'Never'],
            ['serious', 'Collision, incursion'],
            ['all', 'Also go-arounds'],
          ], (v) => (settings.pauseOn = v)),
          'The simulation pauses by itself when something goes wrong, so that you can look at what happened: never (default), on a collision or a runway incursion, or also on a go-around you did not instruct. Space (or >) continues',
        ],
      ),
      section(
        'Traffic',
        [
          'Traffic density',
          levelSlider(DENSITIES.map((d) => d.label), densityIndex(settings.density), (i) => {
            settings.density = DENSITIES[i].value;
            changed();
          }).el,
          'Applies to new traffic from now on',
        ],
        [
          'Traffic by time of day',
          dailyTrafficBox(),
          'Off (default): the density applies all day. On: the traffic follows the clock at the airport (local time) - the density is that of its busy hours: the morning wave of departures, the evening wave of arrivals, quiet hours and little or nothing at night (San Diego: no departures 2330-0630; Leipzig/Halle and Cologne/Bonn: the cargo hub at night, almost only freighters). Changes this session from now on and is kept for new sessions (a scenario code brings its own: D)',
        ],
        [
          'VFR flights',
          vfrTrafficBox(),
          'Normal (default): at airports with VFR data (Stuttgart, Sylt, Jackson Hole) light aircraft fly VFR between 07:00 and 20:00 local time - departures and arrivals via the reporting points of the control zone, circuits with touch-and-go (now and then a stop-and-go or a low approach) and local flights that come back later. They call Tower outside the zone and Ground on the GA apron. Few: half as many, Many: twice as many. Changes this session from now on and is kept for new sessions (a scenario code brings its own: V, V1 few, V3 many)',
        ],
        ...(opts.session
          ? ([
            [
              'Traffic mix',
              levelSlider(MIXES.map((m) => m.label), mixIndex(opts.session.mix()), (i) => opts.session!.setMix(MIXES[i].value)).el,
              'This session only (a scenario code brings its own): more departures or more arrivals - a departure rush has 1.6 times the departures of the density and half its arrivals, an arrival rush the other way round. Applies to new traffic from now on',
            ],
            [
              'Wide-bodies',
              levelSlider(HEAVY_SHARES.map((x, i) => (i ? `${Math.round(x.share * 100)} %` : 'Normal')), opts.session.heavyLevel(), (i) => opts.session!.setHeavyLevel(i)).el,
              'This session only (a scenario code brings its own): the share of new flights that are wide-bodies (heavy wake turbulence category) - Normal: the fleets of the operators; 10-50 %: that share on top of them, while a stand for one is free. Applies to new traffic from now on',
            ],
          ] as [string, HTMLElement, string?][])
          : []),
        [
          'Slot regulations',
          select(settings.slots, SLOT_LEVELS.map((l) => [l.value, l.label] as [typeof l.value, string]), (v) => (settings.slots = v)),
          'ATFM slots (in Europe from the Network Manager): how many departures have a CTOT (take-off from 5 minutes before to 10 minutes after it; at US airports an EDCT from the Command Center, 5 minutes either side) - None, Some (about 1 in 8, default) or Many (about 1 in 3, a busy summer day). Applies to new departures',
        ],
        [
          'Special events',
          levelSlider(EVENT_LEVELS.map((e) => e.label), settings.eventLevel, (i) => {
            settings.eventLevel = i;
            changed();
          }).el,
          'Medical emergencies, rejected take-offs, engine start problems, blocked taxiways and bird strikes: never, very rare ... often',
        ],
      ),
      section(
        'Crews and radio',
        [
          'Pilot reminders',
          select(settings.pilotReminders, PILOT_REMINDERS.map((p) => [p.value, p.label] as [typeof p.value, string]), (v) => (settings.pilotReminders = v)),
          'How soon a crew (or a vehicle driver) calls again when you do not answer: Patient after 2-3 minutes, Normal after 60-90 s (default), Impatient after 30-45 s - up to five calls. The waiting times before a reminder at the holding point, lined up or holding short change the same way',
        ],
        [
          'Wrong read-backs',
          check('wrongReadbacks'),
          'On (default): now and then a crew reads back the squawk (two digits swapped) or the initial climb of its clearance wrongly - in the Realistic mode also a heading or a level on the radar; listen and correct it. Off: every read-back is right. (A wrong holding point is one of the crew mistakes below.)',
        ],
        [
          'Crew mistakes on the ground',
          check('crewMistakes'),
          'Off unless you switch it on: now and then a crew reads back the wrong holding point in a taxi clearance (correct it within 40 s) or a wrong frequency (20 s), or leaves "hold short of runway" out of its read-back (ask for it: "read back hold short instructions"), and with special events a crew takes a wrong turn and reports it',
        ],
        [
          'Radio mishaps',
          check('radioMishaps'),
          'Off unless you switch it on: now and then two pilots call at the same moment and block each other (a squeal - answer "blocked, say again"; unanswered they call again after a few seconds), and a crew asks you to say a long instruction again',
        ],
      ),
      section(
        'Weather and procedures',
        [
          'Wind changes',
          check('windChanges'),
          'On (default): the wind turns and freshens slowly during a session, towards each new weather report (every 30 minutes) - the ATIS and the runway in use may need a change. Off: the wind stays as it is (you can still set it in the ATIS). Switched on again, it changes from the next weather report on',
        ],
        [
          'Stop bars',
          select(settings.stopBars, [
            ['clearance', 'Switched by your clearances'],
            ['manual', 'Switched by hand'],
          ], (v) => {
            settings.stopBars = v as typeof settings.stopBars;
            changed();
          }),
          'Low visibility procedures: the red stop bars at the runway holding points. Your line-up and crossing clearances switch them off (as with an A-SMGCS), or you switch each one by hand with a click on it on the ground scope. Crews never pass a lit bar',
        ],
      ),
      section(
        'Performance',
        [
          'Overlay',
          select(settings.perfOverlay ? 'on' : 'off', [
            ['off', 'Off'],
            ['on', 'Frame rate on the scope'],
          ], (v) => (settings.perfOverlay = v === 'on')),
          'A small line at the top left of the scope: frames per second, frame time, simulation and drawing time',
        ],
        ['Statistics', perfButton(), 'Live statistics of the app: frame rate, frame times, slow frames, simulation and drawing time, real simulation rate, aircraft, canvas size, memory (F6)'],
      ),
      h('div.actions', {}, reset, close),
    ),
  );
  const overlay = h('div.overlay', {}, dialog);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') overlay.remove();
  });
  close.addEventListener('click', () => overlay.remove());
  reset.addEventListener('click', () => {
    const keep = { airport: settings.airport, position: settings.position };
    Object.assign(settings, defaultSettings(), keep);
    changed();
    overlay.remove();
    showSettings(sim, settings, apply, opts);
  });
  document.body.append(overlay);
  close.focus();
}
