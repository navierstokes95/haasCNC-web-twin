import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  CirclePause,
  CirclePlay,
  Droplets,
  LockKeyhole,
  Maximize2,
  MoveHorizontal,
  Square,
  Unplug,
  Usb,
} from 'lucide-react'
import { type Pendant, offsetFields } from './pendant'
import { latheGeometry, latheWear } from './lathePendant'
import { activeCodes } from '../cnc/planner'
import { latheCodes } from '../cnc/lathePlanner'
import {
  AXES,
  defaultBlank,
  fmt,
  clock,
  isLathe,
  pad,
  point,
  STEPS,
  stockOrigin,
  subtract,
  tip,
  type Point,
} from '../cnc/machine'
import type { Mode } from '../cnc/types'
import { Traces } from './Traces'
import './screen.css'

type Props = { s: Pendant }
const titles = {
  program: 'Active Program',
  position: 'Positions',
  current: 'Current Commands',
  offset: 'Offsets',
  alarms: 'Alarms',
  diagnostic: 'Diagnostics',
  list: 'List Program',
  graphics: 'Graphics',
  setting: 'Settings',
}
const modes: Partial<Record<Mode, string>> = {
  MEM: 'Operation: MEM',
  MDI: 'Edit: MDI',
  JOG: 'Setup: JOG',
  ZERO: 'Setup: ZERO',
  EDIT: 'Edit: EDIT',
  LIST: 'Edit: LIST',
}
const desc: Record<string, string> = {
  G00: 'Rapid Motion',
  G01: 'Linear Feed',
  G02: 'CW Arc',
  G03: 'CCW Arc',
  G17: 'XY Plane',
  G18: 'XZ Plane',
  G19: 'YZ Plane',
  G20: 'Inches',
  G21: 'Metric',
  G90: 'Absolute',
  G91: 'Incremental',
  G49: 'Length Cancel',
  G81: 'Drill',
  G82: 'Spot Drill',
  G83: 'Peck Drill',
}
// The same numbers mean other things on a lathe.
const latheDesc: Record<string, string> = {
  ...desc,
  G32: 'Thread Path',
  G40: 'Nose Comp Off',
  G41: 'Nose Comp Left',
  G42: 'Nose Comp Right',
  G80: 'Cycle Cancel',
  G81: 'Drill',
  G82: 'Spot Drill',
  G83: 'Peck Drill',
  G84: 'Tapping',
  G85: 'Boring',
  G90: 'Turning Cycle',
  G92: 'Thread Cycle',
  G94: 'Facing Cycle',
}
const codesOf = (s: Pendant) => (isLathe(s.spec) ? latheCodes(s.modal) : activeCodes(s.modal))
function Time() {
  const [value, setValue] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setValue(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return <span>{value.toLocaleTimeString('en-GB')}</span>
}
function Bar({
  children,
  onClick,
  blue = false,
}: {
  children: ReactNode
  onClick?: () => void
  blue?: boolean
}) {
  return (
    <button className={'lcd-bar' + (blue ? ' blue' : '')} onClick={onClick} disabled={!onClick}>
      {children}
    </button>
  )
}
function Program({ s }: Props) {
  const lines = useMemo(() => s.lines, [s.source])
  const edit = s.mode === 'EDIT' || s.mode === 'MDI'
  const index = s.active || s.alarmLine !== null ? s.line : s.cursor
  const start = Math.max(0, Math.min(lines.length - 13, index - 4))
  return (
    <div className="lcd-program pane">
      <Bar blue={s.display === 'program'} onClick={() => s.show('program')}>
        <b>{s.mode === 'MDI' ? 'MDI' : 'MEM'}</b>
        <span>{s.mode === 'MDI' ? 'Manual Input' : s.fileName}</span>
        <b>L{index + 1}</b>
      </Bar>
      <div className="source">
        {s.mode === 'MDI' && !s.source && (
          <div className="mdi-hint">
            Type a command in the input line below
            <br />
            ENTER adds the line
            <br />
            CYCLE START runs it
          </div>
        )}
        {lines.slice(start, start + 13).map((line, i) => {
          const idx = i + start,
            active = index === idx
          return (
            <button
              key={idx}
              title={line}
              disabled={s.active}
              className={'block-line' + (active ? ' selected' : '') + (line.includes('(') ? ' comment' : '')}
              onClick={() => {
                s.cursor = idx
                s.changed()
              }}
              onDoubleClick={() => {
                if (edit) {
                  s.input = line
                  s.changed()
                } else s.open('editor')
              }}
            >
              {line || '\u00a0'}
            </button>
          )
        })}
        {lines.length > 13 && (
          <i
            className="lcd-scroll"
            style={{ top: (100 * start) / lines.length + '%', height: (13 * 100) / lines.length + '%' }}
          />
        )}
      </div>
    </div>
  )
}
function EndMill({ kind }: { kind?: string }) {
  return (
    <svg className="tool-illustration" viewBox="0 0 25 80" aria-hidden="true">
      <defs>
        <linearGradient id="cutter" x1="0%" x2="100%">
          <stop stopColor="#283747" />
          <stop offset=".27" stopColor="#cfd8e2" />
          <stop offset=".5" stopColor="#f9fcff" />
          <stop offset=".7" stopColor="#68798c" />
          <stop offset="1" stopColor="#243445" />
        </linearGradient>
      </defs>
      <path d="M5 3H20V73L12 79L5 73Z" fill="url(#cutter)" stroke="#545d6c" />
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d="M5 41Q17 45 20 54V47Q10 40 5 37Z"
          transform={'translate(0 ' + i * 7 + ')'}
          fill={kind === 'Drill' || kind === 'Center Drill' ? '#9c690b' : '#3c526c'}
        />
      ))}
      {kind === 'End Mill' && <path d="M5 72H20V80H5Z" fill="url(#cutter)" />}
    </svg>
  )
}
// Insert of a turning tool. Drills and the tap keep the drawing above.
function Insert({ kind, width }: { kind: string; width?: number }) {
  const outline = width
    ? 'M9 20H16V79H9Z'
    : kind === 'Thread'
      ? 'M2 52H23L12.5 79Z'
      : kind === 'OD Finish'
        ? 'M22 38 13 58 3 79 12 58Z'
        : 'M3 79 5 60 24 57 22 76Z'
  return (
    <svg className="tool-illustration" viewBox="0 0 25 80" aria-hidden="true">
      <path d="M7 2H19V56H7Z" fill="#4a5868" stroke="#2b3645" />
      <path d={outline} fill="#d2a126" stroke="#6b5010" />
    </svg>
  )
}
function ProgramInfo({ s }: Props) {
  const m = s.modal,
    lathe = isLathe(s.spec),
    t = s.spec.tools[m.tool - 1],
    codes = codesOf(s)
  return (
    <div className="program-info">
      <div className="pane active-codes">
        <Bar onClick={() => s.show('current')}>Active Codes</Bar>
        <div className="code-list">
          {codes.slice(0, 6).map((code) => (
            <div key={code}>
              <b>{code}</b>
              <span>
                {(lathe ? latheDesc : desc)[code] ?? (code.includes('H') ? 'Length' : 'Work Offset')}
              </span>
            </div>
          ))}
          <div>
            <b>{codes[6]}</b>
            <b>{codes[7]}</b>
            <b>{lathe ? codes[8] : 'T' + pad(m.tool)}</b>
          </div>
        </div>
      </div>
      <div className="pane active-tool">
        <Bar onClick={() => s.show('offset')}>Active Tool</Bar>
        <section>
          <b>{lathe ? 'T' + pad(m.tool) + pad(m.h) : 'Tool\u00a0 ' + pad(m.tool)}</b>
          <span>{lathe ? (t?.noseRadius ? 'R' + t.noseRadius : 'Station ' + m.tool) : 'H' + pad(m.h)}</span>
          <span>{t?.kind ?? 'Empty'}</span>
          {t && (
            <>
              <b>{lathe && t.width ? 'W' + t.width : 'Ø' + t.diameter}</b>
              {lathe && t.kind !== 'Tap' && !t.kind.endsWith('Drill') ? (
                <Insert kind={t.kind} width={t.width} />
              ) : (
                <EndMill kind={t.kind} />
              )}
            </>
          )}
        </section>
      </div>
      <div className="pane coolant">
        <Bar onClick={() => s.press('COOLANT')}>Coolant</Bar>
        <b>{m.coolant ? 'ON' : 'OFF'}</b>
        <small>85%</small>
        <div className="gauge">
          <div />
        </div>
      </div>
      <div className="info-spacer">
        {s.mode === 'JOG' ? (
          <b>
            JOG &nbsp; {s.axis.toUpperCase()} &nbsp; {STEPS[s.step]} mm
          </b>
        ) : (
          <span>
            {m.comp
              ? lathe
                ? 'G' + m.comp.code + ' · R' + fmt(noseRadius(s))
                : 'G' +
                  m.comp.code +
                  ' D' +
                  pad(m.comp.d) +
                  ' · Ø' +
                  fmt(s.offsets.tools[m.comp.d - 1].diameter + s.offsets.tools[m.comp.d - 1].diaWear)
              : s.active && s.segment?.kind === 'atc'
                ? 'ATC  ·  T' + s.segment.tool
                : s.singleBlock
                  ? 'SINGLE BLOCK'
                  : s.blockDelete
                    ? 'BLOCK DELETE'
                    : s.optionalStop
                      ? 'OPTION STOP'
                      : ''}
          </span>
        )}
        <span>
          <kbd>F3</kbd> Toolpath
        </span>
      </div>
    </div>
  )
}
function noseRadius(s: Pendant) {
  const entry = s.offsets.tools[s.modal.h - 1]
  return (entry?.radius ?? 0) + (entry?.radiusWear ?? 0)
}
function Data({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <div className="lcd-data">
      {rows.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <b>{value}</b>
        </div>
      ))}
    </div>
  )
}
function meter(n: number) {
  return (
    <div className="load">
      <i style={{ left: Math.min(98, n) + '%' }} />
    </div>
  )
}
function Monitor({ s }: Props) {
  const p = s.work
  const lathe = isLathe(s.spec)
  const axes = lathe ? (['x', 'z'] as const) : AXES
  return (
    <div className="monitor">
      <div className="pane spindle">
        <Bar onClick={() => s.show('current')}>
          {s.spec.power ? 'Spindle Load ' + Math.round(s.load) + '%' : 'Main Spindle'}
        </Bar>
        <Data
          rows={[
            [s.modal.spindle === -1 ? 'CCW RPM' : lathe && s.modal.css ? 'CSS RPM' : 'Speed', s.rpm + ' RPM'],
            ['Feedrate', fmt(s.feed, 1) + ' mm/min'],
          ]}
        />
        <div className="ratios">
          <span>F {s.feedOverride}%</span>
          <span>S {s.spindleOverride}%</span>
          <span>R {s.rapidOverride}%</span>
        </div>
        {meter(s.spec.power ? s.load : (s.rpm / s.spec.maxRpm) * 100)}
      </div>
      <div className="pane readout">
        <Bar onClick={() => s.show('position')}>
          Positions &nbsp; G{s.modal.wcs}{' '}
          {lathe ? 'Ø-Mode · T' + pad(s.modal.tool) + pad(s.modal.h) : s.modal.h ? 'G43 H' + s.modal.h : ''}
        </Bar>
        <div className="readout-axes">
          {axes.map((a) => (
            <div key={a}>
              <strong>{lathe && a === 'x' ? 'XØ' : a.toUpperCase()}</strong>
              <b>{fmt(lathe && a === 'x' ? p[a] * 2 : p[a])}</b>
              {meter((Math.abs(s.machine[a]) / Math.max(1, s.spec.travel[a])) * 100)}
            </div>
          ))}
        </div>
      </div>
      <div className="pane timers">
        <Bar onClick={() => s.show('current')}>Timers</Bar>
        <Data
          rows={[
            ['Cycle', clock(s.elapsed)],
            ['Last', clock(s.lastTime)],
            ['Parts', s.parts],
            ['Done', Math.floor(s.progress * 100) + '%'],
          ]}
        />
      </div>
    </div>
  )
}
function Positions({ s }: Props) {
  const lathe = isLathe(s.spec)
  const axes = lathe ? (['x', 'z'] as const) : AXES
  const sets: [string, Point][] = [
    ['Work G' + s.modal.wcs, s.work],
    ['Operator', subtract(s.machine, s.operatorZero)],
    ['Machine', s.machine],
    ['Dist To Go', s.toGo],
  ]
  return (
    <>
      <div className="lcd-tabs">
        {sets.map(([name], i) => (
          <button
            key={name}
            className={s.posTab === i ? 'here' : ''}
            onClick={() => {
              s.posTab = i
              s.changed()
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="position-title">
        mm {lathe ? '(X Diameter)' : ''}{' '}
        <span>{s.mode === 'JOG' ? 'JOG ' + STEPS[s.step] + ' mm / div' : 'Actual Position'}</span>
      </div>
      {axes.map((a) => (
        <button
          className={'axis-read' + (s.axis === a ? ' here' : '')}
          key={a}
          onClick={() => {
            s.axis = a
            s.changed()
          }}
        >
          <b>{lathe && a === 'x' ? 'XØ' : a.toUpperCase()}</b>
          <span>{fmt(lathe && a === 'x' ? sets[s.posTab][1][a] * 2 : sets[s.posTab][1][a])}</span>
        </button>
      ))}
    </>
  )
}
const latheHeaders = {
  tool: ['Offset', 'X Geom Ø', 'Z Geometry', 'Radius', 'Tip'],
  wear: ['Offset', 'X Wear Ø', 'Z Wear', 'Radius Wear'],
  work: ['WCS', 'X Ø', 'Z'],
}
function Offsets({ s }: Props) {
  const lathe = isLathe(s.spec)
  const work = s.offsetTab === 'work'
  const rows = work ? s.offsets.work : s.offsets.tools
  const start = work ? 0 : Math.max(0, Math.min(s.row - 3, Math.max(0, rows.length - 9)))
  const axes = s.offsetAxes()
  const headers = lathe
    ? latheHeaders[s.offsetTab]
    : work
      ? ['WCS', 'X', 'Y', 'Z']
      : ['Tool', 'Length', 'Wear', 'Dia', 'Wear']
  const tabs = lathe
    ? ([
        ['tool', 'Tool Geometry'],
        ['wear', 'Tool Wear'],
        ['work', 'Work Offsets'],
      ] as const)
    : ([
        ['tool', 'Tool Offsets'],
        ['work', 'Work Offsets'],
      ] as const)
  const values = (r: number) => {
    if (work) return axes.map((k) => fmt(s.offsets.work[r][k] * (lathe && k === 'x' ? 2 : 1)))
    const entry = s.offsets.tools[r]
    if (!lathe) return offsetFields.map((k) => fmt(entry[k]))
    return (s.offsetTab === 'wear' ? latheWear : latheGeometry).map((k) =>
      k === 'tip' ? String(entry.tip ?? 0) : fmt(entry[k] ?? 0),
    )
  }
  return (
    <>
      <div className="lcd-tabs">
        {tabs.map(([id, name]) => (
          <button key={id} className={s.offsetTab === id ? 'here' : ''} onClick={() => s.switchOffset(id)}>
            {name}
          </button>
        ))}
      </div>
      <table className="offsets">
        <thead>
          <tr>
            {headers.map((name, i) => (
              <th key={i}>{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(start, start + 9).map((_, i) => {
            const r = i + start
            return (
              <tr key={r} className={r === s.row ? 'row-current' : ''}>
                <th>{work ? 'G' + (54 + r) : (lathe ? '' : 'T') + pad(r + 1)}</th>
                {values(r).map((value, j) => (
                  <td key={j}>
                    <button
                      onClick={() => {
                        s.row = r
                        s.column = j
                        s.input = ''
                        s.changed()
                      }}
                      className={r === s.row && j === s.column ? 'here' : ''}
                    >
                      {value}
                    </button>
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="offset-foot">
        mm &nbsp; <kbd>ENTER</kbd> set value &nbsp; <kbd>OFFSET</kbd> switch
      </div>
    </>
  )
}
function Graphics({ s }: Props) {
  const lathe = isLathe(s.spec)
  const origin = stockOrigin(defaultBlank(s.spec), s.spec)
  const p = s.isGraphics ? tip(s.graphicsPos, s.block?.modal.tool ?? s.modal.tool, origin, s.spec) : point()
  const preview = s.preview
  const { halfX, halfY, blank } = s.stock
  if (lathe) {
    const rad = blank.width / 2
    const len = blank.depth
    const w = Math.max(115, len * 0.72 + 40)
    const h = Math.max(72, rad + 28)
    return (
      <div className="graphics-view">
        <svg viewBox={[-w, -h, 2 * w, 2 * h].join(' ')}>
          <rect
            x={50 - len - 18}
            y={-rad - 12}
            width={18}
            height={(rad + 12) * 2}
            fill="#cbd5e1"
            stroke="#64748b"
            strokeWidth=".7"
          />
          <rect
            x={50 - len}
            y={-rad}
            width={len}
            height={rad * 2}
            fill="#eef3f7"
            stroke="#9eacba"
            strokeWidth=".7"
          />
          <path
            d={`M${-w} 0H${w} M50 ${-h}V${h}`}
            stroke="#a2afbc"
            strokeDasharray="2 1.5"
            strokeWidth=".6"
          />
          {preview && <Traces plan={preview} spec={s.spec} />}
          {s.isGraphics && <circle cx={p.z + 50} cy={-p.x} r="3" fill="#db3040" />}
        </svg>
        <b>{preview ? 'CYCLE START draws the path · XZ Lathe' : 'Check the program'}</b>
      </div>
    )
  }
  const w = Math.max(100, halfX + 20)
  const h = Math.max(67, halfY + 17)
  return (
    <div className="graphics-view">
      <svg viewBox={[-w, -h, 2 * w, 2 * h].join(' ')}>
        <rect
          x={-halfX}
          y={-halfY}
          width={blank.width}
          height={blank.depth}
          fill="#eef3f7"
          stroke="#9eacba"
          strokeWidth=".7"
        />
        <path d={`M${-w} 0H${w} M0 ${-h}V${h}`} stroke="#a2afbc" strokeDasharray="1 1" strokeWidth=".6" />
        {preview && <Traces plan={preview} spec={s.spec} />}
        {s.isGraphics && <circle cx={p.x} cy={-p.y} r="3" fill="#db3040" />}
      </svg>
      <b>{preview ? 'CYCLE START draws the path · XY' : 'Check the program'}</b>
    </div>
  )
}
function PaneContent({ s }: Props) {
  const lathe = isLathe(s.spec)
  if (s.display === 'program') return <ProgramInfo s={s} />
  if (s.display === 'position') return <Positions s={s} />
  if (s.display === 'offset') return <Offsets s={s} />
  if (s.display === 'graphics') return <Graphics s={s} />
  if (s.display === 'current')
    return (
      <>
        <Bar>Active G &amp; M Codes</Bar>
        <div className="modal-codes">
          {codesOf(s).map((code) => (
            <b key={code}>{code}</b>
          ))}
        </div>
        <Data
          rows={
            lathe
              ? [
                  [
                    'Spindle',
                    s.modal.css
                      ? `G96 ${s.modal.css} m/min (max ${s.modal.maxRpmClamp})`
                      : `${s.modal.rpm} RPM`,
                  ],
                  ['Feed cmd', s.modal.feed + (s.modal.feedPerRev ? ' mm/rev' : ' mm/min')],
                  ['Turret', `T${pad(s.modal.tool)}${pad(s.modal.h)} / 12`],
                  ['Removed', fmt(s.stock.removed / 1000, 2) + ' cm³'],
                ]
              : [
                  ['S command', s.modal.rpm + ' RPM'],
                  ['F command', s.modal.feed + ' mm/min'],
                  ['Tool', s.modal.tool],
                  ['Removed', fmt(s.stock.removed / 1000, 2) + ' cm³'],
                ]
          }
        />
      </>
    )
  if (s.display === 'diagnostic')
    return (
      <Data
        rows={[
          ['Axis reference', s.homed ? 'OK' : 'NOT ZEROED'],
          ['Door', s.doorOpen ? 'OPEN' : 'CLOSED'],
          ...(lathe
            ? ([
                ['Chuck', s.viseOpen ? 'UNCLAMPED' : 'CLAMPED'],
                [
                  'Tailstock quill',
                  s.tailHeld ? 'HOLDING' : s.tail.quill > 0.01 ? fmt(s.tail.quill, 1) + ' mm' : 'RETRACTED',
                ],
              ] as [string, ReactNode][])
            : []),
          ['Servo', s.ok ? 'ENABLED' : 'OFF'],
          ...(lathe ? [] : ([['Spindle', s.rpm + ' RPM']] as [string, ReactNode][])),
          [lathe ? 'Turret' : 'ATC', s.toolChange ? 'INDEXING' : 'LOCKED'],
          ['Station', 'T' + pad(s.modal.tool) + ' / ' + s.spec.pockets],
          [lathe ? 'Chip conveyor' : 'Chip auger', s.auger === 1 ? 'FWD' : s.auger === -1 ? 'REV' : 'OFF'],
          ['Coolant', s.modal.coolant ? 'ON' : 'OFF'],
        ]}
      />
    )
  if (s.display === 'list') {
    const start = Math.max(0, s.listIndex - 5)
    return (
      <>
        <Bar>Memory</Bar>
        {s.library.slice(start, start + 6).map((file, i) => (
          <button
            key={i}
            className={'list-line' + (i + start === s.listIndex ? ' here' : '')}
            onClick={() => {
              s.listIndex = i + start
              s.changed()
            }}
            onDoubleClick={() => s.select(i + start)}
          >
            {s.index === i + start ? '✓ ' : '\u00a0\u00a0'}
            {file.name}
          </button>
        ))}
        <button className="lcd-link" onClick={() => s.select(s.listIndex)}>
          SELECT PROGRAM ↵
        </button>
      </>
    )
  }
  if (s.display === 'setting')
    return (
      <>
        {['Zoom to the tool while cutting', 'Show toolpath', 'Interior light', 'Key and spindle sounds'].map(
          (title, i) => (
            <button
              key={title}
              className={'list-line' + (i === s.settingIndex ? ' here' : '')}
              onClick={() => {
                s.settingIndex = i
                s.toggleSetting(i)
              }}
            >
              {title}
              <b>{[s.autoCamera, s.showPath, s.light, s.sound][i] ? 'ON' : 'OFF'}</b>
            </button>
          ),
        )}
      </>
    )
  return (
    <div className="alarm-page">
      <strong>{s.alarm || 'No Active Alarms'}</strong>
      <Bar>Alarm History</Bar>
      {s.history.slice(0, 5).map(({ message, time }, i) => (
        <div key={i}>
          {time} &nbsp; {message}
        </div>
      ))}
    </div>
  )
}
export function Screen({ s, expanded = false }: Props & { expanded?: boolean }) {
  if (!s.powered) return <div className="lcd off" />
  const message = s.message
  return (
    <div className="lcd">
      <div className="lcd-grid">
        <div className="lcd-status">
          <b>{modes[s.mode]}</b>
          <div>
            <Unplug />
            <Usb />
          </div>
          <Time />
        </div>
        <div className="display-header">
          <Bar blue={s.display !== 'program'}>{titles[s.display]}</Bar>
          {!expanded && (
            <button
              className="lcd-expand"
              title="Enlarge screen (F4)"
              aria-label="Enlarge screen"
              onClick={() => s.open('screen')}
            >
              <Maximize2 />
            </button>
          )}
        </div>
        <Program s={s} />
        <div className={'display-content ' + s.display}>
          <PaneContent s={s} />
        </div>
        <Monitor s={s} />
        <div className="lcd-icons">
          <span>
            <LockKeyhole /> {s.doorOpen ? 'Door Open' : 'Locked'}
          </span>
          <span>
            {s.running ? <CirclePlay /> : s.status === 'hold' ? <CirclePause /> : <Square />}
            {s.statusText}
          </span>
          <span>
            <MoveHorizontal />
            {s.mode === 'JOG' ? 'Jog' : s.feed ? 'Feed' : 'Idle'}
          </span>
          <span className="right">
            <Droplets />
            Coolant {s.modal.coolant ? 'On' : 'Off'}
          </span>
        </div>
        <div className="input-row">
          <button
            className="input-strip"
            title={s.input}
            onClick={() => {
              if (s.mode === 'MDI' || s.mode === 'EDIT') s.open('editor')
              else s.show('program')
            }}
          >
            Input: <b>{s.input.length > 19 ? '…' + s.input.slice(-18) : s.input}</b>
            <i />
          </button>
          <div className={s.alarm || s.emergency ? 'fault' : ''}>
            {message ||
              (s.shift
                ? 'SHIFT'
                : s.handle === 'feed'
                  ? 'HANDLE FEED'
                  : s.handle === 'spindle'
                    ? 'HANDLE SPINDLE'
                    : s.handle === 'scroll'
                      ? 'HANDLE SCROLL'
                      : s.mode === 'MDI'
                        ? 'Manual Data Input'
                        : 'Simulator · MM')}
          </div>
        </div>
        {s.emergency && (
          <div className="alarm-overlay">
            <b>EMERGENCY STOP</b>
            <span>Release the emergency stop button, then press RESET</span>
          </div>
        )}
      </div>
    </div>
  )
}
