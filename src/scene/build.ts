import type { Group, Mesh, Object3D } from 'three'
import type { Controller } from '../cnc/controller'
import type { MachineSpec } from '../cnc/machine'
import type { Stock } from '../cnc/stock'
import type { LatheStock } from '../cnc/latheStock'
import { enclosure } from './enclosure'
import { icutEnclosure } from './icut/enclosure'
import { icutSpindle } from './icut/head'
import { icutInterior, icutTable } from './icut/table'
import { st10Enclosure } from './st10/enclosure'
import { st10Interior } from './st10/interior'
import { st10Chuck } from './st10/chuck'
import { st10Turret } from './st10/turret'
import type { MachineState } from './monitor'
import { spindle } from './spindle'
import { interior, table } from './table'

// Framing of a view: direction, target and the size that must stay visible.
export interface Framing {
  offset: [number, number, number]
  target: [number, number, number]
  height: number
  width: number
}
interface Model {
  outer: (body: Group) => { group: Group; update: (s: MachineState) => void }
  interior: (inside: Group) => Object3D
  table: (
    inside: Group,
    stock: Stock | LatheStock,
  ) => { slide: Group; readonly surface: Mesh; update: (s: Controller, dt: number) => void }
  head: (overhead: Group) => { update: (s: Controller, dt: number) => void }
  machine: Framing
  inside: Framing
}
export const models: Record<MachineSpec['id'], Model> = {
  vf2: {
    outer: enclosure,
    interior,
    table: table as Model['table'],
    head: spindle,
    machine: { offset: [0.42, 0.246, 1], target: [-21, 1145, 0], height: 2810, width: 3030 },
    inside: { offset: [0.46, 0.37, 1], target: [0, 1067, 0], height: 905, width: 1400 },
  },
  icut4000: {
    outer: icutEnclosure,
    interior: icutInterior,
    table: icutTable as Model['table'],
    head: icutSpindle,
    machine: { offset: [0.44, 0.2, 1], target: [0, 1230, -60], height: 2790, width: 2300 },
    inside: { offset: [0.5, 0.16, 1], target: [0, 1310, 60], height: 1180, width: 1150 },
  },
  st10: {
    outer: st10Enclosure,
    interior: st10Interior,
    table: st10Chuck,
    head: st10Turret,
    machine: { offset: [0.34, 0.24, 1], target: [380, 930, -100], height: 2150, width: 3900 },
    inside: { offset: [0.12, 0.3, 1], target: [30, 1080, -60], height: 700, width: 960 },
  },
}
