import { catalogItem, footprintOf, type Rect } from './catalog'
import { derive } from './plan'
import { stairVoid } from './stairs'
import { newId, type Furniture, type Id, type Plan, type Vec } from './types'
import { add, clamp, cross, dot, left, mul, roundTo, sub, unit } from './vec'
import type { WallShape } from './walls'

const rad = (deg: number) => (deg * Math.PI) / 180
export const normalizeAngle = (deg: number) => ((Math.round(deg * 10) / 10) % 360 + 360) % 360

/** Hai trục của món đồ trên mặt bằng: sang phải và ra phía trước. */
export function axes(angle: number): { right: Vec; front: Vec } {
  const c = Math.cos(rad(angle))
  const s = Math.sin(rad(angle))
  return { right: { x: c, y: s }, front: { x: -s, y: c } }
}

export function createFurniture(type: string, at: Vec, angle = 0): Furniture {
  const c = catalogItem(type)
  return { id: newId(), type, x: at.x, y: at.y, angle, w: c.w, d: c.d, h: c.h, z: c.z ?? 0, color: c.color }
}

function rectCorners(f: Furniture, r: Rect): Vec[] {
  const { right, front } = axes(f.angle)
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) =>
    add(f, add(mul(right, r.x + (i * r.w) / 2), mul(front, r.y + (j * r.d) / 2))),
  )
}

/** Bốn góc hình chữ nhật bao quanh món đồ. */
export const corners = (f: Furniture) => rectCorners(f, { x: 0, y: 0, w: f.w, d: f.d })

export const footprint = (f: Furniture): Vec[][] => footprintOf(f).map((r) => rectCorners(f, r))

export const isStairs = (f: Furniture) => !!catalogItem(f.type).stairs

const voids = new WeakMap<Furniture[], Vec[][]>()
const NO_VOIDS: Vec[][] = []

/** Lỗ mà cầu thang của tầng này khoét vào sàn tầng ngay trên. */
export function stairVoids(plan: Plan | undefined): Vec[][] {
  if (!plan) return NO_VOIDS
  let known = voids.get(plan.furniture)
  if (!known) {
    known = plan.furniture.filter(isStairs).flatMap((f) =>
      stairVoid(catalogItem(f.type).stairs!, f.w, f.d, f.h).map((r) => rectCorners(f, f.flip ? { ...r, x: -r.x } : r)),
    )
    if (!known.length) known = NO_VOIDS
    voids.set(plan.furniture, known)
  }
  return known
}

export function furnitureContains(f: Furniture, p: Vec): boolean {
  const { right, front } = axes(f.angle)
  const v = sub(p, f)
  const x = dot(v, right)
  const y = dot(v, front)
  return footprintOf(f).some((r) => Math.abs(x - r.x) <= r.w / 2 && Math.abs(y - r.y) <= r.d / 2)
}

/** Hai đa giác lồi lấn vào nhau quá `slack` mm (định lý trục phân tách). */
export function convexOverlap(a: Vec[], b: Vec[], slack: number): boolean {
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const n = left(unit(sub(poly[(i + 1) % poly.length], poly[i])))
      const range = (q: Vec[]) => {
        const t = q.map((p) => dot(p, n))
        return [Math.min(...t), Math.max(...t)]
      }
      const [a0, a1] = range(a)
      const [b0, b1] = range(b)
      if (Math.min(a1, b1) - Math.max(a0, b0) <= slack) return false
    }
  return true
}

/* ---------- Bắt dính ---------- */

export interface FurnitureSnapOptions {
  /** Bán kính bắt dính, mm. */
  tol: number
  grid: number
  off?: boolean
  /** Giữ nguyên góc xoay, chỉ đẩy ra khỏi tường. */
  keepAngle?: boolean
}

interface Face {
  shape: WallShape
  /** Hướng từ mặt tường ra phía món đồ. */
  n: Vec
  /** Khoảng cách từ mặt tường tới tâm món đồ. */
  gap: number
}

/** Các mặt tường đứng đối diện điểm `p`, gần nhất đứng trước. */
function facesNear(shapes: Iterable<WallShape>, p: Vec, limit: number): Face[] {
  const faces: Face[] = []
  for (const shape of shapes) {
    const v = sub(p, shape.a)
    const t = dot(v, shape.dir)
    if (t < 0 || t > shape.length) continue
    const s = cross(shape.dir, v)
    const side = s >= 0 ? 1 : -1
    const gap = Math.abs(s) - shape.wall.thickness / 2
    if (gap < limit) faces.push({ shape, n: mul(left(shape.dir), side), gap })
  }
  return faces.sort((a, b) => a.gap - b.gap)
}

/** Nửa bề rộng của món đồ đo theo hướng `n`. */
function reach(f: Furniture, n: Vec): number {
  const { right, front } = axes(f.angle)
  return (Math.abs(dot(right, n)) * f.w + Math.abs(dot(front, n)) * f.d) / 2
}

/**
 * Vị trí của món đồ khi tâm được đưa tới `at`: áp lưng vào tường gần đó, không
 * xuyên tường, áp sát món đồ thẳng hàng bên cạnh, còn lại thì theo lưới.
 */
export function snapFurniture(plan: Plan, item: Furniture, at: Vec, opt: FurnitureSnapOptions): Furniture {
  let f: Furniture = { ...item, x: at.x, y: at.y }
  const done = () => ({ ...f, x: Math.round(f.x), y: Math.round(f.y) })
  if (opt.off) return done()

  const { hug, flat } = catalogItem(item.type)
  const shapes = derive(plan).shapes
  const locked: Vec[] = []

  if (!flat) {
    const biggest = Math.max(f.w, f.d) / 2
    const [nearest] = facesNear(shapes.values(), f, biggest + opt.tol)
    if (hug && !opt.keepAngle && nearest && nearest.gap < f.d / 2 + opt.tol * 1.5)
      f.angle = normalizeAngle((Math.atan2(-nearest.n.x, nearest.n.y) * 180) / Math.PI)

    // Lần lượt áp vào tối đa hai mặt tường không song song, tức là một góc phòng.
    for (let pass = 0; pass < 2; pass++) {
      const face = facesNear(shapes.values(), f, biggest + opt.tol).find(
        ({ n, gap }) => gap < reach(f, n) + opt.tol && locked.every((m) => Math.abs(dot(m, n)) < 0.2),
      )
      if (!face) break
      const shift = reach(f, face.n) - face.gap
      f = { ...f, ...add(f, mul(face.n, shift)) }
      locked.push(face.n)
    }
  }

  const { right, front } = axes(f.angle)
  for (const [axis, size, otherAxis, otherSize] of [
    [right, f.w, front, f.d],
    [front, f.d, right, f.w],
  ] as const) {
    if (locked.some((n) => Math.abs(dot(n, axis)) > 0.2)) continue
    const own = dot(f, axis)
    let best: number | null = null
    for (const o of plan.furniture) {
      if (o.id === f.id || flat || catalogItem(o.type).flat) continue
      const turn = normalizeAngle(o.angle - f.angle) % 90
      if (Math.min(turn, 90 - turn) > 0.5) continue
      if (o.z >= f.z + f.h || f.z >= o.z + o.h) continue
      if (Math.abs(dot(sub(o, f), otherAxis)) > otherSize / 2 + reach(o, otherAxis) - 20) continue
      const center = dot(o, axis)
      const apart = size / 2 + reach(o, axis)
      for (const c of [center - apart, center + apart])
        if (Math.abs(c - own) < (best === null ? opt.tol : Math.abs(best - own))) best = c
    }
    // Đồ xoay xiên không có phương nào trùng lưới, nên để tự do.
    if (best === null && f.angle % 90 === 0) best = roundTo(own, opt.grid)
    if (best !== null) f = { ...f, ...add(f, mul(axis, best - own)) }
  }
  return done()
}

/* ---------- Cảnh báo ---------- */

export type FurnitureIssue = 'overlap' | 'wall' | 'door' | 'void'

export const ISSUE_TEXT: Record<FurnitureIssue, string> = {
  overlap: 'Đang chồng lên món khác',
  wall: 'Đang lấn vào tường',
  door: 'Đang chắn cửa',
  void: 'Đang nằm trên lỗ cầu thang',
}

const SLACK = 10
/** Khoảng trống cần chừa hai bên cửa lùa và ô trống. */
const PASSAGE = 400

/** Vùng phải để trống trước mỗi cửa đi. */
function doorZones(plan: Plan): Vec[][] {
  const { shapes } = derive(plan)
  return plan.openings
    .filter((o) => o.kind === 'door')
    .map((o) => {
      const s = shapes.get(o.wallId)!
      const n = left(s.dir)
      const half = s.wall.thickness / 2
      const swings = o.style === 'single' || o.style === 'double'
      const leaf = o.style === 'double' ? o.width / 2 : o.width
      const [lo, hi] = swings
        ? o.side === 1 ? [-half, half + leaf] : [-half - leaf, half]
        : [-half - PASSAGE, half + PASSAGE]
      const at = (t: number, u: number) => add(s.a, add(mul(s.dir, t), mul(n, u)))
      const t0 = o.offset - o.width / 2
      const t1 = o.offset + o.width / 2
      return [at(t0, lo), at(t1, lo), at(t1, hi), at(t0, hi)]
    })
}

const cache = new WeakMap<Plan, { holes: Vec[][]; issues: Map<Id, FurnitureIssue> }>()

/** `holes` là các lỗ cầu thang trên sàn tầng này, lấy từ `stairVoids` của tầng dưới. */
export function furnitureIssues(plan: Plan, holes: Vec[][] = NO_VOIDS): Map<Id, FurnitureIssue> {
  const known = cache.get(plan)
  if (known?.holes === holes) return known.issues
  const issues = new Map<Id, FurnitureIssue>()
  const solid = plan.furniture
    .filter((f) => !catalogItem(f.type).flat)
    .map((f) => ({ f, c: catalogItem(f.type), polys: footprint(f) }))
  const hits = (a: Vec[][], b: Vec[][]) => a.some((p) => b.some((q) => convexOverlap(p, q, SLACK)))

  const zones = doorZones(plan)
  const walls = [...derive(plan).shapes.values()].filter((s) => s.length > 0).map((s) => {
    const n = mul(left(s.dir), s.wall.thickness / 2)
    return { height: s.wall.height, poly: [add(s.a, n), add(s.b, n), sub(s.b, n), sub(s.a, n)] }
  })

  for (const { f, polys } of solid) {
    if (f.z < 2000 && hits(polys, zones)) issues.set(f.id, 'door')
    if (walls.some((w) => f.z < w.height && hits(polys, [w.poly]))) issues.set(f.id, 'wall')
    if (f.z < 300 && !isStairs(f) && hits(polys, holes)) issues.set(f.id, 'void')
  }
  for (let i = 0; i < solid.length; i++)
    for (let j = i + 1; j < solid.length; j++) {
      const a = solid[i]
      const b = solid[j]
      if (a.f.z >= b.f.z + b.f.h || b.f.z >= a.f.z + a.f.h) continue
      if ((a.c.tucks && b.c.hasKneeRoom) || (b.c.tucks && a.c.hasKneeRoom)) continue
      if (!hits(a.polys, b.polys)) continue
      issues.set(a.f.id, 'overlap')
      issues.set(b.f.id, 'overlap')
    }
  cache.set(plan, { holes, issues })
  return issues
}

/* ---------- Thao tác ---------- */

export const addFurniture = (plan: Plan, f: Furniture): Plan => ({ ...plan, furniture: [...plan.furniture, f] })

export const deleteFurniture = (plan: Plan, id: Id): Plan => ({
  ...plan,
  furniture: plan.furniture.filter((f) => f.id !== id),
})

export const updateFurniture = (plan: Plan, id: Id, patch: Partial<Furniture>): Plan => ({
  ...plan,
  furniture: plan.furniture.map((f) => (f.id === id ? { ...f, ...patch } : f)),
})

/** Đổi kích thước mà lưng vẫn áp tường, vì phần lớn đồ được kê sát lưng. */
export function resizeFurniture(plan: Plan, id: Id, size: Partial<Pick<Furniture, 'w' | 'd' | 'h'>>): Plan {
  const f = plan.furniture.find((x) => x.id === id)
  if (!f) return plan
  const grow = catalogItem(f.type).hug && size.d ? (size.d - f.d) / 2 : 0
  const { x, y } = add(f, mul(axes(f.angle).front, grow))
  return updateFurniture(plan, id, { ...size, x: Math.round(x), y: Math.round(y) })
}

/** Bản sao đặt ngay bên phải món gốc. */
export function duplicateFurniture(f: Furniture): Furniture {
  const { x, y } = add(f, mul(axes(f.angle).right, f.w))
  return { ...f, id: newId(), x: Math.round(x), y: Math.round(y) }
}

export const sizeLimits = (type: string, key: 'w' | 'd' | 'h'): [number, number] => {
  const base = catalogItem(type)[key]
  return [Math.max(5, Math.round(base * 0.4)), clamp(Math.round(base * 3), 50, 6000)]
}
