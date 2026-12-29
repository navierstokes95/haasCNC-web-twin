import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { LathePendant } from '../src/panel/lathePendant'
import { st10Samples } from '../src/cnc/lathePrograms'
import { LatheStock } from '../src/cnc/latheStock'
import { ST10, DEFAULT_BAR_BLANK } from '../src/cnc/machine'
import { st10Enclosure } from '../src/scene/st10/enclosure'
import { st10Interior } from '../src/scene/st10/interior'
import { st10Chuck } from '../src/scene/st10/chuck'
import { st10Turret } from '../src/scene/st10/turret'

function runToEnd(pendant: LathePendant, source: string, maxSteps = 25000) {
  assert.equal(pendant.start(source), true, 'Program should start without parse error: ' + pendant.alarm)
  for (let i = 0; i < maxSteps && pendant.running; i++) {
    pendant.tick(0.05)
  }
  assert.equal(pendant.alarm, '', 'Expected no alarm, got: ' + pendant.alarm)
  assert.equal(pendant.status, 'complete', 'Program should reach complete status')
}

test('ST-10 diameter mode, U/W incremental, G96/G50 CSS facing ramp, and T0101 indexing', () => {
  const s = new LathePendant(st10Samples)
  s.mode = 'MEM'
  const prog = `%
O09001
G18 G21 G99
G50 S2000
G54
T0202
G96 S200 M03
G00 X64.0 Z1.0
G01 Z0.0 F0.2
G01 X-1.0 F0.18
G00 X64.0 Z2.0
G01 X40.0 Z-20.0 F0.2
G01 U-10.0 W-10.0
G00 X100.0 Z40.0
M05
M30
%`
  assert.equal(s.start(prog), true)
  // Verify CSS RPM increases as X approaches centerline during facing, clamped at G50 S2000
  const seenRpms = new Set<number>()
  for (let i = 0; i < 15000 && s.running; i++) {
    if (s.rpm > 0) seenRpms.add(s.rpm)
    assert.ok(s.rpm <= 2000, `CSS RPM ${s.rpm} exceeded G50 S2000 clamp`)
    s.tick(0.02)
  }
  assert.equal(s.status, 'complete')
  assert.ok(seenRpms.size >= 4, 'G96 CSS facing cut should dynamically ramp across multiple RPM steps')
  assert.ok(seenRpms.has(2000), 'G96 CSS facing to X-1.0 should hit G50 S2000 clamp near centerline')
  assert.equal(s.modal.tool, 2)
  const stock = s.stock as LatheStock
  const sample = stock.sample(-30)
  assert.ok(sample && Math.abs(sample.x - 30) < 0.6, `Expected Ø30 mm at Z=-30, got ${sample?.x}`)
})

test('ST-10 2-block FANUC/CAM G71 and Type-II concave pocket roughing', () => {
  const s = new LathePendant(st10Samples)
  s.mode = 'MEM'
  const camProg = `%
O09010
G18 G21 G99 G54
G50 S2600
T0101
G96 S180 M03
G00 X62.0 Z2.0
G71 U1.5 R1.0
G71 P10 Q20 U0.4 W0.1 F0.22
N10 G00 X46.0 Z0.0
G01 Z-12.0 F0.14
X34.0 Z-22.0
Z-34.0
X46.0 Z-44.0
Z-55.0
N20 X62.0
G70 P10 Q20 F0.12
G00 X100.0 Z40.0
M05
M30
%`
  runToEnd(s, camProg)
  const stock = s.stock as LatheStock
  const shoulder1 = stock.sample(-8)
  const valley = stock.sample(-28)
  const shoulder2 = stock.sample(-50)
  assert.ok(shoulder1 && Math.abs(shoulder1.x - 46) < 0.8, `Expected Ø46 shoulder, got ${shoulder1?.x}`)
  assert.ok(valley && Math.abs(valley.x - 34) < 0.8, `Expected Ø34 concave pocket floor, got ${valley?.x}`)
  assert.ok(shoulder2 && Math.abs(shoulder2.x - 46) < 0.8, `Expected Ø46 rear shoulder, got ${shoulder2?.x}`)
})

test('ST-10 pendant hardware keys: 12-station turret wrap, tailstock TS LEFT/RIGHT/M21/M22, M10/M11, X/Z MEASURE', () => {
  const s = new LathePendant(st10Samples)
  // 12-station TURRET REV from T1 wraps to T12, TURRET FWD wraps back to T1
  assert.equal(s.modal.tool, 1)
  s.press('TURRET REV')
  for (let i = 0; i < 40 && s.running; i++) s.tick(0.05)
  assert.equal(s.modal.tool, 12)
  s.press('TURRET FWD')
  for (let i = 0; i < 40 && s.running; i++) s.tick(0.05)
  assert.equal(s.modal.tool, 1)

  // Tailstock manual keys TS RAPID, TS LEFT, TS RIGHT
  assert.equal(s.tailstock, 0)
  s.press('TS RAPID')
  assert.equal(s.tsRapid, true)
  s.press('TS LEFT')
  assert.ok(s.tailstock > 0.1, 'TS LEFT should advance tailstock')
  s.press('TS RIGHT')
  assert.equal(s.tailstock, 0)

  // Programmable M21 (advance tailstock) and M11 safety check when spindle running
  s.mode = 'MEM'
  runToEnd(s, '%\nO09020\nM21\nG04 P0.5\nM30\n%')
  for (let i = 0; i < 40; i++) s.tick(0.05)
  assert.equal(s.tailstock, 1, 'M21 should advance tailstock to engaged position')

  // M11 while spindle running must reject at compile time
  assert.equal(s.start('%\nO09021\nG97 S1000 M03\nM11\nM30\n%'), false)
  assert.match(s.alarm, /M11|chuck/i)
  s.reset()

  // X DIAMETER MEASURE and Z FACE MEASURE touch-off
  s.type('60.')
  s.press('X DIAMETER MEASURE')
  assert.equal(s.display, 'offset')
  assert.equal(s.offsetTab, 'tool')
  s.press('Z FACE MEASURE')
  assert.equal(s.column, 0)
})

test('ST-10 safety alarms: chuck collision, tailstock collision, and rapid into bar stock', () => {
  const s = new LathePendant(st10Samples)
  s.mode = 'MEM'
  assert.equal(s.start('%\nO09002\nG18 G21 G54\nT0101\nG00 X20.0 Z-10.0\nM30\n%'), true)
  for (let i = 0; i < 500 && s.running; i++) s.tick(0.05)
  assert.equal(s.status, 'alarm')
  assert.match(s.alarm, /stock|rapid|spindle/i)

  const s2 = new LathePendant(st10Samples)
  s2.mode = 'MEM'
  assert.equal(
    s2.start('%\nO09003\nG18 G21 G99 G54\nT0101\nG97 S1000 M03\nG00 X64.0 Z2.0\nG01 X58.0 Z-106.0 F0.2\nM30\n%'),
    true,
  )
  for (let i = 0; i < 2000 && s2.running; i++) s2.tick(0.05)
  assert.equal(s2.status, 'alarm')
  assert.match(s2.alarm, /chuck/i)

  // Tailstock live center collision when tailstock is engaged
  const s3 = new LathePendant(st10Samples)
  s3.tailstock = 1
  s3.mode = 'MEM'
  assert.equal(s3.start('%\nO09004\nG18 G21 G54\nT0101\nG00 X10.0 Z15.0\nM30\n%'), true)
  for (let i = 0; i < 500 && s3.running; i++) s3.tick(0.05)
  assert.equal(s3.status, 'alarm')
  assert.match(s3.alarm, /tailstock/i)
})

test('ST-10 3D scene assemblies build and animate cleanly without errors', () => {
  const s = new LathePendant(st10Samples)
  const root = new T.Group()
  const outer = st10Enclosure(root)
  const inside = new T.Group()
  root.add(inside)
  const auger = st10Interior(inside)
  const chuck = st10Chuck(inside, s.stock)
  const turret = st10Turret(inside)
  assert.ok(auger)
  assert.ok(chuck.surface instanceof T.Mesh)

  // Exercise door, spindle, turret indexing, tailstock, and stock rebuild updates
  s.doorOpen = true
  s.tailstock = 0.95
  s.modal.spindle = 1
  s.modal.rpm = 1500
  s.modal.coolant = true
  s.tick(0.1)
  outer.update(s)
  chuck.update(s)
  turret.update(s, 0.1)
})

test('ST-10 chuck clamp/unclamp and bar stock replacement', () => {
  const s = new LathePendant(st10Samples)
  assert.equal(s.replaceStock({ width: 80, depth: 120, height: 80, material: 'steel' }), false)
  assert.equal(s.toggleVise(), true)
  assert.equal(s.viseOpen, true)
  assert.equal(s.replaceStock({ width: 80, depth: 120, height: 80, material: 'steel' }), true)
  assert.equal(s.viseOpen, false)
  assert.equal(s.stock.blank.width, 80)
  assert.equal(s.stock.blank.depth, 120)
  assert.equal(s.stock.blank.material, 'steel')
  s.setMode('JOG')
  assert.equal(s.selectAxis('y', 1), false)
  assert.equal(ST10.pockets, 12)
  assert.equal(DEFAULT_BAR_BLANK.width, 60)
})

for (const sample of st10Samples) {
  test(`ST-10 sample ${sample.name} runs from start to finish and cuts bar stock`, () => {
    const s = new LathePendant(st10Samples)
    s.mode = 'MEM'
    runToEnd(s, sample.text)
    const stock = s.stock as LatheStock
    assert.ok(stock.removed > 1000, `${sample.name} should remove substantial material, removed=${stock.removed}`)
    if (sample.name === 'O01002.nc') {
      const hasThread = Array.from(stock.threadPitch).some((p) => p > 0)
      assert.equal(hasThread, true, 'O01002 should record thread pitch on LatheStock')
    }
    if (sample.name === 'O01003.nc') {
      const maxInner = Math.max(...Array.from(stock.innerRadius))
      assert.ok(maxInner >= 13.5, `O01003 should bore to ~14 mm radius, got ${maxInner}`)
    }
    if (sample.name === 'O01004.nc') {
      assert.ok(stock.partedAt !== null, 'O01004 should part off the tapered nozzle')
      assert.equal(stock.outerRadius[stock.slices - 1], 0, 'Parted-off right-hand section should separate from bar')
    }
  })
}
