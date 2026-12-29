import type { Controller } from '../cnc/controller'
import { activeCodes } from '../cnc/planner'
import { latheCodes } from '../cnc/lathePlanner'
import { AXES, clock, fmt, isLathe, pad } from '../cnc/machine'
import {
  cursorKeys,
  displayKeys,
  functions,
  jogs,
  keyBox,
  keyColor,
  legends,
  letters,
  modes,
  numbers,
  overrides,
  resets,
  shifted,
} from '../panel/keys'
import { canvasMap } from './parts'

export type MachineState = Controller & {
  readonly source: string
  readonly fileName: string
  readonly cursor: number
  readonly input: string
  readonly screenState: string
}

// The small in-scene monitor reads the same values as the large interactive
// screen. Cache line splitting for long files and skip redraws when hidden.
export function cabinetMonitor() {
  const map = canvasMap(640, 460, () => {})
  if (!map.image) return { map, update: (_s: MachineState) => {} }
  const c = (map.image as HTMLCanvasElement).getContext('2d')!
  let lastKey = '',
    source = '',
    lines: string[] = []
  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const text = (str: string, x: number, y: number, size = 16, color = '#1c283e', limit = 620) => {
    c.fillStyle = color
    c.font = 'bold ' + size + 'px monospace'
    c.fillText(str, x, y, limit)
  }
  const bar = (label: string, x: number, y: number, w: number, blue = false) => {
    rect(blue ? '#2156a7' : '#2b3553', x, y, w, 26)
    text(label, x + 8, y + 19, 18, 'white', w - 16)
  }
  function update(s: MachineState) {
    const index = s.active || s.alarmLine !== null ? s.line : s.cursor
    const p = s.work
    const key = [
      s.powered,
      s.mode,
      s.display,
      s.fileName,
      s.input,
      index,
      s.status,
      s.rpm,
      s.feed,
      s.modal.tool,
      s.modal.coolant,
      s.modal.wcs,
      p.x,
      p.y,
      p.z,
      s.doorOpen,
      s.viseOpen,
      s.tail.quill,
      s.parts,
      s.message,
      Math.floor(s.elapsed),
    ].join('|')
    if (lastKey === key && s.source === source) return
    lastKey = key
    if (s.source !== source) {
      source = s.source
      lines = source.split('\n')
    }
    map.needsUpdate = true
    if (!s.powered) {
      rect('#141b23', 0, 0, 640, 460)
      return
    }
    rect('#e4e9f4', 0, 0, 640, 460)
    bar(s.mode + '   ' + s.fileName, 4, 4, 258, true)
    bar(s.display.toUpperCase() + '       L' + (index + 1), 266, 4, 370)
    rect('#fff', 4, 33, 258, 251)
    const start = Math.max(0, Math.min(index - 4, lines.length - 12))
    lines.slice(start, start + 12).forEach((line, i) => {
      if (i + start === index) rect('#ffe566', 5, 36 + 20 * i, 256, 20)
      text(line.slice(0, 28), 8, 52 + 20 * i, 16, '#18243b', 250)
    })
    bar('Active Codes', 266, 33, 170)
    bar('Tool', 440, 33, 111)
    bar('Coolant', 555, 33, 81)
    const lathe = isLathe(s.spec)
    ;(lathe ? latheCodes(s.modal) : activeCodes(s.modal))
      .slice(0, 10)
      .forEach((code, i) => text(code, 274, 80 + 20 * i, 17))
    text(lathe ? 'T' + pad(s.modal.tool) + pad(s.modal.h) : 'T' + pad(s.modal.tool), 446, 82, lathe ? 20 : 22)
    text(lathe ? (s.modal.css ? 'G96 CSS' : 'G97 RPM') : 'H' + pad(s.modal.h), 450, 108)
    const t = s.spec.tools[s.modal.tool - 1]
    if (t) {
      text(t.kind, 450, 138, 16, '#1c283e', 94)
      text(lathe && t.noseRadius ? 'R ' + t.noseRadius : 'Ø ' + t.diameter, 450, 165)
    }
    text(s.modal.coolant ? 'ON' : 'OFF', 579, 83)
    rect('#fff', 577, 110, 38, 153)
    rect('#39b958', 579, 135, 34, 126)
    bar('Main Spindle', 4, 288, 207)
    bar('Positions G' + s.modal.wcs, 215, 288, 246)
    bar('Timers', 465, 288, 171)
    text(s.rpm + ' RPM', 16, 339, 20)
    text(fmt(s.feed, 1) + ' mm/min', 16, 363, 17)
    text('F ' + s.feedOverride + '%  S ' + s.spindleOverride + '%', 16, 389, 17)
    const monAxes = lathe ? (['x', 'z'] as const) : AXES
    monAxes.forEach((a, i) => {
      const label = lathe && a === 'x' ? 'XØ' : a.toUpperCase() + ' '
      const val = lathe && a === 'x' ? p[a] * 2 : p[a]
      text(label + fmt(val).padStart(9), 222, 338 + i * 28, 21)
      rect('#52ba62', 370, 327 + i * 28, 72, 8)
      rect('#ffcc41', 420, 327 + i * 28, 15, 8)
      rect('#d64e43', 435, 327 + i * 28, 8, 8)
    })
    text(clock(s.elapsed), 477, 341, 20)
    text('Parts  ' + s.parts, 477, 370)
    bar(
      s.status.toUpperCase() + '   ' + (s.doorOpen ? 'DOOR OPEN' : 'LOCKED') + '   ' + (s.message || ''),
      4,
      397,
      632,
    )
    rect('#76ceee', 4, 427, 260, 29)
    text('Input ' + s.input.slice(-18), 9, 448)
    text(
      s.emergency ? 'EMERGENCY STOP' : s.alarm ? 'ALARM' : 'Simulator · MM',
      272,
      448,
      16,
      s.emergency || s.alarm ? '#b71027' : '#192035',
    )
  }
  return { map, update }
}

const faces: Record<string, string> = {
  '': '#cbd3d4',
  modekey: '#cbd3d4',
  dark: '#9e9692',
  blue: '#23a0d9',
  ivory: '#efebdf',
  amber: '#f6521b',
}
export function cabinetKeys() {
  const W = 1350,
    H = 886
  return canvasMap(W, H, (c) => {
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const write = (text: string, x: number, y: number, size: number, color = '#1c2024', limit = 80) => {
      c.fillStyle = color
      c.font = 'bold ' + size + 'px sans-serif'
      c.fillText(text, x, y, limit)
    }
    const caption = (text: string, x: number, y: number, w: number) => {
      c.fillStyle = '#16181a'
      c.fillRect(x, y - 7, w * 0.29, 14)
      c.fillRect(x + w * 0.71, y - 7, w * 0.29, 14)
      write(text, x + w / 2, y, 24, '#16181a', 160)
    }
    const group = (name: string, keys: string[]) =>
      keys.forEach((key, i) => {
        const box = keyBox(name, i)
        const x = (box.x / 100) * W,
          y = (box.y / 100) * H,
          w = (box.w / 100) * W,
          h = (box.h / 100) * H
        const cx = x + w / 2,
          cy = y + h / 2
        if (!key) return write(name === 'cursor' ? 'CURSOR' : 'SPINDLE', cx, cy, 21, '#16181a', 100)
        const color = keyColor(key, name)
        const shape = (fill: string | CanvasGradient, inset: number) => {
          c.fillStyle = fill
          c.beginPath()
          if (color === 'modekey') {
            c.moveTo(x + inset, y + inset)
            c.lineTo(x + w * 0.78, y + inset)
            c.lineTo(x + w - inset, cy)
            c.lineTo(x + w * 0.78, y + h - inset)
            c.lineTo(x + inset, y + h - inset)
          } else c.roundRect(x + inset, y + inset, w - inset * 2, h - inset * 2, 12 - inset)
          c.fill()
        }
        shape('#77726c', -2)
        const rim = c.createLinearGradient(x, y, x, y + h)
        rim.addColorStop(0, '#fbfbf9')
        rim.addColorStop(1, '#b3aea8')
        shape(rim, 0)
        shape(faces[color], 5)
        const legend = legends[key]
        if (legend) {
          const size = Math.min(w, h)
          c.save()
          c.translate(cx - size / 2, cy - size / 2)
          c.scale(size / 100, size / 100)
          c.fillStyle = '#1c2024'
          c.fill(new Path2D(legend.mark))
          c.restore()
          for (const [word, left, top] of legend.words ?? [])
            write(word, cx + (left / 100 - 0.5) * size, cy + (top / 100 - 0.5) * size, 19)
          return
        }
        const words = key === 'POWER UP' ? [key] : key.split(' ')
        const size = key.length === 1 ? 30 : /^(F\d|RESET|FWD|STOP|REV|SHIFT)$/.test(key) ? 25 : 15
        words.forEach((word, n) =>
          write(
            word,
            cx - (color === 'modekey' ? 5 : 0),
            cy + (n - (words.length - 1) / 2) * 17 + 1,
            size,
            key === 'SHIFT' ? '#e6d21f' : undefined,
            w - 14,
          ),
        )
        if (shifted[key]) write(shifted[key], x + 17, y + 16, 15, '#ffef3c')
      })
    group('resets', resets)
    group('functions', functions)
    group('display-keys', displayKeys)
    group('cursor', cursorKeys)
    group('modes', modes.flat())
    group('jogs', jogs)
    group('overrides', overrides)
    group('letters', letters)
    group('numbers', numbers)
    caption('DISPLAY', 0.316 * W, 12, 0.287 * W)
    caption('OVERRIDES', 0.003 * W, 0.634 * H, 0.289 * W)
  })
}
