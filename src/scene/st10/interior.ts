import * as T from 'three'
import { batch, bolt, box, cylinder, group, m, metal } from '../parts'
import { LATHE } from '../../cnc/machine'
import { rod, PAN_Y } from './chuck'
import { BULKHEAD_X, FRONT_Z, JAW_X, TILT } from './layout'

// Working area behind the door. Page 7 of the drawing gives its cross-section:
// rear wall, 45 degree bed and the sloping chip pan.
export const REAR_Z = -618
export const END_X = 950
export const CEILING = 1593
// Distance from the spindle axis to the slide ways, square to the bed.
export const WAY_Z = -330

export function st10Interior(parent: T.Group) {
  const root = group(parent)
  const fixed = group(root)
  const sheet = metal(0xdde2e7, 0.2, 0.46),
    stainless = metal(0xc6cdd5, 0.66, 0.34),
    cast = metal(0x3a424b, 0.48, 0.54)
  const y = LATHE.spindleHeight
  const left = BULKHEAD_X,
    width = END_X - left,
    middle = (END_X + left) / 2
  box(fixed, sheet, width, CEILING - PAN_Y, 10, middle, (CEILING + PAN_Y) / 2, REAR_Z - 5)
  box(fixed, sheet, width, 10, FRONT_Z - REAR_Z - 60, middle, CEILING + 5, (FRONT_Z + REAR_Z) / 2 - 20)
  box(
    fixed,
    sheet,
    10,
    CEILING - PAN_Y,
    FRONT_Z - REAR_Z - 50,
    END_X + 5,
    (CEILING + PAN_Y) / 2,
    (FRONT_Z + REAR_Z) / 2 - 20,
  )
  // Bulkhead with the spindle nose.
  box(
    fixed,
    sheet,
    12,
    CEILING - PAN_Y,
    FRONT_Z - REAR_Z - 50,
    left - 6,
    (CEILING + PAN_Y) / 2,
    (FRONT_Z + REAR_Z) / 2 - 20,
  )
  rod(fixed, cast, left, left + 24, 105, y)
  rod(fixed, m.satin, left + 24, JAW_X + LATHE.spindleFace - LATHE.jawFace, 88, y)
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) * Math.PI) / 4
    bolt(fixed, left + 24, y + 96 * Math.cos(a), 96 * Math.sin(a), 6, 'right')
  }
  // Work light under the ceiling.
  box(
    fixed,
    new T.MeshStandardMaterial({ color: 0xf8fbff, emissive: 0xdff0ff, emissiveIntensity: 0.75 }),
    620,
    10,
    36,
    middle - 120,
    CEILING - 8,
    180,
  )
  // Slant bed with the two linear guides of the Z axis.
  const bed = group(fixed, 0, y, 0)
  bed.rotation.x = TILT
  box(bed, cast, width - 30, 590, 130, middle, 245, WAY_Z - 85, 6)
  for (const at of [130, 480]) box(bed, m.chrome, width - 60, 24, 24, middle, at, WAY_Z - 10)
  // Sloping sheets lead chips and coolant to the conveyor.
  const rear = box(fixed, stainless, width, 8, 470, middle, 740, -390)
  rear.rotation.x = Math.PI / 6
  const front = box(fixed, stainless, width, 8, 120, middle, 646, 235)
  front.rotation.x = -0.5
  // Ways of the tailstock.
  box(fixed, cast, END_X - JAW_X - 60, 56, 190, (END_X + JAW_X + 60) / 2, y - 306, -20, 4)
  for (const z of [-90, 50])
    box(fixed, m.chrome, END_X - JAW_X - 70, 8, 26, (END_X + JAW_X + 70) / 2, y - 274, z)
  box(fixed, m.carbon, width, 10, 300, middle, PAN_Y - 45, 60)
  batch(fixed)

  // Chip conveyor belt with cleats, running to the outlet on the right.
  const belt = group(root)
  const plate = metal(0x7c868f, 0.75, 0.4)
  const pitch = 76
  for (let x = left + pitch; x < END_X - pitch; x += pitch) {
    box(belt, plate, pitch - 6, 4, 250, x, PAN_Y - 36, 60)
    box(belt, plate, 5, 18, 250, x, PAN_Y - 28, 60)
    cylinder(belt, m.gunmetal, 5, 264, x + pitch / 2, PAN_Y - 38, 60).rotation.x = Math.PI / 2
  }
  batch(belt)
  let way = 0
  belt.userData.advance = (amount: number) => {
    way = (((way + amount * 60) % pitch) + pitch) % pitch
    belt.position.x = way
  }
  return belt
}
