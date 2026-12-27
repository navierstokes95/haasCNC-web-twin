import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AXES, pad, type Axis } from '../cnc/machine'
import { Wheel } from '../panel/Controls'
import { FanucScreen } from './FanucScreen'
import { captionSymbols, mdiSymbols, panelSymbols, type Symbol } from './icons'
import {
  axisKeys,
  explainKey,
  mdiKeys,
  multipliers,
  operatorKeys,
  smallLegend,
  switchKeys,
  type MdiKey,
  type OperatorKey,
} from './keys'
import type { FanucPanel } from './panel'
import './fanuc.css'

type Props = { s: FanucPanel }
const Icon = ({ of }: { of?: Symbol }) =>
  of ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {of.line && <path className="line" d={of.line} />}
      {of.fill && <path className="fill" fillRule="evenodd" d={of.fill} />}
    </svg>
  ) : null
const place = (x: number, y: number) => ({ '--x': x + '%', '--y': y + '%' }) as CSSProperties
const Key = memo(function Key({
  s,
  name,
  active,
  kind = '',
  style,
  children,
}: {
  s: FanucPanel
  name: string
  active: boolean
  kind?: string
  style?: CSSProperties
  children?: ReactNode
}) {
  const axis = /^[+-][XYZ]$/.test(name)
  return (
    <button
      className={'f-key ' + kind + (active ? ' lit' : '')}
      style={style}
      data-name={name}
      aria-label={name}
      aria-pressed={active}
      title={explainKey(name)}
      onPointerDown={
        axis
          ? (e) => {
              if (e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              s.selectAxis(name[1].toLowerCase() as Axis, name[0] === '+' ? 1 : -1)
            }
          : undefined
      }
      onLostPointerCapture={axis ? () => s.releaseAxis() : undefined}
      onClick={(e) => {
        if (!axis || e.detail === 0) s.press(name)
      }}
    >
      {children}
    </button>
  )
})
// The place of each key is fixed, so its style object can be shared.
const places = new Map(operatorKeys.map((k) => [k.name, place(k.x, k.y)]))
function PanelKeys({ s, keys }: Props & { keys: readonly OperatorKey[] }) {
  return keys.map(({ name, label }) => (
    <Key
      key={name}
      s={s}
      name={name}
      active={s.keyActive(name)}
      kind={'metal' + (name === 'SP STOP' ? ' red' : '') + (name === 'F1 KEY' ? ' plain' : '')}
      style={places.get(name)}
    >
      <Icon of={panelSymbols[name]} />
      <span>{label.replace('-', '−')}</span>
    </Key>
  ))
}

const words: Record<string, string> = { 'PAGE UP': 'PAGE', 'PAGE DOWN': 'PAGE', CUSTOM: 'S1', SYSTEM: 'S2' }
const wordless = ['UP', 'DOWN', 'LEFT', 'RIGHT', 'MENU', 'SPACE']
function MdiButton({ s, k }: Props & { k: MdiKey }) {
  const { name, small, group } = k
  const active = s.keyActive(name)
  const fn = group === 'function'
  const char = group === 'address' && name.length === 1
  const label = words[name] ?? (fn || wordless.includes(name) ? '' : name)
  return (
    <button
      className={
        ['f-key', 'f-' + group, active ? 'lit' : '', s.shift && small ? 'shifted' : ''].join(' ') +
        (k.col ? '' : ' wide-only')
      }
      style={
        {
          ...place(k.x, k.y),
          '--w': k.w + '%',
          '--col': k.col + (k.span ? ' / span ' + k.span : ''),
          '--row': k.row,
        } as CSSProperties
      }
      data-name={name}
      aria-label={name}
      aria-pressed={active}
      title={explainKey(name)}
      onClick={() => s.press(s.shift && small ? small : name)}
    >
      {small && <small className={small.length > 1 ? 'word' : ''}>{smallLegend[small] ?? small}</small>}
      <Icon of={mdiSymbols[name]} />
      {name === 'ABC/abc' ? (
        <span className="word two">
          ABC<i>/abc</i>
        </span>
      ) : (
        label && <span className={char ? 'char' : 'word'}>{label}</span>
      )}
      {fn && (
        <span className="caption" aria-hidden="true">
          <b>
            {name.split('/').map((part) => (
              <i key={part}>{part}</i>
            ))}
          </b>
          <svg viewBox="0 0 24 24">
            <path d={'M4 1H21L23 3V21L21 23H4L2 21V3Z' + captionSymbols[name]} />
          </svg>
        </span>
      )}
    </button>
  )
}
export function Mdi({ s }: Props) {
  return (
    <div className="f-mdi">
      <div>
        {mdiKeys.map((k) => (
          <MdiButton key={k.name} s={s} k={k} />
        ))}
      </div>
    </div>
  )
}
// Both dials have 100 % at the top and 15 degrees between two steps of 10 %.
function Dial({ s, which }: Props & { which: 'feedOverride' | 'spindleOverride' }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      s.dial(which, e.deltaY < 0 ? 10 : -10)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [s, which])
  const feed = which === 'feedOverride'
  const max = feed ? 200 : 150
  const angle = (value: number) => (value - 100) * 1.5
  const point = (value: number, r: number) => {
    const a = (angle(value) * Math.PI) / 180
    return { x: Math.sin(a) * r, y: -Math.cos(a) * r }
  }
  const from = point(0, 38),
    to = point(max, 38)
  return (
    <div className={'f-dial ' + (feed ? 'feed' : 'spindle')} ref={ref}>
      <span className="f-label">
        <Icon of={panelSymbols[feed ? 'FEED' : 'SPINDLE']} />%
      </span>
      <div
        role="slider"
        tabIndex={0}
        aria-label={feed ? 'Feed override' : 'Spindle override'}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={s[which]}
        title={
          (feed ? 'Feed and jog' : 'Spindle') + ' override: click the left or right half, or scroll, to turn'
        }
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          s.dial(which, e.clientX < box.x + box.width / 2 ? -10 : 10)
        }}
        onKeyDown={(e) => {
          const up = ['ArrowRight', 'ArrowUp'].includes(e.key)
          if (!up && !['ArrowLeft', 'ArrowDown'].includes(e.key)) return
          e.preventDefault()
          e.stopPropagation()
          s.dial(which, up ? 10 : -10)
        }}
      >
        <svg viewBox="-60 -60 120 120" aria-hidden="true">
          <circle r="58" fill="#55595d" />
          <circle r="37" fill="#1c1e21" />
          <path
            d={`M${from.x} ${from.y}A38 38 0 ${max > 119 ? 1 : 0} 1 ${to.x} ${to.y}`}
            fill="none"
            stroke="#f2f4f5"
            strokeWidth="1.3"
          />
          {Array.from({ length: max / 10 + 1 }, (_, i) => {
            const value = i * 10
            const at = point(value, 50.5)
            return (
              <g key={i}>
                <path
                  d="M0 -38V-43"
                  stroke="#f2f4f5"
                  strokeWidth="1.3"
                  transform={`rotate(${angle(value)})`}
                />
                <text x={at.x} y={at.y + 2.3} fontSize="6.3" textAnchor="middle" fill="#f2f4f5">
                  {value}
                </text>
              </g>
            )
          })}
          <rect x="-6.6" y="-54.2" width="13.2" height="7.4" fill="none" stroke="#f2f4f5" strokeWidth="0.9" />
          <text y="51" fontSize="7" textAnchor="middle" fill="#f2f4f5">
            OVR%
          </text>
          <g transform={'rotate(' + angle(s[which]) + ')'}>
            <circle r="33" fill="#8f8d86" stroke="#5e5c57" strokeWidth="5" strokeDasharray="2.4 3.36" />
            <path d="M-9 -28 0 -38 9 -28Z" fill="#8f8d86" />
            <circle r="24" fill="#141516" stroke="#a5a39b" strokeWidth="3" />
            <path d="M0 -36V-26" stroke="#fff" strokeWidth="4" />
          </g>
        </svg>
      </div>
      <b>{s[which]} %</b>
    </div>
  )
}
// Rotary switch of the handle unit. A click on a position turns it there.
function Selector({ s, label, keys }: Props & { label: string; keys: string[] }) {
  const at = keys.findIndex((key) => s.keyActive(key))
  return (
    <div className="f-selector" role="group" aria-label={label}>
      {keys.map((key) => (
        <button
          key={key}
          data-name={key}
          aria-label={key}
          aria-pressed={s.keyActive(key)}
          onClick={() => s.press(key)}
        >
          {key.replace('AXIS ', '')}
        </button>
      ))}
      <i style={{ transform: 'rotate(' + (Math.max(at, 0) - 1) * 50 + 'deg)' }} />
    </div>
  )
}
const Selectors = ({ s }: Props) => (
  <>
    <Selector s={s} label="Handle axis" keys={['AXIS X', 'AXIS Y', 'AXIS Z']} />
    <Selector s={s} label="Handle step" keys={multipliers} />
  </>
)
function Emergency({ s, label }: Props & { label: string }) {
  return (
    <button
      className={'f-emergency' + (s.emergency ? ' latched' : '')}
      aria-label={label}
      aria-pressed={s.emergency}
      title={explainKey('EMERGENCY STOP')}
      onClick={() => s.press('EMERGENCY STOP')}
    >
      <span>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="24" />
          <path d="M20 38A33 33 0 0 1 46 17M80 38A33 33 0 0 0 62 19M66 79A33 33 0 0 1 36 80M23 69A33 33 0 0 1 17 52" />
        </svg>
      </span>
    </button>
  )
}
const Square = ({
  s,
  name,
  kind,
  x,
  y,
  children,
}: Props & { name: string; kind: string; x: number; y: number; children: ReactNode }) => (
  <Key s={s} name={name} kind={'square ' + kind} active={s.keyActive(name)} style={place(x, y)}>
    {children}
  </Key>
)
export function OperatorPanel({ s }: Props) {
  return (
    <div className="f-operator">
      <Emergency s={s} label="EMERGENCY STOP" />
      <div className="f-tool" aria-label={'Tool in spindle ' + s.modal.tool}>
        <b>{s.powered ? pad(s.modal.tool, 3) : ''}</b>
        <i />
      </div>
      <div className="f-recess stop-keys" />
      <Square s={s} name="STANDBY" kind="white" x={10.8} y={27.6}>
        <Icon of={panelSymbols.STANDBY} />
        <span>
          STANDBY
          <br />
          /BZ OFF
        </span>
      </Square>
      <Square s={s} name="PANEL RESET" kind="gray" x={22.9} y={27.6}>
        <Icon of={panelSymbols['PANEL RESET']} />
        <span>RESET</span>
      </Square>
      <div className="f-recess power" />
      <Square s={s} name="POWER ON" kind="white bar" x={87} y={9.9}>
        I
      </Square>
      <Square s={s} name="POWER OFF" kind="covered" x={87} y={20}>
        O
      </Square>
      <PanelKeys s={s} keys={operatorKeys} />
      <div className="f-reference" aria-hidden="true">
        <Icon of={panelSymbols.REF} />
        {[...'XYZ45'].map((name) => {
          const axis = AXES.find((a) => a.toUpperCase() === name)
          return (
            <span key={name} className={axis && s.atReference(axis) ? 'lit' : ''}>
              {name}
            </span>
          )
        })}
      </div>
      <Dial s={s} which="spindleOverride" />
      <Dial s={s} which="feedOverride" />
      {['CYCLE START', 'FEED HOLD'].map((name, i) => (
        <span key={name} className="f-round-place" style={place(10.6 + 12.1 * i, 89.5)}>
          <Icon of={panelSymbols[name]} />
          <Key s={s} name={name} kind={'round ' + (i ? 'hold' : 'start')} active={s.keyActive(name)} />
        </span>
      ))}
      <button
        className={'f-lock' + (s.protect ? ' locked' : '')}
        aria-label="PROTECT KEY"
        aria-pressed={s.protect}
        title={explainKey('PROTECT KEY') + (s.protect ? ' (locked)' : ' (editing allowed)')}
        onClick={() => s.press('PROTECT KEY')}
      >
        <Icon of={panelSymbols['KEY LOCK']} />
        <Icon of={panelSymbols['KEY EDIT']} />
        <Icon of={panelSymbols['KEY SET']} />
        <i />
      </button>
    </div>
  )
}
export function FanucControls({ s }: Props) {
  return (
    <div className="f-case" aria-label="FANUC style control panel">
      <div className="f-display">
        <div className="f-strip" aria-hidden="true">
          <b>i-CUT 4000 SIMULATOR</b>
          <span>
            Series 31<i>i</i>-MODEL B
          </span>
          <em>Plus</em>
        </div>
        <div className="f-glass">
          <div className="f-slots" aria-hidden="true">
            <i />
            <i />
          </div>
          <FanucScreen s={s} />
        </div>
      </div>
      <Mdi s={s} />
      <OperatorPanel s={s} />
      <div className="f-pendant" aria-label="Handle unit">
        <Emergency s={s} label="EMERGENCY STOP on the handle unit" />
        <div className="f-wheel">
          <Wheel s={s} />
        </div>
        <Selectors s={s} />
      </div>
    </div>
  )
}
const sections = ['MDI', 'Operation', 'Axes', 'Overrides'] as const
export function FanucKeypad({ s }: Props) {
  const [tab, setTab] = useState<(typeof sections)[number]>('MDI')
  return (
    <div className="f-large">
      <div className="f-large-lcd">
        <FanucScreen s={s} expanded />
      </div>
      <nav>
        {sections.map((name) => (
          <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
      </nav>
      <div className={'f-large-keys f-tab-' + tab.toLowerCase()}>
        {tab === 'MDI' && <Mdi s={s} />}
        {tab === 'Operation' && (
          <div className="f-block">
            <PanelKeys s={s} keys={switchKeys} />
          </div>
        )}
        {tab === 'Axes' && (
          <>
            <div className="f-block f-axis-block">
              <PanelKeys s={s} keys={axisKeys} />
            </div>
            <div className="f-large-selectors">
              <Selectors s={s} />
            </div>
            <div className="f-touch-jog">
              <button className="f-key" aria-label="Handle −1 step" onClick={() => s.rotate(-1)}>
                −
              </button>
              <span>
                {s.axis.toUpperCase()} {s.work[s.axis].toFixed(3)} mm
              </span>
              <button className="f-key" aria-label="Handle +1 step" onClick={() => s.rotate(1)}>
                +
              </button>
            </div>
          </>
        )}
        {tab === 'Overrides' && (
          <>
            <Dial s={s} which="spindleOverride" />
            <Dial s={s} which="feedOverride" />
          </>
        )}
      </div>
      <div className="large-actions">
        {['RESET', 'CYCLE START', 'FEED HOLD', 'EMERGENCY STOP'].map((key) => (
          <button key={key} onClick={() => s.press(key)}>
            {key === 'EMERGENCY STOP' ? (s.emergency ? 'Release stop' : 'Emergency stop') : key}
          </button>
        ))}
      </div>
    </div>
  )
}
