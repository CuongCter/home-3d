import { catalogItem } from './catalog'
import { isStairs } from './furniture'
import { derive, joinWalls } from './plan'
import { isOutdoors, sideRooms } from './solids'
import { newId, type Id, type Plan, type Project } from './types'

/** Bề dày sàn bê tông giữa hai tầng. */
export const SLAB = 150
const DEFAULT_CLEAR = 3000

export const isEmptyProject = (project: Project) => project.floors.every((f) => !f.walls.length)

/** Từ mặt sàn tới trần: bằng bức tường cao nhất, nên lan can và tường rào không ảnh hưởng. */
export const clearHeight = (plan: Plan) =>
  plan.walls.length ? plan.walls.reduce((h, w) => Math.max(h, w.height), 0) : DEFAULT_CLEAR

export const storeyHeight = (plan: Plan) => clearHeight(plan) + SLAB

/** Cao độ mặt sàn từng tầng so với tầng dưới cùng. */
export function elevations(project: Project): number[] {
  let z = 0
  return project.floors.map((f) => {
    const at = z
    z += storeyHeight(f)
    return at
  })
}

/** Tường cao bằng trần thì đổi theo trần mới, tường thấp giữ nguyên. */
export function setClearHeight(plan: Plan, height: number): Plan {
  const now = clearHeight(plan)
  return { ...plan, walls: plan.walls.map((w) => (w.height === now ? { ...w, height } : w)) }
}

/** Cầu thang luôn lên vừa tới sàn tầng trên, kể cả khi chiều cao tầng thay đổi. */
export function fitStairs(plan: Plan): Plan {
  const h = storeyHeight(plan)
  if (plan.furniture.every((f) => !isStairs(f) || f.h === h)) return plan
  return { ...plan, furniture: plan.furniture.map((f) => (isStairs(f) ? { ...f, h } : f)) }
}

/** Chép cả tầng, chỉ chép tường bao với cửa sổ, hay để trống. */
export type CopyMode = 'all' | 'shell' | 'empty'

export function newFloor(project: Project, source: Plan, mode: CopyMode): Plan {
  const names = new Set(project.floors.map((f) => f.name))
  let n = project.floors.length + 1
  while (names.has(`Tầng ${n}`)) n++
  const base: Plan = { id: newId(), name: `Tầng ${n}`, points: {}, walls: [], openings: [], labels: [], furniture: [], facade: source.facade }
  if (mode === 'empty') return base
  return { ...renewIds(mode === 'all' ? source : shellOf(source)), id: base.id, name: base.name }
}

/** Tường ngăn giữa trong nhà và ngoài trời, tức là phần xây tiếp lên tầng trên. */
function shellOf(plan: Plan): Plan {
  const { shapes, rooms } = derive(plan)
  const top = clearHeight(plan)
  const full = plan.walls.filter((w) => w.height === top)
  const outer = full.filter((w) => {
    const { left, right } = sideRooms(shapes.get(w.id)!, rooms)
    return isOutdoors(left) !== isOutdoors(right)
  })
  const walls = outer.length ? outer : full
  const kept = new Set(walls.map((w) => w.id))
  return joinWalls({
    ...plan,
    walls,
    openings: plan.openings.filter((o) => o.kind === 'window' && kept.has(o.wallId)),
    labels: [],
    furniture: [],
  })
}

/** Bản chép phải có mã riêng để chọn ở tầng này không lẫn sang tầng kia. */
function renewIds(plan: Plan): Plan {
  const ids = new Map<Id, Id>()
  const fresh = (id: Id) => {
    if (!ids.has(id)) ids.set(id, newId())
    return ids.get(id)!
  }
  return {
    ...plan,
    points: Object.fromEntries(Object.entries(plan.points).map(([id, p]) => [fresh(id), p])),
    walls: plan.walls.map((w) => ({ ...w, id: fresh(w.id), a: fresh(w.a), b: fresh(w.b) })),
    openings: plan.openings.map((o) => ({ ...o, id: newId(), wallId: fresh(o.wallId) })),
    labels: plan.labels.map((l) => ({ ...l, id: newId() })),
    furniture: plan.furniture.map((f) => ({ ...f, id: newId() })),
  }
}

/** Các tầng còn thiếu cầu thang để lên tầng ngay trên. */
export const missingStairs = (project: Project): number[] =>
  project.floors.flatMap((f, i) =>
    i < project.floors.length - 1 && f.walls.length && !f.furniture.some((x) => catalogItem(x.type).stairs) ? [i] : [],
  )
