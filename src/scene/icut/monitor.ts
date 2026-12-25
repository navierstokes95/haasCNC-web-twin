import { AXES, fmt, pad } from '../../cnc/machine'
import {
  addressKeys,
  axisKeys,
  editKeys,
  functionKeys,
  machineKeys,
  modeKeys,
  switchKeys,
} from '../../fanuc/keys'
import { fanucCodes } from '../../fanuc/planner'
import type { FanucPanel } from '../../fanuc/panel'
import { canvasMap } from '../parts'
import type { MachineState } from '../monitor'

// Small version of the control screen on the 3D machine.
export function icutMonitor() {
  const map = canvasMap(640, 480, () => {})
  const c = (map.image as HTMLCanvasElement | undefined)?.getContext('2d')
  let last = ''
  return {
    map,
    update(state: MachineState) {
      const s = state as unknown as FanucPanel
      if (!c) return
      const { text: source, line } = s.shown
      const { run, alarm } = s.stateWords
      const key = [
        s.powered,
        s.screen,
        s.programLabel,
        line,
        source.length,
        s.mode,
        run,
        alarm,
        s.alarm,
        s.input,
        s.rpm,
        fmt(s.feed, 0),
        s.modal.tool,
        s.modal.wcs,
        s.modal.motion,
        ...AXES.map((a) => fmt(s.commanded[a])),
        fmt(s.absolute.z),
      ].join('|')
      if (key === last) return
      last = key
      map.needsUpdate = true
      const rect = (color: string, x: number, y: number, w: number, h: number) => {
        c.fillStyle = color
        c.fillRect(x, y, w, h)
      }
      const text = (str: string, x: number, y: number, size = 17, color = '#101820', limit = 620) => {
        c.fillStyle = color
        c.font = 'bold ' + size + 'px monospace'
        c.fillText(str, x, y, limit)
      }
      if (!s.powered) return rect('#14181c', 0, 0, 640, 480)
      rect('#e9ecee', 0, 0, 640, 480)
      rect('#f6c915', 0, 0, 640, 14)
      text(s.programLabel, 470, 42, 26)
      const table = (name: string, p: Record<(typeof AXES)[number], number>, x: number, y: number) => {
        c.strokeStyle = '#98a2ab'
        c.strokeRect(x, y, 142, 104)
        text(name, x + 8, y + 19, 14, '#101820', 126)
        AXES.forEach((a, i) => {
          text(a.toUpperCase(), x + 6, y + 44 + 24 * i, 18, '#1c4f94')
          text(fmt(p[a]).padStart(9), x + 28, y + 44 + 24 * i, 19, '#101820', 108)
        })
      }
      table('RELATIVE', s.relative, 4, 54)
      table('ABSOLUTE', s.absolute, 148, 54)
      table('MACHINE', s.commanded, 4, 162)
      table('DIST TO GO', s.toGo, 148, 162)
      fanucCodes(s.modal).forEach((code, i) => text(code, 8 + (i % 4) * 70, 292 + 22 * Math.floor(i / 4), 16))
      text('T' + pad(s.modal.tool) + '  F' + fmt(s.feed, 0) + '  S' + s.rpm, 8, 374, 20, '#101820', 280)
      rect('#2f6fc4', 296, 54, 340, 24)
      text(s.screen.toUpperCase(), 304, 72, 17, '#fff')
      rect('#fff', 296, 78, 340, 306)
      if (s.alarm || s.emergency) {
        text(s.emergency ? 'EMERGENCY STOP' : s.alarm, 304, 110, 18, '#c60f1c', 324)
      } else {
        const lines = source.split('\n')
        const start = Math.max(0, Math.min(lines.length - 13, line - 3))
        lines.slice(start, start + 13).forEach((content, i) => {
          if (i + start === line) rect('#ffe37a', 297, 82 + 23 * i, 338, 22)
          text(content + ';', 304, 99 + 23 * i, 17, '#101820', 326)
        })
      }
      rect('#fff', 0, 388, 640, 26)
      text('>' + s.input.slice(-40) + '_', 8, 407)
      text(s.mode + '  ' + run + ' *** ***  ' + alarm, 8, 435, 18, alarm ? '#c60f1c' : '#101820')
      rect('#b9c0c7', 0, 444, 640, 36)
      s.softKeys.forEach((soft, i) => {
        rect(soft?.on ? '#fff' : '#dfe4e8', 28 + i * 58.6, 448, 55, 29)
        if (soft) text(soft.label, 31 + i * 58.6, 467, 13, '#101820', 49)
      })
    },
  }
}

// MDI unit above the operator panel, as on the upright cabinet of the machine.
export function icutKeys() {
  return canvasMap(720, 1100, (c) => {
    const keys = (
      names: string[],
      cols: number,
      x: number,
      y: number,
      w: number,
      h: number,
      light = false,
    ) => {
      names.forEach((name, i) => {
        if (!name) return
        const px = x + (i % cols) * w,
          py = y + Math.floor(i / cols) * h
        c.fillStyle = '#0c0e10'
        c.beginPath()
        c.roundRect(px, py, w - 8, h - 8, 7)
        c.fill()
        c.fillStyle = light ? '#d3d6d8' : '#3c4146'
        c.beginPath()
        c.roundRect(px + 2, py + 2, w - 12, h - 13, 6)
        c.fill()
        c.fillStyle = light ? '#16181a' : '#f3f5f6'
        c.textAlign = 'center'
        const words = name.split(' ')
        c.font = 'bold ' + (name.length < 3 ? 27 : 15) + 'px Arial, sans-serif'
        words.forEach((word, n) =>
          c.fillText(word, px + w / 2 - 4, py + h / 2 + 3 + (n - (words.length - 1) / 2) * 16, w - 16),
        )
      })
    }
    keys(
      addressKeys.map(([key]) => key),
      6,
      14,
      12,
      66,
      58,
    )
    keys(editKeys, 3, 430, 12, 92, 58)
    keys(functionKeys, 3, 430, 128, 92, 58)
    c.strokeStyle = '#090a0b'
    c.lineWidth = 6
    c.strokeRect(3, 268, 714, 820)
    keys(Object.keys(modeKeys), 7, 190, 372, 74, 66, true)
    keys(switchKeys, 6, 190, 446, 74, 66, true)
    keys(machineKeys, 6, 190, 520, 74, 66, true)
    keys(axisKeys, 3, 240, 640, 84, 74, true)
    keys(['F1', '25', '50', '100'], 4, 212, 880, 78, 62, true)
    c.fillStyle = '#eef0f2'
    c.font = 'bold 20px Arial, sans-serif'
    c.fillText('FEED', 100, 600)
    c.fillText('SPINDLE', 620, 600)
    for (const [x, steps] of [
      [100, 20],
      [620, 15],
    ])
      for (let i = 0; i <= steps; i++) {
        const a = ((-135 + (270 * i) / steps) * Math.PI) / 180
        c.strokeStyle = '#eef0f2'
        c.lineWidth = 3
        c.beginPath()
        c.moveTo(x + Math.sin(a) * 62, 690 - Math.cos(a) * 62)
        c.lineTo(x + Math.sin(a) * 74, 690 - Math.cos(a) * 74)
        c.stroke()
      }
  })
}
