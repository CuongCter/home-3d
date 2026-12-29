import { derive } from '../model/plan'
import type { Plan, RoomLabel, Vec } from '../model/types'
import { FurnitureSymbol, StairVoids } from './FurnitureSymbol'
import { OpeningSymbol } from './OpeningSymbol'

export const ringPath = (ring: Vec[]) => `M${ring.map((p) => `${p.x} ${p.y}`).join('L')}Z`

/** Mặt bằng tĩnh theo mm, dùng cho bản in và hình thu nhỏ của mẫu nhà. */
export function PlanShapes({ plan, below, fill, furniture = true }: {
  plan: Plan
  /** Tầng dưới, để vẽ lỗ cầu thang. */
  below?: Plan
  fill: (label: RoomLabel) => string
  furniture?: boolean
}) {
  const { shapes, rooms } = derive(plan)
  return (
    <>
      {rooms.map((r) => (
        <path key={r.label.id} className="room" d={[r.outline, ...r.holes].map(ringPath).join('')} fillRule="evenodd" fill={fill(r.label)} />
      ))}
      <StairVoids below={below} />
      {[...shapes.values()].map((s) => (
        <path key={s.wall.id} className="wall" d={ringPath(s.outline)} />
      ))}
      {plan.openings.map((o) => (
        <OpeningSymbol key={o.id} o={o} shape={shapes.get(o.wallId)!} state="" />
      ))}
      {furniture &&
        plan.furniture.toSorted((a, b) => a.z + a.h - (b.z + b.h)).map((f) => <FurnitureSymbol key={f.id} f={f} state="" />)}
    </>
  )
}

/** Hộp bao mặt bằng, tính cả bề dày tường. */
export function planBounds(plan: Plan) {
  const pts = [...derive(plan).shapes.values()].flatMap((s) => s.outline)
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}
