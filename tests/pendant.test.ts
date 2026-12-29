import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { Pendant } from '../src/panel/pendant'
import { LathePendant } from '../src/panel/lathePendant'
import { keypadOf } from '../src/panel/keys'
import { ORIGIN, point, tip } from '../src/cnc/machine'

function panel() {
  return new Pendant([{ name: 'O100.nc', text: 'O100\nG00 Z20\nM30' }])
}
function keys(s: Pendant, ...names: string[]) {
  for (const name of names) s.press(name)
}
const allKeys = (lathe: boolean) => Object.values(keypadOf(lathe)).flat().filter(Boolean)
test('Both keypads have 132 unique keys', () => {
  for (const lathe of [false, true]) {
    assert.equal(allKeys(lathe).length, 132)
    assert.equal(new Set(allKeys(lathe)).size, 132)
  }
})
test('The VF-2 has the jog and function keys of the photographed mill, without lathe keys', () => {
  const { functions, jogs, modes } = keypadOf(false)
  assert.deepEqual(functions.slice(4), ['TOOL OFFSET MEASURE', 'NEXT TOOL', 'TOOL RELEASE', 'PART ZERO SET'])
  assert.deepEqual(
    [jogs.slice(0, 5), jogs.slice(5, 10), jogs.slice(10)],
    [
      ['CHIP FWD', '+A/C', '+Z', '-Y', 'CLNT UP'],
      ['CHIP STOP', '+X', 'JOG LOCK', '-X', 'CLNT DOWN'],
      ['CHIP REV', '+Y', '-Z', '-A/C', 'AUX CLNT'],
    ],
  )
  assert.ok(modes.includes('ATC FWD') && modes.includes('ATC REV'))
  assert.ok(!allKeys(false).some((key) => /^TS |TURRET|DIAMETER|FACE|^X.Z$|^RAPID$/.test(key)))
})
test('Type MDI with the faceplate, save a modal feed, reuse it and erase', () => {
  const s = panel()
  keys(s, 'MDI', 'G', '0', '1', 'X', '2', 'F', '1', '2', '0', ';', 'CYCLE START')
  assert.equal(s.mdi, 'G01X2F120')
  s.tick(4)
  assert.equal(s.work.x, 2)
  assert.equal(s.modal.feed, 120)
  keys(s, 'ERASE PROGRAM')
  assert.equal(s.dialog, 'erase')
  s.erase()
  assert.equal(s.mdi, '')
  keys(s, 'Y', '5', 'ENTER', 'CYCLE START')
  s.tick(4)
  assert.equal(s.work.y, 5)
})
test('Axis motion and handle override are distinct', () => {
  const s = panel()
  keys(s, 'HANDLE JOG', '.01 10.', '-Y')
  s.rotate(11)
  assert.ok(Math.abs(s.work.y - 1) < 1e-7)
  keys(s, 'HANDLE FEED')
  s.rotate(-22)
  assert.equal(s.feedOverride, 78)
  assert.ok(Math.abs(s.work.y - 1) < 1e-7)
  keys(s, 'HANDLE SPINDLE')
  s.rotate(11)
  assert.equal(s.spindleOverride, 111)
  keys(s, 'S', '3', '0', '0', '0', 'FWD')
  assert.equal(s.rpm, 3330)
  keys(s, 'STOP')
  assert.equal(s.rpm, 0)
})
test('Work and tool register entry with physical tip unaffected', () => {
  const s = panel()
  const physical = { ...s.physical }
  keys(s, 'OFFSET', '1', '1', '0', 'ENTER')
  assert.equal(s.offsets.tools[0].length, 110)
  assert.equal(s.work.z, physical.z - 10)
  keys(s, 'OFFSET', 'RIGHT', '-', '2', '0', '0', 'ENTER')
  assert.equal(s.offsets.work[0].y, -200)
  keys(s, 'PART ZERO SET')
  assert.equal(s.offsets.work[0].y, ORIGIN.y)
  keys(s, 'RIGHT', 'PART ZERO SET')
  assert.equal(s.work.z, 0)
  assert.deepEqual(s.physical, physical)
})
test('Edit keys operate on the selected program, undo and re-run', () => {
  const s = panel()
  keys(s, 'EDIT', 'G', '0', 'X', '3', 'INSERT', 'G', '0', 'X', '6', 'ALTER')
  assert.equal(s.lines[1], 'G0X6')
  keys(s, 'UNDO')
  assert.equal(s.lines[1], 'G0X3')
  keys(s, 'MEMORY', 'CYCLE START')
  s.tick(4)
  assert.deepEqual(s.work, point(3, 0, 20))
})
test('Tool change during feed hold resumes from same pocket, e-stop interrupts', () => {
  const s = panel()
  keys(s, 'ATC FWD')
  s.tick(2)
  assert.equal(s.modal.tool, 1)
  assert.ok(s.toolChange > 0)
  s.press('FEED HOLD')
  const f = s.toolChange
  s.tick(3)
  assert.equal(s.toolChange, f)
  s.press('CYCLE START')
  s.tick(7)
  assert.equal(s.modal.tool, 2)
  assert.equal(s.modal.h, 2)
  assert.deepEqual(s.work, tip(s.machine, 2))
  keys(s, 'ATC REV')
  s.tick(0.5)
  s.press('EMERGENCY STOP')
  s.tick(10)
  assert.equal(s.toolChange, 0)
  assert.equal(s.status, 'estop')
  assert.equal(s.modal.tool, 2)
})
test('Short jog taps emit a single step. JOG LOCK keeps the axis moving until it is stopped', () => {
  const s = panel()
  keys(s, 'HANDLE JOG', '.01 10.')
  s.selectAxis('z', 1)
  s.tick(0.08)
  s.tick(0.08)
  s.releaseAxis()
  assert.ok(Math.abs(s.work.z - 70.1) < 1e-9)
  s.selectAxis('z', -1)
  s.tick(0.2)
  s.tick(0.1)
  s.releaseAxis()
  assert.ok(Math.abs(s.work.z - (70 - (0.07 * 254) / 60)) < 1e-9)
  // One step of 0.1 mm, then 254 mm/min without a delay and without a held key.
  const before = s.work.z
  keys(s, 'JOG LOCK', '-Z')
  s.tick(0.1)
  assert.ok(Math.abs(s.work.z - (before - 0.1 - (0.1 * 254) / 60)) < 1e-9)
})
test('Every way to stop also releases JOG LOCK', () => {
  const stops: Record<string, (s: Pendant) => void> = {
    'JOG LOCK': (s) => s.press('JOG LOCK'),
    'another page': (s) => s.press('OFFSET'),
    'another mode': (s) => s.press('MEMORY'),
    'FEED HOLD': (s) => s.press('FEED HOLD'),
    RESET: (s) => s.press('RESET'),
    'the door': (s) => s.toggleDoor(),
    'the emergency stop': (s) => s.eStop(),
    'power off': (s) => s.press('POWER OFF'),
  }
  for (const [name, stop] of Object.entries(stops)) {
    const s = panel()
    keys(s, 'HANDLE JOG', 'JOG LOCK', '-Z')
    s.tick(0.1)
    assert.ok(s.jogDir && s.keyActive('JOG LOCK'), name)
    stop(s)
    const stopped = s.machine.z
    s.tick(1)
    assert.equal(s.machine.z, stopped, name)
    assert.equal(s.jogLock, false, name)
  }
})
test('JOG LOCK ends at the end of the travel', () => {
  const s = panel()
  keys(s, 'HANDLE JOG', '.1 100.', 'JOG LOCK', '+X')
  for (let i = 0; i < 400 && s.jogDir; i++) s.tick(0.1)
  assert.equal(s.machine.x, 0)
  assert.equal(s.jogLock, false)
  assert.match(s.notice, /travel limit/)
})
test('On the lathe RAPID speeds up a held key, X/Z selects the handle axis and a page change stops the jog', () => {
  const s = new LathePendant([{ name: 'O100.nc', text: 'O100\nM30' }])
  keys(s, 'HANDLE JOG', '.01 10.', 'RAPID')
  assert.ok(s.keyActive('RAPID'))
  const start = s.machine.z
  s.selectAxis('z', -1)
  s.tick(0.2)
  s.tick(0.05)
  assert.ok(s.jogDir)
  s.press('OFFSET')
  const stopped = s.machine.z
  assert.ok(stopped < start - 8)
  s.tick(3)
  assert.equal(s.machine.z, stopped)
  assert.equal(s.jogDir, 0)
  keys(s, 'HANDLE JOG')
  assert.equal(s.keyActive('RAPID'), false)
  keys(s, 'X/Z')
  assert.equal(s.axis, 'x')
  keys(s, 'X/Z')
  assert.equal(s.axis, 'z')
})
test('Stock exchange will not embed a tool. Setup restore preserves files and respects the stop latch', () => {
  const s = panel()
  s.addFile({ name: 'O123.nc', text: 'S2400 M3\nG1 Z-5. F600\nM30' })
  s.press('CYCLE START')
  s.tick(8)
  assert.ok(s.stock.removed > 0)
  assert.match(s.setupBlock(), /tool overlaps the current/)
  assert.equal(s.toggleVise(), false)
  assert.equal(s.replaceStock(s.stock.blank), false)
  assert.ok(s.stock.removed > 0)
  s.eStop()
  s.restore()
  assert.ok(s.emergency && s.stock.removed > 0)
  s.eStop(false)
  s.restore()
  assert.equal(s.status, 'alarm')
  s.reset()
  s.restore()
  assert.equal(s.status, 'ready')
  assert.equal(s.stock.removed, 0)
  assert.deepEqual(s.work, point(0, 0, 70))
  assert.equal(s.fileName, 'O123.nc')
  assert.equal(s.parts, 0)
  assert.equal(s.rpm, 0)
})
test('Opening tool offsets after an exchange defaults to the new tool', () => {
  const s = panel()
  keys(s, 'ATC FWD')
  s.tick(8)
  s.press('OFFSET')
  assert.equal(s.row, 1)
  assert.equal(s.offsetValue(), 120)
})
test('Every key of the pendant responds. TOOL RELEASE, or T0 with NEXT TOOL, removes the tool', () => {
  for (const key of allKeys(false)) {
    const s = panel()
    s.press(key)
    assert.equal(/Not fitted/.test(s.notice), /A\/C$|CLNT/.test(key), key)
  }
  const r = panel()
  keys(r, 'MDI', 'TOOL RELEASE')
  assert.equal(r.dialog, 'release')
  const s = panel()
  keys(s, 'MDI', 'T', '0', 'NEXT TOOL')
  assert.equal(s.dialog, 'release')
  assert.equal(s.input, '')
})
