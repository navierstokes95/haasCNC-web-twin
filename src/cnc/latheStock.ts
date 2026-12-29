import {
  CHUCK,
  DEFAULT_BAR_BLANK,
  MATERIALS,
  ST10,
  clamp,
  point,
  stockOrigin,
  tip,
  type Blank,
  type MachineSpec,
  type Point,
} from './machine'

export const LATHE_DIMENSIONS = [
  { key: 'width', axis: 'Ø', label: 'Diameter', min: 20, max: 150 },
  { key: 'depth', axis: 'L', label: 'Stickout', min: 40, max: 220 },
] as const

export function latheBlankError(blank: Blank): string {
  for (const { key, axis, min, max } of LATHE_DIMENSIONS) {
    const n = blank[key]
    if (!Number.isFinite(n) || n < min || n > max || !Number.isInteger(n * 10))
      return axis + ' must be ' + min + ' to ' + max + ' mm with at most one decimal place.'
  }
  if (!Object.hasOwn(MATERIALS, blank.material)) return 'Choose a material.'
  return ''
}

export function latheSetupCollision(
  machine: Point,
  tool: number,
  current: Blank,
  next: Blank = current,
  spec: MachineSpec = ST10,
): string {
  const p = tip(machine, tool, stockOrigin(current, spec), spec)
  const rCur = current.width / 2
  const rNext = next.width / 2
  if (p.z <= 2 && p.z >= -current.depth - 2 && Math.abs(p.x) <= rCur + 2)
    return 'The tool overlaps the current bar stock.'
  const nextFront = next.depth - current.depth
  if (p.z <= nextFront + 2 && p.z >= -current.depth - 2 && Math.abs(p.x) <= rNext + 2)
    return 'The tool would overlap the new bar stock.'
  if (p.z <= -current.depth + 2 && Math.abs(p.x) <= CHUCK.jawRadius + 4)
    return 'The tool is in the path of the chuck jaws.'
  return ''
}

export const LATHE_PITCH = 0.2
const DRILL_SLOPE = Math.tan((31 * Math.PI) / 180)
const EPS = 1e-6

// Axisymmetric cylindrical bar stock for the Haas ST-10 lathe.
// Axial coordinate z runs from -length (chuck jaw face) to 0 (bar front face).
export class LatheStock {
  readonly blank: Blank
  readonly origin: Point
  readonly top: number
  readonly radius: number
  readonly length: number
  readonly slices: number
  readonly pitchZ: number
  readonly outerRadius: Float32Array
  readonly innerRadius: Float32Array
  readonly threadPitch: Float32Array
  // Compatibility fields expected by generic Controller/World helpers
  readonly halfX: number
  readonly halfY: number
  readonly cols: number
  readonly rows: number
  readonly pitchX: number
  readonly pitchY: number
  readonly heights: Float32Array
  removed = 0
  revision = 0
  cutting = false
  partedAt: number | null = null
  dirtySlice: { min: number; max: number }
  dirty: { left: number; right: number; bottom: number; top: number } = {
    left: 0,
    right: 0,
    bottom: 0,
    top: 0,
  }

  constructor(
    blank: Blank = DEFAULT_BAR_BLANK,
    readonly generation = 0,
    readonly spec: MachineSpec = ST10,
  ) {
    const normalized: Blank = { ...blank, height: blank.width }
    const error = latheBlankError(normalized)
    if (error) throw new RangeError(error)
    this.blank = normalized
    this.origin = stockOrigin(normalized, spec)
    this.radius = normalized.width / 2
    this.length = normalized.depth
    this.top = 0
    this.slices = Math.ceil(this.length / LATHE_PITCH) + 1
    this.pitchZ = this.length / (this.slices - 1)
    this.outerRadius = new Float32Array(this.slices).fill(this.radius)
    this.innerRadius = new Float32Array(this.slices).fill(0)
    this.threadPitch = new Float32Array(this.slices).fill(0)
    this.dirtySlice = { min: 0, max: this.slices - 1 }
    this.halfX = this.radius
    this.halfY = this.length / 2
    this.cols = this.slices
    this.rows = 1
    this.pitchX = this.pitchZ
    this.pitchY = this.pitchZ
    this.heights = this.outerRadius
  }

  consumeDirtySlices() {
    const r = this.dirtySlice
    this.dirtySlice = { min: this.slices - 1, max: 0 }
    return r
  }

  consumeDirty() {
    const r = this.consumeDirtySlices()
    return { left: r.min, right: r.max, bottom: 0, top: 0 }
  }

  sliceZ(i: number) {
    return -this.length + i * this.pitchZ
  }

  // Sample the turned profile at axial position z (mm from front face).
  // Returns point(outerDiameter, innerDiameter, z) for inspection display.
  sample(z: number, _r = 0) {
    if (!Number.isFinite(z) || z > EPS || z < -this.length - EPS) return
    const idx = clamp(Math.round((z + this.length) / this.pitchZ), 0, this.slices - 1)
    if (this.outerRadius[idx] <= this.innerRadius[idx] + 1e-4) return
    return point(this.outerRadius[idx] * 2, this.innerRadius[idx] * 2, this.sliceZ(idx))
  }

  // Sweep a turning, grooving, threading, drilling, or boring tool from `from` to `to`
  // in workpiece coordinates (x = radius mm, z = axial mm with 0 at bar front face).
  sweep(from: Point, to: Point, tool: number, cuttingAllowed: boolean, threadPitch = 0, tailstockEngaged = false) {
    this.cutting = false
    const cutter = this.spec.tools[tool - 1]
    if (!cutter) return

    const x0 = from.x,
      z0 = from.z
    const x1 = to.x,
      z1 = to.z
    const dx = x1 - x0,
      dz = z1 - z0
    const dist = Math.hypot(dx, dz)

    // Check chuck jaw collision (-length) and engaged tailstock live-center cone (+0..+55 mm)
    const chuckZ = -this.length + 0.5
    if (Math.min(z0, z1) < chuckZ || (tailstockEngaged && Math.max(z0, z1) > -2)) {
      const steps = Math.max(1, Math.ceil(dist / 0.5))
      for (let s = 0; s <= steps; s++) {
        const t = s / steps
        const z = z0 + dz * t
        const x = Math.abs(x0 + dx * t)
        if (z < chuckZ && x <= CHUCK.jawRadius + 1) {
          return { at: t, reason: 'Chuck jaw collision' }
        }
        if (tailstockEngaged && z > -2 && z < 56) {
          const coneR = z < 44 ? 2 + (z / 44) * 22 : 34
          if (x <= coneR + 1.5) return { at: t, reason: 'Tailstock live center collision' }
        }
      }
    }

    const isDrill = cutter.kind === 'Drill' || cutter.kind === 'Center Drill'
    const isBore =
      cutter.kind === 'Bore' ||
      (cutter.kind === 'Groove' && cutter.tipDir === 2) ||
      (cutter.kind === 'Thread' && cutter.tipDir === 2)
    const isGroove = cutter.kind === 'Groove' || cutter.kind === 'Part'
    const bladeWidth = isGroove ? (cutter.width ?? 3) : cutter.kind === 'Thread' ? 0.6 : 0.4
    const drillR = isDrill ? cutter.diameter * 0.5 : 0

    const minZ = Math.min(z0, z1) - bladeWidth - (isDrill ? drillR * DRILL_SLOPE : 0)
    const maxZ = Math.max(z0, z1) + 0.5
    if (minZ > 0.2 || maxZ < -this.length - 0.5) return
    if (!isDrill && !isBore && Math.min(Math.abs(x0), Math.abs(x1)) > this.radius + 0.5) return

    const subSteps = Math.max(1, Math.ceil(dist / (this.pitchZ * 0.5)))
    let changed = false
    let minDirty = this.slices - 1
    let maxDirty = 0
    let partedIdx = -1

    for (let s = 0; s <= subSteps; s++) {
      const t = s / subSteps
      const x = x0 + dx * t
      const z = z0 + dz * t
      const rTool = Math.max(0, x)

      if (isDrill) {
        if (Math.abs(x) > 1.5 && z < 0) {
          if (!cuttingAllowed) return { at: t, reason: 'Tool contacted stock during rapid or spindle off' }
        }
        const coneLen = drillR * DRILL_SLOPE
        const iLo = clamp(Math.floor((z + this.length) / this.pitchZ), 0, this.slices - 1)
        const iHi = clamp(Math.ceil((z + coneLen + this.length) / this.pitchZ), 0, this.slices - 1)
        for (let i = iLo; i <= iHi; i++) {
          const sz = this.sliceZ(i)
          if (sz < z - EPS) continue
          const boreR = clamp((sz - z) / DRILL_SLOPE, 0, drillR)
          if (boreR > this.innerRadius[i] + 1e-4 && this.outerRadius[i] > this.innerRadius[i] + 1e-4) {
            if (!cuttingAllowed) {
              return { at: t, reason: 'Drill contacted stock without spindle or during rapid' }
            }
            const nextInner = Math.min(this.outerRadius[i], Math.max(this.innerRadius[i], boreR))
            const vol = Math.PI * (nextInner * nextInner - this.innerRadius[i] ** 2) * this.pitchZ
            this.innerRadius[i] = nextInner
            this.removed += vol
            this.cutting = true
            changed = true
            if (i < minDirty) minDirty = i
            if (i > maxDirty) maxDirty = i
          }
        }
      } else if (isBore) {
        const zLeft = !cuttingAllowed ? z : z - (isGroove ? bladeWidth : 0.35)
        const zRight = !cuttingAllowed ? z : z + 0.1
        const iLo = clamp(Math.floor((zLeft + this.length) / this.pitchZ), 0, this.slices - 1)
        const iHi = clamp(Math.ceil((zRight + this.length) / this.pitchZ), 0, this.slices - 1)
        for (let i = iLo; i <= iHi; i++) {
          const sz = this.sliceZ(i)
          if (sz < zLeft - EPS || sz > zRight + EPS) continue
          const tol = cuttingAllowed ? 1e-4 : 0.35
          if (rTool > this.innerRadius[i] + tol && this.outerRadius[i] > this.innerRadius[i] + 1e-4) {
            if (!cuttingAllowed) {
              return { at: t, reason: 'Boring bar contacted stock without spindle or during rapid' }
            }
            const nextInner = Math.min(this.outerRadius[i], rTool)
            const vol = Math.PI * (nextInner * nextInner - this.innerRadius[i] ** 2) * this.pitchZ
            this.innerRadius[i] = nextInner
            this.removed += vol
            this.cutting = true
            changed = true
            if (i < minDirty) minDirty = i
            if (i > maxDirty) maxDirty = i
          }
        }
      } else {
        const zLeft = !cuttingAllowed ? z : isGroove ? z - bladeWidth : z - 0.25
        const zRight = !cuttingAllowed ? z : z + 0.15
        const iLo = clamp(Math.floor((zLeft + this.length) / this.pitchZ), 0, this.slices - 1)
        const iHi = clamp(Math.ceil((zRight + this.length) / this.pitchZ), 0, this.slices - 1)
        for (let i = iLo; i <= iHi; i++) {
          const sz = this.sliceZ(i)
          if (sz < zLeft - EPS || sz > zRight + EPS) continue
          const targetR = Math.max(this.innerRadius[i], Math.max(0, x))
          const tol = cuttingAllowed ? 1e-4 : 0.35
          if (targetR < this.outerRadius[i] - tol) {
            if (!cuttingAllowed) {
              return { at: t, reason: 'Tool contacted stock without spindle or during rapid' }
            }
            const prev = this.outerRadius[i]
            const vol = Math.PI * (prev * prev - targetR * targetR) * this.pitchZ
            this.outerRadius[i] = targetR
            if (threadPitch > 0) this.threadPitch[i] = threadPitch
            else if (targetR < prev - 0.05) this.threadPitch[i] = 0
            this.removed += vol
            this.cutting = true
            changed = true
            if (i < minDirty) minDirty = i
            if (i > maxDirty) maxDirty = i
            if (
              (cutter.kind === 'Part' || cutter.kind === 'Groove') &&
              targetR <= this.innerRadius[i] + 0.05 &&
              i < this.slices - 5
            ) {
              partedIdx = Math.max(partedIdx, i)
            }
          }
        }
      }
    }

    // Physical part-off: once severed down to the bore/centerline, the parted-off
    // workpiece to the right of the parting blade separates and drops into the catcher.
    if (partedIdx >= 0) {
      if (this.partedAt === null) this.partedAt = this.sliceZ(partedIdx)
      for (let j = partedIdx; j < this.slices; j++) {
        this.outerRadius[j] = 0
        this.innerRadius[j] = 0
        this.threadPitch[j] = 0
      }
      maxDirty = this.slices - 1
      changed = true
    }

    if (changed) {
      this.revision++
      this.dirtySlice.min = Math.min(this.dirtySlice.min, minDirty)
      this.dirtySlice.max = Math.max(this.dirtySlice.max, maxDirty)
    }
    return undefined
  }
}
