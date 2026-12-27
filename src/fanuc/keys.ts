import type { Mode } from '../cnc/types'

// MDI unit, read key by key from photos of a real i-CUT 4000. The numbers in
// `mdiKeys` are the upper left corners of the keys in the photo. col and row
// place a key in the compact grid used on phones, which leaves out CTRL and ALT.
export type MdiKey = {
  name: string
  // Entered after SHIFT.
  small?: string
  // Position and size in percent of the plate.
  x: number
  y: number
  w: number
  col?: number
  row?: number
  span?: number
  group: 'address' | 'edit' | 'side' | 'cursor' | 'function'
}
const PLATE = { x: 12, y: 380, w: 1391, h: 786 }
const at = (
  group: MdiKey['group'],
  name: string,
  x: number,
  y: number,
  col?: number,
  row?: number,
  width = 76,
): MdiKey => ({
  group,
  name,
  x: ((x - PLATE.x) / PLATE.w) * 100,
  y: ((y - PLATE.y) / PLATE.h) * 100,
  w: (width / PLATE.w) * 100,
  col,
  row,
})
const COLUMNS = [238, 329, 420, 511, 633, 723, 811]
const ROWS = [484, 576, 669, 762, 854, 947]
// Large character, then the small one above it.
const addressKeys: [string, string?][][] = [
  [
    ['O', '('],
    ['N', ')'],
    ['G', 'E'],
    ['P', 'C'],
    ['7', 'HOME'],
    ['8', ';'],
    ['9', ':'],
  ],
  [
    ['X', 'U'],
    ['Y', 'V'],
    ['Z', 'W'],
    ['Q', '?'],
    ['4', '"'],
    ['5', "'"],
    ['6', '|'],
  ],
  [
    ['I', ','],
    ['J', 'A'],
    ['K', '@'],
    ['R', '-'],
    ['1', 'END'],
    ['2', '{'],
    ['3', '}'],
  ],
  [
    ['M', '#'],
    ['S', '='],
    ['T', '*'],
    ['L', '+'],
    ['-', '^'],
    ['0', '<'],
    ['.', '>'],
  ],
  [['F', '['], ['D', ']'], ['H', '&'], ['B', '%'], ['/', '`'], ['EOB']],
  [
    ['~', '\\'],
    ['!', '$'],
  ],
]
export const functionKeys = ['POS', 'PROG', 'OFS/SET', 'MESSAGE', 'GRAPH', 'CUSTOM', 'SYSTEM']
export const mdiKeys: MdiKey[] = [
  at('side', 'RESET', 113, 486, 1, 7),
  at('side', 'ESC', 113, 607, 1, 8),
  at('side', 'ABC/abc', 114, 700, 2, 8),
  at('side', 'SHIFT', 114, 794, 2, 7),
  at('side', 'CTRL', 115, 886),
  at('side', 'ALT', 116, 978),
  ...addressKeys.flatMap((row, r) =>
    row.map(([name, small], c) => ({ ...at('address', name, COLUMNS[c], ROWS[r], c + 1, r + 1), small })),
  ),
  at('edit', 'CAN', COLUMNS[6], ROWS[4], 7, 5),
  { ...at('address', 'SPACE', COLUMNS[2], ROWS[5], 3, 6, 165), span: 2 },
  { ...at('edit', 'ALTER', 931, 482, 3, 7), small: 'CALC' },
  at('edit', 'INSERT', 931, 574, 4, 7),
  at('edit', 'DELETE', 931, 667, 3, 8),
  at('edit', 'INPUT', 932, 851, 4, 8),
  at('cursor', 'HELP', 1141, 481, 6, 8),
  at('cursor', 'MENU', 1230, 481, 7, 8),
  at('cursor', 'PAGE UP', 1052, 596, 5, 6),
  at('cursor', 'PAGE DOWN', 1052, 688, 7, 6),
  at('cursor', 'TAB', 1230, 663, 5, 8),
  at('cursor', 'LEFT', 1053, 802, 5, 7),
  at('cursor', 'UP', 1142, 756, 6, 6),
  at('cursor', 'DOWN', 1142, 848, 6, 7),
  at('cursor', 'RIGHT', 1231, 801, 7, 7),
  ...functionKeys.map((name, i) => at('function', name, 697 + 89 * i, 970, i + 1, 9)),
]
export const smallLegend: Record<string, string> = { '\\': '\\¥' }

// Operator panel, also read from the photos. x and y are the centers of the
// keys in percent of the square plate.
export type OperatorKey = { name: string; label: string; x: number; y: number }
const xs = {
  a: [7.5, 14.8, 22.1],
  b: [32, 39.4, 46.6],
  c: [56.7, 64, 71.2],
  d: [81.5, 88.7],
  axis: [38.3, 45.4, 52.5, 59.6],
}
const row = (y: number, columns: number[], names: string[]): OperatorKey[] =>
  names.flatMap((name, i) => {
    const label = name.replace(/^(SP|RAPID|MAG) (?=.)/, '').replace(' KEY', '')
    return name ? [{ name, label: name === 'ORT' ? 'ORT.' : label, x: columns[i], y }] : []
  })
export const switchKeys = [
  ...row(24, xs.b, ['MEMORY', 'MDI', 'JOG/H']),
  ...row(32.1, xs.b, ['EDIT', 'DNC', 'REF']),
  ...row(39.8, xs.a, ['S BLOCK', 'OPT STOP', 'BL SKIP']),
  ...row(47.4, xs.a, ['DOOR', 'FLOOD', 'GUN']),
  ...row(39.8, xs.b, ['SP STOP', 'SP START', 'SELECT']),
  ...row(47.4, xs.b, ['', 'ORT', '']),
  ...row(24, xs.c, ['DRY RUN', 'MC LOCK', 'Z LOCK']),
  ...row(32.1, xs.c, ['PRG RST', 'H-INT', 'AIR']),
  ...row(39.8, xs.c, ['THROUGH', 'JET', 'BED']),
  ...row(47.4, xs.c, ['CHIP', 'AP OFF', 'LIGHT']),
  ...row(32.1, xs.d, ['MAG -', 'MAG +']),
  ...row(39.8, xs.d, ['ECO', 'SMART']),
  ...row(47.4, xs.d, ['F1 KEY', 'T-MNT']),
]
export const axisKeys = [
  ...row(61.8, xs.axis, ['-4', '+4', '-5', '+5']),
  ...row(68.8, xs.axis, ['', '-Y', '', '+Z']),
  ...row(75.8, xs.axis, ['+X', 'RAPID', '-X', '']),
  ...row(82.6, xs.axis, ['', '+Y', '', '-Z']),
  ...row(89.7, xs.axis, ['RAPID 1%', 'RAPID 25%', 'RAPID 50%', 'RAPID 100%']),
]
export const operatorKeys = [...switchKeys, ...axisKeys]
export const modeKeys: Record<string, Mode> = {
  MEMORY: 'MEM',
  MDI: 'MDI',
  EDIT: 'EDIT',
  REF: 'ZERO',
}
// Keys of the real panel whose function is not simulated.
export const inertKeys: Record<string, string> = {
  CTRL: 'CTRL',
  ALT: 'ALT',
  MENU: 'The menu key',
  CUSTOM: 'CUSTOM',
  CALC: 'CALC',
  DNC: 'DNC operation',
  GUN: 'The coolant gun',
  SELECT: 'SELECT',
  'PRG RST': 'Program restart',
  'H-INT': 'Handle interrupt',
  AIR: 'Air blow',
  THROUGH: 'Coolant through the spindle',
  JET: 'Jet coolant',
  BED: 'Bed flushing',
  'AP OFF': 'Automatic power off',
  ECO: 'ECO',
  SMART: 'SMART',
  'F1 KEY': 'F1',
  'T-MNT': 'Tool monitoring',
  STANDBY: 'Standby and buzzer off',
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
  'PANEL RESET': 'Cancel the program or clear an alarm',
  POS: 'Position screen',
  PROG: 'Program screen',
  'OFS/SET': 'Tool offsets, settings and work zeros',
  SYSTEM: 'Parameters and diagnosis',
  MESSAGE: 'Alarms, messages and history',
  GRAPH: 'Toolpath graphics',
  SHIFT: 'Enter the small character of the next key',
  'ABC/abc': 'Lower case letters in comments on / off',
  CAN: 'Delete the last typed character',
  INPUT: 'Store the typed value',
  ALTER: 'Replace the word at the cursor',
  INSERT: 'Insert the typed words after the cursor',
  DELETE: 'Delete the word at the cursor',
  EOB: 'End of block',
  HELP: 'Operator guide (?)',
  ESC: 'Clear the typed text or leave the operation soft keys',
  TAB: 'Move the cursor to the next item',
  MEMORY: 'Run a program from memory',
  MDI: 'Manual data input',
  EDIT: 'Edit programs in memory',
  'JOG/H': 'Jog. Press again to change between jog and handle',
  REF: 'Return an axis to the reference position with its + key',
  'S BLOCK': 'Single block: stop after each block',
  'OPT STOP': 'Stop at M01',
  'BL SKIP': 'Block skip: skip blocks that start with /',
  DOOR: 'Open or close the door',
  FLOOD: 'Flood coolant on / off',
  'SP STOP': 'Stop the spindle',
  'SP START': 'Start the spindle in a manual mode',
  ORT: 'Stop the spindle at its orientation angle',
  'DRY RUN': 'Replace the programmed feed with the jog feed',
  'MC LOCK': 'Machine lock: run the display without moving the axes',
  'Z LOCK': 'Lock the Z axis only',
  CHIP: 'Chip conveyor on / off',
  LIGHT: 'Interior light on / off',
  'MAG -': 'Change to the previous tool in a manual mode',
  'MAG +': 'Change to the next tool in a manual mode',
  RAPID: 'Rapid traverse on / off for the axis keys',
  'PROTECT KEY': 'Key switch: protect the programs and parameters',
}
export function explainKey(key: string) {
  if (descriptions[key]) return descriptions[key]
  if (inertKeys[key]) return inertKeys[key] + ' is not simulated'
  if (/^[+-][XYZ]$/.test(key)) return 'Move ' + key[1] + ' in the ' + key[0] + ' direction'
  if (/^[+-][45]$/.test(key)) return 'Axis ' + key[1] + ' is not fitted'
  if (key.startsWith('RAPID ')) return 'Rapid override ' + key.slice(6)
  return key
}
