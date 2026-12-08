/**
 * Game options the controller chooses in the settings (and can change during a session): how patient the crews
 * are and how many departures have a slot. The default of each is the simulator's standard behaviour, so a session
 * that does not set them (an older saved session, a tutorial) runs as before. They are part of the session's
 * configuration (SimConfig); a change during a session goes through `perform()` (session.ts), so a saved session
 * replays it.
 */

/** How soon crews (and vehicle drivers) call again when you do not answer them. */
export type PilotReminders = 'patient' | 'normal' | 'impatient';

/** Factor on the waiting times of the crews before they call again (normal: 60-89 s, see `reminderInterval`). */
export const PILOT_REMINDERS: { value: PilotReminders; label: string; factor: number }[] = [
  { value: 'patient', label: 'Patient', factor: 2 },
  { value: 'normal', label: 'Normal', factor: 1 },
  { value: 'impatient', label: 'Impatient', factor: 0.5 },
];

/** ATFM slot regulations: how many departures get a CTOT. */
export type SlotLevel = 'none' | 'normal' | 'many';

/** Share of the departures with a CTOT. */
export const SLOT_LEVELS: { value: SlotLevel; label: string; share: number }[] = [
  { value: 'none', label: 'None', share: 0 },
  { value: 'normal', label: 'Some', share: 0.12 },
  { value: 'many', label: 'Many', share: 0.3 },
];

/** Factor on the reminder intervals for an option value (none or unknown: normal). */
export function reminderFactor(value: PilotReminders | undefined): number {
  return PILOT_REMINDERS.find((p) => p.value === value)?.factor ?? 1;
}

/** Share of the departures with a CTOT for an option value (none or unknown: normal). */
export function slotShare(value: SlotLevel | undefined): number {
  return (SLOT_LEVELS.find((s) => s.value === value) ?? SLOT_LEVELS[1]).share;
}

/**
 * How long a crew or a vehicle driver waits for an answer before calling again (s): 60-89 s, each callsign
 * differently, times the factor of the option.
 */
export function reminderInterval(value: PilotReminders | undefined, callsign: string): number {
  return (60 + (callsign.charCodeAt(callsign.length - 1) % 30)) * reminderFactor(value);
}
