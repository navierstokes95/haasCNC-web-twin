import { useMemo } from 'react'
import { defaultBlank, isLathe, stockOrigin, tip, type MachineSpec } from '../cnc/machine'
import type { Plan } from '../cnc/planner'

// The XY toolpath (mill) or XZ toolpath (lathe) of a program for the 2D graphics page.
export function Traces({
  plan,
  spec,
  colors = ['#d88000', '#0b54a1'],
}: {
  plan: Plan
  spec: MachineSpec
  colors?: [string, string]
}) {
  const paths = useMemo(() => {
    const output = ['', '']
    const origin = stockOrigin(defaultBlank(spec), spec)
    const lathe = isLathe(spec)
    for (const b of plan.blocks)
      for (const seg of b.segments) {
        if (seg.kind !== 'feed' && seg.kind !== 'rapid') continue
        const from = tip(seg.from, seg.tool, origin, spec),
          to = tip(seg.to, seg.tool, origin, spec)
        if (lathe) {
          // Plot Z horizontally (chuck on left, front face at right) and X vertically (above centerline)
          output[Number(seg.kind === 'feed')] +=
            'M' +
            (from.z + 50).toFixed(2) +
            ',' +
            (-from.x).toFixed(2) +
            'L' +
            (to.z + 50).toFixed(2) +
            ',' +
            (-to.x).toFixed(2)
        } else {
          output[Number(seg.kind === 'feed')] +=
            'M' +
            from.x.toFixed(2) +
            ',' +
            (-from.y).toFixed(2) +
            'L' +
            to.x.toFixed(2) +
            ',' +
            (-to.y).toFixed(2)
        }
      }
    return output
  }, [plan, spec])
  return (
    <>
      {paths.map((d, i) => (
        <path
          key={i}
          d={d}
          stroke={colors[i]}
          strokeDasharray={i ? '' : '3 2'}
          fill="none"
          strokeWidth="1.1"
        />
      ))}
    </>
  )
}
