import { roomContains, type Room, type RoomShape } from './rooms'
import type { Opening, Vec } from './types'
import { add, dot, left, lerp, mul, sub } from './vec'
import type { WallShape } from './walls'

/** Khối lăng trụ đứng: đa giác trên mặt bằng, kéo từ cao độ z0 tới z1 (mm). */
export interface Prism {
  poly: Vec[]
  z0: number
  z1: number
}

/** Phần đa giác nằm giữa hai mốc t0 và t1 dọc theo tường. */
function sliceAlong(shape: WallShape, t0: number, t1: number): Vec[] {
  const station = (p: Vec) => dot(sub(p, shape.a), shape.dir)
  const keep = (poly: Vec[], inside: (t: number) => number) => {
    const out: Vec[] = []
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length]
      const dp = inside(station(p))
      const dq = inside(station(q))
      if (dp >= 0) out.push(p)
      if (dp * dq < 0) out.push(lerp(p, q, dp / (dp - dq)))
    })
    return out
  }
  let poly = shape.outline
  if (t0 > -Infinity) poly = keep(poly, (t) => t - t0)
  if (t1 < Infinity) poly = keep(poly, (t) => t1 - t)
  return poly
}

/**
 * Chia tường thành các khối đặc quanh lỗ cửa: mảng tường hai bên, phần dưới bậu
 * cửa và lanh tô phía trên. `cut` là cao độ cắt ngang, mặc định giữ đủ chiều cao.
 */
export function wallPrisms(shape: WallShape, openings: Opening[], cut = Infinity): Prism[] {
  const top = Math.min(shape.wall.height, cut)
  const prisms: Prism[] = []
  const push = (t0: number, t1: number, z0: number, z1: number) => {
    if (t1 - t0 < 0.5 || z1 - z0 < 0.5) return
    const poly = sliceAlong(shape, t0, t1)
    if (poly.length >= 3) prisms.push({ poly, z0, z1 })
  }
  let at = -Infinity
  for (const o of openings.toSorted((p, q) => p.offset - q.offset)) {
    const t0 = Math.max(at, o.offset - o.width / 2)
    const t1 = o.offset + o.width / 2
    if (t1 <= t0) continue
    push(at, t0, 0, top)
    push(t0, t1, 0, Math.min(o.sill, top))
    push(t0, t1, o.sill + o.height, top)
    at = t1
  }
  push(at, Infinity, 0, top)
  return prisms
}

/** Phòng nằm ở bên trái và bên phải của tường; null là phía ngoài nhà. */
export function sideRooms<R extends RoomShape>(shape: WallShape, rooms: R[]): { left: R | null; right: R | null } {
  const mid = add(shape.a, mul(shape.dir, (shape.clear[0] + shape.clear[1]) / 2))
  const n = left(shape.dir)
  const beside = (side: number) => {
    const p = add(mid, mul(n, side * (shape.wall.thickness / 2 + 30)))
    return rooms.find((r) => roomContains(r, p)) ?? null
  }
  return { left: beside(1), right: beside(-1) }
}

/** Mặt tường quay ra trời: phía ngoài nhà, hoặc sân, hiên, ban công. */
export const isOutdoors = (room: Room | null) => !room || room.label.kind === 'balcony'

/** Hướng quay ra ngoài nhà; null nếu cả hai bên đều là phòng hoặc đều là bên ngoài. */
export function outwardNormal(shape: WallShape, rooms: RoomShape[]): Vec | null {
  const { left: l, right: r } = sideRooms(shape, rooms)
  if (!l === !r) return null
  return l ? mul(left(shape.dir), -1) : left(shape.dir)
}
