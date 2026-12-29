import * as T from 'three'
import {
  batch,
  bolt,
  box,
  canvasMap,
  contact,
  cylinder,
  decal,
  group,
  m,
  mesh,
  metal,
  profile,
  ring,
  tube,
} from '../parts'
import { latheSpecLabel, machinePlate, warnings } from '../labels'
import { cabinetKeys, cabinetMonitor, type MachineState } from '../monitor'
import { FRONT_Z, OPENING, OPENING_X } from './layout'

function windowFilm(g: T.Group, x: number, y: number, z: number, w: number, h: number) {
  const map = canvasMap(512, 512, (c) => {
    const edge = c.createRadialGradient(256, 256, 130, 256, 256, 340)
    edge.addColorStop(0, '#22476200')
    edge.addColorStop(1, '#06152175')
    c.fillStyle = edge
    c.fillRect(0, 0, 512, 512)
    const shine = c.createLinearGradient(0, 0, 512, 280)
    ;[
      [0, '#c8e2ef26'],
      [0.2, '#e4f6ff28'],
      [0.22, '#e5f6ff06'],
      [0.58, '#e9faff12'],
      [0.64, '#e9faff28'],
      [0.7, '#e9faff00'],
      [1, '#e9faff0c'],
    ].forEach(([a, b]) => shine.addColorStop(Number(a), String(b)))
    c.fillStyle = shine
    c.fillRect(0, 0, 512, 512)
    c.strokeStyle = 'rgba(18, 28, 38, 0.11)'
    c.lineWidth = 1
    for (let i = 0; i < 512; i += 24) {
      c.beginPath()
      c.moveTo(i, 0)
      c.lineTo(i, 512)
      c.stroke()
      c.beginPath()
      c.moveTo(0, i)
      c.lineTo(512, i)
      c.stroke()
    }
  })
  decal(g, map, w, h, x, y, z, false)
}

// A box between two corners. X is measured from the left edge of the door
// opening, as on the drawing, Y from the floor and Z from the spindle.
type Span = [from: number, to: number]
function span(g: T.Group, material: T.Material, x: Span, y: Span, z: Span, bevel = 0) {
  return box(
    g,
    material,
    x[1] - x[0],
    y[1] - y[0],
    z[1] - z[0],
    OPENING_X + (x[0] + x[1]) / 2,
    (y[0] + y[1]) / 2,
    (z[0] + z[1]) / 2,
    bevel,
  )
}
const top = OPENING.sill + OPENING.height
// Depths behind the front, from page 3: the front part of the housing ends
// 465 mm, the main body 1043 mm and the cabinets 1266 mm behind it.
const MIDDLE = FRONT_Z - 465,
  BACK = FRONT_Z - 1043,
  CABINET = FRONT_Z - 1266

function base(parent: T.Group) {
  const g = group(parent)
  // Coolant tank and base below the ledge, on four leveling pads.
  span(g, m.base, [-796, 1294], [119, 580], [BACK + 20, FRONT_Z - 6], 5)
  span(g, m.dark, [-796, 1294], [580, 679], [BACK + 20, FRONT_Z], 4)
  for (const x of [-770, 190, 1130]) for (const y of [600]) bolt(g, OPENING_X + x, y, FRONT_Z + 1, 6)
  for (const x of [-294, 974])
    for (const z of [FRONT_Z - 70, BACK + 110]) {
      const at = OPENING_X + x
      span(g, m.gunmetal, [x - 92, x + 92], [76, 118], [z - 60, z + 72], 3)
      for (const side of [-78, 78])
        span(g, m.gunmetal, [x + side - 12, x + side + 12], [76, 234], [z - 60, z + 72], 2)
      cylinder(g, m.gunmetal, 24, 44, at, 24, z, 62)
      cylinder(g, m.steel, 14, 150, at, 105, z)
      cylinder(g, m.satin, 22, 16, at, 150, z, 22, 6)
    }
  // Opening with the coolant gauge at the lower left.
  span(g, m.black, [-650, -517], [335, 480], [FRONT_Z - 12, FRONT_Z - 4])
  span(g, m.satin, [-450, -424], [395, 421], [FRONT_Z - 8, FRONT_Z + 8], 3)
  cylinder(g, m.chrome, 16, 12, OPENING_X - 437, 408, FRONT_Z + 4).rotation.x = Math.PI / 2
  // Lower left motor cover.
  span(g, m.wall, [-1013, -796], [386, 737], [BACK + 200, MIDDLE + 60], 5)
  batch(g)
}

function shell(parent: T.Group) {
  const g = group(parent)
  const front: Span = [FRONT_Z - 40, FRONT_Z]
  // Headstock side. Behind the front sheet the door slides to the left.
  span(g, m.enamel, [-797, -40], [679, 1624], [MIDDLE, FRONT_Z - 44], 5)
  span(g, m.enamel, [-797, -648], [679, 1624], [FRONT_Z - 46, FRONT_Z], 4)
  // Sill, head and right pillar around the opening of 592 x 915 mm.
  span(g, m.enamel, [-40, 593], [660, OPENING.sill], [FRONT_Z - 120, FRONT_Z - 20])
  span(g, m.enamel, [-648, 593], [top, 1643], [FRONT_Z - 60, FRONT_Z - 26], 2)
  span(g, m.satin, [-648, 593], [1628, 1650], [FRONT_Z - 40, FRONT_Z + 22], 2)
  for (const x of [-480, -260, -40, 330]) bolt(g, OPENING_X + x, 1639, FRONT_Z + 23, 5)
  profile(
    g,
    m.enamel,
    [
      [593, 679],
      [1294, 679],
      [1367, 789],
      [1367, 1643],
      [593, 1643],
    ].map(([x, y]) => [OPENING_X + x, y]),
    front[1] - front[0],
    0,
    0,
    (front[0] + front[1]) / 2,
  )
  span(g, m.enamel, [1255, 1367], [789, 1643], [MIDDLE, front[0]], 3)
  span(g, m.enamel, [-797, 1367], [1600, 1643], [MIDDLE, FRONT_Z - 40], 3)
  // Main body behind it with the higher roof.
  span(g, m.enamel, [-749, 690], [1643, 1786], [BACK, MIDDLE], 6)
  span(g, m.wall, [-749, 1255], [679, 1643], [BACK, BACK + 60], 3)
  span(g, m.enamel, [-797, -330], [679, 1643], [BACK, MIDDLE], 4)
  span(g, m.enamel, [1255, 1506], [694, 1724], [BACK, MIDDLE - 57], 6)
  span(g, m.enamel, [690, 1506], [1643, 1724], [BACK, MIDDLE - 57], 6)
  span(g, m.wall, [-235, 36], [1786, 1842], [BACK + 80, BACK + 300], 4)
  // Left end cover of the spindle drive with its sloping bottom.
  profile(
    g,
    m.enamel,
    [
      [-1094, 769],
      [-797, 661],
      [-797, 1589],
      [-1094, 1589],
    ].map(([x, y]) => [OPENING_X + x, y]),
    333,
    0,
    0,
    FRONT_Z - 139 - 167,
  )
  for (let i = 0; i < 14; i++)
    span(g, m.dark, [-1097, -1093], [980 + i * 18, 988 + i * 18], [FRONT_Z - 400, FRONT_Z - 210])
  // Control cabinet and transformer at the back.
  span(g, m.wall, [-796, 136], [560, 1727], [CABINET, BACK], 6)
  span(g, m.wall, [136, 1113], [900, 1700], [FRONT_Z - 1320, BACK], 6)
  span(g, m.dark, [-300, -210], [1180, 1420], [CABINET - 14, CABINET], 4)
  span(g, m.red, [-268, -242], [1270, 1350], [CABINET - 40, CABINET - 12], 4)

  decal(g, machinePlate('ST-10'), 210, 118, OPENING_X - 722 + 0, 1500, FRONT_Z + 1).scale.setScalar(0.62)
  decal(g, latheSpecLabel(), 84, 126, OPENING_X - 722, 1330, FRONT_Z + 1)
  decal(g, warnings(2), 124, 99, OPENING_X - 722, 1190, FRONT_Z + 1)
  batch(g)
}

// Belt conveyor that lifts the chips out to the right.
function conveyor(parent: T.Group) {
  const g = group(parent)
  const z = FRONT_Z - 305
  const path = (points: [number, number][]) => points.map(([x, y]): [number, number] => [OPENING_X + x, y])
  profile(
    g,
    m.wall,
    path([
      [1294, 300],
      [1500, 297],
      [1569, 330],
      [1534, 383],
      [1951, 1162],
      [2180, 1235],
      [2344, 1400],
      [2270, 1583],
      [2100, 1583],
      [1910, 1449],
      [1404, 505],
      [1360, 580],
      [1294, 580],
    ]),
    290,
    0,
    0,
    z,
    3,
  )
  span(g, m.dark, [2083, 2344], [1064, 1293], [z - 130, z + 130], 4)
  const motor = group(g, OPENING_X + 2130, 1440, z + 160)
  motor.rotation.z = 0.5
  box(motor, m.gunmetal, 250, 90, 40, 0, 0, 0, 6)
  cylinder(motor, m.satin, 34, 60, 90, 0, 40).rotation.x = Math.PI / 2
  batch(g)
}

// Sliding door, 646 mm wide. Its X is 0 at the left edge of the closed door.
function makeDoor(parent: T.Group) {
  const d = group(parent)
  d.name = 'door'
  const dark = metal(0x33383e, 0.36, 0.38)
  const z: Span = [FRONT_Z - 22, FRONT_Z + 14]
  const sheet = (x: Span, y: Span) =>
    box(
      d,
      dark,
      x[1] - x[0],
      y[1] - y[0],
      z[1] - z[0],
      (x[0] + x[1]) / 2,
      (y[0] + y[1]) / 2,
      (z[0] + z[1]) / 2,
    )
  // The sheet leaves the window of 235 x 343 mm open.
  const win = { x: [240, 475] as Span, y: [1144, 1487] as Span }
  sheet([0, win.x[0]], [682, 1626])
  sheet([win.x[1], 646], [682, 1626])
  sheet(win.x, [682, win.y[0]])
  sheet(win.x, [win.y[1], 1626])
  const mx = (win.x[0] + win.x[1]) / 2,
    my = (win.y[0] + win.y[1]) / 2
  box(d, m.glass, 235, 343, 10, mx, my, FRONT_Z, 4)
  windowFilm(d, mx, my, FRONT_Z + 7, 235, 343)
  for (const x of win.x) box(d, m.rubber, 9, 352, 42, x, my, FRONT_Z - 4, 2)
  for (const y of win.y) box(d, m.rubber, 244, 9, 42, mx, y, FRONT_Z - 4, 2)
  // Hollow bulge below the window, 205 mm deep.
  const bulge = new T.Shape(
    [
      [0, 694],
      [191, 694],
      [191, 933],
      [0, 1055],
    ].map(([depth, y]) => new T.Vector2(depth, y)),
  )
  const hood = mesh(
    d,
    dark,
    new T.ExtrudeGeometry(bulge, { depth: 347, bevelEnabled: false }),
    90,
    0,
    FRONT_Z + 14,
  )
  hood.rotation.y = -Math.PI / 2
  hood.position.x = 90 + 347
  // Handle bar.
  for (const y of [1050, 1187]) cylinder(d, m.chrome, 9, 44, 557, y, FRONT_Z + 34).rotation.x = Math.PI / 2
  cylinder(d, m.chrome, 15, 187, 557, 1118, FRONT_Z + 58)
  batch(d)
  d.userData.action = 'door'
  return d
}
const DOOR_WIDTH = 646

// Foot switch with two treadles: the left one works the chuck, the right one
// the tailstock quill. Its place on the floor and its shape are assumptions.
function footPedal(parent: T.Group) {
  const pedal = group(parent, OPENING_X + 200, 0, 800)
  const yellow = metal(0xf0b400, 0.18, 0.36)
  const shell = group(pedal)
  box(shell, m.carbon, 260, 20, 230, 0, 10, 0, 4)
  box(shell, yellow, 256, 12, 170, 0, 132, -26, 4)
  for (const x of [-123, 0, 123]) box(shell, yellow, 10, 118, 190, x, 74, -16, 3)
  box(shell, yellow, 256, 118, 10, 0, 74, -108, 3)
  tube(shell, m.rubber, 8, [
    [0, 24, -110],
    [0, 12, -200],
    [30, 12, -330],
    [30, 60, -480],
  ])
  batch(shell)
  for (const [i, action] of ['chuck', 'tailstock'].entries()) {
    const treadle = box(pedal, m.rubber, 96, 14, 140, i ? 61 : -61, 44, 10, 3)
    treadle.rotation.x = 0.18
    treadle.userData.action = action
  }
}

function st10ControlConsole(parent: T.Group) {
  // Control pendant in front of the right pillar: 478 x 528 mm on the drawing.
  const g = group(parent, OPENING_X + 929, 1379, 400)
  box(g, m.wall, 478, 528, 86, 0, 0, -43, 8)
  box(g, m.satin, 470, 520, 10, 0, 0, -2, 5)
  box(g, m.dark, 90, 60, 60, -190, -292, -50, 4)
  box(g, m.dark, 120, 420, 40, 120, 0, -90, 6)
  box(g, m.black, 313, 237, 8, 53, 115, 2, 6)

  for (const x of [-228, 228]) for (const y of [-252, 252]) bolt(g, x, y, 4)
  decal(g, machinePlate('CNC'), 82, 47, -162, 215, 5)

  const button = (x: number, y: number, r: number, mat: T.Material) => {
    cylinder(g, m.chrome, r + 5, 11, x, y, 9).rotation.x = Math.PI / 2
    cylinder(g, mat, r, 14, x, y, 15).rotation.x = Math.PI / 2
  }
  const green = metal(0x169757, 0.3, 0.28)
  for (const y of [113, -211]) {
    button(-188, y, 13, green)
    button(-131, y, 13, m.red)
  }
  // Yellow E-stop collar & MPG bezel
  cylinder(g, metal(0xffc824, 0.1), 32, 15, -161, 30, 13).rotation.x = Math.PI / 2
  button(-161, -93, 38, m.satin)
  ring(g, m.gunmetal, 32, 3, -161, -93, 23)
  decal(g, cabinetKeys(true), 307, 199, 56, -132, 5)

  // Status lamp
  for (let i = 0; i < 3; i++) cylinder(g, m.gunmetal, 26, 13, 165, 254 + i * 13, -78)
  const beacon = new T.MeshStandardMaterial({ color: 0x4da778, emissive: 0x17ef80, emissiveIntensity: 0.85 })
  cylinder(g, beacon, 26, 64, 165, 316, -78)
  cylinder(g, m.satin, 26, 8, 165, 351, -78)

  batch(g)
  g.userData.action = 'panel'

  // Animated E-stop mushroom
  const stop = group(g, -161, 30)
  cylinder(stop, m.red, 24, 36, 0, 0, 35).rotation.x = Math.PI / 2
  ring(stop, m.red, 20, 4, 0, 0, 53)
  batch(stop)

  // Animated MPG handwheel crank
  const handle = group(g, -161, -93)
  cylinder(handle, m.chrome, 6, 31, -18, -18, 39).rotation.x = Math.PI / 2

  // Live updating LCD canvas monitor
  const lcd = cabinetMonitor()
  decal(g, lcd.map, 297, 214, 53, 115, 8, false)

  return (s: MachineState) => {
    const color = !s.powered
      ? 0x000000
      : s.alarm || s.emergency
        ? 0xff2211
        : s.status === 'hold'
          ? 0xff981a
          : 0x00cb48
    beacon.emissive.setHex(color)
    beacon.color.setHex(s.powered ? color : 0x6b777a)
    stop.position.z = s.emergency ? -12 : 0
    handle.rotation.z = (-s.wheel * Math.PI) / 50
    lcd.update(s)
  }
}

export function st10Enclosure(parent: T.Group) {
  const g = group(parent)
  base(g)
  shell(g)
  conveyor(g)
  footPedal(g)
  contact(g, 3000, 1700, OPENING_X + 200, 4, -180, 0.34, 0.58)
  contact(g, 2300, 1300, OPENING_X + 250, 5, -210, 0.64, 0.38)
  contact(g, 420, 380, OPENING_X + 200, 5, 800, 0.45, 0.42)
  const door = makeDoor(g)
  const updateConsole = st10ControlConsole(g)

  return {
    group: g,
    update(s: MachineState) {
      const t = s.door * s.door * (3 - 2 * s.door)
      // Open, the door stands to the left of the opening.
      door.position.x = OPENING_X + OPENING.width - DOOR_WIDTH - t * OPENING.width
      if (g.visible) updateConsole(s)
    },
  }
}
