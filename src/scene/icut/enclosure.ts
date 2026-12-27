import * as T from 'three'
import type { FanucPanel } from '../../fanuc/panel'
import { batch, bolt, box, canvasMap, contact, cylinder, decal, group, m, metal, ring, tube } from '../parts'
import { warnings, specLabel } from '../labels'
import type { MachineState } from '../monitor'
import { DIAL_Y, icutKeys, icutMonitor, KEYS, panelPoint } from './monitor'

// Outside dimensions from the brochure: 1640 x 2027 mm, base 515 mm, top cover
// 2170 mm and signal lamp 2655 mm. Panel lines and colors are simplified.
const W = 820,
  FRONT = 655,
  BACK = -490,
  BASE = 515,
  TOP = 2170
const DOOR = { left: -270, right: 430, bottom: 700, top: 1985 }

function namePlate() {
  return canvasMap(768, 192, (c) => {
    c.fillStyle = '#23272b'
    c.fillRect(0, 0, 768, 192)
    c.fillStyle = '#f2f4f5'
    c.textBaseline = 'middle'
    c.font = 'bold 96px Arial, sans-serif'
    c.fillText('i-CUT 4000', 34, 88)
    c.fillStyle = '#e2692a'
    c.fillRect(38, 152, 200, 12)
    c.fillStyle = '#aab2b9'
    c.font = '30px Arial, sans-serif'
    c.fillText('SIMULATOR', 262, 160)
  })
}
function base(parent: T.Group) {
  const g = group(parent)
  box(g, m.cast, 1560, 360, 1520, 0, 330, -140, 10)
  box(g, m.dark, 2 * W, 46, 1590, 0, BASE - 22, -140, 5)
  box(g, m.dark, 1500, 120, 60, 0, 440, 626, 4)
  for (const x of [-520, 0, 520]) cylinder(g, m.black, 46, 8, x, 330, 621).rotation.x = Math.PI / 2
  for (const x of [-660, 660])
    for (const z of [-790, 510]) {
      box(g, m.cast, 190, 150, 190, x, 200, z, 6)
      cylinder(g, m.steel, 30, 70, x, 104, z)
      cylinder(g, m.red, 66, 52, x, 62, z, 72, 8)
      cylinder(g, m.gunmetal, 84, 34, x, 17, z, 92)
    }
  // Electrical cabinet behind the column.
  box(g, m.enamel, 940, 1120, 440, 0, 1440, -1150, 8)
  box(g, m.wall, 900, 1080, 8, 0, 1440, -1373, 3)
  box(g, m.gunmetal, 40, 170, 20, 380, 1470, -1382, 5)
  box(g, m.dark, 150, 420, 60, -220, 1690, -1386, 6)
  for (const x of [-340, 340]) box(g, m.cast, 70, 420, 70, x, 700, -1010, 4)
  batch(g)
}
function side(g: T.Group, sign: number) {
  const x = sign * (W - 12)
  const front = 397,
    back = -387,
    low = 860,
    high = 1945
  const depth = FRONT - BACK
  const middle = (FRONT + BACK) / 2
  box(g, m.enamel, 24, low - BASE, depth, x, (low + BASE) / 2, middle, 3)
  box(g, m.enamel, 24, TOP - high, depth, x, (TOP + high) / 2, middle, 3)
  box(g, m.enamel, 24, high - low, FRONT - front, x, (high + low) / 2, (FRONT + front) / 2, 3)
  box(g, m.enamel, 24, high - low, back - BACK, x, (high + low) / 2, (back + BACK) / 2, 3)
  box(g, m.glass, 6, high - low, front - back, x, (high + low) / 2, (front + back) / 2)
  for (const y of [low, high]) box(g, m.rubber, 30, 22, front - back + 22, x, y, (front + back) / 2, 4)
  for (const z of [front, back]) box(g, m.rubber, 30, high - low, 22, x, (high + low) / 2, z, 4)
  for (const z of [front - 40, back + 40])
    for (const y of [low - 46, high + 46]) bolt(g, sign * (W + 1), y, z, 6, 'right')
}
function shell(parent: T.Group) {
  const g = group(parent)
  side(g, 1)
  side(g, -1)
  const front = (w: number, h: number, x: number, y: number, mat: T.Material = m.enamel) =>
    box(g, mat, w, h, 30, x, y, FRONT - 15, 4)
  const { left, right, bottom, top } = DOOR
  front(left + W, TOP - BASE, (left - W) / 2, (TOP + BASE) / 2)
  front(W - right, TOP - BASE, (W + right) / 2, (TOP + BASE) / 2)
  front(right - left, TOP - top, (left + right) / 2, (TOP + top) / 2)
  front(right - left, bottom - BASE, (left + right) / 2, (bottom + BASE) / 2, m.dark)
  // Door rail and sill run across the left panel, where the door parks.
  const rail = right + W - 10
  box(g, m.dark, rail, 40, 44, (right - W) / 2, top + 26, FRONT + 20, 4)
  box(g, m.satin, rail, 10, 38, (right - W) / 2, top + 2, FRONT + 22, 2)
  box(g, m.dark, rail, 26, 44, (right - W) / 2, bottom - 20, FRONT + 20, 4)
  // Top cover, open around the spindle motor.
  box(g, m.enamel, 2 * W, 16, FRONT - 170, 0, TOP - 8, (FRONT + 170) / 2, 3)
  for (const sign of [-1, 1])
    box(g, m.enamel, W - 230, 16, 170 - BACK, (sign * (W + 230)) / 2, TOP - 8, (170 + BACK) / 2, 3)
  decal(g, namePlate(), 400, 100, -545, 2076, FRONT + 1)
  decal(g, warnings(2), 118, 78, -700, 1240, FRONT + 1)
  decal(g, specLabel(), 76, 114, -580, 1220, FRONT + 1)
  // Signal lamp mast.
  cylinder(g, m.gunmetal, 26, 14, 640, TOP + 7, 550)
  cylinder(g, m.satin, 10, 290, 640, TOP + 145, 550)
  batch(g)
}
function slidingDoor(parent: T.Group) {
  const g = group(parent)
  const { left, right, bottom, top } = DOOR
  const w = right - left + 10,
    h = top - bottom + 6
  const x = (left + right) / 2,
    y = (top + bottom) / 2,
    z = FRONT + 22
  const border = 74
  for (const sign of [-1, 1]) {
    box(g, m.dark, border, h, 34, x + (sign * (w - border)) / 2, y, z, 5)
    box(g, m.dark, w, border, 34, x, y + (sign * (h - border)) / 2, z, 5)
    box(g, m.rubber, 12, h - 2 * border, 38, x + sign * (w / 2 - border), y, z, 3)
    box(g, m.rubber, w - 2 * border, 12, 38, x, y + sign * (h / 2 - border), z, 3)
  }
  box(g, m.glass, w - 2 * border, h - 2 * border, 8, x, y, z)
  tube(g, m.chrome, 13, [
    [right - 34, 1180, z + 14],
    [right - 34, 1184, z + 60],
    [right - 34, 1230, z + 72],
    [right - 34, 1470, z + 72],
    [right - 34, 1516, z + 60],
    [right - 34, 1520, z + 14],
  ])
  batch(g)
  g.userData.action = 'door'
  return g
}
// Upright cabinet: screen and MDI keys, operator panel, then the handwheel.
function cabinet(parent: T.Group) {
  // The origin lies between the screen and the keys, so clicks can be told apart.
  const g = group(parent, 624, 1560, FRONT + 30)
  box(g, m.dark, 372, 1010, 58, 0, -105, 0, 6)
  box(g, m.carbon, 340, 128, 8, 0, 325, 30, 3)
  for (const x of [-56, 56]) box(g, m.satin, 2, 96, 2, x, 325, 35)
  box(g, m.black, 340, 246, 10, 0, 127, 30, 5)
  box(g, metal(0xf0c818, 0.1), 292, 7, 3, 0, 243, 36)
  box(g, m.carbon, 340, 62, 10, 0, -565, 31, 4)
  for (const x of [-176, 176]) for (const y of [385, 60, -300, -595]) bolt(g, x, y, 30, 5)
  const size = { w: 336, h: (336 * KEYS.height) / KEYS.width }
  decal(g, icutKeys(), size.w, size.h, 0, -4 - size.h / 2, 31)
  // Place on the cabinet of a point of the operator panel, given in percent.
  const spot = (px: number, py: number): [number, number] => {
    const { x, y } = panelPoint(px, py)
    return [(x / KEYS.width - 0.5) * size.w, -4 - (y / KEYS.height) * size.h]
  }
  const knob = ([x, y]: [number, number], r: number, mat: T.Material, h = 22) =>
    (cylinder(g, mat, r, h, x, y, 36 + h / 2).rotation.x = Math.PI / 2)
  const dials = [spot(15.9, DIAL_Y), spot(81.6, DIAL_Y)]
  for (const at of dials) knob(at, 19, m.gunmetal)
  for (const [px, color] of [
    [10.6, 0x12a94c],
    [22.7, 0xcf1b2d],
  ]) {
    knob(spot(px, 89.5), 17, m.satin, 10)
    knob(spot(px, 89.5), 12, metal(color, 0.1), 16)
  }
  const lock = spot(82.4, 88.6)
  knob(lock, 13, m.satin, 12)
  box(g, m.gunmetal, 4, 16, 16, lock[0], lock[1] - 3, 55)
  box(g, metal(0xf0ac18, 0.1), 9, 20, 4, lock[0], lock[1] - 20, 58)
  // Socket and coiled cable of the handle unit.
  knob([84, -565], 15, m.satin, 24)
  tube(g, m.black, 5, [
    [84, -565, 60],
    [84, -605, 95],
    [120, -645, 80],
    [194, -560, 60],
    [226, -470, 20],
    [226, -330, -20],
  ])
  const emergency = spot(17, 13.8)
  knob(emergency, 29, metal(0xf4a71c, 0.1), 8)
  batch(g)
  g.userData.action = 'panel'
  const stop = group(g, ...emergency)
  cylinder(stop, m.red, 24, 26, 0, 0, 54).rotation.x = Math.PI / 2
  ring(stop, m.red, 19, 5, 0, 0, 67)
  batch(stop)
  // The handle unit hangs on the side of the machine, beside the cabinet.
  const unit = group(g, W - 624 + 22, -235, -70)
  unit.rotation.y = Math.PI / 2
  box(unit, m.black, 112, 290, 44, 0, 0, 0, 18)
  box(unit, m.dark, 40, 34, 16, 0, 160, -8, 3)
  cylinder(unit, m.red, 19, 26, 0, 108, 34).rotation.x = Math.PI / 2
  for (const x of [-26, 26]) cylinder(unit, m.gunmetal, 13, 20, x, -104, 30).rotation.x = Math.PI / 2
  cylinder(unit, m.gunmetal, 48, 20, 0, 12, 30).rotation.x = Math.PI / 2
  batch(unit)
  const handle = group(unit, 0, 12)
  cylinder(handle, m.black, 8, 24, 30, 0, 50).rotation.x = Math.PI / 2
  ring(handle, m.satin, 40, 2, 0, 0, 40)
  const needles = dials.map((at) => {
    const needle = group(g, ...at)
    box(needle, m.ivory, 4, 17, 3, 0, 10, 59)
    return needle
  })
  const lcd = icutMonitor()
  decal(g, lcd.map, 292, 219, 0, 128, 36, false)
  const number = canvasMap(256, 96, () => {})
  const digits = (number.image as HTMLCanvasElement | undefined)?.getContext('2d')
  // Both are transparent, so the number needs to be painted after the panel.
  decal(g, number, 42, 18, ...spot(42, 10.4), 34, false).renderOrder = 1
  const lamp = new T.MeshStandardMaterial({ color: 0x4da778, emissive: 0x17ef80, emissiveIntensity: 0.9 })
  cylinder(parent, lamp, 24, 190, 640, 2552, 550)
  cylinder(parent, m.satin, 24, 8, 640, 2651, 550)
  let shown = ''
  return (state: MachineState) => {
    const s = state as unknown as FanucPanel
    const color = !s.powered
      ? 0
      : s.alarm || s.emergency
        ? 0xff2211
        : s.status === 'hold'
          ? 0xff981a
          : 0x00cb48
    lamp.emissive.setHex(color)
    lamp.color.setHex(s.powered ? color : 0x6b777a)
    stop.position.z = s.emergency ? -11 : 0
    handle.rotation.z = (-s.wheel * Math.PI) / 50
    // The spindle dial is on the left. 100 % is at the top of both.
    ;[s.spindleOverride, s.feedOverride].forEach((value, i) => {
      needles[i].rotation.z = -T.MathUtils.degToRad((value - 100) * 1.5)
    })
    lcd.update(state)
    const tool = s.powered ? String(s.modal.tool).padStart(3, '0') : ''
    if (tool !== shown && digits) {
      shown = tool
      digits.fillStyle = '#14080a'
      digits.fillRect(0, 0, 256, 96)
      digits.fillStyle = '#ff3545'
      digits.font = 'italic bold 88px monospace'
      digits.fillText(tool, 40, 78)
      number.needsUpdate = true
    }
  }
}

export function icutEnclosure(parent: T.Group) {
  const g = group(parent)
  base(g)
  shell(g)
  contact(g, 2500, 2700, 0, 4, -300, 0.34, 0.61)
  contact(g, 1880, 1960, 0, 5, -180, 0.62, 0.38)
  const door = slidingDoor(g)
  const update = cabinet(g)
  return {
    group: g,
    update(s: MachineState) {
      const t = s.door * s.door * (3 - 2 * s.door)
      door.position.x = -545 * t
      if (g.visible) update(s)
    },
  }
}
