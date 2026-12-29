import type { CSSProperties } from 'react'
import { Detective } from './Detective'

/** Each window is a test. They light up in this order; one shows a problem. */
const WINDOWS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const PROBLEM = 5
const at = (index: number) => ({ x: 650 + (index % 4) * 92, y: 372 + Math.floor(index / 4) * 132 })

/** Baker Street at night. Its layers follow the mouse, and the door opens for whoever has signed in. */
export function BakerStreet({ entering = false }: { entering?: boolean }) {
  return (
    <div className={entering ? 'baker-street baker-street--enter' : 'baker-street'} aria-hidden="true">
      <svg className="baker-street__scene" viewBox="0 0 1600 1000" preserveAspectRatio="xMinYMax slice">
        <defs>
          <linearGradient id="bs-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#10241f" /><stop offset=".5" stopColor="#3c4a37" /><stop offset=".85" stopColor="#a5813f" /><stop offset="1" stopColor="#c79a4b" />
          </linearGradient>
          <radialGradient id="bs-glow"><stop offset="0" stopColor="#ffe2a0" stopOpacity=".85" /><stop offset=".3" stopColor="#ffc861" stopOpacity=".34" /><stop offset="1" stopColor="#ffc861" stopOpacity="0" /></radialGradient>
          <radialGradient id="bs-fog"><stop offset="0" stopColor="#e2c98d" stopOpacity=".5" /><stop offset="1" stopColor="#e2c98d" stopOpacity="0" /></radialGradient>
          <linearGradient id="bs-house" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1d1712" /><stop offset="1" stopColor="#33261a" /></linearGradient>
        </defs>
        <rect width="1600" height="1000" fill="url(#bs-sky)" />
        <g className="street">
        <g data-depth="6"><circle cx="1180" cy="215" r="260" fill="url(#bs-glow)" opacity=".55" />
        <circle cx="1180" cy="215" r="66" fill="#f4e3b4" /></g>
        {/* The far city with the clock tower */}
        <g data-depth="16"><path fill="#4b4a33" d="M0 640l40-26v-60h26v44l70-44 70 50v-70h24v80l60-34 54 36V540h8l10-46 20-52 20 52 10 46h8v80l70-44 60 40v-60h22v70l80-46 90 56 100-50 80 50 90-60 80 56 100-50 90 40 100-60 80 50 188-40v400H0Z" />
        <g className="tower-clock"><circle cx="362" cy="566" r="19" fill="#f6dc98" /><path d="M362 554v12l8 6" stroke="#3a2a16" strokeWidth="3" fill="none" /></g></g>
        <ellipse className="fog fog--far" cx="700" cy="690" rx="900" ry="120" fill="url(#bs-fog)" />
        <path fill="#2b2318" d="M0 940h1600v60H0Z" />
        {/* The terrace */}
        <g data-depth="26">
        <path fill="url(#bs-house)" d="M590 1000V300h24v-34h-10v-14h460v14h-10v34h24V210h60v-40h16v40h14v-40h16v40h40v74h380v716Z" />
        <path fill="#1d1712" d="M640 252v-62h18v-26h16v26h10v-26h16v26h18v62ZM930 252v-62h18v-26h16v26h10v-26h16v26h18v62Z" />
        <path stroke="#574028" strokeWidth="5" d="M596 336h470M596 464h470M596 596h470M596 730h470" />
        {WINDOWS.map((index) => {
          const { x, y } = at(index)
          const kind = index === PROBLEM ? 'window window--problem' : 'window'
          return (
            <g key={index} style={{ '--step': index } as CSSProperties}>
              <rect x={x - 6} y={y - 6} width="62" height="86" rx="3" fill="#574028" />
              <rect x={x} y={y} width="50" height="74" fill="#120e0b" />
              <rect className={kind} x={x} y={y} width="50" height="74" />
              <path stroke="#3a2a1b" strokeWidth="4" d={`M${x + 25} ${y}v74M${x} ${y + 37}h50`} />
            </g>
          )
        })}
        {/* The door of 221B */}
        <path fill="#574028" d="M776 1000V796q52-52 104 0v204Z" /><path className="hall" d="M788 1000V806h80v194Z" />
        <path fill="#f6dc98" d="M790 800q38-34 76 0Z" />
        <g className="front-door"><path fill="#5b1a1a" d="M788 1000V806h80v194Z" />
        <text x="828" y="850" textAnchor="middle" className="baker-street__number">221B</text>
        <path stroke="#3a0f0f" strokeWidth="3" fill="none" d="M800 870h24v44h-24zM832 870h24v44h-24zM800 926h24v60h-24zM832 926h24v60h-24z" /></g>
        </g>
        {/* The gas lamp */}
        <g data-depth="44"><circle className="lamp-glow" cx="560" cy="566" r="230" fill="url(#bs-glow)" />
        <path fill="#15100c" d="M554 1000V622h12v378ZM538 1000h44v-26h-44ZM532 640h56v8h-56ZM534 536h52l-10 78h-32ZM528 536l32-26 32 26ZM556 498h8v14h-8Z" />
        <path className="lamp-flame" fill="#ffe7ad" d="M541 543h38l-7 64h-24Z" />
        <path stroke="#15100c" strokeWidth="3" d="M560 540v70" /></g>
        </g>
        <ellipse className="fog" cx="500" cy="930" rx="820" ry="130" fill="url(#bs-fog)" />
        <ellipse className="fog fog--back" cx="1000" cy="985" rx="900" ry="120" fill="url(#bs-fog)" />
        {/* The lens follows the tests and stays on the problem */}
        <g data-lens="767 541"><g className="lens">
          <circle r="66" fill="#fff3cf" fillOpacity=".12" />
          <circle r="66" fill="none" stroke="#2a1a0c" strokeWidth="15" /><circle r="66" fill="none" stroke="#d9b45c" strokeWidth="9" />
          <path d="M-42-26a50 50 0 0 1 34-24" fill="none" stroke="#fffbe9" strokeWidth="5" strokeLinecap="round" opacity=".8" />
          <path d="M48 48l22 22" stroke="#d9b45c" strokeWidth="13" /><path d="M68 68l62 62" stroke="#2a1a0c" strokeWidth="21" strokeLinecap="round" /><path d="M70 66l56 56" stroke="#7a4a24" strokeWidth="5" strokeLinecap="round" />
        </g></g>
      </svg>
      <div className="baker-street__detective" data-depth="58"><Detective /></div>
    </div>
  )
}
