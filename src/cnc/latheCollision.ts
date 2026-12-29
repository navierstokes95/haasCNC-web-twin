import { LATHE, type MachineSpec, type Point, type Tool } from './machine'
import { isDrill, LatheStock } from './latheStock'

// Clearance of the whole turret with its twelve tools from everything on the
// spindle axis. Distances along the axis start at the jaw face, to the right.
//
// Seen along the spindle, the turret center is D away from the spindle center.
// Each tool is a box from the turret flat to its tip. All other bodies are
// round, so the distance from the spindle center to a box decides.
export type Tailstock = { body: number; quill: number }

const STATION = Math.PI / 6
const { turret, chuckRadius, jawFace, chuckFace, spindleFace } = LATHE
// The chuck parts below are typical sizes; assumptions.
const JAW_REACH = 42 // from the gripped surface to the outside of a jaw
export const jawRadius = (r: number) => Math.min(90, r + JAW_REACH)
// Live center, quill and tailstock casting: distance from the point, radius.
export const CENTER = { cone: 24, tip: 14, housing: 22, quillFace: 60, quill: 30, body: 52 }
const HOLDER = { halfWidth: 38, front: 2, back: 84 }

type Box = { inner: number; outer: number; half: number; from: number; to: number }

// Parts of a tool and its holder. from and to are relative to the turning tools.
export function toolBoxes(tool: Tool): Box[] {
  const { x, z } = tool.reach!
  if (!tool.shank) {
    const tip = turret.center - x
    return [{ inner: turret.flat, outer: tip, half: 12, from: 0, to: 25 }]
  }
  const { bore } = turret
  const radius = isDrill(tool) || tool.kind === 'Tap' ? Math.max(tool.shank, tool.diameter / 2) : tool.shank
  return [
    { inner: turret.flat, outer: bore + 27, half: HOLDER.halfWidth, from: HOLDER.front, to: HOLDER.back },
    { inner: bore - radius, outer: bore + radius, half: radius, from: -z, to: HOLDER.front },
  ]
}

// Cover of the spindle nose in front of the bulkhead; an assumption.
const NOSE = 105
const HEADSTOCK = 'Turret collision with the headstock'
const longest = (spec: MachineSpec) => Math.max(...spec.tools.map((t) => t.reach?.z ?? 0))
type Body = { name: string; from: number; to: number; radius: number; cone?: boolean }
function bodies(stock: LatheStock, tail: Tailstock): Body[] {
  const point = tail.body - tail.quill
  return [
    { name: HEADSTOCK, from: -1000, to: -jawFace, radius: 1000 },
    { name: HEADSTOCK, from: -jawFace, to: spindleFace - jawFace, radius: NOSE },
    { name: 'Chuck collision', from: spindleFace - jawFace, to: chuckFace - jawFace, radius: chuckRadius },
    { name: 'Chuck jaw collision', from: chuckFace - jawFace, to: 0.5, radius: jawRadius(stock.radius) },
    {
      name: 'Tailstock live center collision',
      from: point,
      to: point + CENTER.cone,
      radius: CENTER.tip,
      cone: true,
    },
    {
      name: 'Tailstock live center collision',
      from: point + CENTER.cone,
      to: point + CENTER.quillFace,
      radius: CENTER.housing,
    },
    {
      name: 'Tailstock quill collision',
      from: point + CENTER.quillFace,
      to: tail.body + CENTER.quillFace,
      radius: CENTER.quill,
    },
    { name: 'Tailstock collision', from: tail.body + CENTER.quillFace, to: 2000, radius: CENTER.body },
  ]
}

// Reason why the turret cannot be here, or an empty text. turn is the angle by
// which the turret is away from the active station while it indexes.
export function latheCollision(
  machine: Point,
  active: number,
  stock: LatheStock,
  tail: Tailstock,
  spec: MachineSpec,
  turn = 0,
): string {
  const D = machine.x + turret.center
  const at = machine.z - LATHE.jawZ
  const list = bodies(stock, tail)
  const widest = Math.max(jawRadius(stock.radius), chuckRadius, NOSE, CENTER.body)
  // Long tools reach the headstock wall from any station.
  if (at - longest(spec) < -jawFace) return HEADSTOCK
  // Nothing reaches the axis from here. This is the usual case.
  if (at > spindleFace - jawFace + 130 && D - 230 > widest) return ''
  const hit = (distance: number, from: number, to: number, own: boolean) => {
    for (const body of list) {
      const a = Math.max(from, body.from),
        b = Math.min(to, body.to)
      if (a >= b) continue
      const radius = body.cone ? Math.min(body.radius, (b - body.from) / Math.sqrt(3)) : body.radius
      if (distance < radius) return body.name
    }
    // The stock itself checks the active tool, which is allowed to cut.
    if (!own && distance < stock.largest(from - stock.length, to - stock.length))
      return 'Turret collision with the part'
    return ''
  }
  const face = D - (turn ? turret.corner : turret.flat)
  const disc = hit(face, at + turret.face, at + turret.face + turret.thickness, false)
  if (disc) return disc
  for (let n = 1; n <= spec.pockets; n++) {
    const tool = spec.tools[n - 1]
    if (!tool?.reach) continue
    const angle = (n - active) * STATION + turn
    const along = D * Math.cos(angle),
      aside = Math.abs(D * Math.sin(angle))
    if (along < 0) continue
    const own = n === active && !turn
    for (const [i, box] of toolBoxes(tool).entries()) {
      const distance = Math.hypot(
        Math.max(box.inner - along, 0, along - box.outer),
        Math.max(aside - box.half, 0),
      )
      const edge = i === 1 || !tool.shank
      // A tool on the centerline may go through the part into the open jaws.
      const from = at + box.from
      if (own && edge && tool.shank) {
        const inside = distance + 2 * box.half < stock.radius
        if (inside && from > -LatheStock.inJaws && from < stock.length) {
          const reason = tailHit(list, distance, from, at + box.to)
          if (reason) return reason
          continue
        }
      }
      const reason = hit(distance, from, at + box.to, own && edge)
      if (reason) return reason
    }
  }
  return ''
}
function tailHit(list: Body[], distance: number, from: number, to: number) {
  for (const body of list.slice(4)) {
    const a = Math.max(from, body.from),
      b = Math.min(to, body.to)
    const radius = body.cone ? Math.min(body.radius, (b - body.from) / Math.sqrt(3)) : body.radius
    if (a < b && distance < radius) return body.name
  }
  return ''
}

// Checks a straight move every 2 mm. at is the part of the move that is free.
export function latheMoveCollision(
  from: Point,
  to: Point,
  active: number,
  stock: LatheStock,
  tail: Tailstock,
  spec: MachineSpec,
) {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 2))
  for (let s = 1; s <= steps; s++) {
    const t = s / steps
    const p = { x: from.x + (to.x - from.x) * t, y: 0, z: from.z + (to.z - from.z) * t }
    const reason = latheCollision(p, active, stock, tail, spec)
    if (reason) return { at: (s - 1) / steps, reason }
  }
}

// Shortest way from one station to another, in stations. Positive is forward.
export function indexSteps(from: number, to: number, stations: number) {
  const steps = (to - from + stations) % stations
  return steps > stations / 2 ? steps - stations : steps
}
export function latheIndexCollision(
  machine: Point,
  from: number,
  to: number,
  stock: LatheStock,
  tail: Tailstock,
  spec: MachineSpec,
) {
  const steps = indexSteps(from, to, spec.pockets)
  const count = Math.abs(steps) * 6
  for (let i = 1; i <= count; i++) {
    const turn = -((steps * STATION * i) / count)
    const reason = latheCollision(machine, from, stock, tail, spec, turn || 1e-9)
    if (reason) return reason
  }
  return ''
}

export function latheSetupCollision(
  machine: Point,
  tool: number,
  next: LatheStock,
  tail: Tailstock,
  spec: MachineSpec,
): string {
  if (tail.body - tail.quill < next.length)
    return 'The tailstock is in the way. Retract the quill or move the tailstock back.'
  const retract = 'Retract the turret with +X or +Z in HANDLE JOG.'
  if (latheCollision(machine, tool, next, tail, spec)) return 'The turret is in the way. ' + retract
  const tip = {
    x: machine.x + (spec.tools[tool - 1]?.reach?.x ?? 0),
    z: machine.z - (spec.tools[tool - 1]?.reach?.z ?? 0) - next.origin.z,
  }
  if (tip.z < 2 && Math.abs(tip.x) < next.largest(tip.z - 2, 0) + 2)
    return 'The tool is in the way of the part. ' + retract
  return ''
}
