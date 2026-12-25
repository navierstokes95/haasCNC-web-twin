import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Maximize2 } from 'lucide-react'
import { AXES, DEFAULT_BLANK, fmt, pad, stockOrigin, tip, wcsName, type Point } from '../cnc/machine'
import { programTitle } from '../cnc/programs'
import { Traces } from '../panel/Traces'
import { modeNames } from './keys'
import { OFFSET_ROWS, toolFields, WORK_ROWS, type FanucPanel } from './panel'
import { fanucCodes } from './planner'
import { lineWords } from './words'
import './fanuc.css'

type Props = { s: FanucPanel }
const titles: Record<string, string> = {
  program: 'PROGRAM',
  folder: 'PROGRAM FOLDER',
  next: 'PROGRAM (NEXT BLOCK)',
  check: 'PROGRAM CHECK',
  offset: 'OFFSET',
  setting: 'SETTING (HANDY)',
  work: 'WORK COORDINATES',
  param: 'PARAMETER',
  dgnos: 'DIAGNOSTIC',
  alarm: 'ALARM MESSAGE',
  msg: 'OPERATOR MESSAGE',
  history: 'ALARM HISTORY',
  graph: 'PATH GRAPHIC',
}
// Significant digits only, with leading spaces like the control.
const digits = (value: number, inch = false) => (inch ? fmt(value / 25.4, 4) : fmt(value)).padStart(10)

function Clock() {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return <span>{now.toLocaleTimeString('en-GB')}</span>
}
function Axes({ name, value, s, big }: { name: string; value: Point; s: FanucPanel; big?: boolean }) {
  return (
    <div className={'f-axes' + (big ? ' big' : '')} data-set={name}>
      <b>{name}</b>
      {AXES.map((a) => (
        <div key={a} className="f-axis">
          <i>{a.toUpperCase()}</i>
          <span>{digits(value[a], !s.modal.metric)}</span>
        </div>
      ))}
    </div>
  )
}
function Positions({ s }: Props) {
  const tab = s.tabs.pos
  if (tab === 'abs') return <Axes s={s} big name="ABSOLUTE" value={s.absolute} />
  if (tab === 'rel') return <Axes s={s} big name="RELATIVE" value={s.relative} />
  if (tab === 'mon')
    return (
      <div className="f-monitor">
        {(
          [
            ['FEED', s.feed, s.spec.rapid, 'MM/MIN'],
            ['SPINDLE', s.rpm, s.spec.maxRpm, '/MIN'],
          ] as const
        ).map(([label, value, max, unit]) => (
          <div key={label}>
            <b>{label}</b>
            <span>
              {fmt(value, 0)} {unit}
            </span>
            <meter min={0} max={max} value={value} />
          </div>
        ))}
      </div>
    )
  if (tab === 'hndl')
    return (
      <div className="f-quad">
        <Axes s={s} name="ABSOLUTE" value={s.absolute} />
        <Axes s={s} name="RELATIVE" value={s.relative} />
        <div className="f-note">
          HANDLE AXIS {s.axis.toUpperCase()}
          <br />
          {s.spec.steps[s.step]} MM / DIV
        </div>
      </div>
    )
  return (
    <div className="f-quad">
      <Axes s={s} name="RELATIVE" value={s.relative} />
      <Axes s={s} name="ABSOLUTE" value={s.absolute} />
      <Axes s={s} name="MACHINE" value={s.commanded} />
      <Axes s={s} name="DISTANCE TO GO" value={s.toGo} />
    </div>
  )
}
function Modal({ s }: Props) {
  const m = s.modal
  const [motion, plane, distance, feed, unit, comp, length, cycle, back, wcs, exact] = fanucCodes(m)
  // Same places as on the control. The codes that the simulator does not
  // process always show their cancelled state.
  const codes = [
    [motion, plane, distance, 'G23', feed, unit, comp, length],
    [cycle, back, 'G50', 'G67', 'G97', wcs, exact, 'G69'],
    ['G15', 'G40.1', 'G25', 'G160', 'G13.1', 'G50.1', 'G54.2', 'G80.5'],
  ]
  const words = [
    ['F', m.perRev === undefined ? (m.feed ? fmt(m.feed, 0) : '') : fmt(m.perRev, 3)],
    ['H', m.h ? pad(m.h, 3) : ''],
    ['D', m.comp ? pad(m.comp.d, 3) : ''],
    ['T', pad(m.tool, 2)],
    ['S', m.rpm || ''],
  ]
  return (
    <div className="f-modal">
      <div className="f-codes">
        {codes.map((list, i) => (
          <div key={i}>
            {list.map((code) => (
              <span key={code}>{code}</span>
            ))}
          </div>
        ))}
        <div className="f-words">
          {words.map(([label, value]) => (
            <p key={label}>
              <i>{label}</i>
              <span>{value}</span>
            </p>
          ))}
        </div>
        <div className="f-words">
          {[
            ['M', pad(m.spindle > 0 ? 3 : m.spindle < 0 ? 4 : 5)],
            ['M', m.coolant ? '08' : '09'],
            ['M', ''],
            ['SP.T', m.tool],
            ['PT.T', m.tool],
          ].map(([label, value], i) => (
            <p key={i}>
              <i>{label}</i>
              <span>{value}</span>
            </p>
          ))}
        </div>
      </div>
      <p className="f-tolerance">
        <i>TOLERANCE</i> 0.000
      </p>
      <p className="f-actual">
        <em>S</em>
        <b className="f-speed">{s.rpm}</b>
        <span>
          <em>OV</em>
          {s.spindleOverride}
        </span>
        <span>
          <em>LM</em> 0
        </span>
      </p>
    </div>
  )
}
const hms = (seconds: number) => {
  const n = Math.floor(seconds)
  return (
    Math.floor(n / 3600) +
    'H' +
    String(Math.floor(n / 60) % 60).padStart(2) +
    'M' +
    String(n % 60).padStart(2) +
    'S'
  )
}
function Counters({ s }: Props) {
  return (
    <div className="f-counters">
      <div className="f-feed-box">
        <span>F</span>
        <b className="f-feed">{fmt(s.feed, 0)}</b>
        <small>MM/MIN</small>
      </div>
      <p>
        <i>PARTS COUNT</i> <span>{s.parts}</span> <i>OV F</i> <span>{s.feedOverride}</span>
      </p>
      <p>
        <i>RUN TIME</i> <span>{hms(s.elapsed || s.lastTime)}</span>
      </p>
      <p>
        <i>CYCLE TIME</i> <span>{hms(s.cutSeconds)}</span>
      </p>
    </div>
  )
}
function Source({ s, rows = 12 }: Props & { rows?: number }) {
  const { name, text, line } = s.shown
  const lines = useMemo(() => text.split('\n'), [text])
  const editing = !s.active && s.alarmLine === null
  const start = Math.max(0, Math.min(lines.length - rows, line - 3))
  if (s.mode === 'MDI' && !text)
    return (
      <div className="f-source f-empty">
        <p>O0000 ;</p>
        <p>Type a block, press EOB, then INSERT. CYCLE START runs it.</p>
      </div>
    )
  return (
    <div className="f-source" title={name}>
      {lines.slice(start, start + rows).map((content, i) => {
        const at = i + start
        const words = lineWords(content)
        return (
          <div key={at} className={at === line ? 'f-line here' : 'f-line'}>
            {[...words.map((w) => w.text), ';'].map((word, j) => (
              <button
                key={j}
                disabled={s.active}
                className={
                  (word.startsWith('(') ? 'comment ' : '') +
                  (editing && at === s.cursor && j === Math.min(s.word, words.length) ? 'marked' : '')
                }
                onClick={() => {
                  s.cursor = at
                  s.word = j
                  s.changed()
                }}
              >
                {word}
              </button>
            ))}
          </div>
        )
      })}
    </div>
  )
}
function Folder({ s }: Props) {
  const rows = 9
  const start = Math.max(0, Math.min(s.listIndex - 4, s.library.length - rows))
  return (
    <div className="f-list">
      <p>CNC_MEM · {s.library.length} PROGRAMS</p>
      {s.library.slice(start, start + rows).map((program, i) => {
        const at = i + start
        return (
          <button
            key={at}
            className={at === s.listIndex ? 'here' : ''}
            onClick={() => {
              s.listIndex = at
              s.changed()
            }}
            onDoubleClick={() => s.select(at)}
          >
            <b>{at === s.index ? '@' : ' '}</b>
            <span>{program.name.replace(/\.[^.]+$/, '')}</span>
            <small>{programTitle(program.text) ?? ''}</small>
          </button>
        )
      })}
    </div>
  )
}
function Next({ s }: Props) {
  const words = (offset: number) => {
    const b = s.plan?.blocks[s.blockIndex + offset]
    if (!b) return ['—']
    const program = b.program && s.library.find((p) => p.name === b.program)
    const line = (program ? program.text : s.source).split('\n')[b.line] ?? ''
    return lineWords(line).map((w) => w.text)
  }
  return (
    <div className="f-next">
      {['(CURRENT)', '(NEXT)'].map((label, i) => (
        <div key={label}>
          <b>{label}</b>
          {words(i).map((w, j) => (
            <span key={j}>{w}</span>
          ))}
        </div>
      ))}
    </div>
  )
}
function Offsets({ s }: Props) {
  const start = Math.floor(s.row / OFFSET_ROWS) * OFFSET_ROWS
  return (
    <table className="f-table">
      <thead>
        <tr>
          <th rowSpan={2}>NO.</th>
          <th colSpan={2}>(LENGTH) H</th>
          <th colSpan={2}>(RADIUS) D</th>
        </tr>
        <tr>
          {['GEOM', 'WEAR', 'GEOM', 'WEAR'].map((name, i) => (
            <th key={i}>{name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {s.offsets.tools.slice(start, start + OFFSET_ROWS).map((_, i) => {
          const row = start + i
          return (
            <tr key={row}>
              <th className={row === s.row ? 'row' : ''}>{pad(row + 1, 3)}</th>
              {toolFields.map((field, column) => (
                <td key={field}>
                  <button
                    className={row === s.row && column === s.column ? 'marked' : ''}
                    onClick={() => {
                      s.row = row
                      s.column = column
                      s.changed()
                    }}
                  >
                    {fmt(s.offsetValue(row, column))}
                  </button>
                </td>
              ))}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
function Work({ s }: Props) {
  const start = Math.floor(s.row / WORK_ROWS) * WORK_ROWS
  const rows = 1 + s.offsets.work.length
  return (
    <div className="f-work">
      {Array.from({ length: Math.min(WORK_ROWS, rows - start) }, (_, i) => {
        const row = start + i
        const name = row ? wcsName(53 + row) : 'EXT'
        return (
          <div key={row} className={row === s.row ? 'row' : ''}>
            <b>
              {row > 6 ? '' : pad(row)} {name}
            </b>
            {AXES.map((a, column) => (
              <button
                key={a}
                data-cell={name + ' ' + a.toUpperCase()}
                className={row === s.row && column === s.column ? 'marked' : ''}
                onClick={() => {
                  s.row = row
                  s.column = column
                  s.changed()
                }}
              >
                <i>{a.toUpperCase()}</i>
                {fmt(s.offsetValue(row, column))}
              </button>
            ))}
          </div>
        )
      })}
    </div>
  )
}
function Rows({ s, list }: Props & { list: { label: string; value: string | number; hint: string }[] }) {
  return (
    <div className="f-rows">
      {list.map(({ label, value, hint }, i) => (
        <button
          key={label}
          className={i === s.row ? 'here' : ''}
          onClick={() => {
            s.row = i
            s.changed()
          }}
        >
          <span>{label}</span>
          <b>{value}</b>
          <small>{hint}</small>
        </button>
      ))}
    </div>
  )
}
function Graph({ s }: Props) {
  const { spec, stock } = s
  const origin = stockOrigin(DEFAULT_BLANK, spec)
  const at = s.isGraphics ? s.graphicsPos : s.commanded
  const p = tip(at, s.block?.modal.tool ?? s.modal.tool, origin, spec)
  const { halfX, halfY, blank } = stock
  const w = Math.max(100, halfX + 20),
    h = Math.max(74, halfY + 17)
  const plan = s.preview
  return (
    <div className="f-graph">
      <svg viewBox={[-w, -h, 2 * w, 2 * h].join(' ')}>
        <rect x={-halfX} y={-halfY} width={blank.width} height={blank.depth} fill="none" stroke="#7d8894" />
        <path d={`M${-w} 0H${w}M0 ${-h}V${h}`} stroke="#4a5560" strokeDasharray="2 2" strokeWidth=".6" />
        {plan && <Traces plan={plan} spec={spec} colors={['#e5a63a', '#55d3f0']} />}
        <circle cx={p.x} cy={-p.y} r="2.6" fill="#ff5a4f" />
      </svg>
      <p>
        {plan
          ? 'XY · (OPRT) START draws without moving the axes'
          : 'The program cannot be drawn. Check it first.'}
      </p>
    </div>
  )
}
function Alarm({ s }: Props) {
  if (s.tabs.msg === 'history')
    return (
      <div className="f-messages">
        {s.history.length ? null : <p>NO HISTORY</p>}
        {s.history.slice(0, 8).map(({ message, time }, i) => (
          <p key={i}>
            <small>{time}</small> {message}
          </p>
        ))}
      </div>
    )
  if (s.tabs.msg === 'msg') {
    const list = [
      s.viseOpen && 'The vise is open',
      s.doorOpen && 'The door is open',
      s.machineLock && 'Machine lock is on',
      s.zLock && 'Z axis lock is on',
      s.dryRun && 'Dry run is on',
      s.protect && 'The programs are protected',
    ].filter(Boolean)
    return (
      <div className="f-messages">
        {(list.length ? list : ['NO MESSAGE']).map((text) => (
          <p key={String(text)}>{text}</p>
        ))}
      </div>
    )
  }
  return (
    <div className="f-messages">
      <p className={s.alarm || s.emergency ? 'f-alarm' : ''}>
        {s.emergency ? 'EMERGENCY STOP' : s.alarm || 'NO ALARM'}
      </p>
      {s.alarm && s.detail && <p>{s.detail}</p>}
      {(s.alarm || s.emergency) && (
        <small>
          {s.emergency ? 'Release the emergency stop button.' : 'Press RESET to clear the alarm.'}
        </small>
      )}
    </div>
  )
}
function Content({ s }: Props): ReactNode {
  switch (s.screen) {
    case 'pos':
      return <Source s={s} />
    case 'prog':
      if (s.tabs.prog === 'folder') return <Folder s={s} />
      if (s.tabs.prog === 'next') return <Next s={s} />
      if (s.tabs.prog === 'check')
        return (
          <>
            <Source s={s} rows={5} />
            <Axes s={s} name="DISTANCE TO GO" value={s.toGo} />
          </>
        )
      return <Source s={s} />
    case 'ofs':
      if (s.tabs.ofs === 'offset') return <Offsets s={s} />
      if (s.tabs.ofs === 'work') return <Work s={s} />
      return <Rows s={s} list={s.settings} />
    case 'sys':
      if (s.tabs.sys === 'param')
        return (
          <Rows s={s} list={s.parameters.map((p) => ({ label: p.number, value: p.value, hint: p.name }))} />
        )
      return (
        <div className="f-rows">
          {s.diagnosis.map(([number, name, on]) => (
            <div key={number}>
              <span>{number}</span>
              <small>{name}</small>
              <b>{Number(on)}</b>
            </div>
          ))}
        </div>
      )
    case 'msg':
      return <Alarm s={s} />
    case 'graph':
      return <Graph s={s} />
  }
}
export function FanucScreen({ s, expanded = false }: Props & { expanded?: boolean }) {
  return s.powered ? <Live s={s} expanded={expanded} /> : <div className="f-lcd f-off" />
}
function Live({ s, expanded }: Props & { expanded: boolean }) {
  const chapter = s.screen === 'pos' ? 'program' : s.tabs[s.screen]
  const title = s.mode === 'MDI' && chapter === 'program' ? 'PROGRAM (MDI)' : titles[chapter]
  const { run, motion, fin, alarm } = s.stateWords
  const { text, line } = s.shown
  const sequence = useMemo(() => {
    // Last N word up to the executing line.
    const list = text.split('\n').slice(0, line + 1)
    for (const l of list.reverse()) {
      const match = l.match(/^\s*\/?\s*N\s*(\d+)/i)
      if (match) return Number(match[1])
    }
    return 0
  }, [text, line])
  return (
    <div className="f-lcd">
      <div className="f-head">
        <span>{s.screen === 'pos' ? 'ACTUAL POSITION' : title}</span>
        <span className="f-program">
          {s.programLabel} N{pad(sequence, 5)}
        </span>
        {!expanded && (
          <button aria-label="Enlarge screen" title="Enlarge screen (F4)" onClick={() => s.open('screen')}>
            <Maximize2 />
          </button>
        )}
      </div>
      <div className="f-left">
        <Positions s={s} />
        <Modal s={s} />
      </div>
      <div className={'f-right chapter-' + chapter}>
        {(s.screen === 'pos' || chapter === 'program') && <Counters s={s} />}
        <div className="f-title">{title}</div>
        <div className="f-content">
          <Content s={s} />
        </div>
      </div>
      <div className="f-entry">
        <b>A&gt;</b>
        <span className="f-input">{s.input.length > 25 ? '…' + s.input.slice(-24) : s.input}</span>
        <i />
        {s.shift && <u>SHIFT</u>}
      </div>
      <div className="f-notice">{s.notice || (s.status === 'hold' ? s.holdReason : '')}</div>
      <div className="f-status">
        <span>
          <b className="f-mode">{modeNames[s.mode]}</b>
          {'  '}
          <span className="f-run">{run}</span> {motion} {fin}
        </span>
        <span className={alarm ? 'f-blink' : ''}>{alarm}</span>
        <Clock />
        <span />
      </div>
      <div className="f-menu">
        <button aria-label="Soft key return" title="Return to the chapter keys" onClick={() => s.softKey(-1)}>
          {s.operation ? '◀' : ''}
        </button>
        {Array.from({ length: 10 }, (_, i) => {
          const key = s.softKeys[i]
          return key ? (
            <button
              key={i}
              aria-label={'Soft key ' + key.label}
              className={(key.on ? 'on' : '') + (key.label === '(OPRT)' ? ' oprt' : '')}
              onClick={() => s.softKey(i)}
            >
              {key.label}
            </button>
          ) : (
            <span key={i} />
          )
        })}
        <span>+</span>
      </div>
    </div>
  )
}
