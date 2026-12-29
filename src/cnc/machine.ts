// Machine zero is at the positive end of each axis. Internal units are mm and seconds.
export const AXES = ['x', 'y', 'z'] as const
export type Axis = (typeof AXES)[number]
export type Point = Record<Axis, number>
export const point = (x = 0, y = 0, z = 0): Point => ({ x, y, z })
export const subtract = (a: Point, b: Point) => point(a.x - b.x, a.y - b.y, a.z - b.z)
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi))
export const fmt = (v: number, digits = 3) => (Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v).toFixed(digits)
export const pad = (n: number, width = 2) => String(n).padStart(width, '0')
export function clock(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60]
    .map((v) => pad(v))
    .join(':')
}
export type ToolKind =
  | 'End Mill'
  | 'Drill'
  | 'Ball Mill'
  | 'Tap'
  | 'OD Turn'
  | 'OD Finish'
  | 'Groove'
  | 'Thread'
  | 'Bore'
  | 'Part'
  | 'Center Drill'

export type Tool = {
  kind: ToolKind
  length: number
  diameter: number
  flutes: number
  pitch?: number
  // Lathe tools. The reach is where the turret holds the cutting point at machine
  // zero: x above the spindle centerline and z ahead of the turning tools.
  reach?: { x: number; z: number }
  noseRadius?: number
  tipDir?: number
  // Blade width, greatest groove depth, trailing edge angle and edge length.
  width?: number
  depth?: number
  trail?: number
  edge?: number
  // Boring bar or drill shank radius behind the cutting point.
  shank?: number
}
export interface MachineSpec {
  readonly id: 'vf2' | 'icut4000' | 'st10'
  readonly kind?: 'mill' | 'lathe'
  readonly name: string
  readonly travel: Point
  readonly table: { width: number; depth: number; slots: number; pitch: number; slot: number }
  // Spindle nose above the table with Z at machine zero (or chuck face Z on lathe).
  readonly maxNose: number
  readonly maxRpm: number
  readonly rapid: number
  readonly maxFeed: number
  readonly pockets: number
  readonly tableHeight: number
  readonly atcSeconds: number
  readonly tools: readonly Tool[]
  // Handle increments per division and the matching held-key feeds.
  readonly steps: readonly number[]
  readonly jogFeeds: readonly number[]
  // Spindle rating for the load meter.
  readonly power?: { kw: number; torque: number }
}
const VF2_POCKETS = 20
export const TOOLS: Tool[] = Array.from({ length: VF2_POCKETS }, (_, i) => {
  const diameter = [12, 8, 6, 10, 4, 16, 20, 5, 3, 14][i % 10]
  const kind = i === 1 || i >= 10 ? 'Drill' : i === 3 ? 'Ball Mill' : 'End Mill'
  return {
    kind,
    diameter,
    length: i === 0 ? 100 : (kind === 'Drill' ? 112 : 90) + diameter,
    flutes: kind === 'End Mill' ? 4 : 2,
  }
})
export const STEPS = [0.001, 0.01, 0.1, 1]
export const VF2: MachineSpec = {
  id: 'vf2',
  name: 'VF-2',
  travel: point(762, 406, 508),
  table: { width: 914, depth: 368, slots: 3, pitch: 125, slot: 16 },
  maxNose: 610,
  maxRpm: 8100,
  rapid: 25400,
  maxFeed: 16500,
  pockets: VF2_POCKETS,
  tableHeight: 830,
  atcSeconds: 4.2,
  tools: TOOLS,
  steps: STEPS,
  jogFeeds: [2.54, 25.4, 254, 2540],
}
// Hyundai WIA i-CUT 4000, standard turret version. Travel, table size, nose to
// table distance, speeds, pockets and tool-change time come from the 2022-10
// brochure. The table height is scaled from its dimension drawing. The T-slots,
// cutting feed limit and the tools loaded in the turret are assumptions.
const mill = (diameter: number, length: number, flutes = 3): Tool => ({
  kind: 'End Mill',
  diameter,
  length,
  flutes,
})
const drill = (diameter: number, length: number): Tool => ({ kind: 'Drill', diameter, length, flutes: 2 })
const tap = (diameter: number, pitch: number, length: number): Tool => ({
  kind: 'Tap',
  diameter,
  pitch,
  length,
  flutes: 3,
})
export const ICUT4000: MachineSpec = {
  id: 'icut4000',
  name: 'i-CUT 4000',
  travel: point(550, 400, 300),
  table: { width: 650, depth: 400, slots: 3, pitch: 125, slot: 14 },
  maxNose: 500,
  maxRpm: 12000,
  rapid: 56000,
  maxFeed: 20000,
  pockets: 21,
  tableHeight: 820,
  atcSeconds: 1,
  tools: [
    mill(12, 100),
    drill(8, 118),
    mill(6, 96),
    { kind: 'Ball Mill', diameter: 10, length: 100, flutes: 2 },
    drill(5, 108),
    tap(6, 1, 106),
    drill(6.8, 114),
    tap(8, 1.25, 110),
    mill(16, 104),
    drill(10, 122),
    mill(20, 106, 4),
    mill(8, 98),
    mill(10, 99),
    drill(4.2, 104),
    tap(5, 0.8, 102),
    drill(8.5, 119),
    tap(10, 1.5, 116),
    drill(3.3, 100),
    tap(4, 0.7, 98),
    { kind: 'Ball Mill', diameter: 6, length: 96, flutes: 2 },
    mill(4, 92),
  ],
  steps: [0.001, 0.01, 0.1],
  jogFeeds: [2000, 2000, 2000],
}

// Haas ST-10 with the 12-station bolt-on (BOT) turret and the optional tailstock.
// Distances are in mm. Those along the spindle start at the headstock bulkhead.
// "Drawing" is the Haas ST-10/15 layout drawing of 12/20/2024. Its own stated
// tolerance is 13 mm. docs/haas-st10.md lists every source and assumption.
const BULKHEAD_TO_TIP = 477 // drawing p. 4: turret face 483, tool tip 6 ahead of it
export const LATHE = {
  spindleHeight: 991, // drawing p. 3
  spindleFace: 46, // drawing p. 4
  chuckFace: 137, // spindle face + average chuck width of 91
  jawFace: 169, // chuck face + average jaw height of 32
  chuckRadius: 82.5, // 6.5 in chuck
  barBore: 22, // 44 mm bar capacity
  // Machine Z of a turning tool that touches the jaw face.
  jawZ: 169 - BULKHEAD_TO_TIP,
  tipPlane: BULKHEAD_TO_TIP,
  slant: Math.PI / 4, // X slide angle, drawing p. 7
  turret: {
    stations: 12,
    flat: 166, // half the width across flats, measured on drawing p. 4
    corner: 166 / Math.cos(Math.PI / 12),
    thickness: 84,
    face: 6, // tip plane to turret face
    bore: 191.4, // turret center to the bore of an ID holder: 166 + 25.4
    // Turret center above the spindle centerline at X home: 185 + 191.4.
    center: 376.4,
  },
  // Distances from the jaw face to the retracted live center.
  tailstock: { far: 653, near: 145, quill: 95, housing: 38 },
  maxCut: 152.5, // radius, 305 mm turning diameter over the BOT turret
} as const
const od = { x: 152, z: 0 }
// ID holders sit 185 mm above the centerline and hold the tool "stickout" further out.
const id = (stickout: number, offset = 0) => ({ x: 185 + offset, z: stickout })

export const ST10: MachineSpec = {
  id: 'st10',
  kind: 'lathe',
  name: 'ST-10',
  travel: point(200, 0, 406),
  table: { width: 165, depth: 406, slots: 3, pitch: 120, slot: 14 },
  maxNose: -LATHE.jawZ,
  maxRpm: 6000,
  rapid: 30500,
  maxFeed: 15000,
  pockets: LATHE.turret.stations,
  tableHeight: LATHE.spindleHeight,
  atcSeconds: 0.5,
  power: { kw: 11.2, torque: 102 },
  // The tools loaded in the turret are an assumption.
  tools: [
    {
      kind: 'OD Turn',
      diameter: 12,
      length: 0,
      flutes: 1,
      reach: od,
      noseRadius: 0.8,
      tipDir: 3,
      trail: 5,
      edge: 12,
    },
    {
      kind: 'OD Finish',
      diameter: 10,
      length: 0,
      flutes: 1,
      reach: od,
      noseRadius: 0.4,
      tipDir: 3,
      trail: 52,
      edge: 16,
    },
    {
      kind: 'Groove',
      diameter: 3,
      length: 0,
      flutes: 1,
      reach: od,
      noseRadius: 0.2,
      tipDir: 3,
      width: 3,
      depth: 20,
    },
    {
      kind: 'Thread',
      diameter: 2.5,
      length: 0,
      flutes: 1,
      reach: { x: 152, z: -3 },
      noseRadius: 0.15,
      tipDir: 8,
      depth: 8,
    },
    {
      kind: 'Center Drill',
      diameter: 5,
      length: 0,
      flutes: 2,
      reach: id(60),
      noseRadius: 0,
      tipDir: 7,
      shank: 2.5,
      depth: 12,
    },
    {
      kind: 'Drill',
      diameter: 12,
      length: 0,
      flutes: 2,
      reach: id(100),
      noseRadius: 0,
      tipDir: 7,
      shank: 6,
      depth: 80,
    },
    {
      kind: 'Drill',
      diameter: 20,
      length: 0,
      flutes: 2,
      reach: id(110),
      noseRadius: 0,
      tipDir: 7,
      shank: 10,
      depth: 90,
    },
    {
      kind: 'Bore',
      diameter: 10,
      length: 0,
      flutes: 1,
      reach: id(75, 11),
      noseRadius: 0.4,
      tipDir: 2,
      trail: 5,
      edge: 6,
      shank: 8,
    },
    {
      kind: 'Groove',
      diameter: 2.5,
      length: 0,
      flutes: 1,
      reach: id(75, 11),
      noseRadius: 0.2,
      tipDir: 2,
      width: 2.5,
      depth: 3,
      shank: 8,
    },
    {
      kind: 'Thread',
      diameter: 2,
      length: 0,
      flutes: 1,
      reach: id(75, 11),
      noseRadius: 0.1,
      tipDir: 6,
      depth: 3,
      shank: 8,
    },
    {
      kind: 'Tap',
      diameter: 14,
      pitch: 2,
      length: 0,
      flutes: 3,
      reach: id(85),
      noseRadius: 0,
      tipDir: 7,
      shank: 5.5,
      depth: 60,
    },
    {
      kind: 'Part',
      diameter: 3,
      length: 0,
      flutes: 1,
      reach: od,
      noseRadius: 0.15,
      tipDir: 3,
      width: 3,
      depth: 32,
    },
  ],
  steps: STEPS,
  jogFeeds: [2.54, 25.4, 254, 2540],
}

export const isLathe = (spec: MachineSpec) => spec.kind === 'lathe'

// The simulated centering vise and parallels stay on the table. Only the
// original blank defines the initial WCS registers.
export const VISE = { bed: 112, grip: 18, jawWidth: 189, jawDepth: 85, gap: 10 }
export const MATERIALS = { aluminum: 'Aluminum', steel: 'Steel', brass: 'Brass' }
// Specific cutting force in N/mm² for the load meter. Typical handbook values.
export const CUTTING_FORCE: Record<keyof typeof MATERIALS, number> = {
  aluminum: 800,
  steel: 2100,
  brass: 900,
}
export type Blank = Readonly<{
  width: number
  depth: number
  height: number
  material: keyof typeof MATERIALS
}>
export const DEFAULT_BLANK: Blank = { width: 160, depth: 100, height: 32, material: 'aluminum' }
// For lathe bar stock: width = OD diameter (mm), depth = stickout length from chuck jaws (mm), height = width.
export const DEFAULT_BAR_BLANK: Blank = { width: 60, depth: 100, height: 60, material: 'aluminum' }
export const defaultBlank = (spec: MachineSpec): Blank => (isLathe(spec) ? DEFAULT_BAR_BLANK : DEFAULT_BLANK)
export const tableCenter = (spec: MachineSpec) =>
  isLathe(spec) ? point(0, 0, LATHE.jawZ) : point(-spec.travel.x / 2, -spec.travel.y / 2, -spec.maxNose)
export function stockOrigin(blank: Blank, spec: MachineSpec = VF2) {
  const center = tableCenter(spec)
  // Lathe: the center of the front face, seen by a turning tool.
  if (isLathe(spec)) return point(0, 0, center.z + blank.depth)
  return { ...center, z: center.z + VISE.bed + blank.height }
}
// Tip of the first 100 mm tool, 70 mm above the center of the default blank.
// The lathe starts at machine zero.
export function defaultPosition(spec: MachineSpec) {
  if (isLathe(spec)) return point()
  const origin = stockOrigin(defaultBlank(spec), spec)
  return { ...origin, z: origin.z + 100 + 70 }
}
export const ORIGIN = stockOrigin(DEFAULT_BLANK)
export const HOME = point()
export const DEFAULT_POS = defaultPosition(VF2)
export type ToolOffset = { length: number; wear: number; diameter: number; diaWear: number } & LatheOffset
// Lathe registers. X values are diameters, as on the offset page.
export type LatheOffset = {
  x?: number
  z?: number
  radius?: number
  tip?: number
  xWear?: number
  zWear?: number
  radiusWear?: number
}
export const LATHE_OFFSETS = 50
// FANUC adds the external work zero (EXT) and G54.1 P1-P48 after G54-G59.
export type Offsets = { work: Point[]; tools: ToolOffset[]; ext?: Point }
export function initialOffsets(spec: MachineSpec = VF2): Offsets {
  const origin = stockOrigin(defaultBlank(spec), spec)
  const empty = { length: 0, wear: 0, diameter: 0, diaWear: 0 }
  // G54 stays at zero. The tool geometry holds the machine position at which
  // each tool touches the centerline and the front face of the default bar.
  if (isLathe(spec))
    return {
      work: Array.from({ length: 6 }, () => point()),
      tools: Array.from({ length: LATHE_OFFSETS }, (_, i) => {
        const tool = spec.tools[i]
        const reach = tool?.reach ?? { x: 0, z: 0 }
        return {
          ...empty,
          x: -2 * reach.x,
          z: tool ? origin.z + reach.z : 0,
          radius: tool?.noseRadius ?? 0,
          tip: tool?.tipDir ?? 0,
          xWear: 0,
          zWear: 0,
          radiusWear: 0,
        }
      }),
    }
  return {
    work: Array.from({ length: 6 }, () => ({ ...origin })),
    tools: spec.tools.map(({ length, diameter }) => ({
      length,
      diameter,
      wear: 0,
      diaWear: 0,
    })),
  }
}
export interface Cycle {
  code: number
  initial: number
  r: number
  z: number
  peck: number
  dwell: number
}
export interface Modal {
  motion: number
  plane: 17 | 18 | 19
  absolute: boolean
  metric: boolean
  retractInitial: boolean
  wcs: number
  h: number
  feed: number
  rpm: number
  spindle: -1 | 0 | 1
  coolant: boolean
  tool: number
  selected: number
  cycle?: Cycle
  comp?: { code: 41 | 42; d: number }
  // The remaining registers are only used by the FANUC control.
  local?: Point
  lengthSign?: 1 | -1
  hWord?: number
  dWord?: number
  perRev?: number
  exact?: boolean
  rigid?: boolean
  // Lathe registers (Haas ST-10)
  css?: number
  maxRpmClamp?: number
  feedPerRev?: boolean
  // G90, G92 and G94 or the drilling cycle that stays active, in work radii.
  latheCycle?: { code: number; z: number; r: number; taper: number; peck: number[]; dwell: number }
  // M23/M24: pull the threading tool out at the end of the thread.
  threadChamfer?: boolean
}
export function initialModal(spec: MachineSpec = VF2): Modal {
  const lathe = isLathe(spec)
  return {
    motion: 0,
    plane: lathe ? 18 : 17,
    absolute: true,
    metric: true,
    retractInitial: true,
    wcs: 54,
    h: 1,
    feed: 0,
    rpm: 0,
    spindle: 0,
    coolant: false,
    tool: 1,
    selected: 1,
    ...(lathe ? { maxRpmClamp: spec.maxRpm, feedPerRev: true, threadChamfer: true } : {}),
  }
}
export function toolLength(offsets: Offsets, h: number) {
  const entry = offsets.tools[h - 1]
  return entry ? entry.length + entry.wear : 0
}
export function workOrigin(offsets: Offsets, modal: Modal, spec: MachineSpec = VF2) {
  const p = { ...offsets.work[modal.wcs - 54] }
  for (const shift of [offsets.ext, modal.local]) if (shift) for (const a of AXES) p[a] += shift[a]
  if (isLathe(spec)) {
    const entry = offsets.tools[modal.h - 1]
    if (entry) {
      p.z += (entry.z ?? 0) + (entry.zWear ?? 0)
      p.x += ((entry.x ?? 0) + (entry.xWear ?? 0)) / 2
    }
    return p
  }
  p.z += toolLength(offsets, modal.h) * (modal.lengthSign ?? 1)
  return p
}
export const wcsName = (wcs: number) => (wcs < 60 ? 'G' + wcs : 'G54.1 P' + (wcs - 59))
// Physical tool tip in a specified frame, independent of the CNC registers.
export function tip(machine: Point, tool: number, origin = ORIGIN, spec: MachineSpec = VF2) {
  const p = subtract(machine, origin)
  const entry = spec.tools[tool - 1]
  if (isLathe(spec)) {
    p.x += entry?.reach?.x ?? 0
    p.z -= entry?.reach?.z ?? 0
  } else p.z -= entry?.length ?? 0
  return p
}
export function outOfRange(machine: Point, spec: MachineSpec = VF2) {
  return AXES.find(
    (a) => !Number.isFinite(machine[a]) || machine[a] > 1e-6 || machine[a] < -spec.travel[a] - 1e-6,
  )
}
