import type { ComponentType } from 'react'
import { pad, type MachineSpec } from './cnc/machine'
import { icutSamples, samples, type NCProgram } from './cnc/programs'
import { st10Samples } from './cnc/lathePrograms'
import type { Operator } from './panel/operator'
import { Controls, KeypadView } from './panel/Controls'
import { Pendant } from './panel/pendant'
import { LathePendant } from './panel/lathePendant'
import { Screen } from './panel/Screen'
import { FanucControls, FanucKeypad } from './fanuc/FanucControls'
import { FanucScreen } from './fanuc/FanucScreen'
import { functionKeys } from './fanuc/keys'
import { FanucPanel } from './fanuc/panel'
import { programNumber } from './fanuc/planner'
import { fanucGuide, haasGuide, st10Guide, type Guide } from './ui/guides'

type View = ComponentType<{ s: Operator }>
export interface Machine {
  name: string
  control: string
  create: () => Operator
  Controls: View
  Keypad: View
  Screen: ComponentType<{ s: Operator; expanded?: boolean }>
  // Screen keys offered below the enlarged screen.
  displayKeys: readonly string[]
  guide: Guide
  newProgram: (s: Operator) => NCProgram
}
type Id = MachineSpec['id']
// Each entry pairs the views with the control they were written for.
function machine<S extends Operator>(
  entry: Omit<Machine, 'create' | 'Controls' | 'Keypad' | 'Screen'> & {
    create: () => S
    Controls: ComponentType<{ s: S }>
    Keypad: ComponentType<{ s: S }>
    Screen: ComponentType<{ s: S; expanded?: boolean }>
  },
) {
  return entry as unknown as Machine
}
export const machines: Record<Id, Machine> = {
  vf2: machine<Pendant>({
    name: 'VF-2',
    control: 'Haas NGC style control',
    create: () => new Pendant(samples),
    Controls,
    Keypad: KeypadView,
    Screen,
    displayKeys: ['PROGRAM', 'POSITION', 'OFFSET', 'CURRENT COMMANDS', 'GRAPHICS', 'ALARMS', 'SETTING'],
    guide: haasGuide,
    newProgram: () => ({ name: 'O00001.nc', text: '%\nO00001\nG90 G21 G54\n\nM30\n%' }),
  }),
  icut4000: machine<FanucPanel>({
    name: 'i-CUT 4000',
    control: 'FANUC 31i-B Plus style control',
    create: () => new FanucPanel(icutSamples),
    Controls: FanucControls,
    Keypad: FanucKeypad,
    Screen: FanucScreen,
    displayKeys: functionKeys.filter((key) => key !== 'CUSTOM'),
    guide: fanucGuide,
    newProgram: (s) => {
      const used = new Set(s.library.map((p) => programNumber(p.text)))
      let number = 1
      while (used.has(number)) number++
      const name = 'O' + pad(number, 4)
      return { name: name + '.nc', text: name + '\nG90 G21 G54\n\nM30' }
    },
  }),
  st10: machine<LathePendant>({
    name: 'ST-10',
    control: 'Haas NGC Lathe control',
    create: () => new LathePendant(st10Samples),
    Controls,
    Keypad: KeypadView,
    Screen,
    displayKeys: ['PROGRAM', 'POSITION', 'OFFSET', 'CURRENT COMMANDS', 'GRAPHICS', 'ALARMS', 'SETTING'],
    guide: st10Guide,
    newProgram: () => ({
      name: 'O01005.nc',
      text: '%\nO01005\nG18 G21 G40 G80 G99\nG50 S2500\nG54\nT0101\nG96 S180 M03\nG00 X64.0 Z2.0\n\nM05\nM30\n%',
    }),
  }),
}
export const machineOf = (s: Operator) => machines[s.spec.id]

const STORAGE = 'cnc-simulator-machine'
const known = (id: string | null): id is Id => !!id && Object.hasOwn(machines, id)
// ?machine=icut4000 wins over the last machine used in this browser.
export function initialMachine(): Id {
  const query = new URLSearchParams(location.search).get('machine')
  if (known(query)) return query
  try {
    const last = localStorage.getItem(STORAGE)
    if (known(last)) return last
  } catch {
    /* local storage may be unavailable in private browsing */
  }
  return 'vf2'
}
export function rememberMachine(id: Id) {
  try {
    localStorage.setItem(STORAGE, id)
    const url = new URL(location.href)
    if (url.searchParams.has('machine')) {
      url.searchParams.set('machine', id)
      history.replaceState(null, '', url)
    }
  } catch {
    /* the choice then only lasts for this page */
  }
}
// Each machine keeps its state, workpiece and saved programs when you switch.
const running: Partial<Record<Id, Operator>> = {}
export const operator = (id: Id) => (running[id] ??= machines[id].create())
export type { Id as MachineId }
