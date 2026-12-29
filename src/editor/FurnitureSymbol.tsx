import { memo } from 'react'
import { catalogItem, partsOf, slotColor } from '../model/catalog'
import { stairVoids } from '../model/furniture'
import { stairLayout } from '../model/stairs'
import type { Furniture, Plan } from '../model/types'

/** Hình nhìn từ trên xuống, vẽ từ chính các khối của mô hình 3D, khối thấp vẽ trước. */
export const FurnitureTop = memo(function FurnitureTop({ type, w, d, h, color, flip }: Pick<Furniture, 'type' | 'w' | 'd' | 'h' | 'color' | 'flip'>) {
  // Bản thang dốc nằm dưới các bậc nên nhìn từ trên không thấy.
  const parts = partsOf({ type, w, d, h, flip }).filter((p) => !p.slope || p.slot === 'metal').sort((a, b) => a.z + a.h - (b.z + b.h))
  return (
    <>
      {parts.map((p, i) => {
        const fill = { fill: slotColor(p.slot, color), fillOpacity: p.slot === 'glass' ? 0.45 : 1 }
        if (p.shape === 'ball' || (p.shape === 'cyl' && !p.lying))
          return <ellipse key={i} cx={p.x} cy={p.y} rx={p.w / 2} ry={p.d / 2} {...fill} />
        const r = p.shape === 'soft' ? Math.min(55, p.w / 3, p.d / 3) : 0
        return <rect key={i} x={p.x - p.w / 2} y={p.y - p.d / 2} width={p.w} height={p.d} rx={r} {...fill} />
      })}
    </>
  )
})

export function FurnitureSymbol({ f, state }: { f: Furniture; state: string }) {
  // Đồ treo cao vẽ nét đứt, theo quy ước bản vẽ.
  const hanging = f.z >= 1200
  return (
    <g className={`furniture ${state} ${hanging ? 'hanging' : ''}`} transform={`translate(${f.x} ${f.y}) rotate(${f.angle})`}>
      <FurnitureTop type={f.type} w={f.w} d={f.d} h={f.h} color={f.color} flip={f.flip} />
      <StairArrow f={f} />
      <rect className="bounds" x={-f.w / 2} y={-f.d / 2} width={f.w} height={f.d} />
    </g>
  )
}

/** Mũi tên chỉ chiều đi lên, theo quy ước bản vẽ cầu thang. */
function StairArrow({ f }: { f: Furniture }) {
  const kind = catalogItem(f.type).stairs
  if (!kind) return null
  const path = stairLayout(kind, f.w, f.d, f.h).path.map((p) => (f.flip ? { x: -p.x, y: p.y } : p))
  const [from, to] = [path.at(-2)!, path.at(-1)!]
  const l = Math.hypot(to.x - from.x, to.y - from.y)
  const u = { x: (to.x - from.x) / l, y: (to.y - from.y) / l }
  // Đầu mũi tên lùi vào một chút để không chạm mép lỗ thang.
  const tip = { x: to.x - u.x * 120, y: to.y - u.y * 120 }
  const barb = (side: number) => `${tip.x - u.x * 190 - u.y * 100 * side} ${tip.y - u.y * 190 + u.x * 100 * side}`
  return (
    <g className="stair-arrow">
      <circle cx={path[0].x} cy={path[0].y} r={55} />
      <path d={`M${path.slice(0, -1).map((p) => `${p.x} ${p.y}`).join('L')}L${tip.x} ${tip.y}M${barb(1)}L${tip.x} ${tip.y}L${barb(-1)}`} />
    </g>
  )
}

/** Lỗ cầu thang nhìn từ tầng trên xuống: thang của tầng dưới hiện mờ, viền nét đứt. */
export function StairVoids({ below }: { below: Plan | undefined }) {
  if (!below) return null
  return (
    <g className="voids">
      {below.furniture.filter((f) => catalogItem(f.type).stairs).map((f) => (
        <g key={f.id} className="furniture" transform={`translate(${f.x} ${f.y}) rotate(${f.angle})`}>
          <FurnitureTop type={f.type} w={f.w} d={f.d} h={f.h} color={f.color} flip={f.flip} />
        </g>
      ))}
      {stairVoids(below).map((ring, i) => (
        <path key={i} className="void" d={`M${ring.map((p) => `${p.x} ${p.y}`).join('L')}Z`} />
      ))}
    </g>
  )
}
