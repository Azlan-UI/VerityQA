/** The detective in profile. The outline catches the light from the right. */
export function Detective({ className = '' }: { className?: string }) {
  return (
    <svg className={`detective ${className}`} viewBox="0 0 320 380" aria-hidden="true">
      <g className="detective__smoke">
        <path d="M268 196c-10-16 12-24 3-42s10-26 2-44" />
        <path d="M274 196c8-14-8-26 4-40s-4-30 8-42" />
      </g>
      <path
        className="detective__body"
        d="M0 380c4-52 14-84 44-102 22-13 44-20 56-32l-2-34c-1-8 4-14 11-16-9-16-13-34-12-58l-3-14c-14 0-30 2-44-2-6-2-6-8-1-12 14-10 30-14 44-20 6-34 30-54 60-56 0-6 6-9 11-6 5-3 11 0 10 6 24 6 40 24 45 52 14 5 28 13 38 25 4 5 1 10-5 10-15 0-29-4-43-4l1 12c1 5 2 8 1 12 9 9 16 21 21 33 2 5-2 8-8 9 1 4 3 7 5 9 2 3 0 5-3 6 3 3 2 6-1 8 1 7 0 15-5 20-7 8-22 8-35 6-3 9-3 18-1 26l12 8c18 10 50 22 70 42 22 22 34 52 38 92Z"
      />
      <path className="detective__edge" d="M210 108c1 5 2 8 1 12 9 9 16 21 21 33 2 5-2 8-8 9 1 4 3 7 5 9 2 3 0 5-3 6 3 3 2 6-1 8 1 7 0 15-5 20-7 8-22 8-35 6" />
      <path className="detective__hat" d="M95 110c32-9 78-10 113-3M150 38c-8 20-10 44-8 66M171 38c10 18 16 42 17 65M118 62c26-8 60-8 82 2" />
      <path className="detective__hat" d="M52 304c40-8 72-26 92-52 12 30 40 56 84 70M100 246c12 18 26 30 44 40M182 246c-6 16-18 30-38 40v94" />
      <path className="detective__pipe" d="M224 186c14 3 20 10 25 20 5 11 12 18 22 18 12 0 18-11 18-27h-27c1 9 0 13-3 14-5 1-7-6-11-13-5-9-12-16-23-17Z" />
      <path className="detective__ember" d="M263 197h25" />
    </svg>
  )
}
