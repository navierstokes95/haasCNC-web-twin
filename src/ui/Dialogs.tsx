import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  Check,
  ChevronRight,
  CircleAlert,
  FileCode2,
  FilePlus2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import type { Operator } from '../panel/operator'
import { machineOf } from '../machines'
import { programTitle } from '../cnc/programs'
import { MAX_CHARS, ProgramError } from '../cnc/planner'
import { clock, isLathe } from '../cnc/machine'
import { Setup } from './Setup'
import './dialogs.css'

type Props = { s: Operator }
export async function importFile(s: Operator, file: File) {
  if (s.locked) return
  if (file.size > MAX_CHARS) return s.inform('The limit is 512 KiB')
  try {
    const text = (await file.text()).replace(/\r\n?/g, '\n').trim()
    if (!text || /\x00|\uFFFD/.test(text)) return s.inform('Choose an NC text file in UTF-8')
    if (s.active) return
    s.tempFile = { name: file.name, text }
    s.open('editor')
  } catch {
    s.inform('The file could not be read')
  }
}
function Programs({ s }: Props) {
  const file = useRef<HTMLInputElement>(null)
  const load = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0]
    if (selected) void importFile(s, selected)
    e.target.value = ''
  }
  return (
    <>
      <p className="modal-intro">Selecting a program loads it into memory. Press CYCLE START to run it.</p>
      <div className="program-library">
        {s.library.map((program, i) => (
          <div key={i} className={'library-row ' + (i === s.index ? 'current' : '')}>
            <button disabled={s.active} onClick={() => s.select(i)}>
              <FileCode2 />
              <span>
                <b>{program.name}</b>
                <span>{programTitle(program.text) || 'NC program'}</span>
              </span>
              {s.index === i && (
                <small>
                  <Check size={14} />
                  Selected
                </small>
              )}
              <ChevronRight size={17} />
            </button>
            {i >= s.samples.length && (
              <button
                disabled={s.active}
                title="Delete"
                aria-label={'Delete ' + program.name}
                onClick={() => {
                  s.setMode('LIST')
                  s.listIndex = i
                  s.returnDialog = 'programs'
                  s.open('erase')
                }}
              >
                <Trash2 size={17} />
              </button>
            )}
          </div>
        ))}
      </div>
      <input type="file" ref={file} onChange={load} accept=".nc,.txt,.cnc,.gcode,.tap,.ngc" hidden />
      <div className="dialog-actions">
        <button
          className="secondary"
          disabled={s.active}
          onClick={() => {
            s.tempFile = machineOf(s).newProgram(s)
            s.open('editor')
          }}
        >
          <FilePlus2 />
          New program
        </button>
        <button className="primary" disabled={s.active} onClick={() => file.current?.click()}>
          <Upload />
          Import a file
        </button>
      </div>
      {s.active && (
        <p className="message-note">The program is held. Press RESET to end it before selecting another.</p>
      )}
      {s.notice && <p className="message-note">{s.notice}</p>}
    </>
  )
}
function Editor({ s }: Props) {
  const file = s.tempFile ?? { name: s.fileName, text: s.source }
  const mdi = !s.tempFile && s.mode === 'MDI'
  const copy = !!s.tempFile || (!mdi && s.index < s.samples.length)
  const [name, setName] = useState(file.name)
  const [value, set] = useState(file.text)
  const [row, setRow] = useState(1)
  const area = useRef<HTMLTextAreaElement>(null)
  const lines = useRef<HTMLDivElement>(null)
  const check = useMemo(() => {
    try {
      const p = s.compile(value)
      if (p.fault) throw p.fault
      return { ok: true, msg: p.blocks.length + ' blocks · nominal time ' + clock(p.seconds), line: 0 }
    } catch (e) {
      if (e instanceof ProgramError)
        return { ok: false, msg: 'L' + (e.line + 1) + ' · ' + e.message, line: e.line }
      throw e
    }
  }, [s, value])
  const submit = () => {
    if (s.active || value.length > MAX_CHARS) return
    if (mdi) {
      s.mdi = value.trim()
      s.setMode('MDI')
      s.close()
    } else if (copy) s.addFile({ name, text: value.trim() })
    else {
      s.saveEdited(value.trim())
      s.select(s.index)
    }
  }
  const focusLine = (index: number) => {
    const el = area.current!
    index = Math.min(index, el.value.split('\n').length - 1)
    const offset = el.value
      .split('\n')
      .slice(0, index)
      .reduce((sum, line) => sum + line.length + 1, 0)
    el.focus()
    el.setSelectionRange(offset, offset + el.value.split('\n')[index].length)
    el.scrollTop = Math.max(0, (index - 3) * 22)
  }
  useEffect(() => {
    if (s.alarmLine !== null && !s.tempFile) focusLine(s.alarmLine)
  }, [s])
  return (
    <>
      <label className="file-name">
        File name
        <input value={name} disabled={!copy} onChange={(e) => setName(e.target.value)} maxLength={96} />
      </label>
      <div className="editor">
        <div ref={lines} className="editor-lines" aria-hidden="true">
          {Array.from({ length: Math.min(10000, value.split('\n').length) }, (_, i) => (
            <span key={i} className={!check.ok && check.line === i ? 'bad' : row === i + 1 ? 'focused' : ''}>
              {i + 1}
            </span>
          ))}
        </div>
        <textarea
          ref={area}
          value={value}
          wrap="off"
          autoFocus
          spellCheck={false}
          aria-label="G-code"
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 's') {
              e.preventDefault()
              submit()
            }
          }}
          onScroll={(e) => {
            lines.current!.scrollTop = e.currentTarget.scrollTop
          }}
          onSelect={(e) =>
            setRow(e.currentTarget.value.slice(0, e.currentTarget.selectionStart).split('\n').length)
          }
          onChange={(e) => set(e.target.value)}
        />
      </div>
      <button
        className={'validation ' + (check.ok ? 'valid' : 'invalid')}
        disabled={check.ok}
        onClick={() => focusLine(check.line)}
      >
        {check.ok ? <Check size={16} /> : <CircleAlert size={16} />}
        {check.msg}
      </button>
      <p className="modal-intro">
        {mdi ? 'This replaces the MDI contents.' : 'Saved in this browser.'} The syntax and travel check does
        not prove a program for a real machine.
      </p>
      <div className="dialog-actions">
        <button className="secondary" onClick={() => s.close()}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={s.active || value.length > MAX_CHARS || !value.trim()}
          onClick={submit}
        >
          <Check />
          {mdi ? 'Apply to MDI' : copy ? 'Save as new and select' : 'Save and select'}
        </button>
      </div>
    </>
  )
}
function Settings({ s }: Props) {
  const options = [
    ['Zoom to the tool when a program starts', s.autoCamera],
    ['Show the toolpath in 3D', s.showPath],
    ['Interior light', s.light],
    ['Key and spindle sounds', s.sound],
    ['Show coordinates in the 3D view', s.showControls],
  ] as const
  return (
    <>
      <div className="option-list">
        {options.map(([label, value], i) => (
          <button
            key={label}
            role="switch"
            aria-checked={value}
            onClick={() => {
              if (i === 4) {
                s.showControls = !s.showControls
                s.changed()
              } else s.toggleSetting(i)
            }}
          >
            {label}
            <span className="toggle" />
          </button>
        ))}
      </div>
      <p className="modal-intro">Change the workpiece and operate the vise with Setup in the 3D view.</p>
      {!s.canRestore && (
        <p className="message-note">Recover the machine and press RESET before restoring it.</p>
      )}
      <button className="secondary" disabled={!s.canRestore} onClick={() => s.open('restore')}>
        <RotateCcw />
        Restore machine and workpiece
      </button>
      <p className="modal-intro">
        This is an independent training simulator. It does not connect to a real machine or verify cutting
        conditions.
      </p>
    </>
  )
}
const legalDocuments = [
  ['project-license', 'MIT License', 'Original code, documents and sample NC'],
  ['trademark-notice', 'Trademarks and third-party rights', 'Names, logos and machine designs'],
  ['third-party-notices', 'Third-party licenses', 'Libraries, icons and fonts'],
] as const

function Licenses() {
  return (
    <section className="licenses" aria-label="Licenses">
      <p>
        The original code, documents and sample NC programs are free under the MIT License. You may use,
        modify and redistribute them, including commercially. Keep the copyright and permission notices with
        copies or substantial portions.
      </p>
      <p>
        Trademarks, logos, protected machine designs and screen designs of Haas, Hyundai WIA, FANUC and other
        third parties are not included. When adapting this for another company, use original or licensed
        material.
      </p>
      {legalDocuments.map(([id, title, description]) => (
        <details key={id}>
          <summary>
            {title}
            <small>{description}</small>
          </summary>
          <pre tabIndex={0} aria-label={title}>
            {document.getElementById(id)?.textContent}
          </pre>
        </details>
      ))}
    </section>
  )
}

function Help({ s }: Props) {
  const [tab, choose] = useState(0)
  const instructions = machineOf(s).guide
  const section = instructions[tab]
  return (
    <>
      <div className="guide-tabs">
        {[...instructions.map(([name]) => name), 'Licenses'].map((name, i) => (
          <button key={i} aria-pressed={tab === i} onClick={() => choose(i)}>
            {name}
          </button>
        ))}
      </div>
      {section ? (
        <dl className="steps">
          {section[1].map(([title, desc]) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{desc}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <Licenses />
      )}
      <p className="modal-intro">
        This training simulator was developed independently. Haas Automation, Hyundai WIA and FANUC are not
        affiliated with it and have not endorsed it. Only part of the G-code set is supported, and collision
        checks and material removal are simplified. Do not use it to check the safety of a real machine or to
        prove a program.
      </p>
    </>
  )
}
function Expanded({ s }: Props) {
  const { Screen, displayKeys } = machineOf(s)
  return (
    <>
      <div className={'expanded-lcd expanded-' + s.spec.id}>
        <Screen s={s} expanded />
      </div>
      <div className="expanded-keys">
        {displayKeys.map((name) => (
          <button key={name} onClick={() => s.press(name)}>
            {name}
          </button>
        ))}
      </div>
      <div className="dialog-actions">
        <button className="secondary danger" onClick={() => s.press('EMERGENCY STOP')}>
          {s.emergency ? 'Release stop' : 'Emergency stop'}
        </button>
        <button className="secondary" onClick={() => s.press('RESET')}>
          <RotateCcw />
          RESET
        </button>
        <button className="secondary" onClick={() => s.press('FEED HOLD')}>
          <Pause />
          FEED HOLD
        </button>
        <button className="primary" onClick={() => s.press('CYCLE START')}>
          <Play />
          CYCLE START
        </button>
      </div>
    </>
  )
}
function Confirm({ s }: Props) {
  const release = s.dialog === 'release',
    erase = s.dialog === 'erase',
    restore = s.dialog === 'restore'
  const name = s.mode === 'MDI' ? 'MDI' : s.library[s.listIndex]?.name
  const message = restore
    ? `This restores the axis positions, tools, offsets, part count, ${isLathe(s.spec) ? 'chuck, tailstock' : 'vise'} and stock. The selected program, saved files and MDI contents are kept.`
    : release
      ? 'Remove T' + s.modal.tool + ' from the spindle?'
      : 'Erase ' + name + '?'
  const execute = () => {
    if (restore) return s.restore()
    if (erase) return s.erase()
    if (release) {
      s.modal.tool = 0
      s.modal.h = 0
      s.close()
    }
  }
  return (
    <>
      <p className="confirm-message">{message}</p>
      <div className="dialog-actions">
        <button className="secondary" onClick={() => s.close()}>
          Cancel
        </button>
        <button className="primary" disabled={restore && !s.canRestore} onClick={execute}>
          {restore ? 'Restore' : release ? 'Remove' : 'Erase'}
        </button>
      </div>
    </>
  )
}
function Keypad({ s }: Props) {
  const { Keypad: View } = machineOf(s)
  return <View s={s} />
}
const titles = {
  keypad: 'Enlarged keys',
  screen: 'Control screen',
  editor: 'Program editor',
  programs: 'Programs',
  settings: 'Settings',
  help: 'Guide',
  setup: 'Setup',
  restore: 'Restore machine and workpiece',
  erase: 'Erase program',
  release: 'Remove tool',
}
function Modal({ s, children }: Props & { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className={'modal modal-' + s.dialog}
      aria-label={titles[s.dialog!]}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        s.close()
      }}
      onClick={(e) => {
        if (e.target === ref.current && s.dialog !== 'editor') s.close()
      }}
    >
      <div className="modal-body">
        <div className="dialog-title">
          <h2>{titles[s.dialog!]}</h2>
          <button className="icon-btn" aria-label="Close" onClick={() => s.close()}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
const dialogs = {
  keypad: Keypad,
  editor: Editor,
  programs: Programs,
  settings: Settings,
  setup: Setup,
  help: Help,
  screen: Expanded,
  release: Confirm,
  restore: Confirm,
  erase: Confirm,
}
export function Dialogs({ s }: Props) {
  if (!s.dialog) return null
  const Content = dialogs[s.dialog]
  return (
    <Modal key={s.dialog} s={s}>
      <Content s={s} />
    </Modal>
  )
}
