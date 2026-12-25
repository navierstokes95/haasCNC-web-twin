import { AXES, fmt, pad } from '../../cnc/machine'
import { mdiKeys, operatorBlocks } from '../../fanuc/keys'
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
      rect('#efe9e2', 0, 0, 640, 480)
      rect('#cbc6a6', 0, 46, 322, 186)
      rect('#cbc6a6', 326, 46, 314, 84)
      rect('#f5f2fa', 0, 0, 640, 44)
      text('ACTUAL POSITION', 6, 18, 15)
      text(s.programLabel + ' N00000', 372, 38, 32, '#26282b', 262)
      text('ABSOLUTE', 125, 66, 16)
      AXES.forEach((a, i) => {
        text(a.toUpperCase(), 14, 104 + 36 * i, 34, '#315a4c')
        text(fmt(s.absolute[a]).padStart(10), 76, 104 + 36 * i, 36, '#26282b', 240)
      })
      fanucCodes(s.modal).forEach((code, i) => text(code, 6 + Math.floor(i / 7) * 58, 256 + 21 * (i % 7), 16))
      text('T' + pad(s.modal.tool), 170, 256, 16, '#2432a4')
      text('S ' + s.rpm + '  OV' + s.spindleOverride, 6, 412, 17, '#44713f', 300)
      text('F ' + fmt(s.feed, 0).padStart(8) + ' MM/MIN', 332, 74, 24, '#26282b', 300)
      text('PARTS COUNT ' + s.parts, 332, 98, 16, '#2432a4')
      rect('#2432a4', 326, 130, 314, 20)
      text(s.screen.toUpperCase(), 440, 146, 16, '#fff')
      if (s.alarm || s.emergency) {
        text(s.emergency ? 'EMERGENCY STOP' : s.alarm, 332, 176, 18, '#c60f1c', 300)
      } else {
        const lines = source.split('\n')
        const start = Math.max(0, Math.min(lines.length - 11, line - 3))
        lines.slice(start, start + 11).forEach((content, i) => {
          if (i + start === line) rect('#62dcec', 328, 154 + 20 * i, 306, 20)
          text(content.replace(/ (?=[A-Z])/g, '') + ';', 332, 170 + 20 * i, 16, '#26282b', 300)
        })
      }
      rect('#fbf8ff', 326, 380, 314, 20)
      text('A>' + s.input.slice(-26) + '_', 330, 395, 16)
      text(s.mode + '  ' + run + ' *** ***  ' + alarm, 332, 420, 16, alarm ? '#c60f1c' : '#5b3bb0', 300)
      s.softKeys.forEach((soft, i) => {
        const x = 22 + i * 58 + (i > 4 ? 18 : 0)
        rect('#77736b', x, 430, 55, 48)
        rect(soft?.on ? '#d8d0c7' : '#e4ddd5', x, 430, 53, 46)
        if (soft) text(soft.label, x + 2, 448, 13, '#26282b', 49)
      })
    },
  }
}

// MDI unit above the operator panel, as on the upright cabinet of the machine.
// The panel part uses the coordinates of the reference photo.
export const PANEL_TOP = 410
export function icutKeys() {
  return canvasMap(720, 1100, (c) => {
    c.textAlign = 'center'
    const key = (x: number, y: number, w: number, h: number, color: string, ink: string, label = '') => {
      c.fillStyle = '#08090a'
      c.beginPath()
      c.roundRect(x, y, w + 3, h + 4, 5)
      c.fill()
      c.fillStyle = color
      c.beginPath()
      c.roundRect(x, y, w, h, 5)
      c.fill()
      c.fillStyle = ink
      const words = label.split(' ')
      const size = label.length === 1 ? 24 : 12
      c.font = (size > 20 ? '' : 'bold ') + size + 'px Arial, sans-serif'
      words.forEach((word, n) =>
        c.fillText(word, x + w / 2, y + h / 2 + size * 0.35 + (n - (words.length - 1) / 2) * size, w - 4),
      )
    }
    c.fillStyle = '#29282a'
    c.fillRect(0, 0, 720, PANEL_TOP - 8)
    for (const k of mdiKeys) {
      const fn = k.group === 'function'
      const white = k.name === 'RESET'
      const x = 28 + k.x * 0.555,
        y = 22 + k.y * 0.47
      key(
        x,
        y,
        44 * (k.w ?? 1),
        43,
        white ? '#f2f3f0' : '#17181a',
        white ? '#333' : '#eceded',
        fn ? '' : k.name,
      )
      if (!fn) continue
      c.strokeStyle = '#eceded'
      c.lineWidth = 3
      c.strokeRect(x + 12, y + 11, 20, 20)
      c.font = 'bold 10px Arial, sans-serif'
      c.fillText(k.name, x + 22, y + 57, 47)
    }
    c.fillStyle = '#303235'
    c.fillRect(0, PANEL_TOP, 720, 1100 - PANEL_TOP)
    const px = (x: number) => x * 0.6
    const py = (y: number) => PANEL_TOP + (y - 60) * 0.42
    const block = (names: string[], cols: number, x: number, y: number) =>
      names.forEach((name, i) => {
        if (!name) return
        const red = name === '?red'
        const at = [px(x + (i % cols) * 86), py(y + Math.floor(i / cols) * 131)] as const
        c.fillStyle = '#121415'
        c.fillRect(at[0] + 13, at[1] - 9, 16, 5)
        key(
          ...at,
          42,
          38,
          red ? '#c04052' : '#cfd1d0',
          '#1b1d1f',
          name.startsWith('?') ? '' : name.replace('RAPID ', ''),
        )
      })
    block(operatorBlocks.machine, 3, 115, 600)
    block(operatorBlocks.modes, 3, 400, 370)
    block(operatorBlocks.switches, 3, 685, 380)
    block(operatorBlocks.rapid, 2, 975, 520)
    block(operatorBlocks.axes, 4, 455, 990)
    const square = (x: number, y: number, face: string, label: string) => {
      key(px(x), py(y), 66, 50, '#dcdedf', '#111')
      key(px(x) + 7, py(y) + 6, 52, 37, face, face === '#15203a' ? '#dfe5f2' : '#1b1d1f', label)
    }
    square(100, 395, '#a9acae', 'START')
    square(235, 395, '#a9acae', 'HOLD')
    square(1005, 150, '#ffffff', 'I')
    square(1005, 315, '#15203a', 'O')
    for (const [x, steps] of [
      [230, 20],
      [980, 15],
    ])
      for (let i = 0; i <= steps; i++) {
        const a = ((-135 + (270 * i) / steps) * Math.PI) / 180
        c.strokeStyle = '#eef0f2'
        c.lineWidth = 3
        c.beginPath()
        c.moveTo(px(x) + Math.sin(a) * 54, py(1130) - Math.cos(a) * 54)
        c.lineTo(px(x) + Math.sin(a) * 65, py(1130) - Math.cos(a) * 65)
        c.stroke()
      }
  })
}
