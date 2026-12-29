import {
  DEFAULT_BAR_BLANK,
  MATERIALS,
  ST10,
  clamp,
  point,
  stockOrigin,
  type Blank,
  type MachineSpec,
  type Point,
  type Tool,
} from './machine'

// The chuck holds up to 150 mm here. The 305 mm turning diameter of the machine
// would need larger jaws. The stick-out leaves room to turn without the tailstock.
export const LATHE_DIMENSIONS = [
  { key: 'width', axis: 'Ø', label: 'Diameter', min: 20, max: 150 },
  { key: 'depth', axis: 'L', label: 'Stick-out', min: 40, max: 250 },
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

export const LATHE_PITCH = 0.2
const EPS = 1e-6
// A rapid move may touch a finished surface but not cut into it.
const CONTACT = 0.05
const COT30 = Math.sqrt(3)
const TAN59 = Math.tan((59 * Math.PI) / 180)
// The bar reaches this far into the jaws, so a drill may run a little deeper
// than the visible part.
const IN_JAWS = 25

export const isDrill = (t: Tool) => t.kind === 'Drill' || t.kind === 'Center Drill'
export const isInternal = (t: Tool) => !!t.shank && !isDrill(t) && t.kind !== 'Tap'

// Shape of a drill: radius at the distance dz above its point. The center
// drill is a DIN 333 form A 2 x 5 mm.
function drillRadius(tool: Tool, dz: number) {
  if (dz < 0) return -1
  if (tool.kind === 'Center Drill')
    return Math.min(2.5, dz < 2.5 ? Math.min(1, dz * TAN59) : 1 + (dz - 2.5) / COT30)
  if (tool.kind === 'Tap')
    return Math.min(
      tool.diameter / 2,
      tool.shank! + ((tool.diameter / 2 - tool.shank!) * dz) / (2 * tool.pitch!),
    )
  return Math.min(tool.diameter / 2, dz * TAN59)
}
// How far the cutting edge is from the programmed point, measured away from the
// surface, at the distance dz to the right of that point. Infinity: no edge.
function edgeHeight(tool: Tool, dz: number): number {
  const r = tool.noseRadius ?? 0
  if (tool.kind === 'Thread') {
    const a = Math.abs(dz)
    return a <= r * (COT30 / 2) ? r - Math.sqrt(r * r - a * a) : a * COT30 - r
  }
  if (dz < -EPS) return Infinity
  const corner = (d: number) => (d >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - d) ** 2)))
  if (tool.width) return dz > tool.width + EPS ? Infinity : Math.max(corner(dz), corner(tool.width - dz))
  const trail = ((tool.trail ?? 5) * Math.PI) / 180
  if (dz <= r) return corner(dz)
  const tangent = r * (1 + Math.sin(trail))
  if (dz <= tangent) return r - Math.sqrt(Math.max(0, r * r - (dz - r) ** 2))
  const height = r - r * Math.cos(trail) + (dz - tangent) * Math.tan(trail)
  return dz > (tool.edge ?? 10) * Math.cos(trail) ? Infinity : height
}
// Axial range of the cutting edge around the programmed point.
function edgeRange(tool: Tool): [number, number] {
  if (tool.kind === 'Thread') return [-2.5, 2.5]
  if (tool.width) return [0, tool.width]
  return [0, (tool.edge ?? 10) * Math.cos(((tool.trail ?? 5) * Math.PI) / 180)]
}
// Holder of an external tool: it starts at this height above the edge and
// covers the range from the left side of the tool to its right side.
function holder(tool: Tool) {
  if (tool.kind === 'Thread') return { height: tool.depth!, left: -3, right: 20 }
  if (tool.width) return { height: tool.depth!, left: 0, right: 20 }
  return {
    height: Math.max(6, edgeRange(tool)[1] * Math.tan(((tool.trail ?? 5) * Math.PI) / 180)),
    left: edgeRange(tool)[1],
    right: 25,
  }
}

export type SweepOptions = {
  // Feed move with a turning spindle. Anything else must not touch the part.
  cutting: boolean
  // Spindle direction: 1 for M03, which every fitted tool needs.
  spindle?: number
  threadPitch?: number
}
export type Contact = { at: number; reason: string }
export type PartedPiece = { length: number; radius: number; bore: number }

// Bar in the chuck, turned bodies only. z runs from -length at the jaw face to
// 0 at the front face. A thread keeps its crest in the radius arrays and its
// root in separate ones.
export class LatheStock {
  readonly blank: Blank
  readonly origin: Point
  readonly top = 0
  readonly radius: number
  readonly length: number
  readonly slices: number
  readonly pitchZ: number
  readonly outerRadius: Float32Array
  readonly innerRadius: Float32Array
  readonly outerRoot: Float32Array
  readonly innerRoot: Float32Array
  readonly threadPitch: Float32Array
  // Shared with the milling stock, for the views that show either one.
  readonly halfX: number
  readonly halfY: number
  readonly cols: number
  readonly rows = 1
  readonly pitchX: number
  readonly pitchY: number
  readonly heights: Float32Array
  removed = 0
  revision = 0
  cutting = false
  partedAt: number | null = null
  parted: PartedPiece | null = null
  dirty: { left: number; right: number; bottom: number; top: number }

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
    this.slices = Math.ceil(this.length / LATHE_PITCH) + 1
    this.pitchZ = this.length / (this.slices - 1)
    this.outerRadius = new Float32Array(this.slices).fill(this.radius)
    this.innerRadius = new Float32Array(this.slices)
    this.outerRoot = new Float32Array(this.slices)
    this.innerRoot = new Float32Array(this.slices)
    this.threadPitch = new Float32Array(this.slices)
    this.dirty = { left: 0, right: this.slices - 1, bottom: 0, top: 0 }
    this.halfX = this.radius
    this.halfY = this.length / 2
    this.cols = this.slices
    this.pitchX = this.pitchY = this.pitchZ
    this.heights = this.outerRadius
  }

  // Changed slices since the last call, as columns of the milling stock.
  consumeDirty() {
    const range = this.dirty
    this.dirty = { left: this.slices - 1, right: 0, bottom: 0, top: 0 }
    return range
  }
  sliceZ(i: number) {
    return -this.length + i * this.pitchZ
  }
  solid(i: number) {
    return this.outerRadius[i] > this.innerRadius[i] + 1e-3
  }
  private index(z: number) {
    return (z + this.length) / this.pitchZ
  }
  private range(from: number, to: number): [number, number] {
    return [
      clamp(Math.ceil(this.index(from) - EPS), 0, this.slices),
      clamp(Math.floor(this.index(to) + EPS), -1, this.slices - 1),
    ]
  }
  // Largest outer radius between two positions, 0 where there is no material.
  largest(from: number, to: number) {
    const [lo, hi] = this.range(from, to)
    let r = 0
    for (let i = lo; i <= hi; i++) if (this.solid(i)) r = Math.max(r, this.outerRadius[i])
    return r
  }
  // Z of the front end of the material.
  get front() {
    let i = this.slices - 1
    while (i > 0 && !this.solid(i)) i--
    return this.sliceZ(i)
  }
  // Point of a 60 degree center pushed into the part from the right.
  centerStop() {
    let stop = -this.length
    for (let i = 0; i < this.slices; i++)
      if (this.solid(i)) stop = Math.max(stop, this.sliceZ(i) - this.innerRadius[i] * COT30)
    return stop
  }

  // Diameters at a position: outside, inside and Z.
  sample(z: number, _r = 0) {
    if (!Number.isFinite(z) || z > EPS || z < -this.length - EPS) return
    const i = clamp(Math.round(this.index(z)), 0, this.slices - 1)
    if (!this.solid(i)) return
    return point(this.outerRadius[i] * 2, this.innerRadius[i] * 2, this.sliceZ(i))
  }

  // Cross-section of a slice in mm². Thread grooves are 60 degree notches.
  private area(i: number) {
    const o = this.outerRadius[i],
      n = this.innerRadius[i],
      p = this.threadPitch[i]
    if (o <= n) return 0
    const groove = (depth: number, r: number) => (p ? (2 * Math.PI * r * depth * depth) / COT30 / p : 0)
    return (
      Math.PI * (o * o - n * n) -
      (this.outerRoot[i] ? groove(o - this.outerRoot[i], this.outerRoot[i]) : 0) -
      (this.innerRoot[i] ? groove(this.innerRoot[i] - n, n) : 0)
    )
  }
  private cut(i: number, change: () => void) {
    const before = this.area(i)
    change()
    if (this.outerRadius[i] <= this.innerRadius[i] + 1e-3) this.outerRadius[i] = this.innerRadius[i] = 0
    if (this.outerRoot[i] >= this.outerRadius[i]) this.outerRoot[i] = 0
    if (this.innerRoot[i] <= this.innerRadius[i]) this.innerRoot[i] = 0
    if (!this.outerRoot[i] && !this.innerRoot[i]) this.threadPitch[i] = 0
    this.removed += Math.max(0, before - this.area(i)) * this.pitchZ
    this.cutting = true
    this.touched = true
    this.dirty.left = Math.min(this.dirty.left, i)
    this.dirty.right = Math.max(this.dirty.right, i)
  }
  private touched = false

  // Moves the programmed point of a tool. x is a radius, z is 0 at the front.
  sweep(from: Point, to: Point, tool: number, options: SweepOptions | boolean): Contact | undefined {
    this.cutting = this.touched = false
    const cutter = this.spec.tools[tool - 1]
    if (!cutter) return
    const {
      cutting,
      spindle = 1,
      threadPitch = 0,
    }: SweepOptions = typeof options === 'boolean' ? { cutting: options } : options
    const length = Math.hypot(to.x - from.x, to.z - from.z)
    const steps = Math.max(1, Math.ceil(length / (this.pitchZ * (cutting ? 0.5 : 1))))
    const allowed = cutting && (spindle > 0 || (cutter.kind === 'Tap' && !!threadPitch))
    const refuse = (at: number): Contact => ({
      at,
      reason:
        cutting && spindle < 0
          ? 'This tool cuts with M03, but the spindle turns the other way'
          : 'Tool contacted stock during rapid or spindle off',
    })
    let result: Contact | undefined
    for (let s = 0; s <= steps && !result; s++) {
      const t = s / steps
      const x = from.x + (to.x - from.x) * t,
        z = from.z + (to.z - from.z) * t
      const reason = isDrill(cutter)
        ? this.drill(cutter, x, z, allowed)
        : cutter.kind === 'Tap'
          ? this.tap(cutter, x, z, allowed, threadPitch)
          : isInternal(cutter)
            ? this.bore(cutter, x, z, allowed, threadPitch)
            : this.turn(cutter, x, z, allowed, threadPitch)
      if (reason) result = reason === true ? refuse(t) : { at: t, reason }
    }
    if (this.touched) {
      this.separate()
      this.revision++
    }
    return result
  }

  private turn(tool: Tool, x: number, z: number, allowed: boolean, pitch: number): string | boolean {
    if (x > this.radius + CONTACT) return false
    const [a, b] = edgeRange(tool)
    const thread = tool.kind === 'Thread' && pitch > 0
    // A tool that follows its own groove cuts at its point only. The flanks
    // lower the crest when neighbouring grooves meet.
    const [lo, hi] = thread ? this.range(z - this.pitchZ / 2, z + this.pitchZ / 2) : this.range(z + a, z + b)
    const crest = thread ? edgeHeight(tool, pitch / 2) : 0
    for (let i = lo; i <= hi; i++) {
      if (!this.solid(i)) continue
      const depth = thread ? 0 : edgeHeight(tool, this.sliceZ(i) - z)
      const target = Math.max(0, x + depth)
      if (thread) {
        const now = this.outerRoot[i] || this.outerRadius[i]
        if (target >= now - EPS) continue
        if (!allowed) return true
        this.cut(i, () => {
          this.threadPitch[i] = pitch
          this.outerRoot[i] = Math.max(target, this.innerRadius[i])
          this.outerRadius[i] = Math.min(this.outerRadius[i], Math.max(target, x + crest))
        })
      } else {
        if (target >= this.outerRadius[i] - (allowed ? EPS : CONTACT)) continue
        if (!allowed) return true
        this.cut(i, () => (this.outerRadius[i] = target))
      }
    }
    const h = holder(tool)
    if (this.largest(z + h.left, z + h.right) > x + h.height + CONTACT)
      return tool.width || thread
        ? 'The tool holder hits the part. The groove is too deep'
        : 'The tool holder hits the part'
    return false
  }

  private bore(tool: Tool, x: number, z: number, allowed: boolean, pitch: number): string | boolean {
    if (z > CONTACT) return false
    const axis = x - (tool.reach!.x - 185)
    const outside = Math.max(axis - tool.shank!, 0)
    const [a, b] = edgeRange(tool)
    const thread = tool.kind === 'Thread' && pitch > 0
    const [lo, hi] = thread ? this.range(z - this.pitchZ / 2, z + this.pitchZ / 2) : this.range(z + a, z + b)
    const crest = thread ? edgeHeight(tool, pitch / 2) : 0
    for (let i = lo; i <= hi; i++) {
      if (!this.solid(i) || outside >= this.outerRadius[i]) continue
      const target = Math.min(this.outerRadius[i], thread ? x : x - edgeHeight(tool, this.sliceZ(i) - z))
      if (thread) {
        const now = this.innerRoot[i] || this.innerRadius[i]
        if (target <= now + EPS) continue
        if (!allowed) return true
        this.cut(i, () => {
          this.threadPitch[i] = pitch
          this.innerRoot[i] = target
          this.innerRadius[i] = Math.max(this.innerRadius[i], x - crest)
        })
      } else {
        if (target <= this.innerRadius[i] + (allowed ? EPS : CONTACT)) continue
        if (!allowed) return true
        this.cut(i, () => (this.innerRadius[i] = target))
      }
    }
    // The bar behind the edge needs room in the hole.
    const [first, last] = this.range(z + 1, 0)
    const reach = Math.abs(axis) + tool.shank!
    for (let i = first; i <= last; i++)
      if (this.solid(i) && outside < this.outerRadius[i] && reach > this.innerRadius[i] + CONTACT)
        return 'The boring bar does not fit into the hole'
    return false
  }

  private drill(tool: Tool, x: number, z: number, allowed: boolean): string | boolean {
    if (z > 0) return false
    const [lo, hi] = this.range(z, 0)
    for (let i = lo; i <= hi; i++) {
      if (!this.solid(i)) continue
      const r = drillRadius(tool, this.sliceZ(i) - z)
      if (Math.abs(x) > 0.1) {
        if (Math.abs(x) - r < this.outerRadius[i] && Math.abs(x) + r > this.innerRadius[i] + CONTACT)
          return 'The drill must be on the centerline, X0'
        continue
      }
      if (r <= this.innerRadius[i] + (allowed ? EPS : CONTACT)) continue
      if (!allowed) return true
      if (this.sliceZ(i) - z > tool.depth!) return 'The hole is deeper than the drill flutes'
      this.cut(i, () => (this.innerRadius[i] = Math.min(this.outerRadius[i], r)))
    }
    return false
  }

  private tap(tool: Tool, x: number, z: number, allowed: boolean, pitch: number): string | boolean {
    if (z > 0) return false
    const [lo, hi] = this.range(z, 0)
    const minor = (tool.diameter - tool.pitch!) / 2
    for (let i = lo; i <= hi; i++) {
      if (!this.solid(i)) continue
      const r = drillRadius(tool, this.sliceZ(i) - z)
      const free = this.innerRoot[i] || this.innerRadius[i]
      if (Math.abs(x) > 0.1) {
        if (Math.abs(x) - r < this.outerRadius[i] && Math.abs(x) + r > this.innerRadius[i])
          return 'The tap must be on the centerline, X0'
        continue
      }
      // Threads hold the tap: it only moves with the thread lead.
      if (r > this.innerRadius[i] + CONTACT && !(allowed && pitch)) return true
      if (r <= free + EPS || !allowed) continue
      if (Math.abs(pitch - tool.pitch!) > 1e-3)
        return 'The feed does not match the ' + tool.pitch + ' mm pitch of the tap'
      if (this.innerRadius[i] < minor - 0.3) return 'The hole is too small or not deep enough for the tap'
      this.cut(i, () => {
        this.threadPitch[i] = pitch
        this.innerRoot[i] = Math.min(this.outerRadius[i], r)
      })
    }
    return false
  }

  // Drops everything in front of a cut that goes through the whole part.
  private separate() {
    let gap = 0
    while (gap < this.slices && this.solid(gap)) gap++
    let volume = 0,
      radius = 0,
      bore = 0,
      first = 0,
      last = 0
    for (let i = gap; i < this.slices; i++) {
      if (!this.solid(i)) continue
      first ||= i
      last = i
      volume += this.area(i) * this.pitchZ
      radius = Math.max(radius, this.outerRadius[i])
      bore = Math.max(bore, this.innerRadius[i])
    }
    if (!volume) return
    this.outerRadius.fill(0, gap)
    this.innerRadius.fill(0, gap)
    this.outerRoot.fill(0, gap)
    this.innerRoot.fill(0, gap)
    this.threadPitch.fill(0, gap)
    this.dirty.left = Math.min(this.dirty.left, gap)
    this.dirty.right = this.slices - 1
    // A thin rest in the middle of a faced end is a chip, not a part.
    if (volume < 5) return
    this.partedAt = this.sliceZ(gap)
    this.parted = { length: (last - first) * this.pitchZ, radius, bore }
  }

  // Deepest position of a tool on the centerline.
  static readonly inJaws = IN_JAWS
}
