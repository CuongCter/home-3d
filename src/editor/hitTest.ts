import { furnitureContains } from '../model/furniture'
import { derive } from '../model/plan'
import { roomContains } from '../model/rooms'
import type { Id, Plan, Vec } from '../model/types'
import { cross, dist, dot, distToSegment, sub } from '../model/vec'
import type { Selection } from '../store'

/** Đồ cao hơn che đồ thấp hơn, nên bấm vào bàn đặt trên thảm thì chọn bàn. */
export const furnitureAt = (plan: Plan, p: Vec): Id | undefined =>
  plan.furniture.filter((f) => furnitureContains(f, p)).sort((a, b) => b.z + b.h - (a.z + a.h))[0]?.id

/** Đối tượng nằm dưới con trỏ, ưu tiên vật nhỏ và khó bấm trước. */
export function hitTest(plan: Plan, p: Vec, k: number): Selection {
  const { shapes, rooms } = derive(plan)
  for (const [id, q] of Object.entries(plan.points)) if (dist(p, q) * k < 8) return { type: 'point', id }

  const slack = 4 / k
  for (const o of plan.openings) {
    const s = shapes.get(o.wallId)!
    const v = sub(p, s.a)
    if (
      Math.abs(dot(v, s.dir) - o.offset) <= o.width / 2 &&
      Math.abs(cross(s.dir, v)) <= s.wall.thickness / 2 + slack
    )
      return { type: 'opening', id: o.id }
  }
  const item = furnitureAt(plan, p)
  if (item) return { type: 'furniture', id: item }

  for (const s of shapes.values())
    if (distToSegment(p, s.a, s.b) <= s.wall.thickness / 2 + slack) return { type: 'wall', id: s.wall.id }

  const room = rooms.find((r) => roomContains(r, p))
  return room ? { type: 'room', id: room.label.id } : null
}
