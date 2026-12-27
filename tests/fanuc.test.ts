import { strict as assert } from 'node:assert'
import test from 'node:test'
import { inertKeys, mdiKeys, operatorKeys } from '../src/fanuc/keys'
import { FanucPanel } from '../src/fanuc/panel'
import { planFanuc, type FanucStart } from '../src/fanuc/planner'
import { ICUT4000, point, type Point } from '../src/cnc/machine'
import { ProgramError } from '../src/cnc/planner'

const near = (a: number, b: number, digits = 1e-6) => assert.ok(Math.abs(a - b) <= digits, a + ' ≠ ' + b)
const same = (a: Point, b: [number, number, number]) => {
  near(a.x, b[0])
  near(a.y, b[1])
  near(a.z, b[2])
}
function panel(...programs: string[]) {
  const s = new FanucPanel(
    (programs.length ? programs : ['O1\nM30']).map((text, i) => ({ name: 'P' + i, text })),
  )
  s.setMode('MEM')
  return s
}
function start(s: FanucPanel, extra: Partial<FanucStart> = {}): FanucStart {
  return {
    spec: s.spec,
    machine: s.machine,
    modal: s.modal,
    offsets: s.offsets,
    blockDelete: false,
    calculator: false,
    open: true,
    find: () => undefined,
    ...extra,
  }
}
const plan = (text: string, s = panel(), extra?: Partial<FanucStart>) => planFanuc(text, start(s, extra))
const fault = (text: string, s?: FanucPanel, extra?: Partial<FanucStart>) => {
  try {
    const { fault } = plan(text, s, extra)
    assert.ok(fault, 'No alarm for ' + text)
    return fault
  } catch (e) {
    assert.ok(e instanceof ProgramError, String(e))
    return e
  }
}
const code = (text: string, s?: FanucPanel, extra?: Partial<FanucStart>) => fault(text, s, extra).code
const end = (text: string, s = panel()) => {
  const p = plan(text, s)
  assert.equal(p.fault, undefined, p.fault?.message)
  return p.end
}
const G54 = { x: -275, y: -200, z: -356 }
function run(s: FanucPanel, until = () => !s.running, dt = 0.05) {
  for (let i = 0; i < 40000 && !until(); i++) s.tick(dt)
  assert.ok(until(), 'Timed out in ' + s.status)
}
function mdi(s: FanucPanel, text: string) {
  s.setMode('MDI')
  s.mdi = text
  s.press('CYCLE START')
}

test('i-CUT 4000 limits', () => {
  assert.deepEqual(ICUT4000.travel, point(550, 400, 300))
  assert.equal(ICUT4000.tools.length, 21)
  assert.ok(ICUT4000.tools.every((t) => t.length <= 240 && t.diameter <= 80))
  assert.equal(code('G90 G53 G00 X-550.001'), 'OT0501')
  assert.equal(code('G90 G53 G00 Z0.01'), 'OT0500')
  same(end('G90 G53 G00 X-550. Y-400. Z-300.'), [-550, -400, -300])
  assert.match(fault('T22').message, /T22/)
  // The spindle clamps at its maximum speed.
  assert.equal(plan('S20000 M03').blocks[0].modal.rpm, 12000)
  // 56 m/min rapid on the longest axis.
  near(plan('G90 G53 G00 X-550.').seconds, (275 / 56000) * 60)
})
test('the axes stop at the limit before the overtravel alarm', () => {
  const p = plan('G91 G00 X300.')
  assert.equal(p.fault?.code, 'OT0500')
  near(p.end.x, 0)
})
test('decimal point input', () => {
  near(end('G91 G00 X10').x - G54.x, 0.01)
  near(end('G91 G00 X10.').x - G54.x, 10)
  near(plan('G91 G00 X10', panel(), { calculator: true }).end.x - G54.x, 10)
  near(end('G20 G91 G00 X1.').x - G54.x, 25.4)
  near(end('G20 G91 G00 X10').x - G54.x, 0.0254)
  near(plan('G04 X1.5').seconds, 1.5)
  near(plan('G04 X1500').seconds, 1.5)
  near(plan('G04 P1500').seconds, 1.5)
  assert.equal(code('G04 P1.5'), 'PS0007')
  assert.equal(code('G00 X'), 'PS0004')
})
test('feed per minute and per revolution', () => {
  near(plan('G91 G01 X10. F600').seconds, 1)
  near(plan('G95 S1000 M03\nG91 G01 X10. F0.6').seconds, 1)
  assert.equal(code('G91 G01 X10.'), 'PS0011')
})
test('alarms come up when the bad block is reached', () => {
  const s = panel('O1\nG91 G00 X5.\nG12.3 X1.\nM30')
  s.press('CYCLE START')
  assert.equal(s.status, 'run')
  run(s)
  near(s.machine.x, G54.x + 5)
  assert.match(s.alarm, /^PS0010 IMPROPER G-CODE/)
  assert.equal(s.alarmLine, 2)
  assert.equal(s.screen, 'msg')
  s.press('RESET')
  assert.equal(s.alarm, '')
  assert.equal(s.status, 'ready')
})
test('unknown and unsimulated codes differ', () => {
  assert.equal(code('G200'), 'PS0010')
  assert.equal(code('G68 X0. Y0. R45.'), undefined)
  assert.match(fault('G68').message, /not simulated/)
  assert.match(fault('M77').message, /not simulated/)
  assert.match(fault('#1=5').message, /macro/i)
  assert.equal(plan('G17 G40 G49 G80 G69 G15 G50').blocks.length, 1)
  // The last code of a group is effective.
  same(end('G91 G90 G53 G00 X-10.'), [-10, G54.y, -186])
})
test('memory programs need an end, MDI does not', () => {
  assert.equal(code('O1\nG91 G00 X1.', panel(), { open: false }), 'PS5010')
  assert.equal(plan('G91 G00 X1.').fault, undefined)
})
test('subprograms, repeats and returns', () => {
  const library: Record<number, string> = {
    100: 'O100\nG91 G00 X1.\nM99',
    200: 'O200\nM98 P100\nM98 P100\nM99',
    300: 'O300\nG91 G00 X1.\nM99 P50',
    400: 'O400\nM98 P400\nM99',
  }
  const find = (n: number) => (library[n] ? { name: 'O' + n, text: library[n] } : undefined)
  const x = (text: string) => plan(text, panel(), { find }).end.x - G54.x
  near(x('M98 P100'), 1)
  near(x('M98 P100 L4'), 4)
  near(x('M98 P30100'), 3)
  near(x('M98 P200 L2'), 4)
  near(x('M98 P300\nG91 G00 X10.\nN50 G91 G00 X100.'), 101)
  assert.equal(code('M98 P999', panel(), { find }), 'PS0076')
  assert.equal(code('M98 P400', panel(), { find }), 'PS0077')
  assert.equal(plan('M98 P100', panel(), { find }).blocks[1].program, 'O100')
  library[500] = 'O500\nG91 G00 X1.'
  assert.equal(code('M98 P500', panel(), { find }), 'PS5010')
})
test('ten levels of subprograms are allowed', () => {
  const find = (n: number) => ({
    name: 'O' + n,
    text: 'O' + n + (n < 10 ? '\nM98 P' + (n + 1) : '\nG91 G00 X1.') + '\nM99',
  })
  near(plan('M98 P1', panel(), { find }).end.x - G54.x, 1)
})
test('M99 repeats a main program without blocking', () => {
  const s = panel('O1\nG91 G00 X1.\nM99')
  s.press('CYCLE START')
  run(s, () => s.machine.x > G54.x + 5)
  assert.ok(s.running)
  const empty = panel('O1\nM99')
  empty.press('CYCLE START')
  for (let i = 0; i < 50; i++) empty.tick(0.1)
  assert.ok(empty.running)
  empty.press('RESET')
  assert.equal(empty.status, 'ready')
})
test('length offsets G43, G44, G49 and the H word', () => {
  const s = panel()
  s.offsets.tools[4] = { length: 30, wear: 0.5, diameter: 0, diaWear: 0 }
  s.offsets.tools[5] = { length: 100, wear: 0, diameter: 0, diaWear: 0 }
  same(end('G90 G54 G43 H6 G00 Z50.', s), [G54.x, G54.y, G54.z + 150])
  same(end('G90 G54 G43 H5 G00 Z200.', s), [G54.x, G54.y, G54.z + 230.5])
  same(end('G90 G54 G44 H5 G00 Z300.', s), [G54.x, G54.y, G54.z + 269.5])
  same(end('G90 G54 G43 H6 G00 Z50.\nG49\nZ100.', s), [G54.x, G54.y, G54.z + 100])
  assert.equal(code('G43 H401 Z0.', s), 'PS0030')
  // M06 leaves the active H alone.
  const p = plan('G43 H1 Z50.\nT2 M06\nM05', s)
  assert.equal(p.blocks[2].modal.tool, 2)
  assert.equal(p.blocks[2].modal.h, 1)
})
test('reset and program end cancel the length offset', () => {
  const s = panel('O1\nG90 G43 H1 G00 Z50.\nM30')
  s.press('CYCLE START')
  run(s, () => s.modal.h === 1, 0.002)
  run(s)
  assert.equal(s.status, 'complete')
  assert.equal(s.modal.h, 0)
  s.feedOverride = 50
  mdi(s, 'G90 G43 H1 G00 Z60.')
  run(s)
  assert.equal(s.modal.h, 1)
  s.press('RESET')
  assert.equal(s.modal.h, 0)
  assert.equal(s.feedOverride, 50)
})
test('work offsets: EXT, G54.1, G52 and G10', () => {
  const s = panel()
  s.offsets.ext = point(1, 0, 0)
  same(end('G90 G54 G00 X0. Y0. Z200.', s), [G54.x + 1, G54.y, G54.z + 200])
  s.offsets.ext = point()
  s.offsets.work[6] = point(-100, -100, -300)
  s.offsets.work[53] = point(-50, -60, -300)
  same(end('G90 G54.1 P1 G00 X0. Y0. Z200.', s), [-100, -100, -100])
  same(end('G90 G54 P48 G00 X0. Y0. Z200.', s), [-50, -60, -100])
  assert.equal(code('G54.1 P49 X0.', s), 'PS0030')
  same(end('G90 G54 G52 X10. Y5.\nG00 X0. Y0.', s), [G54.x + 10, G54.y + 5, -186])
  same(end('G52 X10.\nG90 G55 G00 X0.\nG52 X0.\nG54 X1.', s), [G54.x + 1, G54.y, -186])
  same(end('G90 G10 L2 P2 X-200. Y-150. Z-300.\nG55 G00 X1. Y2. Z200.', s), [-199, -148, -100])
  same(end('G91 G10 L2 P1 X5.\nG90 G54 G00 X0.', s), [G54.x + 5, G54.y, -186])
  same(end('G90 G10 L20 P3 X-30. Y-40. Z-300.\nG54.1 P3 G00 X0. Y0.', s), [-30, -40, -186])
  assert.equal(code('G10 L2 P7 X0.', s), 'PS0031')
  // Planning must not write the registers.
  same(s.offsets.work[1], [G54.x, G54.y, G54.z])
})
test('G10 is stored when its block runs', () => {
  const s = panel('O1\nG04 X1.\nG90 G10 L12 P5 R4.\nG10 L10 P5 R80.\nG10 L2 P0 X2.\nM30')
  s.press('CYCLE START')
  s.tick(0.5)
  assert.equal(s.offsets.tools[4].length, 108)
  run(s)
  assert.equal(s.offsets.tools[4].length, 80)
  // D is a radius on the control and a diameter inside the simulator.
  assert.equal(s.offsets.tools[4].diameter, 8)
  assert.equal(s.offsets.ext!.x, 2)
})
test('drilling cycles', () => {
  const s = panel()
  const z = (text: string) => {
    const p = plan('G90 G54 G43 H1 G00 Z50.\nS1000 M03\n' + text, s)
    assert.equal(p.fault, undefined, p.fault?.message)
    return p.blocks.flatMap((b) => b.segments).map((q) => Math.round((q.to.z - G54.z - 100) * 1000) / 1000)
  }
  assert.deepEqual(z('G99 G81 Z-5. R2. F100'), [50, 2, -5, 2])
  assert.deepEqual(z('G98 G81 Z-5. R2. F100'), [50, 2, -5, 50])
  assert.deepEqual(z('G99 G83 Z-6. R2. Q4. F100'), [50, 2, -2, 2, -1, -6, 2])
  assert.deepEqual(z('G99 G73 Z-6. R2. Q4. F100'), [50, 2, -2, -1, -6, 2])
  assert.deepEqual(z('G99 G85 Z-6. R2. F100'), [50, 2, -6, 2])
  assert.deepEqual(z('G99 G82 Z-6. R2. P500 F100'), [50, 2, -6, -6, 2])
  // A later block may change only the depth.
  assert.deepEqual(z('G99 G81 Z-5. R2. F100\nX5. Z-7.\nG80'), [50, 2, -5, 2, 2, -7, 2])
  // K0 stores the data, K repeats an incremental position.
  assert.deepEqual(z('G99 G81 Z-5. R2. K0 F100\nX5.'), [50, 50, 2, -5, 2])
  const row = plan('G90 G54 G43 H1 G00 Z50.\nS1000 M03\nG91 G99 G81 X10. Z-7. R-48. K3 F100', s)
  near(row.end.x, G54.x + 30)
  near(row.end.z, G54.z + 102)
  assert.equal(code('G43 H1 Z50.\nG83 Z-5. R2. F100', s), 'PS0045')
  assert.equal(code('G43 H1 Z50.\nG81 Z-5. R2. F100\nG28 Z0.', s), 'PS0044')
  // Blocks without a position do not drill.
  assert.deepEqual(z('G99 G81 Z-5. R2. F100\nF200\nG04 X1.\nG80'), [50, 2, -5, 2, 2])
})
test('G76 and G86 stop the spindle to leave the bore', () => {
  const s = panel()
  const p = plan('G90 G54 G43 H1 G00 Z50.\nS1000 M03\nG99 G76 Z-5. R2. Q0.2 F100 K2', s)
  const list = p.blocks[2].segments
  assert.deepEqual(
    list.map((q) => q.spindle),
    [undefined, undefined, 0, 0, 0, undefined, 0, 0, 0],
  )
  near(list[2].to.x, G54.x + 0.2)
  assert.ok(list[3].clear)
  assert.equal(p.blocks[2].modal.spindle, 1)
  const g86 = plan('G90 G54 G43 H1 G00 Z50.\nS1000 M03\nG99 G86 X1. Z-5. R2. F100\nX2.', s)
  assert.deepEqual(
    g86.blocks[2].segments.map((q) => q.spindle),
    [undefined, undefined, undefined, 0],
  )
})
test('rigid tapping reverses, ignores the override and finishes before a hold', () => {
  const s = panel(
    'O1\nT6 M06\nG90 G54 G00 X0. Y0.\nG43 H6 Z20.\nM29 S500\nG99 G84 Z-2. R5. F500\nG80\nG00 Z30.\nM30',
  )
  // A clearance hole, so that only the motion is under test.
  s.stock.heights.fill(-32)
  s.feedOverride = 10
  s.press('CYCLE START')
  run(s, () => s.tapping, 0.01)
  assert.equal(s.modal.spindle, 1)
  assert.equal(s.rpm, 500)
  near(s.feed, 500)
  s.press('FEED HOLD')
  assert.ok(s.running)
  run(s, () => s.modal.spindle === -1, 0.01)
  run(s, () => !s.running, 0.01)
  assert.equal(s.status, 'hold')
  near(s.work.z, 5, 0.01)
  s.press('CYCLE START')
  run(s)
  assert.equal(s.status, 'complete')
  assert.equal(s.modal.spindle, 0)
})
test('tapping checks', () => {
  const s = panel()
  const head = 'T6 M06\nG90 G54 G43 H6 G00 Z20.\n'
  assert.equal(code(head + 'G84 Z-5. R5. F500', s), 'PS0200')
  assert.match(fault(head + 'M29 S500\nG84 Z-5. R5. F600', s).message, /pitch of 1.200/)
  assert.match(fault('G90 G43 H1 G00 Z20.\nM29 S500\nG84 Z-5. R5. F500', s).message, /not a tap/)
  // The pitch is programmed directly in G95.
  assert.equal(plan(head + 'M29 S500\nG95 G84 Z-5. R5. F1.', s).fault, undefined)
  const left = plan(head + 'M29 S500\nG74 Z-5. R5. F500', s).blocks.at(-1)!.segments
  assert.deepEqual(
    left.filter((q) => q.tapping).map((q) => q.spindle),
    [-1, 1],
  )
})
test('cutter compensation uses the D radius and allows a plunge inside the span', () => {
  const s = panel()
  s.offsets.tools[0].diameter = 12
  const contour = 'G01 X20. F600\nY20.\nG40 G00 X40. Y40.'
  const p = plan('G90 G54 G00 X-40. Y0.\nG41 D1 G00 X-20. Y0.\nG43 H1 Z20.\nG01 Z10. F200\n' + contour, s)
  assert.equal(p.fault, undefined, p.fault?.message)
  const b = p.blocks
  near(b[1].segments.at(-1)!.to.y, G54.y + 6)
  near(b[3].segments.at(-1)!.to.z, G54.z + 110)
  near(b[3].segments.at(-1)!.to.y, G54.y + 6)
  near(b[4].segments.at(-1)!.to.x, G54.x + 14)
  assert.equal(b[1].segments[0].kind, 'rapid')
  same(p.end, [G54.x + 40, G54.y + 40, G54.z + 110])
  // G41 may stand alone. The next move starts the compensation.
  const alone = plan('G90 G54 G00 X-40. Y0.\nG41 D1\nG01 X-20. F600\n' + contour, s)
  assert.equal(alone.fault, undefined, alone.fault?.message)
  near(alone.blocks[2].segments.at(-1)!.to.y, G54.y + 6)
  assert.equal(code('G41 D1 G02 X5. Y5. R5. F100', s), 'PS0034')
  assert.equal(code('G90 G54 G41 D1 G01 X-20. F100\nG03 X-10. Y0. R5.\nG40 G01 X40.', s), 'PS0041')
  assert.match(fault('G41 D1 G01 X10. F100\nX20.\nM30', s).message, /G40/)
})
test('a G10 radius applies to the following contour', () => {
  const p = plan('G90 G54 G00 X-40. Y0.\nG10 L12 P1 R3.\nG41 D1 G01 X-20. F600\nX20.\nG40 X40.')
  near(p.blocks[2].segments.at(-1)!.to.y, G54.y + 3)
})
test('reference return, machine coordinates and exact codes', () => {
  same(end('G91 G28 Z0.'), [G54.x, G54.y, 0])
  same(end('G91 G30 X0. Y0.'), [0, 0, -186])
  assert.equal(code('G30 P5 X0.'), 'PS0046')
  // G53 is ignored in incremental mode.
  same(end('G91 G53 G00 X-10.'), [G54.x, G54.y, -186])
  assert.equal(plan('G61 G09 G01 X0. F100').blocks[0].modal.exact, true)
  assert.equal(plan('M07').blocks[0].modal.coolant, true)
  assert.equal(plan('S500 M03\nM19').blocks[1].modal.spindle, 0)
})
test('arcs', () => {
  same(end('G91 G17 G02 X10. Y-10. R10. F500'), [G54.x + 10, G54.y - 10, -186])
  assert.equal(code('G91 G02 X10. Y0. R2. F500'), 'PS0020')
  assert.equal(code('G91 G02 X10. F500'), 'PS0022')
  assert.equal(code('G91 G17 G02 X10. I5. K1. F500'), 'PS0021')
  near(plan('G91 G02 I10. F600').seconds, (2 * Math.PI * 10) / 10, 0.01)
})
test('power and emergency stop need no reference return', () => {
  const s = panel()
  s.press('POWER OFF')
  assert.equal(s.status, 'off')
  s.press('POWER ON')
  assert.equal(s.status, 'ready')
  assert.ok(s.homed)
  s.press('EMERGENCY STOP')
  assert.equal(s.stateWords.alarm, 'EMG')
  s.press('CYCLE START')
  assert.equal(s.status, 'estop')
  s.press('EMERGENCY STOP')
  assert.equal(s.status, 'ready')
})
test('pause and emergency stop during a tool change', () => {
  const s = panel('O1\nT12 M06\nM30')
  s.press('CYCLE START')
  run(s, () => s.toolChange > 0.3, 0.01)
  s.press('FEED HOLD')
  const at = s.toolChange
  s.tick(1)
  assert.equal(s.toolChange, at)
  s.press('CYCLE START')
  run(s)
  assert.equal(s.modal.tool, 12)
  const stopped = panel('O1\nT12 M06\nM30')
  stopped.press('CYCLE START')
  run(stopped, () => stopped.toolChange > 0.3, 0.01)
  stopped.press('EMERGENCY STOP')
  assert.equal(stopped.toolChange, 0)
  assert.equal(stopped.status, 'estop')
})
test('manual modes', () => {
  const s = panel()
  s.press('JOG/H')
  s.feedOverride = 100
  assert.ok(s.selectAxis('x', 1))
  for (let i = 0; i < 20; i++) s.tick(0.05)
  s.releaseAxis()
  near(s.machine.x, G54.x + 1000 / 60, 1e-3)
  s.press('RAPID')
  assert.ok(s.keyActive('RAPID') && s.keyActive('JOG/H'))
  s.press('RAPID 25%')
  assert.equal(s.jogFeed, 14000)
  // A second press changes from jog to handle.
  s.press('JOG/H')
  assert.equal(s.mode, 'HND')
  s.press('AXIS Y')
  s.press('×100')
  s.rotate(-5)
  near(s.machine.y, G54.y - 0.5)
  assert.equal(s.atReference('z'), false)
  s.press('REF')
  s.press('+Z')
  run(s)
  assert.equal(s.machine.z, 0)
  assert.ok(s.atReference('z'))
  s.press('JOG/H')
  s.press('+Z')
  assert.match(s.alarm, /^OT0500 \(Z\)/)
  s.press('RESET')
  assert.equal(s.alarm, '')
})
test('spindle, door and magazine keys', () => {
  const s = panel()
  s.press('MAG +')
  assert.match(s.notice, /JOG\/H/)
  s.press('JOG/H')
  s.press('SP START')
  assert.equal(s.modal.spindle, 1)
  s.press('ORT')
  assert.equal(s.modal.spindle, 0)
  assert.match(s.notice, /oriented/)
  for (const [key, tool] of [
    ['MAG +', 2],
    ['MAG -', 1],
    ['MAG -', 21],
    ['MAG +', 1],
  ] as const) {
    s.press(key)
    for (let i = 0; i < 40; i++) s.tick(0.05)
    assert.equal(s.modal.tool, tool)
  }
  s.press('DOOR')
  assert.ok(s.doorOpen && s.keyActive('DOOR'))
  s.press('PROTECT KEY')
  assert.ok(s.protect)
})
test('lower case only reaches comments', () => {
  const s = panel()
  s.press('EDIT')
  s.press('ABC/abc')
  for (const key of ['G', '0', '(', 'A', 'B', ')', 'X']) s.press(key)
  assert.equal(s.input, 'G0(ab)X')
})
test('machine lock, Z lock and dry run', () => {
  const s = panel('O1\nG90 G54 G00 X50. Y20.\nG01 X100. F100\nM30')
  s.press('MC LOCK')
  s.press('DRY RUN')
  s.press('CYCLE START')
  run(s, () => s.segment?.kind === 'feed', 0.01)
  near(s.feed, 1000)
  run(s)
  same(s.machine, [G54.x, G54.y, -186])
  near(s.work.x, 100)
  s.press('MC LOCK')
  near(s.work.x, 0)
  s.press('Z LOCK')
  mdi(s, 'G90 G54 G00 X5. Z250.')
  run(s)
  same(s.machine, [G54.x + 5, G54.y, -186])
  near(s.commanded.z, G54.z + 250)
  mdi(s, 'T3 M06')
  run(s)
  assert.match(s.alarm, /machine lock/)
})
test('the door is locked while running', () => {
  const s = panel('O1\nG04 X5.\nM30')
  s.press('CYCLE START')
  s.toggleDoor()
  assert.equal(s.doorOpen, false)
  s.press('FEED HOLD')
  s.toggleDoor()
  assert.equal(s.doorOpen, true)
})
test('word editing', () => {
  const s = panel('O1\nM30')
  s.press('EDIT')
  const type = (text: string) => [...text].forEach((c) => s.press(c))
  s.press('RIGHT')
  type('G0X10.;G1Z5.F100;')
  s.press('INSERT')
  assert.equal(s.source, 'O1\nG0 X10.\nG1 Z5. F100\nM30')
  assert.equal(s.cursorWord?.text, ';')
  s.press('LEFT')
  assert.equal(s.cursorWord?.text, 'F100')
  type('F200')
  s.press('ALTER')
  assert.equal(s.source, 'O1\nG0 X10.\nG1 Z5. F200\nM30')
  s.press('DELETE')
  assert.equal(s.source, 'O1\nG0 X10.\nG1 Z5.\nM30')
  s.press('RESET')
  type('X10.')
  s.press('DOWN')
  assert.equal(s.cursorWord?.text, 'X10.')
  type('Y5.')
  s.press('INSERT')
  assert.equal(s.source, 'O1\nG0 X10. Y5.\nG1 Z5.\nM30')
  s.press('EOB')
  s.press('DELETE')
  assert.equal(s.source, 'O1\nG0 X10. G1 Z5.\nM30')
  s.press('PROTECT KEY')
  s.press('DELETE')
  assert.match(s.notice, /WRITE PROTECT/)
  s.press('PROTECT KEY')
  type('O0055')
  s.press('INSERT')
  assert.equal(s.programLabel, 'O0055')
  assert.equal(s.mode, 'EDIT')
  type('O55')
  s.press('DELETE')
  assert.equal(s.dialog, 'erase')
  s.erase()
  assert.equal(s.library.length, 1)
})
test('blocks typed one after another each get their own line', () => {
  const s = panel()
  s.setMode('EDIT')
  for (const line of ['O77', ';', 'G91 G00 X5.;', 'Y2.;', 'M30;']) {
    for (const c of line) s.type(c)
    s.press('INSERT')
  }
  assert.equal(s.source, 'O0077\nG91 G00 X5.\nY2.\nM30')
  s.setMode('MDI')
  for (const line of ['G91 G00 X5.;', 'Y2.;']) {
    for (const c of line) s.type(c)
    s.press('INSERT')
  }
  assert.equal(s.mdi, 'G91 G00 X5.\nY2.')
})
test('MDI needs INSERT before the start', () => {
  const s = panel()
  s.press('MDI')
  for (const c of 'G91G0X5.') s.press(c)
  s.press('CYCLE START')
  assert.equal(s.status, 'ready')
  assert.match(s.notice, /INSERT/)
  s.press('EOB')
  s.press('INSERT')
  assert.equal(s.mdi, 'G91 G0 X5.')
  s.press('CYCLE START')
  run(s)
  near(s.machine.x, G54.x + 5)
})
test('memory operation starts at the cursor', () => {
  const s = panel('O1\nG91 G00 X1.\nX10.\nM30')
  s.press('PROG')
  s.press('DOWN')
  s.press('DOWN')
  s.press('CYCLE START')
  run(s)
  // X10. without its modal G91 line is an absolute position.
  near(s.work.x, 10)
  assert.equal(s.cursor, 0)
})
test('offset screens and soft keys', () => {
  const s = panel()
  const type = (text: string) => [...text].forEach((c) => s.press(c))
  const soft = (label: string) => {
    const key = s.softKeys.find((k) => k?.label === label)
    assert.ok(key, 'No soft key ' + label)
    key.run()
  }
  s.press('OFS/SET')
  soft('OFFSET')
  soft('(OPRT)')
  type('399')
  soft('NO.SRH')
  assert.equal(s.row, 398)
  type('12.5')
  soft('INPUT')
  type('0.5')
  soft('+INPUT')
  assert.equal(s.offsets.tools[398].length, 13)
  type('100')
  s.press('INPUT')
  near(s.offsets.tools[398].length, 0.1)
  s.press('RIGHT')
  s.press('RIGHT')
  type('6.')
  s.press('INPUT')
  assert.equal(s.offsets.tools[398].diameter, 12)
  s.press('POS')
  soft('RELATIVE')
  soft('(OPRT)')
  type('Z12.')
  soft('PRESET')
  near(s.relative.z, 12)
  s.press('OFS/SET')
  soft('OFFSET')
  soft('(OPRT)')
  type('Z')
  soft('INP.C.')
  near(s.offsets.tools[s.row].length, 12)
  s.softKey(-1)
  soft('WORK')
  assert.equal(s.row, 1)
  soft('(OPRT)')
  type('X5.')
  soft('MEASUR')
  near(s.work.x, 5)
  type('2')
  soft('NO.SRH')
  assert.equal(s.row, 2)
  s.press('MDI')
  s.press('OFS/SET')
  soft('SETTING')
  s.press('INPUT')
  assert.match(s.notice, /FORMAT/)
  type('1')
  s.press('INPUT')
  assert.match(s.alarm, /^SW0100/)
  s.press('RESET')
  s.press('SYSTEM')
  soft('PARAM')
  soft('(OPRT)')
  soft('ON:1')
  assert.equal(s.calculator, true)
})
test('every soft key runs without an error', () => {
  for (const key of ['POS', 'PROG', 'OFS/SET', 'SYSTEM', 'MESSAGE', 'GRAPH'])
    for (let chapter = 0; chapter < 9; chapter++)
      for (let i = 0; i < 10; i++) {
        const s = panel()
        s.press(key)
        s.softKeys[chapter]?.run()
        const oprt = s.softKeys.find((k) => k?.label === '(OPRT)')
        if (oprt) oprt.run()
        assert.ok(s.softKeys.length <= 10)
        s.softKeys[i]?.run()
      }
})
test('soft keys of the two screen halves', () => {
  const s = panel()
  const labels = () => s.softKeys.map((k) => k?.label ?? '')
  const left = ['ABSOLUTE', 'RELATIVE', 'ALL', 'HANDLE', 'MONITOR']
  assert.deepEqual(labels(), [...left, 'PROGRAM', 'FOLDER', 'NEXT', 'CHECK', '(OPRT)'])
  s.press('OFS/SET')
  assert.deepEqual(labels(), [...left, 'OFFSET', 'SETTING', 'WORK', '', '(OPRT)'])
  // The position half changes without leaving the offset screen.
  s.softKey(2)
  assert.equal(s.tabs.pos, 'all')
  assert.equal(s.screen, 'ofs')
  s.press('X')
  s.press('ESC')
  assert.equal(s.input, '')
})
test('every MDI and operator key can be pressed', () => {
  const names = mdiKeys.flatMap((k) => [k.name, k.small ?? k.name])
  const places = new Set(mdiKeys.map((k) => k.x + ',' + k.y))
  assert.equal(places.size, mdiKeys.length)
  // Every letter, digit and sign that programs use is on the keyboard.
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-+/;()=*#[],') {
    const found = c === ';' ? 'EOB' : c
    assert.ok(names.includes(found), 'No key for ' + c)
  }
  const operator = operatorKeys.map((k) => k.name)
  assert.equal(new Set(operator).size, 49)
  for (const name of [...names, ...operator, 'STANDBY', 'PANEL RESET']) {
    const s = panel()
    s.press(name)
    const none = name in inertKeys || /^[+-][45]$/.test(name)
    assert.equal(/not simulated|not fitted/.test(s.notice), none, name)
  }
})
test('graphics leave the machine alone', () => {
  const s = panel('O1\nG90 G54 G00 X50.\nM30')
  s.press('GRAPH')
  s.draw()
  assert.ok(s.isGraphics)
  run(s)
  near(s.machine.x, G54.x)
})
test('Haas and FANUC files stay apart and restoring keeps 400 offsets', () => {
  const s = panel()
  s.offsets.tools[9].length = 1
  s.restore()
  assert.equal(s.offsets.tools.length, 400)
  assert.equal(s.offsets.work.length, 54)
  assert.equal(s.offsets.tools[9].length, 122)
})
