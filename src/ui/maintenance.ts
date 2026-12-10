import { h } from './dom';

/**
 * Maintenance notice on the start screen: while work on the simulator is in progress, public/maintenance.json says
 * "active": true and the Connect screen shows a yellow box with a spinning circle in its top right corner. The file is
 * served with the site and read when the start screen opens, so switching it needs no change to the code.
 */
export interface MaintenanceStatus {
  active: boolean;
  /** A line under "Maintenance ongoing" (optional). */
  message?: string;
}

/** Reads the maintenance status (undefined when the file is missing or not valid, e.g. offline). */
export async function loadMaintenance(url = './maintenance.json'): Promise<MaintenanceStatus | undefined> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return undefined;
    return parseMaintenance(await res.json());
  } catch {
    return undefined;
  }
}

/** The status from the file's JSON (undefined if it is not a status). */
export function parseMaintenance(json: unknown): MaintenanceStatus | undefined {
  const o = json as { active?: unknown; message?: unknown } | null;
  if (!o || typeof o.active !== 'boolean') return undefined;
  return { active: o.active, ...(typeof o.message === 'string' && o.message.trim() ? { message: o.message.trim() } : {}) };
}

/** The box: a spinning circle, "Maintenance ongoing" and the message. */
export function maintenanceBox(status: MaintenanceStatus): HTMLElement {
  return h(
    'div.maintenance-box',
    { role: 'status', 'aria-live': 'polite' },
    h('span.maintenance-spinner', { 'aria-hidden': 'true' }),
    h('span.maintenance-text', {}, h('span.maintenance-title', { text: 'Maintenance ongoing' }), status.message ? h('span.maintenance-message', { text: status.message }) : null),
  );
}

/** Shows the box in `parent` (the start screen) once the status has been read, if maintenance is active. */
export function showMaintenance(parent: HTMLElement): void {
  void loadMaintenance().then((s) => {
    if (s?.active && parent.isConnected && !parent.querySelector('.maintenance-box')) parent.append(maintenanceBox(s));
  });
}
