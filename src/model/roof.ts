import { derive } from './plan'
import { clipHalf, intersectConvex, subtractConvex } from './region'
import { roomContains, type Room } from './rooms'
import { isOutdoors, sideRooms } from './solids'
import { clearHeight, elevations, SLAB } from './storeys'
import type { Plan, Project, Roof, Vec } from './types'
import type { WallShape } from './walls'
import { pointInPolygon, signedArea } from './vec'

/** Bề dày lớp mái, đo theo phương đứng. */
export const ROOF_THICKNESS = 160
/** Mái của tầng dưới nằm kề tầng trên thì không cao quá mức này, kẻo che cửa sổ. */
const LOW_ROOF = 800
/** Mái Nhật: khoảng lùi của đầu hồi nhỏ so với mép tường và phần mái đua ra khỏi nó. */
const GABLET_INSET = 1500
const GABLET_OVERHANG = 280
const MIN_SPAN = 900

export const DEFAULT_ROOF: Roof = { kind: 'flat', pitch: 30, eave: 700, color: '#a5533d' }
export const ROOF_COLORS = [
  { name: 'Ngói đỏ', color: '#a5533d' },
  { name: 'Đất nung', color: '#c67f56' },
  { name: 'Ngói nâu', color: '#6f4a39' },
  { name: 'Xám đá phiến', color: '#566068' },
  { name: 'Ngói đen', color: '#33393e' },
  { name: 'Xanh rêu', color: '#5c6f60' },
]
export const DEFAULT_TRIM = '#1d6456'
export const TRIMS = [
  { name: 'Xanh cửa chớp', color: DEFAULT_TRIM },
  { name: 'Trắng', color: '#f4f3ee' },
  { name: 'Gỗ sáng', color: '#b98a58' },
  { name: 'Gỗ sẫm', color: '#5f3f2c' },
  { name: 'Than chì', color: '#30363b' },
  { name: 'Xanh biển', color: '#2f6c9c' },
]

/** Mái nhà là của cả căn, bỏ trống nghĩa là mái bằng. */
export const isPitched = (project: Project) => !!project.roof && project.roof.kind !== 'flat'

/** Một mảnh mái phẳng: đa giác lồi trên mặt bằng, cao độ z = at + gx·x + gy·y (mm, tính từ sàn tầng). */
export interface RoofFace {
  poly: Vec[]
  gx: number
  gy: number
  at: number
  /** Cạnh thứ i có nằm ở mép ngoài của mái không, để vẽ diềm mái. */
  rim: boolean[]
}

/** Tường hồi hình tam giác nằm dưới mái dốc. */
export interface Gable {
  a: Vec
  b: Vec
  /** Hướng quay ra ngoài. */
  normal: Vec
  z0: number
  z1: number
}

export interface RoofShape {
  faces: RoofFace[]
  gables: Gable[]
  /** Điểm cao nhất; bằng 0 nếu tầng này không có mái dốc. */
  top: number
}
export const NO_ROOF: RoofShape = { faces: [], gables: [], top: 0 }

type Side = 'w' | 'e' | 'n' | 's'
interface Span {
  x0: number
  x1: number
  y0: number
  y1: number
}
const OUT: Record<Side, Vec> = { w: { x: -1, y: 0 }, e: { x: 1, y: 0 }, n: { x: 0, y: -1 }, s: { x: 0, y: 1 } }

const isSheltered = (room: Room | null) => !!room && (!isOutdoors(room) || !!room.label.roofed)

/** Những phòng cần che mưa và các bức tường quanh chúng. */
export function sheltered(plan: Plan): { rooms: Room[]; walls: WallShape[] } {
  const { shapes, rooms } = derive(plan)
  return {
    rooms: rooms.filter(isSheltered),
    walls: [...shapes.values()].filter((s) => {
      const { left, right } = sideRooms(s, rooms)
      return isSheltered(left) || isSheltered(right)
    }),
  }
}

/** Bỏ các mốc trùng nhau do làm tròn. */
const marks = (values: number[]) => {
  const out: number[] = []
  for (const v of values.toSorted((a, b) => a - b)) if (!out.length || v - out[out.length - 1] > 2) out.push(v)
  return out
}

const isSquare = (ring: Vec[]) =>
  ring.every((p, i) => {
    const q = ring[(i + 1) % ring.length]
    return Math.abs(p.x - q.x) < 1 || Math.abs(p.y - q.y) < 1
  })

/** Hai đầu tường được vát để ghép góc, nên lấy hình chữ nhật bao quanh; tường xiên thì trả về null. */
function wallBox(s: WallShape): Vec[] | null {
  if (Math.abs(s.dir.x) > 0.001 && Math.abs(s.dir.y) > 0.001) return null
  const xs = s.outline.map((p) => p.x)
  const ys = s.outline.map((p) => p.y)
  return ring({ x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) })
}

/** Các hình chữ nhật lớn nhất nằm lọt trong vùng cần lợp, và vùng tầng trên đã chiếm. */
function spans(plan: Plan, above?: Plan): { spans: Span[]; taken: Span[] } | null {
  const { rooms, walls } = sheltered(plan)
  const upper = above && derive(above)
  const boxes = walls.map(wallBox)
  const upperWalls = upper ? [...upper.shapes.values()].map(wallBox) : []
  if (!boxes.every((b) => b !== null) || !upperWalls.every((b) => b !== null)) return null
  const upperRooms = upper?.rooms ?? []
  const rings = [
    ...rooms.map((r) => r.outline), ...boxes,
    ...upperRooms.map((r) => r.outline), ...upperWalls,
  ]
  if (!rooms.length || !rings.every(isSquare)) return null
  const xs = marks(rings.flatMap((r) => r.map((p) => p.x)))
  const ys = marks(rings.flatMap((r) => r.map((p) => p.y)))

  const cell = (test: (p: Vec) => boolean) =>
    ys.slice(1).map((y, j) => xs.slice(1).map((x, i) => test({ x: (x + xs[i]) / 2, y: (y + ys[j]) / 2 })))
  const taken = cell((p) => upperRooms.some((r) => pointInPolygon(p, r.outline)) || upperWalls.some((w) => pointInPolygon(p, w)))
  const own = cell((p) => rooms.some((r) => roomContains(r, p)) || boxes.some((w) => pointInPolygon(p, w)))
  const open = own.map((row, j) => row.map((on, i) => on && !taken[j][i]))
  return { spans: largest(open, xs, ys), taken: largest(taken, xs, ys) }
}

/** Mọi hình chữ nhật đặc không nằm trong hình chữ nhật đặc nào khác. */
function largest(mask: boolean[][], xs: number[], ys: number[]): Span[] {
  const found: Span[] = []
  const rows = mask.length
  const cols = mask[0]?.length ?? 0
  const full = (i0: number, i1: number, j: number) => {
    if (j < 0 || j >= rows) return false
    for (let i = i0; i <= i1; i++) if (!mask[j][i]) return false
    return true
  }
  // Với mỗi hàng trên cùng, mở rộng dần xuống dưới; chỉ giữ hình không nới thêm được về phía nào.
  for (let j0 = 0; j0 < rows; j0++) {
    const clear = Array<boolean>(cols).fill(true)
    for (let j1 = j0; j1 < rows; j1++) {
      let any = false
      for (let i = 0; i < cols; i++) any = (clear[i] &&= mask[j1][i]) || any
      if (!any) break
      for (let i0 = 0; i0 < cols; i0++) {
        if (!clear[i0] || (i0 && clear[i0 - 1])) continue
        let i1 = i0
        while (i1 + 1 < cols && clear[i1 + 1]) i1++
        if (!full(i0, i1, j0 - 1) && !full(i0, i1, j1 + 1)) found.push({ x0: xs[i0], x1: xs[i1 + 1], y0: ys[j0], y1: ys[j1 + 1] })
      }
    }
  }
  return found
}

const ring = ({ x0, x1, y0, y1 }: Span): Vec[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]
const grow = (s: Span, by: Record<Side, number>): Span => ({ x0: s.x0 - by.w, x1: s.x1 + by.e, y0: s.y0 - by.n, y1: s.y1 + by.s })
/** Khoảng cách từ một điểm tới cạnh của hình chữ nhật, dương khi ở bên trong. */
const inward = (s: Span, side: Side) => (p: Vec) =>
  side === 'w' ? p.x - s.x0 : side === 'e' ? s.x1 - p.x : side === 'n' ? p.y - s.y0 : s.y1 - p.y

/** Cạnh nào của hình đang tựa vào tầng trên. */
function leaning(s: Span, taken: Span[]): Record<Side, boolean> {
  const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > 10
  const near = (a: number, b: number) => Math.abs(a - b) < 5
  return {
    w: taken.some((t) => near(t.x1, s.x0) && overlap(t.y0, t.y1, s.y0, s.y1)),
    e: taken.some((t) => near(t.x0, s.x1) && overlap(t.y0, t.y1, s.y0, s.y1)),
    n: taken.some((t) => near(t.y1, s.y0) && overlap(t.x0, t.x1, s.x0, s.x1)),
    s: taken.some((t) => near(t.y0, s.y1) && overlap(t.x0, t.x1, s.x0, s.x1)),
  }
}

/**
 * Dựng mái dốc cho phần nhà chưa có tầng trên che. Mỗi hình chữ nhật lớn nhất mang một
 * mái riêng; các mái giao nhau tự tạo ra khe và nóc của nhà chữ L, chữ T.
 */
function build(plan: Plan, above: Plan | undefined, roof: Roof): RoofShape {
  const area = spans(plan, above)
  if (!area) return NO_ROOF
  const { taken } = area
  const parts = area.spans.filter((s) => Math.min(s.x1 - s.x0, s.y1 - s.y0) >= MIN_SPAN)
  const base = clearHeight(plan) + SLAB
  const slope = Math.tan((roof.pitch * Math.PI) / 180)
  const shape: RoofShape = { faces: [], gables: [], top: 0 }

  const along = (s: Span) => s.x1 - s.x0 >= s.y1 - s.y0
  const half = (s: Span) => Math.min(s.x1 - s.x0, s.y1 - s.y0) / 2

  /** Lợp một hình, dốc về các cạnh trong `falls`; `rest` là các hình khác để cắt phần diềm chui vào nhà. */
  const lay = (s: Span, lean: Record<Side, boolean>, falls: Side[], eave: Record<Side, number>, others: Span[]) => {
    const low = Object.values(lean).some(Boolean)
    const outer = grow(s, eave)
    const reach = (side: Side) => inward(s, side)
    const limit = low ? LOW_ROOF / slope : Infinity
    const put = (poly: Vec[], gx: number, gy: number, at: number) => {
      if (Math.abs(signedArea(poly)) < 1000) return
      // Trong nhà thì giữ nguyên; phần đua ra ngoài phải chừa chỗ của các hình khác.
      const inside = intersectConvex(poly, ring(s))
      let pieces = subtractConvex([poly], ring(s))
      for (const o of others) pieces = subtractConvex(pieces, ring(o))
      if (inside.length) pieces.push(inside)
      for (const t of taken) pieces = subtractConvex(pieces, ring(t))
      for (const piece of pieces) {
        const rim = piece.map((p, i) => {
          const q = piece[(i + 1) % piece.length]
          return (Object.keys(OUT) as Side[]).some((side) => {
            const d = inward(outer, side)
            return Math.abs(d(p)) < 1 && Math.abs(d(q)) < 1
          })
        })
        shape.faces.push({ poly: piece, gx, gy, at, rim })
        for (const p of piece) shape.top = Math.max(shape.top, at + gx * p.x + gy * p.y)
      }
    }
    for (const side of falls) {
      let poly = ring(outer)
      for (const other of falls) if (other !== side) poly = clipHalf(poly, (p) => reach(other)(p) - reach(side)(p))
      if (limit < Infinity) poly = clipHalf(poly, (p) => limit - reach(side)(p))
      if (poly.length < 3) continue
      const edge = side === 'w' ? -s.x0 : side === 'e' ? s.x1 : side === 'n' ? -s.y0 : s.y1
      put(poly, -OUT[side].x * slope, -OUT[side].y * slope, base + ROOF_THICKNESS + slope * edge)
    }
    if (limit < Infinity) {
      let poly = ring(outer)
      for (const side of falls) poly = clipHalf(poly, (p) => reach(side)(p) - limit)
      if (poly.length >= 3) put(poly, 0, 0, base + ROOF_THICKNESS + LOW_ROOF)
    }
  }

  for (const s of parts) {
    const others = parts.filter((o) => o !== s)
    const lean = leaning(s, taken)
    const free = (Object.keys(OUT) as Side[]).filter((side) => !lean[side])
    const eaves = (span: Record<Side, boolean>): Record<Side, number> => ({
      w: span.w ? 0 : roof.eave, e: span.e ? 0 : roof.eave, n: span.n ? 0 : roof.eave, s: span.s ? 0 : roof.eave,
    })
    const longX = along(s)
    const slopes = free.filter((side) => (longX ? side === 'n' || side === 's' : side === 'w' || side === 'e'))
    const ends: Side[] = longX ? ['w', 'e'] : ['n', 's']

    if (roof.kind !== 'gable' || !slopes.length) {
      if (free.length) lay(s, lean, free, eaves(lean), others)
      if (roof.kind !== 'japanese' || Object.values(lean).some(Boolean)) continue
      const inset = Math.min(GABLET_INSET, half(s) * 0.55)
      if (half(s) - inset < 600 || (longX ? s.x1 - s.x0 : s.y1 - s.y0) < 2 * inset + 2000) continue
    }

    // Phần mái hai dốc: với mái Nhật thì đây là khối nhỏ ở trên, lùi vào so với đầu nhà.
    const inset = roof.kind === 'japanese' ? Math.min(GABLET_INSET, half(s) * 0.55) : 0
    let g = grow(s, longX ? { w: -inset, e: -inset, n: 0, s: 0 } : { w: 0, e: 0, n: -inset, s: -inset })
    const eave = eaves(lean)
    const gabled = new Set(ends.filter((side) => !lean[side]))
    if (roof.kind === 'gable') {
      // Nhánh chữ L, chữ T chỉ chạy tới nóc của khối ngang, không xuyên sang mặt bên kia.
      for (const o of others) {
        if (along(o) === longX || half(o) < half(s) - 5) continue
        const spansIt = longX ? o.y0 <= s.y0 + 5 && o.y1 >= s.y1 - 5 : o.x0 <= s.x0 + 5 && o.x1 >= s.x1 - 5
        if (!spansIt) continue
        const [lo, hi, a, b] = longX ? [s.x0, s.x1, o.x0, o.x1] : [s.y0, s.y1, o.y0, o.y1]
        const middle = (a + b) / 2
        if (Math.abs(lo - a) < 5 && hi > b + 5) {
          g = longX ? { ...g, x0: middle } : { ...g, y0: middle }
          gabled.delete(ends[0])
          eave[ends[0]] = 0
        } else if (Math.abs(hi - b) < 5 && lo < a - 5) {
          g = longX ? { ...g, x1: middle } : { ...g, y1: middle }
          gabled.delete(ends[1])
          eave[ends[1]] = 0
        }
      }
    } else
      for (const side of ends) {
        eave[side] = GABLET_OVERHANG
        // Khối rộng hơn cùng đầu nhà đã có hồi trùm lên hồi này, nên lùi nó vào trong cho khuất.
        const end = inward(s, side)
        const hidden = others.some((o) => {
          if (along(o) !== longX || half(o) < half(s) + 5) return false
          const wider = longX ? o.y0 <= s.y0 + 5 && o.y1 >= s.y1 - 5 : o.x0 <= s.x0 + 5 && o.x1 >= s.x1 - 5
          return wider && Math.abs(end({ x: side === 'w' ? o.x0 : o.x1, y: side === 'n' ? o.y0 : o.y1 })) < 5
        })
        if (!hidden) continue
        gabled.delete(side)
        eave[side] = 0
        g = grow(g, { w: 0, e: 0, n: 0, s: 0, [side]: -600 })
      }
    lay(g, lean, slopes, eave, others)

    const low = Object.values(lean).some(Boolean)
    if (slopes.length < 2) continue
    const rise = Math.min(half(s) * slope, low ? LOW_ROOF : Infinity)
    for (const side of gabled) {
      const [a, b] = longX
        ? [{ x: side === 'w' ? g.x0 : g.x1, y: g.y0 }, { x: side === 'w' ? g.x0 : g.x1, y: g.y1 }]
        : [{ x: g.x0, y: side === 'n' ? g.y0 : g.y1 }, { x: g.x1, y: side === 'n' ? g.y0 : g.y1 }]
      shape.gables.push({ a, b, normal: OUT[side], z0: base, z1: base + rise })
    }
  }
  return shape
}

/** Bày biện nội thất hay đổi hướng nắng không làm đổi mái, nên giữ lại kết quả theo hình tường. */
const cache = new WeakMap<object, { roof: Roof; above: unknown; labels: unknown; shape: RoofShape }>()
export function roofShape(plan: Plan, above: Plan | undefined, roof: Roof | undefined): RoofShape {
  if (!roof || roof.kind === 'flat') return NO_ROOF
  const { shapes, rooms } = derive(plan)
  const upper = above && derive(above).shapes
  const known = cache.get(shapes)
  if (known && known.roof === roof && known.above === upper && known.labels === rooms) return known.shape
  const shape = build(plan, above, roof)
  cache.set(shapes, { roof, above: upper, labels: rooms, shape })
  return shape
}

/** Cao độ điểm cao nhất của căn nhà kể cả mái, tính từ sàn tầng dưới cùng. */
export function houseTop(project: Project): number {
  const heights = elevations(project)
  return Math.max(
    ...project.floors.map((f, i) => heights[i] + Math.max(clearHeight(f), roofShape(f, project.floors[i + 1], project.roof).top)),
  )
}

/** Diện tích mái dốc theo mặt nghiêng, m²; các mái chồng lên nhau được tính theo phần nhìn thấy từ trên. */
export function pitchedArea(project: Project): number {
  if (!isPitched(project)) return 0
  const { pitch, eave } = project.roof!
  return project.floors.reduce((sum, f, i) => {
    const area = spans(f, project.floors[i + 1])
    if (!area || !roofShape(f, project.floors[i + 1], project.roof).faces.length) return sum
    const parts = area.spans.filter((s) => Math.min(s.x1 - s.x0, s.y1 - s.y0) >= MIN_SPAN)
    // Diện tích hợp của các hình đã nới ra bằng phần đua, trừ chỗ tầng trên.
    const wide = parts.map((s) => {
      const lean = leaning(s, area.taken)
      return grow(s, { w: lean.w ? 0 : eave, e: lean.e ? 0 : eave, n: lean.n ? 0 : eave, s: lean.s ? 0 : eave })
    })
    const xs = marks([...wide, ...area.taken].flatMap((s) => [s.x0, s.x1]))
    const ys = marks([...wide, ...area.taken].flatMap((s) => [s.y0, s.y1]))
    const holds = (s: Span, x: number, y: number) => x > s.x0 && x < s.x1 && y > s.y0 && y < s.y1
    let flat = 0
    for (let a = 1; a < xs.length; a++)
      for (let b = 1; b < ys.length; b++) {
        const x = (xs[a] + xs[a - 1]) / 2
        const y = (ys[b] + ys[b - 1]) / 2
        if (wide.some((s) => holds(s, x, y)) && !area.taken.some((s) => holds(s, x, y))) flat += (xs[a] - xs[a - 1]) * (ys[b] - ys[b - 1])
      }
    return sum + flat / 1e6 / Math.cos((pitch * Math.PI) / 180)
  }, 0)
}
