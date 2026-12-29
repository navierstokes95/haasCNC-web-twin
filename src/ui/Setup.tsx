import { useState } from 'react'
import { Check, CircleAlert, Crosshair, LockKeyhole, LockKeyholeOpen, RotateCcw } from 'lucide-react'
import {
  defaultBlank,
  isLathe,
  LATHE,
  MATERIALS,
  fmt,
  stockOrigin,
  subtract,
  type Blank,
} from '../cnc/machine'
import { DIMENSIONS, blankError } from '../cnc/stock'
import { LATHE_DIMENSIONS, latheBlankError } from '../cnc/latheStock'
import type { Operator } from '../panel/operator'
import { LathePendant } from '../panel/lathePendant'
import { finishes } from '../scene/materials'
import './setup.css'

const color = (id: Blank['material']) => '#' + finishes[id].top.toString(16).padStart(6, '0')
const dimensions = (b: Blank, lathe = false) =>
  lathe ? `Ø${b.width} × ${b.depth} mm` : [b.width, b.depth, b.height].join(' × ') + ' mm'
const fields = (b: Blank) => ({ width: String(b.width), depth: String(b.depth), height: String(b.height) })

function BarDrawing({ blank }: { blank: Blank }) {
  const d = blank.width,
    l = blank.depth
  const scale = Math.min(170 / l, 100 / d)
  const w = l * scale,
    h = d * scale
  const x0 = (302 - w) / 2 + 12,
    y0 = (206 - h) / 2
  const rx = Math.max(8, h * 0.16)
  return (
    <svg
      className="blank-drawing"
      viewBox="0 0 302 206"
      role="img"
      aria-label={'Bar stock ' + dimensions(blank, true)}
    >
      <rect x={x0 - 34} y={y0 - 16} width="34" height={h + 32} rx="4" fill="#3a4552" stroke="#1f2933" />
      <rect x={x0 - 12} y={y0 - 6} width="12" height="10" fill="#1f2933" />
      <rect x={x0 - 12} y={y0 + h - 4} width="12" height="10" fill="#1f2933" />
      <path
        d={`M${x0},${y0} H${x0 + w} A${rx},${h / 2} 0 0 1 ${x0 + w},${y0 + h} H${x0} Z`}
        fill={color(blank.material)}
        stroke="#24364c"
        strokeOpacity=".5"
      />
      <ellipse
        cx={x0 + w}
        cy={y0 + h / 2}
        rx={rx}
        ry={h / 2}
        fill={color(blank.material)}
        stroke="#24364c"
        strokeOpacity=".55"
      />
      <line
        x1={x0 - 20}
        y1={y0 + h / 2}
        x2={x0 + w + rx + 14}
        y2={y0 + h / 2}
        stroke="#ac2033"
        strokeDasharray="5 3"
        strokeWidth="1"
      />
      <text x={x0 + w / 2} y={y0 + h + 22} textAnchor="middle" fontSize="12" fontWeight="650" fill="#33445a">
        L {l} mm
      </text>
      <text
        x={x0 + w + rx + 14}
        y={y0 + h / 2 - 8}
        textAnchor="start"
        fontSize="12"
        fontWeight="650"
        fill="#33445a"
      >
        Ø{d}
      </text>
    </svg>
  )
}

// A dimensioned drawing of the draft. The mounted stock is untouched until the operator confirms.
function Drawing({ blank }: { blank: Blank }) {
  const { width: w, depth: d, height: h } = blank
  const scale = Math.min(206 / (w + d * 0.67), 114 / (w * 0.29 + d * 0.49 + h))
  const dx = w * scale,
    dy = d * scale,
    dz = h * scale
  const x = (302 - dx - dy * 0.67) / 2 + 3
  const y = (192 - dx * 0.29 + dy * 0.49 - dz) / 2
  const a = [x, y],
    b = [x + dx, y + dx * 0.29],
    c = [b[0] + dy * 0.67, b[1] - dy * 0.49],
    e = [x + dy * 0.67, y - dy * 0.49]
  const bottom = ([x, y]: number[]) => [x, y + dz]
  const poly = (...pts: number[][]) => pts.join(' ')
  function dimension(p: number[], q: number[], tx: number, ty: number, label: string) {
    const x1 = p[0] + tx,
      y1 = p[1] + ty,
      x2 = q[0] + tx,
      y2 = q[1] + ty
    const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI
    return (
      <g>
        <path d={`M${p}L${x1},${y1}L${x2},${y2}L${q}`} fill="none" stroke="#8797aa" strokeWidth=".85" />
        <circle cx={x1} cy={y1} r="1.6" fill="#526379" />
        <circle cx={x2} cy={y2} r="1.6" fill="#526379" />
        <text
          transform={`translate(${(x1 + x2) / 2} ${(y1 + y2) / 2}) rotate(${angle})`}
          y="4"
          textAnchor="middle"
          fontWeight="650"
          fontSize="12"
          fill="#33445a"
          stroke="#f4f7fa"
          strokeWidth="5"
          paintOrder="stroke"
        >
          {label}
        </text>
      </g>
    )
  }
  return (
    <svg
      className="blank-drawing"
      viewBox="0 0 302 206"
      role="img"
      aria-label={'Drawing of the new stock ' + dimensions(blank)}
    >
      <defs>
        <linearGradient id="blank-light" x1="0" x2="1" y1="0" y2="0.7">
          <stop stopColor="white" stopOpacity=".47" />
          <stop offset="1" stopColor="white" stopOpacity=".04" />
        </linearGradient>
      </defs>
      <g fill={color(blank.material)} stroke="#24364c" strokeOpacity=".42" strokeLinejoin="round">
        <polygon points={poly(a, b, bottom(b), bottom(a))} />
        <polygon points={poly(b, c, bottom(c), bottom(b))} />
        <polygon points={poly(b, c, bottom(c), bottom(b))} fill="#101925" fillOpacity=".27" />
        <polygon points={poly(a, b, c, e)} />
        <polygon points={poly(a, b, c, e)} fill="url(#blank-light)" />
      </g>
      <g
        transform={`translate(${(x + c[0]) / 2} ${(y + c[1]) / 2})`}
        fill="none"
        stroke="#ac2033"
        strokeWidth="1.4"
      >
        <circle r="4" />
        <path d="M-8 0H8 M0 -8V8" />
      </g>
      {dimension(bottom(a), bottom(b), -5, 18, 'X ' + w)}
      {dimension(bottom(b), bottom(c), 12, 16, 'Y ' + d)}
      {dimension(bottom(a), a, -19, 0, 'Z ' + h)}
    </svg>
  )
}

// The body is pushed along the bed and clamped by hand. The quill has keys and
// a foot pedal.
function TailstockBody({ s }: { s: LathePendant }) {
  const { near, far } = LATHE.tailstock
  const [text, setText] = useState(() => String(s.tail.body))
  const body = Number(text)
  const reason = text.trim() ? s.tailstockBlock(body) : 'Enter a distance.'
  return (
    <div className="tailstock-body">
      <div>
        <b>Tailstock</b>
        <label>
          <span>Live center to jaw face</span>
          <input
            aria-label="Tailstock position"
            type="number"
            min={near}
            max={far}
            step="1"
            inputMode="decimal"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <span>mm</span>
        </label>
        <button
          className="secondary"
          disabled={!!reason || body === s.tail.body}
          onClick={() => s.moveTailstock(body)}
        >
          Move and clamp
        </button>
      </div>
      <p className={reason ? 'setup-reason' : ''}>
        {reason ||
          `The quill then moves up to ${LATHE.tailstock.quill} mm towards the chuck with M21, the foot pedal or the TS keys.`}
      </p>
    </div>
  )
}

export function Setup({ s }: { s: Operator }) {
  const lathe = isLathe(s.spec)
  const mounted = s.stock.blank
  const [draft, setDraft] = useState(() => fields(mounted))
  const [material, setMaterial] = useState(mounted.material)
  const next: Blank = lathe
    ? { width: Number(draft.width), depth: Number(draft.depth), height: Number(draft.width), material }
    : { width: Number(draft.width), depth: Number(draft.depth), height: Number(draft.height), material }
  const valid = !(lathe ? latheBlankError(next) : blankError(next))
  const viseBlock = s.setupBlock()
  const blocked = viseBlock || s.setupBlock(next)
  const center = subtract(stockOrigin(next, s.spec), s.offsets.work[s.modal.wcs - 54])
  // The tool geometry was measured on the default bar.
  if (lathe) center.z -= stockOrigin(defaultBlank(s.spec), s.spec).z
  const clampWord = lathe ? 'chuck' : 'vise'
  const exchange = () => {
    if (!s.replaceStock(next)) return
    s.close()
    s.setView(
      s.view === 'top' || Math.abs(s.physical.x) > 120 || Math.abs(s.physical.y) > 100 ? 'top' : 'tool',
    )
    s.inform(MATERIALS[material] + ' ' + dimensions(next, lathe) + ' clamped')
  }
  const dimFields = lathe ? LATHE_DIMENSIONS : DIMENSIONS
  const defBlank = defaultBlank(s.spec)
  return (
    <>
      <div className="mounted">
        <div>
          <div className="mounted-title">
            <b>{lathe ? 'Current bar stock' : 'Current workpiece'}</b>
            <span className={'vise-status' + (s.viseOpen ? ' open' : '')}>
              {s.viseOpen ? 'Unclamped' : 'Clamped'}
            </span>
          </div>
          <strong>
            {MATERIALS[mounted.material]} {dimensions(mounted, lathe)}
          </strong>
          <span className="removed-volume">Removed volume {fmt(s.stock.removed / 1000, 2)} cm³</span>
        </div>
        <button
          className={s.viseOpen ? 'secondary' : 'primary'}
          disabled={!!viseBlock}
          onClick={() => s.toggleVise()}
        >
          {s.viseOpen ? <LockKeyhole /> : <LockKeyholeOpen />}
          {s.viseOpen ? `Close ${clampWord}` : `Open ${clampWord}`}
        </button>
      </div>
      <div className="setup-editor">
        <div className="blank-heading">
          <b>{lathe ? 'New bar stock' : 'New workpiece'}</b>
          <button
            onClick={() => {
              setDraft(fields(defBlank))
              setMaterial(defBlank.material)
            }}
          >
            <RotateCcw size={14} /> Default stock
          </button>
        </div>
        <div className={'blank-options' + (lathe ? ' bar-options' : '')}>
          {valid ? (
            lathe ? (
              <BarDrawing blank={next} />
            ) : (
              <Drawing blank={next} />
            )
          ) : (
            <div className="blank-placeholder">Check the dimensions</div>
          )}
          <div className={'blank-fields' + (lathe ? ' bar' : '')}>
            {dimFields.map(({ key, axis, label, min, max }) => (
              <label key={key}>
                <span>
                  <b className={axis.toLowerCase()}>{axis}</b>
                  {label}
                </span>
                <input
                  aria-label={axis + ' ' + label}
                  type="number"
                  min={min}
                  max={max}
                  required
                  step="0.1"
                  inputMode="decimal"
                  value={draft[key]}
                  onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                />
                <span>mm</span>
                <small>
                  {min}–{max}
                </small>
              </label>
            ))}
            <div className="materials" role="group" aria-label="Material">
              {(Object.keys(MATERIALS) as Blank['material'][]).map((id) => (
                <button key={id} aria-pressed={id === material} onClick={() => setMaterial(id)}>
                  <i style={{ backgroundColor: color(id) }} />
                  {MATERIALS[id]}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="stock-center">
          <div>
            <Crosshair size={15} />
            {lathe ? `Front face center (in G${s.modal.wcs})` : `Top center (in G${s.modal.wcs})`}
            <code>
              {valid
                ? lathe
                  ? 'X Ø' +
                    fmt(center.x * 2) +
                    ' \u00a0Z ' +
                    (center.z >= 0.0005 ? '+' : '') +
                    fmt(center.z) +
                    ' mm'
                  : 'X ' +
                    fmt(center.x) +
                    ' \u00a0Y ' +
                    fmt(center.y) +
                    ' \u00a0Z ' +
                    (center.z >= 0.0005 ? '+' : '') +
                    fmt(center.z) +
                    ' mm'
                : '—'}
            </code>
          </div>
          <p className={lathe ? 'bar-hint' : undefined}>
            {lathe
              ? 'Work zeros and tool offsets are kept. With the preset tool geometry, enter this Z in the work offset to put Z0 on the front face.'
              : 'Work zeros and tool offsets are kept. Change them with OFFSET on the panel.'}
          </p>
        </div>
      </div>
      {s instanceof LathePendant && <TailstockBody s={s} />}
      <div className="setup-footer">
        <div role="status" className={blocked ? 'setup-reason' : ''}>
          {blocked ? (
            <>
              <CircleAlert size={16} />
              {blocked}
            </>
          ) : s.viseOpen ? (
            `To keep the current part, press Close ${clampWord}.`
          ) : (
            `Open the ${clampWord} to replace the workpiece.`
          )}
          {s.stock.removed > 0 && <strong>Replacing it clears the cuts.</strong>}
        </div>
        <div className="dialog-actions">
          <button className="secondary" onClick={() => s.close()}>
            {s.viseOpen ? 'Back to 3D view' : 'Cancel'}
          </button>
          <button className="primary" disabled={!s.viseOpen || !!blocked} onClick={exchange}>
            <Check />
            Replace and clamp
          </button>
        </div>
      </div>
    </>
  )
}
