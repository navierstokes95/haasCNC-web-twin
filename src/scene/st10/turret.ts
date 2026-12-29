import * as T from 'three'
import { batch, bolt, box, canvasMap, cylinder, decal, group, m, mesh, metal } from '../parts'
import { LATHE, ST10, type Tool } from '../../cnc/machine'
import { isDrill } from '../../cnc/latheStock'
import { indexSteps } from '../../cnc/latheCollision'
import type { Controller } from '../../cnc/controller'
import { rod } from './chuck'
import { BULKHEAD_X, JAW_X, TILT } from './layout'
import { END_X, WAY_Z } from './interior'

const { turret } = LATHE
const STEP = (2 * Math.PI) / turret.stations
const BACK = turret.face + turret.thickness

const oxide = () => metal(0x20262e, 0.62, 0.38)
const gold = () => metal(0xd8a624, 0.88, 0.22)
const plain = () => metal(0xaeb8c2, 0.86, 0.22)

// Flat plate from an outline along the spindle (x) and away from the turret
// (r). Its rake face lies in the plane of the spindle axis.
function plate(g: T.Group, material: T.Material, points: [number, number][], depth: number, z = 0) {
  const shape = new T.Shape(points.map(([x, r]) => new T.Vector2(x, -r)))
  return mesh(g, material, new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), 0, 0, z)
}
// A corner of an insert at the origin of its outline: angle between the edges,
// edge length, and how far the trailing edge is lifted.
function insert(corner: number, edge: number, trail: number, x: number, r: number): [number, number][] {
  const a = trail,
    b = trail + corner
  const p = (angle: number, d: number): [number, number] => [x + d * Math.cos(angle), r - d * Math.sin(angle)]
  const q = p(a, edge)
  return [[x, r], q, [q[0] + edge * Math.cos(b), q[1] - edge * Math.sin(b)], p(b, edge)]
}

// Tool and holder of one station. x is 0 at the plane of the turning tools,
// -y points from the turret center to the spindle. All tools cut with M03, so
// the rake faces look to -z.
function station(g: T.Group, tool: Tool) {
  const steel = oxide(),
    grip = metal(0x46505b, 0.68, 0.34)
  const { x: reach, z: stickout } = tool.reach!
  const tip = turret.center - reach
  const rad = (deg: number) => (deg * Math.PI) / 180
  if (!tool.shank) {
    // Turning tools lie in a slot across the face of the turret and are
    // clamped by a wedge.
    const blade = !!tool.width
    const nose = -stickout
    box(g, steel, 20, tip - (blade ? 22 : 5) - 95, 20, 10.5, -(tip - (blade ? 22 : 5) + 95) / 2, 10.2, 1)
    box(g, grip, 24, 58, 18, 14, -136, 31, 2)
    for (const r of [122, 150]) bolt(g, 14, -r, 40.5, 4.5)
    if (blade) {
      const w = tool.width!
      box(g, plain(), w - 0.4, tool.depth! + 12, 18, w / 2, -(tip - 1 - (tool.depth! + 12) / 2), 9.4)
      plate(
        g,
        gold(),
        [
          [0, tip],
          [w, tip],
          [w - 0.2, tip - 9],
          [0.2, tip - 9],
        ],
        4,
      )
    } else if (tool.kind === 'Thread') {
      plate(
        g,
        gold(),
        [
          [nose, tip],
          [nose + 6, tip - 10.4],
          [nose - 3, tip - 10.4],
          [nose - 3, tip - 5.2],
        ],
        4,
      )
    } else {
      const corner = tool.kind === 'OD Turn' ? 80 : 35
      const outline = insert(rad(corner), tool.edge!, rad(tool.trail!), 0, tip)
      plate(g, gold(), outline, 4.8)
      box(g, grip, 9, 10, 4, 9, -(tip - 13), -1.5, 1)
    }
    return
  }
  // Holder block for drills and boring bars, bolted to the flat.
  const { bore, flat } = turret
  box(g, steel, 82, 24, 76, 43, -(flat + 11), 0, 2)
  rod(g, steel, 2, 84, 32, -bore, 0, 32)
  for (const z of [-29, 29]) for (const x of [20, 66]) cylinder(g, m.satin, 5, 6, x, -(flat + 25), z)
  rod(g, m.black, 1.4, 2.4, 17, -bore)
  if (isDrill(tool) || tool.kind === 'Tap') {
    const r = tool.kind === 'Center Drill' ? 2.5 : tool.diameter / 2
    const point =
      tool.kind === 'Center Drill' ? 5.1 : tool.kind === 'Tap' ? 2 * tool.pitch! : r / Math.tan(rad(59))
    rod(g, m.satin, -12, 8, Math.max(12, r + 5), -bore)
    rod(
      g,
      tool.kind === 'Tap' ? gold() : plain(),
      -stickout + point,
      -10,
      tool.kind === 'Tap' ? tool.shank : r,
      -bore,
    )
    if (tool.kind === 'Tap')
      // Thread profile of the tap.
      for (let x = 0; x < 13; x++) {
        const at = -stickout + point + x * tool.pitch!
        rod(g, gold(), at, at + 1, tool.shank, -bore, 0, r)
        rod(g, gold(), at + 1, at + 2, r, -bore, 0, tool.shank)
      }
    if (tool.kind === 'Center Drill') {
      rod(g, plain(), -stickout + 0.6, -stickout + 2.5, 1, -bore)
      rod(g, plain(), -stickout, -stickout + 0.6, 0.05, -bore, 0, 1)
      rod(g, plain(), -stickout + 2.5, -stickout + 5.1, 1, -bore, 0, 2.5)
    } else
      rod(
        g,
        plain(),
        -stickout,
        -stickout + point,
        tool.kind === 'Tap' ? 5 : 0.1,
        -bore,
        0,
        tool.kind === 'Tap' ? tool.shank : r,
      )
    return
  }
  // Boring bar: the edge points back to the turret, away from the bar axis.
  rod(g, plain(), -stickout + 1, 6, tool.shank, -bore)
  const w = tool.width ?? 0
  const out: [number, number][] = w
    ? [
        [0, 0],
        [w, 0],
        [w, 9],
        [0, 9],
      ]
    : tool.kind === 'Thread'
      ? [
          [0, 0],
          [4.6, 8],
          [-1, 8],
          [-1, 1.7],
        ]
      : [
          [0, 0],
          [6.4, 0.6],
          [7.4, 7],
          [1.1, 6.4],
        ]
  plate(
    g,
    gold(),
    out.map(([x, r]): [number, number] => [x - stickout, tip + r]),
    3.2,
  )
}

function numbers() {
  return canvasMap(1024, 1024, (c) => {
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = '900 50px Arial, sans-serif'
    c.fillStyle = '#eef2f6'
    for (let i = 0; i < turret.stations; i++) {
      // Seen from the headstock the numbers run counterclockwise. The digits
      // stand half a station beside the slot, as on page 4 of the drawing.
      const a = Math.PI / 2 - (i + 0.33) * STEP
      c.save()
      c.translate(512 + 385 * Math.cos(a), 512 + 385 * Math.sin(a))
      c.rotate(a + Math.PI / 2)
      c.fillText(String(i + 1), 0, 0)
      c.restore()
    }
  })
}

export function st10Turret(overhead: T.Group) {
  const cast = metal(0x39414a, 0.48, 0.52),
    cover = metal(0xb9c1ca, 0.72, 0.32)
  // Everything on the bed lives in the tilted frame of the X axis.
  const bed = group(overhead, 0, LATHE.spindleHeight, 0)
  bed.rotation.x = TILT
  const covers = [-1, 1].map((side) =>
    [0, 1, 2].map((i) => ({ side, i, mesh: box(bed, cover, 1, 6, 1, 0, 0, 0) })),
  )
  for (const { mesh: panel } of covers.flat()) {
    panel.geometry.dispose()
    panel.geometry = new T.BoxGeometry(1, 500, 6)
  }

  const carriage = group(bed)
  carriage.name = 'carriage'
  const saddle = group(carriage)
  box(saddle, cast, 250, 500, 52, 215, 290, WAY_Z + 30, 6)
  for (const x of [115, 315]) box(saddle, m.chrome, 22, 480, 22, x, 290, WAY_Z + 66)
  batch(saddle)

  // The X slide carries the turret housing and the disc.
  const cross = group(carriage)
  cross.name = 'cross'
  const slide = group(cross)
  box(slide, cast, 230, 250, 130, 212, 30, WAY_Z + 142, 8)
  box(slide, cast, 190, 190, 150, 200, 0, -100, 8)
  rod(slide, cast, BACK + 18, 290, 85)
  rod(slide, m.gunmetal, BACK, BACK + 18, 105)
  for (const y of [-60, 120]) for (const x of [110, 300]) bolt(slide, x, y, WAY_Z + 207, 7)
  batch(slide)

  const disc = group(cross)
  disc.name = 'disc'
  const metalwork = group(disc)
  const body = metal(0x838d98, 0.62, 0.4)
  // Twelve flats; a flat, not a corner, points to the spindle.
  const drum = rod(metalwork, body, turret.face, BACK, turret.corner, 0, 0, turret.corner, 12)
  // Turning the cylinder about its own axis moves a flat to the spindle.
  drum.geometry.rotateY(Math.PI / 12)
  const slot = metal(0x1b2026, 0.5, 0.5)
  rod(metalwork, m.satin, turret.face - 4, turret.face, 97, 0, 0, 97, 64)
  rod(metalwork, body, turret.face - 7, turret.face - 4, 57, 0, 0, 60, 48)
  for (let i = 0; i < 6; i++)
    bolt(
      metalwork,
      turret.face - 4,
      80 * Math.cos((i * Math.PI) / 3),
      80 * Math.sin((i * Math.PI) / 3),
      5,
      'right',
    )
  for (let i = 0; i < turret.stations; i++) {
    const at = group(metalwork)
    at.rotation.x = -i * STEP
    box(at, slot, 1, 68, 27, turret.face + 0.2, -132, 13)
  }
  batch(metalwork)
  const dial = decal(disc, numbers(), 2 * turret.flat, 2 * turret.flat, turret.face - 0.6, 0, 0)
  // The plane faces the headstock with its picture upright along local Y.
  dial.rotation.y = -Math.PI / 2
  ST10.tools.forEach((tool, i) => {
    const g = group(disc)
    g.name = 'tool-' + (i + 1)
    g.rotation.x = -i * STEP
    station(g, tool)
    batch(g)
  })

  const jet = cylinder(
    cross,
    new T.MeshBasicMaterial({ color: 0xd4eeff, transparent: true, opacity: 0.46, depthWrite: false }),
    1.1,
    1,
    0,
    0,
    0,
    2.4,
    12,
  )
  const start = new T.Vector3(),
    end = new T.Vector3(),
    up = new T.Vector3(0, 1, 0)

  return {
    update(s: Controller, _dt: number) {
      const { machine } = s
      carriage.position.x = JAW_X + machine.z - LATHE.jawZ
      cross.position.y = turret.center + machine.x
      const x = carriage.position.x
      for (const { side, i, mesh: panel } of covers.flat()) {
        // Telescopic covers on both sides of the saddle.
        const near = x + (side < 0 ? 90 : 340),
          far = side < 0 ? BULKHEAD_X + 4 : END_X
        const part = (far - near) / 3
        panel.visible = Math.abs(part) > 1
        panel.scale.x = Math.abs(part) + 14
        panel.position.set(near + part * (i + 0.5), 290, WAY_Z + 42 - i * 7)
      }
      // The disc moves out of its coupling, turns the short way and closes.
      const target = s.toolChange ? s.segment!.tool : s.modal.tool
      const steps = indexSteps(s.modal.tool, target, turret.stations)
      const t = s.toolChange
      const turn = T.MathUtils.smoothstep(t, 0.15, 0.85)
      disc.rotation.x = (s.modal.tool - 1 + steps * turn) * STEP
      disc.position.x = t ? -3 * Math.min(1, 7 * t, 7 * (1 - t)) : 0

      jet.visible = s.modal.coolant && !t
      const tool = s.spec.tools[s.modal.tool - 1]
      if (jet.visible && tool?.reach) {
        end.set(-tool.reach.z, tool.reach.x - turret.center, 0)
        start.set(tool.shank ? 2 : turret.face, tool.shank ? -turret.flat - 4 : -turret.flat + 8, -22)
        jet.position.addVectors(start, end).multiplyScalar(0.5)
        jet.scale.y = start.distanceTo(end)
        jet.quaternion.setFromUnitVectors(up, end.sub(start).normalize())
      }
    },
  }
}
