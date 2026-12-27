import { AXES, fmt, pad } from '../../cnc/machine'
import { captionSymbols, mdiSymbols, panelSymbols, type Symbol } from '../../fanuc/icons'
import { mdiKeys, operatorKeys } from '../../fanuc/keys'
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
// Both use the key positions measured in the reference photos.
export const KEYS = { width: 720, height: 1106, mdi: 398, panel: 404 }
// Canvas position of a point of the operator panel, given in percent.
export const panelPoint = (x: number, y: number) => ({
  x: (x / 100) * KEYS.width,
  y: KEYS.panel + (y / 100) * (KEYS.height - KEYS.panel),
})
export function icutKeys() {
  return canvasMap(KEYS.width, KEYS.height, (c) => {
    c.textAlign = 'center'
    const symbol = (of: Symbol | undefined, x: number, y: number, size: number, ink: string) => {
      if (!of) return
      c.save()
      c.translate(x - size / 2, y - size / 2)
      c.scale(size / 24, size / 24)
      c.strokeStyle = c.fillStyle = ink
      c.lineWidth = 1.8
      if (of.line) c.stroke(new Path2D(of.line))
      if (of.fill) c.fill(new Path2D(of.fill), 'evenodd')
      c.restore()
    }
    const text = (label: string, x: number, y: number, size: number, ink: string, limit = 60, bold = '') => {
      c.fillStyle = ink
      c.font = bold + size + 'px Arial, sans-serif'
      c.fillText(label, x, y, limit)
    }
    const cap = (color: string, x: number, y: number, w: number, h: number, r = 5) => {
      c.fillStyle = color
      c.beginPath()
      c.roundRect(x, y, w, h, r)
      c.fill()
    }
    c.fillStyle = '#4c4945'
    c.fillRect(0, 0, KEYS.width, KEYS.mdi)
    for (const x of [16, KEYS.width - 16])
      for (const y of [16, KEYS.mdi - 16]) cap('#1d1c1b', x - 9, y - 9, 18, 18, 9)
    for (const k of mdiKeys) {
      const x = (k.x / 100) * KEYS.width,
        y = (k.y / 100) * KEYS.mdi,
        w = (k.w / 100) * KEYS.width
      cap('#0b0b0b', x - 2, y - 2, w + 5, 44)
      const reset = k.name === 'RESET'
      cap(reset ? '#f3f0e6' : '#222223', x, y, w, 39)
      const ink = reset ? '#8d8d8a' : '#f3f4f4'
      const middle = x + w / 2
      const fn = k.group === 'function'
      if (k.name === 'SPACE') continue
      if (k.group === 'address' && k.name.length === 1) {
        text(k.name, x + w * 0.68, y + 30, 22, ink)
        if (k.small?.length === 1) text(k.small, x + w * 0.25, y + 14, 12, ink)
        symbol(mdiSymbols[k.name], x + 11, y + 27, 14, ink)
        continue
      }
      const icon = mdiSymbols[k.name]
      const word = fn
        ? { CUSTOM: 'S1', SYSTEM: 'S2' }[k.name]
        : icon && /UP|DOWN|LEFT|RIGHT|MENU/.test(k.name)
          ? ''
          : k.name
      symbol(icon, middle, y + (word ? 14 : 20), fn ? 27 : 20, ink)
      if (word) text(word, middle, y + (icon ? 34 : 24), icon ? 9 : fn ? 18 : 12, ink, w - 4)
      if (!fn) continue
      text(k.name, middle - 9, y + 56, 10, ink, 28, 'bold ')
      symbol({ line: 'M2 2H22V22H2Z' + captionSymbols[k.name] }, middle + 14, y + 52, 13, ink)
    }
    c.fillStyle = '#34363a'
    c.fillRect(0, KEYS.panel, KEYS.width, KEYS.height - KEYS.panel)
    const ink = '#1d1f21'
    for (const { name, label, ...at } of operatorKeys) {
      const { x, y } = panelPoint(at.x, at.y)
      const red = name === 'SP STOP'
      // Metal key with two cut corners.
      const plate = (color: string, r: number) => {
        c.fillStyle = color
        c.beginPath()
        c.moveTo(x - r + 6, y - r)
        c.lineTo(x + r, y - r)
        c.lineTo(x + r, y + r - 6)
        c.lineTo(x + r - 6, y + r)
        c.lineTo(x - r, y + r)
        c.lineTo(x - r, y - r + 6)
        c.fill()
      }
      plate('#111315', 23)
      plate(red ? '#dc333d' : '#cbcbc6', 21)
      const plain = name === 'F1 KEY'
      symbol(panelSymbols[name], x, y - 6, 24, red ? '#fff' : ink)
      text(label, x, y + (plain ? 7 : 17), plain ? 20 : 10, red ? '#fff' : ink, 40, 'bold ')
    }
    const square = (
      px: number,
      py: number,
      face: string,
      frame: string,
      of: string,
      label: string,
      color = ink,
    ) => {
      const { x, y } = panelPoint(px, py)
      cap('#0e0f11', x - 41, y - 34, 82, 68, 3)
      cap(frame, x - 35, y - 28, 70, 56, 3)
      cap(face, x - 27, y - 20, 54, 40, 2)
      symbol(panelSymbols[of], x, y - 6, 18, color)
      text(label, x, y + (of ? 15 : 7), of ? 9 : 20, color, 50, 'bold ')
    }
    square(10.8, 27.6, '#e9edf0', '#dcd8d1', 'STANDBY', 'STANDBY')
    square(22.9, 27.6, '#81868c', '#dcd8d1', 'PANEL RESET', 'RESET')
    square(87, 9.9, '#fbfdff', '#dcd8d1', '', 'I')
    square(87, 20, '#1a2133', '#343b4d', '', 'O', '#8b93a4')
    const window_ = panelPoint(35.7, 7.6)
    cap('#1b1d1f', window_.x, window_.y, 92, 40, 2)
    cap('#1f2123', window_.x + 129, window_.y, 158, 40, 2)
    const white = '#f2f4f5'
    const mark = panelPoint(49, 54)
    c.strokeStyle = white
    c.lineWidth = 2
    c.strokeRect(mark.x - 77, mark.y, 154, 0)
    symbol(panelSymbols.REF, mark.x, mark.y, 16, white)
    ;[...'XYZ45'].forEach((label, i) => text(label, mark.x - 77 + i * 38.5, mark.y + 32, 13, white))
    for (const [px, max, of] of [
      [15.9, 150, 'SPINDLE'],
      [81.6, 200, 'FEED'],
    ] as const) {
      const { x, y } = panelPoint(px, DIAL_Y)
      symbol(panelSymbols[of], x - 10, y - 86, 24, white)
      text('%', x + 16, y - 79, 18, white)
      cap('#55595d', x - 73, y - 73, 146, 146, 73)
      cap('#1c1e21', x - 46, y - 46, 92, 92, 46)
      for (let value = 0; value <= max; value += 10) {
        const a = ((value - 100) * 1.5 * Math.PI) / 180
        c.beginPath()
        c.moveTo(x + Math.sin(a) * 46, y - Math.cos(a) * 46)
        c.lineTo(x + Math.sin(a) * 53, y - Math.cos(a) * 53)
        c.stroke()
        text(String(value), x + Math.sin(a) * 62, y - Math.cos(a) * 62 + 3, 9, white)
      }
    }
    symbol(panelSymbols['CYCLE START'], panelPoint(10.6, 0).x, panelPoint(0, 82.4).y, 24, white)
    symbol(panelSymbols['FEED HOLD'], panelPoint(22.7, 0).x, panelPoint(0, 82.4).y, 24, white)
    ;['KEY LOCK', 'KEY EDIT', 'KEY SET'].forEach((of, i) => {
      const { x, y } = panelPoint(78.3 + i * 4.1, 82)
      symbol(panelSymbols[of], x, y, 22, white)
    })
  })
}
// Height of the two override dials on the operator panel, in percent.
export const DIAL_Y = 69.8
