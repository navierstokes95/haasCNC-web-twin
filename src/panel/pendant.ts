import { AXES, VF2, clamp, toolLength, type Axis, type MachineSpec } from '../cnc/machine'
import type { NCProgram } from '../cnc/programs'
import type { Display, Mode } from '../cnc/types'
import { Operator } from './operator'
import { modes, shifted } from './keys'

export const offsetFields = ['length', 'wear', 'diameter', 'diaWear'] as const
const displayMap: Record<string, Display> = {
  PROGRAM: 'program',
  POSITION: 'position',
  OFFSET: 'offset',
  'CURRENT COMMANDS': 'current',
  ALARMS: 'alarms',
  DIAGNOSTIC: 'diagnostic',
  SETTING: 'setting',
  GRAPHICS: 'graphics',
}
export class Pendant extends Operator {
  shift = false
  // The wear page belongs to the lathe.
  offsetTab: 'tool' | 'wear' | 'work' = 'tool'
  row = 0
  column = 0
  posTab = 0
  settingIndex = 0
  // JOG LOCK keeps the axis moving after its key is released.
  jogLock = false
  private back: Display = 'position'
  private undoStack: { text: string; cursor: number }[] = []

  constructor(samples: NCProgram[], spec: MachineSpec = VF2, storage = 'vf2-programs-v1') {
    super(spec, samples, storage)
  }
  get arrowJog() {
    return this.mode === 'JOG' && this.display === 'position'
  }
  override selectAxis(axis: Axis, direction: number) {
    const result = super.selectAxis(axis, direction)
    if (this.jogLock) this.jogDelay = 0
    return result
  }
  override releaseAxis() {
    if (!this.jogLock) super.releaseAxis()
  }
  override cancelJog() {
    this.jogLock = false
    super.cancelJog()
  }
  // Every stop also ends JOG LOCK, so that no axis starts to run by itself.
  override hold(reason?: Parameters<Operator['hold']>[0]) {
    this.jogLock = false
    super.hold(reason)
  }
  protected override stopOutputs() {
    this.jogLock = false
    super.stopOutputs()
  }
  override tick(dt: number) {
    const moving = this.jogDir
    super.tick(dt)
    // The axis has reached the end of its travel.
    if (moving && !this.jogDir && this.jogLock) {
      this.jogLock = false
      this.changed()
    }
  }
  override toggleDoor() {
    this.jogLock = false
    super.toggleDoor()
  }
  setMode(mode: Mode) {
    if (this.locked) return
    if (this.status === 'complete') this.reset()
    this.jogDir = 0
    this.jogLock = false
    this.handle = 'axis'
    this.mode = mode
    this.cursor = mode === 'MDI' ? Math.max(0, this.lines.length - 1) : 0
    this.input = ''
    this.undoStack = []
    this.back = this.display
    this.display = mode === 'LIST' ? 'list' : mode === 'ZERO' || mode === 'JOG' ? 'position' : 'program'
    if (mode === 'LIST') this.listIndex = this.index
    this.changed()
  }
  show(display: Display) {
    this.cancelJog()
    this.input = ''
    if (display === 'graphics' && this.active && !this.isGraphics)
      return this.inform('Graphics mode is not available while running')
    if (this.display === display) {
      if (display === 'offset') this.switchOffset(this.nextOffsetTab())
      if (display === 'position') this.posTab = (this.posTab + 1) % 4
    } else {
      this.back = this.display
      this.display = display
      if (display === 'offset') this.switchOffset(this.offsetTab)
    }
    this.changed()
  }
  protected nextOffsetTab(): 'tool' | 'wear' | 'work' {
    return this.offsetTab === 'work' ? 'tool' : 'work'
  }
  protected offsetSize() {
    return this.offsetTab === 'work'
      ? { rows: 6, columns: this.offsetAxes().length }
      : { rows: this.spec.pockets, columns: 4 }
  }
  switchOffset(tab: 'work' | 'wear' | 'tool') {
    this.offsetTab = tab
    this.row = tab === 'work' ? this.modal.wcs - 54 : Math.max(0, this.modal.tool - 1)
    this.column = 0
    this.input = ''
    this.changed()
  }
  offsetAxes(): readonly Axis[] {
    return AXES
  }
  offsetValue() {
    return this.offsetTab === 'work'
      ? this.offsets.work[this.row][AXES[this.column]]
      : this.offsets.tools[this.row][offsetFields[this.column]]
  }
  putOffset(value: number) {
    if (this.locked) return
    if (!Number.isFinite(value) || Math.abs(value) > 9999) return this.inform('Enter a valid offset value')
    if (this.status === 'complete') this.reset()
    if (this.offsetTab === 'work') this.offsets.work[this.row][AXES[this.column]] = value
    else {
      const field = offsetFields[this.column]
      if ((field === 'length' || field === 'diameter') && value < 0)
        return this.inform('Length and diameter must be 0 or more')
      this.offsets.tools[this.row][field] = value
    }
    this.input = ''
    this.changed()
  }
  measure(part: boolean) {
    if (this.locked || !this.homed) return
    this.cancelJog()
    const inTable = this.display === 'offset'
    this.display = 'offset'
    if (part) {
      if (!inTable || this.offsetTab !== 'work') {
        this.switchOffset('work')
        this.column = AXES.indexOf(this.axis)
      }
      const a = AXES[this.column]
      this.putOffset(this.machine[a] - (a === 'z' ? toolLength(this.offsets, this.modal.h) : 0))
      this.inform('G' + (54 + this.row) + ' ' + a.toUpperCase() + ' zero set')
    } else {
      if (!this.modal.tool) return this.inform('There is no tool')
      if (!inTable || this.offsetTab !== 'tool') this.switchOffset('tool')
      this.column = 0
      this.putOffset(this.machine.z - this.offsets.work[this.modal.wcs - 54].z)
    }
  }
  moveCursor(amount: number, horizontal = false) {
    const next = (v: number, max: number) => clamp(v + amount, 0, max)
    const axes = this.offsetAxes()
    if (this.display === 'list') this.listIndex = next(this.listIndex, this.library.length - 1)
    else if (this.display === 'offset') {
      const { rows, columns } = this.offsetSize()
      if (horizontal) this.column = next(this.column, columns - 1)
      else this.row = next(this.row, rows - 1)
    } else if (this.display === 'setting') this.settingIndex = next(this.settingIndex, 3)
    else if (this.display === 'position') {
      if (horizontal) this.posTab = next(this.posTab, 3)
      else this.axis = axes[next(Math.max(0, axes.indexOf(this.axis)), axes.length - 1)]
    } else this.cursor = next(this.cursor, this.lines.length - 1)
    this.changed()
  }
  rotate(steps: number) {
    if (!this.powered || this.emergency) return
    if (this.handle === 'scroll' || (this.handle === 'axis' && this.mode !== 'JOG')) {
      this.wheel += steps
      this.moveCursor(steps)
    } else this.spin(steps)
  }
  type(text: string) {
    if (!this.powered || this.emergency || this.active) return
    if (this.display === 'position' && /^[XYZ]$/i.test(text)) this.axis = text.toLowerCase() as Axis
    this.input = (this.input + text).slice(0, 512)
    this.shift = false
    this.changed()
  }
  private edit(action: string) {
    if (this.locked || (this.mode !== 'EDIT' && this.mode !== 'MDI')) return this.inform('Select EDIT or MDI')
    const lines = this.lines
    if (action === 'UNDO') {
      const prev = this.undoStack.pop()
      if (!prev) return this.inform('Nothing more to undo')
      if (this.mode === 'MDI') this.mdi = prev.text
      else this.current.text = prev.text
      this.cursor = prev.cursor
    } else {
      if (!this.input && action !== 'DELETE') return this.inform('Type code in the input line')
      this.undoStack.push({ text: this.source, cursor: this.cursor })
      if (this.undoStack.length > 40) this.undoStack.shift()
      if (action === 'DELETE') lines.splice(this.cursor, 1)
      else if (action === 'ALTER' || !this.source) lines[this.cursor] = this.input
      else lines.splice(++this.cursor, 0, this.input)
      this.cursor = clamp(this.cursor, 0, Math.max(lines.length - 1, 0))
      if (this.mode === 'MDI') this.mdi = lines.join('\n')
      else this.current.text = lines.join('\n')
    }
    if (this.mode === 'EDIT' && this.index >= this.samples.length) this.persist()
    this.input = ''
    this.changed()
  }
  confirm() {
    if (this.display === 'offset') {
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(this.input.trim())) return this.inform('Enter a number')
      return this.putOffset(Number(this.input))
    }
    if (this.display === 'setting') return this.toggleSetting(this.settingIndex)
    if (this.display === 'list') return this.select(this.listIndex)
    if (this.input) this.edit('INSERT')
  }
  protected resetPanel() {
    this.shift = this.jogLock = false
    this.posTab = this.row = this.column = this.settingIndex = 0
    this.offsetTab = 'tool'
  }
  protected beforeCycle() {
    if (this.mode === 'MDI' && this.input && !this.active && this.display !== 'offset') this.edit('INSERT')
  }
  press(key: string) {
    this.notice = ''
    if (key === 'POWER ON' || key === 'POWER OFF') {
      this.power(key === 'POWER ON')
      this.input = ''
      return
    }
    if (key === 'EMERGENCY STOP') {
      this.dialog = null
      this.eStop(!this.emergency)
      return
    }
    if (key === 'HELP') return this.open('help')
    if (!this.powered || this.emergency) return this.inform('')
    if (key === 'RESET') {
      this.input = ''
      this.shift = false
      this.cursor = 0
      this.reset()
      return
    }
    if (key === 'FEED HOLD') return this.hold()
    if (key === 'CYCLE START') return this.cycle()
    if (key === 'POWER UP') return this.home(undefined, true)
    if (key === 'RECOVER') return this.show('diagnostic')
    if (key === 'F1' && this.display === 'offset') return this.confirm()
    if (key === 'F1') return this.open('programs')
    if (key === 'F2' && !this.locked) return this.open('editor')
    if (key === 'F3') return this.toggleSetting(1)
    if (key === 'F4') return this.open('screen')
    if (key === 'TOOL OFFSET MEASURE') return this.measure(false)
    if (key === 'PART ZERO SET') return this.measure(true)
    // T0 leaves the spindle empty.
    if (key === 'NEXT TOOL' && /^T?0+$/i.test(this.input)) {
      this.input = ''
      key = 'TOOL RELEASE'
    }
    if (key === 'NEXT TOOL' || /^(ATC|TURRET) (FWD|REV)$/.test(key)) {
      const pockets = this.spec.pockets
      const n = this.modal.tool || this.modal.selected || pockets
      const next = ((n + (/^(ATC|TURRET) REV$/.test(key) ? -2 : 0) + pockets) % pockets) + 1
      if (this.changeTool(this.input ? Number(this.input.toUpperCase().replace(/^T/, '')) : next))
        this.input = ''
      return
    }
    if (this.viseOpen && ['TOOL RELEASE', 'JOG LOCK', 'CHIP FWD', 'CHIP REV'].includes(key))
      return this.inform('Close the vise in Setup')
    if (key === 'TOOL RELEASE') {
      if (this.active || this.rpm || !this.ok || !['MDI', 'JOG', 'ZERO'].includes(this.mode))
        return this.inform('Stop the spindle in MDI, JOG or ZERO mode')
      if (this.modal.tool) return this.open('release')
      return this.changeTool(this.modal.selected)
    }
    if (displayMap[key]) return this.show(displayMap[key])
    const modeIndex = modes.findIndex((row) => row[0] === key)
    if (modeIndex >= 0)
      return this.setMode((['EDIT', 'MEM', 'MDI', 'JOG', 'ZERO', 'LIST'] as Mode[])[modeIndex])
    if (['INSERT', 'ALTER', 'DELETE', 'UNDO'].includes(key)) return this.edit(key)
    if (key === 'BLOCK DELETE' && this.active)
      return this.inform('Set block delete before starting the program')
    if (key === 'SINGLE BLOCK') this.singleBlock = !this.singleBlock
    else if (key === 'OPTION STOP') this.optionalStop = !this.optionalStop
    else if (key === 'BLOCK DELETE') this.blockDelete = !this.blockDelete
    else if (key === 'COOLANT') return this.toggleCoolant()
    else if (key === 'HANDLE SCROLL' || key === 'HANDLE FEED' || key === 'HANDLE SPINDLE') {
      const next = key === 'HANDLE FEED' ? 'feed' : key === 'HANDLE SPINDLE' ? 'spindle' : 'scroll'
      this.handle = this.handle === next ? 'axis' : next
    } else if (modes[3].includes(key)) {
      if (this.mode !== 'JOG') return this.inform('Select HANDLE JOG')
      this.step = modes[3].indexOf(key) - 1
      this.handle = 'axis'
    } else if (key === 'ALL' || key === 'HOME G28' || key === 'SINGLE') {
      if (this.mode !== 'ZERO' && key !== 'HOME G28') return this.inform('Select ZERO RETURN')
      const axis =
        key === 'SINGLE' || (key === 'HOME G28' && /^[XYZ]$/i.test(this.input)) ? this.axis : undefined
      this.input = ''
      return this.home(axis)
    } else if (key === 'ORIGIN') {
      if (this.display === 'offset') return this.putOffset(0)
      this.operatorZero = { ...this.machine }
      this.display = 'position'
      this.posTab = 1
    } else if (key === 'SELECT PROGRAM') return this.select(this.listIndex)
    else if (key === 'BACK' || key === 'FORWARD') return this.show(this.back)
    else if (key === 'ERASE PROGRAM') {
      if (this.locked) return
      if (this.mode !== 'MDI' && (this.display !== 'list' || this.listIndex < this.samples.length))
        return this.inform('Select MDI or a saved program in the list')
      return this.open('erase')
    } else if (key === 'SHIFT') this.shift = !this.shift
    else if (key === 'CANCEL') {
      this.input = this.input.slice(0, -1)
      this.shift = false
    } else if (key === 'ENTER' || (key === ';' && !this.shift)) return this.confirm()
    else if (key.length === 1 || key === 'SPACE')
      return this.type(key === 'SPACE' ? ' ' : this.shift ? (shifted[key] ?? key.toLowerCase()) : key)
    else if (['UP', 'DOWN', 'PAGE UP', 'PAGE DOWN', 'HOME', 'END', 'LEFT', 'RIGHT'].includes(key)) {
      const jump = key.startsWith('PAGE') ? 8 : key === 'HOME' || key === 'END' ? Infinity : 1
      return this.moveCursor(
        ['UP', 'PAGE UP', 'LEFT', 'HOME'].includes(key) ? -jump : jump,
        key === 'LEFT' || key === 'RIGHT',
      )
    } else if (key.startsWith('CHIP')) {
      if (!this.ok || this.doorOpen) return this.inform('Check the door and machine state')
      this.auger = key === 'CHIP FWD' ? 1 : key === 'CHIP REV' ? -1 : 0
    } else if (key === 'JOG LOCK') {
      if (this.mode !== 'JOG') return this.inform('Select HANDLE JOG')
      if (this.jogLock) this.cancelJog()
      else this.jogLock = true
    } else if (/^[+-][XYZ]$/.test(key)) {
      this.selectAxis(key[1].toLowerCase() as Axis, key[0] === '+' ? 1 : -1)
      this.releaseAxis()
    } else if (key === 'FWD' || key === 'REV' || key === 'STOP') {
      if (
        this.manualSpindle(
          key === 'STOP' ? 0 : key === 'FWD' ? 1 : -1,
          this.input ? Number(this.input.replace(/^S/i, '')) : undefined,
        )
      )
        this.input = ''
    } else if (key.includes('%')) {
      const pct = parseInt(key)
      if (key.includes('RAPID')) this.rapidOverride = pct
      else if (key.includes('SPINDLE'))
        this.spindleOverride = pct === 100 ? 100 : clamp(this.spindleOverride + pct, 1, 150)
      else this.feedOverride = pct === 100 ? 100 : clamp(this.feedOverride + pct, 1, 200)
    } else return this.inform('Not fitted on this machine')
    this.changed()
  }
  keyActive(key: string) {
    if (!this.powered || this.emergency) return false
    if (displayMap[key]) return displayMap[key] === this.display
    if (key === modes[['EDIT', 'MEM', 'MDI', 'JOG', 'ZERO', 'LIST'].indexOf(this.mode)][0]) return true
    if (key === 'SHIFT') return this.shift
    if (key === 'SINGLE BLOCK') return this.singleBlock
    if (key === 'OPTION STOP') return this.optionalStop
    if (key === 'BLOCK DELETE') return this.blockDelete
    if (key === 'COOLANT') return this.modal.coolant
    if (key === 'JOG LOCK') return this.jogLock
    if (key === 'HANDLE SCROLL') return this.handle === 'scroll'
    if (key === 'HANDLE FEED') return this.handle === 'feed'
    if (key === 'HANDLE SPINDLE') return this.handle === 'spindle'
    if (key === 'CHIP FWD') return this.auger === 1
    if (key === 'CHIP REV') return this.auger === -1
    if (key === 'FWD') return this.modal.spindle === 1
    if (key === 'REV') return this.modal.spindle === -1
    if (
      this.mode === 'JOG' &&
      (key === modes[3][this.step + 1] || (/^[+-][XYZ]$/.test(key) && key[1].toLowerCase() === this.axis))
    )
      return true
    return false
  }
}
