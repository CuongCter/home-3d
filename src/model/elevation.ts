import { axes } from './furniture'
import { partsOf, slotColor } from './catalog'
import { DEFAULT_PAINT } from './paints'
import { derive } from './plan'
import { DEFAULT_TRIM, ROOF_THICKNESS, roofShape, sheltered } from './roof'
import { isOutdoors, junctionFills, sideRooms, wallPrisms } from './solids'
import { clearHeight, elevations, SLAB } from './storeys'
import type { Project, Vec } from './types'
import { left } from './vec'

/** Một mảng màu trên hình mặt tiền; y hướng xuống, mặt đất ở y = 0. */
export interface ElevationPiece {
  points: Vec[]
  fill: string
  opacity?: number
  round?: boolean
}
export interface Elevation {
  pieces: ElevationPiece[]
  /** Khung bao, mm. */
  x: number
  y: number
  w: number
  h: number
}

const GLASS = '#a9c9d4'
const shade = (hex: string, k: number) =>
  `#${[1, 3, 5].map((i) => Math.round(Math.min(255, Number.parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')).join('')}`

/** Đồ đứng trước nhà được vẽ vào mặt tiền; bàn ghế và đồ thấp thì bỏ qua. */
const OUTSIDE = new Set(['column', 'post', 'tree', 'pine', 'bamboo', 'hedge', 'flowers', 'lantern', 'plant'])

/**
 * Nhìn thẳng vào mặt tiền, tức là từ cạnh dưới bản vẽ. Các mảng được xếp từ xa tới gần
 * rồi vẽ đè lên nhau; rào vườn bỏ đi để thấy trọn căn nhà.
 */
export function frontElevation(project: Project): Elevation {
  const layers: (ElevationPiece & { depth: number; order: number })[] = []
  const heights = elevations(project)
  const trim = project.trim ?? DEFAULT_TRIM
  const box = (x0: number, x1: number, z0: number, z1: number): Vec[] => [{ x: x0, y: -z0 }, { x: x1, y: -z0 }, { x: x1, y: -z1 }, { x: x0, y: -z1 }]
  let front = -Infinity
  let [x0, x1] = [Infinity, -Infinity]

  project.floors.forEach((plan, i) => {
    const z = heights[i]
    const { shapes, rooms } = derive(plan)
    const facade = plan.facade ?? DEFAULT_PAINT
    const covered = sheltered(plan)
    const fills = junctionFills(plan, shapes)
    const add = (depth: number, points: Vec[], fill: string, order = 0, more: Partial<ElevationPiece> = {}) =>
      layers.push({ depth, points, fill, order, ...more })

    for (const s of shapes.values()) {
      const sides = sideRooms(s, rooms)
      const inYard = isOutdoors(sides.left) && isOutdoors(sides.right)
      // Rào vườn đứng xa nhà; lan can và gờ thềm thì thuộc về nhà.
      if (inYard && !i && !covered.walls.includes(s)) continue
      const depth = Math.max(...s.outline.map((p) => p.y))
      const xs = s.outline.map((p) => p.x)
      x0 = Math.min(x0, ...xs)
      x1 = Math.max(x1, ...xs)
      front = Math.max(front, depth)
      const facing = Math.abs(s.dir.x) > 0.7
      const openings = plan.openings.filter((o) => o.wallId === s.wall.id)
      for (const p of [...wallPrisms(s, openings), ...(fills.get(s.wall.id) ?? [])]) {
        const px = p.poly.map((v) => v.x)
        add(depth, box(Math.min(...px), Math.max(...px), z + p.z0, z + p.z1), facing ? facade : shade(facade, 0.93))
      }
      if (!facing) continue
      const outer = left(s.dir).y > 0 ? sides.left : sides.right
      const inner = left(s.dir).y > 0 ? sides.right : sides.left
      if (!isOutdoors(outer) || isOutdoors(inner)) continue
      for (const o of openings) {
        const c = s.a.x + s.dir.x * o.offset
        const [a, b, lo, hi] = [c - o.width / 2, c + o.width / 2, z + o.sill, z + o.sill + o.height]
        if (o.style === 'open') {
          add(depth, box(a, b, lo, hi), '#5b625f', 1)
          continue
        }
        const solid = o.pattern === 'louver' || (o.kind === 'door' && o.style !== 'sliding' && !o.pattern)
        add(depth, box(a, b, lo, hi), solid ? shade(trim, 1.12) : o.pattern === 'shoji' ? '#f8f1de' : GLASS, 1)
        const bar = (p: number, q: number, r: number, t: number) => add(depth, box(p, q, r, t), trim, 2)
        const edge = 60
        bar(a, a + edge, lo, hi)
        bar(b - edge, b, lo, hi)
        bar(a, b, hi - edge, hi)
        if (o.kind === 'window') bar(a, b, lo, lo + edge)
        if (o.style !== 'single') bar(c - 35, c + 35, lo, hi)
        if (o.pattern === 'louver') for (let y = lo + 160; y < hi - 100; y += 190) add(depth, box(a + edge, b - edge, y, y + 34), shade(trim, 0.8), 2)
        else if (o.pattern) {
          const [cw, ch] = o.pattern === 'shoji' ? [260, 340] : [400, 480]
          const cols = Math.max(1, Math.round(o.width / cw))
          const rows = Math.max(1, Math.round(o.height / ch))
          for (let k = 1; k < cols; k++) bar(a + (o.width * k) / cols - 16, a + (o.width * k) / cols + 16, lo, hi)
          for (let k = 1; k < rows; k++) bar(a, b, lo + (o.height * k) / rows - 16, lo + (o.height * k) / rows + 16)
        }
        if (o.shutters && o.kind === 'window')
          for (const side of [-1, 1]) {
            const m = c + side * (o.width * 0.75 + 20)
            add(depth, box(m - o.width / 4, m + o.width / 4, lo, hi), shade(trim, trim > '#e' ? 0.9 : 1.15), 2)
          }
      }
    }

    // Mép sàn và mái bằng.
    const above = project.floors[i + 1]
    const top = z + clearHeight(plan)
    for (const s of covered.walls) {
      const xs = s.outline.map((p) => p.x)
      add(Math.max(...s.outline.map((p) => p.y)) + 1, box(Math.min(...xs), Math.max(...xs), top, top + SLAB), '#f4f3ee')
    }

    const roof = roofShape(plan, above, project.roof)
    for (const f of roof.faces) {
      // Mái dốc về phía sau thì mặt trước che mất.
      if (f.gy > 0.01) continue
      const at = (p: Vec) => z + f.at + f.gx * p.x + f.gy * p.y
      const depth = Math.max(...f.poly.map((p) => p.y))
      if (f.gy < -0.01) add(depth, f.poly.map((p) => ({ x: p.x, y: -at(p) })), project.roof!.color)
      // Diềm mái: dải mỏng dọc theo mép trước, hoặc theo hai cạnh dốc của đầu hồi.
      f.poly.forEach((p, k) => {
        const q = f.poly[(k + 1) % f.poly.length]
        if (!f.rim[k] || Math.abs(p.y - q.y) > 1 || p.y < depth - 1) return
        add(depth, [{ x: p.x, y: -at(p) }, { x: q.x, y: -at(q) }, { x: q.x, y: -at(q) + ROOF_THICKNESS }, { x: p.x, y: -at(p) + ROOF_THICKNESS }], trim, 1)
      })
    }
    for (const g of roof.gables)
      if (g.normal.y > 0) add(g.a.y, [{ x: g.a.x, y: -z - g.z0 }, { x: g.b.x, y: -z - g.z0 }, { x: (g.a.x + g.b.x) / 2, y: -z - g.z1 }], facade)

    for (const f of plan.furniture) {
      if (!OUTSIDE.has(f.type)) continue
      const { right, front: ahead } = axes(f.angle)
      for (const p of partsOf(f)) {
        const c = { x: f.x + right.x * p.x + ahead.x * p.y, y: f.y + right.y * p.x + ahead.y * p.y }
        const half = (Math.abs(right.x) * p.w + Math.abs(ahead.x) * p.d) / 2
        const base = z + f.z + p.z
        add(c.y, box(c.x - half, c.x + half, base, base + p.h), slotColor(p.slot, f.color), 0, { round: p.shape === 'ball' })
      }
    }
  })

  // Cây cối phía sau hoặc quá xa hai bên nhà thì bỏ, để hình gọn quanh căn nhà.
  const margin = 2600
  const kept = layers
    .filter((l) => l.points.every((p) => p.x > x0 - margin && p.x < x1 + margin))
    .filter((l) => !l.round || l.depth < front + 6000)
    .sort((a, b) => a.depth - b.depth || a.order - b.order)
  const xs = kept.flatMap((l) => l.points.map((p) => p.x))
  const ys = kept.flatMap((l) => l.points.map((p) => p.y))
  const [left0, top0] = [Math.min(...xs), Math.min(...ys)]
  return {
    pieces: kept.map(({ points, fill, opacity, round }) => ({ points, fill, opacity, round })),
    x: left0, y: top0, w: Math.max(...xs) - left0, h: -top0,
  }
}
