import { LATHE, LATHE_OFFSETS, ST10, pad, type Axis, type LatheOffset } from '../cnc/machine'
import { planLatheProgram } from '../cnc/lathePlanner'
import { LatheStock } from '../cnc/latheStock'
import { latheCollision } from '../cnc/latheCollision'
import type { NCProgram } from '../cnc/programs'
import type { Plan } from '../cnc/planner'
import type { Mode } from '../cnc/types'
import { Pendant } from './pendant'

export const latheGeometry = ['x', 'z', 'radius', 'tip'] as const
export const latheWear = ['xWear', 'zWear', 'radiusWear'] as const
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)$/
const programNumber = (text: string) =>
  Number(text.match(/^\s*(?:%[^\n]*\n\s*)*O\s*(\d{1,5})\b/i)?.[1] ?? NaN)

export class LathePendant extends Pendant {
  // X DIAMETER MEASURE waits for the measured diameter.
  measuring = false
  // The RAPID key between the axis keys.
  rapidJog = false

  constructor(samples: NCProgram[]) {
    super(samples, ST10, 'st10-programs-v1')
  }

  override compile(source: string, from: { sequence?: number } = {}): Plan {
    const { spec, machine, modal, offsets, blockDelete } = this
    return planLatheProgram(
      source,
      {
        spec,
        machine,
        modal,
        offsets,
        blockDelete,
        find: (number) => this.library.find((p) => programNumber(p.text) === number),
      },
      from,
    )
  }
  protected override manualPlan(source: string): Plan {
    return this.compile(source)
  }

  // Programs called with M98 belong to the plan as well.
  protected override get dialectKey() {
    return this.library.map((p) => p.text.length + p.name)
  }
  protected override get toolAway() {
    return this.physical.x > 90 || this.physical.z > 60
  }

  override get jogFeed() {
    return this.rapidJog ? (this.spec.rapid * this.rapidOverride) / 100 : super.jogFeed
  }
  override setMode(mode: Mode) {
    if (!this.locked) this.rapidJog = false
    super.setMode(mode)
  }
  protected override resetPanel() {
    super.resetPanel()
    this.rapidJog = false
  }
  override selectAxis(axis: Axis, direction: number) {
    if (axis === 'y') return this.inform('The ST-10 has only the X and Z axes')
    return super.selectAxis(axis, direction)
  }

  override offsetAxes(): readonly Axis[] {
    return ['x', 'z']
  }
  protected override nextOffsetTab() {
    return this.offsetTab === 'tool' ? 'wear' : this.offsetTab === 'wear' ? 'work' : 'tool'
  }
  protected override offsetSize() {
    if (this.offsetTab === 'work') return { rows: 6, columns: 2 }
    return {
      rows: LATHE_OFFSETS,
      columns: this.offsetTab === 'wear' ? latheWear.length : latheGeometry.length,
    }
  }
  override switchOffset(tab: 'work' | 'wear' | 'tool') {
    super.switchOffset(tab)
    // The offset in use can differ from the station.
    if (tab !== 'work') this.row = (this.modal.h || this.modal.tool || 1) - 1
    this.measuring = false
    this.changed()
  }
  private get offsetField(): keyof LatheOffset {
    return this.offsetTab === 'wear' ? latheWear[this.column] : latheGeometry[this.column]
  }
  // X values are diameters on every page.
  override offsetValue() {
    if (this.offsetTab !== 'work') return this.offsets.tools[this.row][this.offsetField] ?? 0
    const { x, z } = this.offsets.work[this.row]
    return this.column ? z : x * 2
  }
  override putOffset(value: number) {
    if (this.locked) return
    if (this.measuring) return this.recordDiameter(value)
    if (!Number.isFinite(value) || Math.abs(value) > 9999) return this.inform('Enter a valid offset value')
    const field = this.offsetField
    if (this.offsetTab === 'work') {
      if (this.status === 'complete') this.reset()
      const work = this.offsets.work[this.row]
      if (this.column) work.z = value
      else work.x = value / 2
    } else {
      if (field === 'radius' && value < 0) return this.inform('The nose radius must be 0 or more')
      if (field === 'tip' && (!Number.isInteger(value) || value < 0 || value > 9))
        return this.inform('The tip direction must be 0 to 9')
      if (this.status === 'complete') this.reset()
      this.offsets.tools[this.row][field] = value
    }
    this.input = ''
    this.changed()
  }

  // Touch-off keys. X DIAMETER MEASURE needs the measured diameter, typed
  // before the key or entered afterwards.
  override measure(diameter: boolean): boolean | undefined {
    if (this.locked || !this.homed) return
    this.cancelJog()
    const typed = this.input.trim()
    if (typed && !NUMBER.test(typed)) return this.inform('Enter a number')
    const work = this.display === 'offset' && this.offsetTab === 'work'
    this.display = 'offset'
    if (diameter) {
      if (work) return this.inform('Work offset X stays 0 on a lathe. Measure X on the tool page')
      if (this.offsetTab !== 'tool') this.switchOffset('tool')
      this.row = (this.modal.h || this.modal.tool) - 1
      this.column = 0
      if (typed) return this.recordDiameter(Number(typed))
      this.measuring = true
      return this.inform('Type the measured diameter, then press ENTER')
    }
    const { z } = this.machine
    const entry = this.offsets.tools[(this.modal.h || this.modal.tool) - 1]
    this.input = ''
    if (work) {
      this.column = 1
      this.offsets.work[this.row].z = z - (entry.z ?? 0) - (entry.zWear ?? 0) - Number(typed)
      this.inform('G' + (54 + this.row) + ' Z face set')
    } else {
      this.switchOffset('tool')
      this.column = 1
      this.offsets.tools[this.row].z =
        z - this.offsets.work[this.modal.wcs - 54].z - (entry.zWear ?? 0) - Number(typed)
      this.inform('Offset ' + pad(this.row + 1) + ' Z geometry set')
    }
    this.changed()
  }
  private recordDiameter(value: number) {
    if (!Number.isFinite(value) || value < 0 || value > 500) return this.inform('Enter the measured diameter')
    const entry = this.offsets.tools[this.row]
    entry.x = 2 * (this.machine.x - this.offsets.work[this.modal.wcs - 54].x) - value - (entry.xWear ?? 0)
    this.measuring = false
    this.input = ''
    this.inform('Offset ' + pad(this.row + 1) + ' X geometry set')
    return true
  }

  // The tailstock body is pushed along the ways and clamped by hand, in Setup.
  tailstockBlock(body = this.tail.body) {
    if (this.emergency || !this.powered || this.alarm)
      return 'Check the power, emergency stop and alarms first.'
    if (this.active || this.modal.spindle) return 'Stop the program and the spindle first.'
    if (this.tail.quill > 0.01) return 'Retract the quill first.'
    const { near, far } = LATHE.tailstock
    if (!Number.isFinite(body) || body < near || body > far)
      return 'The tailstock moves from ' + near + ' to ' + far + ' mm.'
    const stock = this.stock as LatheStock
    if (body < stock.length + stock.front) return 'The live center would touch the part.'
    if (latheCollision(this.machine, this.modal.tool, stock, { body, quill: 0 }, this.spec))
      return 'The turret is in the way.'
    return ''
  }
  moveTailstock(body: number) {
    const reason = this.tailstockBlock(body)
    if (reason) return this.inform(reason)
    this.tail = { body, quill: 0 }
    this.changed()
    return true
  }
  private quillBlock(advance: boolean) {
    if (!this.powered || this.emergency) return 'Check the power and emergency stop'
    if (this.alarm) return 'Press RESET first'
    if (this.active) return 'Finish or RESET the program before moving the quill'
    if (!advance && this.modal.spindle) return 'Stop the spindle before retracting the quill'
    return ''
  }
  // TS keys: the quill moves while the key is held.
  holdTailstock(dir: -1 | 0 | 1) {
    if (dir) {
      const reason = this.quillBlock(dir > 0)
      if (reason) return this.inform(reason)
      this.quillTarget = null
    }
    this.tsDir = dir
    this.changed()
    return true
  }
  // Foot pedal: one press advances the quill, the next one retracts it.
  tailstockPedal() {
    const advance = this.tail.quill < 0.01
    const reason = this.quillBlock(advance)
    if (reason) return this.inform(reason)
    this.quillTarget = advance ? LATHE.tailstock.quill : 0
    this.changed()
    return true
  }

  override press(key: string) {
    if (this.measuring && !/^[\d.+-]$|^ENTER$|^CANCEL$/.test(key)) this.measuring = false
    if (key === 'TS RAPID') {
      if (!this.powered || this.emergency) return
      this.tsRapid = !this.tsRapid
      this.changed()
      return
    }
    if (key === 'TS LEFT' || key === 'TS RIGHT') {
      // A key press without holding moves the quill a little.
      if (this.holdTailstock(key === 'TS LEFT' ? 1 : -1)) {
        this.tick(0.1)
        this.holdTailstock(0)
      }
      return
    }
    if (this.powered && !this.emergency) {
      if (key.endsWith(' MEASURE')) {
        this.notice = ''
        this.measure(key.startsWith('X'))
        return
      }
      if (key === 'RAPID' || key === 'X/Z') {
        this.notice = ''
        if (this.mode !== 'JOG') return this.inform('Select HANDLE JOG')
        if (key === 'RAPID') this.rapidJog = !this.rapidJog
        else {
          this.cancelJog()
          this.axis = this.axis === 'x' ? 'z' : 'x'
          this.handle = 'axis'
        }
        this.changed()
        return
      }
    }
    if (key === 'TOOL RELEASE')
      return this.inform('Clamp and unclamp the chuck in Setup, with the foot pedal or M10/M11')
    if (this.viseOpen && key.startsWith('CHIP')) return this.inform('Close the chuck in Setup')
    super.press(key)
  }

  override keyActive(key: string) {
    if (!this.powered || this.emergency) return false
    if (key === 'RAPID') return this.rapidJog
    if (key === 'TS RAPID') return this.tsRapid
    if (key === 'TS LEFT') return this.tsDir > 0 || this.quillTarget !== null || this.tailHeld
    if (key === 'TS RIGHT') return this.tsDir < 0
    return super.keyActive(key)
  }
}
