import {
  AXES,
  clamp,
  defaultBlank,
  defaultPosition,
  initialModal,
  initialOffsets,
  isLathe,
  pad,
  point,
  subtract,
  tip,
  VF2,
  workOrigin,
  type Axis,
  type Blank,
  type MachineSpec,
  type Modal,
  type Offsets,
  type Point,
} from './machine'
import { planProgram, ProgramError, type OffsetWrite, type Plan, type Segment } from './planner'
import { blankError, setupCollision, Stock } from './stock'
import { latheBlankError, latheSetupCollision, LatheStock } from './latheStock'
import type { Mode, Status, Handle, Display } from './types'

const HOLD = {
  feed: 'Feed hold',
  block: 'Single block stop',
  optional: 'M01 optional stop',
  pause: 'M00 program stop',
  hidden: 'Paused because the page was hidden',
  door: 'Stopped by open door',
}

export const STATUS: Record<Status, string> = {
  ready: 'Ready',
  run: 'Running',
  hold: 'Held',
  complete: 'Complete',
  alarm: 'Alarm',
  off: 'Power off',
  estop: 'Emergency stop',
  unhomed: 'Not homed',
}

export class Controller {
  status: Status = 'ready'
  mode: Mode = 'MEM'
  display: Display = 'program'
  powered = true
  emergency = false
  homed = true
  doorOpen = false
  door = 0
  modal: Modal
  machine: Point
  offsets: Offsets
  stock: Stock | LatheStock
  viseOpen = false
  operatorZero: Point
  axis: Axis = 'x'
  step = 2
  handle: Handle = 'axis'
  wheel = 0
  jogDir = 0
  protected jogDelay = 0
  feedOverride = 100
  spindleOverride = 100
  rapidOverride = 100
  singleBlock = false
  blockDelete = false
  optionalStop = false
  speed = 1
  auger = 0
  // Hydraulic tailstock position on ST-10: 0 = retracted right, 1 = engaged on bar center.
  tailstock = 0
  tailstockTarget: number | null = null
  tsDir = 0
  tsRapid = false
  light = true
  autoCamera = true
  elapsed = 0
  lastTime = 0
  parts = 0
  alarm = ''
  alarmLine: number | null = null
  alarmProgram: string | undefined
  history: { message: string; time: string }[] = []
  holdReason = ''
  notice = ''
  noticeUntil = 0
  plan: Plan | null = null
  blockIndex = 0
  segmentIndex = 0
  fraction = 0
  nominalElapsed = 0
  runKind: 'program' | 'mdi' | 'home' | 'atc' | 'graphics' = 'program'
  graphicsPos = point()
  private blockStarted = false
  private holdPending: keyof typeof HOLD | null = null
  protected runSource = ''
  private looped = false
  private doorSpindle: Modal['spindle'] | null = null
  private returnHomed = false
  private pendingCoolant = false
  private coolantOverride: boolean | null = null
  private readonly listeners = new Set<() => void>()
  private version = 0
  private lastTickUpdate = 0

  constructor(readonly spec: MachineSpec = VF2) {
    this.modal = initialModal(spec)
    this.machine = defaultPosition(spec)
    this.operatorZero = { ...this.machine }
    this.offsets = initialOffsets(spec)
    this.stock = isLathe(spec)
      ? new LatheStock(defaultBlank(spec), 0, spec)
      : new Stock(defaultBlank(spec), 0, spec)
  }

  snapshot = () => this.version
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  changed = () => {
    this.version++
    for (const fn of this.listeners) fn()
  }

  // Overridden by controls with their own G-code dialect.
  compile(source: string, _from?: { line?: number; sequence?: number }): Plan {
    return planProgram(source, this)
  }
  // Commanded position. It differs from the axes under a machine lock.
  get commanded() {
    return this.machine
  }
  get jogging() {
    return this.mode === 'JOG'
  }
  get active() {
    return this.status === 'run' || this.status === 'hold'
  }
  get running() {
    return this.status === 'run'
  }
  get ok() {
    return this.powered && !this.emergency && !this.alarm && this.homed
  }
  get block() {
    return this.plan?.blocks[this.blockIndex]
  }
  get segment() {
    return this.block?.segments[this.segmentIndex]
  }
  get isGraphics() {
    return this.runKind === 'graphics' && this.active
  }
  get toolChange() {
    return !this.isGraphics && this.segment?.kind === 'atc' ? this.fraction : 0
  }
  get tapping() {
    return !!this.segment?.tapping
  }
  get line() {
    return this.alarmLine ?? this.block?.line ?? 0
  }
  get rpm() {
    if (!this.modal.spindle) return 0
    const base = this.running && this.segment?.rpm ? this.segment.rpm : this.modal.rpm
    return Math.min(this.spec.maxRpm, Math.round((base * this.spindleOverride) / 100))
  }
  get feed() {
    if (this.jogDir) return this.jogFeed
    if (!this.running || this.isGraphics) return 0
    return this.segment?.kind === 'feed'
      ? Math.min(this.spec.maxFeed, this.modal.feed * this.feedRate(this.segment))
      : this.segment?.kind === 'rapid'
        ? (this.spec.rapid * this.rapidOverride) / 100
        : 0
  }
  protected feedRate(_segment: Segment) {
    return this.feedOverride / 100
  }
  get jogFeed() {
    return this.spec.jogFeeds[this.step]
  }
  get work() {
    return subtract(this.commanded, workOrigin(this.offsets, this.modal, this.spec))
  }
  get physical() {
    return tip(this.machine, this.modal.tool, this.stock.origin, this.spec)
  }
  get toGo() {
    const target = this.block?.arc ? this.block.segments.at(-1) : this.segment
    return this.active && target
      ? subtract(target.to, this.isGraphics ? this.graphicsPos : this.commanded)
      : point()
  }
  get progress() {
    if (this.status === 'complete') return 1
    if (!this.plan) return 0
    return clamp(
      this.plan.seconds ? this.nominalElapsed / this.plan.seconds : this.blockIndex / this.plan.blocks.length,
      0,
      1,
    )
  }
  get statusText() {
    if (this.running) {
      if (this.runKind === 'home') return 'Homing'
      if (this.isGraphics) return 'Drawing path'
      if (this.segment?.kind === 'atc') return 'Tool change'
    }
    if (this.jogDir) return 'Jogging'
    if (!this.active && this.ok && this.viseOpen) return isLathe(this.spec) ? 'Chuck open' : 'Vise open'
    if (!this.active && this.ok && this.doorOpen) return 'Door open'
    if (!this.active && this.ok && this.modal.spindle) return 'Spindle on'
    return STATUS[this.status]
  }
  get message() {
    if (this.emergency) return 'Emergency stop · release the button, then RESET'
    if (!this.powered) return 'Press POWER ON'
    if (this.alarm) return this.alarm
    if (this.notice) return this.notice
    if (this.status === 'hold') return this.holdReason
    if (this.viseOpen && !this.active)
      return isLathe(this.spec) ? 'Close the chuck in Setup' : 'Close the vise in Setup'
    if (this.status === 'unhomed') return 'Press POWER UP to home'
    return ''
  }
  inform(message: string) {
    this.notice = message
    this.noticeUntil = Date.now() + 3000
    this.changed()
    return false
  }
  protected stopOutputs() {
    this.modal.spindle = 0
    this.modal.coolant = false
    this.auger = 0
    this.tsDir = 0
    this.stock.cutting = false
    this.jogDir = 0
    this.doorSpindle = null
    this.coolantOverride = null
  }
  protected clearRun() {
    this.plan = null
    this.blockIndex = this.segmentIndex = this.fraction = this.nominalElapsed = 0
    this.blockStarted = false
    this.holdPending = null
    this.holdReason = ''
    this.notice = ''
    this.alarmLine = null
    this.alarmProgram = undefined
  }
  fault(message: string, line: number | null = null, program?: string) {
    this.stopOutputs()
    this.clearRun()
    this.status = 'alarm'
    this.alarm = message
    this.alarmLine = line
    this.alarmProgram = program
    this.history.unshift({ message, time: new Date().toLocaleTimeString('en-GB', { hour12: false }) })
    this.history.length = Math.min(30, this.history.length)
    this.display = 'alarms'
    this.changed()
    return false
  }
  // How this control reports a program error.
  protected raise(e: ProgramError) {
    return this.fault('L' + (e.line + 1) + ' · ' + e.message, e.line)
  }
  protected resetModal() {
    this.modal = {
      ...initialModal(this.spec),
      tool: this.modal.tool,
      h: this.modal.h,
      selected: this.modal.selected,
      wcs: this.modal.wcs,
    }
    this.feedOverride = this.spindleOverride = this.rapidOverride = 100
  }
  reset() {
    if (!this.powered || this.emergency) return false
    this.stopOutputs()
    this.clearRun()
    this.status = this.homed ? 'ready' : 'unhomed'
    this.alarm = ''
    this.elapsed = 0
    this.resetModal()
    this.handle = 'axis'
    if (this.display === 'alarms' || this.display === 'graphics') this.display = 'program'
    this.changed()
    return true
  }
  // Validate again on each action. The dialog can be opened even when
  // changing the setup is blocked, so it can explain what is preventing it.
  setupBlock(blank: Blank = this.stock.blank) {
    if (this.emergency) return 'Emergency stop is active. Release it and press RESET.'
    if (!this.powered) return 'The power is off. Press POWER ON.'
    if (this.alarm) return 'An alarm is active. Check it, then press RESET.'
    if (this.active)
      return (this.running ? 'Running.' : 'Held.') + ' Finish the program or cancel it with RESET.'
    if (this.jogDir) return 'Stop jogging first.'
    if (this.modal.spindle || this.modal.coolant || this.auger)
      return 'Stop the spindle, coolant and chip conveyor.'
    const lathe = isLathe(this.spec)
    const error = lathe ? latheBlankError(blank) : blankError(blank)
    if (error) return error
    const collision = lathe
      ? latheSetupCollision(this.machine, this.modal.tool, this.stock.blank, blank, this.spec)
      : setupCollision(this.machine, this.modal.tool, this.stock.blank, blank, this.spec)
    if (!collision) return ''
    const close = this.viseOpen ? (lathe ? 'Clamp with Close chuck first. ' : 'Clamp with Close vise first. ') : ''
    return collision + close + (this.homed ? this.raiseHint : 'Home the machine with POWER UP.')
  }
  protected get raiseHint(): string {
    return isLathe(this.spec) ? 'Retract the turret with +X or +Z in HANDLE JOG.' : 'Raise the tool with +Z in HANDLE JOG.'
  }
  toggleVise() {
    const reason = this.setupBlock()
    if (reason) return this.inform(reason)
    this.viseOpen = !this.viseOpen
    this.notice = ''
    this.changed()
    return true
  }
  replaceStock(blank: Blank) {
    const reason = this.setupBlock(blank)
    if (reason) return this.inform(reason)
    if (!this.viseOpen) return this.inform(isLathe(this.spec) ? 'Open the chuck first' : 'Open the vise first')
    this.stock = isLathe(this.spec)
      ? new LatheStock(blank, this.stock.generation + 1, this.spec)
      : new Stock(blank, this.stock.generation + 1, this.spec)
    this.viseOpen = false
    this.clearRun()
    this.elapsed = 0
    this.status = this.homed ? 'ready' : 'unhomed'
    this.changed()
    return true
  }
  // Explicit simulator action, separate from the pendant RESET key. It must
  // not bypass the E-stop, a powered-off controller or a suspended program.
  protected powerOnModal() {
    return initialModal(this.spec)
  }
  protected restoreSetup() {
    if (this.active || this.emergency || !this.powered) return false
    this.reset()
    this.homed = true
    this.status = 'ready'
    this.modal = this.powerOnModal()
    this.machine = defaultPosition(this.spec)
    this.operatorZero = { ...this.machine }
    this.offsets = initialOffsets(this.spec)
    this.stock = isLathe(this.spec)
      ? new LatheStock(defaultBlank(this.spec), this.stock.generation + 1, this.spec)
      : new Stock(defaultBlank(this.spec), this.stock.generation + 1, this.spec)
    this.viseOpen = false
    this.singleBlock = this.blockDelete = this.optionalStop = false
    this.doorOpen = false
    this.door = this.wheel = 0
    this.tailstock = this.tsDir = 0
    this.tailstockTarget = null
    this.tsRapid = false
    this.step = 2
    this.axis = 'x'
    this.parts = this.lastTime = 0
    this.runKind = 'program'
    return true
  }
  power(on: boolean) {
    if (on === this.powered) return
    this.tailstockTarget = null
    this.stopOutputs()
    this.clearRun()
    this.homed = false
    this.powered = on
    this.status = !on ? 'off' : this.emergency ? 'estop' : 'unhomed'
    this.alarm = ''
    this.display = on ? 'position' : 'program'
    this.mode = 'MEM'
    if (on && !this.emergency) this.reset()
    this.changed()
  }
  eStop(pressed = true) {
    if (pressed === this.emergency) return
    this.tailstockTarget = null
    this.stopOutputs()
    this.clearRun()
    this.emergency = pressed
    if (!pressed && this.powered) return this.stopReleased()
    this.status = this.powered ? 'estop' : 'off'
    this.changed()
  }
  protected stopReleased(): unknown {
    return this.fault('Emergency stop released. Press RESET')
  }
  toggleDoor() {
    this.doorOpen = !this.doorOpen
    this.jogDir = 0
    if (this.doorOpen) {
      if (this.running && !this.isGraphics) this.hold('door')
      if (this.active && this.doorSpindle === null) {
        this.doorSpindle = this.modal.spindle
        this.pendingCoolant = this.modal.coolant
      }
      this.modal.spindle = 0
      this.modal.coolant = false
      this.auger = 0
    }
    this.changed()
  }
  hold(reason: keyof typeof HOLD = 'feed') {
    if (this.running && !this.isGraphics && this.tapping && reason === 'feed') {
      this.holdPending = reason
      this.inform('The feed hold takes effect when the tap is out of the hole')
      return
    }
    this.jogDir = 0
    this.stock.cutting = false
    if (this.running) {
      this.status = 'hold'
      this.holdReason = HOLD[reason]
      this.notice = ''
    }
    this.changed()
  }
  protected canMove(graphics = false, home = false) {
    if (!this.powered || this.emergency || this.alarm) return false
    if (!graphics && this.viseOpen)
      return this.inform(isLathe(this.spec) ? 'Close the chuck in Setup' : 'Close the vise in Setup')
    if (!home && !this.homed) return this.inform('Home the machine with POWER UP')
    if (!graphics && (this.doorOpen || this.door > 0)) return this.inform('Close the door')
    return true
  }
  protected begin(plan: Plan, kind: Controller['runKind']) {
    this.clearRun()
    this.runKind = kind
    this.plan = plan
    this.jogDir = 0
    this.status = 'run'
    this.elapsed = 0
    this.graphicsPos = { ...this.machine }
    this.coolantOverride = null
    this.changed()
    return true
  }
  start(source: string, graphics = false) {
    if (this.running) return false
    if (this.status === 'hold') {
      if (!this.canMove(this.isGraphics, this.runKind === 'home')) return false
      if (this.doorSpindle !== null) {
        this.modal.spindle = this.doorSpindle
        this.modal.coolant = this.pendingCoolant
        this.doorSpindle = null
      }
      this.status = 'run'
      this.notice = ''
      this.changed()
      return true
    }
    if (!this.canMove(graphics)) return false
    if (!graphics && this.mode !== 'MEM' && this.mode !== 'MDI')
      return this.inform('Select MEMORY or MDI to run')
    this.runSource = source
    try {
      return this.begin(
        this.compile(source, this.startPoint()),
        graphics ? 'graphics' : this.mode === 'MDI' ? 'mdi' : 'program',
      )
    } catch (e) {
      if (e instanceof ProgramError) return this.raise(e)
      throw e
    }
  }
  protected startPoint(): { line?: number } | undefined {
    return undefined
  }
  // Homing and manual tool changes run as short internal programs.
  protected manualPlan(source: string): Plan {
    return planProgram(source, this)
  }
  home(axis?: Axis, initialize = false) {
    if (this.active || !this.canMove(false, true)) return false
    this.stopOutputs()
    this.returnHomed = !axis || this.homed
    this.mode = initialize ? 'MEM' : 'ZERO'
    this.display = 'position'
    const source = isLathe(this.spec)
      ? axis
        ? 'G53 G00 ' + (axis === 'y' ? 'X' : axis.toUpperCase()) + '0.'
        : 'G53 G00 X0.\nG53 G00 Z0.'
      : axis
        ? 'G90 G80 G00 G53 ' + axis.toUpperCase() + '0.'
        : 'G90 G80 G53 G00 Z0.\nG53 G00 X0. Y0.'
    return this.begin(this.manualPlan(source), 'home')
  }
  changeTool(index: number) {
    if (this.active || !this.canMove()) return false
    if (index < 1 || index > this.spec.pockets || !Number.isInteger(index))
      return this.inform('Select T1 to T' + this.spec.pockets)
    if (index === this.modal.tool) return this.inform('T' + index + ' is already active')
    this.stopOutputs()
    const cmd = isLathe(this.spec) ? 'T' + pad(index) + pad(index) : 'T' + index + ' M06'
    return this.begin(this.manualPlan(cmd), 'atc')
  }
  manualSpindle(direction: Modal['spindle'], rpm = this.modal.rpm || 1000) {
    if (this.active) return this.inform('Press RESET to end the program first')
    if (direction && !this.canMove()) return false
    if (direction && !this.modal.tool) return this.inform('Load a tool first')
    if (direction && (!(rpm > 0) || rpm > this.spec.maxRpm))
      return this.inform('Spindle speed must be 1 to ' + this.spec.maxRpm + ' rpm')
    if (direction) this.modal.rpm = rpm
    this.modal.spindle = direction
    this.changed()
    return true
  }
  toggleCoolant() {
    if (!this.canMove() || this.toolChange || this.isGraphics) return
    this.modal.coolant = !this.modal.coolant
    if (this.active) this.coolantOverride = this.modal.coolant
    this.changed()
  }
  selectAxis(axis: Axis, direction: number) {
    if (!this.jogging || this.active) return this.inform('Select HANDLE JOG')
    this.axis = axis
    this.handle = 'axis'
    if (!this.canMove()) return false
    this.jogDir = direction
    this.jogDelay = 0.23
    const result = this.jog(this.spec.steps[this.step] * direction)
    this.changed()
    return result
  }
  releaseAxis() {
    this.jogDir = 0
    this.stock.cutting = false
    this.changed()
  }
  jog(delta: number) {
    if (!this.jogging || this.active || !this.canMove()) return false
    const a = this.axis
    const value = this.commanded[a] + delta
    const end = clamp(value, -this.spec.travel[a], 0)
    const result = this.travel({ ...this.commanded, [a]: end }, true)
    if (value !== end) {
      this.jogDir = 0
      this.overtravel(a, value > 0)
    }
    return result
  }
  protected overtravel(axis: Axis, _positive: boolean) {
    this.inform(axis.toUpperCase() + ' axis travel limit')
  }
  spin(steps: number) {
    if (!this.powered || this.emergency) return
    this.wheel += steps
    if (this.handle === 'feed') this.feedOverride = clamp(this.feedOverride + steps, 1, 200)
    else if (this.handle === 'spindle') this.spindleOverride = clamp(this.spindleOverride + steps, 1, 150)
    else if (this.handle === 'axis' && this.jogging) this.jog(steps * this.spec.steps[this.step])
    this.changed()
  }
  protected travel(to: Point, feed: boolean, clear = false): boolean {
    if (clear) {
      this.machine = { ...to }
      return true
    }
    const fromTip = this.physical
    const toTip = tip(to, this.modal.tool, this.stock.origin, this.spec)
    const result =
      this.stock instanceof LatheStock
        ? this.stock.sweep(
            fromTip,
            toTip,
            this.modal.tool,
            feed && !!this.rpm,
            this.segment?.threadPitch ?? 0,
            this.tailstock > 0.85,
          )
        : this.stock.sweep(fromTip, toTip, this.modal.tool, feed && !!this.rpm)
    if (result) {
      for (const a of AXES) this.machine[a] += (to[a] - this.machine[a]) * result.at
      return this.fault(
        result.reason + (feed ? ' · check the tool and spindle' : ' · check the rapid move'),
        this.block?.line ?? null,
        this.block?.program,
      )
    }
    this.machine = { ...to }
    return true
  }
  protected enterBlock() {
    const b = this.block!
    if (!this.isGraphics) {
      const toolChange = b.segments.some((s) => s.kind === 'atc')
      const { tool, h } = this.modal
      if (b.m === 6 || b.m === 8 || b.m === 9) this.coolantOverride = null
      if (b.m === 10) this.viseOpen = false
      if (b.m === 11) this.viseOpen = true
      if (b.m === 21) this.tailstockTarget = 1
      if (b.m === 22) this.tailstockTarget = 0
      this.modal = { ...b.modal, coolant: this.coolantOverride ?? b.modal.coolant }
      if (toolChange) Object.assign(this.modal, { tool, h })
      if (b.writes) this.writeOffsets(b.writes)
    }
    this.blockStarted = true
  }
  private writeOffsets(writes: OffsetWrite[]) {
    // New arrays let views that compare by identity notice the change.
    const { offsets } = this
    for (const w of writes)
      if (w.table === 'tool') offsets.tools[w.index] = { ...offsets.tools[w.index], [w.field]: w.value }
      else if (w.index < 0) offsets.ext = { ...w.value }
      else offsets.work[w.index] = { ...w.value }
  }
  protected programEnd() {
    this.modal.cycle = undefined
  }
  private finishBlock() {
    const { stop, segments, modal } = this.block!
    // Tapping and boring cycles change the spindle on the way.
    if (!this.isGraphics && segments.some((seg) => seg.spindle !== undefined))
      this.modal.spindle = modal.spindle
    this.blockStarted = false
    this.segmentIndex = 0
    this.fraction = 0
    this.stock.cutting = false
    const last = this.blockIndex + 1 === this.plan!.blocks.length
    if (last && stop !== 'end') {
      const { fault, loop } = this.plan!
      if (fault) return void this.raise(fault)
      if (loop && !this.isGraphics) return this.restart(loop)
    }
    if (stop === 'end' || last) {
      if (this.runKind === 'home') this.homed = this.returnHomed
      if (this.runKind === 'program' || (this.runKind === 'mdi' && stop === 'end')) {
        this.stopOutputs()
        this.programEnd()
        this.lastTime = this.elapsed
        if (this.runKind === 'program' && stop === 'end') this.parts++
      }
      this.status = !this.homed ? 'unhomed' : this.runKind === 'program' ? 'complete' : 'ready'
      if (this.runKind !== 'program') this.clearRun()
      return
    }
    this.blockIndex++
    if (this.runKind === 'program' || this.runKind === 'mdi' || this.isGraphics) {
      if (stop === 'pause' || (stop === 'optional' && this.optionalStop)) {
        if (!this.isGraphics) {
          this.modal.spindle = 0
          this.modal.coolant = false
          this.coolantOverride = null
        }
        this.hold(stop)
      } else if (this.singleBlock) this.hold('block')
    }
  }
  // M99 in a main program. Plan it again from the present state and wait for
  // the next tick, so an empty loop cannot block the page.
  private restart(from: { sequence?: number }) {
    this.looped = true
    try {
      const plan = this.compile(this.runSource, from)
      this.plan = plan
      this.blockIndex = this.segmentIndex = this.fraction = this.nominalElapsed = 0
      if (this.singleBlock) this.hold('block')
    } catch (e) {
      if (!(e instanceof ProgramError)) throw e
      this.raise(e)
    }
  }
  protected toolChanged(tool: number) {
    this.modal.tool = this.modal.h = tool
  }
  private advance(segment: Segment, dt: number) {
    const rate =
      segment.kind === 'rapid'
        ? this.rapidOverride / 100
        : segment.kind === 'feed'
          ? Math.min(this.feedRate(segment), this.spec.maxFeed / this.block!.modal.feed)
          : 1
    if (segment.spindle !== undefined && !this.isGraphics) this.modal.spindle = segment.spindle
    const duration = segment.seconds / rate
    const used = Math.min(dt, (1 - this.fraction) * duration)
    this.nominalElapsed += used * rate
    this.elapsed += used
    this.fraction = Math.min(1, this.fraction + used / duration)
    const done = this.fraction >= 1 - 1e-9
    if (segment.kind === 'feed' || segment.kind === 'rapid') {
      const pos = { ...segment.to }
      if (!done)
        for (const a of AXES) pos[a] = segment.from[a] + (segment.to[a] - segment.from[a]) * this.fraction
      if (this.isGraphics) this.graphicsPos = pos
      else if (!this.travel(pos, segment.kind === 'feed', segment.clear)) return 0
    }
    if (done) {
      if (!this.isGraphics && segment.kind === 'atc') this.toolChanged(segment.tool)
      this.segmentIndex++
      this.fraction = 0
      if (this.holdPending && !this.tapping) {
        const reason = this.holdPending
        this.holdPending = null
        this.hold(reason)
      }
    }
    return used
  }
  // Advance the simulation clock. The caller supplies real time, excluding hidden tabs.
  tick(seconds: number) {
    let dirty = false
    if (this.notice && Date.now() > this.noticeUntil) {
      this.notice = ''
      dirty = true
    }
    if (this.door !== Number(this.doorOpen)) {
      this.door = clamp(this.door + (this.doorOpen ? 1 : -1) * seconds * 1.65, 0, 1)
      dirty = true
    }
    if (this.tsDir || this.tailstockTarget !== null) {
      const rate = (this.tsRapid || this.tailstockTarget !== null ? 1.1 : 0.42) * seconds
      if (this.tailstockTarget !== null) {
        const diff = this.tailstockTarget - this.tailstock
        if (Math.abs(diff) <= rate) {
          this.tailstock = this.tailstockTarget
          this.tailstockTarget = null
        } else this.tailstock += Math.sign(diff) * rate
      } else {
        this.tailstock = clamp(this.tailstock + this.tsDir * rate, 0, 1)
      }
      dirty = true
    }
    if (this.jogDir) {
      // One pulse immediately, then continuous feed only after a held key.
      const held = Math.max(0, seconds - this.jogDelay)
      this.jogDelay = Math.max(0, this.jogDelay - seconds)
      if (held) this.jog((this.jogDir * this.jogFeed * Math.min(held, 0.12)) / 60)
      dirty = true
    }
    if (this.running) {
      let dt = seconds * this.speed
      // A bounded batch also handles long sequences of non-motion commands.
      for (let i = 0; i < 4000 && dt > 0 && this.running; i++) {
        if (!this.blockStarted) this.enterBlock()
        if (!this.running) break
        if (this.segment) dt -= this.advance(this.segment, dt)
        if (this.running && !this.segment) this.finishBlock()
        if (this.looped) {
          this.looped = false
          break
        }
      }
      dirty = true
    }
    if (dirty && (!this.running || performance.now() - this.lastTickUpdate > 45)) {
      this.lastTickUpdate = performance.now()
      this.changed()
    }
  }
}
