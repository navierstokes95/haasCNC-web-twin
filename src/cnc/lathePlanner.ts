import {
  clamp,
  distance,
  outOfRange,
  point,
  subtract,
  workOrigin,
  type Modal,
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

const LATHE_G_GROUPS = [
  [0, 1, 2, 3, 70, 71, 72, 74, 75, 76, 90, 92, 94],
  [4, 10, 28, 50, 53],
  [18],
  [20, 21],
  [40, 41, 42],
  [54, 55, 56, 57, 58, 59],
  [80],
  [96, 97],
  [98, 99],
]
// M10/M11: Chuck clamp/unclamp; M21/M22: Tailstock advance/retract
const LATHE_M = [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 21, 22, 30]

type ParsedLine = {
  line: number
  n?: number
  g: number[]
  words: Words
  dwell: number
}

function parseLatheLine(rawLine: string, lineNum: number, blockDelete: boolean): ParsedLine | null {
  let raw = rawLine
    .toUpperCase()
    .replace(/\([^()]*\)/g, '')
    .split(';')[0]
    .trim()
  if (raw.startsWith('/')) {
    if (blockDelete) return null
    raw = raw.slice(1).trim()
  }
  if (!raw || raw === '%') return null
  const fail = (msg: string): never => {
    throw new ProgramError(lineNum, msg)
  }
  const words: Words = {}
  const g: number[] = []
  let fractionalP = false
  const token = /([A-Z])\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*/y
  for (let pos = 0; pos < raw.length; ) {
    token.lastIndex = pos
    const m = token.exec(raw)
    if (!m) return fail('Unreadable text "' + raw.slice(pos, pos + 16) + '"')
    pos = token.lastIndex
    const [, key, text] = m
    const val = Number(text)
    if (!Number.isFinite(val) || Math.abs(val) > 1e8) return fail(key + ' value is out of range')
    if ('GMNOTQ'.includes(key) && (!Number.isInteger(val) || val < 0)) {
      if (key !== 'Q') return fail(key + ' must be a whole number of 0 or more')
    }
    if (key === 'G') {
      const grp = LATHE_G_GROUPS.find((codes) => codes.includes(val))
      if (!grp) return fail('G' + text + ' is not supported on ST-10')
      if (g.some((c) => grp.includes(c))) return fail('Two G codes from the same group in one block')
      g.push(val)
    } else {
      if (!'MNOSTFXZUWIJKRPQDAL'.includes(key)) return fail(key + ' address is not supported on ST-10')
      if (words[key] !== undefined) return fail(key + ' is repeated in the block')
      if (key === 'M' && !LATHE_M.includes(val)) return fail('M' + text + ' is not supported on ST-10')
      if (key === 'P') fractionalP = text.includes('.')
      words[key] = val
    }
  }
  if (!g.length && Object.keys(words).every((k) => k === 'N' || k === 'O')) {
    return words.N !== undefined ? { line: lineNum, n: words.N, g, words, dwell: 0 } : null
  }
  const dwell = (words.P ?? 0) * (fractionalP ? 1 : 0.001)
  return { line: lineNum, n: words.N, g, words, dwell }
}

function effectiveRpm(modal: Modal, radiusMm: number, maxRpm: number): number {
  if (!modal.spindle) return 0
  const cap = Math.min(maxRpm, modal.maxRpmClamp ?? maxRpm)
  if (modal.css && modal.css > 0) {
    const dia = Math.max(2, Math.abs(radiusMm) * 2)
    return clamp(Math.round((1000 * modal.css) / (Math.PI * dia)), 50, cap)
  }
  return clamp(modal.rpm || 0, 0, cap)
}

function feedMmPerMin(modal: Modal, radiusMm: number, maxRpm: number, maxFeed: number): number {
  const f = modal.feed
  if (!(f > 0)) return 0
  if (modal.feedPerRev) {
    const rpm = Math.max(100, effectiveRpm(modal, radiusMm, maxRpm))
    return Math.min(maxFeed, f * rpm)
  }
  return Math.min(maxFeed, f)
}

function latheArc(
  from: Point,
  to: Point,
  ccw: boolean,
  words: Words,
  scale: number,
  emit: (p: Point) => void,
  fail: (msg: string) => never,
) {
  const dz = to.z - from.z
  const dx = to.x - from.x
  const chord = Math.hypot(dz, dx)
  let k = (words.K ?? 0) * scale
  let i = (words.I ?? 0) * scale
  if (words.R !== undefined) {
    if (words.I !== undefined || words.K !== undefined) return fail('R cannot be combined with I or K')
    const r = words.R * scale
    if (!chord || Math.abs(r) * 2 < chord - 1e-4) return fail('Arc radius R is not valid')
    const h = (Math.sqrt(Math.max(0, r * r - (chord * chord) / 4)) * (ccw === r > 0 ? 1 : -1)) / chord
    k = dz / 2 - h * dx
    i = dx / 2 + h * dz
  }
  const radius = Math.hypot(k, i)
  if (radius < 1e-5 || Math.abs(radius - Math.hypot(dz - k, dx - i)) > 0.05) {
    return fail('Arc start and end radius do not match')
  }
  const start = Math.atan2(-i, -k)
  let angle = Math.atan2(dx - i, dz - k) - start
  if (ccw && angle <= 0) angle += Math.PI * 2
  if (!ccw && angle >= 0) angle -= Math.PI * 2
  if (chord < 1e-9) angle = (ccw ? 1 : -1) * Math.PI * 2
  const n = Math.max(
    2,
    Math.ceil(Math.abs(angle) / Math.min(Math.PI / 24, 2 * Math.acos(Math.max(-1, 1 - 0.01 / radius)))),
  )
  const cz = from.z + k
  const cx = from.x + i
  for (let s = 1; s <= n; s++) {
    const a = start + (angle * s) / n
    emit(point(cx + radius * Math.sin(a), 0, cz + radius * Math.cos(a)))
  }
}

function extractProfile(
  parsed: ParsedLine[],
  pNum: number,
  qNum: number,
  startWork: Point,
  scale: number,
  fail: (msg: string) => never,
): { pts: Point[]; isTypeII: boolean } {
  const iStart = parsed.findIndex((l) => l.n === pNum)
  const iEnd = parsed.findIndex((l) => l.n === qNum)
  if (iStart < 0) return fail('P' + pNum + ' sequence number not found')
  if (iEnd < iStart) return fail('Q' + qNum + ' sequence number not found after P' + pNum)

  const firstRow = parsed[iStart]
  const isTypeII =
    (firstRow.words.X !== undefined || firstRow.words.U !== undefined) &&
    (firstRow.words.Z !== undefined || firstRow.words.W !== undefined)

  const slice = parsed.slice(iStart, iEnd + 1)
  const pts: Point[] = []
  let cur = { ...startWork }
  let motion = 1
  for (const row of slice) {
    const mg = row.g.find((c) => c >= 0 && c <= 3)
    if (mg !== undefined) motion = mg
    const next = { ...cur }
    if (row.words.X !== undefined) next.x = row.words.X * scale * 0.5
    if (row.words.U !== undefined) next.x += row.words.U * scale * 0.5
    if (row.words.Z !== undefined) next.z = row.words.Z * scale
    if (row.words.W !== undefined) next.z += row.words.W * scale
    if (pts.length === 0) {
      pts.push({ ...next })
      cur = next
      continue
    }
    if ((motion === 2 || motion === 3) && distance(cur, next) > 1e-6) {
      latheArc(cur, next, motion === 3, row.words, scale, (pt) => pts.push(pt), fail)
    } else if (distance(cur, next) > 1e-6) {
      pts.push({ ...next })
    }
    cur = next
  }
  if (pts.length < 2) return fail('Profile P' + pNum + '..Q' + qNum + ' must contain at least 2 points')
  return { pts, isTypeII }
}

// Compute Z cutting intervals [zEnter, zExit] (with zEnter > zExit moving right-to-left)
// at radial height `targetX` for both Type I monotonic profiles and Type II concave pockets!
function profileIntervalsAtX(pts: Point[], startZ: number, targetX: number, isOD: boolean): [number, number][] {
  // Sample profile along Z at 0.25 mm steps from maxZ down to minZ
  const zMax = Math.max(startZ, ...pts.map((p) => p.z))
  const zMin = Math.min(...pts.map((p) => p.z))
  const step = 0.25
  const n = Math.max(2, Math.ceil((zMax - zMin) / step))

  const profileXAtZ = (z: number): number => {
    if (z >= pts[0].z) return isOD ? -Infinity : Infinity
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i],
        b = pts[i + 1]
      const hi = Math.max(a.z, b.z),
        lo = Math.min(a.z, b.z)
      if (z <= hi + 1e-6 && z >= lo - 1e-6) {
        if (Math.abs(b.z - a.z) < 1e-6) return isOD ? Math.max(a.x, b.x) : Math.min(a.x, b.x)
        const t = (z - a.z) / (b.z - a.z)
        return a.x + (b.x - a.x) * clamp(t, 0, 1)
      }
    }
    return pts[pts.length - 1].x
  }

  const intervals: [number, number][] = []
  let inCut = false
  let segStart = zMax
  for (let i = 0; i <= n; i++) {
    const z = zMax - ((zMax - zMin) * i) / n
    const px = profileXAtZ(z)
    const clear = isOD ? targetX > px + 1e-4 : targetX < px - 1e-4
    if (clear && !inCut) {
      inCut = true
      segStart = z
    } else if (!clear && inCut) {
      inCut = false
      if (segStart - z > 0.2) intervals.push([segStart, z])
    }
  }
  if (inCut && segStart - zMin > 0.2) intervals.push([segStart, zMin])
  return intervals
}

export function planLatheProgram(source: string, state: StartState): Plan {
  if (source.length > MAX_CHARS) throw new ProgramError(0, 'Program exceeds 512 KB limit')
  const rawLines = source.split(/\r?\n/)
  const parsed: ParsedLine[] = []
  for (let i = 0; i < rawLines.length; i++) {
    const p = parseLatheLine(rawLines[i], i, state.blockDelete)
    if (p) parsed.push(p)
  }

  const { spec, offsets } = state
  const modal: Modal = { ...state.modal }
  let pos: Point = { ...state.machine }
  const blocks: Block[] = []
  let totalSeconds = 0
  let totalSegments = 0

  // Persistent two-block FANUC/Haas G71/G72/G76 settings
  let savedG71Doc: number | undefined
  let savedG71Retract: number | undefined
  let savedG76MinDoc: number | undefined

  for (let rowIdx = 0; rowIdx < parsed.length; rowIdx++) {
    const row = parsed[rowIdx]
    const fail = (msg: string): never => {
      throw new ProgramError(row.line, msg)
    }
    const { g, words } = row
    const segs: Segment[] = []
    let stop: Block['stop'] = null
    let writes: OffsetWrite[] | undefined

    const pushSeg = (kind: Segment['kind'], to: Point, seconds: number, extra?: Partial<Segment>) => {
      if (kind !== 'atc' && kind !== 'dwell') {
        const bad = outOfRange(to, spec)
        if (bad) return fail(bad.toUpperCase() + ' axis exceeds ST-10 travel limit')
      }
      if (++totalSegments > MAX_SEGMENTS) return fail('Program exceeds maximum segment count')
      segs.push({
        kind,
        from: { ...pos },
        to: { ...to },
        seconds: Math.max(0, seconds),
        tool: modal.tool,
        ...extra,
      })
      totalSeconds += Math.max(0, seconds)
      pos = { ...to }
    }

    const origin = () => workOrigin(offsets, modal, spec)
    const toMachine = (workPt: Point) => {
      const o = origin()
      return point(o.x + workPt.x, 0, o.z + workPt.z)
    }
    const curWork = () => subtract(pos, origin())

    const moveRapid = (workPt: Point) => {
      const target = toMachine(workPt)
      const d = distance(pos, target)
      if (d < 1e-7) return
      const rpm = effectiveRpm(modal, Math.abs(workPt.x), spec.maxRpm)
      pushSeg('rapid', target, (d / spec.rapid) * 60, { rpm })
    }

    const moveFeedStep = (workPt: Point, threadPitch = 0) => {
      const target = toMachine(workPt)
      const d = distance(pos, target)
      if (d < 1e-7) return
      const midR = Math.abs((curWork().x + workPt.x) * 0.5)
      const rpm = effectiveRpm(modal, midR, spec.maxRpm)
      const f = feedMmPerMin(modal, midR, spec.maxRpm, spec.maxFeed)
      if (!(f > 0)) return fail('Feed rate F must be set before cutting')
      pushSeg('feed', target, (d / f) * 60, { rpm, ...(threadPitch > 0 ? { threadPitch } : {}) })
    }

    const moveFeed = (workPt: Point, threadPitch = 0) => {
      const startW = curWork()
      const radialSpan = Math.abs(workPt.x - startW.x)
      // Subdivide radial cuts under G96 CSS so RPM smoothly climbs toward G50 clamp
      const chunks =
        modal.css && threadPitch === 0 && radialSpan > 3 ? clamp(Math.ceil(radialSpan / 2.5), 2, 18) : 1
      for (let c = 1; c <= chunks; c++) {
        const t = c / chunks
        moveFeedStep(
          point(startW.x + (workPt.x - startW.x) * t, 0, startW.z + (workPt.z - startW.z) * t),
          threadPitch,
        )
      }
    }

    for (const code of g) {
      if (code === 20) modal.metric = false
      else if (code === 21) modal.metric = true
      else if (code === 18) modal.plane = 18
      else if (code === 40) modal.comp = undefined
      else if (code === 41 || code === 42) modal.comp = { code, d: modal.h }
      else if (code >= 54 && code <= 59) modal.wcs = code
      else if (code === 96) modal.css = words.S ?? modal.css ?? 150
      else if (code === 97) modal.css = undefined
      else if (code === 98) modal.feedPerRev = false
      else if (code === 99) modal.feedPerRev = true
      else if (code >= 0 && code <= 3) modal.motion = code
    }

    const scale = modal.metric ? 1 : 25.4

    // G10 Programmable Offset Setting
    if (g.includes(10)) {
      const l = words.L ?? 2,
        p = words.P ?? 1
      writes = []
      if (l === 2 && p >= 1 && p <= 6) {
        const cur = { ...offsets.work[p - 1] }
        if (words.X !== undefined) cur.x = words.X * scale * 0.5
        if (words.Z !== undefined) cur.z = words.Z * scale
        writes.push({ table: 'work', index: p - 1, value: cur })
      } else if ((l === 10 || l === 11) && p >= 1 && p <= spec.pockets) {
        if (words.Z !== undefined)
          writes.push({ table: 'tool', index: p - 1, field: l === 10 ? 'length' : 'wear', value: words.Z * scale })
        if (words.X !== undefined)
          writes.push({ table: 'tool', index: p - 1, field: 'diaWear', value: words.X * scale })
        if (words.R !== undefined)
          writes.push({ table: 'tool', index: p - 1, field: 'diameter', value: words.R * scale })
      }
      blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, writes })
      continue
    }

    // G50 max spindle speed clamp
    if (g.includes(50)) {
      if (words.S !== undefined) {
        if (words.S < 1 || words.S > spec.maxRpm) return fail('G50 S must be 1 to ' + spec.maxRpm)
        modal.maxRpmClamp = words.S
      }
      blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop })
      continue
    }

    if (words.S !== undefined) {
      if (g.includes(96) || (modal.css !== undefined && !g.includes(97))) {
        modal.css = modal.metric ? words.S : words.S * 0.3048
      } else {
        if (words.S < 0 || words.S > spec.maxRpm) return fail('S must be 0 to ' + spec.maxRpm)
        modal.rpm = words.S
      }
    }
    if (words.F !== undefined) {
      if (words.F < 0) return fail('Feed rate F must be positive')
      modal.feed = words.F * scale
    }

    // Tool selection T0101..T1212 (or T1..T12)
    if (words.T !== undefined) {
      const tVal = words.T
      const station = tVal >= 100 ? Math.floor(tVal / 100) : tVal
      const offset = tVal >= 100 ? tVal % 100 : tVal
      if (station < 1 || station > spec.pockets) return fail('Turret station must be 1 to ' + spec.pockets)
      modal.selected = station
      modal.h = offset >= 1 && offset <= spec.pockets ? offset : station
      if (station !== modal.tool) {
        pushSeg('atc', pos, spec.atcSeconds, { tool: station })
        modal.tool = station
      }
    }

    if (words.M !== undefined) {
      const m = words.M
      if (m === 3) modal.spindle = 1
      else if (m === 4) modal.spindle = -1
      else if (m === 5) modal.spindle = 0
      else if (m === 8) modal.coolant = true
      else if (m === 9) modal.coolant = false
      else if (m === 11 && modal.spindle !== 0) return fail('Cannot unclamp chuck (M11) while spindle is turning')
      else if (m === 21 || m === 22) pushSeg('dwell', pos, 1.0)
      else if (m === 0) stop = 'pause'
      else if (m === 1) stop = 'optional'
      else if (m === 2 || m === 30) {
        modal.spindle = 0
        modal.coolant = false
        stop = 'end'
      }
    }

    if (g.includes(4)) {
      const sec = words.P !== undefined ? row.dwell : (words.X ?? words.U ?? 0)
      pushSeg('dwell', pos, Math.max(0, sec))
      blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
      continue
    }

    if (g.includes(28)) {
      const target = { ...pos }
      const hasAxis =
        words.X !== undefined || words.U !== undefined || words.Z !== undefined || words.W !== undefined
      if (!hasAxis || words.X !== undefined || words.U !== undefined) target.x = 0
      if (!hasAxis || words.Z !== undefined || words.W !== undefined) target.z = 0
      const d = distance(pos, target)
      if (d > 1e-6) pushSeg('rapid', target, (d / spec.rapid) * 60)
      blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
      continue
    }

    if (g.includes(53)) {
      const target = { ...pos }
      if (words.X !== undefined) target.x = words.X * scale
      if (words.Z !== undefined) target.z = words.Z * scale
      const d = distance(pos, target)
      if (d > 1e-6) pushSeg('rapid', target, (d / spec.rapid) * 60)
      blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
      continue
    }

    // G71 OD/ID Longitudinal Roughing Cycle (supports 1-block Haas & 2-block FANUC/CAM formats, Type I & Type II pockets)
    if (g.includes(71)) {
      if (words.P === undefined && words.Q === undefined) {
        // First block of 2-block G71 U(depth) R(retract)
        if (words.U !== undefined) savedG71Doc = Math.abs(words.U * scale)
        if (words.R !== undefined) savedG71Retract = Math.abs(words.R * scale)
        blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
        continue
      }
      const pNum = words.P,
        qNum = words.Q
      if (pNum === undefined || qNum === undefined) return fail('G71 requires P and Q sequence numbers')
      const startW = curWork()
      const { pts } = extractProfile(parsed, pNum, qNum, startW, scale, fail)
      const doc = Math.max(0.2, Math.abs(words.D !== undefined ? words.D * scale : (savedG71Doc ?? 1.5)))
      const uAllow = ((words.U ?? 0) * scale) * 0.5
      const wAllow = (words.W ?? 0) * scale
      const firstX = pts[0].x
      const isOD = startW.x >= firstX
      const targetLimitX = isOD ? Math.min(...pts.map((p) => p.x)) : Math.max(...pts.map((p) => p.x))
      const retractMag = savedG71Retract ?? 1.2
      const retract = isOD ? retractMag : -retractMag
      const finishOffsetX = isOD ? Math.abs(uAllow) : -Math.abs(uAllow)

      let passX = startW.x
      let guard = 0
      while (guard++ < 400) {
        const nextX = isOD
          ? Math.max(targetLimitX + finishOffsetX, passX - doc)
          : Math.min(targetLimitX + finishOffsetX, passX + doc)
        if (Math.abs(nextX - passX) < 1e-4) break
        passX = nextX
        const intervals = profileIntervalsAtX(pts, startW.z, passX - finishOffsetX, isOD)
        for (const [zEnter, zExit] of intervals) {
          const z0 = Math.min(startW.z, zEnter + Math.abs(wAllow))
          const z1 = zExit + Math.abs(wAllow)
          if (z0 <= z1 + 1e-4) continue
          moveRapid(point(passX + retract, 0, z0))
          moveFeed(point(passX, 0, z0))
          moveFeed(point(passX, 0, z1))
          moveFeed(point(passX + retract, 0, Math.min(z0, z1 + 0.8)))
        }
        moveRapid(point(passX + retract, 0, startW.z))
        if (isOD ? passX <= targetLimitX + finishOffsetX + 1e-4 : passX >= targetLimitX + finishOffsetX - 1e-4)
          break
      }
      moveRapid(startW)
      blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
      const qIdx = parsed.findIndex((l, idx) => idx > rowIdx && l.n === qNum)
      if (qIdx > rowIdx) rowIdx = qIdx
      continue
    }

    // G72 End-Face Roughing Cycle (supports 1-block & 2-block formats)
    if (g.includes(72)) {
      if (words.P === undefined && words.Q === undefined) {
        if (words.W !== undefined) savedG71Doc = Math.abs(words.W * scale)
        if (words.R !== undefined) savedG71Retract = Math.abs(words.R * scale)
        blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
        continue
      }
      const pNum = words.P,
        qNum = words.Q
      if (pNum === undefined || qNum === undefined) return fail('G72 requires P and Q sequence numbers')
      const startW = curWork()
      const { pts } = extractProfile(parsed, pNum, qNum, startW, scale, fail)
      const doc = Math.max(0.2, Math.abs(words.D !== undefined ? words.D * scale : (savedG71Doc ?? 1.5)))
      const wAllow = Math.abs((words.W ?? 0) * scale)
      const minZ = Math.min(...pts.map((p) => p.z)) + wAllow
      const minX = Math.min(...pts.map((p) => p.x))
      let passZ = startW.z
      let guard = 0
      while (guard++ < 400) {
        const nextZ = Math.max(minZ, passZ - doc)
        if (Math.abs(nextZ - passZ) < 1e-4) break
        passZ = nextZ
        moveRapid(point(startW.x, 0, passZ))
        moveFeed(point(minX, 0, passZ))
        moveFeed(point(minX, 0, passZ + 1.0))
        moveRapid(point(startW.x, 0, passZ + 1.0))
        if (passZ <= minZ + 1e-4) break
      }
      moveRapid(startW)
      blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
      const qIdx = parsed.findIndex((l, idx) => idx > rowIdx && l.n === qNum)
      if (qIdx > rowIdx) rowIdx = qIdx
      continue
    }

    // G70 Finishing Cycle
    if (g.includes(70)) {
      const pNum = words.P,
        qNum = words.Q
      if (pNum === undefined || qNum === undefined) return fail('G70 requires P and Q sequence numbers')
      const startW = curWork()
      const { pts } = extractProfile(parsed, pNum, qNum, startW, scale, fail)
      moveRapid(pts[0])
      for (let i = 1; i < pts.length; i++) moveFeed(pts[i])
      moveRapid(startW)
      blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
      continue
    }

    // G74 End-Face Peck Drilling Cycle (supports K or Q peck)
    if (g.includes(74)) {
      if (words.Z === undefined && words.W === undefined) {
        blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
        continue
      }
      const startW = curWork()
      const targetZ = words.Z !== undefined ? words.Z * scale : startW.z + (words.W ?? 0) * scale
      const rawQ = words.Q !== undefined ? (words.Q > 50 ? words.Q * 0.001 : words.Q) : undefined
      const peck = Math.max(0.5, Math.abs((words.K ?? rawQ ?? 5) * scale))
      let zCur = startW.z
      let guard = 0
      while (zCur > targetZ + 1e-4 && guard++ < 400) {
        const nextZ = Math.max(targetZ, zCur - peck)
        moveFeed(point(startW.x, 0, nextZ))
        moveRapid(point(startW.x, 0, startW.z))
        if (nextZ > targetZ + 1e-4) moveRapid(point(startW.x, 0, nextZ + 1.0))
        zCur = nextZ
      }
      moveRapid(startW)
      blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
      continue
    }

    // G75 OD/ID Grooving & Parting Cycle
    if (g.includes(75)) {
      if (words.X === undefined && words.U === undefined && words.Z === undefined && words.W === undefined) {
        blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
        continue
      }
      const startW = curWork()
      const targetX = words.X !== undefined ? words.X * scale * 0.5 : startW.x + (words.U ?? 0) * scale * 0.5
      const targetZ = words.Z !== undefined ? words.Z * scale : startW.z + (words.W ?? 0) * scale
      const rawP = words.P !== undefined ? (words.P > 50 ? words.P * 0.001 : words.P) : undefined
      const rawQ = words.Q !== undefined ? (words.Q > 50 ? words.Q * 0.001 : words.Q) : undefined
      const peckI = Math.max(0.5, Math.abs((words.I ?? rawP ?? Math.abs(startW.x - targetX)) * scale))
      const stepK = Math.max(0.5, Math.abs((words.K ?? rawQ ?? 2.5) * scale))
      const zDir = targetZ < startW.z ? -1 : 1
      const zSpan = Math.abs(targetZ - startW.z)
      const zPasses = zSpan < 1e-4 ? 1 : Math.ceil(zSpan / stepK) + 1
      const isOD = startW.x >= targetX

      for (let zi = 0; zi < zPasses; zi++) {
        const zPos = zPasses === 1 ? startW.z : startW.z + zDir * Math.min(zSpan, zi * stepK)
        moveRapid(point(startW.x, 0, zPos))
        let xCur = startW.x
        let guard = 0
        while (guard++ < 200) {
          const nextX = isOD ? Math.max(targetX, xCur - peckI) : Math.min(targetX, xCur + peckI)
          if (Math.abs(nextX - xCur) < 1e-4) break
          moveFeed(point(nextX, 0, zPos))
          moveRapid(point(startW.x, 0, zPos))
          xCur = nextX
          if (Math.abs(xCur - targetX) < 1e-4) break
        }
      }
      moveRapid(startW)
      blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
      continue
    }

    // G76 Multi-Pass Threading Cycle (supports 1-block Haas & 2-block FANUC formats)
    if (g.includes(76)) {
      if (words.X === undefined && words.U === undefined && words.Z === undefined && words.W === undefined) {
        if (words.Q !== undefined) savedG76MinDoc = (words.Q > 20 ? words.Q * 0.001 : words.Q) * scale
        blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
        continue
      }
      const startW = curWork()
      const targetX = words.X !== undefined ? words.X * scale * 0.5 : startW.x + (words.U ?? 0) * scale * 0.5
      const targetZ = words.Z !== undefined ? words.Z * scale : startW.z + (words.W ?? 0) * scale
      const pHeight = words.P !== undefined ? (words.P > 20 ? words.P * 0.001 : words.P) : undefined
      const qFirst = words.Q !== undefined ? (words.Q > 20 ? words.Q * 0.001 : words.Q) : undefined
      const threadHeight = Math.abs((words.K ?? pHeight ?? 1.2) * scale)
      const firstPass = Math.max(0.05, Math.abs((words.D ?? qFirst ?? savedG76MinDoc ?? 0.35) * scale))
      const pitch = Math.max(0.2, modal.feed || (words.F ?? 1.5) * scale)
      const isOD = startW.x >= targetX
      const crestX = isOD ? targetX + threadHeight : targetX - threadHeight
      const passes = clamp(Math.ceil((threadHeight / firstPass) ** 2), 2, 16)

      for (let p = 1; p <= passes; p++) {
        const depth = Math.min(threadHeight, firstPass * Math.sqrt(p))
        const passX = isOD ? crestX - depth : crestX + depth
        moveRapid(point(passX, 0, startW.z))
        moveFeedStep(point(passX, 0, targetZ), pitch)
        moveRapid(point(startW.x, 0, targetZ))
        moveRapid(point(startW.x, 0, startW.z))
      }
      blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
      continue
    }

    // G90 / G92 / G94 simple box cycles (with optional R/I/K taper)
    if (g.includes(90) || g.includes(92) || g.includes(94)) {
      const startW = curWork()
      const targetX = words.X !== undefined ? words.X * scale * 0.5 : startW.x + (words.U ?? 0) * scale * 0.5
      const targetZ = words.Z !== undefined ? words.Z * scale : startW.z + (words.W ?? 0) * scale
      const taper = ((words.R ?? words.I ?? words.K) ?? 0) * scale
      if (g.includes(94)) {
        moveRapid(point(startW.x, 0, targetZ + taper))
        moveFeed(point(targetX, 0, targetZ))
        moveRapid(point(targetX, 0, startW.z))
        moveRapid(startW)
      } else {
        const pitch = g.includes(92) ? Math.max(0.2, modal.feed) : 0
        moveRapid(point(targetX + taper, 0, startW.z))
        if (pitch > 0) moveFeedStep(point(targetX, 0, targetZ), pitch)
        else moveFeed(point(targetX, 0, targetZ))
        moveRapid(point(startW.x, 0, targetZ))
        moveRapid(startW)
      }
      blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
      continue
    }

    // Standard Motion (G00 / G01 / G02 / G03)
    const hasCoords =
      words.X !== undefined || words.U !== undefined || words.Z !== undefined || words.W !== undefined
    if (hasCoords) {
      const curW = curWork()
      const nextW = { ...curW }
      if (words.X !== undefined) nextW.x = words.X * scale * 0.5
      if (words.U !== undefined) nextW.x += words.U * scale * 0.5
      if (words.Z !== undefined) nextW.z = words.Z * scale
      if (words.W !== undefined) nextW.z += words.W * scale

      if (modal.motion === 0) {
        moveRapid(nextW)
      } else if (modal.motion === 1) {
        moveFeed(nextW)
      } else if (modal.motion === 2 || modal.motion === 3) {
        latheArc(curW, nextW, modal.motion === 3, words, scale, (pt) => moveFeedStep(pt), fail)
      }
    }

    blocks.push({ line: row.line, modal: { ...modal }, segments: segs, stop, m: words.M })
  }

  return { blocks, seconds: totalSeconds, end: pos }
}
