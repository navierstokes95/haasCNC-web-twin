// Symbols of the keys, drawn after photos of the real panel in a 24 x 24 box.
// `line` is stroked and `fill` is filled. The 3D panel draws the same paths.
export type Symbol = { line?: string; fill?: string }

const circle = (x: number, y: number, r: number) =>
  'M' +
  (x - r) +
  ' ' +
  y +
  'a' +
  r +
  ' ' +
  r +
  ' 0 1 0 ' +
  2 * r +
  ' 0a' +
  r +
  ' ' +
  r +
  ' 0 1 0 ' +
  -2 * r +
  ' 0Z'
const tip = 'M15 4 22 12 15 20Z'
const block = 'M3 4H15M3 20H15'
const sheet = 'M3 4H15L21 12 15 20H3'
const right = 'M4 10.5H10V7.5L15 12 10 16.5V13.5H4Z'
const spindle = 'M4 3V14H12V3M2 14H14V17H2ZM5 17H11V20H5Z'
const start = 'M19 3 23 8 19 13 15 8ZM19 6V10'
const gear =
  circle(8, 12, 4.4) +
  'M8 5.4V7.6M8 16.4V18.6M1.4 12H3.6M12.4 12H14.6M3.3 7.3 4.9 8.9M11.1 15.1 12.7 16.7M3.3 16.7 4.9 15.1M11.1 8.9 12.7 7.3'
const wave = 'M2 14Q4.5 3 8 10T14 14 18 10 22 9'
const arrowUp = 'M12 2 20 11 17.5 13.5 13.8 9.6V22H10.2V9.6L6.5 13.5 4 11Z'
const arrowDown = 'M12 22 20 13 17.5 10.5 13.8 14.4V2H10.2V14.4L6.5 10.5 4 13Z'
const arrowLeft = 'M2 12 11 4 13.5 6.5 9.6 10.2H22V13.8H9.6L13.5 17.5 11 20Z'
const arrowRight = 'M22 12 13 4 10.5 6.5 14.4 10.2H2V13.8H14.4L10.5 17.5 13 20Z'
const hand = 'M8 19 5 13 6.5 12 8.5 14V7H10V12 5H11.6V12 5.6H13.2V12 7H14.8V15L13.5 19Z'

export const panelSymbols: Record<string, Symbol> = {
  MEMORY: { line: block, fill: tip + right },
  MDI: {
    line: block + 'M5 7H14V17H5Z',
    fill: tip + 'M7 15V11L8 11V9H9V11 8H10V11 9H11V11 10H12V14L11 16H8Z',
  },
  'JOG/H': {
    line:
      circle(18, 12, 5) +
      circle(18, 12, 1.4) +
      'M13 11H16.6M19.4 11H23M18 13.4V17' +
      'M3 19 1 13 2 12 3.6 14V6H5V12 4H6.4V12 5H7.8V12 7H9.2V15L8 19Z',
  },
  EDIT: { line: sheet + 'M7 15 13 7 16 9 10 17 7 17ZM12 9 14.6 11' },
  DNC: { line: block + 'M10 6V12M6 8Q6 13 10 13T14 8M10 13V18', fill: tip },
  REF: {
    line: circle(12, 12, 7) + 'M12 2V22M2 12H22',
    fill: 'M12 5A7 7 0 0 0 5 12H12ZM12 19A7 7 0 0 0 19 12H12Z',
  },
  'S BLOCK': { line: block + 'M4 7H14V17H4Z', fill: tip + 'M5 11H9V9L13 12 9 15V13H5Z' },
  'OPT STOP': { line: block + circle(9, 12, 4.4), fill: tip },
  'BL SKIP': { line: block + 'M4 7H14V17H4ZM4 17 14 7', fill: tip },
  DOOR: { line: 'M13 3H22V21H13ZM15 5H20V10H15Z', fill: 'M2 8 5 5V7H11V9H5V11ZM11 16 8 13V15H2V17H8V19Z' },
  FLOOD: { line: 'M9 2V12H15V2M6 13H18M7 15 5 20M10 15 9 21M14 15 15 21M17 15 19 20' },
  GUN: { line: 'M6 6H22V11H20V20H16V11H6ZM13 11V14H16M1 5 4 6.5M1 8.5H4M1 12 4 10.5' },
  'SP STOP': { line: spindle + circle(19, 8, 4.4) + 'M16.4 6H21.6L19 11Z' },
  'SP START': { line: spindle + start },
  SELECT: { fill: 'M5 12 19 3V21Z' },
  ORT: { line: spindle + circle(19, 10, 4), fill: 'M19 8 16.5 3H21.5Z' },
  'DRY RUN': { line: block + 'M3 13 5 8 7 16 9 8 11 16 13 8 14.6 13', fill: tip },
  'MC LOCK': { line: sheet, fill: right },
  'Z LOCK': { line: 'M2 4H12L18 12 12 20H2M19 8H23L19 16H23', fill: 'M3 10.5H8V7.5L13 12 8 16.5V13.5H3Z' },
  'PRG RST': {
    line: block + 'M8 6H15V18H8ZM10 16V8H12Q14 10 12 12H10',
    fill: tip + 'M1 11H4V9L7.5 12 4 15V13H1Z',
  },
  'H-INT': {
    line: hand + 'M2 6V3H22V6M2 18V21H22V18M2 6V18M22 6V18',
    fill: 'M0.4 7 2 4 3.6 7ZM20.4 17 22 20 23.6 17Z',
  },
  AIR: {
    line:
      'M9 2H16V7H9ZM10 7V17L12.5 21 15 17V7M10 11 15 8M10 15 15 12M17 19 20 14 23 16 20 20ZM4 8V13' +
      circle(4, 10.5, 3),
  },
  THROUGH: {
    line: 'M8 5H16V18H8ZM10 5V2H14V5M8 18 16 5M8 5 16 18',
    fill: 'M11.3 18H12.7V21H14L12 24 10 21H11.3Z',
  },
  JET: {
    line: 'M2 14V5H22V14M5 14V8H10V14M14 14V8H19V14M2 16V20M4 16V20M11 16V20M13 16V20M20 16V20M22 16V20',
  },
  BED: {
    line:
      'M2 11 9 21H15L22 11M9 2Q8 7 6 9M12 2V11M15 2Q16 7 18 9' +
      circle(8, 13, 1.7) +
      circle(16, 13, 1.7) +
      circle(12, 16, 1.7),
  },
  CHIP: {
    line:
      circle(4, 15, 3) +
      circle(20, 15, 3) +
      'M4 12H20M4 18H20M7 10Q5 7 8 6T11 9M12 10Q11 6 14 6T16 9M15 6Q18 4 18 9',
  },
  'AP OFF': {
    line:
      circle(12, 14, 7.5) +
      'M12 14 8 10M12 6.5V8.5M4.5 14H6.5M17.5 14H19.5M12 19.5V21.5M3 2V7M6 4Q12 0 17 3' +
      circle(21, 4, 2),
    fill: 'M19 5 15 4.6 16.8 1.4Z',
  },
  LIGHT: {
    line:
      circle(12, 12, 5) + 'M12 1V5M12 19V23M1 12H5M19 12H23M4 4 7 7M17 17 20 20M4 20 7 17M17 7 20 4M10 17H14',
  },
  'MAG -': { line: gear + 'M19.5 7 23 12 19.5 17 16 12ZM19.5 10V14' },
  'MAG +': { line: gear + 'M19.5 7 23 12 19.5 17 16 12ZM19.5 10V14' },
  ECO: { line: 'M4 21Q5 13 14 9M6 16Q3 8 11 5T21 3Q22 12 17 16T7 17' },
  SMART: {
    line: 'M1 6 2 2 4 8 6 2 8 8 9 5M2 12H8V20H2M8 10H10V22H8ZM10 13H12V19H10ZM18 6 23 12 18 18 13 12ZM16 13 19 9 21 11 18 15Z',
  },
  'T-MNT': {
    line: 'M2 9V4H12V9M5 9V6H9V9M2 10V12M9 10V12M4 17Q9 22 14 19M14 17 18 14 22 16 20 21 15 20Z',
    fill: circle(19, 6, 2.2),
  },
  '-4': { fill: arrowLeft },
  '+4': { fill: arrowRight },
  '-5': { fill: arrowLeft },
  '+5': { fill: arrowRight },
  '-Y': { fill: arrowUp },
  '+Z': { fill: arrowUp },
  '+X': { fill: arrowLeft },
  '-X': { fill: arrowRight },
  '+Y': { fill: arrowDown },
  '-Z': { fill: arrowDown },
  ...Object.fromEntries(
    ['RAPID', 'RAPID 1%', 'RAPID 25%', 'RAPID 50%', 'RAPID 100%'].map((k) => [k, { line: wave }]),
  ),
  STANDBY: { line: 'M12 3V11M8 5.5A7.5 7.5 0 1 0 16 5.5' },
  'PANEL RESET': { line: 'M4 14 12 4M7 20 20 4M12 20 20 10' },
  'CYCLE START': { line: 'M12 2 22 12 12 22 2 12ZM12 7V17' },
  'FEED HOLD': { line: circle(12, 12, 9.5) + 'M4.5 7.5H19.5L12 21Z' },
  SPINDLE: { line: 'M1 5H14M1 19H14M14 2H18V22H14ZM18 6H22V18H18Z' },
  FEED: { line: 'M1 12 3 5 6 19 9 5 12 19 15 5 18 19 21 5 23 12' },
  'KEY LOCK': {
    line: 'M1 5H23V19H1ZM4 7H9V11H4M5 16V12M7 16V11M9 16V12M14 11H20V17H14ZM15 11Q15 7 17 7T19 11',
  },
  'KEY EDIT': { line: 'M7 8 13 2 23 12 13 22 7 16', fill: 'M1 11H9V8L14 12 9 16V13H1Z' },
  'KEY SET': { line: 'M4 2V20H22', fill: circle(13, 11, 4) },
}

const page = 'M10 4 17 12 10 20'
const slim = 'M12 3 17 9H13.6V21H10.4V9H7Z'
const slashes = 'M5 15 14 4M7 18 19 4M12 19 20 9'
export const mdiSymbols: Record<string, Symbol> = {
  UP: { fill: slim },
  DOWN: { fill: 'M12 21 17 15H13.6V3H10.4V15H7Z' },
  LEFT: { fill: 'M3 12 9 7V10.4H21V13.6H9V17Z' },
  RIGHT: { fill: 'M21 12 15 7V10.4H3V13.6H15V17Z' },
  'PAGE UP': { fill: slim },
  'PAGE DOWN': { fill: 'M12 21 17 15H13.6V3H10.4V15H7Z' },
  SHIFT: { line: 'M12 3 18 10H14.5V20H9.5V10H6Z' },
  TAB: { line: 'M2 12H20M21 5V19', fill: 'M20 12 14 8V16Z' },
  ALTER: { line: 'M10 6 14 2 22 12 14 22 10 18M16 8Q12 7 12 10T16 13 13 16' },
  INSERT: {
    line: 'M9 7 13 3 21 12 13 21 9 17M11 8H15M11 11H16M11 14H16M11 17H14',
    fill: 'M2 11H6V8.5L10 12 6 15.5V13H2Z',
  },
  DELETE: { line: 'M9 7 13 3 21 12 13 21 9 17M4 17 15 5M7 19 18 7M4 12 11 4' },
  INPUT: { line: page, fill: 'M3 11H8V8.5L12 12 8 15.5V13H3Z' },
  CAN: { line: slashes },
  RESET: { line: 'M2 9 6 3M6 9 10 3M14 21 18 15M18 21 22 15' },
  HELP: {
    line: 'M5 3H19Q22 3 22 6V18Q22 21 19 21H5Q2 21 2 18V6Q2 3 5 3ZM12 8V17M12 8Q9 6 5 7V16Q9 15 12 17 15 15 19 16V7Q15 6 12 8',
  },
  MENU: {
    fill: [4, 10, 16].flatMap((x) => [4, 10, 16].map((y) => 'M' + x + ' ' + y + 'h4.6v4.6h-4.6Z')).join(''),
  },
  // Arrows beside the digits.
  7: { fill: 'M3 22Q3 9 12 7L11 3 22 7 14 15 13 11Q7 12 7 22Z' },
  8: { fill: slim },
  9: { fill: 'M3 18 13 8 10 5 21 3 19 14 16 11 6 21Z' },
  4: { fill: 'M3 12 9 7V10.4H21V13.6H9V17Z' },
  5: { line: 'M1 18 6 4 11 20 16 4 20 18 23 12' },
  6: { fill: 'M21 12 15 7V10.4H3V13.6H15V17Z' },
  1: { fill: 'M21 6 11 16 14 19 3 21 5 10 8 13 18 3Z' },
  2: { fill: 'M12 21 17 15H13.6V3H10.4V15H7Z' },
  3: { fill: 'M2 17Q13 17 14 9L10 9 17 1 23 11 18 10Q17 21 2 22Z' },
  POS: {
    fill: 'M12 2C5 2 1 6 1 11S5 20 12 20L14 20 22 23 20 17Q23 14 23 11C23 6 19 2 12 2ZM10.4 5.4H13.6V8H10.4ZM10.4 9.5H13.6V17H10.4Z',
  },
  PROG: {
    fill:
      'M18 1 23 8 17 8 14 6ZM14 7 12 11 11 10ZM5 12H8V14L10 13 12 15 11 16.6H13V19.4H11L12 21 10 23 8 22V24H5V22L3 23 1 21 2 19.4H0V16.6H2L1 15 3 13 5 14ZM16 12H19V14L21 13 23 15 22 16.6H24V19.4H22L23 21 21 23 19 22V24H16V22L14 23 12.6 21 13.4 18 12.6 15 14 13 16 14Z' +
      'M6.5 15.8a2.2 2.2 0 1 0 .1 0ZM17.5 15.8a2.2 2.2 0 1 0 .1 0Z',
  },
  'OFS/SET': {
    fill: 'M12 0 14.5 4H13V8L22 11 20 12.5 13 10.5V12L5 15 4 16.5 1 13 5 12.4 11 10V4H9.5ZM2 15 11 18V24L2 20ZM12.5 18 22 14V19L12.5 24Z',
  },
  MESSAGE: { fill: 'M2 3 5 2V22H2ZM8 3 12 2V17L10 22 8 17ZM15 4Q18.5 1 22 4V18L20 22H17L15 18Z' },
  GRAPH: {
    fill: 'M3 12H6V9Q6 5 9 5L8 2 13 5 9 10 9 8Q8 8 8 12H14Q17 9 16 5L14 6 16 1 21 5 18.6 5Q20 10 17 12H23L20 23H4Z',
  },
}
// Small framed screen symbols beside the printed names of the function keys.
export const captionSymbols: Record<string, string> = {
  POS: 'M7 5V19H20M14 5V16M9 10H19',
  PROG: 'M6 6H12L17 12 12 18H6M10 9 13 12 10 15',
  'OFS/SET': 'M5 6V12H18M15 9 18 12 15 15M11 15H20V19H11Z',
  MESSAGE: 'M9 9Q9 6 12 6T15 9 12 13V15M12 17V19',
  GRAPH: 'M6 5V19H20M6 14H11L16 7M14 7H19M17 5V9',
  CUSTOM: 'M8 6H12L17 12 12 18H8M9 15V9L11 12 13 9V15',
  SYSTEM: 'M8 9 12 5 18 12 12 19 8 15',
}
