import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { pad, type Axis } from '../cnc/machine'
import { Wheel } from '../panel/Controls'
import { FanucScreen, SoftKeys } from './FanucScreen'
import {
  addressKeys,
  axisKeys,
  cursorKeys,
  editKeys,
  explainKey,
  functionKeys,
  machineKeys,
  modeKeys,
  multipliers,
  rapidKeys,
  switchKeys,
} from './keys'
import type { FanucPanel } from './panel'
import './fanuc.css'

type Props = { s: FanucPanel }
const symbols: Record<string, string> = {
  UP: '↑',
  DOWN: '↓',
  LEFT: '←',
  RIGHT: '→',
  'PAGE UP': 'PAGE ↑',
  'PAGE DOWN': 'PAGE ↓',
}
const Key = memo(function Key({
  s,
  name,
  active,
  kind = '',
  children,
}: {
  s: FanucPanel
  name: string
  active: boolean
  kind?: string
  children?: ReactNode
}) {
  if (!name) return <span />
  const axis = /^[+-][XYZ]$/.test(name)
  return (
    <button
      className={'f-key ' + kind + (active ? ' lit' : '')}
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
      {children ?? (symbols[name] ?? name).split(' ').map((word, i) => <span key={i}>{word}</span>)}
    </button>
  )
})
function Group({ s, kind, keys }: Props & { kind: string; keys: string[] }) {
  return (
    <div className={'f-group ' + kind}>
      {keys.map((name, i) => (
        <Key key={name || i} s={s} name={name} active={s.keyActive(name)} />
      ))}
    </div>
  )
}
function Addresses({ s }: Props) {
  return (
    <div className="f-group f-addresses">
      {addressKeys.map(([main, small]) => (
        <button
          key={main}
          className={'f-key' + (s.shift ? ' shifted' : '')}
          data-name={main}
          aria-label={main}
          onClick={() => s.press(s.shift ? small : main)}
        >
          <span>{main}</span>
          <small>{small}</small>
        </button>
      ))}
    </div>
  )
}
export function Mdi({ s }: Props) {
  return (
    <div className="f-mdi">
      <Addresses s={s} />
      <Group s={s} kind="f-edit" keys={editKeys} />
      <Group s={s} kind="f-functions" keys={functionKeys} />
      <Group s={s} kind="f-cursor" keys={cursorKeys} />
    </div>
  )
}
function Dial({
  s,
  which,
  label,
  max,
}: Props & { which: 'feedOverride' | 'spindleOverride'; label: string; max: number }) {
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
  const steps = max / 10
  const angle = (value: number) => -135 + (value / max) * 270
  return (
    <div className="f-dial" ref={ref}>
      <span className="f-label">{label}</span>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={s[which]}
        title="Click the left or right half, or scroll, to turn"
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
          {Array.from({ length: steps + 1 }, (_, i) => {
            const major = i % (steps > 15 ? 5 : 5) === 0
            return (
              <g key={i} transform={'rotate(' + angle(i * 10) + ')'}>
                <path d={'M0 -40V-' + (major ? 46 : 44)} stroke="#e8ebee" strokeWidth="1.4" />
                {major && (
                  <text y="-49" fontSize="9" textAnchor="middle" fill="#e8ebee">
                    {i * 10}
                  </text>
                )}
              </g>
            )
          })}
          <g transform={'rotate(' + angle(s[which]) + ')'}>
            <circle r="34" fill="#747a80" />
            <circle r="29" fill="#a4a9ae" />
            <path d="M0 -33V-8" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
          </g>
        </svg>
      </div>
      <b>{s[which]} %</b>
    </div>
  )
}
export function OperatorKeys({ s }: Props) {
  return (
    <>
      <div className="f-tool" aria-label={'Tool in spindle ' + s.modal.tool}>
        <b>{s.powered ? pad(s.modal.tool, 3) : ''}</b>
        <span>TOOL NO.</span>
      </div>
      <Group s={s} kind="f-modes" keys={Object.keys(modeKeys)} />
      <Group s={s} kind="f-switches" keys={switchKeys} />
      <Group s={s} kind="f-machine" keys={machineKeys} />
    </>
  )
}
export function AxisKeys({ s }: Props) {
  return (
    <>
      <Group s={s} kind="f-axes-keys" keys={axisKeys} />
      <Group s={s} kind="f-rapid" keys={rapidKeys} />
      <Group s={s} kind="f-select" keys={['AXIS X', 'AXIS Y', 'AXIS Z']} />
      <Group s={s} kind="f-multiply" keys={multipliers} />
    </>
  )
}
function Emergency({ s }: Props) {
  return (
    <button
      className={'f-emergency' + (s.emergency ? ' latched' : '')}
      aria-label="EMERGENCY STOP"
      aria-pressed={s.emergency}
      title={explainKey('EMERGENCY STOP')}
      onClick={() => s.press('EMERGENCY STOP')}
    >
      <span />
    </button>
  )
}
export function FanucControls({ s }: Props) {
  return (
    <div className="f-case" aria-label="FANUC style control panel">
      <div className="f-unit">
        <div className="f-display">
          <div className="f-strip" aria-hidden="true">
            <b>i-CUT 4000</b> <span>Series 31i-B Plus · simulated control</span>
          </div>
          <FanucScreen s={s} />
          <SoftKeys s={s} />
        </div>
        <Mdi s={s} />
      </div>
      <div className="f-operator">
        <div className="f-left-column">
          <Emergency s={s} />
          <div className="f-power">
            <Key s={s} name="POWER ON" kind="white" active={s.powered}>
              ON
            </Key>
            <Key s={s} name="POWER OFF" kind="black" active={false}>
              OFF
            </Key>
          </div>
          <Dial s={s} which="feedOverride" label="FEED / JOG" max={200} />
          <div className="f-start">
            <Key s={s} name="CYCLE START" kind="round green" active={s.keyActive('CYCLE START')}>
              <span />
            </Key>
            <Key s={s} name="FEED HOLD" kind="round red" active={s.keyActive('FEED HOLD')}>
              <span />
            </Key>
            <small>START</small>
            <small>HOLD</small>
          </div>
        </div>
        <div className="f-center-column">
          <OperatorKeys s={s} />
          <div className="f-lower">
            <AxisKeys s={s} />
          </div>
        </div>
        <div className="f-right-column">
          <button
            className={'f-lock' + (s.protect ? ' locked' : '')}
            aria-label="PROTECT KEY"
            aria-pressed={s.protect}
            title={explainKey('PROTECT KEY')}
            onClick={() => s.press('PROTECT KEY')}
          >
            <i />
            <span>{s.protect ? 'PROTECT' : 'EDIT OK'}</span>
          </button>
          <Dial s={s} which="spindleOverride" label="SPINDLE" max={150} />
          <div className="f-wheel">
            <Wheel s={s} />
          </div>
        </div>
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
        <SoftKeys s={s} />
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
        {tab === 'Operation' && <OperatorKeys s={s} />}
        {tab === 'Axes' && (
          <>
            <AxisKeys s={s} />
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
            <Dial s={s} which="feedOverride" label="FEED / JOG" max={200} />
            <Dial s={s} which="spindleOverride" label="SPINDLE" max={150} />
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
