const SHELVES = [54, 110, 166, 222]
const BOOKS = ['#6e2424', '#a87c35', '#2c5546', '#87542b', '#4a2f45', '#39564f', '#8f3a2b', '#c2a05a', '#234238', '#6b4a2a']

/** The sitting room at 221B Baker Street: books, a window over London, a chair and the fire. */
export function StudyScene() {
  return (
    <svg className="study-scene" viewBox="0 0 860 320" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <defs>
        <radialGradient id="ss-fire"><stop offset="0" stopColor="#ffb547" stopOpacity=".6" /><stop offset="1" stopColor="#ffb547" stopOpacity="0" /></radialGradient>
        <linearGradient id="ss-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1c3a3a" /><stop offset="1" stopColor="#c09a55" /></linearGradient>
      </defs>
      <path fill="#2a1a10" d="M0 282h860v38H0Z" /><path stroke="#553820" strokeWidth="3" d="M0 283h860" />
      {/* Bookcase */}
      <g data-depth="5">
      <path fill="#3b2415" d="M150 20h180v264H150Z" /><path fill="#1c110a" d="M160 30h160v248H160Z" />
      {SHELVES.map((y, row) => (
        <g key={y}>
          {BOOKS.map((_, i) => {
            const height = 30 + ((i * 7 + row * 5) % 14)
            return <rect key={i} x={164 + i * 15} y={y + 26 - height} width={i % 3 ? 13 : 11} height={height} fill={BOOKS[(i * 3 + row) % BOOKS.length]} />
          })}
          <path stroke="#553820" strokeWidth="5" d={`M160 ${y + 28}h160`} />
        </g>
      ))}
      </g>
      {/* Window over the roofs */}
      <g data-depth="5">
      <path fill="#553820" d="M372 26h136v178H372Z" /><path fill="url(#ss-sky)" d="M382 36h116v158H382Z" />
      <circle data-depth="-6" cx="470" cy="66" r="13" fill="#f4e3b4" />
      <path fill="#1d2a24" d="M382 194v-50l22-16 18 14v-44l7-22 7 22v40l20-12 20 16 22-14v66Z" />
      <path className="rain" stroke="#dfe8d8" strokeOpacity=".4" d="M394 48l-4 14M420 60l-4 14M446 44l-4 14M484 84l-4 14M406 96l-4 14M456 104l-4 14M432 88l-4 14M488 40l-4 14" />
      <path stroke="#553820" strokeWidth="5" d="M440 36v158M382 112h116" />
      <path fill="#6b1d1d" d="M358 18h164v12H358ZM362 30h30c2 60-6 110-26 160ZM518 30h-30c-2 60 6 110 26 160Z" />
      </g>
      {/* Violin and its bow */}
      <g data-depth="9">
      <g transform="translate(556 128) rotate(12)"><path fill="#8a4a1e" d="M0 0c12 0 15 12 9 19 9 6 13 32-9 32s-18-26-9-32c-6-7-3-19 9-19Z" /><path stroke="#1c110a" strokeWidth="4" d="M0-34v64" /><path stroke="#d9b45c" strokeWidth="2" d="M24-32v86" /></g>
      </g>
      {/* Fireplace */}
      <g data-depth="9">
      <circle className="fire-glow" cx="712" cy="236" r="190" fill="url(#ss-fire)" />
      <path fill="#4a2d1a" d="M606 116h212v16H606ZM618 132h188v152H618Z" /><path fill="#0f0a07" d="M650 284v-92q62-46 124 0v92Z" />
      <path stroke="#d9b45c" strokeWidth="2" fill="none" d="M642 284v-96q70-52 140 0v96" />
      <g className="fire"><path fill="#d8501e" d="M676 280c-10-28 14-34 12-60 18 12 14 26 24 32 2-16 12-20 10-36 22 20 30 42 22 64Z" /><path fill="#ffc04d" d="M692 280c-6-18 10-22 10-38 12 10 10 18 16 22 4-6 6-8 6-16 10 12 12 22 6 32Z" /></g>
      <path stroke="#5a3218" strokeWidth="9" strokeLinecap="round" d="M672 280h80" />
      </g>
      {/* Clock, candle and letters on the mantel */}
      <g data-depth="11">
      <path fill="#5a3218" d="M690 116V86q22-26 44 0v30Z" /><circle cx="712" cy="92" r="13" fill="#f4e3b4" /><path stroke="#2a1a0c" strokeWidth="2" d="M712 92v-9M712 92l6 4" />
      <path fill="#f1e6cd" d="M632 116V94h8v22ZM770 116l4-20 26 5-3 15Z" /><path className="fire" fill="#ffc04d" d="M636 78c6 8 5 14 0 14s-6-6 0-14Z" />
      </g>
      {/* Wing chair, seen from behind */}
      <g data-depth="22">
      <path fill="#5b1a1a" d="M548 300v-62c-14-4-16-24-2-28v-40c0-26 66-26 66 0v40c14 4 12 24-2 28v62Z" /><path fill="none" stroke="#8d3a30" strokeWidth="3" d="M556 296v-122c4-16 42-16 46 0v122" />
      <path fill="#1c110a" d="M552 300h8v14h-8ZM598 300h8v14h-8Z" />
      </g>
    </svg>
  )
}
