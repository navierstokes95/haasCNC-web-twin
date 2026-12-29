import { Controller } from '../cnc/controller'
import type { MachineSpec } from '../cnc/machine'
import { MAX_CHARS, type Plan } from '../cnc/planner'
import type { NCProgram } from '../cnc/programs'
import type { Dialog, Mode, View } from '../cnc/types'

function readFiles(storageKey: string): NCProgram[] {
  if (typeof window === 'undefined') return []
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || '[]')
    if (Array.isArray(value))
      return value.filter(
        (item) =>
          typeof item?.name === 'string' && typeof item?.text === 'string' && item.text.length <= MAX_CHARS,
      )
  } catch {
    /* local storage may be unavailable in private browsing */
  }
  return []
}
// Everything around the machine that does not depend on the make of control:
// the program library, dialogs, camera and simulator options.
export abstract class Operator extends Controller {
  library: NCProgram[]
  index = 0
  listIndex = 0
  mdi = ''
  input = ''
  cursor = 0
  dialog: Dialog = null
  returnDialog: Dialog = null
  view: View = 'machine'
  viewId = 0
  showPath = false
  sound = false
  hidePanel = false
  showControls = true
  tempFile: NCProgram | null = null
  private follow = false
  private cache: { key: string; text: string; plan: Plan | null } | null = null

  constructor(
    spec: MachineSpec,
    public readonly samples: NCProgram[],
    private readonly storageKey: string,
  ) {
    super(spec)
    this.library = [...samples.map((p) => ({ ...p })), ...readFiles(storageKey)]
  }
  abstract press(key: string): unknown
  abstract setMode(mode: Mode): void
  abstract rotate(steps: number): void
  abstract type(text: string): unknown
  abstract confirm(): unknown
  // The arrow keys move the axes instead of the cursor.
  abstract get arrowJog(): boolean
  protected abstract resetPanel(): void
  protected beforeCycle() {}
  // Anything else the compiled program depends on.
  protected get dialectKey(): unknown {
    return null
  }
  // Further panel state shown on the small screen of the 3D machine.
  get screenState() {
    return ''
  }
  get current() {
    return this.library[this.index]
  }
  get source() {
    return this.mode === 'MDI' ? this.mdi : this.current.text
  }
  get fileName() {
    return this.mode === 'MDI' ? 'MDI' : this.current.name
  }
  get lines() {
    return this.source.split('\n')
  }
  get preview() {
    if (this.plan && (this.active || this.status === 'complete')) return this.plan
    if (this.jogDir) return this.cache?.plan ?? null
    const text = this.source
    const key = JSON.stringify([this.commanded, this.modal, this.offsets, this.blockDelete, this.dialectKey])
    if (!this.cache || this.cache.key !== key || this.cache.text !== text) {
      let plan: Plan | null = null
      try {
        plan = this.compile(text)
      } catch {
        /* Report errors on check/start. */
      }
      this.cache = { key, text, plan }
    }
    return this.cache.plan
  }
  protected persist() {
    if (typeof window === 'undefined') return
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.library.slice(this.samples.length)))
    } catch {
      this.inform('The browser cannot store this, so it lasts for this session only')
    }
  }
  setView(view: View) {
    this.follow = false
    this.view = view
    this.viewId++
    this.changed()
  }
  override tick(dt: number) {
    super.tick(dt)
    if (!this.active) this.follow = false
    if (this.follow && this.autoCamera && this.running && this.speed <= 10) {
      const next = this.toolAway || this.segment?.kind === 'atc' ? 'inside' : 'tool'
      if (next !== this.view) {
        this.view = next
        this.viewId++
        this.changed()
      }
    }
  }
  // The tool is too far from the part to follow it closely.
  protected get toolAway() {
    return this.physical.z > 137
  }
  open(dialog: Dialog) {
    this.cancelJog()
    if (dialog && dialog !== 'screen' && dialog !== 'keypad' && this.running) this.hold()
    this.dialog = dialog
    this.changed()
  }
  close() {
    this.cancelJog()
    this.tempFile = null
    this.dialog = this.returnDialog
    this.returnDialog = null
    this.changed()
  }
  cancelJog() {
    if (this.jogDir) this.releaseAxis()
  }
  get locked() {
    if (this.active) return !this.inform('Wait for the program to finish or press RESET first')
    return false
  }
  select(index: number) {
    if (this.locked || !this.library[index]) return
    this.index = this.listIndex = index
    this.setMode('MEM')
    this.close()
  }
  saveEdited(text: string) {
    this.current.text = text
    this.persist()
  }
  addFile(file: NCProgram) {
    if (this.locked) return
    let name = file.name.trim() || 'O00001.nc'
    if (!/\.(nc|tap|gcode|txt|cnc|ngc)$/i.test(name)) name += '.nc'
    const unique = name
    for (let i = 2; this.library.some((p) => p.name === name); i++)
      name = unique.replace(/\.[^.]+$/, ' (' + i + ')$&')
    this.library.push({ name, text: file.text })
    this.persist()
    this.select(this.library.length - 1)
  }
  erase() {
    if (this.locked) return
    if (this.mode === 'MDI') {
      this.mdi = ''
      this.cursor = 0
      this.input = ''
      this.close()
      return
    }
    if (this.listIndex < this.samples.length) return this.inform('Sample programs cannot be deleted')
    this.library.splice(this.listIndex, 1)
    this.persist()
    this.select(this.index === this.listIndex ? 0 : this.index > this.listIndex ? this.index - 1 : this.index)
  }
  toggleSetting(i: number) {
    if (i === 0) this.autoCamera = !this.autoCamera
    if (i === 1) this.showPath = !this.showPath
    if (i === 2) this.light = !this.light
    if (i === 3) this.sound = !this.sound
    this.changed()
  }
  cycle() {
    this.beforeCycle()
    const isNew = !this.active
    const graphic = this.display === 'graphics'
    if (!this.start(this.source, graphic)) return
    if (isNew && this.autoCamera && this.mode === 'MEM' && !graphic && this.view === 'machine') {
      this.setView(this.physical.z > 137 && this.speed <= 10 ? 'inside' : 'tool')
      this.follow = true
    }
  }
  get canRestore() {
    return this.powered && !this.active && !this.emergency && !this.alarm
  }
  restore() {
    if (!this.canRestore || !this.restoreSetup()) return
    this.follow = false
    this.resetPanel()
    this.listIndex = this.index
    this.setMode('MEM')
    this.setView('machine')
    this.close()
    this.inform('The machine and workpiece are back to their initial state')
  }
}
