import type { Mode } from '../cnc/types'

// MDI unit of the machine in the reference photos. x and y are the position on
// a 1200 x 800 plate measured from the photo. col and row place the key in the
// compact grid used on phones, where CTRL and ALT are left out.
export type MdiKey = {
  name: string
  // Entered after SHIFT.
  small?: string
  x: number
  y: number
  w?: number
  col?: number
  row?: number
  group: 'address' | 'edit' | 'side' | 'cursor' | 'function'
}
const COLUMNS = [132, 217, 302, 387, 505, 592, 682]
const ROWS = [10, 128, 246, 364, 480, 597]
// The first two rows are readable in the photo. The others are assumed.
export const addressKeys: [string, string?][] = [
  ['O', '('],
  ['N', ')'],
  ['G', 'E'],
  ['P', 'C'],
  ['7', 'HOME'],
  ['8', ';'],
  ['9', ':'],
  ['X', 'U'],
  ['Y', 'V'],
  ['Z', 'W'],
  ['Q', '?'],
  ['4', '"'],
  ['5', "'"],
  ['6', '|'],
  ['I'],
  ['J'],
  ['K'],
  ['R', 'A'],
  ['1', '['],
  ['2'],
  ['3', ']'],
  ['M'],
  ['S'],
  ['T'],
  ['L'],
  ['-', '+'],
  ['0', '*'],
  ['.'],
  ['F'],
  ['D'],
  ['H'],
  ['B'],
  ['=', '#'],
  ['EOB'],
]
const at = (
  group: MdiKey['group'],
  name: string,
  x: number,
  y: number,
  col?: number,
  row?: number,
): MdiKey => ({ group, name, x, y, col, row })
export const functionKeys = ['POS', 'PROG', 'OFS/SET', 'SYSTEM', 'MESSAGE', 'GRAPH', 'CUSTOM']
export const mdiKeys: MdiKey[] = [
  at('side', 'RESET', 8, 5, 1, 7),
  at('side', 'ESC', 14, 160, 1, 8),
  at('side', 'TAB', 14, 278, 2, 8),
  at('side', 'SHIFT', 14, 393, 2, 7),
  at('side', 'CTRL', 14, 510),
  at('side', 'ALT', 14, 628),
  ...addressKeys.map(([name, small], i) => ({
    ...at('address', name, COLUMNS[i % 7], ROWS[Math.floor(i / 7)], (i % 7) + 1, Math.floor(i / 7) + 1),
    small,
  })),
  at('edit', 'CAN', COLUMNS[6], ROWS[4], 7, 5),
  { ...at('address', ',', COLUMNS[0], ROWS[5], 1, 6), small: '@' },
  { ...at('address', '/', COLUMNS[1], ROWS[5], 2, 6), small: '&' },
  { ...at('address', 'SPACE', COLUMNS[2], ROWS[5], 3, 6), w: 2 },
  at('edit', 'ALTER', 802, 10, 3, 7),
  at('edit', 'INSERT', 802, 130, 4, 7),
  at('edit', 'DELETE', 802, 250, 3, 8),
  at('edit', 'INPUT', 802, 490, 4, 8),
  at('cursor', 'HELP', 1015, 10, 5, 8),
  at('cursor', 'MENU', 1105, 10, 6, 8),
  at('cursor', 'PAGE UP', 925, 160, 5, 6),
  at('cursor', 'PAGE DOWN', 925, 280, 7, 6),
  at('cursor', 'WINDOW', 1105, 255, 7, 8),
  at('cursor', 'LEFT', 925, 435, 5, 7),
  at('cursor', 'UP', 1015, 375, 6, 6),
  at('cursor', 'DOWN', 1015, 500, 6, 7),
  at('cursor', 'RIGHT', 1105, 440, 7, 7),
  ...functionKeys.map((name, i) => at('function', name, 570 + 89 * i, 650, i + 1, 9)),
]
export const modeKeys: Record<string, Mode> = {
  EDIT: 'EDIT',
  MEM: 'MEM',
  MDI: 'MDI',
  HANDLE: 'HND',
  JOG: 'JOG',
  RAPID: 'RAPID',
  'ZERO RTN': 'ZERO',
}
export const rapidKeys = ['RAPID F1', 'RAPID 25', 'RAPID 50', 'RAPID 100']
// Blocks of the operator panel as they are arranged in the photo. '' is an
// empty place and '?' a key whose legend is not readable there. The names are
// the usual ones, so the assignment to the places is an assumption.
export const operatorBlocks = {
  modes: ['EDIT', 'MDI', 'MEM', 'HANDLE', 'JOG', 'RAPID', '?red', 'ZERO RTN', '?', '', '?', ''],
  switches: [
    'SBK',
    'BDT',
    'OPT STOP',
    'DRY RUN',
    'M/C LOCK',
    'Z LOCK',
    'WORK LIGHT',
    '?',
    '?',
    '?',
    '?',
    '?',
  ],
  machine: ['SP CW', 'SP STOP', 'SP CCW', 'COOLANT', 'CHIP CONV', '?'],
  rapid: [...rapidKeys, '?', '?'],
  axes: ['-X', '+X', '-Y', '+Y', '', '-Z', '+Z', ''],
}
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
  ESC: 'Clear the typed text or leave the operation soft keys',
  TAB: 'Move the cursor to the next item',
  CTRL: 'No function in the simulator',
  ALT: 'No function in the simulator',
  MENU: 'No function in the simulator',
  CUSTOM: 'No function in the simulator',
  WINDOW: 'Change the active half of the screen',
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
