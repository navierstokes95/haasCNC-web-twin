import type { Group, Mesh, Object3D } from 'three'
import type { Controller } from '../cnc/controller'
import type { MachineSpec } from '../cnc/machine'
import type { Stock } from '../cnc/stock'
import { enclosure } from './enclosure'
import { icutEnclosure } from './icut/enclosure'
import { icutSpindle } from './icut/head'
import { icutInterior, icutTable } from './icut/table'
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
    stock: Stock,
  ) => { slide: Group; readonly surface: Mesh; update: (s: Controller) => void }
  head: (overhead: Group) => { update: (s: Controller, dt: number) => void }
  machine: Framing
  inside: Framing
}
export const models: Record<MachineSpec['id'], Model> = {
  vf2: {
    outer: enclosure,
    interior,
    table,
    head: spindle,
    machine: { offset: [0.42, 0.246, 1], target: [-21, 1145, 0], height: 2810, width: 3030 },
    inside: { offset: [0.46, 0.37, 1], target: [0, 1067, 0], height: 905, width: 1400 },
  },
  icut4000: {
    outer: icutEnclosure,
    interior: icutInterior,
    table: icutTable,
    head: icutSpindle,
    machine: { offset: [0.44, 0.2, 1], target: [0, 1230, -60], height: 2790, width: 2300 },
    inside: { offset: [0.5, 0.16, 1], target: [0, 1310, 60], height: 1180, width: 1150 },
  },
}
