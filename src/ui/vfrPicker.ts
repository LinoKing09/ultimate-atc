import { VFR_AMOUNTS, type VfrAmount } from '../core/levels';
import { segmented, type Picker } from './pickers';

/** The choice of the option "VFR flights": off, or how many. */
export type VfrChoice = 'off' | VfrAmount;

/** VFR flights: Off, Few, Normal, Many (Connect dialog, settings, scenario builder). */
export function vfrPicker(on: boolean, amount: VfrAmount | undefined, onChange: (on: boolean, amount: VfrAmount) => void): Picker<VfrChoice> {
  let last: VfrAmount = amount ?? 'normal';
  return segmented<VfrChoice>([{ value: 'off', label: 'Off' }, ...VFR_AMOUNTS.map((a) => ({ value: a.value, label: a.label }))], on ? last : 'off', (v) => {
    if (v !== 'off') last = v;
    onChange(v !== 'off', last);
  });
}

/** The picker value of an on/off and an amount. */
export function vfrChoice(on: boolean | undefined, amount: VfrAmount | undefined): VfrChoice {
  return on ? (amount ?? 'normal') : 'off';
}
