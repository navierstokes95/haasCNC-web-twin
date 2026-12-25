import type { Mode } from '../cnc/types'

// MDI unit, small address layout for machining centers. Each pair is the
// plain character and the one entered after SHIFT.
export const addressKeys: [string, string][] = [
  ['O', 'P'],
  ['N', 'Q'],
  ['G', 'R'],
  ['7', 'A'],
  ['8', 'B'],
  ['9', 'C'],
  ['X', 'U'],
  ['Y', 'V'],
  ['Z', 'W'],
  ['4', '['],
  ['5', ']'],
  ['6', 'SP'],
  ['M', 'I'],
  ['S', 'J'],
  ['T', 'K'],
  ['1', ','],
  ['2', '#'],
  ['3', '='],
  ['F', 'L'],
  ['H', 'D'],
  ['EOB', 'E'],
  ['-', '+'],
  ['0', '*'],
  ['.', '/'],
]
export const functionKeys = ['POS', 'PROG', 'OFS/SET', 'SYSTEM', 'MESSAGE', 'GRAPH']
export const editKeys = ['SHIFT', 'CAN', 'INPUT', 'ALTER', 'INSERT', 'DELETE']
export const cursorKeys = ['PAGE UP', 'UP', 'HELP', 'LEFT', 'DOWN', 'RIGHT', 'PAGE DOWN', '', 'RESET']
export const modeKeys: Record<string, Mode> = {
  EDIT: 'EDIT',
  MEM: 'MEM',
  MDI: 'MDI',
  HANDLE: 'HND',
  JOG: 'JOG',
  RAPID: 'RAPID',
  'ZERO RTN': 'ZERO',
}
export const switchKeys = ['SBK', 'BDT', 'OPT STOP', 'DRY RUN', 'M/C LOCK', 'Z LOCK']
export const machineKeys = ['SP CW', 'SP STOP', 'SP CCW', 'COOLANT', 'WORK LIGHT', 'CHIP CONV']
export const rapidKeys = ['RAPID F1', 'RAPID 25', 'RAPID 50', 'RAPID 100']
export const axisKeys = ['+Y', '+Z', '', '-X', '', '+X', '-Y', '-Z', '']
export const multipliers = ['×1', '×10', '×100']
export const modeNames: Record<Mode, string> = {
  EDIT: 'EDIT',
  LIST: 'EDIT',
  MEM: 'MEM',
  MDI: 'MDI',
  HND: 'HND',
  JOG: 'JOG',
  RAPID: 'RPD',
  ZERO: 'REF',
}

const descriptions: Record<string, string> = {
  'POWER ON': 'Turn the control on',
  'POWER OFF': 'Turn the control off',
  'EMERGENCY STOP': 'Emergency stop / release',
  'CYCLE START': 'Start or resume (Ctrl + Enter)',
  'FEED HOLD': 'Stop the feed (Space)',
  RESET: 'Cancel the program or clear an alarm (Esc)',
  POS: 'Position screen',
  PROG: 'Program screen',
  'OFS/SET': 'Tool offsets, settings and work zeros',
  SYSTEM: 'Parameters and diagnosis',
  MESSAGE: 'Alarms, messages and history',
  GRAPH: 'Toolpath graphics',
  SHIFT: 'Enter the small character of the next key',
  CAN: 'Delete the last typed character',
  INPUT: 'Store the typed value',
  ALTER: 'Replace the word at the cursor',
  INSERT: 'Insert the typed words after the cursor',
  DELETE: 'Delete the word at the cursor',
  EOB: 'End of block',
  HELP: 'Operator guide (?)',
  EDIT: 'Edit programs in memory',
  MEM: 'Run a program from memory',
  MDI: 'Manual data input',
  HANDLE: 'Move the selected axis with the handwheel',
  JOG: 'Move an axis while its key is held',
  RAPID: 'Move an axis at the rapid rate while its key is held',
  'ZERO RTN': 'Return an axis to the reference position with its + key',
  SBK: 'Single block: stop after each block',
  BDT: 'Block delete: skip blocks that start with /',
  'OPT STOP': 'Stop at M01',
  'DRY RUN': 'Replace the programmed feed with the jog feed',
  'M/C LOCK': 'Machine lock: run the display without moving the axes',
  'Z LOCK': 'Lock the Z axis only',
  'SP CW': 'Spindle clockwise in a manual mode',
  'SP STOP': 'Stop the spindle',
  'SP CCW': 'Spindle counterclockwise in a manual mode',
  COOLANT: 'Coolant on / off',
  'WORK LIGHT': 'Interior light on / off',
  'CHIP CONV': 'Chip conveyor on / off',
  'PROTECT KEY': 'Key switch: protect the programs and parameters',
}
export function explainKey(key: string) {
  if (descriptions[key]) return descriptions[key]
  if (/^[+-][XYZ]$/.test(key)) return 'Move ' + key[1] + ' in the ' + key[0] + ' direction'
  if (key.startsWith('RAPID '))
    return 'Rapid override ' + (key === 'RAPID F1' ? 'F0 (1 %)' : key.slice(6) + ' %')
  return key
}
