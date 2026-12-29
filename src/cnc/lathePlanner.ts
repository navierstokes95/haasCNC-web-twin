import { compensate, type ArcGeometry } from './compensation'
import {
  LATHE_OFFSETS,
  clamp,
  distance,
  outOfRange,
  point,
  subtract,
  workOrigin,
  type MachineSpec,
  type Modal,
  type Offsets,
  type Point,
} from './machine'
import {
  MAX_CHARS,
  MAX_SEGMENTS,
  ProgramError,
  type Block,
  type OffsetWrite,
  type Plan,
  type Segment,
  type StartState,
  type Words,
} from './planner'
import { roughing, type Trace } from './latheRoughing'

// Values the Haas control keeps in its settings. The manuals name the setting
// but not its default, so these are assumptions (docs/haas-st10.md).
export const LATHE_SETTINGS = {
  peckRetract: 1, // Setting 22, mm
  roughRetract: 1, // Setting 287, mm
  threadFinish: 0.05, // Setting 86, mm radius
  threadMinimum: 0.03, // Setting 99, mm radius
  threadChamfer: 1, // Setting 95, in threads. This default is in the manual.
}
// Seconds the control waits for M21/M22 and to unclamp, turn and clamp the
// turret. Not published; assumptions.
const TAILSTOCK_WAIT = 2.5
const INDEX_PER_STATION = 0.1
// Time to turn the spindle around at the end of G84. An assumption as well.
const REVERSAL = 0.2
const MAX_NESTING = 9
const MAX_BLOCKS = 50000

const groups = [
  [0, 1, 2, 3, 90, 92, 94],
  [4, 10, 28, 50, 53, 70, 71, 72, 73, 74, 75, 76],
  [18],
  [20, 21],
  [40, 41, 42],
  [54, 55, 56, 57, 58, 59],
  [80, 81, 82, 83, 84, 85],
  [96, 97],
  [98, 99],
]
const drilling = [81, 82, 83, 84, 85]
const supportedM = [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 21, 22, 23, 24, 30, 97, 98, 99]

export type LatheStart = StartState & {
  name?: string
  // Finds the program that M98 calls.
  find?: (number: number) => { name: string; text: string } | undefined
}
type Fail = (message: string) => never
type Row = {
  line: number
  n?: number
  g: number[]
  words: Words
  dwell: number
  corner?: { round: boolean; size: number }
}
type Frame = { name?: string; rows: Row[]; at: number; first: number; repeats: number; line?: number }
// One straight or circular move of the programmed path, in work radii.
type Move = {
  row: Row
  rapid: boolean
  from: Point
  to: Point
  arc?: ArcGeometry
}

function read(raw: string, line: number, blockDelete: boolean): Row | null {
  const fail = (message: string): never => {
    throw new ProgramError(line, message)
  }
  raw = raw
    .toUpperCase()
    .replace(/\([^()]*\)/g, '')
    .split(';')[0]
    .trim()
  if (raw.startsWith('/')) {
    if (blockDelete) return null
    raw = raw.slice(1).trim()
  }
  if (!raw || raw === '%') return null
  if (/#|\[|\b(IF|WHILE|GOTO|END)/.test(raw)) fail('Macros are not simulated')
  const words: Words = {}
  const g: number[] = []
  let fractionalP = false
  let corner: Row['corner']
  const token = /(,?[A-Z])\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*/y
  for (let pos = 0; pos < raw.length;) {
    token.lastIndex = pos
    const word = token.exec(raw)
    if (!word) return fail('Unreadable text "' + raw.slice(pos, pos + 16) + '"')
    pos = token.lastIndex
    const [, key, text] = word
    const value = Number(text)
    if (!Number.isFinite(value) || Math.abs(value) > 1e8) fail(key + ' value is out of range')
    if (key === ',C' || key === ',R') {
      if (corner) fail('Use either ,C or ,R in a block')
      corner = { round: key === ',R', size: Math.abs(value) }
      continue
    }
    if (key.length > 1) fail(key + ' is not supported')
    if ('GMNOTL'.includes(key) && (!Number.isInteger(value) || value < 0))
      fail(key + ' must be a whole number of 0 or more')
    if (key === 'G') {
      const group = groups.find((codes) => codes.includes(value))
      if (!group) return fail('G' + text + ' is not supported on the ST-10')
      if (g.some((code) => group.includes(code))) fail('Two G codes from the same group in one block')
      g.push(value)
      continue
    }
    if (!'MNOSTFXZUWIJKRPQDAL'.includes(key)) fail(key + ' address is not supported on the ST-10')
    if (words[key] !== undefined)
      fail(key === 'M' ? 'Only one M code is allowed in a block' : key + ' is repeated in the block')
    if (key === 'M' && !supportedM.includes(value)) fail('M' + text + ' is not supported on the ST-10')
    if (key === 'P') fractionalP = text.includes('.')
    words[key] = value
  }
  const dwell = (words.P ?? 0) * (fractionalP ? 1 : 0.001)
  return { line, n: words.N, g, words, dwell, corner }
}
const parse = (text: string, blockDelete: boolean) =>
  text.split(/\r\n?|\n/).flatMap((raw, line) => read(raw, line, blockDelete) ?? [])

const moves = (row: Row) => ['X', 'U', 'Z', 'W'].some((key) => row.words[key] !== undefined)
// Tip position relative to the center of the nose, in nose radii, for the tip
// directions 0 to 9 of the tool geometry page.
const TIPS: [x: number, z: number][] = [
  [0, 0],
  [1, 1],
  [1, -1],
  [-1, -1],
  [-1, 1],
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
  [0, 0],
]
// The compensation module works in XY. Seen from the operator Z runs to the
// right and X up, so they take the places of X and Y.
const toPlane = (p: Point) => point(p.z, p.x)
const fromPlane = (p: Point) => point(p.y, 0, p.x)

// Center and sweep of a G02/G03 move.
function arcOf(from: Point, to: Point, ccw: boolean, words: Words, scale: number, fail: Fail): ArcGeometry {
  const dz = to.z - from.z,
    dx = to.x - from.x
  const chord = Math.hypot(dz, dx)
  let k = (words.K ?? 0) * scale,
    i = (words.I ?? 0) * scale
  if (words.R !== undefined) {
    if (words.I !== undefined || words.K !== undefined) fail('R cannot be combined with I or K')
    const r = words.R * scale
    if (!chord || Math.abs(r) * 2 < chord - 1e-4) fail('Arc radius R is not valid')
    const h = (Math.sqrt(Math.max(0, r * r - (chord * chord) / 4)) * (ccw === r > 0 ? 1 : -1)) / chord
    k = dz / 2 - h * dx
    i = dx / 2 + h * dz
  }
  const radius = Math.hypot(k, i)
  if (radius < 1e-5 || Math.abs(radius - Math.hypot(dz - k, dx - i)) > 0.02)
    fail('Arc start and end radius do not match')
  let sweep = Math.atan2(dx - i, dz - k) - Math.atan2(-i, -k)
  if (ccw && sweep <= 1e-9) sweep += Math.PI * 2
  if (!ccw && sweep >= -1e-9) sweep -= Math.PI * 2
  return { center: point(from.x + i, 0, from.z + k), radius, sweep }
}
// Points along a move after its start. Chords stay within 0.005 mm of an arc.
function flatten({ from, to, arc }: Move): Point[] {
  if (!arc) return [to]
  const { center, radius, sweep } = arc
  const start = Math.atan2(from.x - center.x, from.z - center.z)
  const n = Math.max(
    2,
    Math.ceil(Math.abs(sweep) / Math.min(Math.PI / 24, 2 * Math.acos(Math.max(-1, 1 - 0.005 / radius)))),
  )
  const points = Array.from({ length: n }, (_, s) => {
    const a = start + (sweep * (s + 1)) / n
    return point(center.x + radius * Math.sin(a), 0, center.z + radius * Math.cos(a))
  })
  points[n - 1] = to
  return points
}

// Moves of one block. The nominal end is the programmed corner, which differs
// from the end of the last move when a chamfer or radius follows it.
function resolve(
  row: Row,
  from: Point,
  nominal: Point,
  motion: number,
  scale: number,
  fail: Fail,
  peek: () => Row | undefined,
): { moves: Move[]; nominal: Point } {
  const target = (r: Row, base: Point) => {
    const { X, U, Z, W } = r.words
    if (X !== undefined && U !== undefined) fail('Use X or U, not both')
    if (Z !== undefined && W !== undefined) fail('Use Z or W, not both')
    return point(
      X !== undefined ? (X * scale) / 2 : base.x + ((U ?? 0) * scale) / 2,
      0,
      Z !== undefined ? Z * scale : base.z + (W ?? 0) * scale,
    )
  }
  const end = target(row, nominal)
  const rapid = motion === 0
  if (motion === 2 || motion === 3) {
    if (row.corner) fail('A corner needs a straight G01 move')
    return {
      moves: [{ row, rapid, from, to: end, arc: arcOf(from, end, motion === 3, row.words, scale, fail) }],
      nominal: end,
    }
  }
  const { I, K, R } = row.words
  let corner = row.corner && { ...row.corner, size: row.corner.size * scale }
  let square = false
  if (motion === 1 && (R !== undefined || I !== undefined || K !== undefined)) {
    if (corner || [R, I, K].filter((v) => v !== undefined).length > 1)
      fail('Program only one corner value in a block')
    square = R === undefined
    corner = { round: !square, size: Math.abs((R ?? I ?? K)!) * scale }
  }
  if (!corner?.size) return { moves: [{ row, rapid, from, to: end }], nominal: end }
  if (motion !== 1) fail('A corner needs a straight G01 move')
  const next = peek()
  const nextMotion = next?.g.find((code) => code <= 3) ?? 1
  if (!next || nextMotion !== 1) return fail('A straight G01 move must follow a chamfer or corner radius')
  const after = target(next, end)
  const a = subtract(end, from),
    b = subtract(after, end)
  const la = Math.hypot(a.x, a.z),
    lb = Math.hypot(b.x, b.z)
  if (la < 1e-6 || lb < 1e-6) fail('A corner needs two moves with a length')
  const turn = Math.atan2(a.z * b.x - a.x * b.z, a.z * b.z + a.x * b.x)
  if (Math.abs(turn) < 1e-6 || Math.abs(turn) > Math.PI - 1e-6) fail('The two moves do not form a corner')
  if (square && Math.abs(Math.abs(turn) - Math.PI / 2) > 1e-6)
    fail('I and K chamfers need a 90 degree corner. Use ,C')
  const cut = corner.round ? corner.size * Math.tan(Math.abs(turn) / 2) : corner.size
  if (cut > la + 1e-6 || cut > lb + 1e-6) fail('The corner is larger than the move')
  const first = point(end.x - (a.x / la) * cut, 0, end.z - (a.z / la) * cut)
  const last = point(end.x + (b.x / lb) * cut, 0, end.z + (b.z / lb) * cut)
  let arc: ArcGeometry | undefined
  if (corner.round) {
    const side = Math.sign(turn) * corner.size
    // Left of the first move seen with Z to the right and X up.
    arc = {
      center: point(first.x + (a.z / la) * side, 0, first.z - (a.x / la) * side),
      radius: corner.size,
      sweep: turn,
    }
  }
  const result: Move[] = []
  if (la - cut > 1e-7) result.push({ row, rapid, from, to: first })
  result.push({ row, rapid, from: first, to: last, arc })
  return { moves: result, nominal: end }
}

// Tool nose compensation of a bounded contour. The first and last move are the
// approach and the departure; they link the plain and the compensated path.
function compensateNose(
  path: Move[],
  code: 41 | 42,
  radius: number,
  tip: number,
  spec: MachineSpec,
): Point[][] {
  const blocks: Block[] = path.map(({ row, rapid, from, to, arc }) => ({
    line: row.line,
    modal: { motion: rapid ? 0 : 1, feed: 1000, tool: 1 } as Modal,
    segments: [{ kind: 'feed', from: toPlane(from), to: toPlane(to), seconds: 0, tool: 1 }],
    stop: null,
    arc: arc && { ...arc, center: toPlane(arc.center) },
  }))
  // Travel is checked later, when the positions are in machine coordinates.
  const shift = 1e6
  for (const b of blocks) {
    for (const seg of b.segments)
      for (const p of [seg.from, seg.to]) {
        p.x -= shift
        p.y -= shift
      }
    if (b.arc) b.arc.center = point(b.arc.center.x - shift, b.arc.center.y - shift)
  }
  compensate(
    blocks,
    code === 41 ? radius : -radius,
    (block, message) => {
      throw new ProgramError(block.line, message.replace(/cutter compensation/g, 'tool nose compensation'))
    },
    MAX_SEGMENTS,
    { ...spec, travel: point(4 * shift, 4 * shift, 4 * shift) },
  )
  const [tx, tz] = TIPS[tip] ?? TIPS[0]
  return blocks.map((b, i) =>
    b.segments.map((seg, j) => {
      const p = fromPlane(point(seg.to.x + shift, seg.to.y + shift))
      const departure = i === blocks.length - 1 && j === b.segments.length - 1
      return departure ? p : point(p.x + tx * radius, 0, p.z + tz * radius)
    }),
  )
}

export function planLatheProgram(source: string, start: LatheStart, from: { sequence?: number } = {}): Plan {
  if (source.length > MAX_CHARS) throw new ProgramError(0, 'The file is too large (limit 512 Ki characters)')
  const { spec } = start
  const offsets: Offsets = {
    work: start.offsets.work.map((p) => ({ ...p })),
    tools: start.offsets.tools.map((t) => ({ ...t })),
  }
  const modal: Modal = { ...start.modal, comp: undefined, latheCycle: undefined }
  let pos: Point = { ...start.machine }
  const blocks: Block[] = []
  let count = 0
  let clamped = true
  let loop: Plan['loop']

  const rows = parse(source, start.blockDelete)
  const frames: Frame[] = [{ name: start.name, rows, at: 0, first: 0, repeats: 1 }]
  // Contour between G41/G42 and G40. Its blocks get their moves when it ends.
  let span: { code: 41 | 42; moves: Move[]; blocks: Block[] } | null = null
  let leaving = false

  let row: Row = rows[0] ?? { line: 0, g: [], words: {}, dwell: 0 }
  // A program called with M98 reports its errors at the calling line.
  const line = () => frames.findLast((f) => f.line !== undefined)?.line ?? row.line
  const fail: Fail = (message) => {
    const called = frames.findLast((f) => f.line !== undefined)
    throw new ProgramError(line(), called ? called.name + ' L' + (row.line + 1) + ': ' + message : message)
  }
  const seek = (frame: Frame, number: number) => {
    const at = frame.rows.findIndex((r) => r.n === number)
    return at < 0 ? fail('N' + number + ' was not found') : at
  }
  if (from.sequence !== undefined) frames[0].at = seek(frames[0], from.sequence)

  let segments: Segment[] = []
  let nominal: Point | null = null
  const origin = () => workOrigin(offsets, modal, spec)
  const work = () => subtract(pos, origin())
  const cap = () => Math.min(spec.maxRpm, modal.maxRpmClamp ?? spec.maxRpm)
  // G96 raises the speed towards the center until G50 or the machine limits it.
  function rpmAt(radius: number) {
    if (!modal.spindle) return 0
    if (!modal.css) return Math.min(modal.rpm, cap())
    return Math.min(cap(), Math.round((1000 * modal.css) / (2 * Math.PI * Math.max(0.01, Math.abs(radius)))))
  }
  function add(kind: Segment['kind'], to: Point, seconds: number, extra: Partial<Segment> = {}) {
    if (++count > MAX_SEGMENTS) fail('The expanded program is too long')
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 86400) fail('Move time is out of range')
    if (kind === 'rapid' || kind === 'feed') {
      const bad = outOfRange(to, spec)
      if (bad) fail(bad.toUpperCase() + ' axis is outside the travel of the ST-10')
    }
    segments.push({ kind, from: pos, to, seconds, tool: modal.tool, ...extra })
    pos = to
  }
  // Both axes run at full speed until each arrives, so a rapid move bends.
  function rapidTo(to: Point) {
    const dx = to.x - pos.x,
      dz = to.z - pos.z
    const both = Math.min(Math.abs(dx), Math.abs(dz))
    const rpm = rpmAt(to.x - origin().x)
    const seconds = (mm: number) => (mm * 60) / spec.rapid
    if (both > 1e-7 && Math.abs(Math.abs(dx) - Math.abs(dz)) > 1e-7)
      add('rapid', point(pos.x + Math.sign(dx) * both, 0, pos.z + Math.sign(dz) * both), seconds(both), {
        rpm,
      })
    const rest = Math.max(Math.abs(to.x - pos.x), Math.abs(to.z - pos.z))
    if (rest > 1e-7) add('rapid', to, seconds(rest), { rpm })
  }
  const machineOf = (p: Point) => {
    const o = origin()
    return point(o.x + p.x, 0, o.z + p.z)
  }
  const rapid = (p: Point) => rapidTo(machineOf(p))
  function feed(p: Point, extra: Partial<Segment> = {}) {
    const start = work()
    const length = distance(start, p)
    if (length < 1e-7) return
    if (!(modal.feed > 0)) fail('Program a feed rate F')
    // Constant surface speed changes the speed along the way.
    const parts = modal.css && !extra.threadPitch ? clamp(Math.ceil(Math.abs(p.x - start.x) / 2), 1, 80) : 1
    for (let i = 1; i <= parts; i++) {
      const at = (t: number) => start.x + (p.x - start.x) * t
      const rpm = extra.rpm ?? rpmAt(at((i - 0.5) / parts))
      if (modal.feedPerRev && !rpm) fail('A G99 feed needs a turning spindle. Program S and M03')
      if (extra.threadPitch && modal.feed * rpm > spec.maxFeed)
        fail('The spindle speed is too high for the thread lead')
      const speed = Math.min(spec.maxFeed, modal.feedPerRev ? modal.feed * rpm : modal.feed)
      add(
        'feed',
        machineOf(point(at(i / parts), 0, start.z + ((p.z - start.z) * i) / parts)),
        (length / parts / speed) * 60,
        {
          ...extra,
          rpm,
        },
      )
    }
  }
  const follow = (move: Move, points = flatten(move)) => {
    for (const p of points) (move.rapid ? rapid : feed)(p)
  }
  function push(stop: Block['stop'] = null, writes?: OffsetWrite[]) {
    if (blocks.length >= MAX_BLOCKS) fail('The expanded program is too long')
    const block: Block = { line: line(), modal: { ...modal }, segments, stop, m: row.words.M, writes }
    blocks.push(block)
    segments = []
    return block
  }
  const nose = () => {
    const entry = offsets.tools[modal.h - 1]
    return { radius: (entry?.radius ?? 0) + (entry?.radiusWear ?? 0), tip: entry?.tip ?? 0 }
  }

  function closeSpan() {
    if (!span) return
    const { radius, tip } = nose()
    const { moves, code, blocks: owners } = span
    span = null
    leaving = false
    if (radius < 1e-9) return
    const points = compensateNose(moves, code, radius, tip, spec)
    // Plan the blocks again from the start of the approach.
    const after = { pos, modal: { ...modal } }
    const owned = new Map(owners.map((b) => [b, [] as number[]]))
    moves.forEach((move, i) => owned.get(owners.find((b) => moveOwner.get(move) === b)!)!.push(i))
    pos = machineOf(moves[0].from)
    for (const b of owners) {
      if (!owned.get(b)!.length) {
        for (const seg of b.segments) seg.from = seg.to = pos
        continue
      }
      Object.assign(modal, b.modal)
      segments = []
      for (const i of owned.get(b)!) follow(moves[i], points[i])
      b.segments = segments
    }
    segments = []
    pos = after.pos
    for (const key of Object.keys(modal) as (keyof Modal)[]) delete (modal as Partial<Modal>)[key]
    Object.assign(modal, after.modal)
  }
  const moveOwner = new WeakMap<Move, Block>()

  // The P to Q contour of a multiple repetitive cycle, starting at the present
  // position, with the feed and speed of each block for G70.
  function contour(cycle: number) {
    const { P, Q } = row.words
    if (P === undefined || Q === undefined) return fail('G' + cycle + ' needs P and Q sequence numbers')
    const frame = frames.at(-1)!
    const first = seek(frame, P),
      last = seek(frame, Q)
    if (last < first) fail('Q' + Q + ' comes before P' + P)
    const scale = modal.metric ? 1 : 25.4
    const body = frame.rows.slice(first, last + 1)
    let motion = 0,
      at = work(),
      corner = at
    let comp = modal.comp?.code
    let exits = false
    const path: Move[] = []
    body.forEach((r, i) => {
      if (r.words.M !== undefined || r.words.T !== undefined)
        fail('M and T codes cannot be used between P and Q')
      for (const code of r.g) {
        if (code <= 3) motion = code
        else if (code === 41 || code === 42) comp = code
        else if (code === 40) exits = i === body.length - 1
        else if (code !== 18) fail('G' + code + ' cannot be used between P and Q')
      }
      if (!moves(r)) return
      const result = resolve(r, at, corner, motion, scale, fail, () => body.slice(i + 1).find(moves))
      path.push(...result.moves)
      at = path.at(-1)!.to
      corner = result.nominal
    })
    if (path.length < 2) fail('The contour from P' + P + ' to Q' + Q + ' needs at least two moves')
    const firstRow = body.find(moves)!
    const both =
      (firstRow.words.X ?? firstRow.words.U) !== undefined &&
      (firstRow.words.Z ?? firstRow.words.W) !== undefined
    let points = path.map((move) => flatten(move))
    const { radius, tip } = nose()
    if (comp && radius > 1e-9) {
      const home = work()
      const back: Move = { row: body.at(-1)!, rapid: true, from: at, to: home }
      points = compensateNose(exits ? path : [...path, back], comp, radius, tip, spec).slice(0, path.length)
    }
    return { path, points, both, last, slack: comp ? 2 * radius : 0 }
  }
  // Runs planned roughing moves, then leaves the program after the Q block.
  function run(traces: Trace[]) {
    for (const t of traces) (t.rapid ? rapid : feed)(t.to)
  }

  function thread(to: Point, back: Point, lead: number, first: Point) {
    // The tool leaves at 45 degrees over the last thread unless M24 is active.
    const size = modal.threadChamfer ? LATHE_SETTINGS.threadChamfer * lead : 0
    const length = Math.abs(to.z - first.z)
    const extra = { threadPitch: lead }
    const out = Math.min(size, length / 2, Math.abs(back.x - to.x))
    const side = Math.sign(back.x - to.x)
    if (out > 1e-6) {
      const t = 1 - out / length
      feed(point(first.x + (to.x - first.x) * t, 0, first.z + (to.z - first.z) * t), extra)
      feed(point(to.x + side * out, 0, to.z), extra)
    } else feed(to, extra)
    rapid(point(back.x, 0, to.z))
    rapid(back)
  }
  const leadOf = () => {
    if (!(modal.feed > 0)) return fail('Program the thread lead with F')
    if (!modal.feedPerRev) fail('Threading needs G99, feed per revolution')
    return modal.feed
  }

  function simpleCycle(to: Point) {
    const { code, taper } = modal.latheCycle!
    const s = work()
    if (code === 94) {
      rapid(point(s.x, 0, to.z + taper))
      feed(to)
      feed(point(to.x, 0, s.z))
      rapid(s)
      return
    }
    const first = point(to.x + taper, 0, s.z)
    if (code === 92) {
      const lead = leadOf()
      rapid(first)
      return thread(to, s, lead, first)
    }
    rapid(first)
    feed(to)
    feed(point(s.x, 0, to.z))
    rapid(s)
  }
  function drillingCycle(x: number) {
    const c = modal.latheCycle!
    const s = work()
    if (c.z >= c.r) fail('The hole bottom Z must be below the R plane')
    rapid(point(x, 0, s.z))
    rapid(point(x, 0, c.r))
    const bottom = point(x, 0, c.z),
      plane = point(x, 0, c.r)
    const dwell = () => c.dwell && add('dwell', pos, c.dwell)
    if (c.code === 83) {
      const [first, less, least] = c.peck
      let z = c.r,
        depth = first
      while (z - c.z > 1e-6) {
        if (z < c.r) rapid(point(x, 0, Math.min(c.r, z + LATHE_SETTINGS.peckRetract)))
        z = Math.max(c.z, z - depth)
        feed(point(x, 0, z))
        if (z - c.z <= 1e-6) dwell()
        rapid(plane)
        depth = Math.max(least, depth - less)
      }
    } else if (c.code === 84) {
      if (!modal.rpm) fail('Program the tapping speed S before G84')
      const lead = leadOf()
      const rpm = Math.min(modal.rpm, cap())
      const extra = { tapping: true, threadPitch: lead, rpm }
      feed(bottom, { ...extra, spindle: 1 })
      feed(plane, { ...extra, spindle: -1 })
      add('dwell', pos, REVERSAL, { spindle: modal.spindle })
    } else {
      feed(bottom)
      dwell()
      if (c.code === 85) feed(plane)
    }
    rapid(point(x, 0, s.z))
  }

  // Runs one block. Returns true when the program has ended.
  function execute(): boolean {
    const { g, words: w } = row
    const has = (code: number) => g.includes(code)
    const m = w.M
    if (!g.length && Object.keys(w).every((key) => key === 'N' || key === 'O')) return false
    if (has(20) || has(21)) modal.metric = has(21)
    const scale = modal.metric ? 1 : 25.4
    for (const code of g) {
      if (code <= 3) {
        modal.motion = code
        modal.latheCycle = undefined
      } else if (code >= 54 && code <= 59) modal.wcs = code
      else if (code === 80) modal.latheCycle = undefined
      else if (code === 98 || code === 99) modal.feedPerRev = code === 99
      else if (code === 97) modal.css = undefined
    }
    if (span && (g.some((code) => code >= 54 && code <= 59) || w.T !== undefined))
      fail('Cancel tool nose compensation with G40 first')

    if (has(10)) {
      const p = w.P ?? 0
      const writes: OffsetWrite[] = []
      if ((w.L ?? 2) === 2) {
        if (p < 1 || p > 6) fail('G10 L2 needs P1 to P6 for G54 to G59')
        const value = { ...offsets.work[p - 1] }
        if (w.X !== undefined) value.x = (w.X * scale) / 2
        if (w.U !== undefined) value.x += (w.U * scale) / 2
        if (w.Z !== undefined) value.z = w.Z * scale
        if (w.W !== undefined) value.z += w.W * scale
        offsets.work[p - 1] = value
        writes.push({ table: 'work', index: p - 1, value })
      } else {
        const wear = w.L === 11
        if (w.L !== 10 && !wear) fail('G10 needs L2, L10 or L11')
        if (p < 1 || p > LATHE_OFFSETS) fail('G10 needs P1 to P' + LATHE_OFFSETS)
        const entry = offsets.tools[p - 1]
        const set = (
          field: 'x' | 'z' | 'radius' | 'xWear' | 'zWear' | 'radiusWear' | 'tip',
          value: number,
        ) => {
          entry[field] = value
          writes.push({ table: 'tool', index: p - 1, field, value })
        }
        const x = wear ? 'xWear' : 'x',
          z = wear ? 'zWear' : 'z'
        if (w.X !== undefined) set(x, w.X * scale)
        if (w.U !== undefined) set(x, (entry[x] ?? 0) + w.U * scale)
        if (w.Z !== undefined) set(z, w.Z * scale)
        if (w.W !== undefined) set(z, (entry[z] ?? 0) + w.W * scale)
        if (w.R !== undefined) set(wear ? 'radiusWear' : 'radius', w.R * scale)
        if (w.Q !== undefined) {
          if (!Number.isInteger(w.Q) || w.Q < 0 || w.Q > 9) fail('The tip direction Q must be 0 to 9')
          set('tip', w.Q)
        }
      }
      push(null, writes)
      return false
    }

    if (has(50)) {
      if (!w.S || w.S > spec.maxRpm) fail('G50 S must be 1 to ' + spec.maxRpm)
      modal.maxRpmClamp = w.S
      push()
      return false
    }
    if (has(96) || (w.S !== undefined && modal.css !== undefined)) {
      const speed = w.S === undefined ? modal.css : w.S * (modal.metric ? 1 : 0.3048)
      if (!speed) fail('G96 needs the surface speed S')
      modal.css = speed
    } else if (w.S !== undefined) {
      if (w.S < 0 || w.S > spec.maxRpm) fail('S must be 0 to ' + spec.maxRpm)
      modal.rpm = w.S
    }
    if (w.F !== undefined) {
      if (w.F <= 0) fail('The feed rate F must be above 0')
      modal.feed = w.F * scale
    }

    if (w.T !== undefined) {
      // Txxyy: turret station and offset. Offset 00 cancels the tool offset.
      if (w.T < 100) fail('Program T with station and offset, for example T0101')
      const station = Math.floor(w.T / 100),
        offset = w.T % 100
      if (station < 1 || station > spec.pockets) fail('The turret has stations 1 to ' + spec.pockets)
      if (offset > LATHE_OFFSETS) fail('Tool offsets run from 01 to ' + LATHE_OFFSETS)
      modal.selected = station
      if (station !== modal.tool) {
        const away = Math.abs(station - modal.tool)
        const seconds = spec.atcSeconds + INDEX_PER_STATION * Math.min(away, spec.pockets - away)
        add('atc', pos, seconds, { tool: station })
        modal.tool = station
      }
      modal.h = offset
      nominal = null
    }

    let stop: Block['stop'] = null
    if (m === 3 || m === 4) {
      if (!clamped) fail('Clamp the chuck with M10 before starting the spindle')
      modal.spindle = m === 3 ? 1 : -1
    } else if (m === 5) modal.spindle = 0
    else if (m === 8 || m === 9) modal.coolant = m === 8
    else if (m === 10) clamped = true
    else if (m === 11) {
      // The control stops the spindle by itself before it opens the chuck.
      modal.spindle = 0
      clamped = false
    } else if (m === 21 || m === 22) add('dwell', pos, TAILSTOCK_WAIT)
    else if (m === 23 || m === 24) modal.threadChamfer = m === 23
    else if (m === 0) stop = 'pause'
    else if (m === 1) stop = 'optional'
    else if (m === 2 || m === 30) {
      modal.spindle = 0
      modal.coolant = false
      stop = 'end'
    }

    if (has(40)) {
      if (span) leaving = true
      modal.comp = undefined
    }
    if (has(41) || has(42)) {
      const code = has(41) ? 41 : 42
      if (!modal.h) fail('Select a tool offset such as T0101 before G41/G42')
      if (span) fail('Cancel the active tool nose compensation with G40 first')
      modal.comp = { code, d: modal.h }
    }

    if (has(4)) {
      const seconds = w.P !== undefined ? row.dwell : (w.X ?? w.U ?? 0)
      if (!(seconds >= 0 && seconds <= 3600)) fail('The dwell must be 0 to 3600 seconds')
      add('dwell', pos, seconds)
      const block = push(stop)
      if (span) span.blocks.push(block)
      return false
    }
    if (m === 97 || m === 98) {
      push()
      const repeats = w.L ?? 1
      if (repeats < 1 || repeats > 99) fail('L must be 1 to 99')
      if (w.P === undefined || !Number.isInteger(w.P)) return fail('M' + m + ' needs the subprogram number P')
      if (frames.length > MAX_NESTING) fail('Subprograms are nested too deeply')
      if (m === 97) {
        const { rows, name } = frames.at(-1)!
        const first = seek(frames.at(-1)!, w.P)
        frames.push({ name, rows, at: first, first, repeats })
        return false
      }
      const found = start.find?.(w.P)
      if (!found) return fail('Program O' + String(w.P).padStart(5, '0') + ' was not found')
      let called: Row[]
      try {
        called = parse(found.text, start.blockDelete)
      } catch (e) {
        if (e instanceof ProgramError) fail(found.name + ' L' + (e.line + 1) + ': ' + e.message)
        throw e
      }
      frames.push({ name: found.name, rows: called, at: 0, first: 0, repeats, line: line() })
      return false
    }
    if (m === 99) {
      push()
      const frame = frames.at(-1)!
      if (frames.length === 1) {
        loop = { sequence: w.P }
        return true
      }
      if (--frame.repeats > 0 && w.P === undefined) frame.at = frame.first
      else {
        frames.pop()
        if (w.P !== undefined) frames.at(-1)!.at = seek(frames.at(-1)!, w.P)
      }
      return false
    }

    const cycle = g.find((code) => (code >= 70 && code <= 76) || code === 28 || code === 53)
    if (cycle !== undefined && span)
      fail(
        leaving
          ? 'Move with G00 or G01 after G40 before G' + cycle
          : 'Cancel tool nose compensation with G40 before G' + cycle,
      )
    if (cycle !== undefined || g.some((code) => [90, 92, 94].includes(code) || drilling.includes(code)))
      nominal = null

    if (cycle === 28 || cycle === 53) {
      const target = { ...pos }
      const both = !moves(row)
      if (cycle === 28) {
        // Through the programmed point if there is one, then to machine zero.
        if (both || (w.X ?? w.U) !== undefined) target.x = 0
        if (both || (w.Z ?? w.W) !== undefined) target.z = 0
        if ((w.X ?? w.Z) !== undefined || w.U || w.W) {
          const now = work()
          rapid(
            point(
              w.X !== undefined ? (w.X * scale) / 2 : now.x + ((w.U ?? 0) * scale) / 2,
              0,
              w.Z !== undefined ? w.Z * scale : now.z + (w.W ?? 0) * scale,
            ),
          )
        }
      } else {
        if (both || (w.U ?? w.W) !== undefined) fail('G53 needs X or Z machine positions')
        // X is a diameter here as well.
        if (w.X !== undefined) target.x = (w.X * scale) / 2
        if (w.Z !== undefined) target.z = w.Z * scale
      }
      rapidTo(target)
      push(stop)
      return stop === 'end'
    }

    if (cycle === 71 || cycle === 72) {
      const lengths = saved[cycle]
      if (w.P === undefined && w.Q === undefined) {
        // First of two blocks: depth of cut and retract.
        const depth = cycle === 71 ? w.U : w.W
        if (depth !== undefined) lengths.depth = Math.abs(depth * scale)
        if (w.R !== undefined) lengths.retract = Math.abs(w.R * scale)
        push(stop)
        return false
      }
      const depth = w.D !== undefined ? Math.abs(w.D * scale) : lengths.depth
      if (!depth) return fail('Program the depth of cut D for G' + cycle)
      const { path, points, both, last, slack } = contour(cycle)
      const first = work()
      const u = ((w.U ?? 0) * scale) / 2,
        v = (w.W ?? 0) * scale
      const line = points.flat()
      run(
        roughing({
          start: first,
          contour: line,
          along: cycle === 71 ? 'z' : 'x',
          depth,
          retract: lengths.retract,
          finish: { x: u, z: v },
          rough: { x: (w.I ?? 0) * scale, z: (w.K ?? 0) * scale },
          pocket: both,
          slack,
          rapidApproach: path[0].rapid,
          fail,
          budget: MAX_SEGMENTS - count,
        }),
      )
      frames.at(-1)!.at = last + 1
      push(stop)
      return false
    }
    if (cycle === 73) {
      const passes = w.D ?? 1
      if (!Number.isInteger(passes) || passes < 1 || passes > 100)
        fail('G73 needs a whole number of passes D')
      const { path, points, last } = contour(73)
      const first = work()
      for (let n = 0; n < passes; n++) {
        const left = passes > 1 ? 1 - n / (passes - 1) : 0
        const dx = ((w.U ?? 0) * scale) / 2 + (w.I ?? 0) * scale * left,
          dz = (w.W ?? 0) * scale + (w.K ?? 0) * scale * left
        const shifted = (p: Point) => point(p.x + dx, 0, p.z + dz)
        rapid(shifted(first))
        path.forEach((move, i) => follow(move, points[i].map(shifted)))
      }
      rapid(first)
      frames.at(-1)!.at = last + 1
      push(stop)
      return false
    }
    if (cycle === 70) {
      const { path, points } = contour(70)
      const first = work()
      const before = { feed: modal.feed, css: modal.css, rpm: modal.rpm }
      path.forEach((move, i) => {
        const { F, S } = move.row.words
        if (F !== undefined) modal.feed = F * scale
        if (S !== undefined) {
          if (modal.css !== undefined) modal.css = S * (modal.metric ? 1 : 0.3048)
          else modal.rpm = S
        }
        follow(move, points[i])
      })
      rapid(first)
      Object.assign(modal, before)
      push(stop)
      return false
    }

    const end = () => {
      const now = work()
      return point(
        w.X !== undefined ? (w.X * scale) / 2 : now.x + ((w.U ?? 0) * scale) / 2,
        0,
        w.Z !== undefined ? w.Z * scale : now.z + (w.W ?? 0) * scale,
      )
    }
    if (cycle === 74 || cycle === 75) {
      if (modal.comp) fail('Cancel tool nose compensation with G40 before G' + cycle)
      if (!moves(row)) fail('G' + cycle + ' needs X, U, Z or W')
      const s = work(),
        e = end()
      const face = cycle === 74
      // a: feed direction, b: step between grooves.
      const a = face ? 'z' : 'x',
        b = face ? 'x' : 'z'
      if (Math.abs(e[a] - s[a]) < 1e-6) fail('G' + cycle + ' starts at its final depth')
      const peck = Math.abs((face ? w.K : w.I) ?? 0) * scale || Math.abs(e[a] - s[a])
      const wide = Math.abs(e[b] - s[b])
      const step = Math.abs((face ? (w.I ?? 0) / 2 : (w.K ?? 0)) * scale) || wide
      const sa = Math.sign(e[a] - s[a]),
        sb = Math.sign(e[b] - s[b])
      const clear = Math.abs((w.D ?? 0) * scale)
      const count = wide < 1e-6 ? 1 : Math.ceil(wide / step - 1e-9) + 1
      if (count > 1000 || Math.abs(e[a] - s[a]) / peck > 5000) fail('G' + cycle + ' has too many pecks')
      for (let n = 0; n < count; n++) {
        const across = s[b] + sb * Math.min(wide, n * step)
        const at = (depth: number) => ({ ...point(), [a]: depth, [b]: across })
        rapid(at(s[a]))
        for (let depth = s[a]; Math.abs(e[a] - depth) > 1e-6;) {
          depth = sa * Math.min(sa * e[a], sa * depth + peck)
          feed(at(depth))
          if (Math.abs(e[a] - depth) > 1e-6)
            rapid(at(depth - sa * Math.min(peck, LATHE_SETTINGS.peckRetract)))
        }
        if (clear) rapid({ ...at(e[a]), [b]: across - (sb || 1) * clear })
        rapid({ ...work(), [a]: s[a] })
      }
      rapid(s)
      push(stop)
      return false
    }
    if (cycle === 76) {
      if (modal.comp) fail('Cancel tool nose compensation with G40 before G76')
      if (!moves(row)) fail('G76 needs the thread end X and Z')
      const s = work(),
        e = end()
      const height = Math.abs((w.K ?? 0) * scale),
        firstCut = Math.abs((w.D ?? 0) * scale)
      if (!height) fail('G76 needs the thread height K')
      if (!firstCut) fail('G76 needs the depth of the first pass D')
      const angle = w.A ?? 0
      if (angle < 0 || angle > 120) fail('The tool nose angle A must be 0 to 120')
      const option = w.P ?? 1
      if (![1, 2, 3, 4].includes(option)) fail('G76 P must be 1 to 4')
      const lead = leadOf()
      const side = Math.sign(s.x - e.x)
      if (!side || (s.x - e.x) * side < height - 1e-6) fail('Start G76 clear of the thread crest')
      const taper = (w.I ?? 0) * scale
      const finish = Math.min(LATHE_SETTINGS.threadFinish, height / 2)
      const depths: number[] = []
      for (let n = 1, depth = 0; depth < height - finish - 1e-9; n++) {
        const next = option > 2 ? n * firstCut : firstCut * Math.sqrt(n)
        depth = Math.min(height - finish, Math.max(next, depth + LATHE_SETTINGS.threadMinimum))
        depths.push(depth)
        if (n > 1000) fail('G76 needs too many passes. Increase D')
      }
      depths.push(height)
      const flank = Math.tan((angle * Math.PI) / 360)
      const dir = Math.sign(e.z - s.z)
      depths.forEach((depth, n) => {
        // Feed in along the flank. Double edge cutting changes sides each pass.
        const across = depth * flank * (option % 2 || n % 2 === 0 ? 1 : 0)
        const x = e.x + side * (height - depth)
        const z = s.z + dir * across
        const first = point(x + taper, 0, z)
        rapid(point(s.x, 0, z))
        rapid(first)
        thread(point(x, 0, e.z), point(s.x, 0, s.z), lead, first)
      })
      push(stop)
      return false
    }

    const simple = g.find((code) => code === 90 || code === 92 || code === 94)
    const hole = g.find((code) => drilling.includes(code))
    if (simple !== undefined) {
      if (simple === 92 && (modal.comp || span)) fail('Cancel tool nose compensation with G40 before G92')
      modal.latheCycle = { code: simple, z: 0, r: 0, taper: 0, peck: [], dwell: 0 }
    }
    if (hole !== undefined) {
      const now = work()
      if (w.Z === undefined && w.W === undefined) fail('G' + hole + ' needs the hole bottom Z')
      const r = w.R !== undefined ? w.R * scale : now.z
      const z = w.Z !== undefined ? w.Z * scale : now.z + w.W! * scale
      const all = Math.abs(r - z)
      let peck = [Math.abs((w.Q ?? 0) * scale) || all, 0, 0]
      if (hole === 83 && (w.I ?? w.J ?? w.K) !== undefined) {
        if (w.Q !== undefined) fail('G83 uses either Q or I, J and K')
        if (!w.I || !w.K) fail('G83 needs I, J and K together')
        peck = [w.I! * scale, (w.J ?? 0) * scale, w.K! * scale].map(Math.abs)
      }
      if (hole === 83 && all / (peck[2] || peck[0]) > 5000) fail('G83 has too many pecks')
      modal.latheCycle = { code: hole, z, r, taper: 0, peck, dwell: row.dwell }
    }
    if (modal.latheCycle && (moves(row) || w.I !== undefined || w.K !== undefined)) {
      if (span) fail('Cancel tool nose compensation with G40 first')
      const active = modal.latheCycle
      if (drilling.includes(active.code)) {
        if (hole === undefined && w.Z !== undefined) active.z = w.Z * scale
        drillingCycle(end().x)
      } else {
        const taper = active.code === 94 ? w.K : w.I
        if (taper !== undefined) active.taper = taper * scale
        // X and Z of an earlier block of the cycle stay in effect.
        const target = end()
        if ((w.X ?? w.U) === undefined && targets) target.x = targets.x
        if ((w.Z ?? w.W) === undefined && targets) target.z = targets.z
        targets = target
        simpleCycle(target)
      }
      push(stop)
      return stop === 'end'
    }
    if (!modal.latheCycle) targets = null

    if (moves(row)) {
      const at = work()
      const frame = frames.at(-1)!
      const result = resolve(row, at, nominal ?? at, modal.motion, scale, fail, () =>
        frame.rows.slice(frame.at).find(moves),
      )
      nominal = row.corner || result.moves.length > 1 ? result.nominal : null
      if ((modal.comp && !span) || (span && leaving)) {
        if (result.moves.some((move) => move.arc))
          fail('Tool nose compensation starts and ends on a straight G00 or G01 move')
        if (modal.comp && !span) span = { code: modal.comp.code, moves: [], blocks: [] }
      }
      for (const move of result.moves) follow(move)
      const block = push(stop)
      if (span) {
        for (const move of result.moves) moveOwner.set(move, block)
        span.moves.push(...result.moves)
        span.blocks.push(block)
        if (leaving) closeSpan()
      }
    } else {
      const block = push(stop)
      if (span) span.blocks.push(block)
    }
    return stop === 'end'
  }
  let targets: Point | null = null
  const saved: Record<number, { depth?: number; retract: number }> = {
    71: { retract: LATHE_SETTINGS.roughRetract },
    72: { retract: LATHE_SETTINGS.roughRetract },
  }

  for (;;) {
    const frame = frames.at(-1)!
    if (frame.at >= frame.rows.length) {
      if (frames.length > 1) fail('The subprogram has no M99')
      break
    }
    row = frame.rows[frame.at++]
    if (execute()) break
  }
  if (span) fail('Cancel tool nose compensation with G40 and a move')
  if (!blocks.length) throw new ProgramError(0, 'There are no blocks to run')
  let seconds = 0
  for (const b of blocks) for (const seg of b.segments) seconds += seg.seconds
  return { blocks, seconds, end: pos, loop }
}

export function latheCodes(m: Modal) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const c = m.latheCycle?.code
  return [
    'G' + pad(c && c >= 90 ? c : m.motion),
    'G18',
    m.metric ? 'G21' : 'G20',
    'G' + (m.comp?.code ?? 40),
    'G' + m.wcs,
    'G' + (c && c < 90 ? c : 80),
    m.css ? 'G96' : 'G97',
    m.feedPerRev ? 'G99' : 'G98',
    'T' + pad(m.tool) + pad(m.h),
    m.spindle > 0 ? 'M03' : m.spindle < 0 ? 'M04' : 'M05',
    m.coolant ? 'M08' : 'M09',
  ]
}
