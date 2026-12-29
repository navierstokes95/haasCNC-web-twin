import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { Box3, Group, Mesh, Object3D, Raycaster, Vector3 } from 'three'
import { LATHE, ST10, tableCenter, tip } from '../src/cnc/machine'
import { latheCollision } from '../src/cnc/latheCollision'
import { LatheStock, isDrill } from '../src/cnc/latheStock'
import { LathePendant } from '../src/panel/lathePendant'
import { st10Chuck } from '../src/scene/st10/chuck'
import { st10Enclosure } from '../src/scene/st10/enclosure'
import { st10Interior } from '../src/scene/st10/interior'
import { FRONT_Z, JAW_X, OPENING, OPENING_X } from '../src/scene/st10/layout'
import { st10Turret } from '../src/scene/st10/turret'

// These tests read positions from the built 3D machine and compare them with
// the Haas layout drawing of 12/20/2024 and with the controller.
const close = (a: number, b: number, d = 1e-3, what = '') =>
  assert.ok(Math.abs(a - b) <= d, what + ' ' + a + ' != ' + b)

function build() {
  const s = new LathePendant([{ name: 'O1.nc', text: 'O1\nM30' }])
  const root = new Group()
  const outer = st10Enclosure(root)
  const inside = new Group()
  root.add(inside)
  const belt = st10Interior(inside)
  const chuck = st10Chuck(inside, s.stock)
  const turret = st10Turret(inside)
  const render = () => {
    outer.update(s)
    chuck.update(s)
    turret.update(s, 0)
    root.updateMatrixWorld(true)
  }
  render()
  const named = (name: string) => {
    const found = root.getObjectByName(name)
    assert.ok(found, name)
    return found
  }
  return { s, root, outer, chuck, belt, render, named }
}
// Vertices of an object, in the coordinates of another one or of the world.
function vertices(object: Object3D, frame?: Object3D) {
  const points: Vector3[] = []
  object.traverseVisible((child) => {
    if (!(child instanceof Mesh)) return
    const position = child.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(child.matrixWorld)
      points.push(frame ? frame.worldToLocal(p) : p)
    }
  })
  return points
}

test('ST-10 spindle axis is 991 mm above the floor and the bar turns around it', () => {
  const { chuck } = build()
  const box = new Box3().setFromPoints(vertices(chuck.surface))
  const center = box.getCenter(new Vector3())
  close(center.y, 991, 0.01)
  close(center.z, 0, 0.01)
  close(box.max.y - box.min.y, 60, 0.1)
  // Jaw face to the end of the bar.
  close(box.min.x, JAW_X, 0.01)
  close(box.max.x, JAW_X + 100, 0.3)
})

test('ST-10 turret turns around an axis parallel to the spindle and faces the chuck', () => {
  const { s, named, render } = build()
  const disc = named('disc')
  const world = (local: Vector3) => local.transformDirection(disc.matrixWorld)
  const before = world(new Vector3(1, 0, 0))
  close(before.x, 1)
  s.modal.tool = 4
  render()
  const after = world(new Vector3(1, 0, 0))
  close(after.distanceTo(before), 0)
  // The disc is flat along the spindle: 332 mm across the flats, 84 mm thick.
  s.modal.tool = 1
  render()
  const drum = vertices(disc, named('cross')).filter((p) => p.x >= LATHE.turret.face && p.x <= 90)
  const inPlate = drum.filter((p) => Math.abs(p.x - 90) < 1e-3)
  const reach = Math.max(...inPlate.map((p) => Math.hypot(p.y, p.z)))
  close(reach * Math.cos(Math.PI / 12), 166, 0.1)
})

test('ST-10 X axis moves on a slide at 45 degrees and Z along the spindle', () => {
  const { s, named, render } = build()
  const cross = named('cross')
  const position = () => cross.getWorldPosition(new Vector3())
  const home = position()
  s.machine.x = -100
  render()
  const move = position().sub(home)
  // Towards the spindle means down and to the operator.
  close(move.x, 0)
  close(move.y, -100 * Math.SQRT1_2)
  close(move.z, 100 * Math.SQRT1_2)
  s.machine.x = 0
  s.machine.z = -50
  render()
  const along = position().sub(home)
  close(along.x, -50)
  close(along.y, 0)
  close(along.z, 0)
})

test('ST-10 cutting points in the 3D machine are where the controller has them', () => {
  const { s, named, chuck, render } = build()
  s.machine.x = -120
  s.machine.z = -80
  for (const [i, tool] of ST10.tools.entries()) {
    s.modal.tool = i + 1
    render()
    const point = tip(s.machine, i + 1, tableCenter(ST10), ST10)
    const all = vertices(named('tool-' + (i + 1)), chuck.slide)
    const what = 'T' + (i + 1)
    if (isDrill(tool) || tool.kind === 'Tap') {
      const front = Math.min(...all.map((p) => p.x))
      close(front, point.z, 0.05, what + ' Z')
      const nose = all.filter((p) => p.x < front + 0.01)
      const y = nose.reduce((sum, p) => sum + p.y, 0) / nose.length
      close(y, point.x, 0.05, what + ' X')
    } else {
      // The insert lies in the plane of the spindle axis. Its tip is the vertex
      // furthest away from the turret center.
      const distance = Math.min(...all.map((p) => Math.hypot(p.x - point.z, p.y - point.x, p.z)))
      close(distance, 0, 0.05, what)
      const inward = !!tool.shank
      const edge = inward
        ? Math.max(...all.filter((p) => p.x < point.z + 4).map((p) => p.y))
        : Math.min(...all.map((p) => p.y))
      close(edge, point.x, inward ? 0.7 : 0.05, what + ' edge')
    }
  }
})

test('ST-10 tools reach the centerline by the distances of the drawing', () => {
  const { s, named, chuck, render } = build()
  // Machine zero: turning tools 152 mm, ID holders 185 mm above the centerline.
  s.modal.tool = 1
  render()
  close(Math.min(...vertices(named('tool-1'), chuck.slide).map((p) => p.y)), 152, 0.05)
  s.modal.tool = 6
  render()
  const drill = vertices(named('tool-6'), chuck.slide)
  const front = Math.min(...drill.map((p) => p.x))
  const nose = drill.filter((p) => p.x < front + 0.01)
  close(nose.reduce((sum, p) => sum + p.y, 0) / nose.length, 185, 0.05)
})

test('ST-10 station numbers run counterclockwise seen from the chuck', () => {
  const { s, named, render } = build()
  s.modal.tool = 1
  render()
  const disc = named('cross')
  const at = (n: number) => {
    const points = vertices(named('tool-' + n), disc)
    return new Box3().setFromPoints(points).getCenter(new Vector3())
  }
  // Looking along +X, up is Y and right is +Z.
  const angle = (n: number) => Math.atan2(at(n).y, at(n).z)
  const step = angle(4) - angle(1)
  close(Math.atan2(Math.sin(step), Math.cos(step)), Math.PI / 2, 0.2)
})

test('ST-10 turret indexes through the shorter way and out of its coupling', () => {
  const { s, named, render } = build()
  const disc = named('disc')
  s.setMode('MDI')
  s.mdi = 'T1200'
  s.press('CYCLE START')
  for (let i = 0; i < 4000 && !s.toolChange; i++) s.tick(0.002)
  let lowest = 0
  while (s.toolChange) {
    render()
    lowest = Math.min(lowest, disc.position.x)
    assert.ok(disc.rotation.x <= 1e-9 && disc.rotation.x >= -Math.PI / 6 - 1e-9, String(disc.rotation.x))
    s.tick(0.01)
  }
  assert.ok(lowest < -2.9)
  render()
  assert.equal(s.modal.tool, 12)
  const y = Math.min(...vertices(named('tool-12'), named('cross')).map((p) => p.y))
  close(y, 152 - LATHE.turret.center, 0.05)
})

test('ST-10 door covers the 592 x 915 mm opening and slides to the left', () => {
  const { s, named, render, root } = build()
  const door = () => new Box3().setFromPoints(vertices(named('door')))
  const right = OPENING_X + OPENING.width
  const shut = door()
  assert.ok(shut.min.x <= OPENING_X && shut.max.x >= right - 0.01)
  assert.ok(shut.min.y <= 682 && shut.max.y >= 680 + 915)
  s.door = 1
  render()
  const open = door()
  assert.ok(open.max.x < shut.max.x)
  close(open.max.x, OPENING_X, 0.01)
  // From the operator, rays through the opening reach the working area.
  const ray = new Raycaster()
  const seen = (x: number, y: number) => {
    ray.set(new Vector3(x, y, 1500), new Vector3(0, 0, -1))
    const hit = ray.intersectObject(root)[0]
    return hit?.point.z ?? -Infinity
  }
  for (const x of [OPENING_X + 6, OPENING_X + 296, right - 6])
    for (const y of [690, 1150, 1585]) assert.ok(seen(x, y) < FRONT_Z - 100, x + ',' + y)
  assert.ok(seen(OPENING_X - 20, 1150) > FRONT_Z - 60)
  assert.ok(seen(right + 20, 1150) > FRONT_Z - 60)
})

test('ST-10 outside dimensions and chip outlet follow the drawing', () => {
  const { outer } = build()
  const box = new Box3().setFromPoints(vertices(outer.group).filter((p) => p.y > 20))
  close(box.max.y, 1842, 13)
  // 3437 mm wide with the conveyor, which leaves on the right.
  close(box.max.x - box.min.x, 3437, 13)
  close(box.max.x, OPENING_X + 2344, 13)
})

test('ST-10 turret stays inside the working area over the full travel', () => {
  const { s, named, render } = build()
  for (const x of [0, -100, -200])
    for (const z of [0, -200, -406]) {
      s.machine.x = x
      s.machine.z = z
      for (const tool of [1, 6, 7]) {
        s.modal.tool = tool
        render()
        const box = new Box3().setFromPoints(vertices(named('disc')))
        // Long drills reach the headstock before the end of the Z travel. The
        // controller must report exactly that.
        const reason = latheCollision(s.machine, tool, s.stock as LatheStock, s.tail, ST10)
        assert.equal(box.min.x < OPENING_X - 16, reason === 'Turret collision with the headstock', 'Z' + z)
        assert.ok(box.max.y < 1593, 'ceiling')
        assert.ok(box.min.y > 700, 'chip pan at X' + x + ': ' + box.min.y)
        assert.ok(box.min.z > -618, 'rear wall')
        assert.ok(box.max.z < FRONT_Z - 40, 'door')
      }
    }
})

test('ST-10 quill moves the live center, not the tailstock body', () => {
  const { s, root, render } = build()
  assert.ok(s.moveTailstock(300))
  render()
  // Leftmost point of everything on the centerline to the right of the bar.
  const nose = () => {
    const ray = new Raycaster(new Vector3(JAW_X + 120, 991, 0), new Vector3(1, 0, 0))
    return ray.intersectObject(root)[0].point.x
  }
  close(nose(), JAW_X + 300, 0.5)
  s.tail = { ...s.tail, quill: 95 }
  render()
  close(nose(), JAW_X + 205, 0.5)
  assert.equal(s.tail.body, 300)
})

test('ST-10 assemblies build and animate', () => {
  const { s, render, chuck, belt } = build()
  assert.ok(belt)
  assert.ok(chuck.surface instanceof Mesh)
  s.doorOpen = true
  s.tail = { body: 300, quill: 60 }
  s.modal.spindle = 1
  s.modal.rpm = 1500
  s.modal.coolant = true
  s.tick(0.1)
  render()
  for (const step of [1, 2, 7, 12]) {
    s.modal.tool = step
    render()
  }
})
