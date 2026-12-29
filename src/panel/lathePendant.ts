import { ST10, clamp, pad, type Axis } from '../cnc/machine'
import { planLatheProgram } from '../cnc/lathePlanner'
import type { NCProgram } from '../cnc/programs'
import type { Plan } from '../cnc/planner'
import { Pendant } from './pendant'

export class LathePendant extends Pendant {
  constructor(samples: NCProgram[]) {
    super(samples, ST10, 'st10-programs-v1')
  }

  override compile(source: string): Plan {
    return planLatheProgram(source, this)
  }

  protected override manualPlan(source: string): Plan {
    return planLatheProgram(source, this)
  }

  override selectAxis(axis: Axis, direction: number) {
    if (axis === 'y') return this.inform('ST-10 is a 2-axis lathe (X and Z only)')
    return super.selectAxis(axis, direction)
  }

  // Hold/release hydraulic tailstock motion from TS LEFT / TS RIGHT keys
  holdTailstock(dir: -1 | 0 | 1) {
    if (!dir) {
      this.tsDir = 0
      this.changed()
      return true
    }
    if (this.active) return this.inform('Finish or RESET the program before moving tailstock')
    if (!this.canMove()) return false
    this.tsDir = dir
    this.tailstockTarget = null
    this.tailstock = clamp(this.tailstock + dir * (this.tsRapid ? 0.16 : 0.05), 0, 1)
    this.changed()
    return true
  }

  // Authentic Haas ST-10 X DIAMETER MEASURE and Z FACE MEASURE touch-off
  override measure(isXDiameter: boolean): boolean | undefined {
    if (this.locked || !this.homed) return
    this.cancelJog()
    const inTable = this.display === 'offset'
    this.display = 'offset'
    const wcsIdx = this.modal.wcs - 54
    const toolIdx = Math.max(0, this.modal.tool - 1)

    if (isXDiameter) {
      // Optional measured diameter typed in input line (e.g. "60." + X DIAMETER MEASURE)
      const typed = this.input.trim()
      const measuredDia = typed && /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(typed) ? Number(typed) : 0
      if (inTable && this.offsetTab === 'work') {
        this.column = 0
        this.offsets.work[this.row].x = this.machine.x - measuredDia * 0.5
        this.input = ''
        this.inform(`G${54 + this.row} X centerline set`)
      } else {
        this.switchOffset('tool')
        this.row = toolIdx
        this.column = 3 // X Wear / Offset
        const radiusAtTip = this.machine.x - this.offsets.work[wcsIdx].x
        this.offsets.tools[toolIdx].diaWear = (radiusAtTip - measuredDia * 0.5) * 2
        this.input = ''
        this.inform(`T${pad(toolIdx + 1)} X diameter offset measured`)
      }
    } else {
      const typed = this.input.trim()
      const faceZ = typed && /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(typed) ? Number(typed) : 0
      if (inTable && this.offsetTab === 'work') {
        this.column = 1 // Z column on lathe work offsets
        const tEntry = this.offsets.tools[toolIdx]
        const tLen = tEntry ? tEntry.length + tEntry.wear : 0
        this.offsets.work[this.row].z = this.machine.z - tLen - faceZ
        this.input = ''
        this.inform(`G${54 + this.row} Z face zero set`)
      } else {
        this.switchOffset('tool')
        this.row = toolIdx
        this.column = 0 // Z Geometry
        this.offsets.tools[toolIdx].length = this.machine.z - this.offsets.work[wcsIdx].z - faceZ
        this.input = ''
        this.inform(`T${pad(toolIdx + 1)} Z face geometry measured`)
      }
    }
    this.changed()
  }

  override press(key: string) {
    if (key === 'TS RAPID') {
      if (!this.powered || this.emergency) return
      this.tsRapid = !this.tsRapid
      this.changed()
      return
    }
    if (key === 'TS LEFT' || key === 'TS RIGHT') {
      this.holdTailstock(key === 'TS LEFT' ? 1 : -1)
      this.holdTailstock(0)
      return
    }
    if (key === 'TOOL RELEASE') {
      return this.inform('Use Setup or M10/M11 to clamp or unclamp the hydraulic chuck')
    }
    super.press(key)
  }

  override keyActive(key: string) {
    if (!this.powered || this.emergency) return false
    if (key === 'TS RAPID') return this.tsRapid
    if (key === 'TS LEFT') return this.tsDir > 0 || this.tailstock >= 0.99
    if (key === 'TS RIGHT') return this.tsDir < 0
    return super.keyActive(key)
  }
}
