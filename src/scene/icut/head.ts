import * as T from 'three'
import type { Controller } from '../../cnc/controller'
import { ICUT4000 } from '../../cnc/machine'
import { batch, bolt, box, cylinder, group, m, tube } from '../parts'
import { coolant, cutter, energyChain } from '../spindle'
import { turret, turretPose } from './turret'

const NOZZLES = [
  [-54, -56],
  [54, -56],
] as const

// BBT30 holder: 46 mm flange with a 38 mm gripper groove and a 7/24 taper.
function holder(g: T.Group) {
  cylinder(g, m.chrome, 8.8, 48.4, 0, 24.2, 0, 15.9, 40)
  cylinder(g, m.steel, 5.5, 12, 0, 54, 0, 5.5, 20)
  cylinder(g, m.steel, 7, 7, 0, 63, 0, 5.5, 20)
  cylinder(g, m.steel, 23, 9, 0, -5, 0, 23, 48)
  cylinder(g, m.gunmetal, 19, 7, 0, -13, 0, 19, 48)
  cylinder(g, m.chrome, 23, 6, 0, -19.5, 0, 23, 48)
  cylinder(g, m.gunmetal, 17, 20, 0, -32, 0, 14, 40)
  cylinder(g, m.steel, 15.5, 19, 0, -51.5, 0, 15.5, 6)
  cylinder(g, m.steel, 14, 4, 0, -63, 0, 11, 40)
  batch(g)
}

function body(parent: T.Group) {
  const g = group(parent)
  // Slim nose so that it passes between the pockets of the turret.
  cylinder(g, m.steel, 44, 26, 0, 14, 0, 33, 48)
  cylinder(g, m.gunmetal, 52, 14, 0, 34, 0, 46, 48)
  cylinder(g, m.black, 54, 120, 0, 101, 0, 54, 48)
  cylinder(g, m.satin, 55, 5, 0, 60, 0, 55, 48)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2
    cylinder(g, m.black, 3.5, 3, 48 * Math.cos(a), 28, 48 * Math.sin(a), 3.5, 6)
  }
  box(g, m.black, 176, 66, 200, 0, 184, -28, 9)
  box(g, m.dark, 226, 280, 470, 0, 356, -157, 9)
  box(g, m.carbon, 230, 16, 474, 0, 500, -157, 4)
  // Direct drive motor and its cover.
  box(g, m.base, 188, 500, 196, 0, 760, -20, 8)
  box(g, m.dark, 200, 26, 208, 0, 522, -20, 3)
  box(g, m.dark, 204, 420, 210, 0, 740, -238, 6)
  box(g, m.carbon, 196, 14, 204, 0, 1015, -20, 5)
  cylinder(g, m.red, 28, 34, -46, 1038, -40, 30, 24)
  cylinder(g, m.gunmetal, 20, 26, 44, 1034, -44, 24, 24)
  for (const x of [-94, 94]) for (const y of [600, 760, 920]) bolt(g, x * 0.86, y, 79, 5)
  for (const sign of [-1, 1]) {
    // Ball-guide blocks on the column rails.
    for (const y of [170, 470]) box(g, m.steel, 54, 96, 52, sign * 128, y, -418, 4)
    for (let i = 0; i < 4; i++) bolt(g, sign * 114, 260 + 62 * i, -20, 5, sign > 0 ? 'right' : 'front')
  }
  for (const [x, z] of NOZZLES) {
    tube(g, m.gunmetal, 6, [
      [x * 1.25, 156, z * 1.25],
      [x * 1.34, 70, z * 1.34],
      [x * 1.28, 4, z * 1.28],
      [x, -46, z],
    ])
    cylinder(g, m.brass, 9, 16, x * 1.25, 146, z * 1.25, 9, 6)
  }
  batch(g)
}

export function icutSpindle(parent: T.Group) {
  const station = ICUT4000.tableHeight + ICUT4000.maxNose
  const moving = group(parent)
  body(moving)
  const shaft = group(moving)
  const chain = energyChain(moving)
  chain.scale.set(0.62, 0.7, 0.8)
  chain.position.set(62, 960, -300)
  const magazine = turret(parent, station)
  const updateWater = coolant(moving, NOZZLES)
  const template = new T.Group()
  holder(template)
  const tools = magazine.pockets.map((pocket, i) => {
    const tool = group(pocket)
    tool.add(template.clone())
    cutter(tool, ICUT4000.tools[i])
    return tool
  })
  let mounted = 0,
    lastPocket = 1,
    spin = 0
  return {
    moving,
    magazine,
    shaft,
    tools,
    update(s: Controller, dt: number) {
      const f = s.toolChange
      if (s.modal.tool) lastPocket = s.modal.tool
      const pose = turretPose(s.modal.tool, s.segment?.tool ?? s.modal.tool, f, lastPocket)
      magazine.update(f ? pose : { ...pose, swing: 0 })
      moving.position.y = station + s.machine.z + pose.lift
      if (mounted !== pose.attached) {
        if (mounted) magazine.pockets[mounted - 1].add(tools[mounted - 1])
        mounted = pose.attached
        if (mounted) shaft.add(tools[mounted - 1])
        spin = 0
      }
      if (s.modal.spindle) {
        spin -= s.modal.spindle * dt * Math.min(38, (s.rpm * Math.PI) / 30)
        spin = Math.atan2(Math.sin(spin), Math.cos(spin))
      }
      shaft.rotation.y = spin * (1 - T.MathUtils.smoothstep(f, 0, 0.14))
      updateWater(s, dt)
    },
  }
}
