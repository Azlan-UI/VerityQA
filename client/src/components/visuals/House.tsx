import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { letPlay } from '../../lib/motion'
import { CaseIcon } from './CaseIcon'
import { Detective } from './Detective'

export interface Room {
  path: string
  label: string
  hint: string
  /** Evidence is seen through a window; a door leads to where something is done with it. */
  entrance: 'window' | 'door'
}

/**
 * 221B, with a room behind every window and door. They open as the mouse
 * comes near, and the chosen one opens wide before its page appears.
 */
export function House({ rooms, base }: { rooms: Room[]; base: string }) {
  const navigate = useNavigate()
  const [chosen, setChosen] = useState<string | null>(null)
  const present = useRef(true)

  useEffect(() => {
    present.current = true
    return () => {
      present.current = false
    }
  }, [])

  async function enter(event: MouseEvent, path: string) {
    // A new tab or window is the browser's own business.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (chosen) return
    setChosen(path)
    await letPlay(380)
    if (present.current) void navigate(`${base}/${path}`, { viewTransition: true })
  }

  return (
    <div className={chosen ? 'house house--entering' : 'house'}>
      <Roof />
      <ol className="house__rooms">
        {rooms.map(({ path, label, hint, entrance }, index) => (
          <li key={path} className={`bay bay--${entrance}`} style={{ '--bay': index } as CSSProperties}>
            <Link className={chosen === path ? 'room room--chosen' : 'room'} to={`${base}/${path}`} data-door onClick={(e) => void enter(e, path)}>
              <span className="room__frame" aria-hidden="true">
                <span className="room__inside"><CaseIcon name={path} />{entrance === 'window' && <span className="room__sash" />}</span>
                {entrance === 'window'
                  ? <><span className="room__leaf shutter" /><span className="room__leaf shutter shutter--right" /></>
                  : <DoorLeaf />}
              </span>
              <span className="room__plate">
                <strong>{index + 1}. {label}</strong>
                <span>{hint}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <div className="house__street" aria-hidden="true" />
    </div>
  )
}

function DoorLeaf() {
  return (
    <svg className="room__leaf front-leaf" viewBox="0 0 96 148" preserveAspectRatio="none">
      <path className="front-leaf__paint" d="M0 0h96v148H0Z" />
      <path className="front-leaf__panel" d="M12 12h30v48H12ZM54 12h30v48H54ZM12 80h30v54H12ZM54 80h30v54H54Z" />
      <path className="front-leaf__brass" d="M38 68h20v5H38Z" />
      <circle className="front-leaf__brass" cx="86" cy="72" r="4" />
      <path className="front-leaf__knocker" d="M48 24v6M42 34a6 6 0 1 0 12 0" />
    </svg>
  )
}

/** The attic: somebody is at home, as in "The Empty House". */
function Roof() {
  return (
    <div className="roof" aria-hidden="true">
      <svg viewBox="0 0 1120 150" preserveAspectRatio="xMidYMax slice">
        <g data-depth="10"><circle cx="740" cy="28" r="17" fill="#f4e3b4" /><circle cx="740" cy="28" r="44" fill="#f4e3b4" opacity=".1" /></g>
        <g className="roof__smoke"><path d="M196 14c-8-10 8-16 0-28" /><path d="M944 18c-8-10 8-16 0-28" /></g>
        <path fill="#47281c" d="M168 70V26h56v44ZM896 74V30h70v44Z" /><path fill="#8a4f31" d="M174 26V12h12v14ZM190 26V12h12v14ZM206 26V12h12v14ZM904 30V16h12v14ZM924 30V16h12v14ZM944 30V16h12v14Z" />
        <path fill="#2a3436" d="M-40 138 30 52h1060l70 86Z" />
        <path stroke="#1b2325" strokeWidth="2" fill="none" d="M16 69h1088M2 86h1116M-12 103h1144M-26 121h1172" />
        {[230, 560, 890].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path fill="#6d5334" d="M-44 138V74L0 46l44 28v64Z" /><path fill="#1b2325" d="M-52 78 0 42l52 36v7L0 52l-52 33Z" />
            <path fill={x === 560 ? '#f3c869' : '#1a2220'} d="M-28 132V82h56v50Z" />
          </g>
        ))}
        <path fill="#6d5334" d="M-10 136h1140v14H-10Z" /><path fill="#3a2a18" d="M-10 146h1140v4H-10Z" />
      </svg>
      <span className="roof__blind"><span data-depth="9"><Detective /></span></span>
      <span className="roof__sash" />
    </div>
  )
}
