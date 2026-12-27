import {
  AXES,
  clamp,
  fmt,
  ICUT4000,
  initialModal,
  initialOffsets,
  pad,
  point,
  subtract,
  toolLength,
  wcsName,
  type Axis,
  type Modal,
  type Point,
  type ToolOffset,
} from '../cnc/machine'
import type { Plan, ProgramError, Segment } from '../cnc/planner'
import type { NCProgram } from '../cnc/programs'
import type { Mode } from '../cnc/types'
import { Operator } from '../panel/operator'
import { alarmText, ALARMS } from './alarms'
import { inertKeys, modeKeys, multipliers } from './keys'
import { EXTRA_WCS, planFanuc, programNumber, TOOL_OFFSETS } from './planner'
import {
  alterWord,
  deleteBlock,
  deleteWord,
  insertWords,
  normalize,
  programWords,
  type Edited,
  type Word,
} from './words'

export type ScreenName = 'pos' | 'prog' | 'ofs' | 'sys' | 'msg' | 'graph'
type Tabs = {
  pos: 'abs' | 'rel' | 'all' | 'hndl' | 'mon'
  prog: 'program' | 'folder' | 'next' | 'check'
  ofs: 'offset' | 'setting' | 'work'
  sys: 'param' | 'dgnos'
  msg: 'alarm' | 'msg' | 'history'
  graph: 'graph'
}
export type SoftKey = { label: string; on?: boolean; run: () => unknown }

export const toolFields = ['length', 'wear', 'diameter', 'diaWear'] as const
const screens: Record<string, ScreenName> = {
  POS: 'pos',
  PROG: 'prog',
  'OFS/SET': 'ofs',
  SYSTEM: 'sys',
  MESSAGE: 'msg',
  GRAPH: 'graph',
}
export const OFFSET_ROWS = 8
export const WORK_ROWS = 4

function fanucOffsets() {
  const { work, tools } = initialOffsets(ICUT4000)
  const empty = (): ToolOffset => ({ length: 0, wear: 0, diameter: 0, diaWear: 0 })
  return {
    ext: point(),
    work: [...work, ...Array.from({ length: EXTRA_WCS }, () => point())],
    tools: Array.from({ length: TOOL_OFFSETS }, (_, i) => tools[i] ?? empty()),
  }
}

const withoutTape = (text: string) => text.replace(/^[ \t]*%.*(\n|$)/gm, '').trimEnd()
export class FanucPanel extends Operator {
  screen: ScreenName = 'pos'
  tabs: Tabs = { pos: 'abs', prog: 'program', ofs: 'offset', sys: 'param', msg: 'alarm', graph: 'graph' }
  operation = false
  shift = false
  // Lower case letters, which are only entered inside a comment.
  lower = false
  word = 0
  row = 0
  column = 0
  detail = ''
  // Simulated settings: parameter 3401#0 and the parameter write enable.
  calculator = false
  parameterWrite = false
  protect = false
  dryRun = false
  machineLock = false
  zLock = false
  cutSeconds = 0
  // Displayed position while an axis is locked.
  private virtual: Point | null = null
  private undoStack: { text: string; cursor: number; word: number }[] = []

  constructor(samples: NCProgram[]) {
    super(
      ICUT4000,
      samples.map(({ name, text }) => ({ name, text: withoutTape(text) })),
      'icut4000-programs-v1',
    )
    this.offsets = fanucOffsets()
    this.modal = this.powerOnModal()
    this.step = 1
  }

  override get screenState() {
    return [this.screen, this.tabs[this.screen], this.operation, this.word].join()
  }
  // The % lines only frame a file. The control does not show or store them.
  override addFile(file: NCProgram) {
    super.addFile({ ...file, text: withoutTape(file.text) })
  }
  override saveEdited(text: string) {
    super.saveEdited(withoutTape(text))
  }

  // ---- machine -------------------------------------------------------------
  override get commanded() {
    return this.virtual ?? this.machine
  }
  override get jogging() {
    return this.mode === 'JOG' || this.mode === 'HND' || this.mode === 'RAPID'
  }
  get arrowJog() {
    return (this.mode === 'JOG' || this.mode === 'RAPID') && this.screen === 'pos'
  }
  get manual() {
    return this.jogging || this.mode === 'ZERO'
  }
  override get rpm() {
    if (this.tapping && this.modal.spindle) return this.modal.rpm
    return super.rpm
  }
  override get jogFeed() {
    if (this.mode === 'RAPID') return (this.spec.rapid * this.rapidOverride) / 100
    // The feed override dial also carries the jog feed scale, 0 to 2000 mm/min.
    return this.feedOverride * 10
  }
  protected override feedRate(segment: Segment) {
    if (segment.tapping) return 1
    if (this.dryRun) return (this.feedOverride * 10) / this.block!.modal.feed
    const revolution = this.modal.perRev === undefined ? 1 : this.spindleOverride / 100
    return (this.feedOverride / 100) * revolution
  }
  protected override powerOnModal(): Modal {
    return { ...initialModal(), h: 0 }
  }
  protected override resetModal() {
    const { tool, selected, metric, rpm } = this.modal
    this.modal = { ...this.powerOnModal(), tool, selected, metric, rpm }
  }
  protected override programEnd() {
    this.resetModal()
    this.cursor = this.word = 0
  }
  protected override toolChanged(tool: number) {
    this.modal.tool = tool
  }
  protected override get raiseHint() {
    return 'Raise the tool with +Z in JOG mode.'
  }
  protected override travel(to: Point, feed: boolean, clear = false) {
    if (!this.virtual) return super.travel(to, feed, clear)
    const actual = { ...this.machine }
    if (!this.machineLock) for (const a of ['x', 'y'] as const) actual[a] = to[a]
    if (!super.travel(actual, feed, clear)) return false
    this.virtual = { ...to }
    return true
  }
  protected override enterBlock() {
    if (this.virtual && !this.isGraphics && this.block!.segments.some((seg) => seg.kind === 'atc'))
      return void this.fault(
        'SIM The tool cannot change under a machine lock',
        this.block!.line,
        this.block!.program,
      )
    super.enterBlock()
  }
  private lock(key: 'machineLock' | 'zLock') {
    if (this.locked) return
    this[key] = !this[key]
    // Releasing the last lock shows the real position again.
    this.virtual = this.machineLock || this.zLock ? { ...this.commanded } : null
  }
  override toggleDoor() {
    if (this.running && !this.isGraphics)
      return void this.inform('The door is locked while the machine runs. Press FEED HOLD first')
    super.toggleDoor()
  }
  override power(on: boolean) {
    if (on === this.powered) return
    super.power(on)
    this.virtual = null
    this.machineLock = this.zLock = this.dryRun = false
    this.input = ''
    this.screen = 'pos'
    this.operation = false
    if (!on) return
    // Absolute encoders: no reference return is needed.
    this.homed = true
    if (!this.emergency) this.status = 'ready'
    this.changed()
  }
  protected override stopReleased() {
    this.resetModal()
    this.status = 'ready'
    this.changed()
  }
  override fault(message: string, line: number | null = null, program?: string) {
    this.detail = ''
    super.fault(/^(PS|OT|SW|SIM)/.test(message) ? message : 'SIM ' + message, line, program)
    this.screen = 'msg'
    this.tabs.msg = 'alarm'
    this.operation = false
    this.changed()
    return false
  }
  protected override raise(e: ProgramError) {
    this.fault(alarmText(e.code, e.message), e.line, e.program)
    const place = (e.program ?? 'MDI') + ', line ' + (e.line + 1)
    this.detail = e.code && ALARMS[e.code] ? e.message + ' · ' + place : place
    this.changed()
    return false
  }
  protected override overtravel(axis: Axis, positive: boolean) {
    const code = positive ? 'OT0500' : 'OT0501'
    this.fault(code + ' (' + axis.toUpperCase() + ') ' + ALARMS[code])
  }
  override reset() {
    if (!super.reset()) return false
    this.cursor = this.word = 0
    this.detail = ''
    return true
  }
  override tick(dt: number) {
    if (this.running && this.segment?.kind === 'feed') this.cutSeconds += dt * this.speed
    super.tick(dt)
  }
  protected override restoreSetup() {
    if (!super.restoreSetup()) return false
    this.offsets = fanucOffsets()
    this.virtual = null
    this.step = 1
    return true
  }
  protected resetPanel() {
    this.shift = this.lower = this.dryRun = this.machineLock = this.zLock = this.protect = false
    this.feedOverride = this.spindleOverride = this.rapidOverride = 100
    this.row = this.column = this.word = this.cutSeconds = 0
    this.screen = 'pos'
    this.tabs = { pos: 'all', prog: 'program', ofs: 'offset', sys: 'param', msg: 'alarm', graph: 'graph' }
    this.operation = false
  }

  // ---- programs ------------------------------------------------------------
  private findProgram = (number: number) => {
    const program = this.library.find((p) => programNumber(p.text) === number)
    return program && { name: program.name, text: program.text }
  }
  override compile(source: string, from?: { line?: number; sequence?: number }) {
    return this.plan31i(source, this.mode === 'MDI', from)
  }
  protected override manualPlan(source: string) {
    return this.plan31i(source, true)
  }
  private plan31i(source: string, open: boolean, from?: { line?: number; sequence?: number }): Plan {
    return planFanuc(
      source,
      {
        spec: this.spec,
        machine: this.commanded,
        modal: this.modal,
        offsets: this.offsets,
        blockDelete: this.blockDelete,
        calculator: this.calculator,
        open,
        name: open ? undefined : this.current.name,
        find: this.findProgram,
      },
      from,
    )
  }
  protected override get dialectKey() {
    return [this.calculator, this.library.map((p) => p.text.length + p.name), this.editCount]
  }
  private editCount = 0
  protected override startPoint() {
    // Memory operation starts at the cursor.
    return this.mode === 'MEM' && this.cursor && this.screen !== 'graph' ? { line: this.cursor } : undefined
  }
  // The program and line being executed, which may be a subprogram.
  get shown() {
    const name = this.alarmLine !== null ? this.alarmProgram : this.block?.program
    if ((this.active || this.alarmLine !== null) && name && this.mode !== 'MDI') {
      const program = this.library.find((p) => p.name === name)
      if (program) return { name, text: program.text, line: this.line }
    }
    const executing = this.active || this.alarmLine !== null
    return { name: this.fileName, text: this.source, line: executing ? this.line : this.cursor }
  }
  get programLabel() {
    if (this.mode === 'MDI') return 'O0000'
    const { name, text } = this.shown
    const number = programNumber(text)
    return number === undefined ? name.replace(/\.[^.]+$/, '') : 'O' + pad(number, 4)
  }
  setMode(mode: Mode) {
    if (this.locked) return
    if (this.status === 'complete') this.reset()
    this.jogDir = 0
    const folder = mode === 'LIST'
    const previous = this.mode
    this.mode = folder ? 'EDIT' : mode
    this.input = ''
    this.undoStack = []
    // MDI has its own program, so its cursor starts at the end.
    if (mode === 'MDI') this.toEnd()
    else if (previous === 'MDI') this.cursor = this.word = 0
    if (folder || mode === 'EDIT' || mode === 'MDI') {
      this.screen = 'prog'
      this.operation = false
      this.tabs.prog = folder ? 'folder' : 'program'
    }
    if (folder) this.listIndex = this.index
    this.changed()
  }
  override select(index: number) {
    const { mode } = this
    super.select(index)
    if (this.index !== index || this.active) return
    this.cursor = this.word = 0
    if (mode === 'EDIT') this.mode = 'EDIT'
    this.screen = 'prog'
    this.tabs.prog = 'program'
    this.changed()
  }
  private toEnd() {
    const last = programWords(this.source).at(-1)
    this.cursor = last?.line ?? 0
    this.word = last?.index ?? 0
  }
  get cursorWord(): Word | undefined {
    const words = programWords(this.source).filter((w) => w.line === this.cursor)
    return words[Math.min(this.word, words.length - 1)]
  }
  private write(next: Edited) {
    this.undoStack.push({ text: this.source, cursor: this.cursor, word: this.word })
    if (this.undoStack.length > 40) this.undoStack.shift()
    this.store(next.text)
    const words = programWords(next.text)
    const at = words.find((w) => next.at < Math.max(w.end, w.start + 1)) ?? words.at(-1)
    this.cursor = at?.line ?? 0
    this.word = at?.index ?? 0
    this.input = ''
  }
  private store(text: string) {
    this.editCount++
    if (this.mode === 'MDI') this.mdi = text
    else {
      this.current.text = text
      if (this.index >= this.samples.length) this.persist()
    }
  }
  private edit(action: 'INSERT' | 'ALTER' | 'DELETE' | 'UNDO') {
    if (this.locked) return
    if (this.mode !== 'EDIT' && this.mode !== 'MDI') return this.inform('Select EDIT or MDI')
    if (this.protect && this.mode === 'EDIT') return this.inform('WRITE PROTECT')
    const input = this.input.trim()
    const number = input.match(/^O(\d{1,8});?$/)
    if (number && action !== 'ALTER' && action !== 'UNDO') return this.programKey(action, Number(number[1]))
    if (this.screen !== 'prog') return this.inform('Press PROG first')
    const word = this.cursorWord
    if (action === 'UNDO') {
      const previous = this.undoStack.pop()
      if (!previous) return this.inform('Nothing more to undo')
      this.store(previous.text)
      this.cursor = previous.cursor
      this.word = previous.word
    } else if (action === 'DELETE') {
      if (!word) return
      if (input === ';') this.write(deleteBlock(this.source, word))
      else if (input) return this.inform('FORMAT ERROR')
      else this.write(deleteWord(this.source, word))
    } else {
      if (!input) return this.inform('Type the words first')
      this.write(
        action === 'ALTER' && word
          ? alterWord(this.source, word, this.input)
          : insertWords(this.source, word, this.input),
      )
    }
    this.changed()
  }
  private programKey(action: 'INSERT' | 'DELETE', number: number) {
    this.input = ''
    if (this.mode === 'MDI') {
      if (action !== 'DELETE' || number) return this.inform('Select EDIT to manage programs')
      this.mdi = ''
      this.cursor = this.word = 0
      this.changed()
      return
    }
    const index = this.library.findIndex((p) => programNumber(p.text) === number)
    if (action === 'DELETE') {
      if (index < 0) return this.inform('PROGRAM NOT FOUND')
      if (index < this.samples.length) return this.inform('Sample programs cannot be deleted')
      this.listIndex = index
      return this.open('erase')
    }
    if (index >= 0) return this.inform('PROGRAM NUMBER ALREADY IN USE')
    this.addFile({ name: 'O' + pad(number, 4) + '.nc', text: 'O' + pad(number, 4) })
    this.mode = 'EDIT'
    this.changed()
  }
  private search(forward: boolean) {
    const text = normalize(this.input.replace(/;/g, '')).trim()
    this.input = ''
    const program = text.match(/^O(\d{1,8})$/)
    if (program) {
      const index = this.library.findIndex((p) => programNumber(p.text) === Number(program[1]))
      return index < 0 ? this.inform('PROGRAM NOT FOUND') : this.select(index)
    }
    const words = programWords(this.source)
    const here = words.findIndex((w) => w.line === this.cursor && w.index >= this.word)
    const list = forward ? words.slice(here + 1) : words.slice(0, Math.max(0, here)).reverse()
    const bare = (value: string) => value.replace(/\s/g, '').replace(/^([A-Z])0+(?=\d)/, '$1')
    const found = text && list.find((w) => bare(w.text) === bare(text))
    if (!found) return this.inform('NOT FOUND')
    this.cursor = found.line
    this.word = found.index
    this.changed()
  }

  // ---- offsets -------------------------------------------------------------
  get relative() {
    return subtract(this.commanded, this.operatorZero)
  }
  get absolute() {
    return this.work
  }
  private number(text = this.input) {
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return NaN
    return Number(text) * (text.includes('.') || this.calculator ? 1 : 0.001)
  }
  offsetValue(row = this.row, column = this.column) {
    if (this.tabs.ofs === 'work') return (row ? this.offsets.work[row - 1] : this.offsets.ext!)[AXES[column]]
    // D registers hold the radius.
    return this.offsets.tools[row][toolFields[column]] / (column > 1 ? 2 : 1)
  }
  private putOffset(value: number, add = false) {
    if (this.locked) return
    if (!Number.isFinite(value)) return this.inform('FORMAT ERROR')
    const total = Math.round((value + (add ? this.offsetValue() : 0)) * 1e4) / 1e4
    if (Math.abs(total) > 9999) return this.inform('DATA IS OUT OF RANGE')
    if (this.status === 'complete') this.reset()
    if (this.tabs.ofs === 'work') {
      const target = this.row ? this.offsets.work[this.row - 1] : this.offsets.ext!
      target[AXES[this.column]] = total
    } else this.offsets.tools[this.row][toolFields[this.column]] = total * (this.column > 1 ? 2 : 1)
    this.input = ''
    this.changed()
  }
  // Type X0. and MEASUR: the present position reads X0 in the selected WCS.
  measureWork() {
    const match = this.input.match(/^([XYZ])(.+)$/)
    const value = match ? this.number(match[2]) : NaN
    if (!match || !this.row || !Number.isFinite(value))
      return this.inform('Type an axis and its value, such as X0.')
    const a = match[1].toLowerCase() as Axis
    const length = a === 'z' ? toolLength(this.offsets, this.modal.h) * (this.modal.lengthSign ?? 1) : 0
    this.column = AXES.indexOf(a)
    const shift = this.offsets.ext![a] + (this.modal.local?.[a] ?? 0)
    this.putOffset(this.commanded[a] - length - shift - value)
    this.notice = wcsName(53 + this.row) + ' ' + match[1] + ' measured'
  }
  // Type an axis and INP.C.: the relative position becomes the offset.
  inputRelative() {
    const axis = this.input.toLowerCase() as Axis
    if (!AXES.includes(axis)) return this.inform('Type an axis letter, such as Z')
    this.putOffset(this.relative[axis])
  }
  private numberSearch() {
    const n = parseInt(this.input.replace(/^[A-Z]+/, ''), 10)
    const rows = this.rows
    const index = this.screen === 'ofs' && this.tabs.ofs === 'work' ? n : n - 1
    if (this.screen === 'sys') {
      const found = this.parameters.findIndex((p) => parseInt(p.number) === n)
      if (found < 0) return this.inform('PARAMETER NOT SHOWN HERE')
      this.row = found
    } else if (!Number.isInteger(index) || index < 0 || index >= rows) return this.inform('FORMAT ERROR')
    else this.row = index
    this.input = ''
    this.changed()
  }
  private get rows() {
    if (this.screen === 'ofs')
      return this.tabs.ofs === 'offset'
        ? TOOL_OFFSETS
        : this.tabs.ofs === 'work'
          ? 1 + 6 + EXTRA_WCS
          : this.settings.length
    if (this.screen === 'sys') return this.parameters.length
    if (this.screen === 'prog' && this.tabs.prog === 'folder') return this.library.length
    return 1
  }

  // ---- settings and parameters ----------------------------------------------
  get settings(): { label: string; value: number; hint: string; set?: (value: number) => unknown }[] {
    return [
      {
        label: 'PARAMETER WRITE',
        value: Number(this.parameterWrite),
        hint: '0:OFF 1:ON',
        set: (v) => {
          if (this.protect && v) return this.inform('WRITE PROTECT')
          const enable = !!v && !this.parameterWrite
          this.parameterWrite = !!v
          if (enable) this.fault('SW0100 ' + ALARMS.SW0100)
        },
      },
      {
        label: 'INPUT UNIT',
        value: Number(!this.modal.metric),
        hint: '0:MM 1:INCH',
        set: (v) => (this.modal.metric = !v),
      },
      {
        label: 'INTERIOR LIGHT',
        value: Number(this.light),
        hint: '0:OFF 1:ON',
        set: (v) => (this.light = !!v),
      },
      {
        label: 'OPERATION SOUND',
        value: Number(this.sound),
        hint: '0:OFF 1:ON',
        set: (v) => (this.sound = !!v),
      },
      {
        label: '3D TOOLPATH',
        value: Number(this.showPath),
        hint: '0:OFF 1:ON',
        set: (v) => (this.showPath = !!v),
      },
    ]
  }
  get parameters(): { number: string; name: string; value: string; set?: (value: number) => void }[] {
    const { travel, rapid, maxRpm } = this.spec
    return [
      {
        number: '3401#0 DPI',
        name: '0:X10=0.01 1:X10=10',
        value: String(Number(this.calculator)),
        set: (v) => (this.calculator = !!v),
      },
      ...AXES.map((a) => ({ number: '1320 ' + a.toUpperCase(), name: 'Stroke limit +', value: fmt(0) })),
      ...AXES.map((a) => ({
        number: '1321 ' + a.toUpperCase(),
        name: 'Stroke limit −',
        value: fmt(-travel[a]),
      })),
      { number: '1420', name: 'Rapid traverse rate', value: fmt(rapid, 0) },
      { number: '1423', name: 'Jog feed at 100 %', value: '1000' },
      { number: '3741', name: 'Max spindle speed', value: String(maxRpm) },
      { number: '5114', name: 'G73 retract', value: fmt(1) },
      { number: '5115', name: 'G83 clearance', value: fmt(1) },
    ]
  }
  private setValue(value: number) {
    if (this.locked) return
    if (value !== 0 && value !== 1) return this.inform('FORMAT ERROR')
    if (this.screen === 'sys') {
      const item = this.parameters[this.row]
      if (!item.set) return this.inform('This parameter is fixed in the simulator')
      if (!this.parameterWrite) return this.inform('WRITE PROTECT')
      item.set(value)
    } else {
      if (this.mode !== 'MDI' && !this.row) return this.inform('Select MDI to change PARAMETER WRITE')
      this.settings[this.row].set?.(value)
    }
    this.input = ''
    this.editCount++
    this.changed()
  }
  get diagnosis(): [string, string, boolean][] {
    const seg = this.running ? this.segment : undefined
    const moving = seg?.kind === 'feed' || seg?.kind === 'rapid'
    return [
      ['0000', 'WAITING FOR FIN SIGNAL', seg?.kind === 'atc'],
      ['0002', 'MOTION', moving || !!this.jogDir],
      ['0003', 'DWELL', seg?.kind === 'dwell'],
      ['0005', 'FEEDRATE OVERRIDE 0%', !this.feedOverride && !this.manual],
      ['0006', 'JOG FEEDRATE OVERRIDE 0%', !this.feedOverride && this.manual],
      ['0008', 'INTERLOCK / START LOCK', this.doorOpen || this.viseOpen],
      ['0010', 'SPINDLE SPEED ZERO', !this.rpm],
      ['0013', 'MACHINE LOCK', this.machineLock || this.zLock],
    ]
  }

  // ---- keys ------------------------------------------------------------------
  show(screen: ScreenName) {
    this.cancelJog()
    const list = this.chapters[screen]
    if (this.screen === screen) {
      // Pressing the same function key steps through its chapters.
      const at = list.findIndex(([, tab]) => tab === this.tabs[screen])
      this.chapter(screen, list[(at + 1) % list.length][1])
      return
    }
    this.screen = screen
    this.enterChapter()
  }
  private readonly chapters: Record<ScreenName, [string, string][]> = {
    pos: [
      ['ABSOLUTE', 'abs'],
      ['RELATIVE', 'rel'],
      ['ALL', 'all'],
      ['HANDLE', 'hndl'],
      ['MONITOR', 'mon'],
    ],
    prog: [
      ['PROGRAM', 'program'],
      ['FOLDER', 'folder'],
      ['NEXT', 'next'],
      ['CHECK', 'check'],
    ],
    ofs: [
      ['OFFSET', 'offset'],
      ['SETTING', 'setting'],
      ['WORK', 'work'],
    ],
    sys: [
      ['PARAM', 'param'],
      ['DGNOS', 'dgnos'],
    ],
    msg: [
      ['ALARM', 'alarm'],
      ['MSG', 'msg'],
      ['HISTORY', 'history'],
    ],
    graph: [['GRAPH', 'graph']],
  }
  private chapter(screen: ScreenName, tab: string) {
    Object.assign(this.tabs, { [screen]: tab })
    this.enterChapter()
  }
  private enterChapter() {
    this.input = ''
    this.operation = false
    this.row = this.column = 0
    if (this.screen === 'ofs' && this.tabs.ofs === 'work') this.row = this.modal.wcs - 53
    if (this.screen === 'ofs' && this.tabs.ofs === 'offset') this.row = Math.max(0, this.modal.tool - 1)
    if (this.screen === 'prog' && this.tabs.prog === 'folder') this.listIndex = this.index
    this.changed()
  }
  // Five keys belong to the position half and five to the other half, which
  // shows the program while the position half is active.
  get softKeys(): (SoftKey | null)[] {
    const keys: (SoftKey | null)[] = this.chapters.pos.map(([label, tab]) => ({
      label,
      on: this.tabs.pos === tab,
      run: () => {
        Object.assign(this.tabs, { pos: tab })
        this.changed()
      },
    }))
    if (this.operation) return [...keys, ...this.operations]
    const left = this.screen === 'pos'
    const right = left ? 'prog' : this.screen
    for (const [label, tab] of this.chapters[right])
      keys.push({
        label: label === 'PROGRAM' && this.mode === 'MDI' ? 'MDI' : label,
        on: (left ? 'program' : this.tabs[right]) === tab,
        run: () => {
          this.screen = right
          this.chapter(right, tab)
        },
      })
    while (keys.length < 9) keys.push(null)
    if (this.operations.length)
      keys.push({
        label: '(OPRT)',
        run: () => {
          this.operation = true
          this.changed()
        },
      })
    return keys
  }
  private get operations(): SoftKey[] {
    const key = (label: string, run: () => unknown, on?: boolean): SoftKey => ({ label, run, on })
    const input = key('INPUT', () => this.confirm())
    const search = key('NO.SRH', () => this.numberSearch())
    const flags = [key('ON:1', () => this.setValue(1)), key('OFF:0', () => this.setValue(0))]
    switch (this.screen) {
      case 'pos':
        return [
          key('PRESET', () => this.preset()),
          key('ORIGIN', () => {
            this.operatorZero = { ...this.commanded }
            this.changed()
          }),
          key('PTSPRE', () => {
            this.parts = 0
            this.changed()
          }),
          key('RUNPRE', () => {
            this.cutSeconds = this.lastTime = 0
            this.changed()
          }),
        ]
      case 'prog':
        if (this.tabs.prog === 'folder')
          return [
            key('MAIN PRG', () => this.select(this.listIndex)),
            key('NEW', () => {
              if (this.locked) return
              const used = new Set(this.library.map((p) => programNumber(p.text)))
              let n = 1
              while (used.has(n)) n++
              const o = 'O' + pad(n, 4)
              this.tempFile = { name: o + '.nc', text: '%\n' + o + '\nG90 G21 G54\n\nM30\n%' }
              this.open('editor')
            }),
            key('READ', () => this.open('programs')),
            key('DELETE', () => {
              if (this.locked) return
              if (this.protect) return this.inform('WRITE PROTECT')
              if (this.listIndex < this.samples.length)
                return this.inform('Sample programs cannot be deleted')
              this.open('erase')
            }),
          ]
        if (this.tabs.prog !== 'program') return []
        return [
          key('SRH↓', () => this.search(true)),
          key('SRH↑', () => this.search(false)),
          key('REWIND', () => {
            if (this.locked) return
            this.cursor = this.word = 0
            this.changed()
          }),
          key('UNDO', () => this.edit('UNDO')),
          key('EDITOR', () => {
            if (!this.locked) this.open('editor')
          }),
        ]
      case 'ofs':
        if (this.tabs.ofs === 'setting') return [search, ...flags, input]
        return [
          search,
          this.tabs.ofs === 'work'
            ? key('MEASUR', () => this.measureWork())
            : key('INP.C.', () => this.inputRelative()),
          key('+INPUT', () => this.putOffset(this.number(), true)),
          input,
        ]
      case 'sys':
        return this.tabs.sys === 'param' ? [search, ...flags, input] : []
      case 'msg':
        return this.tabs.msg === 'history'
          ? [
              key('CLEAR', () => {
                this.history = []
                this.changed()
              }),
            ]
          : []
      case 'graph':
        return [
          key('START', () => this.draw(), this.isGraphics),
          key('STOP', () => {
            if (this.isGraphics) this.reset()
          }),
        ]
    }
  }
  // Draw the program without moving the axes.
  draw() {
    if (this.active) return this.inform('Finish or reset the program first')
    if (this.mode !== 'MEM' && this.mode !== 'MDI') return this.inform('Select MEM or MDI')
    return this.start(this.source, true)
  }
  private preset() {
    const match = this.input.match(/^([XYZ])(.*)$/)
    const value = match ? (match[2] ? this.number(match[2]) : 0) : NaN
    if (!match || !Number.isFinite(value)) return this.inform('Type an axis and its value, such as X0.')
    const a = match[1].toLowerCase() as Axis
    this.operatorZero = { ...this.operatorZero, [a]: this.commanded[a] - value }
    this.input = ''
    this.changed()
  }
  softKey(index: number) {
    if (!this.powered) return
    this.notice = ''
    if (index < 0) {
      this.operation = false
      this.changed()
    } else this.softKeys[index]?.run()
  }
  type(text: string) {
    if (!this.powered) return
    const list = this.screen === 'prog' && this.tabs.prog !== 'program'
    if (list) this.tabs.prog = 'program'
    const comment = this.lower && /\([^)]*$/.test(this.input)
    this.input = (this.input + (comment ? text.toLowerCase() : text.toUpperCase())).slice(0, 128)
    this.shift = false
    this.changed()
  }
  confirm(): unknown {
    if (this.screen === 'ofs' && this.tabs.ofs !== 'setting') return this.putOffset(this.number())
    if (this.screen === 'ofs' || (this.screen === 'sys' && this.tabs.sys === 'param'))
      return this.setValue(this.input ? Number(this.input) : NaN)
    if (this.screen === 'prog' && this.tabs.prog === 'folder' && !this.input)
      return this.select(this.listIndex)
    if (this.screen === 'pos' && /^[XYZ]/.test(this.input)) return this.preset()
    return this.inform('FORMAT ERROR')
  }
  private moveCursor(key: string) {
    const back = key === 'UP' || key === 'LEFT' || key === 'PAGE UP' || key === 'HOME'
    const page = key.startsWith('PAGE')
    if (this.screen === 'ofs' || this.screen === 'sys') {
      const size = this.tabs.ofs === 'work' && this.screen === 'ofs' ? WORK_ROWS : OFFSET_ROWS
      const n = key === 'HOME' || key === 'END' ? Infinity : page ? size : 1
      const columns =
        this.screen === 'sys' || this.tabs.ofs === 'setting' ? 1 : this.tabs.ofs === 'work' ? 3 : 4
      if (key === 'LEFT' || key === 'RIGHT')
        this.column = clamp(this.column + (back ? -1 : 1), 0, columns - 1)
      else this.row = clamp(this.row + (back ? -n : n), 0, this.rows - 1)
    } else if (this.screen === 'prog' && this.tabs.prog === 'folder')
      this.listIndex = clamp(this.listIndex + (back ? -1 : 1) * (page ? 8 : 1), 0, this.library.length - 1)
    else if (this.screen === 'prog' && this.input && (key === 'UP' || key === 'DOWN')) {
      if (!this.locked) this.search(key === 'DOWN')
      return
    } else if (this.screen === 'prog' && !this.active) {
      const words = programWords(this.source)
      const last = words.at(-1)?.line ?? 0
      if (key === 'LEFT' || key === 'RIGHT') {
        const here = words.findIndex((w) => w.line === this.cursor && w.index === this.word)
        const next = words[clamp(here + (back ? -1 : 1), 0, words.length - 1)]
        this.cursor = next?.line ?? 0
        this.word = next?.index ?? 0
      } else {
        const n = key === 'HOME' || key === 'END' ? Infinity : page ? 10 : 1
        this.cursor = clamp(this.cursor + (back ? -n : n), 0, last)
        this.word = 0
      }
    }
    this.changed()
  }
  rotate(steps: number) {
    if (!this.powered || this.emergency) return
    this.wheel += steps
    if (this.mode === 'HND' && !this.active) this.jog(steps * this.spec.steps[this.step])
    this.changed()
  }
  override selectAxis(axis: Axis, direction: number) {
    this.notice = ''
    if (this.active || !this.manual) return this.inform('Select JOG/H or REF')
    this.axis = axis
    if (this.mode === 'HND') {
      this.changed()
      return true
    }
    if (!this.canMove()) return false
    if (this.mode === 'ZERO') {
      if (direction < 0) return this.inform('Use the + key for the reference return')
      return this.home(axis)
    }
    this.jogDir = direction
    this.jogDelay = 0
    this.changed()
    return true
  }
  override home(axis?: Axis) {
    const { screen } = this
    const result = super.home(axis)
    this.screen = screen
    return result
  }
  dial(which: 'feedOverride' | 'spindleOverride', change: number) {
    if (!this.powered) return
    this[which] = clamp(this[which] + change, 0, which === 'feedOverride' ? 200 : 150)
    this.changed()
  }
  override cycle() {
    if (this.mode === 'MDI' && !this.active && !this.mdi.trim())
      return void this.inform(
        this.input ? 'Press INSERT to enter the block' : 'Type a block, then press INSERT',
      )
    if (this.mode !== 'MEM' && this.mode !== 'MDI' && !this.active)
      return void this.inform('Select MEM or MDI to run')
    super.cycle()
  }
  press(key: string): unknown {
    this.notice = ''
    if (key === 'POWER ON' || key === 'POWER OFF') return this.power(key === 'POWER ON')
    if (key === 'EMERGENCY STOP') {
      this.dialog = null
      this.eStop(!this.emergency)
      return
    }
    if (key === 'HELP') return this.open('help')
    if (!this.powered) return this.inform('')
    // The screens stay available during an emergency stop.
    if (screens[key]) return this.show(screens[key])
    if (key === 'F1') return this.open('programs')
    if (key === 'F2') return this.locked || this.open('editor')
    if (key === 'F3') return this.toggleSetting(1)
    if (key === 'F4') return this.open('screen')
    if (key === 'ESC') {
      if (this.input) this.input = ''
      else this.operation = false
      this.shift = false
      return this.changed()
    }
    if (key === 'TAB') return this.moveCursor('RIGHT')
    if (key === 'ABC/abc') this.lower = !this.lower
    else if (key === 'SHIFT') this.shift = !this.shift
    else if (key === 'CAN' || key === 'CANCEL') {
      this.input = this.input.slice(0, -1)
      this.shift = false
    } else if (['UP', 'DOWN', 'LEFT', 'RIGHT', 'PAGE UP', 'PAGE DOWN', 'HOME', 'END'].includes(key))
      return this.moveCursor(key)
    else if (key === 'EOB' || key === ';') return this.type(';')
    else if (key === 'SP' || key === 'SPACE') return this.type(' ')
    else if (key.length === 1) return this.type(key)
    else if (this.emergency) return this.inform('Release the emergency stop')
    else if (key === 'RESET' || key === 'PANEL RESET') {
      this.input = ''
      this.shift = false
      this.reset()
    } else if (key === 'FEED HOLD') return this.hold()
    else if (key === 'CYCLE START') return this.cycle()
    else if (key === 'INPUT') return this.confirm()
    // The Enter key of the computer does what the current screen needs.
    else if (key === 'ENTER') {
      const program = this.screen === 'prog' && this.tabs.prog === 'program'
      return program && this.input ? this.edit('INSERT') : this.confirm()
    } else if (key === 'INSERT' || key === 'ALTER' || key === 'DELETE') return this.edit(key)
    else if (modeKeys[key]) return this.setMode(modeKeys[key])
    else if (key === 'JOG/H')
      return this.setMode(this.mode === 'JOG' || this.mode === 'RAPID' ? 'HND' : 'JOG')
    else if (key === 'RAPID') {
      if (!this.jogging) return this.inform('Select JOG/H first')
      return this.setMode(this.mode === 'RAPID' ? 'JOG' : 'RAPID')
    } else if (key === 'S BLOCK') this.singleBlock = !this.singleBlock
    else if (key === 'OPT STOP') this.optionalStop = !this.optionalStop
    else if (key === 'BL SKIP') {
      if (this.active) return this.inform('Set block delete before starting the program')
      this.blockDelete = !this.blockDelete
    } else if (key === 'DRY RUN') this.dryRun = !this.dryRun
    else if (key === 'MC LOCK') this.lock('machineLock')
    else if (key === 'Z LOCK') this.lock('zLock')
    else if (key === 'PROTECT KEY') this.protect = !this.protect
    else if (key === 'LIGHT') this.light = !this.light
    else if (key === 'DOOR') return this.toggleDoor()
    else if (key === 'FLOOD') return this.toggleCoolant()
    else if (key === 'CHIP') {
      if (!this.auger && (!this.ok || this.doorOpen)) return this.inform('Check the door and machine state')
      this.auger = this.auger ? 0 : 1
    } else if (key === 'SP START' || key === 'SP STOP' || key === 'ORT') {
      if (!this.manual) return this.inform('Select JOG/H or REF')
      const done = this.manualSpindle(key === 'SP START' ? 1 : 0)
      if (done && key === 'ORT') this.inform('Spindle oriented')
      return done
    } else if (key === 'MAG -' || key === 'MAG +') {
      if (!this.manual) return this.inform('Select JOG/H or REF')
      const { pockets } = this.spec
      const tool = this.modal.tool || pockets
      return this.changeTool(((tool + (key === 'MAG +' ? 0 : -2) + pockets) % pockets) + 1)
    } else if (/^RAPID \d+%$/.test(key)) this.rapidOverride = parseInt(key.slice(6))
    else if (multipliers.includes(key)) this.step = multipliers.indexOf(key)
    else if (/^AXIS [XYZ]$/.test(key)) this.axis = key[5].toLowerCase() as Axis
    else if (/^[+-][XYZ]$/.test(key)) {
      // A click without a held pointer moves a small step.
      const axis = key[1].toLowerCase() as Axis
      const direction = key[0] === '+' ? 1 : -1
      if (!this.selectAxis(axis, direction) || !this.jogDir) return
      this.jog(direction * (this.mode === 'RAPID' ? 1 : 0.1))
      this.releaseAxis()
    } else if (/^[+-][45]$/.test(key)) return this.inform('Axis ' + key[1] + ' is not fitted')
    else return this.inform((inertKeys[key] ?? 'This key') + ' is not simulated')
    this.changed()
  }
  keyActive(key: string) {
    if (!this.powered) return false
    if (screens[key]) return screens[key] === this.screen
    if (key === 'SHIFT') return this.shift
    if (key === 'ABC/abc') return this.lower
    if (key === 'PROTECT KEY') return this.protect
    if (key === 'POWER ON') return true
    if (this.emergency) return false
    if (modeKeys[key]) return modeKeys[key] === this.mode
    if (/^RAPID \d+%$/.test(key)) return this.rapidOverride === parseInt(key.slice(6))
    if (multipliers.includes(key)) return this.step === multipliers.indexOf(key)
    if (/^AXIS [XYZ]$/.test(key)) return this.axis === key[5].toLowerCase()
    switch (key) {
      case 'JOG/H':
        return this.jogging
      case 'RAPID':
        return this.mode === 'RAPID'
      case 'S BLOCK':
        return this.singleBlock
      case 'BL SKIP':
        return this.blockDelete
      case 'OPT STOP':
        return this.optionalStop
      case 'DRY RUN':
        return this.dryRun
      case 'MC LOCK':
        return this.machineLock
      case 'Z LOCK':
        return this.zLock
      case 'DOOR':
        return this.doorOpen
      case 'FLOOD':
        return this.modal.coolant
      case 'LIGHT':
        return this.light
      case 'CHIP':
        return this.auger !== 0
      case 'SP START':
        return this.modal.spindle !== 0
      case 'CYCLE START':
        return this.running
      case 'FEED HOLD':
        return this.status === 'hold'
    }
    return false
  }
  // Reference lamps above the axis keys.
  atReference(axis: Axis) {
    return this.powered && !this.emergency && this.homed && this.machine[axis] > -0.001
  }
  get stateWords() {
    const seg = this.running ? this.segment : undefined
    const blockStop = this.status === 'hold' && !/hold|hidden|door/i.test(this.holdReason)
    return {
      run: this.running ? 'STRT' : this.status === 'hold' ? (blockStop ? 'STOP' : 'HOLD') : '****',
      motion: seg?.kind === 'dwell' ? 'DWL' : this.jogDir || (seg && seg.kind !== 'atc') ? 'MTN' : '***',
      fin: seg?.kind === 'atc' ? 'FIN' : '***',
      alarm: this.emergency ? 'EMG' : this.alarm ? 'ALM' : '',
    }
  }
}
