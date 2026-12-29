/** Kim chỉ hướng bắc ở góc bản vẽ. */
export function NorthArrow({ north }: { north: number }) {
  return (
    <svg className="north" viewBox="-30 -30 60 60" role="img" aria-label={`Hướng bắc lệch ${Math.round(north)}° so với cạnh trên bản vẽ`}>
      <NorthNeedle north={north} />
    </svg>
  )
}

export function NorthNeedle({ north }: { north: number }) {
  return (
    <g transform={`rotate(${north})`}>
      <path d="M0 -15L7 14L0 9Z" fill="#20303a" />
      <path d="M0 -15L-7 14L0 9Z" fill="#fff" stroke="#20303a" strokeWidth={1} strokeLinejoin="round" />
      <text y={-22} transform={`rotate(${-north} 0 -22)`} dy={4} textAnchor="middle" fontSize={12} fontWeight={700} fill="#20303a">B</text>
    </g>
  )
}
