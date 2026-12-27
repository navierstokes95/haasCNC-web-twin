import * as T from 'three'
import { ICUT4000 } from '../../cnc/machine'
import { batch, bolt, box, canvasMap, cylinder, group, m, mesh, profile, ring } from '../parts'

const TURN = Math.PI * 2
const POCKETS = ICUT4000.pockets
export const STEP = TURN / POCKETS
// Pocket circle at the gauge line, and the tilt of the disc from the vertical.
// Both are scaled from the brochure drawing.
export const RADIUS = 340
export const TILT = T.MathUtils.degToRad(28)
const SWING = T.MathUtils.degToRad(22)
export const LIFT = 95
const PIVOT = { y: 430, z: 60 }
const smooth = (from: number, to: number, f: number) => T.MathUtils.smoothstep(f, from, to)

// The turret swings to the spindle, the head lifts off the tool, the disc
// indexes and the head picks up the next tool. The controller owns the clock,
// so a feed hold or an emergency stop freezes all of it.
export function turretPose(current: number, target: number, f: number, lastPocket = 1) {
  const first = (current || lastPocket) - 1
  const half = POCKETS / 2
  const steps = T.MathUtils.euclideanModulo(target - 1 - first + half, POCKETS) - half
  // With an empty spindle the disc is full, so the head must be clear of it first.
  const swing = current ? smooth(0, 0.16, f) : smooth(0.16, 0.34, f)
  const lift = current ? smooth(0.18, 0.34, f) : smooth(0, 0.16, f)
  return {
    swing: swing - smooth(0.84, 1, f),
    lift: LIFT * (lift - smooth(0.66, 0.82, f)),
    angle: -(first + steps * smooth(0.36, 0.64, f)) * STEP,
    attached: f < 0.17 ? current : f < 0.83 ? 0 : target,
  }
}
type Pose = ReturnType<typeof turretPose>

function numbers() {
  return canvasMap(1024, 1024, (c) => {
    c.translate(512, 512)
    c.strokeStyle = '#e9ecee'
    c.lineWidth = 5
    c.beginPath()
    c.arc(0, 0, 398, 0, TURN)
    c.stroke()
    c.beginPath()
    c.arc(0, 0, 496, 0, TURN)
    c.stroke()
    c.fillStyle = '#f1f3f4'
    c.font = '600 72px Arial, sans-serif'
    c.textAlign = 'center'
    for (let i = 0; i < POCKETS; i++) {
      c.save()
      c.rotate(-i * STEP)
      c.fillText(String(i + 1), 0, 474)
      c.restore()
    }
  })
}

export function turret(parent: T.Group, station: number) {
  // Fixed arms on both sides of the head carry the swing axis.
  const arms = group(parent, 0, station, 0)
  for (const sign of [-1, 1]) {
    const arm = profile(
      arms,
      m.dark,
      [
        [-440, 560],
        [-440, 300],
        [-300, 330],
        [40, PIVOT.y - 45],
        [PIVOT.z + 45, PIVOT.y - 30],
        [PIVOT.z + 45, PIVOT.y + 40],
        [20, PIVOT.y + 60],
        [-250, 520],
      ],
      34,
      sign * 176,
      0,
      0,
      3,
    )
    // The silhouette is drawn in Z/Y.
    arm.geometry.translate(0, 0, -17)
    arm.position.z = 0
    arm.rotation.y = -Math.PI / 2
    const pin = cylinder(arms, m.steel, 26, 62, sign * 176, PIVOT.y, PIVOT.z)
    pin.rotation.z = Math.PI / 2
  }
  batch(arms)

  const swing = group(parent, 0, station + PIVOT.y, PIVOT.z)
  const tilted = group(swing)
  // Center of the disc with a pocket on the spindle axis.
  tilted.position.set(0, RADIUS * Math.cos(TILT) - PIVOT.y, RADIUS * Math.sin(TILT) - PIVOT.z)
  tilted.rotation.x = TILT

  const yoke = group(swing)
  for (const sign of [-1, 1]) {
    box(yoke, m.gunmetal, 30, 92, 200, sign * 140, -6, 88, 5)
    bolt(yoke, sign * 157, -6, 0, 10, 'right')
  }
  box(yoke, m.dark, 310, 92, 44, 0, -30, 146, 6)
  batch(yoke)
  const hub = group(tilted)
  const drum = cylinder(hub, m.dark, 96, 58, 0, 0, 2, 96, 48)
  drum.rotation.x = Math.PI / 2
  batch(hub)

  const wheel = group(tilted)
  const disk = group(wheel)
  // Faceted disc with a flat for each pocket.
  const rim: [number, number][] = Array.from({ length: POCKETS }, (_, i) => {
    const a = (i + 0.5) * STEP
    return [Math.sin(a) * 312, -Math.cos(a) * 312]
  })
  profile(disk, m.carbon, rim, 40, 0, 0, 50, 5)
  cylinder(disk, m.dark, 226, 14, 0, 0, 82, 232, 84).rotation.x = Math.PI / 2
  ring(disk, m.gunmetal, 226, 2.5, 0, 0, 88)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TURN
    bolt(disk, Math.cos(a) * 70, Math.sin(a) * 70, 89, 8)
  }
  const pockets = Array.from({ length: POCKETS }, (_, i) => {
    const a = i * STEP
    const frame = group(wheel, Math.sin(a) * RADIUS, -Math.cos(a) * RADIUS, 0)
    frame.rotation.set(0, 0, a)
    const pocket = group(frame)
    pocket.rotation.x = -TILT
    const grip = group(disk, frame.position.x, frame.position.y, 0)
    grip.rotation.z = a
    // Spring-loaded fingers in the holder groove, reaching around from the disc.
    const jaw = group(grip)
    jaw.rotation.x = -TILT
    for (const sign of [-1, 1]) {
      box(jaw, m.satin, 7, 7, 40, sign * 24, -13, 7, 1)
      box(jaw, m.gunmetal, 9, 20, 22, sign * 26, -8, 39, 2)
    }
    box(jaw, m.gunmetal, 60, 26, 16, 0, -4, 48, 3)
    box(grip, m.dark, 66, 62, 30, 0, 24, 44, 4)
    return pocket
  })
  batch(disk)
  const face = mesh(
    wheel,
    new T.MeshStandardMaterial({
      map: numbers(),
      transparent: true,
      roughness: 0.6,
      metalness: 0.05,
      depthWrite: false,
    }),
    new T.RingGeometry(150, 306, 84),
    0,
    0,
    77.5,
  )
  // Map the artwork over the full diameter of the ring.
  const uv = face.geometry.attributes.uv,
    position = face.geometry.attributes.position
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + position.getX(i) / 612, 0.5 + position.getY(i) / 612)
  return {
    swing,
    disk,
    pockets,
    update(pose: Pose) {
      swing.rotation.x = -SWING * (1 - pose.swing)
      wheel.rotation.z = pose.angle
    },
  }
}
