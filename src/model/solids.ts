import { roomContains, type Room, type RoomShape } from './rooms'
import type { Id, Opening, Plan, Vec } from './types'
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

const NO_FILL: Map<Id, Prism[]> = new Map()
const fills = new WeakMap<Map<Id, WallShape>, Map<Id, Prism[]>>()

/**
 * Lan can hay gờ thềm nối vào giữa tường cao thì chiếm một mẩu của tường đó, nhưng chỉ
 * tới chiều cao của nó. Phần bên trên phải trả lại cho tường cao, nếu không mặt nhà bị khuyết.
 */
export function junctionFills(plan: Plan, shapes: Map<Id, WallShape>): Map<Id, Prism[]> {
  const tallest = plan.walls.reduce((h, w) => Math.max(h, w.height), 0)
  if (plan.walls.every((w) => w.height === tallest)) return NO_FILL
  const known = fills.get(shapes)
  if (known) return known
  const out = new Map<Id, Prism[]>()
  for (const low of shapes.values()) {
    const { a, b, height } = low.wall
    for (const [node, poly] of [
      [a, low.clear[0] > 1 && sliceAlong(low, -Infinity, low.clear[0])],
      [b, low.clear[1] < low.length - 1 && sliceAlong(low, low.clear[1], Infinity)],
    ] as const) {
      if (!poly || poly.length < 3) continue
      // Giao cho tường vuông góc để mẩu này mang đúng màu sơn mặt ngoài.
      const [tall] = plan.walls
        .filter((w) => w.height > height && (w.a === node || w.b === node))
        .map((w) => shapes.get(w.id)!)
        .sort((p, q) => Math.abs(dot(p.dir, low.dir)) - Math.abs(dot(q.dir, low.dir)))
      if (tall) out.set(tall.wall.id, [...(out.get(tall.wall.id) ?? []), { poly, z0: height, z1: tall.wall.height }])
    }
  }
  fills.set(shapes, out)
  return out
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

/** Hướng quay ra ngoài nhà, hoặc ra sân; null nếu hai bên đều là trong nhà hay đều là ngoài trời. */
export function outwardNormal(shape: WallShape, rooms: Room[]): Vec | null {
  const { left: l, right: r } = sideRooms(shape, rooms)
  const [openLeft, openRight] = isOutdoors(l) === isOutdoors(r) ? [!l, !r] : [isOutdoors(l), isOutdoors(r)]
  if (openLeft === openRight) return null
  return openLeft ? left(shape.dir) : mul(left(shape.dir), -1)
}
