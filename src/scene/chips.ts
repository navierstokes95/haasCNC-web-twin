import * as T from 'three'
import type { Controller } from '../cnc/controller'
import { LATHE, clamp, isLathe, VISE } from '../cnc/machine'
import { finishes } from './materials'
import { metal } from './parts'
import { PAN_Y } from './st10/chuck'

// Visual chips only. Geometry removal and volume measurements live in Stock / LatheStock.
export function chips(parent: T.Group) {
  const capacity = 120
  const strip = new T.TorusGeometry(0.84, 0.22, 4, 8, Math.PI * 1.44)
  const batch = new T.InstancedMesh(strip, metal(0xe1ebf5, 0.85, 0.26), capacity)
  batch.frustumCulled = false
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(batch)
  const particles = Array.from({ length: capacity }, () => ({
    x: 0,
    y: 0,
    z: 0,
    x0: 0,
    y0: 0,
    z0: 0,
    dx: 0,
    dy: 0,
    dz: 0,
    age: Infinity,
    size: 1,
    spin: 0,
  }))
  const obj = new T.Object3D()
  let next = 0,
    seen = 0,
    generation = -1
  return (s: Controller, dt: number) => {
    const lathe = isLathe(s.spec)
    if (generation !== s.stock.generation) {
      generation = s.stock.generation
      batch.material.color.setHex(finishes[s.stock.blank.material].chip)
      seen = 0
      for (const chip of particles) chip.age = Infinity
    }
    const amount = s.stock.removed - seen
    seen = s.stock.removed
    if (amount > 0 && s.rpm && (s.running || s.jogDir)) {
      const p = s.physical
      for (let i = 0; i < clamp(Math.ceil(amount / 4), 1, 22); i++) {
        const chip = particles[next]
        next = (next + 1) % capacity
        const a = next * 2.4
        if (lathe) {
          // x runs along the spindle, y points up and back to the turret and
          // z up to the operator. The chips leave over the rake face, along z.
          chip.x0 = chip.x = s.stock.blank.depth + p.z + Math.cos(a) * 1.5
          chip.y0 = chip.y = p.x + 0.5
          chip.z0 = chip.z = Math.sin(a) * 1.5
          const dir = s.modal.spindle || 1
          chip.dx = 75 * Math.cos(a * 1.7)
          chip.dy = 40 + 110 * Math.sin(a * 3.1)
          chip.dz = dir * (170 + 90 * Math.cos(a * 2.3))
        } else {
          const r = s.spec.tools[s.modal.tool - 1].diameter * 0.5
          chip.x0 = chip.x = p.x + Math.cos(a) * r
          chip.y0 = chip.y = s.stock.top + 0.2
          chip.z0 = chip.z = -p.y + Math.sin(a) * r
          chip.dx = 115 * Math.cos(a + 0.4) * s.modal.spindle
          chip.dy = 325 + 94 * Math.cos(a * 4)
          chip.dz = 130 * Math.sin(a + 0.4) * s.modal.spindle
        }
        chip.age = -(next % 5) * 0.012
        chip.spin = next * 9.87
        chip.size = (lathe ? 1.25 : 1) + Math.sin(a * 23) * 0.38
      }
    }
    let count = 0
    for (const chip of particles) {
      if (chip.age > 2) continue
      if (s.powered && !s.emergency) {
        chip.age = chip.age <= 0 ? -chip.age + 0.002 : chip.age + dt
        if (lathe) {
          // Gravity points along -y -z in the tilted frame. They land in the pan.
          const time = chip.age
          const drop =
            (chip.dy * time + chip.y0 + chip.dz * time + chip.z0) * Math.SQRT1_2 - 4905 * time * time
          if (drop > PAN_Y - LATHE.spindleHeight) {
            chip.x = chip.x0 + chip.dx * time
            chip.y = chip.y0 + chip.dy * time - 4905 * Math.SQRT1_2 * time * time
            chip.z = chip.z0 + chip.dz * time - 4905 * Math.SQRT1_2 * time * time
            chip.spin += time * 5.2
          }
        } else {
          const time = Math.min(chip.age, 0.125)
          const x = chip.x0 + chip.dx * time,
            z = chip.z0 + chip.dz * time
          const sample = s.stock.sample(x, -z)
          const floor = sample ? s.stock.top + sample.z : VISE.bed
          if (chip.y > floor + 0.09) {
            chip.x = x
            chip.z = z
            chip.y = Math.max(floor, s.stock.top + 0.2 + chip.dy * time - 4905 * time * time)
            chip.spin += time * 4.1
          }
        }
      }
      obj.position.set(chip.x, chip.y + 0.4, chip.z)
      obj.rotation.set(Math.PI / 2 + 0.4 * Math.sin(chip.spin), chip.spin * 0.2, chip.spin)
      obj.scale.setScalar(chip.size * clamp((2 - chip.age) * 2, 0, 1))
      obj.updateMatrix()
      batch.setMatrixAt(count++, obj.matrix)
    }
    batch.count = count
    batch.visible = count > 0
    batch.instanceMatrix.needsUpdate = true
    return count > 0 && s.powered && !s.emergency
  }
}
