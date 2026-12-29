import type { Id, Plan, Vec, Wall } from './types'
import { add, cross, dist, dot, left, mul, sub, unit } from './vec'

/** Một bức tường nhìn từ một đầu mút của nó. */
export interface Spoke {
  wall: Wall
  to: Id
  dir: Vec
  angle: number
  half: number
}

/** Với mỗi điểm: các tường đi ra từ đó, xếp theo góc tăng dần. */
export type Adjacency = Map<Id, Spoke[]>

export function buildAdjacency(points: Record<Id, Vec>, walls: Wall[]): Adjacency {
  const adj: Adjacency = new Map()
  const push = (from: Id, to: Id, wall: Wall) => {
    const dir = unit(sub(points[to], points[from]))
    const spoke = { wall, to, dir, angle: Math.atan2(dir.y, dir.x), half: wall.thickness / 2 }
    const list = adj.get(from)
    if (list) list.push(spoke)
    else adj.set(from, [spoke])
  }
  for (const w of walls) {
    push(w.a, w.b, w)
    push(w.b, w.a, w)
  }
  for (const list of adj.values()) list.sort((p, q) => p.angle - q.angle)
  return adj
}

/** Góc nối quá nhọn thì vát thay vì kéo mũi nhọn ra vô tận. */
const MITER_LIMIT = 6

/**
 * Góc giữa tường thứ `i` tại nút `n` và tường đứng ngay sau nó theo góc.
 * Trả về [mép trái của tường i, mép phải của tường kế]; thường hai điểm trùng nhau.
 */
export function cornerAfter(n: Vec, spokes: Spoke[], i: number): [Vec, Vec] {
  const e = spokes[i]
  const next = spokes[(i + 1) % spokes.length]
  const l = add(n, mul(left(e.dir), e.half))
  const r = sub(n, mul(left(next.dir), next.half))
  const c = cross(e.dir, next.dir)
  if (Math.abs(c) < 0.05) {
    if (!isStep(e, next)) return [l, r]
    // Tường dày nối thẳng với tường mỏng: tường dày chạy tiếp qua hết bề dày của
    // tường ngang tại nút, nếu không góc nhà sẽ khuyết một mẩu.
    const reach = Math.max(
      0,
      ...spokes.filter((s) => s !== e && s !== next).map((s) => s.half * Math.abs(cross(s.dir, e.dir))),
    )
    const shift = mul(e.half < next.half ? e.dir : next.dir, reach)
    return [add(l, shift), add(r, shift)]
  }
  const p = add(l, mul(e.dir, cross(sub(r, l), next.dir) / c))
  if (dist(p, n) > MITER_LIMIT * Math.max(e.half, next.half)) return [l, r]
  return [p, p]
}

/** Hai tường thẳng hàng nhưng khác độ dày. */
const isStep = (e: Spoke, f: Spoke) =>
  e.half !== f.half && dot(e.dir, f.dir) < 0 && Math.abs(cross(e.dir, f.dir)) < 0.05

/**
 * Đường đi từ nút tới hai góc của một đầu tường. Khi hai tường kề nhau không chung
 * góc, tường dày hơn nhận thêm góc của tường kia để lấp kín khe giữa chúng.
 */
function endCorners(n: Vec, spokes: Spoke[], wall: Wall): { l: Vec[]; r: Vec[] } {
  const count = spokes.length
  const i = spokes.findIndex((s) => s.wall.id === wall.id)
  const h = (i - 1 + count) % count
  const fills = (first: Spoke, second: Spoke, p: Vec, q: Vec) =>
    count > 1 && dist(p, q) > 0.5 && (isStep(first, second) || cross(first.dir, second.dir) < 0)

  const me = spokes[i]
  const next = spokes[(i + 1) % count]
  const prev = spokes[h]
  const [l, nextRight] = cornerAfter(n, spokes, i)
  const [prevLeft, r] = cornerAfter(n, spokes, h)
  return {
    l: fills(me, next, l, nextRight) && me.half >= next.half ? [nextRight, l] : [l],
    r: fills(prev, me, prevLeft, r) && me.half > prev.half ? [prevLeft, r] : [r],
  }
}

export interface WallShape {
  wall: Wall
  a: Vec
  b: Vec
  dir: Vec
  length: number
  /** Đường bao bức tường sau khi nối góc với các tường lân cận. */
  outline: Vec[]
  /** Đoạn dọc theo tim tường không bị tường khác chiếm chỗ. */
  clear: [number, number]
}

export function buildWallShapes(plan: Plan): Map<Id, WallShape> {
  const adj = buildAdjacency(plan.points, plan.walls)
  const shapes = new Map<Id, WallShape>()
  for (const wall of plan.walls) {
    const a = plan.points[wall.a]
    const b = plan.points[wall.b]
    const dir = unit(sub(b, a))
    const length = dist(a, b)
    const ea = endCorners(a, adj.get(wall.a)!, wall)
    const eb = endCorners(b, adj.get(wall.b)!, wall)
    const intrude = (path: Vec[], o: Vec, d: Vec) => dot(sub(path.at(-1)!, o), d)
    const back = mul(dir, -1)
    shapes.set(wall.id, {
      wall,
      a,
      b,
      dir,
      length,
      outline: [a, ...ea.l, ...eb.r.toReversed(), b, ...eb.l, ...ea.r.toReversed()],
      clear: [
        Math.max(0, intrude(ea.l, a, dir), intrude(ea.r, a, dir)),
        length - Math.max(0, intrude(eb.l, b, back), intrude(eb.r, b, back)),
      ],
    })
  }
  return shapes
}
