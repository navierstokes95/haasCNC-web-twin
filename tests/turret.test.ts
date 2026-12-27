import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { Box3, Group, Mesh, Vector3 } from 'three'
import { ICUT4000 } from '../src/cnc/machine'
import { FanucPanel } from '../src/fanuc/panel'
import { icutSpindle } from '../src/scene/icut/head'
import { LIFT, STEP, turretPose } from '../src/scene/icut/turret'

const { pockets, tools, tableHeight, maxNose } = ICUT4000
const station = new Vector3(0, tableHeight + maxNose, 0)
const close = (a: number, b: number, d = 1e-6) => assert.ok(Math.abs(a - b) < d, a + ' != ' + b)

function fixture(current = 1) {
  const root = new Group()
  const head = icutSpindle(root)
  const s = new FanucPanel([{ name: 'O1.nc', text: 'O1\nM30' }])
  s.modal.tool = current
  s.machine.z = 0
  const render = () => {
    head.update(s, 0)
    root.updateMatrixWorld(true)
    assert.ok(head.shaft.children.length <= 1)
    for (const [i, tool] of head.tools.entries())
      assert.ok(tool.parent === head.shaft || tool.parent === head.magazine.pockets[i])
  }
  const change = (tool: number) => {
    s.setMode('MDI')
    s.mdi = 'T' + tool + ' M06'
    s.press('CYCLE START')
    for (let i = 0; i < 500 && s.segment?.kind !== 'atc'; i++) s.tick(0.001)
    assert.equal(s.segment?.kind, 'atc', s.alarm)
  }
  const advance = (f: number) => {
    s.tick((f - s.toolChange) * s.segment!.seconds)
    render()
  }
  render()
  return { root, s, head, render, change, advance }
}
const position = (part: Group) => part.getWorldPosition(new Vector3())
function vertices(part: Group, visit: (p: Vector3) => void) {
  const p = new Vector3()
  part.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return
    const pos = mesh.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) visit(p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld))
  })
}

test('all 21 pockets dock upright on the spindle axis', () => {
  const { head, root } = fixture()
  for (let tool = 1; tool <= pockets; tool++) {
    head.magazine.update(turretPose(tool, tool, 0.17))
    root.updateMatrixWorld(true)
    const pocket = head.magazine.pockets[tool - 1]
    close(position(pocket).distanceTo(station), 0)
    const up = new Vector3(0, 1, 0).transformDirection(pocket.matrixWorld)
    close(up.y, 1)
  }
})
test('the disc indexes by the shortest route and only while the head is lifted', () => {
  for (let a = 1; a <= pockets; a++)
    for (let b = 1; b <= pockets; b++) {
      if (a === b) continue
      const start = turretPose(a, b, 0.17),
        end = turretPose(a, b, 0.83)
      close(Math.cos(end.angle + (b - 1) * STEP), 1)
      assert.ok(Math.abs(end.angle - start.angle) <= Math.PI + 1e-6)
      for (let f = 0; f <= 1; f += 0.01) {
        const p = turretPose(a, b, f)
        if (p.angle !== start.angle && Math.abs(p.angle - end.angle) > 1e-9) {
          assert.equal(p.attached, 0)
          close(p.lift, LIFT)
        }
        if (p.lift > 0) close(p.swing, 1)
        if (p.attached) close(p.lift, 0)
      }
    }
})
test('M06 hands over intact tools and a feed hold freezes the change', () => {
  const { s, head, change, advance, render } = fixture(20)
  const old = head.tools[19],
    next = head.tools[0]
  change(1)
  for (const f of [0.165, 0.175]) {
    advance(f)
    close(position(old).distanceTo(station), 0)
    close(new Box3().setFromObject(old, true).min.y, station.y - tools[19].length, 1e-3)
    assert.equal(old.parent, f < 0.17 ? head.shaft : head.magazine.pockets[19])
  }
  advance(0.5)
  assert.equal(head.shaft.children.length, 0)
  const before = head.tools.map(position)
  s.press('FEED HOLD')
  s.tick(2)
  render()
  assert.equal(s.status, 'hold')
  assert.deepEqual(head.tools.map(position), before)
  s.press('CYCLE START')
  for (const f of [0.825, 0.835]) {
    advance(f)
    close(position(next).distanceTo(station), 0)
    assert.equal(next.parent, f < 0.83 ? head.magazine.pockets[0] : head.shaft)
  }
  s.tick(5)
  render()
  assert.equal(s.modal.tool, 1)
  assert.equal(next.parent, head.shaft)
  close(position(next).distanceTo(station), 0)
})
test('an emergency stop during the change leaves the old tool in the spindle', () => {
  const { s, head, change, advance, render } = fixture(3)
  change(8)
  advance(0.5)
  s.press('EMERGENCY STOP')
  render()
  assert.equal(s.modal.tool, 3)
  assert.equal(head.tools[2].parent, head.shaft)
  assert.equal(head.moving.position.y, station.y)
})
test('the turret clears the head during the change and at every height', () => {
  const { s, head, change, advance, render } = fixture()
  // Envelope of the head: the nose, the cartridge and the box above it.
  const inside = (p: Vector3, base: number) => {
    const y = p.y - base,
      r = Math.hypot(p.x, p.z)
    if (y > 0 && y < 41) return r < 32 + y * 0.4
    if (y >= 41 && y < 160) return r < 53
    if (y >= 160 && y < 215) return Math.abs(p.x) < 88 && p.z < 72 && p.z > -100
    if (y >= 215 && y < 500) return Math.abs(p.x) < 113 && p.z < 78 && p.z > -300
    if (y >= 500 && y < 1000) return Math.abs(p.x) < 94 && p.z < 78 && p.z > -300
    return false
  }
  const check = (label: string) => {
    const mounted = head.shaft.children[0]
    vertices(head.magazine.swing, (p) => {
      // A docked tool reaches into the taper, which is hollow.
      const docked = Math.hypot(p.x, p.z) < 26 && p.y - head.moving.position.y < 72
      assert.ok(docked || !inside(p, head.moving.position.y), label + ' at ' + p.toArray().map(Math.round))
    })
    assert.ok(!mounted || mounted.parent === head.shaft)
  }
  for (const z of [0, -60, -120, -180, -240, -300]) {
    s.machine.z = z
    render()
    check('Z' + z)
  }
  s.machine.z = 0
  change(11)
  for (let f = 0.02; f < 0.99; f += 0.04) {
    advance(f)
    check('ATC ' + f.toFixed(2))
  }
})
test('a tap is drawn to its programmed length', () => {
  const { head } = fixture()
  for (const [i, tool] of tools.entries()) {
    const box = new Box3()
    head.tools[i].removeFromParent()
    head.tools[i].updateMatrixWorld(true)
    box.setFromObject(head.tools[i], true)
    close(box.min.y, -tool.length, 0.01)
  }
})
