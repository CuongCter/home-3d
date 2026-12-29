import { findRooms, roomContains, type Room, type RoomShape } from './rooms'
import { newId, type Id, type Opening, type Plan, type RoomLabel, type Vec, type Wall } from './types'
import { add, clamp, cross, dist, dot, lerp, mul, roundVec, sub, unit } from './vec'
import { buildWallShapes, type WallShape } from './walls'

/** Hai điểm gần hơn mức này được coi là một. */
const MERGE_DIST = 5
/** Điểm lệch khỏi tim tường ít hơn mức này được coi là nằm trên tường. */
const ON_WALL_DIST = 3

/* ---------- Dữ liệu suy ra từ mặt bằng ---------- */

export interface Derived {
  shapes: Map<Id, WallShape>
  rooms: Room[]
}

interface Walls {
  points: Plan['points']
  shapes: Map<Id, WallShape>
  rooms: RoomShape[]
}

const wallCache = new WeakMap<Wall[], Walls>()
const roomCache = new WeakMap<Walls, { labels: RoomLabel[]; derived: Derived }>()
const latest = new Map<Id, Map<Id, WallShape>>()

/** Tường không đổi hình thì giữ nguyên đối tượng cũ, để phần 3D khỏi dựng lại nó. */
function reuse(planId: Id, shapes: Map<Id, WallShape>): Map<Id, WallShape> {
  const before = latest.get(planId)
  for (const [id, shape] of shapes) {
    const old = before?.get(id)
    if (old && old.wall === shape.wall && JSON.stringify(old) === JSON.stringify(shape)) shapes.set(id, old)
  }
  latest.set(planId, shapes)
  return shapes
}

/** Tường và phòng chỉ tính lại khi chính chúng đổi, nên kéo nội thất hay cửa không tốn gì thêm. */
export function derive(plan: Plan): Derived {
  let walls = wallCache.get(plan.walls)
  if (walls?.points !== plan.points) {
    walls = { points: plan.points, shapes: reuse(plan.id, buildWallShapes(plan)), rooms: findRooms(plan) }
    wallCache.set(plan.walls, walls)
  }
  const known = roomCache.get(walls!)
  if (known?.labels === plan.labels) return known.derived

  const free = [...plan.labels]
  const rooms = walls!.rooms.map((shape, i): Room => {
    const at = free.findIndex((l) => roomContains(shape, l))
    const label =
      at >= 0
        ? free.splice(at, 1)[0]
        : { id: `auto-${shape.key}`, ...shape.center, name: `Phòng ${i + 1}`, kind: 'other' as const }
    return { ...shape, label }
  })
  const derived = { shapes: walls!.shapes, rooms }
  roomCache.set(walls!, { labels: plan.labels, derived })
  return derived
}

/* ---------- Chuẩn hóa ---------- */

const wallLength = (points: Record<Id, Vec>, w: Wall) => dist(points[w.a], points[w.b])

const flipOpening = (o: Opening, length: number): Opening => ({
  ...o,
  offset: length - o.offset,
  hinge: o.hinge === 'a' ? 'b' : 'a',
  side: o.side === 1 ? -1 : 1,
})

const overlaps = (o: Opening, p: Opening) =>
  Math.abs(o.offset - p.offset) < (o.width + p.width) / 2 - 0.5

/**
 * Đưa mặt bằng về dạng chuẩn: điểm trùng được gộp, tường giao nhau được cắt tại
 * giao điểm, tường chồng nhau chỉ còn một. Mọi thao tác thêm hoặc kéo tường đều
 * đi qua đây nên phần còn lại của ứng dụng luôn nhận được một đồ thị phẳng hợp lệ.
 */
export function normalize(plan: Plan): Plan {
  // Chỉ giữ điểm còn tường dùng tới, nếu không điểm thừa sẽ cắt nhầm tường.
  const used = new Set(plan.walls.flatMap((w) => [w.a, w.b]))
  const points: Record<Id, Vec> = {}
  for (const [id, p] of Object.entries(plan.points)) if (used.has(id)) points[id] = roundVec(p)
  let walls = plan.walls.map((w) => ({ ...w }))
  let openings = plan.openings.map((o) => ({ ...o }))

  const mergePoints = () => {
    const ids = Object.keys(points)
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const keep = ids[i]
        const drop = ids[j]
        if (dist(points[keep], points[drop]) > MERGE_DIST) continue
        for (const w of walls) {
          if (w.a === drop) w.a = keep
          if (w.b === drop) w.b = keep
        }
        delete points[drop]
        return true
      }
    return false
  }

  const dropDuplicates = () => {
    const seen = new Map<string, Wall>()
    const kept: Wall[] = []
    for (const w of walls) {
      if (w.a === w.b) {
        openings = openings.filter((o) => o.wallId !== w.id)
        continue
      }
      const key = w.a < w.b ? w.a + w.b : w.b + w.a
      const twin = seen.get(key)
      if (!twin) {
        seen.set(key, w)
        kept.push(w)
        continue
      }
      const length = wallLength(points, w)
      const existing = openings.filter((o) => o.wallId === twin.id)
      openings = openings.flatMap((o) => {
        if (o.wallId !== w.id) return [o]
        const moved = { ...(w.a === twin.a ? o : flipOpening(o, length)), wallId: twin.id }
        return existing.some((e) => overlaps(e, moved)) ? [] : [moved]
      })
    }
    walls = kept
  }

  const split = (w: Wall, at: Id) => {
    const t = dist(points[w.a], points[at])
    const rest: Wall = { ...w, id: newId(), a: at }
    w.b = at
    walls.splice(walls.indexOf(w) + 1, 0, rest)
    for (const o of openings)
      if (o.wallId === w.id && o.offset > t) {
        o.wallId = rest.id
        o.offset -= t
      }
  }

  const splitAtPoint = () => {
    for (const w of walls) {
      const a = points[w.a]
      const b = points[w.b]
      const d = unit(sub(b, a))
      const length = dist(a, b)
      for (const [id, p] of Object.entries(points)) {
        if (id === w.a || id === w.b) continue
        const t = dot(sub(p, a), d)
        if (t <= 0 || t >= length || Math.abs(cross(d, sub(p, a))) > ON_WALL_DIST) continue
        split(w, id)
        return true
      }
    }
    return false
  }

  const splitAtCrossing = () => {
    for (let i = 0; i < walls.length; i++)
      for (let j = i + 1; j < walls.length; j++) {
        const v = walls[i]
        const w = walls[j]
        if (v.a === w.a || v.a === w.b || v.b === w.a || v.b === w.b) continue
        const hit = segmentCrossing(points[v.a], points[v.b], points[w.a], points[w.b])
        if (!hit) continue
        const id = newId()
        points[id] = roundVec(hit)
        split(v, id)
        split(w, id)
        return true
      }
    return false
  }

  for (let guard = 0; guard < 2000; guard++) {
    if (mergePoints()) continue
    dropDuplicates()
    if (splitAtPoint() || splitAtCrossing()) continue
    break
  }

  const kept = new Set(walls.flatMap((w) => [w.a, w.b]))
  for (const id of Object.keys(points)) if (!kept.has(id)) delete points[id]

  return settle({ ...plan, points, walls, openings })
}

function segmentCrossing(a: Vec, b: Vec, c: Vec, d: Vec): Vec | null {
  const r = sub(b, a)
  const s = sub(d, c)
  const k = cross(r, s)
  if (Math.abs(k) < 1e-6) return null
  const t = cross(sub(c, a), s) / k
  const u = cross(sub(c, a), r) / k
  return t > 0 && t < 1 && u > 0 && u < 1 ? lerp(a, b, t) : null
}

/** Kéo cửa về trong phạm vi tường và neo lại tên phòng sau khi hình học đổi. */
function settle(plan: Plan): Plan {
  const shapes = buildWallShapes(plan)
  const openings = plan.openings.map((o) => {
    const offset = clampOffset(shapes.get(o.wallId)!, o.offset, o.width)
    return offset === o.offset ? o : { ...o, offset }
  })

  const rooms = findRooms(plan)
  const labels = [...plan.labels]
  let counter = 0
  const nextName = () => {
    let name: string
    do name = `Phòng ${++counter}`
    while (labels.some((l) => l.name === name))
    return name
  }
  for (const room of rooms) {
    const inside = labels.filter((l) => roomContains(room, l))
    if (inside.length === 0) {
      labels.push({ id: newId(), ...roundVec(room.center), name: nextName(), kind: 'other' })
    } else if (inside.length === 1) {
      // Khi hai phòng gộp làm một thì giữ nguyên cả hai neo, để ngăn lại vẫn đúng tên.
      labels[labels.indexOf(inside[0])] = { ...inside[0], ...roundVec(room.center) }
    }
  }
  return { ...plan, openings, labels }
}

/* ---------- Tường ---------- */

export function addWall(
  plan: Plan,
  from: Vec,
  to: Vec,
  props: Pick<Wall, 'thickness' | 'height'>,
): Plan {
  const a = newId()
  const b = newId()
  return normalize({
    ...plan,
    points: { ...plan.points, [a]: from, [b]: to },
    walls: [...plan.walls, { id: newId(), a, b, ...props }],
  })
}

export function deleteWall(plan: Plan, wallId: Id): Plan {
  const wall = plan.walls.find((w) => w.id === wallId)
  if (!wall) return plan
  let next: Plan = {
    ...plan,
    walls: plan.walls.filter((w) => w.id !== wallId),
    openings: plan.openings.filter((o) => o.wallId !== wallId),
  }
  next = healPoint(healPoint(next, wall.a), wall.b)
  return normalize(next)
}

/** Nếu tại một điểm chỉ còn hai đoạn tường thẳng hàng giống nhau thì nối chúng lại. */
function healPoint(plan: Plan, id: Id): Plan {
  const at = plan.walls.filter((w) => w.a === id || w.b === id)
  if (at.length !== 2) return plan
  const [keep, gone] = at
  if (keep.thickness !== gone.thickness || keep.height !== gone.height) return plan
  const far = (w: Wall) => (w.a === id ? w.b : w.a)
  const p = plan.points[id]
  const u = unit(sub(plan.points[far(keep)], p))
  const v = unit(sub(plan.points[far(gone)], p))
  if (dot(u, v) > 0 || Math.abs(cross(u, v)) > 0.002) return plan

  const keepLen = wallLength(plan.points, keep)
  const goneLen = wallLength(plan.points, gone)
  const extendsEnd = keep.b === id
  // `gone` cùng chiều với `keep` khi điểm nối là cuối tường này và đầu tường kia.
  const sameWay = extendsEnd ? gone.a === id : gone.b === id
  const merged: Wall = extendsEnd ? { ...keep, b: far(gone) } : { ...keep, a: far(gone) }
  const openings = plan.openings.map((o) => {
    if (o.wallId === keep.id) return extendsEnd ? o : { ...o, offset: o.offset + goneLen }
    if (o.wallId !== gone.id) return o
    const aligned = sameWay ? o : flipOpening(o, goneLen)
    return { ...aligned, wallId: keep.id, offset: aligned.offset + (extendsEnd ? keepLen : 0) }
  })
  return {
    ...plan,
    walls: plan.walls.flatMap((w) => (w === gone ? [] : w === keep ? [merged] : [w])),
    openings,
  }
}

/** Nối lại những đoạn tường thẳng hàng còn bị cắt vụn sau khi bỏ bớt tường. */
export const joinWalls = (plan: Plan): Plan => normalize(Object.keys(plan.points).reduce(healPoint, plan))

export function updateWall(
  plan: Plan,
  wallId: Id,
  patch: Partial<Pick<Wall, 'thickness' | 'height'>>,
): Plan {
  return settle({
    ...plan,
    walls: plan.walls.map((w) => (w.id === wallId ? { ...w, ...patch } : w)),
  })
}

/**
 * Các điểm phải đi cùng nhau khi `start` dịch theo hướng `dir`, để những tường
 * vuông góc với hướng dịch vẫn thẳng thay vì bị kéo xiên.
 */
export function rigidPoints(plan: Plan, start: Id[], dir: Vec): Set<Id> {
  const result = new Set(start)
  const queue = [...start]
  while (queue.length) {
    const id = queue.pop()!
    for (const w of plan.walls) {
      if (w.a !== id && w.b !== id) continue
      const other = w.a === id ? w.b : w.a
      if (result.has(other)) continue
      const along = unit(sub(plan.points[w.b], plan.points[w.a]))
      if (Math.abs(dot(along, dir)) > 0.02) continue
      result.add(other)
      queue.push(other)
    }
  }
  return result
}

/** Dịch các điểm; cửa trên những tường bị co giãn vẫn đứng yên tại chỗ. */
export function movePoints(plan: Plan, ids: Set<Id>, delta: Vec): Plan {
  const points = { ...plan.points }
  for (const id of ids) points[id] = roundVec(add(points[id], delta))
  const openings = plan.openings.map((o) => {
    const w = plan.walls.find((x) => x.id === o.wallId)!
    if (ids.has(w.a) === ids.has(w.b)) return o
    const oldA = plan.points[w.a]
    const center = add(oldA, mul(unit(sub(plan.points[w.b], oldA)), o.offset))
    const newDir = unit(sub(points[w.b], points[w.a]))
    const offset = dot(sub(center, points[w.a]), newDir)
    return { ...o, offset: clamp(offset, 0, dist(points[w.a], points[w.b])) }
  })
  return { ...plan, points, openings }
}

/** Đổi chiều dài tim tường; đầu bên phải (hoặc bên dưới) là đầu dịch chuyển. */
export function setWallLength(plan: Plan, wallId: Id, length: number): Plan {
  const wall = plan.walls.find((w) => w.id === wallId)
  if (!wall || length < 100) return plan
  const a = plan.points[wall.a]
  const b = plan.points[wall.b]
  const [fixed, moving] = a.x + a.y <= b.x + b.y ? [wall.a, wall.b] : [wall.b, wall.a]
  const dir = unit(sub(plan.points[moving], plan.points[fixed]))
  let ids = rigidPoints(plan, [moving], dir)
  if (ids.has(fixed)) ids = new Set([moving])
  return normalize(movePoints(plan, ids, mul(dir, length - dist(a, b))))
}

/* ---------- Cửa ---------- */

export function clampOffset(shape: WallShape, offset: number, width: number): number {
  const lo = shape.clear[0] + width / 2
  const hi = shape.clear[1] - width / 2
  return Math.round(lo > hi ? (shape.clear[0] + shape.clear[1]) / 2 : clamp(offset, lo, hi))
}

export type OpeningIssue = 'too-wide' | 'overlap'

export function openingIssue(plan: Plan, o: Opening): OpeningIssue | null {
  const shape = derive(plan).shapes.get(o.wallId)
  if (!shape || o.width > shape.clear[1] - shape.clear[0] + 1) return 'too-wide'
  return plan.openings.some((p) => p.id !== o.id && p.wallId === o.wallId && overlaps(o, p))
    ? 'overlap'
    : null
}

export const addOpening = (plan: Plan, o: Opening): Plan => ({
  ...plan,
  openings: [...plan.openings, o],
})

export function updateOpening(plan: Plan, id: Id, patch: Partial<Opening>): Plan {
  return {
    ...plan,
    openings: plan.openings.map((o) => {
      if (o.id !== id) return o
      const next = { ...o, ...patch }
      const shape = derive(plan).shapes.get(next.wallId)!
      return { ...next, offset: clampOffset(shape, next.offset, next.width) }
    }),
  }
}

export const deleteOpening = (plan: Plan, id: Id): Plan => ({
  ...plan,
  openings: plan.openings.filter((o) => o.id !== id),
})

/* ---------- Phòng ---------- */

export const updateLabel = (plan: Plan, id: Id, patch: Partial<RoomLabel>): Plan => ({
  ...plan,
  labels: plan.labels.map((l) => (l.id === id ? { ...l, ...patch } : l)),
})
