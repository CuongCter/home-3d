import { catalogItem, partsOf } from './catalog'
import { axes, footprint, isStairs, stairVoids } from './furniture'
import { derive } from './plan'
import { isOutdoors, wallPrisms } from './solids'
import { elevations } from './storeys'
import type { Furniture, Project, Vec } from './types'
import { add, cross, dist, dot, distToSegment, lerp, mul, pointInPolygon, sub, unit } from './vec'

export const EYE = 1600
const RADIUS = 190
/** Bước lên được mức này, cao hơn thì phải đi vòng. */
const STEP_UP = 420
const HEAD = 1650
/** Hụt sâu hơn mức này thì dừng lại, coi như có lan can. */
const DROP = 700

interface Solid {
  poly: Vec[]
  /** Cao độ tính từ sàn tầng dưới cùng. */
  z0: number
  z1: number
  wall: boolean
}
interface Level {
  z: number
  areas: Vec[][]
  holes: Vec[][]
}
export interface WalkWorld {
  solids: Solid[]
  treads: { poly: Vec[]; z: number }[]
  levels: Level[]
}

const place = (f: Furniture, x: number, y: number, w: number, d: number): Vec[] => {
  const { right, front } = axes(f.angle)
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(f, add(mul(right, x + (i * w) / 2), mul(front, y + (j * d) / 2))))
}

const worlds = new WeakMap<Project['floors'], WalkWorld>()

/** Những gì cản đường và những gì đứng lên được, của mọi tầng gộp lại. */
export function walkWorld(project: Project): WalkWorld {
  const known = worlds.get(project.floors)
  if (known) return known
  const world: WalkWorld = { solids: [], treads: [], levels: [] }
  const heights = elevations(project)
  project.floors.forEach((plan, i) => {
    const z = heights[i]
    const { shapes, rooms } = derive(plan)
    for (const shape of shapes.values())
      for (const p of wallPrisms(shape, plan.openings.filter((o) => o.wallId === shape.wall.id)))
        world.solids.push({ poly: p.poly, z0: z + p.z0, z1: z + p.z1, wall: true })
    for (const f of plan.furniture) {
      const c = catalogItem(f.type)
      if (isStairs(f)) {
        for (const p of partsOf(f)) {
          if (p.slope || (p.slot !== 'main' && p.slot !== 'white')) continue
          const poly = place(f, p.x, p.y, p.w, p.d)
          const at = z + f.z + p.z
          if (p.slot === 'main') world.treads.push({ poly, z: at + p.h })
          world.solids.push({ poly, z0: at, z1: at + p.h, wall: false })
        }
        // Thảm để bước lên, ghế thì gạt qua được, không nên chặn lối đi.
      } else if (!c.flat && !c.tucks)
        for (const poly of footprint(f)) world.solids.push({ poly, z0: z + f.z, z1: z + f.z + f.h, wall: false })
    }
    world.levels.push({
      z,
      areas: [...rooms.map((r) => r.outline), ...[...shapes.values()].map((s) => s.outline)],
      holes: stairVoids(project.floors[i - 1]),
    })
  })
  worlds.set(project.floors, world)
  return world
}

/** Cao độ mặt đứng được cao nhất tại `p` mà từ `z` bước tới được. Ngoài nhà là mặt đất. */
export function groundAt(world: WalkWorld, p: Vec, z: number): number {
  let best = 0
  for (const t of world.treads) if (t.z > best && t.z <= z + STEP_UP && pointInPolygon(p, t.poly)) best = t.z
  for (const l of world.levels) {
    if (l.z <= best || l.z > z + STEP_UP) continue
    if (l.areas.some((a) => pointInPolygon(p, a)) && !l.holes.some((h) => pointInPolygon(p, h))) best = l.z
  }
  return best
}

function nearestOnRing(p: Vec, poly: Vec[]): Vec {
  let best = poly[0]
  let bestD = Infinity
  poly.forEach((a, i) => {
    const ab = sub(poly[(i + 1) % poly.length], a)
    const l2 = dot(ab, ab)
    const q = l2 ? lerp(a, add(a, ab), Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2))) : a
    const d = dist(p, q)
    if (d < bestD) [best, bestD] = [q, d]
  })
  return best
}

const inTheWay = (s: Solid, z: number) => s.z0 < z + HEAD && s.z1 > z + STEP_UP

/** Còn cách tường và đồ đạc bao xa; âm là đang nằm bên trong. */
export function clearance(world: WalkWorld, p: Vec, z: number): number {
  let d = Infinity
  for (const s of world.solids) {
    if (!inTheWay(s, z)) continue
    if (pointInPolygon(p, s.poly)) return -1
    s.poly.forEach((a, i) => (d = Math.min(d, distToSegment(p, a, s.poly[(i + 1) % s.poly.length]))))
  }
  return d
}

const crosses = (a: Vec, b: Vec, c: Vec, d: Vec) =>
  cross(sub(b, a), sub(c, a)) * cross(sub(b, a), sub(d, a)) < 0 && cross(sub(d, c), sub(a, c)) * cross(sub(d, c), sub(b, c)) < 0

/** Bước từ `at` đi `delta`: trượt dọc theo vật cản thay vì đứng khựng lại. */
export function walk(world: WalkWorld, at: Vec & { z: number }, delta: Vec): Vec {
  const near = world.solids.filter((s) => inTheWay(s, at.z))
  let p = add(at, delta)
  for (let pass = 0; pass < 4; pass++)
    for (const s of near) {
      const q = nearestOnRing(p, s.poly)
      const inside = pointInPolygon(p, s.poly)
      const d = dist(p, q)
      if (!inside && d >= RADIUS) continue
      if (d < 0.01) continue
      const out = unit(inside ? sub(q, p) : sub(p, q))
      p = add(q, mul(out, RADIUS))
    }
  // Khe quá hẹp có thể đẩy qua mặt bên kia của tường, khi đó thì đứng yên.
  const blocked = near.some((s) => s.wall && s.poly.some((a, i) => crosses(at, p, a, s.poly[(i + 1) % s.poly.length])))
  if (blocked || groundAt(world, p, at.z) < at.z - DROP) return at
  return p
}

/** Chỗ đứng thoáng nhất trong phòng, quay mặt về phía nhìn được xa nhất. */
export function walkStart(project: Project, floor: number, roomId?: string): Vec & { z: number; yaw: number } {
  const world = walkWorld(project)
  const z = elevations(project)[floor]
  const { rooms } = derive(project.floors[floor])
  const room =
    rooms.find((r) => r.label.id === roomId) ??
    rooms.toSorted((a, b) => Number(isOutdoors(a)) - Number(isOutdoors(b)) || b.area - a.area)[0]
  if (!room) return { x: 0, y: 0, z, yaw: 0 }

  const xs = room.outline.map((p) => p.x)
  const ys = room.outline.map((p) => p.y)
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)]
  const holes = world.levels[floor].holes
  let best = room.center
  let bestD = -Infinity
  const N = 14
  for (let i = 1; i < N; i++)
    for (let j = 1; j < N; j++) {
      const p = { x: x0 + ((Math.max(...xs) - x0) * i) / N, y: y0 + ((Math.max(...ys) - y0) * j) / N }
      if (!pointInPolygon(p, room.outline) || holes.some((h) => pointInPolygon(p, h))) continue
      const d = clearance(world, p, z)
      if (d > bestD) [best, bestD] = [p, d]
    }

  let yaw = 0
  let far = -1
  for (let i = 0; i < 24; i++) {
    const angle = (i * Math.PI) / 12
    const dir = { x: Math.sin(angle), y: -Math.cos(angle) }
    let d = 0
    // Nhìn xa trong nhà, nên ra khỏi phòng quá xa cũng không tính thêm.
    while (d < 12_000 && clearance(world, add(best, mul(dir, d)), z) > 0) d += 150
    if (d > far) [yaw, far] = [angle, d]
  }
  return { ...best, z, yaw }
}
