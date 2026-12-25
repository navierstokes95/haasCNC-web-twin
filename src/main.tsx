import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { initialMachine, machineOf, operator, rememberMachine, type MachineId } from './machines'
import { Header } from './ui/Header'
import { Scene } from './ui/Scene'
import { Dialogs } from './ui/Dialogs'
import { setupInput } from './ui/input'
import { setupAudio } from './ui/audio'
import './responsive.css'

function App() {
  const [s, setOperator] = useState(() => operator(initialMachine()))
  useSyncExternalStore(s.subscribe, s.snapshot)
  useEffect(() => setupInput(s), [s])
  useEffect(() => setupAudio(s), [s])
  const { name, Controls } = machineOf(s)
  useEffect(() => {
    document.title = name + ' Simulator (unofficial) | 3D CNC'
  }, [name])
  const choose = useCallback((id: MachineId) => {
    rememberMachine(id)
    setOperator(operator(id))
  }, [])
  return (
    <div className={'app' + (s.hidePanel ? ' no-panel' : '')}>
      <Header s={s} onMachine={choose} />
      <main>
        <Scene key={s.spec.id} s={s} />
        {!s.hidePanel && (
          <aside className="console-area">
            <Controls s={s} />
          </aside>
        )}
      </main>
      <Dialogs s={s} />
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
