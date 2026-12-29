import {
  AXES,
  HOME,
  distance,
  outOfRange,
  workOrigin,
  pad,
  fmt,
  type Point,
  type Modal,
  type Offsets,
  type Axis,
  type MachineSpec,
  type ToolOffset,
} from './machine'
import { compensate, type ArcGeometry } from './compensation'

export class ProgramError extends Error {
  constructor(
    public line: number,
    message: string,
    // FANUC alarm number and the program it occurred in, when it is known.
    public code?: string,
    public program?: string,
  ) {
    super(message)
  }
}

export type Segment = {
  kind: 'rapid' | 'feed' | 'dwell' | 'atc'
  from: Point
  to: Point
  seconds: number
  tool: number
  // Spindle direction taken when the segment starts (tapping and boring).
  spindle?: Modal['spindle']
  // Tapping ignores the overrides and finishes before a feed hold.
  tapping?: boolean
  // A shifted G76 tool leaves the bore without touching it.
  clear?: boolean
  // Lathe threading pitch (mm/rev) for visual thread rendering on LatheStock.
  threadPitch?: number
  // Effective spindle RPM computed for G96 CSS segments.
  rpm?: number
}
// A G10 value, stored when the block runs.
export type OffsetWrite =
  | { table: 'work'; index: number; value: Point }
  | { table: 'tool'; index: number; field: keyof ToolOffset; value: number }
export type Block = {
  line: number
  modal: Modal
  segments: Segment[]
  stop: 'pause' | 'optional' | 'end' | null
  m?: number
  arc?: ArcGeometry
  writes?: OffsetWrite[]
  // Name of the library program the block was read from.
  program?: string
}
export type Plan = {
  blocks: Block[]
  seconds: number
  end: Point
  // FANUC programs run up to the bad block before the alarm.
  fault?: ProgramError
  // M99 in the main program: start again, optionally at a sequence number.
  loop?: { sequence?: number }
}
export type StartState = {
  spec: MachineSpec
  machine: Point
  modal: Modal
  offsets: Offsets
  blockDelete: boolean
}

export const MAX_SEGMENTS = 120000
export const MAX_CHARS = 512 * 1024
const groups = [
  [0, 1, 2, 3],
  [17, 18, 19],
  [20, 21],
  [28, 53, 4],
  [40, 41, 42],
  [43, 49],
  [54, 55, 56, 57, 58, 59],
  [80, 81, 82, 83],
  [90, 91],
  [94],
  [98, 99],
]
const supportedM = [0, 1, 2, 3, 4, 5, 6, 8, 9, 30]
export type Words = Partial<Record<string, number>>
export type Fail = (msg: string, code?: string) => never

function readLine(line: string, blockDelete: boolean, fail: Fail) {
  let raw = line
    .toUpperCase()
    .replace(/\([^()]*\)/g, '')
    .split(';')[0]
    .trim()
  if (raw.startsWith('/')) {
    if (blockDelete) return
    raw = raw.slice(1).trim()
  }
  if (!raw || raw === '%') return
  const words: Words = {}
  const g: number[] = []
  let fractionalP = false
  const token = /([A-Z])\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*/y
  for (let pos = 0; pos < raw.length;) {
    token.lastIndex = pos
    const word = token.exec(raw)
    if (!word) return fail('Unreadable text "' + raw.slice(pos, pos + 16) + '"')
    pos = token.lastIndex
    const [, key, text] = word
    const value = Number(text)
    if (!Number.isFinite(value) || Math.abs(value) > 1e8) fail(key + ' value is out of range')
    if ('GMNOTHLD'.includes(key) && (!Number.isInteger(value) || value < 0))
      fail(key + ' must be a whole number of 0 or more')
    if (key === 'G') {
      const group = groups.find((codes) => codes.includes(value))
      if (!group) return fail('G' + text + ' is not supported')
      if (g.some((code) => group.includes(code))) fail('Two G codes from the same group in one block')
      g.push(value)
    } else {
      if (!'MNOSTHDFXYZIJKRPQL'.includes(key)) fail(key + ' address is not supported')
      if (words[key] !== undefined) fail(key + ' is repeated in the block')
      if (key === 'M' && !supportedM.includes(value)) fail('M' + text + ' is not supported')
      if (key === 'P') fractionalP = text.includes('.')
      words[key] = value
    }
  }
  if (!g.length && Object.keys(words).every((key) => key === 'N' || key === 'O')) return
  const dwell = (words.P ?? 0) * (fractionalP ? 1 : 0.001)
  if (dwell < 0 || dwell > 3600) fail('Dwell must be 0 to 3600 seconds')
  return { words, g, dwell }
}

// Right-handed plane bases: look from the positive normal towards the work.
export const planes = {
  17: ['x', 'y', 'z', 'I', 'J', 'K'],
  18: ['z', 'x', 'y', 'K', 'I', 'J'],
  19: ['y', 'z', 'x', 'J', 'K', 'I'],
} as const
export function arc(
  from: Point,
  to: Point,
  modal: Modal,
  words: Words,
  scale: number,
  emit: (p: Point) => void,
  fail: Fail,
) {
  const [u, v, w, iu, iv, unused] = planes[modal.plane]
  const ccw = modal.motion === 3
  const du = to[u] - from[u],
    dv = to[v] - from[v]
  const chord = Math.hypot(du, dv)
  let i = (words[iu] ?? 0) * scale,
    j = (words[iv] ?? 0) * scale
  if (words[unused] !== undefined) fail(unused + ' cannot be used in the selected plane')
  if (words.R !== undefined) {
    if (words[iu] !== undefined || words[iv] !== undefined) fail('R cannot be combined with I, J or K')
    const r = words.R * scale
    if (!chord || Math.abs(r) * 2 < chord - 1e-6) fail('Arc radius R is not valid', 'PS0020')
    const h = (Math.sqrt(Math.max(0, r * r - (chord * chord) / 4)) * (ccw === r > 0 ? 1 : -1)) / chord
    i = du / 2 - h * dv
    j = dv / 2 + h * du
  }
  const radius = Math.hypot(i, j)
  if (radius < 1e-6 || Math.abs(radius - Math.hypot(du - i, dv - j)) > 0.02)
    fail('Arc start and end radius do not match', 'PS0020')
  const start = Math.atan2(-j, -i)
  let angle = Math.atan2(dv - j, du - i) - start
  if (ccw && angle <= 0) angle += Math.PI * 2
  if (!ccw && angle >= 0) angle -= Math.PI * 2
  if (chord < 1e-9) angle = (ccw ? 1 : -1) * Math.PI * 2
  // Keep the maximum deviation of each chord below 0.01 mm.
  const n = Math.ceil(
    Math.abs(angle) / Math.min(Math.PI / 32, 2 * Math.acos(Math.max(-1, 1 - 0.01 / radius))),
  )
  if (n > MAX_SEGMENTS) fail('Arc is too large')
  for (let k = 1; k < n; k++) {
    const a = start + (angle * k) / n
    emit({
      ...from,
      [u]: from[u] + i + radius * Math.cos(a),
      [v]: from[v] + j + radius * Math.sin(a),
      [w]: from[w] + ((to[w] - from[w]) * k) / n,
    })
  }
  emit(to)
  return { center: { ...from, [u]: from[u] + i, [v]: from[v] + j }, radius, sweep: angle }
}

export function planProgram(text: string, start: StartState): Plan {
  if (text.length > MAX_CHARS) throw new ProgramError(0, 'The file is too large (limit 512 Ki characters)')
  const { spec } = start
  const blocks: Block[] = []
  let p = { ...start.machine }
  const state = { ...start.modal }
  let count = 0,
    compStart = -1
  const lines = text.split(/\r\n?|\n/)
  for (let line = 0; line < lines.length; line++) {
    const fail = (message: string): never => {
      throw new ProgramError(line, message)
    }
    const parsed = readLine(lines[line], start.blockDelete, fail)
    if (!parsed) continue
    const { words: w, g, dwell } = parsed
    const has = (code: number) => g.includes(code)
    const m = w.M
    const segments: Segment[] = []
    let geometry: ArcGeometry | undefined
    function add(kind: Segment['kind'], to: Point, time: number, tool = state.tool) {
      if (++count > MAX_SEGMENTS || blocks.length > 50000) fail('The expanded program is too long')
      if (!Number.isFinite(time) || time < 0 || time > 86400) fail('Move time is out of range')
      segments.push({ kind, from: p, to, seconds: time, tool })
      p = to
    }
    function move(to: Point, rapid = true) {
      const bad = outOfRange(to, spec)
      if (bad)
        fail(bad.toUpperCase() + ' is outside the axis travel (machine position ' + fmt(to[bad]) + ' mm)')
      const length = distance(to, p)
      if (length < 1e-9) return
      if (!rapid && state.feed <= 0) fail('Program a feed rate F')
      add(rapid ? 'rapid' : 'feed', to, (length * 60) / (rapid ? spec.rapid : state.feed))
    }
    if (has(20) || has(21)) state.metric = has(21)
    const scale = state.metric ? 1 : 25.4
    if (has(90) || has(91)) state.absolute = has(90)
    if (has(98) || has(99)) state.retractInitial = has(98)
    for (const code of g) {
      if (code >= 54 && code <= 59) state.wcs = code
      if (code === 17 || code === 18 || code === 19) state.plane = code
      if (code <= 3) {
        state.motion = code
        state.cycle = undefined
      }
    }
    if (has(80)) state.cycle = undefined
    if (w.F !== undefined) {
      state.feed = w.F * scale
      if (state.feed <= 0 || state.feed > spec.maxFeed)
        fail('Feed rate F must be above 0 and up to ' + spec.maxFeed + ' mm/min')
    }
    if (w.S !== undefined) {
      if (w.S < 0 || w.S > spec.maxRpm) fail('Spindle speed S must be 0 to ' + spec.maxRpm + ' rpm')
      state.rpm = w.S
    }
    if (w.T !== undefined) {
      if (w.T < 1 || w.T > spec.pockets) fail('Tool must be T1 to T' + spec.pockets)
      state.selected = w.T
    }
    const axes = AXES.filter((a) => w[a.toUpperCase()] !== undefined)
    const enterComp = has(41) || has(42)
    const leaveComp = has(40) || w.D === 0
    if (enterComp) {
      if (state.comp) fail('Cancel cutter compensation with G40 before changing it')
      if (!w.D || w.D > spec.pockets) fail('G41 / G42 needs D01 to D' + spec.pockets)
      state.comp = { code: has(41) ? 41 : 42, d: w.D! }
      compStart = blocks.length
    } else if (w.D) fail('Program D in the same block as G41 / G42')
    if (state.comp) {
      if (
        state.plane !== 17 ||
        has(53) ||
        has(28) ||
        has(4) ||
        state.cycle ||
        has(81) ||
        has(82) ||
        has(83) ||
        m === 6
      )
        fail('Cutter compensation needs a continuous contour in the G17 plane')
      if ((enterComp || leaveComp) && (state.motion !== 1 || (!axes.includes('x') && !axes.includes('y'))))
        fail('Start and cancel cutter compensation on a G01 XY move')
      if (axes.includes('z') || state.motion === 0)
        fail('Use G01 to G03 at a constant Z during cutter compensation')
      if (leaveComp) state.comp = undefined
      if (state.comp && m !== undefined && [0, 1, 2, 30].includes(m))
        fail('Cancel cutter compensation with G40 before a stop')
    }
    if (m === 6) {
      if (axes.length) fail('Put M06 and axis moves in separate blocks')
      if (state.selected < 1) fail('Program a tool number for the change')
      state.spindle = 0
      state.coolant = false
      state.cycle = undefined
      if (state.tool !== state.selected) {
        move({ ...p, z: 0 })
        add('atc', p, spec.atcSeconds, state.selected)
      }
      state.h = state.tool = state.selected
    }
    if (has(49)) {
      if (w.H) fail('G49 conflicts with H in the same block')
      state.h = 0
    } else if (w.H !== undefined || has(43)) {
      state.h = w.H ?? state.tool
      if (state.h > spec.pockets) fail('Tool length offset must be H00 to H' + spec.pockets)
    }
    if (m === 3 || m === 4) {
      if (!state.tool) fail('No tool in the spindle')
      if (!state.rpm) fail('Program a spindle speed S')
      state.spindle = m === 3 ? 1 : -1
    }
    if (m === 5 || state.rpm === 0) state.spindle = 0
    if (m === 8 || m === 9) state.coolant = m === 8

    const offset = workOrigin(start.offsets, state)
    const target = (a: Axis, v: number) => (has(53) ? 0 : state.absolute ? offset[a] : p[a]) + v * scale
    const next = () => {
      const to = { ...p }
      for (const a of axes) to[a] = target(a, w[a.toUpperCase()]!)
      return to
    }
    const drill = has(81) ? 81 : has(82) ? 82 : has(83) ? 83 : null
    const inCycle = drill !== null || !!state.cycle
    const circular = !inCycle && (state.motion === 2 || state.motion === 3)
    const center = ['I', 'J', 'K'].some((k) => w[k] !== undefined)
    if (center && !circular) fail('I, J and K are only valid with G02 / G03')
    if (w.R !== undefined && !(circular || inCycle)) fail('R is only valid for arcs and drilling cycles')
    if ((w.Q !== undefined || w.L !== undefined) && !inCycle)
      fail('Q and L are only valid in drilling cycles')
    if (w.P !== undefined && !has(4) && !inCycle) fail('P is only valid for dwell and drilling cycles')
    if (has(53) && (!state.absolute || inCycle || circular)) fail('G53 needs G90 with G00 or G01')
    if (has(4)) {
      if (axes.length || w.P === undefined || drill) fail('Program G04 P in a block of its own')
      if (dwell) add('dwell', p, dwell)
    } else if (has(28)) {
      if (inCycle) fail('Cancel the cycle before G28')
      if (axes.length) move(next())
      const end = { ...p }
      for (const a of axes.length ? axes : AXES) end[a] = HOME[a]
      move(end)
    } else if (inCycle && (axes.length || drill || w.L !== undefined)) {
      if (state.plane !== 17 || g.some((c) => c <= 3))
        fail('Program the drilling cycle on its own in the G17 plane')
      if (drill) {
        if (w.Z === undefined || w.R === undefined) fail('The drilling cycle needs Z and R')
        const r = target('z', w.R!)
        const z = state.absolute ? target('z', w.Z!) : r + w.Z! * scale
        const peck = (w.Q ?? 0) * scale
        if (drill === 83 && peck < 0.001) fail('G83 needs a peck depth Q')
        if (z >= r) fail('Drilling depth Z must be below the R point')
        state.cycle = { code: drill, initial: p.z, r, z, peck, dwell }
      } else if (w.Z !== undefined || w.R !== undefined || w.Q !== undefined || w.P !== undefined) {
        fail('Program G81 to G83 again to change the drilling cycle')
      }
      const c = state.cycle!
      if ((w.Q !== undefined && c.code !== 83) || (w.P !== undefined && c.code === 81))
        fail('Check the drilling cycle values')
      const n = w.L ?? 1
      if (n > 10000) fail('Repeat count L is too large')
      for (let repeat = 0; repeat < n; repeat++) {
        if (p.z < c.r) move({ ...p, z: c.r })
        move({ ...next(), z: p.z })
        move({ ...p, z: c.r })
        if (c.code === 83) {
          for (let z = c.r - c.peck; z > c.z + 1e-6; z -= c.peck) {
            move({ ...p, z }, false)
            move({ ...p, z: c.r })
            move({ ...p, z: Math.min(c.r, z + 0.5) })
          }
        }
        move({ ...p, z: c.z }, false)
        if (c.dwell) add('dwell', p, c.dwell)
        move({ ...p, z: state.retractInitial ? Math.max(c.initial, c.r) : c.r })
      }
    } else if (axes.length || center || (circular && w.R !== undefined)) {
      if (circular) geometry = arc(p, next(), state, w, scale, (to) => move(to, false), fail)
      else move(next(), state.motion === 0)
    }

    const stop = m === 0 ? 'pause' : m === 1 ? 'optional' : m === 2 || m === 30 ? 'end' : null
    blocks.push({ line, modal: { ...state }, segments, stop, m, arc: geometry })
    if (leaveComp && compStart >= 0) {
      const span = blocks.slice(compStart)
      const { code, d } = span[0].modal.comp!
      const register = start.offsets.tools[d - 1]
      const offset = (register.diameter + register.diaWear) * (code === 41 ? 0.5 : -0.5)
      const originalCount = span.reduce((n, b) => n + b.segments.length, 0)
      count -= originalCount
      compensate(
        span,
        offset,
        (b, msg) => {
          throw new ProgramError(b.line, msg)
        },
        MAX_SEGMENTS - count,
        spec,
      )
      count += span.reduce((n, b) => n + b.segments.length, 0)
      compStart = -1
    }
    if (stop === 'end') break
  }
  if (compStart >= 0)
    throw new ProgramError(blocks[compStart].line, 'Cutter compensation must be cancelled with G40')
  if (!blocks.length) throw new ProgramError(0, 'There are no blocks to run')
  let seconds = 0
  for (const b of blocks) for (const seg of b.segments) seconds += seg.seconds
  return { blocks, seconds, end: p }
}

export function activeCodes(m: Modal) {
  return [
    'G' + pad(m.cycle?.code ?? m.motion),
    'G' + m.plane,
    m.metric ? 'G21' : 'G20',
    m.absolute ? 'G90' : 'G91',
    'G' + m.wcs,
    m.h ? 'G43 H' + pad(m.h) : 'G49',
    m.spindle > 0 ? 'M03' : m.spindle < 0 ? 'M04' : 'M05',
    m.coolant ? 'M08' : 'M09',
    m.comp ? 'G' + m.comp.code + ' D' + pad(m.comp.d) : 'G40',
    m.retractInitial ? 'G98' : 'G99',
    'G94',
  ]
}
