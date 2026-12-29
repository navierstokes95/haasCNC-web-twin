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
  metal,
  profile,
  ring,
  tube,
  type XYZ,
} from '../parts'
import { latheSpecLabel, machinePlate, warnings } from '../labels'
import { cabinetKeys, cabinetMonitor, type MachineState } from '../monitor'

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
    // Internal safety mesh grid faint pattern typical of CNC lathe doors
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

function haasLatheBanner() {
  return canvasMap(640, 180, (c) => {
    c.clearRect(0, 0, 640, 180)
    // Bold Haas NGC ST-10 model typography + red speed slash
    c.fillStyle = '#c8102e'
    c.beginPath()
    c.moveTo(16, 138)
    c.lineTo(596, 138)
    c.lineTo(582, 156)
    c.lineTo(16, 156)
    c.closePath()
    c.fill()

    c.fillStyle = '#18202a'
    c.font = '900 84px Arial, system-ui, sans-serif'
    c.fillText('ST-10', 22, 112)

    c.fillStyle = '#525e6c'
    c.font = '700 26px Arial, system-ui, sans-serif'
    c.fillText('CNC TURNING CENTER', 278, 108)
  })
}

function st10PlinthAndRear(parent: T.Group) {
  const g = group(parent)
  // Heavy beveled cast-iron & steel base plinth
  profile(
    g,
    m.base,
    [
      [-1020, 520],
      [980, 520],
      [980, 210],
      [920, 108],
      [-960, 108],
      [-1020, 210],
    ],
    1260,
    0,
    0,
    -20,
    4,
  )
  box(g, m.carbon, 1890, 62, 1140, -20, 100, -20, 6)
  box(g, m.rubber, 2004, 5, 1264, -20, 522, -20)

  // 4 Heavy leveling feet (note cylinder signature: parent, mat, r, h, x, y, z, bottom, n)
  for (const x of [-860, 820]) {
    for (const z of [-490, 450]) {
      cylinder(g, m.rubber, 68, 14, x, 7, z)
      cylinder(g, m.gunmetal, 34, 56, x, 42, z, 66)
      cylinder(g, m.steel, 22, 72, x, 84, z)
      cylinder(g, m.gunmetal, 36, 18, x, 64, z, 36, 6)
    }
  }

  // Front rollout coolant tank drawer with level sight glass
  box(g, m.dark, 1140, 250, 130, -40, 225, 635, 6)
  box(g, m.base, 1100, 210, 16, -40, 225, 704, 4)
  for (const dx of [-380, 380]) {
    tube(g, m.chrome, 7, [
      [-40 + dx - 55, 250, 710],
      [-40 + dx - 50, 250, 738],
      [-40 + dx + 50, 250, 738],
      [-40 + dx + 55, 250, 710],
    ])
  }
  // Coolant sight glass gauge
  box(g, m.satin, 32, 136, 14, 430, 225, 712, 3)
  box(g, metal(0x36b368, 0.2, 0.25), 14, 96, 16, 430, 212, 714)

  // Left-side angled chip auger discharge barrel & chute
  const chute = group(g, -1110, 560, 120)
  chute.rotation.z = 0.36
  cylinder(chute, m.dark, 82, 420, 0, 0, 0)
  cylinder(chute, m.satin, 90, 28, 195, 0, 0)
  // Downward chip discharge hood
  const hood = group(g, -1275, 615, 120)
  cylinder(hood, m.carbon, 76, 150, 0, -55, 0, 86)

  // Rear electrical cabinet & hydraulic chuck/tailstock pressure manifold
  box(g, m.enamel, 1420, 1280, 210, -60, 1180, -755, 10)
  box(g, m.wall, 1380, 1230, 16, -60, 1180, -864, 4)
  // Main power rotary disconnect switch
  box(g, m.dark, 120, 340, 32, 480, 1280, -882, 6)
  box(g, m.red, 44, 110, 36, 480, 1280, -908, 4)
  // Cooling louvers
  for (let i = 0; i < 14; i++) {
    box(g, m.dark, 280, 6, 4, -360, 1360 + i * 14, -873)
  }
  // Dual hydraulic pressure gauges (chuck & tailstock pressure) on left side panel
  for (const dz of [-120, -30]) {
    cylinder(g, m.chrome, 28, 16, -1032, 1240, dz).rotation.z = Math.PI / 2
    cylinder(g, m.ivory, 23, 18, -1034, 1240, dz).rotation.z = Math.PI / 2
  }

  batch(g)
}

function st10Shell(parent: T.Group) {
  const g = group(parent)

  // Back & roof enclosure
  box(g, m.enamel, 2000, 1420, 90, -20, 1230, -605, 6)
  box(g, m.enamel, 2000, 110, 1220, -20, 1935, -20, 8)
  // Dark charcoal NGC upper crown fascia & red Haas accent stripe
  box(g, m.dark, 2008, 96, 90, -20, 1865, 565, 5)
  box(g, m.red, 2012, 22, 96, -20, 1812, 567, 2)

  // Left Headstock Cabinet (characteristic NGC angled/chamfered front housing)
  box(g, m.enamel, 620, 1286, 1220, -710, 1165, -20, 8)
  // Front proud headstock shroud with dark lower trim
  box(g, m.enamel, 616, 940, 110, -710, 1335, 605, 8)
  box(g, m.dark, 616, 346, 96, -710, 695, 598, 6)
  box(g, m.satin, 620, 22, 118, -710, 868, 606, 3)

  // Left side spindle drive motor cooling vents & windowless access panel
  for (let i = 0; i < 12; i++) {
    box(g, m.dark, 4, 8, 340, -1022, 980 + i * 18, -60)
  }
  for (const z of [-420, 380]) {
    for (const y of [680, 1150, 1680]) bolt(g, -1021, y, z, 5.5, 'right')
  }

  // Right Tailstock End Pillar
  box(g, m.enamel, 340, 1286, 1220, 810, 1165, -20, 8)
  box(g, m.dark, 340, 346, 96, 810, 695, 598, 6)

  // Lower sloped front apron below the rolling operator door
  box(g, m.dark, 1040, 290, 96, 60, 668, 598, 5)
  box(g, m.satin, 1046, 32, 136, 60, 822, 612, 3)
  // Upper door track header beam
  box(g, m.carbon, 1050, 74, 112, 60, 1774, 604, 4)
  box(g, m.satin, 1054, 14, 138, 60, 1734, 614, 2)

  // Red Haas NGC corner bumper accents flanking the door header
  for (const x of [-420, 610]) {
    box(g, m.red, 68, 84, 34, x, 1776, 650, 5)
    for (const dx of [-14, 14]) bolt(g, x + dx, 1768, 668, 4.5)
  }

  // Front fascia bolts
  for (const x of [-975, -445, 675, 945]) {
    for (const y of [940, 1280, 1640]) bolt(g, x, y, 661, 5.5)
  }

  // Tool & jaw storage shelf mounted on left headstock front
  const shelf = group(g, -715, 890, 710)
  box(shelf, m.satin, 510, 20, 180, 0, 0, 0, 4)
  box(shelf, m.enamel, 506, 22, 10, 0, 16, 85, 2)
  // Spare boring bar / collet sleeves on shelf
  for (let i = 0; i < 4; i++) {
    const sx = -180 + i * 115
    cylinder(shelf, m.gunmetal, 20, 28, sx, 24, -15)
    cylinder(shelf, m.chrome, 14, 18, sx, 44, -15)
  }

  // Coiled red shop-air blow gun hanging on right pillar
  const airCoil: XYZ[] = []
  for (let j = 0; j < 90; j++) {
    airCoil.push([885 + Math.cos(j * 0.7) * 14, 1060 - j * 4.2, 658 + Math.sin(j * 0.7) * 14])
  }
  tube(g, m.red, 4.5, airCoil, 120)
  cylinder(g, m.chrome, 8, 95, 885, 1095, 662)

  // Badges, nameplate, 2-axis spec label, and OSHA warning decals on headstock front
  decal(g, haasLatheBanner(), 480, 135, -705, 1610, 662)
  decal(g, machinePlate('ST-10'), 210, 118, -845, 1390, 662)
  decal(g, latheSpecLabel(), 126, 189, -540, 1275, 662)
  decal(g, warnings(2), 186, 148, -845, 1215, 662)

  batch(g)
}

function makeLatheDoor(parent: T.Group) {
  // Single wide rolling operator door centered over the cutting zone (x = 70)
  const d = group(parent, 70, 0, 0)
  // Laminated safety window + reflection/mesh film
  box(d, m.glass, 780, 740, 12, 0, 1278, 636, 4)
  windowFilm(d, 0, 1278, 643, 766, 724)

  // Heavy dark door frame stiles & rails
  box(d, m.dark, 940, 86, 48, 0, 1686, 632, 6)
  box(d, m.carbon, 940, 92, 52, 0, 872, 634, 6)
  box(d, m.dark, 88, 906, 48, -426, 1279, 634, 5)
  box(d, m.dark, 82, 906, 48, 429, 1279, 634, 5)

  // Rubber window gasket trim
  for (const y of [916, 1640]) box(d, m.rubber, 784, 12, 24, 0, y, 638, 2)
  for (const x of [-384, 384]) box(d, m.rubber, 12, 730, 22, x, 1278, 638, 2)

  // Vertical ergonomic chrome grab handle on left stile
  const hx = -418
  for (const y of [1040, 1420]) {
    cylinder(d, m.carbon, 26, 18, hx, y, 664).rotation.x = Math.PI / 2
    cylinder(d, m.chrome, 22, 12, hx, y, 675).rotation.x = Math.PI / 2
  }
  tube(d, m.chrome, 15, [
    [hx, 1040, 672],
    [hx, 1040, 722],
    [hx, 1068, 744],
    [hx, 1392, 744],
    [hx, 1420, 722],
    [hx, 1420, 672],
  ])

  for (const x of [-430, 430]) for (const y of [868, 1692]) bolt(d, x, y, 660, 5.5)

  batch(d)
  d.userData.action = 'door'
  return d
}

function makeChuckFootPedal(parent: T.Group) {
  // Authentic Haas dual-shroud yellow safety hydraulic chuck foot switch on floor
  const pedal = group(parent, -40, 0, 910)
  const safetyYellow = metal(0xf0b400, 0.18, 0.36)
  // Heavy cast base plate
  box(pedal, m.carbon, 220, 22, 240, 0, 11, 0, 4)
  // Yellow protective toe shroud (top & side walls)
  box(pedal, safetyYellow, 210, 14, 210, 0, 134, -10, 4)
  box(pedal, safetyYellow, 14, 120, 210, -98, 74, -10, 3)
  box(pedal, safetyYellow, 14, 120, 210, 98, 74, -10, 3)
  box(pedal, safetyYellow, 210, 120, 14, 0, 74, -110, 3)
  // Center divider
  box(pedal, safetyYellow, 10, 112, 190, 0, 72, -12, 2)
  // Ribbed black foot treadle inside shroud
  const treadle = box(pedal, m.rubber, 74, 14, 145, -48, 42, 12, 3)
  treadle.rotation.x = 0.18
  const treadle2 = box(pedal, m.rubber, 74, 14, 145, 48, 42, 12, 3)
  treadle2.rotation.x = 0.18
  // Armored cable back to machine plinth
  tube(pedal, m.rubber, 8, [
    [0, 18, -118],
    [0, 12, -180],
    [-20, 12, -260],
  ])
  batch(pedal)
  pedal.userData.action = 'chuck'
  return pedal
}

function st10ControlConsole(parent: T.Group) {
  // Swiveling Haas NGC Control Console mounted on right front corner (matching VF-2 realism)
  const g = group(parent, 930, 1370, 860)
  g.rotation.y = -0.22

  // Swivel arm & rear cabinet housing
  box(g, m.dark, 180, 68, 280, -110, 290, -230, 8)
  box(g, m.wall, 456, 616, 204, 0, -48, -141, 8)
  box(g, m.satin, 456, 492, 44, 0, 0, -20, 6)
  box(g, m.gunmetal, 464, 499, 17, 0, 0, -49, 6)
  box(g, m.satin, 456, 115, 208, 0, -304, -108, 4)
  box(g, m.black, 302, 223, 16, 54, 107, 7, 6)

  for (const x of [-217, 217]) for (const y of [-230, -137, 97, 232]) bolt(g, x, y, 4)
  decal(g, machinePlate('CNC'), 82, 47, -162, 195, 5)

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
  decal(g, cabinetKeys(), 307, 199, 56, -132, 5)

  // Roof status beacon stack light
  for (let i = 0; i < 3; i++) cylinder(g, m.gunmetal, 26, 13, 165, 254 + i * 13, -78)
  const beacon = new T.MeshStandardMaterial({ color: 0x4da778, emissive: 0x17ef80, emissiveIntensity: 0.85 })
  cylinder(g, beacon, 26, 64, 165, 316, -78)
  cylinder(g, m.satin, 26, 8, 165, 351, -78)

  // Coiled handwheel/remote cord
  const cord: XYZ[] = []
  for (let j = 0; j < 110; j++) cord.push([-246 + Math.cos(j) * 7, 68 - j * 3, -10 + Math.sin(j) * 7])
  tube(g, m.rubber, 3, cord, 150)
  box(g, m.dark, 34, 142, 52, -244, 148, -38, 10)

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
  decal(g, lcd.map, 284, 207, 54, 107, 16, false)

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
  st10PlinthAndRear(g)
  st10Shell(g)
  makeChuckFootPedal(g)

  // Soft floor ambient occlusion contact shadows
  contact(g, 2850, 2100, -40, 4, 20, 0.34, 0.58)
  contact(g, 2240, 1520, -20, 5, 10, 0.64, 0.38)
  contact(g, 420, 420, -40, 5, 910, 0.45, 0.42)

  const door = makeLatheDoor(g)
  const updateConsole = st10ControlConsole(g)

  return {
    group: g,
    update(s: MachineState) {
      const t = s.door * s.door * (3 - 2 * s.door)
      // Door slides smoothly to the right over the right pillar
      door.position.x = 70 + 620 * t
      if (g.visible) updateConsole(s)
    },
  }
}
