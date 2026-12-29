import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { LathePendant } from '../src/panel/lathePendant'
import { planLatheProgram } from '../src/cnc/lathePlanner'
import { LatheStock } from '../src/cnc/latheStock'
import { latheCollision, latheIndexCollision } from '../src/cnc/latheCollision'
import { LATHE, ST10, initialModal, initialOffsets, point } from '../src/cnc/machine'

const folder = new URL('../examples/st10/', import.meta.url)
const samples = readdirSync(folder)
  .sort()
  .map((name) => ({ name, text: readFileSync(new URL(name, folder), 'utf8').trim() }))

const near = (actual: number | undefined, expected: number, tolerance = 0.02, label = '') =>
  assert.ok(
    actual !== undefined && Math.abs(actual - expected) <= tolerance,
    label + ' expected ' + expected + ' ± ' + tolerance + ', got ' + actual,
  )
const pendant = (mode: 'MEM' | 'JOG' = 'MEM') => {
  const s = new LathePendant(samples)
  s.setMode(mode)
  return s
}
const stockOf = (s: LathePendant) => s.stock as LatheStock
function finish(s: LathePendant) {
  for (let i = 0; i < 60000 && s.running; i++) s.tick(0.05)
  return s
}
const body = (lines: string) => 'G18 G21 G40 G80 G99 G54\n' + lines + '\nM30'
function run(lines: string, s = pendant()) {
  assert.equal(s.start(body(lines)), true, s.alarm)
  finish(s)
  assert.equal(s.status, 'complete', s.alarm)
  return s
}
function alarm(lines: string, pattern: RegExp, s = pendant()) {
  if (s.start(body(lines))) finish(s)
  assert.equal(s.status, 'alarm')
  assert.match(s.alarm, pattern)
  return s
}
const plan = (lines: string) =>
  planLatheProgram(body(lines), {
    spec: ST10,
    machine: point(),
    modal: initialModal(ST10),
    offsets: initialOffsets(ST10),
    blockDelete: false,
  })
// Positions in work coordinates: X as a diameter, Z from the front face.
const path = (lines: string, reach = { x: 152, z: 0 }) =>
  plan(lines).blocks.flatMap((b) =>
    b.segments
      .filter((s) => s.kind === 'feed' || s.kind === 'rapid')
      .map((s) => ({ kind: s.kind, x: (s.to.x + reach.x) * 2, z: s.to.z - reach.z + 208 })),
  )
const outside = (s: LathePendant, z: number) => stockOf(s).sample(z)?.x
const inside = (s: LathePendant, z: number) => stockOf(s).sample(z)?.y

test('ST-10 data match the Haas layout drawing and the specification', () => {
  assert.deepEqual(ST10.travel, point(200, 0, 406))
  assert.equal(ST10.rapid, 30500)
  assert.equal(ST10.maxRpm, 6000)
  assert.equal(ST10.pockets, 12)
  assert.equal(LATHE.spindleHeight, 991)
  assert.deepEqual([LATHE.spindleFace, LATHE.chuckFace], [46, 137])
  // OD tools stand 152 mm above the centerline at home, ID tools 185 mm.
  assert.equal(ST10.tools[0].reach!.x, 152)
  assert.equal(ST10.tools[5].reach!.x, 185)
  // 200 mm of travel leaves 48 and 15 mm past the center.
  assert.equal(ST10.travel.x - ST10.tools[0].reach!.x, 48)
  assert.equal(ST10.travel.x - ST10.tools[5].reach!.x, 15)
})

test('ST-10 geometry offsets hold the tool data and G54 X stays 0', () => {
  const s = pendant()
  assert.deepEqual(s.offsets.work[0], point())
  for (let t = 1; t <= 12; t++) {
    s.modal.tool = s.modal.h = t
    s.machine = point(-100, 0, -50)
    // The position display agrees with the real place of the cutting point.
    near(s.work.x, s.physical.x, 1e-9, 'T' + t + ' X')
    near(s.work.z, s.physical.z, 1e-9, 'T' + t + ' Z')
  }
  // Without an offset the control shows the machine position.
  s.modal.h = 0
  assert.deepEqual(s.work, s.machine)
})

test('ST-10 T words select station and offset, and offset 00 cancels it', () => {
  const s = pendant()
  s.offsets.tools[16] = { ...s.offsets.tools[1], xWear: -0.5, zWear: 0.2 }
  run('T0217', s)
  assert.deepEqual([s.modal.tool, s.modal.h], [2, 17])
  const s2 = run('T0200')
  assert.deepEqual([s2.modal.tool, s2.modal.h], [2, 0])
  alarm('T1301', /stations 1 to 12/)
  alarm('T5', /T0101/)
})

test('ST-10 wear offsets change the diameter by their value', () => {
  const s = pendant()
  s.offsets.tools[0].xWear = -0.5
  run('T0101 G97 S1000 M03\nG00 X62. Z2.\nX50.\nG01 Z-20. F0.2\nG00 X62.', s)
  near(outside(s, -10), 49.5)
})

test('ST-10 diameter mode, U/W incremental and G96/G50 speed while facing', () => {
  const s = pendant()
  assert.equal(
    s.start(
      body(
        'G50 S2000\nT0202\nG96 S200 M03\nG00 X64. Z1.\nG01 Z0. F0.2\nX-1. F0.18\nG00 Z2.\nX40.\nG01 Z-20. F0.2\nU10. W-10.\nG00 X100.',
      ),
    ),
    true,
  )
  const speeds = new Set<number>()
  for (let i = 0; i < 20000 && s.running; i++) {
    if (s.rpm) speeds.add(s.rpm)
    assert.ok(s.rpm <= 2000)
    s.tick(0.02)
  }
  assert.equal(s.status, 'complete', s.alarm)
  assert.ok(speeds.size >= 4 && speeds.has(2000))
  near(outside(s, -10), 40)
  near(outside(s, -19.6), 40, 0.05)
  // Middle of the 45 degree cone, without nose compensation.
  near(outside(s, -25), 45, 0.5)
})

test('ST-10 rapid moves run both axes at full speed, G53 X is a diameter', () => {
  const p = plan('G53 G00 X-100. Z-10.')
  assert.deepEqual(p.end, point(-50, 0, -10))
  // 10 mm together, then 40 mm of X alone.
  const segments = p.blocks.flatMap((b) => b.segments)
  assert.deepEqual(segments[0].to, point(-10, 0, -10))
  near(
    segments.reduce((n, seg) => n + seg.seconds, 0),
    (50 * 60) / 30500,
    1e-6,
  )
})

test('ST-10 nose radius: a 45 degree cone is 0.94 mm too large without G42', () => {
  const cut = (on: string, off: string) =>
    run(
      'T0101 G97 S1500 M03\nG00 X62. Z2.\n' +
        on +
        'G00 X40.\nG01 Z-10. F0.2\nX60. Z-20.\n' +
        off +
        'G00 X66.\nG28 U0 W0',
    )
  // The arc of radius r leaves r (√2 - 1) √2 · 2 on the diameter.
  near(outside(cut('', ''), -15), 50 + 0.8 * (Math.SQRT2 - 1) * Math.SQRT2 * 2, 0.03)
  const s = cut('G42 ', 'G40 ')
  near(outside(s, -15), 50, 0.03)
  near(outside(s, -5), 40)
})

test('ST-10 G42 cuts a true convex and concave radius', () => {
  const s = run(
    'T0202 G97 S1500 M03\nG00 X62. Z2.\nG42 G00 X30.\nG01 Z0. F0.1\nX36.\nG03 X46. Z-5. R5.\nG01 Z-15.\nG02 X56. Z-20. R5.\nG01 X61.\nG40 G00 X66.',
  )
  // Convex: center at X36 Z-5. Concave: center at X56 Z-15.
  for (const z of [-1, -2, -3, -4]) near(outside(s, z), 36 + 2 * Math.sqrt(25 - (z + 5) ** 2), 0.05, 'Z' + z)
  for (const z of [-16, -17, -18, -19])
    near(outside(s, z), 56 - 2 * Math.sqrt(25 - (z + 15) ** 2), 0.05, 'Z' + z)
})

test('ST-10 nose compensation has its limits', () => {
  assert.throws(() => plan('T0101 G97 S900 M03\nG42 G00 X50. Z2.\nG01 Z-5. F.1\nX60.'), /G40/)
  assert.throws(
    () => plan('T0101 G97 S900 M03\nG00 X62. Z2.\nG42 G00 X50.\nG01 Z-5. F.1\nG92 X40. Z-9. F1.'),
    /G40/,
  )
  assert.throws(() => plan('T0100\nG42 G00 X50. Z2.'), /offset/)
})

const profile = 'N10 G00 X30.\nG01 Z-20. F0.1\nX40. Z-25.\nZ-40.\nN20 X62.\n'
test('ST-10 G71 leaves exactly the finish allowance and G70 removes it', () => {
  const rough = 'T0202 G96 S180 M03\nG00 X62. Z2.\nG71 P10 Q20 D2. U0.5 W0.1 F0.25\n' + profile
  const s = run(rough)
  near(outside(s, -10), 30.5)
  near(outside(s, -35), 40.5)
  const f = run(rough + 'G70 P10 Q20\n')
  near(outside(f, -10), 30)
  near(outside(f, -35), 40)
  // One and two block forms make the same part.
  const two = run('T0202 G96 S180 M03\nG00 X62. Z2.\nG71 U2. R1.\nG71 P10 Q20 U0.5 W0.1 F0.25\n' + profile)
  near(outside(two, -10), 30.5)
  near(outside(two, -35), 40.5)
})
test('ST-10 G71 passes are D apart and use their own feed', () => {
  const p = plan('T0202 G97 S1000 M03\nG00 X62. Z2.\nG71 P10 Q20 D2. U0.5 F0.25\n' + profile + 'G70 P10 Q20')
  const cycles = p.blocks.filter((b) => b.segments.length > 6)
  const levels = new Set(
    cycles[0].segments
      .filter((s) => s.kind === 'feed' && Math.abs(s.from.x - s.to.x) < 1e-9)
      .map((s) => Math.round((s.to.x + 152) * 200) / 100),
  )
  for (const x of [58, 54, 50, 46, 42, 38, 34]) assert.ok(levels.has(x), 'X' + x)
  const speed = (i: number) => {
    const s = cycles[i].segments.find((seg) => seg.kind === 'feed' && seg.to.z < seg.from.z - 5)!
    return ((s.from.z - s.to.z) / s.seconds) * 60
  }
  near(speed(0), 250, 0.01)
  const last = p.blocks.at(-2)!.segments.find((seg) => seg.kind === 'feed')!
  near(((last.from.z - last.to.z) / last.seconds) * 60, 100, 0.01)
})
test('ST-10 G71 Type II roughs a pocket, Type I refuses it', () => {
  const pocket = (first: string) =>
    'T0202 G96 S180 M03\nG00 X62. Z2.\nG71 P10 Q20 D1.5 U0.4 W0. F0.2\nN10 G00 ' +
    first +
    '\nG01 Z-12. F0.12\nX34. Z-22.\nZ-34.\nX46. Z-44.\nZ-55.\nN20 X62.\nG70 P10 Q20'
  alarm(pocket('X46.'), /Type II/)
  const s = run(pocket('X46. Z2.'))
  near(outside(s, -8), 46)
  near(outside(s, -28), 34)
  near(outside(s, -50), 46)
})
test('ST-10 G71 bores inside with a negative U', () => {
  const drilled = pendant()
  stockOf(drilled).innerRadius.fill(10)
  const s = run(
    'T0808 G97 S1200 M03\nG00 X18. Z2.\nG71 P10 Q20 D1. U-0.4 W0.1 F0.15\nN10 G00 X30.\nG01 Z-20. F0.1\nX24.\nZ-40.\nN20 X18.',
    drilled,
  )
  near(inside(s, -10), 29.6)
  near(inside(s, -30), 23.6)
})
test('ST-10 G72 faces in steps along Z', () => {
  const s = run(
    'T0202 G96 S180 M03\nG00 X62. Z1.\nG72 P10 Q20 D1. U0.4 W0.2 F0.2\nN10 G00 Z-10.\nG01 X40. F0.1\nZ-5. X30.\nX20.\nN20 Z1.',
  )
  // 45 degree cone from X40 Z-10 to X30 Z-5: X36 at Z-8. The allowances add
  // 0.4 + 2 · 0.2 and the 0.4 mm nose radius without G42 another 0.47.
  near(outside(s, -8), 37.27, 0.05)
  near(outside(s, -3), 20.4)
  near(outside(s, -9.6), 40, 0.8)
})
test('ST-10 G73 repeats the contour in D passes', () => {
  const p = path(
    'T0101 G97 S900 M03\nG00 X70. Z5.\nG73 P10 Q20 U1. W0.2 I4. K1. D3 F0.2\nN10 G00 X40. Z1.\nG01 Z-10.\nN20 X60.',
  )
  // First pass at (U/2 + I, W + K), last pass at (U/2, W).
  const starts = p.filter((s, i) => s.kind === 'rapid' && p[i + 1]?.kind === 'feed')
  assert.deepEqual(
    starts.map((s) => [Math.round(s.x * 100) / 100, Math.round(s.z * 100) / 100]),
    [
      [49, 2.2],
      [45, 1.7],
      [41, 1.2],
    ],
  )
})

test('ST-10 G74 and G75 peck to the programmed depth', () => {
  const groove = path('T0303 G97 S900 M03\nG00 X62. Z-20.\nG75 X50. Z-26. I2. K3. F0.1')
  const depths = groove.filter((s) => s.kind === 'feed').map((s) => Math.round(s.x))
  assert.deepEqual(depths, [58, 54, 50, 58, 54, 50, 58, 54, 50])
  assert.deepEqual(
    groove.filter((s) => s.kind === 'feed').map((s) => Math.round(s.z)),
    [-20, -20, -20, -23, -23, -23, -26, -26, -26],
  )
  const s = run('T0303 G97 S900 M03\nG00 X62. Z-20.\nG75 X50. I2. F0.1\nG00 X70.')
  // A 3 mm blade whose left edge is programmed.
  near(outside(s, -18.5), 50)
  near(outside(s, -20.4), 60)
  near(outside(s, -16.6), 60)
})

test('ST-10 G76 depth sequence, finish pass, exit chamfer and thread shape', () => {
  const program = 'T0404 G97 S500 M03\nG00 X64. Z6.\nG76 X57.546 Z-30. K1.227 D0.4 A60 F2.'
  const cuts = plan(program)
    .blocks.flatMap((b) => b.segments)
    .filter((s) => s.threadPitch)
  const depths = [
    ...new Set(cuts.filter((s) => Math.abs(s.to.x - s.from.x) < 1e-9).map((s) => s.to.x + 152)),
  ].map((r) => 30 - r)
  near(depths[0], 0.4, 1e-3)
  near(depths[1], 0.4 * Math.SQRT2, 1e-3)
  near(depths[2], 0.4 * Math.sqrt(3), 1e-3)
  near(depths.at(-1)!, 1.227, 1e-3)
  near(depths.at(-1)! - depths.at(-2)!, 0.05, 1e-3)
  // M23 lifts the tool over one thread at 45 degrees, M24 does not.
  assert.ok(cuts.some((s) => Math.abs(s.to.x - s.from.x) > 1))
  const plain = plan('M24\n' + program)
    .blocks.flatMap((b) => b.segments)
    .filter((s) => s.threadPitch)
  assert.ok(plain.every((s) => Math.abs(s.to.x - s.from.x) < 1e-9))
  const s = run(program)
  // Measuring over the crests still gives the major diameter.
  near(outside(s, -15), 60, 0.05)
  near(stockOf(s).outerRoot[stockOf(s).slices - 76], 28.773, 0.01)
  near(stockOf(s).threadPitch[stockOf(s).slices - 76], 2, 1e-6)
})
test('ST-10 G92 threads in steps and G90, G94 stay active', () => {
  const s = run('T0404 G97 S500 M03\nG00 X64. Z6.\nG92 X59.2 Z-20. F1.5\nX58.6\nX58.16\nG00 X70.')
  near(stockOf(s).outerRoot[stockOf(s).slices - 51], 29.08, 0.01)
  const t = run('T0101 G97 S1000 M03\nG00 X62. Z2.\nG90 X56. Z-30. F0.2\nX52.\nX48. I-2.\nG00 X62.')
  // I is the radius difference at the start of the cut.
  // Without G42 the 0.8 mm nose leaves 2 r (1 + tan a - 1 / cos a) on a taper.
  const a = Math.atan(2 / 32)
  const nose = 1.6 * (1 + Math.tan(a) - 1 / Math.cos(a))
  near(outside(t, -28), 48 - (4 * 2) / 32 + nose)
  near(outside(t, -4), 48 - (4 * 26) / 32 + nose)
  const f = run('T0101 G97 S1000 M03\nG00 X62. Z2.\nG94 X30. Z-1. F0.2\nZ-2.\nZ-3.\nG00 X70.')
  near(outside(f, -1), 30)
  near(outside(f, -4), 60)
})

test('ST-10 drilling cycles G81, G82, G83 and G85', () => {
  const s = run('T0606 G97 S1500 M03\nG00 X0. Z5.\nG83 Z-40. R2. Q10. F0.15\nG80')
  near(inside(s, -20), 12)
  // 118 degree point: Ø12 is reached 3.6 mm above the tip.
  near(inside(s, -38), 2 * 2 * Math.tan((59 * Math.PI) / 180), 0.3)
  assert.equal(inside(s, -41), 0)
  const id = { x: 185, z: 100 }
  const pecks = path('T0606 G97 S900 M03\nG00 X0. Z5.\nG83 Z-20. R2. I10. J3. K4. F0.1', id)
  assert.deepEqual(
    pecks.filter((p) => p.kind === 'feed').map((p) => Math.round(p.z)),
    [-8, -15, -19, -20],
  )
  const dwell = plan('T0505 G97 S900 M03\nG00 X0. Z5.\nG82 Z-4. R2. P500 F0.1')
  near(dwell.blocks.at(-2)!.segments.find((seg) => seg.kind === 'dwell')?.seconds, 0.5, 1e-9)
  const bore = path('T0808 G97 S900 M03\nG00 X20. Z5.\nG85 Z-10. R2. F0.1', { x: 196, z: 75 })
  assert.deepEqual(
    bore.filter((p) => p.kind === 'feed').map((p) => Math.round(p.z)),
    [-10, 2],
  )
  alarm('T0606 G97 S900 M03\nG00 X10. Z5.\nG81 Z-10. R2. F0.1', /centerline/)
})
test('ST-10 G84 taps, starts the spindle itself and checks the hole and pitch', () => {
  const drill =
    'T0606 G97 S1500 M03\nG00 X0. Z5.\nG83 Z-40. R2. Q10. F0.15\nG80\nG28 U0 W0\nT1111 G97 S300 M05\nG00 X0. Z10.\n'
  const s = run(drill + 'G84 Z-25. R5. F2.\nG80')
  near(inside(s, -10), 12)
  near(stockOf(s).innerRoot[stockOf(s).slices - 51], 7, 0.01)
  assert.equal(s.modal.spindle, 0)
  alarm(drill + 'G84 Z-25. R5. F1.5', /pitch/)
  alarm(drill + 'G84 Z-39. R5. F2.', /hole/)
  alarm('T1111 G97 S300\nG00 X0. Z10.\nG84 Z-20. R5. F2.', /hole/)
})

test('ST-10 subprograms with M97, M98 and M99', () => {
  const s = pendant()
  s.library.push({ name: 'SUB.nc', text: '%\nO02000\nG00 W-1.\nM99\n%' })
  const end = (lines: string) => {
    const p = s.compile(body(lines))
    return p.end.z + 208
  }
  near(end('T0101\nG00 X70. Z0.\nM98 P2000 L4'), -4, 1e-9)
  near(end('T0101\nG00 X70. Z0.\nM97 P50 L3\nM30\nN50 G00 W-2.\nM99'), -6, 1e-9)
  assert.throws(() => end('M98 P4711'), /O04711/)
  assert.equal(s.start('G04 P0.1\nM99'), true)
  for (let i = 0; i < 50; i++) s.tick(0.05)
  assert.equal(s.running, true, 'M99 repeats the main program')
})

test('ST-10 corner chamfer and radius', () => {
  const points = path('T0101 G97 S900 M03\nG00 X20. Z0.\nG01 X40. ,C2. F0.1\nZ-20. ,R3.\nX60.')
  const list = points.map((p) => [Math.round(p.x * 1000) / 1000, Math.round(p.z * 1000) / 1000])
  for (const p of [
    [36, 0],
    [40, -2],
    [40, -17],
    [46, -20],
  ])
    assert.ok(
      list.some((q) => q[0] === p[0] && q[1] === p[1]),
      p.join(),
    )
  // I, K and R are the short forms for right angles.
  const short = path('T0101 G97 S900 M03\nG00 X20. Z0.\nG01 X40. K-2. F0.1\nZ-20. R3.\nX60.')
  assert.deepEqual(short, points)
  assert.throws(() => plan('T0101 G97 S900 M03\nG00 X20. Z0.\nG01 X40. ,C2. F0.1\nG00 Z5.'), /straight G01/)
})

test('ST-10 M codes for the chuck, one M code per block, and unknown codes', () => {
  // The spindle stops first, then the chuck opens.
  const s = pendant()
  assert.equal(s.start('G97 S1000 M03\nG04 P0.5\nM11\nG04 P0.5\nM10\nM30'), true)
  let open = false
  for (let i = 0; i < 200 && s.running; i++) {
    s.tick(0.05)
    if (s.viseOpen) open = true
    if (s.viseOpen) assert.equal(s.rpm, 0)
  }
  assert.ok(open)
  assert.equal(s.status, 'complete', s.alarm)
  alarm('M11\nG97 S500 M03', /chuck/i)
  alarm('M08 M03 S500', /one M code/i)
  alarm('G43 H1', /G43/)
  alarm('G01 X10. Z0. F0.1', /spindle/)
})

test('ST-10 status codes are lathe codes', async () => {
  const { latheCodes } = await import('../src/cnc/lathePlanner')
  const s = run('T0202\nG96 S200 M03')
  const codes = latheCodes({ ...s.modal, css: 200, spindle: 1 })
  for (const code of ['G18', 'G21', 'G40', 'G54', 'G96', 'G99', 'T0202', 'M03'])
    assert.ok(codes.includes(code), code)
  assert.ok(!codes.some((c) => /G90|G94|G43|^H/.test(c)))
})

test('ST-10 X DIAMETER MEASURE and Z FACE MEASURE write the tool geometry', () => {
  const s = pendant('JOG')
  const { x, z } = s.offsets.tools[0]
  s.offsets.tools[0].x = s.offsets.tools[0].z = 0
  // The tool touches the 60 mm diameter and, later, the front face.
  s.machine = point(30 - 152, 0, -208)
  s.press('X DIAMETER MEASURE')
  assert.equal(s.measuring, true)
  for (const key of ['6', '0', '.']) s.press(key)
  s.press('ENTER')
  near(s.offsets.tools[0].x, x!, 1e-9)
  s.press('Z FACE MEASURE')
  near(s.offsets.tools[0].z, z!, 1e-9)
  // OFFSET turns the pages: geometry, wear, work.
  assert.equal(s.offsetTab, 'tool')
  s.press('OFFSET')
  assert.equal(s.offsetTab, 'wear')
  s.press('OFFSET')
  assert.equal(s.offsetTab, 'work')
  s.press('X DIAMETER MEASURE')
  assert.deepEqual(s.offsets.work[0], point())
})

test('ST-10 turret keys go from T1 to T12 and back', () => {
  const s = pendant()
  s.press('TURRET REV')
  finish(s)
  assert.equal(s.modal.tool, 12)
  s.press('TURRET FWD')
  finish(s)
  assert.equal(s.modal.tool, 1)
})

test('ST-10 tailstock: body by hand, quill by oil pressure, stops at the part', () => {
  const s = pendant('JOG')
  assert.equal(s.tail.quill, 0)
  // Far away: the quill runs out without reaching the part.
  s.tailstockPedal()
  for (let i = 0; i < 80; i++) s.tick(0.05)
  near(s.tail.quill, 95, 1e-9)
  assert.equal(s.tailHeld, false)
  assert.equal(s.moveTailstock(150), false, 'The body cannot move with the quill out')
  s.tailstockPedal()
  for (let i = 0; i < 80; i++) s.tick(0.05)
  assert.equal(s.tail.quill, 0)
  assert.equal(s.moveTailstock(150), true)
  assert.equal(s.moveTailstock(90), false)
  // The point touches the solid face at 100 mm.
  s.holdTailstock(1)
  s.tick(1)
  near(s.tail.quill, 12, 1e-6)
  s.holdTailstock(0)
  s.tick(1)
  near(s.tail.quill, 12, 1e-6)
  s.tsRapid = true
  s.holdTailstock(1)
  for (let i = 0; i < 80; i++) s.tick(0.05)
  s.holdTailstock(0)
  near(s.tail.quill, 50, 0.01)
  assert.equal(s.tailHeld, true)
  // M22 and M21 move the quill only.
  s.setMode('MEM')
  run('M22', s)
  near(s.tail.quill, 0, 1e-9)
  assert.equal(s.tail.body, 150)
  run('M21', s)
  near(s.tail.quill, 50, 0.01)
})
test('ST-10 tailstock center goes into a center hole up to its 60 degree cone', () => {
  const s = run('T0505 G97 S2000 M03\nG00 X0. Z5.\nG82 Z-6. R2. P200 F0.06\nG80\nG28 U0 W0')
  s.moveTailstock(150)
  run('M21', s)
  // The hole is 5 mm wide at the face: 2.5 / tan 30° deep.
  near(s.tail.quill, 50 + 2.5 * Math.sqrt(3), 0.3)
})

test('ST-10 collisions of tip, holder, turret and tailstock', () => {
  alarm('T0101\nG00 X20. Z-10.', /rapid|spindle/)
  alarm('T0101 G97 S1000 M03\nG00 X64. Z2.\nG01 X58. Z-106. F0.2', /jaw/i)
  // The insert is free, but the holder beside a deep plunge is not.
  alarm('T0101 G97 S1000 M03\nG00 X62. Z-50.\nG01 X40. F0.1', /holder/)
  alarm('T0303 G97 S1000 M03\nG00 X62. Z-50.\nG01 X16. F0.05', /too deep/)
  // The boring bar needs a hole that is larger than itself.
  alarm('T0808 G97 S1000 M03\nG00 X18. Z2.\nG01 Z-5. F0.1', /boring bar/i)
  // All tools need M03.
  alarm('T0101 G97 S1000 M04\nG00 X62. Z2.\nG00 X56.\nG01 Z-5. F0.2', /M03/)
  const s = pendant()
  s.moveTailstock(150)
  run('M21', s)
  alarm('T0101\nG00 X110. Z8.\nX20.', /live center/i, s)
})
test('ST-10 turret and neighbouring tools are checked, also while indexing', () => {
  const stock = new LatheStock()
  const tail = { body: 653, quill: 0 }
  const at = (tool: number, x: number, z: number) => {
    const { reach } = ST10.tools[tool - 1]
    return point(x / 2 - reach!.x, 0, stock.origin.z + z + reach!.z)
  }
  assert.equal(latheCollision(point(), 1, stock, tail, ST10), '')
  // Turning beside the jaws is possible, inside them it is not.
  assert.equal(latheCollision(at(1, 61, -90), 1, stock, tail, ST10), '')
  assert.match(latheCollision(at(1, 61, -101), 1, stock, tail, ST10), /jaw/)
  // Indexing at home is free, close to the part it is not.
  assert.equal(latheIndexCollision(point(), 1, 7, stock, tail, ST10), '')
  // The turning tools T2 and T3 just pass the bar, the long drill T7 meets the jaws.
  assert.equal(latheIndexCollision(at(1, 62, -20), 1, 3, stock, tail, ST10), '')
  assert.match(latheIndexCollision(at(1, 62, -20), 1, 7, stock, tail, ST10), /jaw/)
  assert.match(
    latheIndexCollision(
      at(1, 40, 2),
      1,
      2,
      new LatheStock({ width: 100, depth: 150, height: 100, material: 'steel' }),
      tail,
      ST10,
    ),
    /part/,
  )
  // The turret disc behind the tools hits an advanced tailstock.
  assert.match(latheCollision(at(1, 0, 60), 1, stock, { body: 200, quill: 30 }, ST10), /Tailstock/)
  const s = pendant()
  assert.equal(s.start(body('T0101\nG00 X62. Z-20.\nT0707')), true)
  finish(s)
  assert.match(s.alarm, /indexing/)
})

test('ST-10 feed hold does not stop the quill, emergency stop does', () => {
  const s = pendant()
  assert.equal(s.start('M21\nM30'), true)
  s.tick(0.5)
  s.hold()
  const quill = s.tail.quill
  s.tick(0.5)
  assert.ok(s.tail.quill > quill)
  s.eStop()
  const stopped = s.tail.quill
  s.tick(0.5)
  assert.equal(s.tail.quill, stopped)
})

test('ST-10 parting drops the front piece only', () => {
  const s = run(
    'T0101 G97 S1000 M03\nG00 X62. Z2.\nG90 X40. Z-40. F0.2\nG28 U0 W0\nT1212\nG00 X64. Z-30.\nG75 X-0.5 I3. F0.07\nG28 U0 W0',
  )
  near(stockOf(s).partedAt!, -30, 0.25)
  near(stockOf(s).parted!.length, 27, 0.5)
  near(stockOf(s).parted!.radius, 20, 0.05)
  assert.equal(stockOf(s).sample(-10), undefined)
  assert.ok(stockOf(s).sample(-31))
  // Facing the end is not parting.
  assert.equal(stockOf(run('T0101 G97 S1000 M03\nG00 X62. Z-1.\nG01 X-1.8 F0.1\nG00 Z5.')).partedAt, null)
})

test('ST-10 load meter follows the removed volume', () => {
  const s = pendant()
  s.start(body('T0101 G97 S1000 M03\nG00 X62. Z2.\nX56.\nG01 Z-60. F0.3'))
  let peak = 0
  for (let i = 0; i < 4000 && s.running; i++) {
    s.tick(0.05)
    peak = Math.max(peak, s.load)
  }
  // π (30² - 28²) mm² × 300 mm/min × 800 N/mm², against 102 N·m at 1000 rpm.
  const watts = (Math.PI * (30 ** 2 - 28 ** 2) * 5 * 800) / 1000
  near(peak, (100 * watts) / ((102 * 1000 * Math.PI) / 30), 2)
  assert.ok(s.load < 1)
})

test('ST-10 chuck, bar replacement and work limits', () => {
  const s = pendant()
  const bar = { width: 80, depth: 120, height: 80, material: 'steel' } as const
  assert.equal(s.replaceStock(bar), false)
  assert.equal(s.toggleVise(), true)
  assert.equal(s.replaceStock(bar), true)
  assert.equal(s.viseOpen, false)
  assert.deepEqual([s.stock.blank.width, s.stock.blank.depth, s.stock.blank.material], [80, 120, 'steel'])
  s.setMode('JOG')
  assert.equal(s.selectAxis('y', 1), false)
  s.moveTailstock(150)
  s.toggleVise()
  assert.match(s.setupBlock({ ...bar, depth: 200 }), /tailstock/i)
})

for (const { name, text } of samples) {
  if (name === 'O01007.nc') continue
  test('ST-10 sample ' + name + ' runs from start to finish', () => {
    const s = pendant()
    s.index = samples.findIndex((p) => p.name === name)
    assert.equal(s.start(text), true, s.alarm)
    finish(s)
    assert.equal(s.status, 'complete', s.alarm)
    assert.equal(s.parts, 1)
    const expected: Record<string, [z: number, outer: number, inner: number][]> = {
      'O01001.nc': [
        [-1, 26, 0],
        [-10, 28, 0],
        [-40, 42, 0],
        [-50, 46, 0],
        [-70, 50, 0],
      ],
      'O01002.nc': [
        [-1, 22, 0],
        [-15, 24, 0],
        [-32, 20, 0],
        [-50, 44, 0],
      ],
      'O01003.nc': [
        [-1, 52, 30],
        [-10, 52, 28],
        [-30, 52, 22],
      ],
      'O01005.nc': [
        [-1, 56, 12],
        [-20, 58, 12],
      ],
      'O01006.nc': [
        [-5, 54, 0],
        [-9, 44, 0],
        [-15, 54, 0],
        [-49, 44, 0],
      ],
    }
    for (const [z, outer, inner] of expected[name] ?? []) {
      near(outside(s, z), outer, 0.05, 'outside Z' + z)
      near(inside(s, z), inner, 0.05, 'inside Z' + z)
    }
    if (name === 'O01004.nc') near(stockOf(s).parted!.length, 62, 0.5)
  })
}

test('a long drill on the far side of the turret still hits the headstock', () => {
  const stock = new LatheStock({ width: 60, depth: 100, height: 60, material: 'aluminum' }, 0, ST10)
  const tail = { body: LATHE.tailstock.far, quill: 0 }
  // T01 is active and T07, 110 mm long, points away from the spindle.
  // Its tip meets the bulkhead when the tool plane is 110 mm in front of it.
  const contact = 110 - LATHE.tipPlane
  assert.equal(latheCollision(point(0, 0, contact + 1), 1, stock, tail, ST10), '')
  assert.match(latheCollision(point(0, 0, contact - 1), 1, stock, tail, ST10), /headstock/)
})
