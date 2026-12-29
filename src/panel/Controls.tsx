import { memo, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  cursorKeys,
  displayKeys,
  explanation,
  functions,
  jogs,
  keyBox,
  keyColor,
  legends,
  letters,
  modes,
  numbers,
  overrides,
  resets,
  shifted,
} from './keys'
import type { Operator } from './operator'
import { type Pendant } from './pendant'
import { LathePendant } from './lathePendant'
import { type Axis, isLathe, pad } from '../cnc/machine'
import { Screen } from './Screen'
import './controls.css'

type Props = { s: Pendant }
const scales = Array.from({ length: 100 }, (_, i) => i)
export function Wheel({ s }: { s: Operator }) {
  const last = useRef<{ angle: number; fraction: number } | null>(null)
  const jog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = jog.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      s.rotate(-Math.sign(e.deltaY))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [s])
  const angle = (e: PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return Math.atan2(e.clientY - rect.y - rect.height / 2, e.clientX - rect.x - rect.width / 2)
  }
  return (
    <div className="wheel-area">
      <div className="engraved">HANDLE JOG</div>
      <svg viewBox="0 0 160 45" className="direction" aria-hidden="true">
        <path d="M12 42Q78 -27 148 42" fill="none" stroke="currentColor" strokeWidth="1.25" />
        <path d="M10 44 19 29 25 35ZM150 44 142 29 135 35Z" />
      </svg>
      <button className="dial-step" aria-label="Jog −1 step" onClick={() => s.rotate(-1)}>
        −
      </button>
      <button className="dial-step plus" aria-label="Jog +1 step" onClick={() => s.rotate(1)}>
        +
      </button>
      <div
        className="mpg"
        ref={jog}
        role="slider"
        tabIndex={0}
        aria-label="Jog handle"
        aria-valuemin={0}
        aria-valuemax={99}
        aria-valuenow={((s.wheel % 100) + 100) % 100}
        title="Drag or scroll to turn"
        onKeyDown={(e) => {
          if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
            e.preventDefault()
            e.stopPropagation()
            s.rotate(e.key === 'ArrowLeft' ? -1 : 1)
          }
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          last.current = { angle: angle(e), fraction: 0 }
        }}
        onPointerMove={(e) => {
          if (!last.current) return
          const a = angle(e),
            diff = a - last.current.angle
          const steps = last.current.fraction + (Math.atan2(Math.sin(diff), Math.cos(diff)) * 50) / Math.PI
          const n = Math.trunc(steps)
          if (n) s.rotate(n)
          last.current = { angle: a, fraction: steps - n }
        }}
        onLostPointerCapture={() => {
          last.current = null
        }}
      >
        <div className="mpg-face" style={{ transform: 'rotate(' + s.wheel * 3.6 + 'deg)' }}>
          <svg viewBox="-100 -100 200 200" aria-hidden="true">
            {scales.map((i) => (
              <g key={i} transform={'rotate(' + -3.6 * i + ')'}>
                <path
                  d={'M0 -97V-' + (i % 10 === 0 ? 84 : i % 5 === 0 ? 87 : 91)}
                  stroke="#20252a"
                  strokeWidth={i % 5 === 0 ? 1.55 : 1}
                />
                {i % 10 === 0 && (
                  <text y="-73" textAnchor="middle" fontSize="12" fontWeight="600">
                    {pad(i)}
                  </text>
                )}
              </g>
            ))}
          </svg>
          <div className="mpg-wheel">
            <div />
          </div>
          <span className="crank" />
        </div>
      </div>
    </div>
  )
}
function RoundButton({ s, name, color }: { s: Pendant; name: string; color: string }) {
  const start = name === 'CYCLE START',
    on = name === 'POWER ON'
  const lit = start ? s.running : on ? s.powered : name === 'FEED HOLD' && s.status === 'hold'
  return (
    <button
      aria-label={name}
      title={explanation(name)}
      className={'round-switch ' + color + (lit ? ' lit' : '')}
      onClick={() => s.press(name)}
    >
      <span className="engraved">{name}</span>
      <span
        className={'symbol ' + (start || on ? 'start' : 'stop') + (name.startsWith('POWER') ? ' power' : '')}
      />
      <span className="switch-ring">
        <span />
      </span>
    </button>
  )
}
function Hardware({ s }: Props) {
  return (
    <div className="hardware">
      <div className="cnc-plate" aria-hidden="true">
        CNC
      </div>
      <div className="switches power-group">
        <RoundButton s={s} name="POWER ON" color="green" />
        <RoundButton s={s} name="POWER OFF" color="red" />
      </div>
      <button
        className={'emergency' + (s.emergency ? ' latched' : '')}
        title={explanation('EMERGENCY STOP')}
        aria-label="EMERGENCY STOP"
        aria-pressed={s.emergency}
        onClick={() => s.press('EMERGENCY STOP')}
      >
        <span className="engraved">EMERGENCY STOP</span>
        <span className="collar">
          <span className="mushroom">
            <svg aria-hidden="true" viewBox="0 0 100 100">
              <path
                fill="none"
                d="M18 50A32 32 0 0 1 76 31M82 50A32 32 0 0 1 24 69"
                stroke="currentColor"
                strokeWidth="3"
              />
              <path fill="currentColor" d="M80 38 68 32 78 25ZM20 62 32 68 22 75Z" />
            </svg>
          </span>
        </span>
      </button>
      <Wheel s={s} />
      <div className="switches cycle-group">
        <RoundButton s={s} name="CYCLE START" color="green" />
        <RoundButton s={s} name="FEED HOLD" color="red" />
      </div>
    </div>
  )
}

const Key = memo(function Key({
  s,
  name,
  index,
  active,
  kind,
}: {
  s: Pendant
  name: string
  index: number
  active: boolean
  kind: string
}) {
  const { x, y, w, h } = keyBox(kind, index)
  const place = { '--x': x + '%', '--y': y + '%', '--w': w + '%', '--h': h + '%' } as CSSProperties
  if (!name)
    return (
      <span className="key-label" style={place}>
        {kind === 'cursor' ? 'CURSOR' : 'SPINDLE'}
      </span>
    )
  const axis = /^[+-][XYZ]$/.test(name)
  const tsJog = name === 'TS LEFT' || name === 'TS RIGHT'
  const legend = legends[name]
  const title = explanation(name, isLathe(s.spec))
  return (
    <button
      style={place}
      className={[
        'key',
        keyColor(name, kind),
        /^F\d$|^RESET$|^FWD$|^STOP$|^REV$/.test(name) ? 'large' : '',
        active ? 'selected' : '',
        name === 'SHIFT' ? 'shift' : '',
      ].join(' ')}
      data-name={name}
      aria-label={name}
      aria-pressed={active}
      title={title === name ? undefined : title}
      onPointerDown={
        axis
          ? (e) => {
              if (e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              s.selectAxis(name[1].toLowerCase() as Axis, name[0] === '+' ? 1 : -1)
            }
          : tsJog && s instanceof LathePendant
            ? (e) => {
                if (e.button !== 0) return
                e.currentTarget.setPointerCapture(e.pointerId)
                s.holdTailstock(name === 'TS LEFT' ? 1 : -1)
              }
            : undefined
      }
      onLostPointerCapture={
        axis
          ? () => s.releaseAxis()
          : tsJog && s instanceof LathePendant
            ? () => s.holdTailstock(0)
            : undefined
      }
      onClick={(e) => {
        if ((!axis && !(tsJog && s instanceof LathePendant)) || e.detail === 0) s.press(name)
      }}
    >
      {shifted[name] && <span className="shift-symbol">{shifted[name]}</span>}
      {legend ? (
        <span className="legend">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <path d={legend.mark} />
          </svg>
          {legend.words?.map(([word, left, top]) => (
            <span key={word} style={{ left: left + '%', top: top + '%' }}>
              {word}
            </span>
          ))}
        </span>
      ) : (
        (name === 'POWER UP' ? [name] : name.split(' ')).map((word, i) => <span key={i}>{word}</span>)
      )}
    </button>
  )
})
function Keys({ s, kind, keys }: { s: Pendant; kind: string; keys: string[] }) {
  return (
    <div className={'key-group ' + kind}>
      {keys.map((name, i) => (
        <Key key={name} name={name} index={i} s={s} active={s.keyActive(name)} kind={kind} />
      ))}
    </div>
  )
}
const screws = [
  [2, 1.7],
  [34, 1.7],
  [66, 1.7],
  [98, 1.7],
  [2, 34.5],
  [98, 34.5],
  [2, 67],
  [98, 67],
  [2, 98.2],
  [34, 98.2],
  [66, 98.2],
  [98, 98.2],
  [49, 51.5],
  [76, 51.5],
]

export function Controls({ s }: Props) {
  return (
    <div className="case" aria-label="CNC simulator control panel">
      <div className="metal-face">
        {screws.map(([x, y], i) => (
          <i
            key={i}
            className="screw"
            style={{ left: x + '%', top: y + '%', transform: 'rotate(' + i * 79 + 'deg)' }}
          />
        ))}
        <Hardware s={s} />
        <div className="bezel">
          <Screen s={s} />
        </div>
        <div className="keypad">
          <Keys s={s} kind="resets" keys={resets} />
          <Keys s={s} kind="functions" keys={functions} />
          <div className="key-caption display-caption">DISPLAY</div>
          <Keys s={s} kind="display-keys" keys={displayKeys} />
          <Keys s={s} kind="cursor" keys={cursorKeys} />
          <Keys s={s} kind="modes" keys={modes.flat()} />
          <Keys s={s} kind="jogs" keys={jogs} />
          <div className="key-caption overrides-caption">OVERRIDES</div>
          <Keys s={s} kind="overrides" keys={overrides} />
          <Keys s={s} kind="letters" keys={letters} />
          <Keys s={s} kind="numbers" keys={numbers} />
        </div>
      </div>
    </div>
  )
}

const sections = [
  { name: 'Modes', groups: ['modes'] },
  { name: 'Display', groups: ['display-keys', 'cursor'] },
  { name: 'Jog', groups: ['jogs'] },
  { name: 'Letters', groups: ['letters'] },
  { name: 'Numbers', groups: ['numbers'] },
  { name: 'Functions', groups: ['resets', 'functions', 'overrides'] },
]
const layouts: Record<string, string[]> = {
  modes: modes.flat(),
  'display-keys': displayKeys,
  cursor: cursorKeys,
  jogs,
  letters,
  numbers,
  resets,
  functions,
  overrides,
}
export function KeypadView({ s }: Props) {
  const [tab, setTab] = useState(0)
  const section = sections[tab]
  return (
    <div className="large-panel">
      <div className="expanded-lcd">
        <Screen s={s} expanded />
      </div>
      <nav>
        {sections.map(({ name }, i) => (
          <button key={i} aria-pressed={tab === i} onClick={() => setTab(i)}>
            {name}
          </button>
        ))}
      </nav>
      <div className="large-keypad metal-face">
        {section.groups.map((kind) => (
          <Keys s={s} key={kind} kind={kind} keys={layouts[kind]} />
        ))}
        {tab === 2 && (
          <div className="touch-jog">
            <button onClick={() => s.rotate(-1)}>−</button>
            <span>
              {s.axis.toUpperCase()} &nbsp; {s.work[s.axis].toFixed(3)} mm
            </span>
            <button onClick={() => s.rotate(1)}>+</button>
          </div>
        )}
        {tab === 3 && (
          <div className="touch-input">
            <button onClick={() => s.press('CANCEL')}>CANCEL</button>
            <button onClick={() => s.press('SPACE')}>SPACE</button>
            <button onClick={() => s.press('ENTER')}>ENTER</button>
          </div>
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
