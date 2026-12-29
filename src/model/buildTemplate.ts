import { createFurniture, snapFurniture } from './furniture'
import { addOpening, addWall, derive, updateLabel } from './plan'
import { fitStairs } from './storeys'
import { roomContains } from './rooms'
import { emptyPlan, emptyProject, newId, type FloorId, type Furniture, type Opening, type Plan, type Project, type RoomKind, type Vec } from './types'
import { cross, dist, dot, sub, unit } from './vec'

/** Tường bao 220, tường ngăn 110, lan can, tường rào, rào vườn thấp và gờ thềm hiên. */
const WALLS = {
  outer: { thickness: 220, height: 3000 },
  inner: { thickness: 110, height: 3000 },
  rail: { thickness: 110, height: 1100 },
  fence: { thickness: 110, height: 1800 },
  low: { thickness: 110, height: 1100 },
  curb: { thickness: 110, height: 150 },
}

export interface Spec {
  /** Từ sàn tới trần, mặc định 3000. */
  clear?: number
  /** Các đường gấp khúc theo tim tường: loại, rồi lần lượt x, y của từng góc. */
  walls: [keyof typeof WALLS, ...number[]][]
  /** Loại, tâm x, y trên tường, chiều rộng, rồi hướng cánh mở và các thông số khác. */
  openings: ['door' | 'window', number, number, number, (Partial<Opening> & { toward?: [number, number] })?][]
  /** Một điểm trong phòng, tên, loại, màu sơn, sàn, và hiên có mái che hay không. */
  rooms: [number, number, string, RoomKind, string?, FloorId?, boolean?][]
  /** Mã món, tâm x, y, góc: 0 lưng tựa tường trên, 90 tường phải, 180 tường dưới, 270 tường trái. */
  furniture: [string, number, number, number, Partial<Furniture>?][]
  facade?: string
}

const v = (x: number, y: number): Vec => ({ x, y })

function openAt(plan: Plan, [kind, x, y, width, extra = {}]: Spec['openings'][number]): Plan {
  const at = v(x, y)
  for (const w of plan.walls) {
    const a = plan.points[w.a]
    const b = plan.points[w.b]
    const dir = unit(sub(b, a))
    const t = dot(sub(at, a), dir)
    if (Math.abs(cross(dir, sub(at, a))) > 1 || t < 0 || t > dist(a, b)) continue
    const door = kind === 'door'
    const { toward, ...rest } = extra
    return addOpening(plan, {
      id: newId(),
      wallId: w.id,
      kind,
      width,
      style: door ? 'single' : 'sliding',
      height: door ? 2200 : 1400,
      sill: door ? 0 : 900,
      hinge: 'a',
      side: toward && cross(dir, sub(v(...toward), a)) < 0 ? -1 : 1,
      ...rest,
      offset: t,
    })
  }
  throw new Error(`Không có tường tại ${x}, ${y}`)
}

function buildFloor(spec: Spec, index: number): Plan {
  let plan: Plan = { ...emptyPlan(), name: `Tầng ${index + 1}` }
  for (const [kind, ...n] of spec.walls) {
    const wall = kind === 'outer' || kind === 'inner' ? { ...WALLS[kind], height: spec.clear ?? WALLS[kind].height } : WALLS[kind]
    for (let i = 0; i + 3 < n.length; i += 2) plan = addWall(plan, v(n[i], n[i + 1]), v(n[i + 2], n[i + 3]), wall)
  }
  for (const o of spec.openings) plan = openAt(plan, o)
  for (const [x, y, label, kind, paint, floor, roofed] of spec.rooms) {
    const room = derive(plan).rooms.find((r) => roomContains(r, v(x, y)))
    if (!room) throw new Error(`Không có phòng tại ${x}, ${y}`)
    plan = updateLabel(plan, room.label.id, { name: label, kind, paint, floor, roofed })
  }
  for (const [type, x, y, angle, extra] of spec.furniture) {
    const item = { ...createFurniture(type, v(x, y), angle), ...extra }
    // Đẩy sát vào tường cho khít, vì tọa độ ở trên chỉ cần gần đúng.
    const placed = snapFurniture(plan, item, item, { tol: 30, grid: 5, keepAngle: true })
    plan = { ...plan, furniture: [...plan.furniture, placed] }
  }
  return fitStairs({ ...plan, facade: spec.facade })
}

export interface Template {
  id: string
  name: string
  note: string
  build: () => Project
}

type Look = Pick<Project, 'roof' | 'trim'>
export const styled = (id: string, name: string, note: string, look: Look, ...floors: Spec[]): Template => ({
  id,
  name,
  note,
  build: () => ({ ...emptyProject(), name, ...look, floors: floors.map(buildFloor) }),
})
export const template = (id: string, name: string, note: string, ...floors: Spec[]) => styled(id, name, note, {}, ...floors)
