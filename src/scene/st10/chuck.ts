import * as T from 'three'
import { batch, bolt, box, cylinder, group, m, mesh, metal } from '../parts'
import { CHUCK } from '../../cnc/machine'
import { LatheStock } from '../../cnc/latheStock'
import { finishes } from '../materials'
import type { Controller } from '../../cnc/controller'
import type { Stock } from '../../cnc/stock'

export const CHUCK_FACE_X = -220
const RADIAL_SEGMENTS = 64

function buildRevolvedStockMesh(parent: T.Group, stock: LatheStock) {
  const finish = finishes[stock.blank.material]
  const mat = metal(finish.top, Math.min(0.94, finish.metalness + 0.16), Math.max(0.14, finish.roughness - 0.1))
  mat.vertexColors = true

  const slices = stock.slices
  const rings = RADIAL_SEGMENTS + 1
  const outerCount = slices * rings
  const frontCount = 2 * rings
  const innerCount = slices * rings
  const totalVerts = outerCount + frontCount + innerCount

  const positions = new Float32Array(totalVerts * 3)
  const colors = new Float32Array(totalVerts * 3).fill(1)
  const indices: number[] = []

  for (let i = 0; i < slices - 1; i++) {
    for (let j = 0; j < RADIAL_SEGMENTS; j++) {
      const a = i * rings + j
      const b = (i + 1) * rings + j
      const c = (i + 1) * rings + j + 1
      const d = i * rings + j + 1
      indices.push(a, d, b, b, d, c)
    }
  }
  const fBase = outerCount
  for (let j = 0; j < RADIAL_SEGMENTS; j++) {
    const a = fBase + j
    const b = fBase + rings + j
    const c = fBase + rings + j + 1
    const d = fBase + j + 1
    indices.push(a, d, b, b, d, c)
  }
  const iBase = outerCount + frontCount
  for (let i = 0; i < slices - 1; i++) {
    for (let j = 0; j < RADIAL_SEGMENTS; j++) {
      const a = iBase + i * rings + j
      const b = iBase + (i + 1) * rings + j
      const c = iBase + (i + 1) * rings + j + 1
      const d = iBase + i * rings + j + 1
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new T.BufferGeometry()
  const posAttr = new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage)
  const colAttr = new T.BufferAttribute(colors, 3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position', posAttr)
  geo.setAttribute('color', colAttr)
  geo.setIndex(indices)

  const cos = new Float32Array(rings)
  const sin = new Float32Array(rings)
  for (let j = 0; j < rings; j++) {
    const a = (j / RADIAL_SEGMENTS) * Math.PI * 2
    cos[j] = Math.cos(a)
    sin[j] = Math.sin(a)
  }

  const partMesh = mesh(parent, mat, geo, 0, 0, 0)
  let revision = -1

  function update() {
    if (stock.revision === revision) return
    revision = stock.revision
    stock.consumeDirtySlices()

    const rOut = stock.outerRadius
    const rIn = stock.innerRadius
    const tPitch = stock.threadPitch
    const rawR = stock.radius

    let frontSlice = slices - 1
    while (frontSlice > 0 && rOut[frontSlice] <= rIn[frontSlice] + 0.02) frontSlice--

    for (let i = 0; i < slices; i++) {
      const clampedIdx = Math.min(i, frontSlice)
      const x = clampedIdx * stock.pitchZ
      const ro = rOut[clampedIdx]
      const ri = rIn[clampedIdx]
      const tp = tPitch[clampedIdx]
      const machined = ro < rawR - 0.04
      const phase = tp > 0 ? (x / tp) * Math.PI * 2 : 0
      const threadDepth = tp > 0 ? (Math.abs(((x / tp) % 1) - 0.5) * 2 - 0.5) * Math.min(0.55, tp * 0.28) : 0
      const rVisual = Math.max(ri, ro + threadDepth)
      // Subtle bright turned feed sheen vs unmachined raw bar stock mill finish
      const shade =
        tp > 0
          ? 0.68 + 0.18 * Math.cos(phase)
          : machined
            ? 0.94 + 0.035 * Math.sin(clampedIdx * 1.9)
            : 0.84

      for (let j = 0; j < rings; j++) {
        const v = (i * rings + j) * 3
        positions[v] = x
        positions[v + 1] = rVisual * cos[j]
        positions[v + 2] = rVisual * sin[j]
        colors[v] = shade
        colors[v + 1] = shade * (machined ? 0.99 : 0.98)
        colors[v + 2] = shade
      }
    }

    const fx = frontSlice * stock.pitchZ
    const fOut = rOut[frontSlice]
    const fIn = rIn[frontSlice]
    for (let j = 0; j < rings; j++) {
      const v0 = (fBase + j) * 3
      positions[v0] = fx
      positions[v0 + 1] = fOut * cos[j]
      positions[v0 + 2] = fOut * sin[j]
      colors[v0] = colors[v0 + 1] = colors[v0 + 2] = 0.95

      const v1 = (fBase + rings + j) * 3
      positions[v1] = fx
      positions[v1 + 1] = fIn * cos[j]
      positions[v1 + 2] = fIn * sin[j]
      colors[v1] = colors[v1 + 1] = colors[v1 + 2] = 0.76
    }

    for (let i = 0; i < slices; i++) {
      const clampedIdx = Math.min(i, frontSlice)
      const x = clampedIdx * stock.pitchZ
      const ri = rIn[clampedIdx]
      for (let j = 0; j < rings; j++) {
        const v = (iBase + i * rings + j) * 3
        positions[v] = x
        positions[v + 1] = ri * cos[j]
        positions[v + 2] = ri * sin[j]
        colors[v] = colors[v + 1] = colors[v + 2] = 0.64
      }
    }

    posAttr.needsUpdate = true
    colAttr.needsUpdate = true
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
  }

  update()
  return {
    mesh: partMesh,
    update,
    dispose() {
      geo.dispose()
      mat.dispose()
      partMesh.removeFromParent()
    },
  }
}

function buildHydraulicChuck(spindleGroup: T.Group) {
  const chuckBodyGroup = group(spindleGroup)
  const chuckSteel = metal(0x636d78, 0.84, 0.27)
  const darkSlot = metal(0x20262e, 0.5, 0.5)

  // Note parts.ts cylinder signature: cylinder(parent, material, r, h, x, y, z, bottom, n)
  // Rear A2-5 spindle mounting flange
  cylinder(chuckBodyGroup, m.gunmetal, CHUCK.outerRadius - 6, 22, -96, 0, 0).rotation.z = Math.PI / 2
  // Main 6.5" (165 mm, r = 84 mm) hardened steel chuck body (-85 to -12)
  cylinder(chuckBodyGroup, chuckSteel, CHUCK.outerRadius, 73, -48.5, 0, 0, CHUCK.outerRadius, 48).rotation.z =
    Math.PI / 2
  // Polished front nose face bevel ring (-12 to -4)
  cylinder(chuckBodyGroup, m.chrome, CHUCK.outerRadius - 2, 8, -8, 0, 0, CHUCK.outerRadius, 48).rotation.z =
    Math.PI / 2
  // Dark hollow drawtube through-bore (Ø44 mm bar capacity)
  cylinder(chuckBodyGroup, m.black, 22, 10, -7, 0, 0).rotation.z = Math.PI / 2

  // Front face bolt circle & 3 radial master-jaw T-slots
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) * Math.PI) / 3
    bolt(chuckBodyGroup, -4, Math.cos(a) * 58, Math.sin(a) * 58, 4, 'right')
  }
  for (let i = 0; i < 3; i++) {
    const slot = group(chuckBodyGroup)
    slot.rotation.x = (i * Math.PI * 2) / 3
    box(slot, darkSlot, 14, 58, 20, -10, 52, 0)
  }
  batch(chuckBodyGroup)

  // 3 radially-actuated hardened stepped top jaws
  const jawSteel = metal(0x2c333d, 0.72, 0.36)
  const jaws: T.Group[] = []
  for (let i = 0; i < 3; i++) {
    const sector = group(spindleGroup)
    sector.rotation.x = (i * Math.PI * 2) / 3
    const jaw = group(sector)
    // Outer jaw body (-18..0 in X, extending radially outward from y = 0..46)
    box(jaw, jawSteel, 24, 44, 24, -12, 24, 0, 2)
    // Inner gripping step nose (-18..+14 in X, y = 0..20)
    box(jaw, jawSteel, 32, 20, 22, -2, 10, 0, 1.5)
    // Gripping jaw serrations & 2 radial clamp socket bolts
    box(jaw, m.chrome, 26, 2, 20, 0, 0.8, 0)
    bolt(jaw, 0, 35, 0, 4, 'right')
    bolt(jaw, 0, 20, 0, 3.5, 'right')
    batch(jaw)
    jaws.push(jaw)
  }
  return jaws
}

function buildHydraulicTailstock(inside: T.Group) {
  const sy = CHUCK.spindleHeight
  const ts = group(inside, 360, sy, 0)
  const body = group(ts)
  const cast = metal(0x313842, 0.5, 0.52)

  // Lower saddle riding on dedicated tailstock linear rails
  box(body, cast, 220, 125, 195, 25, -125, -35, 6)
  box(body, m.dark, 232, 24, 205, 25, -172, -35, 3)
  // Upper tailstock quill casting aligned on spindle centerline
  box(body, cast, 235, 136, 148, 25, -10, 0, 8)
  cylinder(body, cast, 54, 240, 25, 0, 0).rotation.z = Math.PI / 2
  // Hydraulic clamp block & Haas red pressure manifold cap
  box(body, m.satin, 64, 32, 74, 50, 72, 0, 4)
  box(body, m.red, 44, 14, 54, 50, 92, 0, 2)
  for (const dx of [10, 90]) bolt(body, dx, 58, 75, 4.5)

  // Ground chrome hydraulic quill barrel protruding toward the workpiece (-X)
  // cylinder(parent, mat, r, h, x, y, z, bottom, n)
  cylinder(body, m.chrome, 33, 132, -148, 0, 0).rotation.z = Math.PI / 2
  cylinder(body, m.gunmetal, 37, 22, -88, 0, 0).rotation.z = Math.PI / 2
  batch(body)

  // Rotating MT3 60-degree Live Center assembly (tip is at local x = -256)
  const liveCenter = group(ts, -214, 0, 0)
  // Bearing housing cup
  cylinder(liveCenter, m.satin, 26, 22, 0, 0, 0).rotation.z = Math.PI / 2
  // 60-degree hardened steel cone pointing left (-X): after +90 deg Z rotation, local +Y points along -X!
  const cone = cylinder(liveCenter, m.chrome, 1.4, 44, -33, 0, 0, 22, 32)
  cone.rotation.z = Math.PI / 2
  batch(liveCenter)

  const TIP_OFFSET = 269
  return {
    update(s: Controller, stockLen: number, spinStep: number) {
      // Retracted home sits at right end of bed; engaged brings live center tip right to bar front face!
      const homeX = 365
      const engagedX = CHUCK_FACE_X + stockLen + TIP_OFFSET
      ts.position.x = homeX + (engagedX - homeX) * s.tailstock
      if (s.tailstock > 0.9 && spinStep !== 0) {
        liveCenter.rotation.x += spinStep
      }
    },
  }
}

export function st10Chuck(inside: T.Group, initialStock: Stock | LatheStock) {
  const slide = group(inside, CHUCK_FACE_X, CHUCK.spindleHeight, 0)
  const spindleGroup = group(slide)
  const jaws = buildHydraulicChuck(spindleGroup)
  const tailstock = buildHydraulicTailstock(inside)

  // Stainless parts catcher tray & parted-off workpiece visual token below cutting zone
  const catcher = group(inside, CHUCK_FACE_X + 110, 745, 165)
  box(catcher, m.satin, 190, 12, 130, 0, 0, 0, 2)
  box(catcher, m.satin, 190, 44, 8, 0, 20, 62, 2)
  const droppedMat = metal(finishes[initialStock.blank.material].top, 0.85, 0.24)
  const droppedPart = cylinder(catcher, droppedMat, 18, 46, 0, 24, 0, 14, 32)
  droppedPart.rotation.z = Math.PI / 2 - 0.08
  droppedPart.rotation.y = 0.22
  droppedPart.visible = false

  let currentStock = initialStock as LatheStock
  let part = buildRevolvedStockMesh(spindleGroup, currentStock)
  let angle = 0

  return {
    slide,
    get surface() {
      return part.mesh
    },
    update(s: Controller) {
      if (s.stock !== currentStock && s.stock instanceof LatheStock) {
        part.dispose()
        currentStock = s.stock
        part = buildRevolvedStockMesh(spindleGroup, currentStock)
        droppedMat.color.setHex(finishes[currentStock.blank.material].top)
      }
      part.update()
      droppedPart.visible = currentStock.partedAt !== null

      // Smooth radial jaw clamping position
      const r = currentStock.radius + (s.viseOpen ? 11 : -0.4)
      for (const jaw of jaws) jaw.position.y = Math.max(8, r)

      let spinStep = 0
      if (s.rpm > 0) {
        const dir = s.modal.spindle || 1
        spinStep = dir * Math.min(0.48, (s.rpm / 6000) * 0.48)
        angle += spinStep
        spindleGroup.rotation.x = angle
      }
      tailstock.update(s, currentStock.length, spinStep)
    },
  }
}
