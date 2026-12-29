import { furnitureContains } from '../model/furniture'
import { roomContains, type RoomShape } from '../model/rooms'
import type { Furniture, Vec } from '../model/types'
import { dist, pointInPolygon } from '../model/vec'

const GRID = 9

/** Chỗ đặt nhãn rộng `w` × cao `h` mm trong phòng sao cho ít đè lên đồ đạc nhất. */
export function labelSpot(room: RoomShape, furniture: Furniture[], w: number, h: number, holes: Vec[][] = []): Vec {
  const cost = (c: Vec) => {
    let hits = 0
    for (const i of [-0.5, -0.17, 0.17, 0.5])
      for (const j of [-0.5, 0, 0.5]) {
        const p = { x: c.x + i * w, y: c.y + j * h }
        if (!roomContains(room, p)) hits += 3
        else if (furniture.some((f) => furnitureContains(f, p)) || holes.some((ring) => pointInPolygon(p, ring))) hits += 1
      }
    return hits
  }
  let best = room.center
  let bestCost = cost(best)
  if (bestCost === 0) return best

  const xs = room.outline.map((p) => p.x)
  const ys = room.outline.map((p) => p.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  for (let i = 1; i < GRID; i++)
    for (let j = 1; j < GRID; j++) {
      const c = { x: x0 + ((x1 - x0) * i) / GRID, y: y0 + ((y1 - y0) * j) / GRID }
      const now = cost(c)
      if (now < bestCost || (now === bestCost && dist(c, room.center) < dist(best, room.center))) {
        best = c
        bestCost = now
      }
    }
  return best
}
