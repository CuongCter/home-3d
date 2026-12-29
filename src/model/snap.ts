import type { Id, Plan, Vec } from './types'
import { add, cross, dist, dot, mul, roundTo, roundVec, sub, unit } from './vec'

export interface Snap {
  p: Vec
  /** Con trỏ đã bắt vào đâu: một góc tường, thân tường, hay chỉ là lưới. */
  on: 'point' | 'wall' | 'grid'
  /** Đường gióng tới các điểm đang thẳng hàng. */
  guides: [Vec, Vec][]
}

export interface SnapOptions {
  /** Bán kính bắt dính, mm. */
  tol: number
  grid: number
  /** Điểm bắt đầu của đoạn tường đang vẽ. */
  from?: Vec
  /** Chỉ cho phép ngang hoặc dọc. */
  ortho?: boolean
  /** Tắt bắt dính. */
  off?: boolean
  ignore?: Set<Id>
  /** Góc tường của tầng dưới, để tường tầng trên xây chồng đúng lên. */
  below?: Vec[]
}

const ANGLE_TOL = (7 * Math.PI) / 180

function lockedDirection(from: Vec, raw: Vec, ortho: boolean): Vec | null {
  const v = sub(raw, from)
  if (v.x === 0 && v.y === 0) return null
  const step = ortho ? Math.PI / 2 : Math.PI / 4
  const angle = Math.atan2(v.y, v.x)
  const near = Math.round(angle / step) * step
  if (!ortho && Math.abs(angle - near) > ANGLE_TOL) return null
  const clean = (n: number) => (Math.abs(n) < 1e-9 ? 0 : n)
  return { x: clean(Math.cos(near)), y: clean(Math.sin(near)) }
}

export function snapPoint(plan: Plan, raw: Vec, opt: SnapOptions): Snap {
  if (opt.off) return { p: roundVec(raw), on: 'grid', guides: [] }
  const others = Object.entries(plan.points)
    .filter(([id]) => !opt.ignore?.has(id))
    .map(([, p]) => p)
    .concat(opt.below ?? [])

  if (!opt.ortho) {
    let best: Vec | null = null
    for (const p of others)
      if (dist(p, raw) < (best ? dist(best, raw) : opt.tol)) best = p
    if (best) return { p: best, on: 'point', guides: [] }
  }

  const dir = opt.from ? lockedDirection(opt.from, raw, !!opt.ortho) : null
  const walls = plan.walls.filter((w) => !opt.ignore?.has(w.a) && !opt.ignore?.has(w.b))

  if (opt.from && dir) {
    const from = opt.from
    const reach = Math.max(0, dot(sub(raw, from), dir))
    const at = (t: number) => add(from, mul(dir, t))

    let hit: number | null = null
    for (const w of walls) {
      const a = plan.points[w.a]
      const s = sub(plan.points[w.b], a)
      const k = cross(dir, s)
      if (Math.abs(k) < 1e-6) continue
      const t = cross(sub(a, from), s) / k
      const u = cross(sub(a, from), dir) / k
      if (t < 1 || u < 0 || u > 1 || Math.abs(t - reach) > opt.tol) continue
      if (hit === null || Math.abs(t - reach) < Math.abs(hit - reach)) hit = t
    }
    if (hit !== null) return { p: roundVec(at(hit)), on: 'wall', guides: [] }

    // Gióng theo phương vuông góc với các góc tường khác.
    let aligned: { t: number; q: Vec } | null = null
    if (dir.x === 0 || dir.y === 0)
      for (const q of others) {
        const t = dot(sub(q, from), dir)
        if (t > 1 && Math.abs(t - reach) < (aligned ? Math.abs(aligned.t - reach) : opt.tol * 0.7))
          aligned = { t, q }
      }
    if (aligned) {
      const p = roundVec(at(aligned.t))
      return { p, on: 'grid', guides: [[aligned.q, p]] }
    }
    return { p: roundVec(at(roundTo(reach, opt.grid))), on: 'grid', guides: [] }
  }

  let onWall: { p: Vec; d: number } | null = null
  for (const w of walls) {
    const a = plan.points[w.a]
    const b = plan.points[w.b]
    const along = unit(sub(b, a))
    const t = dot(sub(raw, a), along)
    const d = Math.abs(cross(along, sub(raw, a)))
    if (t < 0 || t > dist(a, b) || d > Math.max(opt.tol, w.thickness / 2) || (onWall && d >= onWall.d))
      continue
    onWall = { p: roundVec(add(a, mul(along, roundTo(t, opt.grid)))), d }
  }
  if (onWall) return { p: onWall.p, on: 'wall', guides: [] }

  const p = { x: roundTo(raw.x, opt.grid), y: roundTo(raw.y, opt.grid) }
  const guides: [Vec, Vec][] = []
  const near = (axis: 'x' | 'y') => {
    let best: Vec | null = null
    for (const q of others)
      if (Math.abs(q[axis] - raw[axis]) < (best ? Math.abs(best[axis] - raw[axis]) : opt.tol * 0.7))
        best = q
    return best
  }
  const gx = near('x')
  const gy = near('y')
  if (gx) p.x = gx.x
  if (gy) p.y = gy.y
  if (gx) guides.push([gx, p])
  if (gy) guides.push([gy, p])
  return { p, on: 'grid', guides }
}

/** Độ dịch của một tường theo pháp tuyến `n`, bắt vào các điểm thẳng hàng. */
export function snapShift(plan: Plan, moved: Set<Id>, origin: Vec, n: Vec, raw: number, opt: SnapOptions): number {
  if (opt.off) return Math.round(raw)
  let best: number | null = null
  const targets = Object.entries(plan.points).filter(([id]) => !moved.has(id)).map(([, q]) => q)
  for (const q of [...targets, ...(opt.below ?? [])]) {
    const d = dot(sub(q, origin), n)
    if (Math.abs(d - raw) < (best === null ? opt.tol * 0.7 : Math.abs(best - raw))) best = d
  }
  return best ?? roundTo(raw, opt.grid)
}
