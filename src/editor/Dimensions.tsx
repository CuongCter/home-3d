import { formatMm } from '../model/format'
import type { Plan, Vec } from '../model/types'
import { dist, lerp, unit, sub } from '../model/vec'
import type { View } from '../store'

export const toScreen = (p: Vec, v: View): Vec => ({ x: p.x * v.k + v.x, y: p.y * v.k + v.y })

/** Đường kích thước có gạch chéo hai đầu, chữ xoay theo đường và luôn đọc xuôi. */
export function DimLine({ from, to, text, strong }: { from: Vec; to: Vec; text: string; strong?: boolean }) {
  const length = dist(from, to)
  if (length < 1) return null
  const d = unit(sub(to, from))
  const mid = lerp(from, to, 0.5)
  let angle = (Math.atan2(d.y, d.x) * 180) / Math.PI
  if (angle > 89 || angle <= -91) angle -= 180
  const tick = (p: Vec) => `M${p.x - 4} ${p.y + 4}L${p.x + 4} ${p.y - 4}`
  return (
    <g className={strong ? 'dim strong' : 'dim'}>
      <path d={`M${from.x} ${from.y}L${to.x} ${to.y}${tick(from)}${tick(to)}`} />
      {length > text.length * 6.5 + 6 && (
        <text transform={`translate(${mid.x} ${mid.y}) rotate(${angle})`} y={-5}>
          {text}
        </text>
      )}
    </g>
  )
}

/** Khoảng cách từ tim tường ngoài tới hai dòng kích thước, chừa chỗ cho số đo của cửa đang chọn. */
const INNER = 52
const OUTER = 76

/** Chuỗi kích thước tim tường ở cạnh trên và cạnh trái, giống bản vẽ thi công. */
export function OuterDimensions({ plan, view }: { plan: Plan; view: View }) {
  const pts = Object.values(plan.points)
  if (pts.length < 2) return null
  const min = { x: Math.min(...pts.map((p) => p.x)), y: Math.min(...pts.map((p) => p.y)) }
  const origin = toScreen(min, view)

  const stations = (axis: 'x' | 'y') => {
    const other = axis === 'x' ? 'y' : 'x'
    const values = new Set<number>()
    for (const w of plan.walls) {
      const a = plan.points[w.a]
      const b = plan.points[w.b]
      if (Math.abs(a[axis] - b[axis]) <= 2 && Math.abs(a[other] - b[other]) > 2) values.add(a[axis])
    }
    const sorted = [...values].sort((p, q) => p - q)
    return sorted.filter((n, i) => i === 0 || n - sorted[i - 1] > 2)
  }

  const chain = (axis: 'x' | 'y') => {
    const s = stations(axis)
    if (s.length < 2) return null
    const at = (n: number, gap: number): Vec =>
      axis === 'x' ? { x: n * view.k + view.x, y: origin.y - gap } : { x: origin.x - gap, y: n * view.k + view.y }
    return (
      <g key={axis}>
        {s.length > 2 &&
          s.slice(1).map((n, i) => (
            <DimLine key={n} from={at(s[i], INNER)} to={at(n, INNER)} text={formatMm(n - s[i])} />
          ))}
        <DimLine from={at(s[0], s.length > 2 ? OUTER : INNER)} to={at(s.at(-1)!, s.length > 2 ? OUTER : INNER)} text={formatMm(s.at(-1)! - s[0])} />
      </g>
    )
  }
  return (
    <>
      {chain('x')}
      {chain('y')}
    </>
  )
}
