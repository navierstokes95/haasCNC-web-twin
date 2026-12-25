import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { pad, type Axis } from '../cnc/machine'
import { Wheel } from '../panel/Controls'
import { FanucScreen } from './FanucScreen'
import { explainKey, mdiKeys, multipliers, operatorBlocks, type MdiKey } from './keys'
import type { FanucPanel } from './panel'
import './fanuc.css'

type Props = { s: FanucPanel }
const arrows: Record<string, string> = {
  '-X': '←',
  '+X': '→',
  '-Y': '↓',
  '+Y': '↑',
  '-Z': '↓',
  '+Z': '↑',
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
  if (name.startsWith('?'))
    return (
      <span
        className={'f-key unread ' + name.slice(1)}
        title="The legend is not readable in the photo. This key has no function."
      />
    )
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
      {children ??
        (arrows[name] ? [arrows[name], name] : name.split(' ')).map((word, i) => <span key={i}>{word}</span>)}
    </button>
  )
})
function Group({ s, kind, keys }: Props & { kind: string; keys: string[] }) {
  return (
    <div className={'f-group ' + kind}>
      {keys.map((name, i) => (
        <Key key={i} s={s} name={name} active={s.keyActive(name)} />
      ))}
    </div>
  )
}
// Drawn legends of the keys that carry a symbol.
const Icon = ({ d, fill }: { d: string; fill?: boolean }) => (
  <svg viewBox="0 0 24 24" className={fill ? 'filled' : ''} aria-hidden="true">
    <path d={d} />
  </svg>
)
const up = 'M12 3 18 10H14V21H10V10H6Z'
const turned = (angle: number) => (
  <svg viewBox="0 0 24 24" className="filled" aria-hidden="true">
    <path d={up} transform={'rotate(' + angle + ' 12 12)'} />
  </svg>
)
const sheet = 'M9 4H14L20 12 14 20H9M11 8h3M11 12h5M11 16h3'
const mdiIcons: Record<string, ReactNode> = {
  UP: turned(0),
  DOWN: turned(180),
  LEFT: turned(-90),
  RIGHT: turned(90),
  'PAGE UP': turned(0),
  'PAGE DOWN': turned(180),
  ALTER: <Icon d={sheet + 'M4 12h4M4 9v6'} />,
  INSERT: <Icon d={sheet + 'M2 12h7M6 9l3 3-3 3'} />,
  DELETE: <Icon d={sheet + 'M3 9l5 6M8 9l-5 6'} />,
  INPUT: <Icon d="M4 5h16v14H4ZM12 8v7M9 12l3 3 3-3" />,
  HELP: <Icon d="M3 5h18v14H3ZM12 7v10M12 7Q9 6 6 7v9q3-1 6 1 3-2 6-1V7q-3-1-6 0" />,
  MENU: (
    <Icon
      fill
      d="M4 4h4v4H4ZM10 4h4v4h-4ZM16 4h4v4h-4ZM4 10h4v4H4ZM10 10h4v4h-4ZM16 10h4v4h-4ZM4 16h4v4H4ZM10 16h4v4h-4ZM16 16h4v4h-4Z"
    />
  ),
  WINDOW: <Icon d="M3 5h18v14H3ZM12 5v14M6 12h3M15 12h3" />,
  POS: <Icon d="M12 2V22M2 12H22M12 6a6 6 0 1 0 .1 0" />,
  PROG: <Icon d="M6 3h9l4 4v14H6ZM9 10h7M9 14h7M9 18h4" />,
  'OFS/SET': <Icon d="M9 3h6v8l-3 4-3-4ZM4 20h16M12 16v4" />,
  SYSTEM: <Icon d="M4 4h16v12H4ZM8 20h8M12 16v4M8 8h8M8 12h5" />,
  MESSAGE: <Icon d="M3 5h18v11H12l-5 4v-4H3ZM12 7v4M12 13v1" />,
  GRAPH: <Icon d="M4 3v17h17M6 17q3-12 7-6t7-6" />,
  CUSTOM: <Icon d="M4 4h16v16H4ZM8 8h8v8H8Z" />,
}
// Arrows printed on the number keys of the real unit.
const numberArrows: Record<string, number> = { 7: 45, 8: 0, 9: 45, 4: -90, 6: 90, 1: -135, 2: 180, 3: 135 }
const words: Record<string, string> = { 'PAGE UP': 'PAGE', 'PAGE DOWN': 'PAGE' }
const wordless = ['UP', 'DOWN', 'LEFT', 'RIGHT', 'MENU', 'WINDOW']
function MdiButton({ s, k }: Props & { k: MdiKey }) {
  const { name, small, group } = k
  const active = s.keyActive(name)
  const single = group === 'address'
  return (
    <button
      className={
        ['f-key', 'f-' + group, active ? 'lit' : '', s.shift && small ? 'shifted' : ''].join(' ') +
        (k.col ? '' : ' wide-only')
      }
      style={
        {
          '--x': k.x / 12 + '%',
          '--y': k.y / 8 + '%',
          '--w': (76 * (k.w ?? 1) + (k.w ? 9 : 0)) / 12 + '%',
          '--col': k.col + (k.w ? ' / span ' + k.w : ''),
          '--row': k.row,
        } as CSSProperties
      }
      data-name={name}
      aria-label={name}
      aria-pressed={active}
      title={explainKey(name)}
      onClick={() => s.press(s.shift && small ? small : name)}
    >
      {small && <small className={small.length > 1 ? 'word' : ''}>{small}</small>}
      {name in numberArrows && turned(numberArrows[name])}
      {name === '5' && <Icon d="M2 12h3l3-6 4 12 4-12 3 6h3" />}
      {mdiIcons[name]}
      {name !== 'SPACE' && !wordless.includes(name) && (
        <span className={single && name.length === 1 ? 'char' : 'word'}>{words[name] ?? name}</span>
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
function ToolNumber({ s }: Props) {
  return (
    <div className="f-tool" aria-label={'Tool in spindle ' + s.modal.tool}>
      <b>{s.powered ? pad(s.modal.tool, 3) : ''}</b>
      <span>TOOL NO.</span>
    </div>
  )
}
export function OperatorKeys({ s }: Props) {
  return (
    <>
      <Group s={s} kind="f-modes" keys={operatorBlocks.modes} />
      <Group s={s} kind="f-switches" keys={operatorBlocks.switches} />
      <Group s={s} kind="f-machine" keys={operatorBlocks.machine} />
      <Group s={s} kind="f-rapid" keys={operatorBlocks.rapid} />
    </>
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
        <div className="f-handle-unit" aria-label="Handle unit">
          <svg className="f-cable" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
            <path d="M100 20H88q-3-16-6 0t-6 0-6 0-6 0-6 0-6 0-6 0-6 0H0" />
          </svg>
          <div className="f-pendant">
            <div className="f-wheel">
              <Wheel s={s} />
            </div>
            <Selectors s={s} />
          </div>
        </div>
      </div>
      <div className="f-operator">
        <div className="f-top">
          <Emergency s={s} />
          <ToolNumber s={s} />
          <div className="f-power">
            <Key s={s} name="POWER ON" kind="square white" active={s.powered}>
              I
            </Key>
            <Key s={s} name="POWER OFF" kind="square black" active={false}>
              O
            </Key>
          </div>
          <div className="f-start">
            <Key s={s} name="CYCLE START" kind="square start" active={s.keyActive('CYCLE START')}>
              <Icon d="M12 2V22M8 2h8M12 7l5 5-5 5-5-5Z" />
              <span>START</span>
            </Key>
            <Key s={s} name="FEED HOLD" kind="square hold" active={s.keyActive('FEED HOLD')}>
              <Icon d="M12 5a7 7 0 1 0 .1 0M10 9v6M14 9v6" />
              <span>HOLD</span>
            </Key>
          </div>
        </div>
        <OperatorKeys s={s} />
        <div className="f-line-mark" aria-hidden="true" />
        <Group s={s} kind="f-axes-keys" keys={operatorBlocks.axes} />
        <div className="f-bottom">
          <Dial s={s} which="feedOverride" label="FEED / JOG" max={200} />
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
            <Group s={s} kind="f-axes-keys" keys={operatorBlocks.axes} />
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
