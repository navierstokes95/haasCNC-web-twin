import { useEffect, useState } from 'react'
import { ChevronDown, CircleHelp, Gauge, Maximize, Minimize, Settings2, Volume2, VolumeX } from 'lucide-react'
import type { Operator } from '../panel/operator'
import { machineOf, machines, type MachineId } from '../machines'

// The standalone build embeds this same icon as a data URL.
const millIcon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href

export function Header({ s, onMachine }: { s: Operator; onMachine: (id: MachineId) => void }) {
  const [full, setFull] = useState(false)
  useEffect(() => {
    const listener = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', listener)
    return () => document.removeEventListener('fullscreenchange', listener)
  }, [])
  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      s.inform('Full screen is not available in this browser')
    }
  }
  const busy = s.active || !!s.jogDir || s.jogLock
  return (
    <header className="app-header">
      <div className="identity">
        <img className="mill-icon" src={millIcon} alt="" />
        <label className="machine-select">
          <h1>
            {machineOf(s).name} <span>Simulator</span>
          </h1>
          <ChevronDown size={14} />
          <select
            aria-label="Machine"
            title={busy ? 'Finish or reset the program and stop the axes first' : 'Choose the machine'}
            disabled={busy}
            value={s.spec.id}
            onChange={(e) => {
              e.currentTarget.blur()
              onMachine(e.target.value as MachineId)
            }}
          >
            {Object.entries(machines).map(([id, { name, control }]) => (
              <option key={id} value={id}>
                {name + ' · ' + control}
              </option>
            ))}
          </select>
        </label>
        <span className="unofficial">Unofficial</span>
      </div>
      <div role="status" className={'state state-' + (s.viseOpen && s.ok && !s.active ? 'hold' : s.status)}>
        <i />
        <span>{s.statusText}</span>
      </div>
      <nav className="utilities" aria-label="Simulator">
        <label className="speed">
          <Gauge />
          <b>{s.speed}×</b>
          <ChevronDown size={14} />
          <select
            title="Simulation speed"
            aria-label="Simulation speed"
            value={s.speed}
            onChange={(e) => {
              s.speed = Number(e.target.value)
              e.currentTarget.blur()
              s.changed()
            }}
          >
            {[0.25, 0.5, 1, 2, 5, 10, 20].map((n) => (
              <option key={n} value={n}>
                {n}×
              </option>
            ))}
          </select>
        </label>
        <button
          className="audio icon-btn"
          title={s.sound ? 'Mute' : 'Turn sound on'}
          aria-label="Sound"
          aria-pressed={s.sound}
          onClick={() => s.toggleSetting(3)}
        >
          {s.sound ? <Volume2 /> : <VolumeX />}
        </button>
        <button
          className="icon-btn"
          aria-label="Settings"
          title="Settings"
          onClick={() => s.open('settings')}
        >
          <Settings2 />
        </button>
        <span className="separator" />
        <button className="help" aria-label="Guide" onClick={() => s.open('help')}>
          <CircleHelp />
          <span>Guide</span>
        </button>
        {document.fullscreenEnabled && (
          <button
            className="full-btn icon-btn"
            title="Full screen"
            aria-label="Full screen"
            onClick={fullscreen}
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        )}
      </nav>
    </header>
  )
}
