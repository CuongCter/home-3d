import type { Id, Plan, RoomLabel, Vec, Wall } from './types'
import { dist, distToSegment, pointInPolygon, signedArea, sub, cross, dot } from './vec'
import { buildAdjacency, cornerAfter } from './walls'

export interface RoomShape {
  /** Khóa ổn định theo tập tường bao quanh. */
  key: string
  wallIds: Id[]
  /** Đường bao theo mép trong của tường (thông thủy). */
  outline: Vec[]
  holes: Vec[][]
  /** Diện tích thông thủy, mm². */
  area: number
  /** Vị trí đặt nhãn, luôn nằm trong phòng. */
  center: Vec
  /** Rộng × dài nếu phòng là hình chữ nhật. */
  size: [number, number] | null
}

export interface Room extends RoomShape {
  label: RoomLabel
}

const MIN_ROOM_AREA = 100_000

/** Bỏ dần các tường cụt vì chúng không khép kín phòng nào. */
function pruneDeadEnds(walls: Wall[]): Wall[] {
  let current = walls
  for (;;) {
    const degree = new Map<Id, number>()
    for (const w of current) {
      degree.set(w.a, (degree.get(w.a) ?? 0) + 1)
      degree.set(w.b, (degree.get(w.b) ?? 0) + 1)
    }
    const kept = current.filter((w) => degree.get(w.a)! > 1 && degree.get(w.b)! > 1)
    if (kept.length === current.length) return kept
    current = kept
  }
}

function components(walls: Wall[]): Map<Id, Id> {
  const parent = new Map<Id, Id>()
  const find = (x: Id): Id => {
    const p = parent.get(x) ?? x
    if (p === x) return x
    const root = find(p)
    parent.set(x, root)
    return root
  }
  for (const w of walls) parent.set(find(w.a), find(w.b))
  const result = new Map<Id, Id>()
  for (const w of walls) result.set(w.a, find(w.a)).set(w.b, find(w.b))
  return result
}

/** Tìm các phòng khép kín bằng cách đi vòng quanh từng mặt của đồ thị tường. */
export function findRooms(plan: Plan): RoomShape[] {
  const walls = pruneDeadEnds(plan.walls)
  const adj = buildAdjacency(plan.points, walls)
  const component = components(walls)
  const visited = new Set<string>()
  const inner: { comp: Id; outline: Vec[]; area: number; wallIds: Id[]; holes: Vec[][] }[] = []
  const outer: { comp: Id; outline: Vec[]; at: Vec }[] = []

  for (const start of walls) {
    for (const from of [start.a, start.b]) {
      if (visited.has(start.id + from)) continue
      const axis: Vec[] = []
      const outline: Vec[] = []
      const wallIds: Id[] = []
      let wall = start
      let u = from
      while (!visited.has(wall.id + u)) {
        visited.add(wall.id + u)
        const v = wall.a === u ? wall.b : wall.a
        const spokes = adj.get(v)!
        const i = spokes.findIndex((s) => s.wall.id === wall.id)
        const before = (i - 1 + spokes.length) % spokes.length
        const next = spokes[before]
        const [p, q] = cornerAfter(plan.points[v], spokes, before)
        axis.push(plan.points[v])
        outline.push(q)
        if (dist(p, q) > 0.5) outline.push(p)
        wallIds.push(wall.id)
        wall = next.wall
        u = v
      }
      const comp = component.get(from)!
      if (signedArea(axis) > 0) {
        const area = signedArea(outline)
        if (area > MIN_ROOM_AREA) inner.push({ comp, outline, area, wallIds, holes: [] })
      } else {
        outer.push({ comp, outline, at: axis[0] })
      }
    }
  }

  // Cụm tường đứng rời bên trong một phòng sẽ khoét diện tích của phòng đó.
  for (const o of outer) {
    let host: (typeof inner)[number] | null = null
    for (const r of inner)
      if (r.comp !== o.comp && pointInPolygon(o.at, r.outline) && (!host || r.area < host.area))
        host = r
    host?.holes.push(o.outline)
  }

  return inner.map((r) => ({
    key: [...new Set(r.wallIds)].sort().join('-'),
    wallIds: r.wallIds,
    outline: r.outline,
    holes: r.holes,
    area: r.area + r.holes.reduce((s, h) => s + signedArea(h), 0),
    center: labelPoint(r.outline, r.holes),
    size: r.holes.length ? null : rectangleSize(r.outline),
  }))
}

export const roomContains = (room: RoomShape, p: Vec) =>
  pointInPolygon(p, room.outline) && !room.holes.some((h) => pointInPolygon(p, h))

function rectangleSize(outline: Vec[]): [number, number] | null {
  const corners = outline.filter((p, i) => {
    const prev = outline[(i - 1 + outline.length) % outline.length]
    const next = outline[(i + 1) % outline.length]
    const u = sub(p, prev)
    const v = sub(next, p)
    return Math.abs(cross(u, v)) > 0.01 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)
  })
  if (corners.length !== 4) return null
  const [a, b, c, d] = corners
  const u = sub(b, a)
  const v = sub(c, b)
  if (Math.abs(dot(u, v)) > 0.01 * dist(a, b) * dist(b, c)) return null
  if (Math.abs(dist(a, b) - dist(c, d)) > 5) return null
  // Cạnh nằm ngang hơn được đọc trước, giống cách đọc bản vẽ.
  return Math.abs(u.x) >= Math.abs(u.y) ? [dist(a, b), dist(b, c)] : [dist(b, c), dist(a, b)]
}

/** Điểm trong phòng cách xa tường nhất; ưu tiên trọng tâm nếu nó đủ thoáng. */
function labelPoint(outline: Vec[], holes: Vec[][]): Vec {
  const clearance = (p: Vec) => {
    let d = Infinity
    for (const ring of [outline, ...holes])
      for (let i = 0; i < ring.length; i++)
        d = Math.min(d, distToSegment(p, ring[i], ring[(i + 1) % ring.length]))
    return pointInPolygon(p, outline) && !holes.some((h) => pointInPolygon(p, h)) ? d : -d
  }
  const xs = outline.map((p) => p.x)
  const ys = outline.map((p) => p.y)
  const min = { x: Math.min(...xs), y: Math.min(...ys) }
  const max = { x: Math.max(...xs), y: Math.max(...ys) }
  const mid = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 }

  let best = mid
  let bestD = clearance(mid)
  let span = { x: max.x - min.x, y: max.y - min.y }
  let origin = mid
  const N = 12
  for (let level = 0; level < 3; level++) {
    for (let i = 0; i <= N; i++)
      for (let j = 0; j <= N; j++) {
        const p = {
          x: origin.x + (i / N - 0.5) * span.x,
          y: origin.y + (j / N - 0.5) * span.y,
        }
        const d = clearance(p)
        if (d > bestD * 1.02 + 1) {
          best = p
          bestD = d
        }
      }
    origin = best
    span = { x: span.x / 6, y: span.y / 6 }
  }
  return clearance(mid) >= bestD * 0.85 ? mid : best
}
