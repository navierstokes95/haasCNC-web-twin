import { point, type Point } from './machine'

export type Trace = { to: Point; rapid: boolean }
type Job = {
  start: Point
  // Finished contour after the start point, including the P block.
  contour: Point[]
  // Direction of the roughing passes: Z for G71, X for G72.
  along: 'x' | 'z'
  depth: number
  retract: number
  // Finish allowance (U/2, W) and the additional rough allowance (I, K).
  finish: { x: number; z: number }
  rough: { x: number; z: number }
  // Type II: the contour may go down into pockets.
  pocket: boolean
  rapidApproach: boolean
  // Nose compensation shifts the ends of the contour by up to this distance.
  slack: number
  fail: (message: string) => never
  budget: number
}
// u: distance along the passes from the start. v: depth below the start.
type Flat = { u: number; v: number }
type Cut = { from: number; to: number; first: number; last: number; open: boolean }

const EPS = 1e-6

// Parts of the contour that are deeper than the level.
function below(path: Flat[], level: number): Cut[] {
  const cuts: Cut[] = []
  let open: Cut | null =
    path[0].v > level + EPS ? { from: -Infinity, to: 0, first: 0, last: 0, open: true } : null
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i]
    const cross = () => a.u + ((b.u - a.u) * (level - a.v)) / (b.v - a.v)
    if (!open && b.v > level + EPS) open = { from: cross(), to: 0, first: i, last: i, open: false }
    else if (open && b.v <= level + EPS) {
      cuts.push({ ...open, to: cross(), last: i })
      open = null
    }
  }
  if (open) cuts.push({ ...open, to: path.at(-1)!.u, last: path.length })
  return cuts
}

// Roughing passes of G71 and G72 followed by the pass along the contour that
// leaves the finish allowance. Works for every quadrant.
export function roughing(job: Job): Trace[] {
  const { start, along, depth, retract, fail } = job
  const across = along === 'z' ? 'x' : 'z'
  const end = job.contour.at(-1)!
  const su = Math.sign(end[along] - start[along])
  const deepest = job.contour.reduce((a, b) =>
    Math.abs(b[across] - start[across]) > Math.abs(a[across] - start[across]) ? b : a,
  )
  const sv = Math.sign(deepest[across] - start[across])
  if (!su || !sv) return fail('The contour does not leave the start position')
  const flat = (p: Point, dx = 0, dz = 0): Flat => {
    const moved = { x: p.x + dx, z: p.z + dz }
    return { u: su * (moved[along] - start[along]), v: sv * (moved[across] - start[across]) }
  }
  const real = ({ u, v }: Flat): Point => ({
    ...point(),
    [along]: start[along] + su * u,
    [across]: start[across] + sv * v,
  })
  const nominal = job.contour.map((p) => flat(p))
  const slack = job.slack + 1e-3
  for (let i = 1; i < nominal.length; i++) {
    const a = nominal[i - 1],
      b = nominal[i]
    if (b.u < a.u - slack) fail('The ' + along.toUpperCase() + ' direction of the contour must not change')
    if (!job.pocket && b.v > a.v + slack)
      fail('The contour has a pocket. Program X and Z in the P block for Type II roughing')
    b.u = Math.max(b.u, a.u)
    if (!job.pocket) b.v = Math.min(b.v, a.v)
  }
  const shifted = (dx: number, dz: number) => {
    const o = flat(start, dx, dz)
    return nominal.map(({ u, v }) => ({ u: u + o.u, v: v + o.v }))
  }
  const { finish, rough } = job
  const extra = { x: finish.x + rough.x, z: finish.z + rough.z }
  const path = shifted(extra.x, extra.z)
  const plane = flat(start, extra.x, extra.z).u
  const bottom = Math.max(...path.map((p) => p.v))
  if (bottom / depth > 2000) fail('The depth of cut D is too small')

  const traces: Trace[] = []
  let last: Flat = { u: 0, v: 0 }
  const go = (to: Flat, rapid: boolean) => {
    if (Math.hypot(to.u - last.u, to.v - last.v) < EPS) return
    if (traces.length > job.budget) fail('The roughing cycle has too many moves')
    traces.push({ to: real(to), rapid })
    last = to
  }
  let inPocket = false
  for (let level = depth; level < bottom - EPS; level += depth) {
    const above = level - depth
    for (const cut of below(path, level)) {
      if (cut.open) {
        if (inPocket) go({ u: last.u, v: Math.min(last.v, -retract) }, true)
        go({ u: plane, v: last.v }, true)
        go({ u: plane, v: level }, job.rapidApproach)
      } else {
        // Enter a pocket along its wall from the level of the previous pass.
        let i = cut.first - 1
        while (i > 0 && path[i].v > above + EPS) i--
        const a = path[i],
          b = path[i + 1]
        const u = a.v >= above ? a.u : a.u + ((b.u - a.u) * (above - a.v)) / (b.v - a.v)
        const clear = Math.max(-retract, above - retract)
        go({ u: last.u, v: Math.min(last.v, -retract) }, true)
        go({ u, v: Math.min(last.v, -retract) }, true)
        go({ u, v: clear }, true)
        go({ u, v: above }, false)
        for (let j = i + 1; j < cut.first; j++) go(path[j], false)
        go({ u: cut.from, v: level }, false)
      }
      inPocket = !cut.open
      go({ u: cut.to, v: level }, false)
      if (job.pocket) {
        // Follow the contour up to the previous pass, so no steps remain.
        for (let j = cut.last; j < path.length; j++) {
          const a = path[j - 1],
            b = path[j]
          if (b.v < above - EPS) {
            if (a.v > above + EPS)
              go({ u: a.u + ((b.u - a.u) * (above - a.v)) / (b.v - a.v), v: above }, false)
            break
          }
          if (b.v > level + EPS) break
          go(b, false)
          if (b.v <= above + EPS) break
        }
        go({ u: last.u, v: last.v - retract }, true)
      } else {
        const back = Math.min(retract, Math.max(0, last.u - plane))
        go({ u: last.u - back, v: last.v - retract }, true)
      }
    }
  }
  // Pass along the contour. It also takes what is left below the last level.
  const clean = shifted(finish.x, finish.z)
  go({ u: last.u, v: Math.min(last.v, 0) }, true)
  go({ u: flat(start, finish.x, finish.z).u, v: last.v }, true)
  go(clean[0], job.rapidApproach)
  for (const p of clean.slice(1)) go(p, false)
  go({ u: last.u, v: Math.min(last.v, 0) }, true)
  go({ u: 0, v: last.v }, true)
  go({ u: 0, v: 0 }, true)
  return traces
}
