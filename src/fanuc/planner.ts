import {
  AXES,
  HOME,
  distance,
  fmt,
  outOfRange,
  pad,
  point,
  wcsName,
  workOrigin,
  type Axis,
  type Modal,
  type Offsets,
  type Point,
} from '../cnc/machine'
import {
  arc,
  MAX_CHARS,
  MAX_SEGMENTS,
  ProgramError,
  type Block,
  type OffsetWrite,
  type Plan,
  type Segment,
  type StartState,
  type Words,
} from '../cnc/planner'
import { compensate, type ArcGeometry } from '../cnc/compensation'

export const TOOL_OFFSETS = 400
export const EXTRA_WCS = 48
// Values that are parameters on a real control and fixed in this simulator.
const PECK_CLEARANCE = 1
const HIGH_SPEED_RETRACT = 1
const MAX_NESTING = 10
const MAX_BLOCKS = 50000

export type FanucStart = StartState & {
  // IS-B decimal input: X10 is 0.010 mm. Calculator input reads it as 10 mm.
  calculator: boolean
  // MDI and manual functions may end without M02, M30 or M99.
  open: boolean
  name?: string
  find: (number: number) => { name: string; text: string } | undefined
}

const groups = [
  [0, 1, 2, 3],
  [17, 18, 19],
  [20, 21],
  [90, 91],
  [94, 95],
  [98, 99],
  [40, 41, 42],
  [43, 44, 49],
  [54, 54.1, 55, 56, 57, 58, 59],
  [61, 64],
  [73, 74, 76, 80, 81, 82, 83, 84, 85, 86, 89],
  // Group 00 and the cancel codes that safety lines often contain.
  [4],
  [9],
  [10],
  [28, 30],
  [52],
  [53],
  [11],
  [15],
  [50],
  [50.1],
  [67],
  [69],
]
// Real G codes left out of this simulator, as opposed to nonexistent ones.
const omitted = [
  5, 5.1, 8, 7.1, 16, 27, 29, 31, 33, 37, 45, 46, 47, 48, 51, 51.1, 60, 62, 63, 65, 66, 68, 75, 77, 78, 79,
  87, 88, 92, 93, 96, 97,
]
const supportedM = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 19, 29, 30, 98, 99]
const integers = 'NOMTHDSLK'
const lengths = 'XYZIJKRQ'
const cycles = [73, 74, 76, 81, 82, 83, 84, 85, 86, 89]

type Line = { index: number; text: string }
type Frame = { name?: string; lines: Line[]; at: number; repeats: number }
type Fail = (message: string, code?: string) => never

export const programNumber = (text: string) => {
  const match = text.match(/^\s*(?:%[^\n]*\n\s*)*[O:]\s*(\d{1,8})/i)
  return match ? Number(match[1]) : undefined
}
function split(text: string): Line[] {
  // One NC block per EOB. The editor stores a line break for each of them.
  return text
    .split(/\r\n?|\n/)
    .flatMap((line, index) =>
      line
        .replace(/\([^()]*\)/g, ' ')
        .split(';')
        .map((part) => ({ index, text: part.trim().toUpperCase() })),
    )
    .filter(({ text }) => text)
}
const sequence = (line: Line) => {
  const match = line.text.match(/^\/?\d?\s*N\s*(\d+)/)
  return match ? Number(match[1]) : undefined
}

function read(raw: string, start: FanucStart, state: Modal, fail: Fail) {
  if (raw.startsWith('/')) {
    if (start.blockDelete) return
    raw = raw.replace(/^\/[1-9]?(?=\s*[A-Z])/, '').trim()
  }
  if (!raw || raw.startsWith('%')) return
  if (/#|\[|IF|WHILE|GOTO|END/.test(raw)) fail('Custom macros are not simulated')
  const words: Words = {}
  const decimal: Record<string, boolean> = {}
  let g: number[] = []
  const token = /([A-Z:])\s*([+-]?)(\d*\.?\d*)\s*/y
  for (let pos = 0; pos < raw.length;) {
    token.lastIndex = pos
    const word = token.exec(raw)
    if (!word) return fail('Unreadable text "' + raw.slice(pos, pos + 16) + '"', 'PS0009')
    pos = token.lastIndex
    const [, address, sign, digits] = word
    const key = address === ':' ? 'O' : address
    if (!'GMNOSTHDFXYZIJKRPQL'.includes(key)) fail('Address ' + key + ' is not used here', 'PS0009')
    if (!/\d/.test(digits)) fail(key + ' has no number', 'PS0004')
    const value = Number(sign + digits)
    if (Math.abs(value) > 1e8) fail(key + ' has too many digits', 'PS0004')
    if (key === 'G') {
      if (sign) fail('G' + sign + digits, 'PS0010')
      const group = groups.find((codes) => codes.includes(value))
      if (!group) {
        if (omitted.includes(value)) fail('G' + digits + ' is not simulated')
        return fail('G' + digits, 'PS0010')
      }
      // The last code of a group is effective.
      g = [...g.filter((code) => !group.includes(code)), value]
      continue
    }
    if (integers.includes(key) && digits.includes('.')) {
      // K is an arc center as well as a repeat count.
      if (key !== 'K') fail(key + digits, 'PS0007')
    }
    if (value < 0 && 'NOMTHDSLFP'.includes(key)) fail(key + sign + digits, 'PS0006')
    if (key === 'M' && !supportedM.includes(value)) fail('M' + digits + ' is not simulated')
    words[key] = value
    decimal[key] = digits.includes('.')
  }
  if (!g.length && Object.keys(words).every((key) => key === 'N' || key === 'O')) return
  if (g.includes(20) || g.includes(21)) state.metric = g.includes(21)
  const unit = state.metric ? 1 : 25.4
  const least = start.calculator ? unit : state.metric ? 0.001 : 0.00254
  // Coordinates in millimeters. K keeps its plain value for repeat counts.
  const mm: Words = {}
  for (const key of lengths) {
    const value = words[key]
    if (value !== undefined) mm[key] = value * (decimal[key] ? unit : least)
  }
  return { words, mm, decimal, g, unit }
}

export function planFanuc(
  text: string,
  start: FanucStart,
  from: { line?: number; sequence?: number } = {},
): Plan {
  if (text.length > MAX_CHARS) throw new ProgramError(0, 'The file is too large (limit 512 Ki characters)')
  const { spec } = start
  const blocks: Block[] = []
  const offsets: Offsets = {
    work: start.offsets.work.map((p) => ({ ...p })),
    tools: start.offsets.tools.map((t) => ({ ...t })),
    ext: { ...(start.offsets.ext ?? point()) },
  }
  let p: Point = { ...start.machine }
  const state: Modal = { ...start.modal, cycle: undefined, comp: undefined }
  let count = 0
  let visited = 0
  // Cutter compensation: the span starts with the first XY move after G41/G42
  // and ends with the first XY move after G40.
  let span = -1
  let leaving = false
  let fault: ProgramError | undefined
  let loop: Plan['loop']
  let segments: Segment[] = []
  let writes: OffsetWrite[] = []

  const main: Frame = { name: start.name, lines: split(text), at: 0, repeats: 1 }
  const frames: Frame[] = [main]
  let current: Line = main.lines[0] ?? { index: 0, text: '' }
  const fail = (message: string, code?: string): never => {
    throw new ProgramError(current.index, message, code, frames.at(-1)?.name)
  }
  const seek = (frame: Frame, number: number) => {
    const at = frame.lines.findIndex((line) => sequence(line) === number)
    if (at < 0) fail('N' + number, 'PS0078')
    frame.at = at
  }

  function add(kind: Segment['kind'], to: Point, seconds: number, extra: Partial<Segment> = {}) {
    if (++count > MAX_SEGMENTS) fail('The expanded program is too long')
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 86400) fail('Move time is out of range')
    segments.push({ kind, from: p, to, seconds, tool: state.tool, ...extra })
    p = to
  }
  function move(to: Point, rapid = true, extra: Partial<Segment> = {}) {
    if (!rapid && state.feed <= 0) fail('Program a feed rate F', 'PS0011')
    const bad = outOfRange(to, spec)
    // The axes stop at the limit, then the alarm comes up.
    let end = to
    if (bad && Number.isFinite(to.x + to.y + to.z)) {
      let part = 1
      for (const a of AXES) {
        const limit = to[a] > 0 ? 0 : -spec.travel[a]
        if (to[a] > 1e-6 || to[a] < -spec.travel[a] - 1e-6)
          part = Math.min(part, Math.max(0, (limit - p[a]) / (to[a] - p[a])))
      }
      end = point()
      for (const a of AXES) end[a] = p[a] + (to[a] - p[a]) * part
    }
    const length = distance(end, p)
    if (length > 1e-9)
      add(rapid ? 'rapid' : 'feed', end, (length * 60) / (rapid ? spec.rapid : state.feed), extra)
    if (bad)
      fail(
        bad.toUpperCase() + ' axis, machine position ' + fmt(to[bad]) + ' mm',
        to[bad] > 0 ? 'OT0500' : 'OT0501',
      )
  }
  function push(line: number, geometry?: ArcGeometry, stop: Block['stop'] = null, m?: number) {
    if (blocks.length >= MAX_BLOCKS) fail('The expanded program is too long')
    blocks.push({
      line,
      modal: { ...state, local: state.local && { ...state.local } },
      segments,
      stop,
      m,
      arc: geometry,
      writes: writes.length ? writes : undefined,
      program: frames.at(-1)!.name,
    })
  }

  // Runs one block. Returns true when the program has ended.
  function execute(line: Line): boolean {
    const parsed = read(line.text, start, state, fail)
    if (!parsed) return false
    const { words: w, mm, decimal, g, unit } = parsed
    const has = (code: number) => g.includes(code)
    const m = w.M
    const frame = frames.at(-1)!
    let geometry: ArcGeometry | undefined

    if (has(90) || has(91)) state.absolute = has(90)
    if (has(98) || has(99)) state.retractInitial = has(98)
    if (has(61) || has(64)) state.exact = has(61)
    if (has(94)) state.perRev = undefined
    if (has(95)) state.perRev = state.perRev ?? 0
    for (const code of [17, 18, 19] as const)
      if (has(code)) {
        if (span >= 0 && code !== state.plane) fail('Cancel G41/G42 first', 'PS0037')
        state.plane = code
      }
    if (has(54.1) || (has(54) && w.P !== undefined && m !== 98 && m !== 99)) {
      if (!w.P || w.P > EXTRA_WCS || decimal.P) fail('G54.1 P' + (w.P ?? ''), 'PS0030')
      state.wcs = 59 + w.P!
    } else for (const code of g) if (code >= 54 && code <= 59) state.wcs = code

    const newCycle = cycles.find(has)
    const motion = g.find((code) => code <= 3)
    if (motion !== undefined) {
      state.motion = motion
      if (!newCycle) state.cycle = undefined
    }
    if (has(80)) state.cycle = undefined
    if (!newCycle && (has(80) || motion !== undefined)) state.rigid = undefined

    if (w.S !== undefined) state.rpm = Math.min(w.S, spec.maxRpm)
    if (w.F !== undefined) {
      // F is read as a plain value. Digits without a point are not scaled.
      if (state.perRev !== undefined) state.perRev = w.F * unit
      else state.feed = Math.min(w.F * unit, spec.maxFeed)
    }
    if (state.perRev !== undefined) state.feed = Math.min(state.perRev * state.rpm, spec.maxFeed)
    if (w.T !== undefined) {
      if (w.T > spec.pockets) fail('T' + w.T + ' is not in the turret (T1 to T' + spec.pockets + ')')
      state.selected = w.T
    }
    for (const key of ['H', 'D'] as const)
      if (w[key] !== undefined && w[key]! > TOOL_OFFSETS) fail(key + w[key], 'PS0030')
    if (w.H !== undefined) state.hWord = w.H
    if (w.D !== undefined) state.dWord = w.D

    const isDwell = has(4)
    const isSetting = has(10)
    // X, Y and Z are data rather than positions in these blocks.
    const coordinates = AXES.filter((a) => mm[a.toUpperCase()] !== undefined)
    const axes = isDwell || isSetting || has(52) ? [] : coordinates

    if (isSetting) setOffsets(w, mm, decimal)
    if (has(52)) {
      if (!coordinates.length) fail('G52 needs an axis')
      state.local = { ...(state.local ?? point()) }
      for (const a of coordinates) state.local[a] = mm[a.toUpperCase()]!
    }

    if (m === 6) {
      if (span >= 0) fail('Cancel cutter compensation before a tool change')
      if (axes.length) fail('Program M06 and axis moves in separate blocks')
      if (state.selected < 1) fail('Program a tool number for the change')
      state.spindle = 0
      state.coolant = false
      state.cycle = undefined
      if (state.tool !== state.selected) {
        move({ ...p, z: 0 })
        add('atc', p, spec.atcSeconds, { tool: state.selected })
      }
      // Unlike the Haas control, H stays as programmed.
      state.tool = state.selected
    }
    if (has(49) || ((has(43) || has(44)) && w.H === 0)) {
      state.h = 0
      state.lengthSign = undefined
    } else if (has(43) || has(44)) {
      state.h = state.hWord ?? 0
      state.lengthSign = has(44) ? -1 : 1
    } else if (w.H !== undefined && state.h) state.h = w.H

    if (m === 3 || m === 4) state.spindle = m === 3 ? 1 : -1
    if (m === 5 || m === 19) state.spindle = 0
    if (m === 7 || m === 8) state.coolant = true
    if (m === 9) state.coolant = false
    if (m === 29) {
      if (!state.rpm) fail('M29 needs a spindle speed S', 'PS0200')
      state.rigid = true
    }

    if (has(41) || has(42)) {
      const code = has(41) ? 41 : 42
      if (state.plane !== 17) fail('Cutter compensation is simulated in the G17 plane only', 'PS0037')
      if (state.cycle || newCycle) fail('Cancel the canned cycle before G41/G42')
      const d = state.dWord ?? 0
      if (span >= 0 && (state.comp?.code !== code || state.comp?.d !== d))
        fail('Changing the side or D number during cutter compensation is not simulated')
      state.comp = { code, d }
      leaving = false
    } else if (state.comp && w.D !== undefined && w.D !== state.comp.d) {
      if (span >= 0) fail('Changing the D number during cutter compensation is not simulated')
      state.comp = { ...state.comp, d: w.D }
    }
    if (has(40) && state.comp) {
      // Without a contour there is nothing to correct.
      if (span < 0) state.comp = undefined
      else leaving = true
    }

    const offset = workOrigin(offsets, state)
    const target = (a: Axis) => (state.absolute ? offset[a] : p[a]) + mm[a.toUpperCase()]!
    const next = () => {
      const to = { ...p }
      for (const a of axes) to[a] = target(a)
      return to
    }
    const center =
      mm.I !== undefined || mm.J !== undefined || (mm.K !== undefined && !newCycle && !state.cycle)
    const inPlane = axes.includes('x') || axes.includes('y') || (center && state.motion > 1)
    if (span >= 0) {
      if (has(28) || has(30) || has(53) || newCycle) fail('Cancel cutter compensation with G40 first')
      if (axes.includes('z') && inPlane)
        fail('Z together with X or Y in cutter compensation is not simulated')
    }
    if (state.comp && span < 0 && inPlane) {
      if (state.motion > 1) fail('Start cutter compensation on G00 or G01', 'PS0034')
      if (axes.includes('z')) fail('Z together with X or Y in cutter compensation is not simulated')
      span = blocks.length
    }

    if (isDwell) {
      const { P, X } = w
      if (P === undefined && X === undefined) fail('G04 needs P or X')
      if (P !== undefined && decimal.P) fail('G04 P is in milliseconds', 'PS0007')
      const seconds = P !== undefined ? P / 1000 : X! * (decimal.X || start.calculator ? 1 : 0.001)
      if (seconds < 0 || seconds > 3600) fail('Dwell must be 0 to 3600 seconds')
      if (seconds) add('dwell', p, seconds)
    } else if (has(28) || has(30)) {
      if (state.cycle) fail('Cancel the canned cycle first', 'PS0044')
      if (has(30) && w.P !== undefined && ![2, 3, 4].includes(w.P)) fail('G30 P' + w.P, 'PS0046')
      if (!axes.length) fail('G' + (has(28) ? 28 : 30) + ' needs an axis')
      move(next())
      const end = { ...p }
      for (const a of axes) end[a] = HOME[a]
      move(end)
    } else if (has(53)) {
      if (state.cycle || newCycle) fail('Cancel the canned cycle before G53')
      // G53 only works in absolute mode. The control ignores it with G91.
      if (state.absolute) {
        const to = { ...p }
        for (const a of axes) to[a] = mm[a.toUpperCase()]!
        move(to, state.motion !== 1)
      }
    } else if (newCycle || state.cycle) {
      cannedCycle(newCycle, axes, w, mm, decimal, target, next)
    } else if (axes.length || (state.motion > 1 && center)) {
      if (state.motion > 1) {
        if (!center && mm.R === undefined) fail('G0' + state.motion, 'PS0022')
        const third = state.plane === 17 ? 'K' : state.plane === 18 ? 'J' : 'I'
        if (mm[third] !== undefined) fail(third + ' is not in the selected plane', 'PS0021')
        if (state.feed <= 0) fail('Program a feed rate F', 'PS0011')
        geometry = arc(p, next(), state, mm, 1, (to) => move(to, false), fail)
      } else move(next(), state.motion === 0)
    }

    if (span >= 0 && m !== undefined && [0, 1, 2, 30].includes(m))
      fail('Cancel cutter compensation with G40 before M' + pad(m))
    const main = frames.length === 1
    const stop = m === 0 ? 'pause' : m === 1 ? 'optional' : m === 2 || m === 30 ? 'end' : null
    // The spindle and coolant stop when the program ends.
    push(line.index, geometry, stop, m)
    if (span >= 0 && leaving && inPlane) {
      if (state.motion > 1) fail('Cancel cutter compensation on G00 or G01', 'PS0034')
      finishSpan()
    }
    if (stop === 'end') return true

    if (m === 98) {
      if (w.P === undefined) fail('M98 needs a program number P', 'PS0076')
      const digits = String(w.P)
      const packed = w.L === undefined && digits.length > 4
      const number = packed ? Number(digits.slice(-4)) : w.P!
      const repeats = w.L ?? (packed ? Number(digits.slice(0, -4)) : 1)
      if (frames.length > MAX_NESTING) fail('Subprograms can be nested ' + MAX_NESTING + ' deep', 'PS0077')
      const found = start.find(number)
      if (!found) return fail('O' + pad(number, 4), 'PS0076')
      if (repeats > 0) frames.push({ name: found.name, lines: split(found.text), at: 0, repeats })
    } else if (m === 99) {
      if (main) {
        loop = { sequence: w.P }
        if (w.P !== undefined && !frame.lines.some((l) => sequence(l) === w.P)) fail('N' + w.P, 'PS0078')
        return true
      }
      if (--frame.repeats > 0) frame.at = 0
      else {
        frames.pop()
        if (w.P !== undefined) seek(frames.at(-1)!, w.P)
      }
    }
    return false
  }

  function finishSpan() {
    const list = blocks.slice(span)
    const { code, d } = state.comp!
    const entry = d ? offsets.tools[d - 1] : undefined
    const radius = entry ? (entry.diameter + entry.diaWear) / 2 : 0
    const before = list.reduce((n, b) => n + b.segments.length, 0)
    count -= before
    const first = span
    span = -1
    leaving = false
    state.comp = undefined
    list.at(-1)!.modal.comp = undefined
    try {
      compensate(
        list,
        code === 41 ? radius : -radius,
        (b, message, alarm) => {
          throw new ProgramError(b.line, message, alarm, b.program)
        },
        MAX_SEGMENTS - count,
        spec,
      )
    } catch (e) {
      // The contour has no usable path, so stop in front of it.
      blocks.length = first
      segments = []
      throw e
    }
    count += list.reduce((n, b) => n + b.segments.length, 0)
  }

  function setOffsets(w: Words, mm: Words, decimal: Record<string, boolean>) {
    const kind = w.L
    if (kind === 2 || kind === 20) {
      const limit = kind === 2 ? 6 : EXTRA_WCS
      const number = w.P ?? (kind === 2 ? 0 : 1)
      if (number > limit || decimal.P || (kind === 20 && !number))
        fail('G10 L' + kind + ' P' + number, 'PS0031')
      const index = kind === 20 ? 5 + number : number - 1
      const value = { ...(index < 0 ? offsets.ext! : offsets.work[index]) }
      for (const a of AXES) {
        const v = mm[a.toUpperCase()]
        if (v !== undefined) value[a] = (state.absolute ? 0 : value[a]) + v
      }
      if (index < 0) offsets.ext = value
      else offsets.work[index] = value
      writes.push({ table: 'work', index, value })
      return
    }
    const fields: Record<number, 'length' | 'wear' | 'diameter' | 'diaWear'> = {
      10: 'length',
      11: 'wear',
      12: 'diameter',
      13: 'diaWear',
    }
    const field = kind === undefined ? undefined : fields[kind]
    if (!field) return fail('G10 L' + (kind ?? '') + ' is not simulated')
    if (!w.P || w.P > TOOL_OFFSETS || decimal.P) fail('G10 P' + (w.P ?? ''), 'PS0031')
    if (mm.R === undefined) fail('G10 L' + kind + ' needs R')
    const index = w.P! - 1
    // D registers hold a radius. The simulator stores the diameter.
    const scale = kind! >= 12 ? 2 : 1
    const value = (state.absolute ? 0 : offsets.tools[index][field]) + mm.R! * scale
    offsets.tools[index][field] = value
    writes.push({ table: 'tool', index, field, value })
  }

  function cannedCycle(
    code: number | undefined,
    axes: readonly Axis[],
    w: Words,
    mm: Words,
    decimal: Record<string, boolean>,
    target: (a: Axis) => number,
    next: () => Point,
  ) {
    if (state.plane !== 17) fail('Canned cycles are simulated in the G17 plane only', 'PS0021')
    const old = state.cycle
    const c = old
      ? { ...old, code: code ?? old.code }
      : { code: code!, initial: p.z, r: p.z, z: p.z, peck: 0, dwell: 0 }
    if (mm.R !== undefined) c.r = state.absolute ? workOrigin(offsets, state).z + mm.R : c.initial + mm.R
    if (mm.Z !== undefined) c.z = state.absolute ? target('z') : c.r + mm.Z
    if (mm.Q !== undefined) c.peck = Math.abs(mm.Q)
    if (w.P !== undefined) {
      if (decimal.P) fail('P is in milliseconds', 'PS0007')
      c.dwell = w.P / 1000
    }
    state.cycle = c
    // Blocks without a position only store data.
    if (!axes.length && mm.R === undefined) return
    if (!Number.isInteger(w.K ?? 1) || (w.K ?? 1) < 0 || (w.K ?? 1) > 9999) fail('Repeat count K')
    if (w.L !== undefined) fail('Use K for the repeat count', 'PS0009')
    const repeats = w.K ?? 1
    if (!repeats) return
    if ((c.code === 73 || c.code === 83) && c.peck < 0.001) fail('G' + c.code + ' needs Q', 'PS0045')
    if (c.z > c.r + 1e-9) fail('The hole bottom Z is above the R point')
    const tapping = c.code === 74 || c.code === 84
    if (tapping) checkTap()
    const spin = state.spindle
    const dwell = (extra: Partial<Segment> = {}) => {
      if (c.dwell) add('dwell', p, c.dwell, extra)
    }
    for (let i = 0; i < repeats; i++) {
      // Boring cycles leave the hole with the spindle stopped.
      const restart = i && (c.code === 76 || c.code === 86) ? { spindle: spin } : {}
      move({ ...next(), z: p.z }, true, restart)
      move({ ...p, z: c.r })
      const up = { ...p, z: c.r }
      if (tapping) {
        const cw = c.code === 84 ? 1 : -1
        const tap = (spindle: 1 | -1): Partial<Segment> => ({ tapping: true, spindle })
        move({ ...p, z: c.z }, false, tap(cw))
        dwell({ tapping: true })
        move(up, false, tap(cw === 1 ? -1 : 1))
        state.spindle = state.rigid ? 0 : cw
      } else if (c.code === 73 || c.code === 83) {
        for (let z = c.r - c.peck; z > c.z + 1e-6; z -= c.peck) {
          move({ ...p, z }, false)
          if (c.code === 73) move({ ...p, z: Math.min(c.r, z + HIGH_SPEED_RETRACT) })
          else {
            move(up)
            move({ ...p, z: Math.min(c.r, z + PECK_CLEARANCE) })
          }
        }
        move({ ...p, z: c.z }, false)
      } else {
        move({ ...p, z: c.z }, false)
        if (c.code === 82 || c.code === 89 || c.code === 76) dwell()
        if (c.code === 85 || c.code === 89) move(up, false)
      }
      const top = { ...p, z: state.retractInitial ? Math.max(c.initial, c.r) : c.r }
      if (c.code === 76) {
        // Orient, shift away from the wall along +X, leave, then shift back.
        const clear = { clear: true, spindle: 0 as const }
        move({ ...p, x: p.x + c.peck }, true, clear)
        move({ ...p, z: top.z }, true, clear)
        move(top, true, clear)
      } else move(top, true, c.code === 86 ? { spindle: 0 } : {})
    }
  }
  function checkTap() {
    if (!state.rpm) fail('Tapping needs a spindle speed S', 'PS0200')
    if (state.feed <= 0) fail('Tapping needs a feed rate F', state.rigid ? 'PS0201' : 'PS0011')
    const tool = spec.tools[state.tool - 1]
    if (tool?.kind !== 'Tap') fail('T' + state.tool + ' is not a tap')
    const pitch = state.feed / state.rpm
    if (tool?.pitch && Math.abs(pitch / tool.pitch - 1) > 0.01)
      fail(
        'F / S gives a pitch of ' +
          fmt(pitch) +
          ' mm, but T' +
          state.tool +
          ' has ' +
          fmt(tool.pitch) +
          ' mm',
      )
  }

  try {
    if (from.sequence !== undefined) seek(main, from.sequence)
    if (from.line)
      main.at = Math.max(
        0,
        main.lines.findIndex((l) => l.index >= from.line!),
      )
    for (;;) {
      const frame = frames.at(-1)!
      if (++visited > MAX_BLOCKS * 2) fail('The expanded program is too long')
      if (frame.at >= frame.lines.length) {
        if (frame.lines.length) current = frame.lines.at(-1)!
        if (frames.length === 1 && start.open) break
        fail('The program needs ' + (frames.length > 1 ? 'M99' : 'M02, M30 or M99'), 'PS5010')
      }
      current = frame.lines[frame.at++]
      segments = []
      writes = []
      if (execute(current)) break
    }
    if (span >= 0) fail('Cancel cutter compensation with G40')
  } catch (e) {
    if (!(e instanceof ProgramError)) throw e
    fault = e
    if (span >= 0) blocks.length = span
    else if (segments.length && blocks.at(-1)?.segments !== segments && blocks.length < MAX_BLOCKS) {
      // Run the good part of the bad block before the alarm.
      push(current.index)
    }
  }
  if (!blocks.length) {
    if (fault) throw fault
    throw new ProgramError(0, 'There are no blocks to run')
  }
  let seconds = 0
  for (const b of blocks) for (const seg of b.segments) seconds += seg.seconds
  return { blocks, seconds, end: blocks.at(-1)!.segments.at(-1)?.to ?? p, fault, loop }
}

// Modal G codes in the order the control lists them.
export function fanucCodes(m: Modal) {
  const cycle = m.cycle?.code
  return [
    'G' + pad(m.motion),
    'G' + m.plane,
    m.absolute ? 'G90' : 'G91',
    m.perRev === undefined ? 'G94' : 'G95',
    m.metric ? 'G21' : 'G20',
    m.comp ? 'G' + m.comp.code : 'G40',
    m.h ? (m.lengthSign === -1 ? 'G44' : 'G43') : 'G49',
    cycle ? 'G' + cycle : 'G80',
    m.retractInitial ? 'G98' : 'G99',
    wcsName(m.wcs).split(' ')[0],
    m.exact ? 'G61' : 'G64',
  ]
}
