// Keys and positions of the keypads, read from photos of real pendants. The
// mill and the lathe differ in the jog keys, one row of functions and two mode keys.
const modeRows = (forward: string, reverse: string) => [
  ['EDIT', 'INSERT', 'ALTER', 'DELETE', 'UNDO'],
  ['MEMORY', 'SINGLE BLOCK', 'GRAPHICS', 'OPTION STOP', 'BLOCK DELETE'],
  ['MDI', 'COOLANT', 'HANDLE SCROLL', forward, reverse],
  ['HANDLE JOG', '.0001 .1', '.001 1.', '.01 10.', '.1 100.'],
  ['ZERO RETURN', 'ALL', 'ORIGIN', 'SINGLE', 'HOME G28'],
  ['LIST PROGRAM', 'SELECT PROGRAM', 'BACK', 'FORWARD', 'ERASE PROGRAM'],
]
export const modes = modeRows('ATC FWD', 'ATC REV')
export const displayKeys = [
  'PROGRAM',
  'POSITION',
  'OFFSET',
  'CURRENT COMMANDS',
  'ALARMS',
  'DIAGNOSTIC',
  'SETTING',
  'HELP',
]
export const cursorKeys = ['HOME', 'UP', 'PAGE UP', 'LEFT', '', 'RIGHT', 'END', 'DOWN', 'PAGE DOWN']
export const resets = ['RESET', 'POWER UP', 'RECOVER']
const functions = ['F1', 'F2', 'F3', 'F4']
const millJogs = [
  'CHIP FWD',
  '+A/C',
  '+Z',
  '-Y',
  'CLNT UP',
  'CHIP STOP',
  '+X',
  'JOG LOCK',
  '-X',
  'CLNT DOWN',
  'CHIP REV',
  '+Y',
  '-Z',
  '-A/C',
  'AUX CLNT',
]
const latheJogs = [
  'TS LEFT',
  '-C',
  '+X',
  '+Y',
  'CHIP FWD',
  'TS RAPID',
  '-Z',
  'RAPID',
  '+Z',
  'CHIP STOP',
  'TS RIGHT',
  '-Y',
  '-X',
  '+C',
  'CHIP REV',
]
export const overrides = [
  '-10% FEEDRATE',
  '100% FEEDRATE',
  '+10% FEEDRATE',
  'HANDLE FEED',
  '-10% SPINDLE',
  '100% SPINDLE',
  '+10% SPINDLE',
  'HANDLE SPINDLE',
  'FWD',
  'STOP',
  'REV',
  '',
  '5% RAPID',
  '25% RAPID',
  '50% RAPID',
  '100% RAPID',
]
export const letters = ['SHIFT', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ;()']
export const numbers = [...'789456123-0.', 'CANCEL', 'SPACE', 'ENTER']
// Every group of keys, in the order of the panel.
const keypad = (functions: string[], modes: string[][], jogs: string[]): Record<string, string[]> => ({
  resets,
  functions,
  'display-keys': displayKeys,
  cursor: cursorKeys,
  modes: modes.flat(),
  jogs,
  overrides,
  letters,
  numbers,
})
const millKeypad = keypad(
  [...functions, 'TOOL OFFSET MEASURE', 'NEXT TOOL', 'TOOL RELEASE', 'PART ZERO SET'],
  modes,
  millJogs,
)
const latheKeypad = keypad(
  [...functions, 'X DIAMETER MEASURE', 'NEXT TOOL', 'X/Z', 'Z FACE MEASURE'],
  modeRows('TURRET FWD', 'TURRET REV'),
  latheJogs,
)
export const keypadOf = (lathe: boolean) => (lathe ? latheKeypad : millKeypad)
export const shifted: Record<string, string> = {
  '0': '=',
  '1': '*',
  '2': "'",
  '3': '?',
  '4': '%',
  '5': '$',
  '6': '!',
  '7': '&',
  '8': '@',
  '9': ':',
  '-': '+',
  '.': '#',
  ';': '/',
  '(': '[',
  ')': ']',
}
// Key centers in the photo, the distance between keys and the key size.
type Layout = { cols: number; x: number; y: number; dx: number; dy: number; w: number; h: number }
const PAD = { x: 19, y: 22, w: 1442, h: 911 }
const layouts: Record<string, Layout> = {
  resets: { cols: 4, x: 63, y: 57, dx: 108.7, dy: 0, w: 88, h: 62 },
  functions: { cols: 4, x: 63, y: 160, dx: 108.7, dy: 77, w: 88, h: 65 },
  'display-keys': { cols: 4, x: 520, y: 89, dx: 107.7, dy: 88, w: 88, h: 65 },
  cursor: { cols: 3, x: 583, y: 289, dx: 99.5, dy: 86, w: 64, h: 65 },
  modes: { cols: 5, x: 968.5, y: 55, dx: 111.7, dy: 82, w: 90, h: 65 },
  jogs: { cols: 5, x: 62, y: 342, dx: 83.7, dy: 83, w: 64, h: 65 },
  overrides: { cols: 4, x: 71, y: 651, dx: 108, dy: 82.7, w: 88, h: 65 },
  letters: { cols: 6, x: 523, y: 569, dx: 106.8, dy: 82.7, w: 88, h: 65 },
  numbers: { cols: 3, x: 1188, y: 569, dx: 111, dy: 82.7, w: 88, h: 65 },
}
// Place of a key in percent of the keypad.
export function keyBox(group: string, index: number) {
  const l = layouts[group]
  const col = index % l.cols
  let x = l.x + col * l.dx,
    w = l.w
  // RESET is two keys wide. The mode keys point to the row that belongs to them.
  if (group === 'resets') [x, w] = index ? [l.x + (index + 1) * l.dx, l.w] : [l.x + l.dx / 2, 196]
  if (group === 'modes' && !col) [x, w] = [954, 78]
  const y = l.y + Math.floor(index / l.cols) * l.dy
  return {
    x: ((x - w / 2 - PAD.x) / PAD.w) * 100,
    y: ((y - l.h / 2 - PAD.y) / PAD.h) * 100,
    w: (w / PAD.w) * 100,
    h: (l.h / PAD.h) * 100,
  }
}
// Legends with a symbol: the shape and the words with their centers, all in a
// 100 x 100 box in the middle of the key. A word can have its own size.
type Legend = { mark: string; color?: string; words?: [string, number, number, number?][] }
const legends: Record<string, Legend> = {
  UP: { mark: 'M22 65 50 35 78 65Z' },
  DOWN: { mark: 'M22 35 50 65 78 35Z' },
  LEFT: { mark: 'M35 50 65 22V78Z' },
  RIGHT: { mark: 'M65 50 35 22V78Z' },
  BACK: { mark: 'M22 50 50 26V40H78V60H50V74Z' },
  FORWARD: { mark: 'M78 50 50 26V40H22V60H50V74Z' },
}
const latheLegends: Record<string, Legend> = {
  ...legends,
  'X/Z': {
    mark: 'M27 74 74 26 77 29 30 77Z',
    words: [
      ['X', 25, 30],
      ['Z', 78, 72],
    ],
  },
  'TS LEFT': { mark: 'M20 74 38 64V72H80V76H38V84Z', words: [['TS', 48, 34]] },
  'TS RIGHT': { mark: 'M80 74 62 64V72H20V76H62V84Z', words: [['TS', 48, 34]] },
  '-C': { mark: 'M14 13H44L14 43Z', words: [['-C', 65, 74]] },
  '+X': { mark: 'M26 43 50 17 74 43Z', words: [['+X', 50, 74]] },
  '+Y': { mark: 'M86 13V43L56 13Z', words: [['+Y', 33, 74]] },
  '-Z': { mark: 'M13 50 39 24V76Z', words: [['-Z', 65, 50]] },
  '+Z': { mark: 'M87 50 61 24V76Z', words: [['+Z', 35, 50]] },
  '-Y': { mark: 'M14 87V57L44 87Z', words: [['-Y', 65, 27]] },
  '-X': { mark: 'M26 58 50 84 74 58Z', words: [['-X', 38, 27]] },
  '+C': { mark: 'M86 87V57L56 87Z', words: [['+C', 35, 27]] },
}
const YELLOW = '#f0d21c'
const millLegends: Record<string, Legend> = {
  ...legends,
  '+A/C': {
    mark: 'M15 7H68L7 70V15Q7 7 15 7Z',
    color: YELLOW,
    words: [
      ['-B', 27, 31, 0.7],
      ['+A/C', 54, 80, 0.9],
    ],
  },
  '+Z': { mark: 'M22 46 49 18 76 46Z', words: [['+Z', 47, 78]] },
  '-Y': { mark: 'M47 16H83V53Z', words: [['-Y', 28, 78]] },
  '+X': { mark: 'M12 54 41 26V82Z', words: [['+X', 69, 54]] },
  '-X': { mark: 'M85 54 56 26V82Z', words: [['-X', 27, 54]] },
  '+Y': { mark: 'M16 53V90H53Z', words: [['+Y', 66, 29]] },
  '-Z': { mark: 'M23 62 50 90 77 62Z', words: [['-Z', 49, 28]] },
  '-A/C': {
    mark: 'M85 93H32L93 30V85Q93 93 85 93Z',
    color: YELLOW,
    words: [
      ['-A/C', 42, 24, 0.9],
      ['+B', 73, 73, 0.7],
    ],
  },
}
export const legendOf = (key: string, lathe: boolean): Legend | undefined =>
  (lathe ? latheLegends : millLegends)[key]
const blueKeys = ['POWER UP', 'RECOVER', 'HOME', 'PAGE UP', 'PAGE DOWN', 'END']
export function keyColor(key: string, group: string) {
  if (key === 'RESET') return 'amber'
  if (blueKeys.includes(key) || /^(CHIP|CLNT|TS) |^AUX CLNT$/.test(key)) return 'blue'
  if (group === 'jogs' || group === 'cursor') return 'ivory'
  if (['display-keys', 'overrides', 'numbers'].includes(group)) return 'dark'
  return modes.some((row) => row[0] === key) ? 'modekey' : ''
}
export const keyHelp: Record<string, string> = {
  'POWER ON': 'Turn the power on',
  'POWER OFF': 'Turn the power off',
  'EMERGENCY STOP': 'Emergency stop / release (then RESET)',
  'CYCLE START': 'Start or resume (Ctrl + Enter)',
  'FEED HOLD': 'Feed hold (Space)',
  RESET: 'Cancel the program or clear an alarm (Esc)',
  'POWER UP': 'Home all axes',
  RECOVER: 'Check the tool changer state',
  F1: 'Program list / offset entry',
  F2: 'Program editor',
  F3: 'Show or hide the toolpath',
  F4: 'Enlarge the LCD',
  'TOOL OFFSET MEASURE': 'Set the tool length from the current Z position',
  'NEXT TOOL': 'Change to the next tool',
  'TOOL RELEASE': 'Remove the tool from the spindle, or load the one that was removed',
  'PART ZERO SET': 'Set the work zero of the selected axis at the current position',
  PROGRAM: 'Show the program',
  POSITION: 'Show positions, switch coordinate system',
  OFFSET: 'Switch between tool and work offsets',
  'CURRENT COMMANDS': 'Modal commands and run time',
  ALARMS: 'Alarm history',
  DIAGNOSTIC: 'Show the machine state',
  SETTING: 'Simulator settings',
  HELP: 'Operator guide (?)',
  EDIT: 'Edit mode',
  INSERT: 'Insert after the selected line',
  ALTER: 'Replace the selected line with the input',
  DELETE: 'Delete the selected line',
  UNDO: 'Undo the last edit',
  MEMORY: 'Memory mode',
  'SINGLE BLOCK': 'Run one block at a time',
  GRAPHICS: 'Check the path without moving the machine',
  'OPTION STOP': 'Stop at M01',
  'BLOCK DELETE': 'Skip blocks that start with /',
  MDI: 'Manual data input mode',
  COOLANT: 'Coolant on / off',
  'HANDLE SCROLL': 'Move the cursor with the handle',
  'ATC FWD': 'Change to the next tool',
  'ATC REV': 'Change to the previous tool',
  'HANDLE JOG': 'Handle and jog mode',
  'ZERO RETURN': 'Zero return mode',
  ALL: 'Return all axes to zero',
  ORIGIN: 'Set the selected value to zero',
  SINGLE: 'Return the selected axis to zero',
  'HOME G28': 'Return to machine zero',
  'LIST PROGRAM': 'List programs in memory',
  'SELECT PROGRAM': 'Load the selected program',
  BACK: 'Previous screen',
  FORWARD: 'Next screen',
  'ERASE PROGRAM': 'Erase the program',
  SHIFT: 'Lower case and symbols',
  CANCEL: 'Delete one character',
  SPACE: 'Enter a space',
  ENTER: 'Confirm the input',
  ';': 'End of block (EOB)',
  'CHIP FWD': 'Run the chip auger forward',
  'CHIP STOP': 'Stop the chip auger',
  'CHIP REV': 'Run the chip auger in reverse',
  'JOG LOCK': 'Keep an axis moving after its key is released. Press again to stop',
  FWD: 'Spindle clockwise (type a speed first to set it)',
  STOP: 'Spindle stop',
  REV: 'Spindle counterclockwise (type a speed first to set it)',
  'HANDLE FEED': 'Adjust the feed rate with the handle',
  'HANDLE SPINDLE': 'Adjust the spindle speed with the handle',
  HOME: 'Go to the start',
  END: 'Go to the end',
  'PAGE UP': 'Previous page',
  'PAGE DOWN': 'Next page',
  UP: 'Up',
  DOWN: 'Down',
  LEFT: 'Left',
  RIGHT: 'Right',
}
// Keys with another task on the lathe.
const latheHelp: Record<string, string> = {
  RECOVER: 'Check the turret state',
  'X DIAMETER MEASURE': 'Set the X geometry of the tool. Type the measured diameter first',
  'Z FACE MEASURE':
    'Set the Z geometry of the tool at the current position, or the work zero on the work page',
  'X/Z': 'Switch the handle between X and Z',
  RAPID: 'Rapid speed on / off for the axis keys',
  'NEXT TOOL': 'Index to the next station, or to the number typed',
  'TURRET FWD': 'Index to the next station',
  'TURRET REV': 'Index to the previous station',
  OFFSET: 'Switch between tool geometry, tool wear and work offsets',
  'CHIP FWD': 'Run the chip conveyor forward',
  'CHIP STOP': 'Stop the chip conveyor',
  'CHIP REV': 'Run the chip conveyor in reverse',
  'TS LEFT': 'Hold to move the tailstock quill towards the chuck',
  'TS RIGHT': 'Hold to move the tailstock quill away from the chuck',
  'TS RAPID': 'Rapid speed on / off for the TS keys',
}
export function explanation(key: string, lathe = false) {
  if (lathe && latheHelp[key]) return latheHelp[key]
  if (lathe && /^[+-]Y$/.test(key)) return 'Not fitted on this machine'
  if (keyHelp[key]) return keyHelp[key]
  if (/^[+-][XYZ]$/.test(key)) return 'Jog ' + key[1] + ' in the ' + key[0] + ' direction'
  if (key.includes('A/C')) return 'Rotary axis. Not fitted on this machine'
  if (key.startsWith('CLNT ')) return 'Programmable coolant nozzle. Not fitted on this machine'
  if (key === 'AUX CLNT') return 'Coolant through the spindle. Not fitted on this machine'
  if (/^[+-]C$/.test(key)) return 'Not fitted on this machine'
  if (key.includes('RAPID')) return 'Rapid override ' + key.split(' ')[0]
  if (key.includes('%'))
    return (key.includes('SPINDLE') ? 'Spindle' : 'Feed') + ' override ' + key.split(' ')[0]
  if (key.startsWith('.0') || key.startsWith('.1'))
    return ['0.001', '0.01', '0.1', '1'][modes[3].indexOf(key) - 1] + ' mm per step'
  return key
}
