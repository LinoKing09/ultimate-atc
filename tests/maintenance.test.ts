import { describe, expect, it } from 'vitest';
import { parseMaintenance } from '../src/ui/maintenance';
import status from '../public/maintenance.json';

describe('maintenance notice', () => {
  it('public/maintenance.json is a valid status', () => {
    const s = parseMaintenance(status);
    expect(s).toBeDefined();
    expect(typeof s!.active).toBe('boolean');
  });

  it('reads active and message, rejects other files', () => {
    expect(parseMaintenance({ active: true, message: ' Work in progress ' })).toEqual({ active: true, message: 'Work in progress' });
    expect(parseMaintenance({ active: false })).toEqual({ active: false });
    expect(parseMaintenance({ active: 'yes' })).toBeUndefined();
    expect(parseMaintenance(null)).toBeUndefined();
  });
});
