import * as T from 'three'
import { batch, bolt, box, cylinder, group, m, mesh, metal, ring } from '../parts'
import { LATHE } from '../../cnc/machine'
import { LatheStock, type PartedPiece } from '../../cnc/latheStock'
import { CENTER } from '../../cnc/latheCollision'
import { finishes } from '../materials'
import type { Controller } from '../../cnc/controller'
import type { Stock } from '../../cnc/stock'
import { JAW_X, TILT } from './layout'

const SEGMENTS = 64
const RINGS = SEGMENTS + 1
const QUARTER = Math.PI / 2
const angles = Array.from({ length: RINGS }, (_, j) => (j / SEGMENTS) * Math.PI * 2)
const cos = angles.map(Math.cos),
  sin = angles.map(Math.sin)

// Cylinder along the spindle axis from one X position to another.
export function rod(
  parent: T.Object3D,
  material: T.Material,
  from: number,
  to: number,
  r: number,
  y = 0,
  z = 0,
  end = r,
  n = 40,
) {
  const c = cylinder(parent, material, r, to - from, (from + to) / 2, y, z, end, n)
  // The top of the cylinder, with radius r, points to the chuck.
  c.rotation.z = QUARTER
  return c
}

// Skin of the bar. Turned surfaces are brighter.
const RAW = 0.82
function barMetal(stock: LatheStock) {
  const finish = finishes[stock.blank.material]
  return metal(finish.top, Math.min(0.94, finish.metalness + 0.16), Math.max(0.14, finish.roughness - 0.1))
}
function stockMesh(parent: T.Group, stock: LatheStock) {
  const { slices, pitchZ } = stock
  const material = barMetal(stock)
  material.vertexColors = true
  // Outside, inside and the two edges of the front face.
  const face = 2 * slices * RINGS
  const count = face + 2 * RINGS
  const position = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage)
  const normal = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage)
  const color = new T.BufferAttribute(new Float32Array(count * 3).fill(1), 3).setUsage(T.DynamicDrawUsage)
  const index: number[] = []
  for (let j = 0; j < SEGMENTS; j++) {
    for (let i = 0; i < slices - 1; i++) {
      const a = i * RINGS + j,
        b = a + RINGS
      index.push(a, a + 1, b, b, a + 1, b + 1)
      const c = a + slices * RINGS,
        d = c + RINGS
      index.push(c, d, c + 1, d, d + 1, c + 1)
    }
    const a = face + j,
      b = a + RINGS
    index.push(a, a + 1, b, b, a + 1, b + 1)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', position)
  geometry.setAttribute('normal', normal)
  geometry.setAttribute('color', color)
  geometry.setIndex(index)
  geometry.boundingSphere = new T.Sphere(
    new T.Vector3(stock.length / 2, 0, 0),
    Math.hypot(stock.length / 2, stock.radius),
  )
  const surface = mesh(parent, material, geometry)
  let revision = -1,
    front = -1
  // Depth of a 60 degree thread groove at a position along its helix.
  const groove = (depth: number, pitch: number, x: number, j: number) => {
    const turn = x / pitch - j / SEGMENTS
    return Math.max(0, depth - Math.abs(turn - Math.floor(turn) - 0.5) * pitch * Math.sqrt(3))
  }
  const { outerRadius, innerRadius, outerRoot, innerRoot, threadPitch } = stock
  function write(i: number) {
    const k = Math.min(i, front)
    const before = Math.max(0, k - 1),
      after = Math.min(front, k + 1)
    const x = k * pitchZ
    const span = Math.max(1, after - before) * pitchZ
    const pitch = threadPitch[k]
    const machined = outerRadius[k] < stock.radius - 0.02
    for (let side = 0; side < 2; side++) {
      const radii = side ? innerRadius : outerRadius
      const root = (side ? innerRoot : outerRoot)[k]
      const depth = root ? Math.abs(root - radii[k]) : 0
      const slope = (radii[after] - radii[before]) / span
      const n = 1 / Math.hypot(1, slope)
      const sign = side ? -1 : 1
      const shade = side ? 0.66 : machined ? 0.96 : RAW
      for (let j = 0; j < RINGS; j++) {
        const v = (side * slices + i) * RINGS + j
        const cutIn = depth ? groove(depth, pitch, x, j) : 0
        const r = radii[k] - sign * cutIn
        position.setXYZ(v, x, r * cos[j], r * sin[j])
        normal.setXYZ(v, -slope * n * sign, cos[j] * n * sign, sin[j] * n * sign)
        const c = depth ? shade - 0.42 * (cutIn / depth) : shade
        color.setXYZ(v, c, c, c)
      }
    }
  }
  return {
    mesh: surface,
    update() {
      if (stock.revision === revision) return
      const dirty = stock.consumeDirty()
      const [min, max] = revision < 0 ? [0, slices - 1] : [dirty.left, dirty.right]
      revision = stock.revision
      let last = slices - 1
      while (last > 0 && !stock.solid(last)) last--
      const moved = last !== front
      front = last
      for (let i = Math.max(0, min - 1); i <= (moved ? slices - 1 : Math.min(slices - 1, max + 1)); i++)
        write(i)
      if (moved && min > front) for (let i = front; i < min; i++) write(i)
      for (let j = 0; j < RINGS; j++)
        for (const [k, r] of [outerRadius[front], innerRadius[front]].entries()) {
          const v = face + k * RINGS + j
          position.setXYZ(v, front * pitchZ, r * cos[j], r * sin[j])
          normal.setXYZ(v, 1, 0, 0)
          color.setXYZ(v, 0.94, 0.94, 0.94)
        }
      position.needsUpdate = normal.needsUpdate = color.needsUpdate = true
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      surface.removeFromParent()
    },
  }
}

// 165 mm hydraulic chuck on an A2-5 nose. X is 0 at the jaw face.
function chuckBody(spindle: T.Group) {
  const face = LATHE.chuckFace - LATHE.jawFace,
    nose = LATHE.spindleFace - LATHE.jawFace
  const steel = metal(0x68727d, 0.84, 0.27),
    slot = metal(0x20262e, 0.5, 0.5)
  const body = group(spindle)
  rod(body, m.gunmetal, nose, nose + 20, LATHE.chuckRadius - 6)
  rod(body, steel, nose + 20, face - 5, LATHE.chuckRadius, 0, 0, LATHE.chuckRadius, 64)
  rod(body, m.chrome, face - 5, face, LATHE.chuckRadius, 0, 0, LATHE.chuckRadius - 3, 64)
  rod(body, m.black, face - 1, face + 0.4, LATHE.barBore + 4)
  for (let i = 0; i < 3; i++) {
    const sector = group(body)
    sector.rotation.x = (i * Math.PI * 2) / 3
    box(sector, slot, 4, 56, 16, face, 53, 0)
    for (const side of [-1, 1]) bolt(sector, face, -60, side * 16, 5, 'right')
  }
  batch(body)
  const jaws: T.Group[] = []
  const hard = metal(0x343c46, 0.74, 0.34)
  for (let i = 0; i < 3; i++) {
    const sector = group(spindle)
    sector.rotation.x = (i * Math.PI * 2) / 3
    const jaw = group(sector)
    // The jaws are 32 mm high and carry a lower step outside.
    box(jaw, hard, -face, 20, 22, face / 2, 10, 0, 1.5)
    box(jaw, hard, 20, 22, 26, face + 10, 30, 0, 1.5)
    for (const y of [25, 35]) bolt(jaw, face + 20, y, 0, 3.6, 'right')
    batch(jaw)
    jaws.push(jaw)
  }
  return jaws
}

// Tailstock pushed along the bed by hand, with a hydraulic quill.
function tailstock(inside: T.Group) {
  const root = group(inside, 0, LATHE.spindleHeight, 0)
  const cast = metal(0x3a424b, 0.5, 0.5)
  const body = group(root)
  const front = CENTER.quillFace
  rod(body, cast, front, front + 230, CENTER.body - 2)
  rod(body, m.satin, front - 3, front + 6, CENTER.body - 10)
  box(body, cast, 210, 190, 96, front + 118, -110, 0, 8)
  box(body, cast, 230, 60, 230, front + 118, -228, -20, 6)
  box(body, m.dark, 236, 16, 238, front + 118, -262, -20, 3)
  // Clamping nuts that hold the body on the ways.
  for (const x of [front + 40, front + 196]) bolt(body, x, -196, 60, 12, 'top')
  box(body, m.gunmetal, 60, 26, 60, front + 150, 58, 0, 4)
  batch(body)
  const quill = group(root)
  const barrel = group(quill)
  rod(barrel, m.chrome, front, front + LATHE.tailstock.quill + 20, CENTER.quill)
  batch(barrel)
  const center = group(quill)
  rod(center, m.chrome, 0, CENTER.cone, 0.2, 0, 0, CENTER.tip)
  rod(center, m.satin, CENTER.cone, CENTER.quillFace - 8, CENTER.housing)
  rod(center, m.gunmetal, CENTER.quillFace - 8, CENTER.quillFace, CENTER.housing - 4)
  ring(center, m.gunmetal, CENTER.housing, 0.8, CENTER.cone + 12).rotation.y = QUARTER
  batch(center)
  return (s: Controller, spin: number) => {
    body.position.x = JAW_X + s.tail.body
    quill.position.x = JAW_X + s.tail.body - s.tail.quill
    if (s.tailHeld) center.rotation.x += spin
  }
}

export function st10Chuck(inside: T.Group, initial: Stock | LatheStock) {
  // Tool path, chips and measuring marks lie in the tilted plane of the X axis.
  const slide = group(inside, JAW_X, LATHE.spindleHeight, 0)
  slide.rotation.x = TILT
  const spindle = group(slide)
  const jaws = chuckBody(spindle)
  const updateTailstock = tailstock(inside)

  let stock = initial as LatheStock
  let part = stockMesh(spindle, stock)
  // The gripped end of the bar. It ends in the chuck, or in the bore if it fits.
  const gripped = (stock: LatheStock) => {
    const depth = stock.radius < LATHE.barBore ? 90 : 30
    const material = barMetal(stock)
    material.color.multiplyScalar(RAW)
    return rod(spindle, material, -depth, 0, stock.radius, 0, 0, stock.radius, 64)
  }
  let held = gripped(stock)
  // A parted piece drops into the chip pan.
  const fallen = group(inside)
  let shown: PartedPiece | null = null
  let fall = 0,
    fallFrom = 0
  function showPiece(piece: PartedPiece | null) {
    shown = piece
    for (const child of [...fallen.children]) {
      ;(child as T.Mesh).geometry.dispose()
      child.removeFromParent()
    }
    if (!piece) return
    rod(fallen, metal(finishes[stock.blank.material].top, 0.85, 0.24), 0, piece.length, piece.radius)
    fall = 0
    fallFrom = JAW_X + stock.length + stock.partedAt! + 2
  }
  let angle = 0
  return {
    slide,
    get surface() {
      return part.mesh
    },
    update(s: Controller, dt = 1 / 60) {
      if (s.stock !== stock && s.stock instanceof LatheStock) {
        part.dispose()
        stock = s.stock
        part = stockMesh(spindle, stock)
        held.geometry.dispose()
        held.removeFromParent()
        held = gripped(stock)
      }
      part.update()
      if (stock.parted !== shown) showPiece(stock.parted)
      if (shown) {
        fall = Math.min(1, fall + dt)
        const floor = PAN_Y + shown.radius
        const y = Math.max(floor, LATHE.spindleHeight - 4905 * fall * fall)
        fallen.position.set(fallFrom + (LATHE.spindleHeight - y) * 0.1, y, (LATHE.spindleHeight - y) * 0.2)
        fallen.rotation.y = -(LATHE.spindleHeight - y) * 0.001
      }
      const r = stock.radius + (s.viseOpen ? 6 : 0)
      for (const jaw of jaws) jaw.position.y = r
      // The turning speed is reduced so that the picture does not flicker.
      const spin = s.rpm ? s.modal.spindle * Math.min(0.48, 0.05 + (s.rpm / s.spec.maxRpm) * 0.43) : 0
      angle += spin
      spindle.rotation.x = angle
      updateTailstock(s, spin)
    },
  }
}
// Height of the chip pan below the spindle.
export const PAN_Y = 640
