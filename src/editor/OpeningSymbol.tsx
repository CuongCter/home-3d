import type { Opening } from '../model/types'
import type { WallShape } from '../model/walls'

/** Ký hiệu cửa theo quy ước bản vẽ kiến trúc, vẽ trong hệ tọa độ của bức tường. */
export function OpeningSymbol({ o, shape, state }: { o: Opening; shape: WallShape; state: string }) {
  const { a, dir } = shape
  const t = shape.wall.thickness
  const x0 = o.offset - o.width / 2
  const x1 = o.offset + o.width / 2
  const w = o.width

  const leaf = (hinge: number, tip: number, key: string) => {
    const r = Math.abs(tip - hinge)
    const y = (o.side * t) / 2
    const open = y + o.side * r
    const sweep = tip > hinge === o.side > 0 ? 0 : 1
    return (
      <g key={key}>
        <path className="swing" d={`M${hinge} ${open}A${r} ${r} 0 0 ${sweep} ${tip} ${y}`} />
        <path className="leaf" d={`M${hinge} ${y}V${open}`} />
      </g>
    )
  }

  let symbol: React.ReactNode
  if (o.kind === 'window') {
    symbol = <path className="glass" d={`M${x0} ${-t / 6}H${x1}M${x0} ${t / 6}H${x1}`} />
  } else if (o.style === 'single') {
    symbol = o.hinge === 'a' ? leaf(x0, x1, 's') : leaf(x1, x0, 's')
  } else if (o.style === 'double') {
    symbol = [leaf(x0, o.offset, 'l'), leaf(x1, o.offset, 'r')]
  } else if (o.style === 'sliding') {
    const half = w * 0.54
    symbol = (
      <path className="leaf" d={`M${x0} ${-t / 7}H${x0 + half}M${x1 - half} ${t / 7}H${x1}`} />
    )
  } else {
    symbol = <path className="threshold" d={`M${x0} ${-t / 2}H${x1}M${x0} ${t / 2}H${x1}`} />
  }

  return (
    <g className={`opening ${state}`} transform={`matrix(${dir.x} ${dir.y} ${-dir.y} ${dir.x} ${a.x} ${a.y})`}>
      <rect className="gap" x={x0} y={-t / 2 - 4} width={w} height={t + 8} />
      {o.style !== 'open' && <path className="jamb" d={`M${x0} ${-t / 2}V${t / 2}M${x1} ${-t / 2}V${t / 2}`} />}
      {o.kind === 'window' && <path className="jamb" d={`M${x0} ${-t / 2}H${x1}M${x0} ${t / 2}H${x1}`} />}
      {symbol}
    </g>
  )
}
