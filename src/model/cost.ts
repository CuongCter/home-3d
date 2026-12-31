import { CATALOG, catalogItem } from './catalog'
import { isStairs } from './furniture'
import { derive } from './plan'
import { pitchedArea } from './roof'
import { isOutdoors, sideRooms } from './solids'
import { stairLayout } from './stairs'
import { clearHeight } from './storeys'
import type { CostLevel, CostSettings, FloorId, Plan, Project, RoomLabel } from './types'
import { signedArea } from './vec'

export const DEFAULT_COST: CostSettings = { scope: 'build', level: 'mid', prices: {} }

export type CostUnit = 'm²' | 'm' | 'bậc' | 'bộ' | 'cái'
export interface CostLine {
  /** Khóa của đơn giá. */
  key: string
  name: string
  /** Cách ra khối lượng, khi con số không hiển nhiên. */
  note?: string
  unit: CostUnit
  quantity: number
  price: number
  custom: boolean
  total: number
}
export interface CostGroup {
  name: string
  lines: CostLine[]
  total: number
}
export interface Estimate {
  groups: CostGroup[]
  total: number
  /** Tổng diện tích sàn xây dựng, m². */
  floorArea: number
}

/**
 * Đơn giá gợi ý ở mức trung bình, đồng. Phần xây thô theo mức báo chí nêu cuối 2026
 * (3,5 tới 4,5 triệu đồng/m²); các dòng còn lại là ước lượng để có điểm bắt đầu,
 * người dùng thay bằng báo giá thật.
 */
const PRICES: Record<string, number> = {
  build: 4_000_000, labour: 900_000, electric: 250_000, ceiling: 180_000,
  'floor-star': 450_000, 'floor-rings': 450_000, 'floor-checks': 260_000, 'floor-planks': 380_000, 'floor-walnut': 480_000,
  'floor-herringbone': 520_000, 'floor-terracotta': 220_000, 'floor-bevel': 260_000, 'floor-plain': 240_000, 'floor-cement': 200_000,
  'floor-tatami': 700_000, 'floor-marble': 900_000, 'floor-stone': 350_000, 'floor-grass': 60_000, 'floor-gravel': 180_000,
  paint: 45_000, facade: 65_000, 'bath-wall': 260_000,
  'door-in': 4_500_000, 'door-out': 2_800_000, window: 2_400_000,
  'stair-step': 650_000, 'stair-rail': 1_400_000,
}
const ITEMS: Record<string, number> = {
  sofa3: 12e6, sofa2: 9e6, sofaL: 19e6, armchair: 5e6, coffee: 2.5e6, tv: 16e6, bookcase: 3.5e6, altar: 15e6, rug: 1.8e6, lamp: 1.2e6,
  bed2: 9e6, bed18: 11e6, bed1: 5.5e6, wardrobe: 9e6, nightstand: 1.2e6, dresser: 4e6, desk: 2.8e6, office: 2.2e6,
  base: 4.2e6, sink: 5.5e6, stove: 9e6, upper: 3.2e6, fridge: 12e6, dining4: 4.5e6, dining6: 7e6, round: 4e6, chair: 0.8e6,
  toilet: 4.5e6, basin: 3e6, tub: 12e6, shower: 7.5e6, washer: 8e6, shoes: 2.5e6,
  'sofa-classic': 28e6, fireplace: 22e6, chandelier: 6e6, fan: 3.2e6, curtain: 2.4e6, daybed: 14e6, chabudai: 3e6, zabuton: 0.35e6, screen: 3.5e6,
  'bed-canopy': 18e6, futon: 3.5e6, island: 16e6, stool: 1.1e6,
  tree: 6e6, palm: 2.5e6, pine: 9e6, bamboo: 1.2e6, hedge: 1.4e6, flowers: 1.5e6, pool: 320e6, pond: 28e6, lantern: 3e6, rocks: 2.5e6, stepping: 0.9e6,
  lounger: 2.6e6, parasol: 3.8e6, column: 5.5e6, post: 1.8e6,
}
/** Tủ bếp bán theo mét dài. */
const BY_LENGTH = new Set(['base', 'sink', 'stove', 'upper'])
const LEVEL: Record<CostLevel, number> = { basic: 0.7, mid: 1, good: 1.6 }
const BUILD_LEVEL: Record<CostLevel, number> = { basic: 3_500_000, mid: 4_000_000, good: 4_500_000 }

const FOUNDATION = 0.4
const ROOF = 0.5
/** Mái dốc lợp ngói trên kèo, tính trên diện tích mặt nghiêng. */
const PITCHED_ROOF = 0.7
const YARD = 0.5
/** Vườn cỏ, sỏi, đá thì không có phần xây, chỉ tính vật liệu trải mặt. */
const GARDEN = new Set<FloorId | undefined>(['grass', 'gravel', 'stone'])
const TILE_HEIGHT = 2400

export function suggestedPrice(key: string, level: CostLevel): number {
  if (key === 'build') return BUILD_LEVEL[level]
  const base = key.startsWith('item-') ? ITEMS[key.slice(5)] : PRICES[key]
  return Math.round(((base ?? 0) * LEVEL[level]) / 1000) * 1000
}

const ringArea = (poly: { x: number; y: number }[]) => Math.abs(signedArea(poly)) / 1e6

/** Diện tích sàn xây dựng gồm cả tường bao; sân, ban công và sân thượng tính riêng. */
export function floorAreas(plan: Plan): { inside: number; outside: number } {
  const { shapes, rooms } = derive(plan)
  let inside = 0
  let outside = 0
  for (const r of rooms) {
    if (isOutdoors(r)) outside += GARDEN.has(r.label.floor) ? 0 : r.area / 1e6
    else inside += r.area / 1e6
  }
  for (const s of shapes.values()) {
    const { left, right } = sideRooms(s, rooms)
    if (!isOutdoors(left) || !isOutdoors(right)) inside += ringArea(s.outline)
  }
  return { inside, outside }
}

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })

export function estimate(project: Project, floorName: (label: RoomLabel) => { id: FloorId; name: string }): Estimate {
  const { scope, level, prices } = project.cost ?? DEFAULT_COST
  const line = (key: string, name: string, unit: CostUnit, quantity: number, note?: string): CostLine | null => {
    if (quantity <= 0) return null
    const custom = Object.hasOwn(prices, key)
    const price = custom ? prices[key] : suggestedPrice(key, level)
    // Làm tròn khối lượng trước rồi mới nhân, để cộng tay từ bảng cũng ra đúng.
    const q = unit === 'm²' || unit === 'm' ? Math.round(quantity * 10) / 10 : quantity
    return { key, name, unit, quantity: q, price, custom, total: Math.round(q * price), note }
  }

  const areas = project.floors.map(floorAreas)
  const inside = areas.reduce((s, a) => s + a.inside, 0)
  const outside = areas.reduce((s, a) => s + a.outside, 0)
  const ground = areas[0]?.inside ?? 0
  // Phần mái là chỗ đất xây mà phía trên không phải sân thượng.
  const roof = Math.max(0, ground - areas.slice(1).reduce((s, a) => s + a.outside, 0))
  const tiled = pitchedArea(project)
  const roofing = tiled ? tiled * PITCHED_ROOF : roof * ROOF
  const built = inside + ground * FOUNDATION + roofing + outside * YARD

  const floors = new Map<string, { name: string; area: number }>()
  const items = new Map<string, number>()
  let [paint, facade, tiles, ceiling, doorsIn, doorsOut, windows, steps, rail] = [0, 0, 0, 0, 0, 0, 0, 0, 0]

  for (const plan of project.floors) {
    const { shapes, rooms } = derive(plan)
    for (const r of rooms) {
      const f = floorName(r.label)
      const known = floors.get(f.id)
      floors.set(f.id, { name: f.name, area: (known?.area ?? 0) + r.area / 1e6 })
      if (!isOutdoors(r)) ceiling += r.area / 1e6
    }
    const top = clearHeight(plan)
    for (const s of shapes.values()) {
      const { left, right } = sideRooms(s, rooms)
      const onWall = plan.openings.filter((o) => o.wallId === s.wall.id)
      const length = Math.max(0, s.clear[1] - s.clear[0])
      const covered = (limit: number) =>
        Math.max(0, length * Math.min(limit, s.wall.height) -
          onWall.reduce((a, o) => a + o.width * Math.max(0, Math.min(limit, o.sill + o.height) - Math.min(limit, o.sill)), 0)) / 1e6
      for (const side of [left, right]) {
        const whole = covered(Infinity)
        if (isOutdoors(side)) facade += whole
        else if (side!.label.kind === 'bath') {
          const tiled = covered(TILE_HEIGHT)
          tiles += tiled
          paint += whole - tiled
        } else paint += whole
      }
      const outer = isOutdoors(left) || isOutdoors(right)
      for (const o of onWall) {
        const area = (o.width * o.height) / 1e6
        if (o.kind === 'window') windows += area
        else if (o.style === 'open') continue
        else if (outer || s.wall.height < top) doorsOut += area
        else doorsIn += 1
      }
    }
    for (const f of plan.furniture) {
      if (isStairs(f)) {
        const stair = stairLayout(catalogItem(f.type).stairs!, f.w, f.d, f.h)
        steps += stair.risers
        rail += stair.flights.reduce((m, x) => m + Math.hypot(x.steps.length * x.going, x.steps.length * stair.rise), 0) / 1000
      } else if (ITEMS[f.type]) items.set(f.type, (items.get(f.type) ?? 0) + (BY_LENGTH.has(f.type) ? f.w / 1000 : 1))
    }
  }

  const goods = (bath: boolean) =>
    CATALOG.filter((c) => items.has(c.type) && (c.group === 'bath') === bath).map((c) =>
      line(`item-${c.type}`, c.name, BY_LENGTH.has(c.type) ? 'm' : 'cái', items.get(c.type)!),
    )
  const m = (n: number) => number.format(n)
  const groups: [string, (CostLine | null)[]][] = [
    scope === 'build'
      ? ['Xây dựng', [
          line('build', 'Phần thô và nhân công hoàn thiện', 'm²', built,
            `Sàn ${m(inside)} + móng ${m(ground * FOUNDATION)} + mái ${tiled ? 'dốc ' : ''}${m(roofing)}${outside ? ` + sân, ban công ${m(outside * YARD)}` : ''}`),
        ]]
      : ['Nhân công', [line('labour', 'Nhân công hoàn thiện', 'm²', inside)]],
    ['Vật tư hoàn thiện', [
      ...[...floors].map(([id, f]) => line(`floor-${id}`, `Sàn ${f.name.toLowerCase()}`, 'm²', f.area)),
      line('bath-wall', 'Gạch ốp tường vệ sinh', 'm²', tiles, 'Ốp cao 2,4 m'),
      line('paint', 'Sơn tường trong nhà', 'm²', paint),
      line('facade', 'Sơn tường ngoài trời', 'm²', facade),
      line('ceiling', 'Trần thạch cao', 'm²', ceiling),
      line('electric', 'Đèn, công tắc, ổ cắm', 'm²', inside),
    ]],
    ['Cửa và cầu thang', [
      line('door-in', 'Cửa đi trong nhà', 'bộ', doorsIn),
      line('door-out', 'Cửa đi ra ngoài, cổng', 'm²', doorsOut),
      line('window', 'Cửa sổ', 'm²', windows),
      line('stair-step', 'Đá ốp bậc cầu thang', 'bậc', steps),
      line('stair-rail', 'Lan can cầu thang', 'm', rail),
    ]],
    ['Thiết bị vệ sinh, giặt', goods(true)],
    ['Nội thất', goods(false)],
  ]
  const done = groups
    .map(([name, lines]): CostGroup => {
      const kept = lines.filter((l) => l !== null)
      return { name, lines: kept, total: kept.reduce((s, l) => s + l.total, 0) }
    })
    .filter((g) => g.lines.length)
  return { groups: done, total: done.reduce((s, g) => s + g.total, 0), floorArea: inside }
}

/** Bảng tính mở được bằng Excel bản tiếng Việt: ngăn cách bằng chấm phẩy, dấu phẩy thập phân. */
export function estimateCsv(e: Estimate): string {
  const cell = (x: string | number) => {
    const text = typeof x === 'number' ? String(x).replace('.', ',') : x
    return /[;"\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
  }
  const rows: (string | number)[][] = [
    ['Nhóm', 'Hạng mục', 'Đơn vị', 'Khối lượng', 'Đơn giá', 'Thành tiền'],
    ...e.groups.flatMap((g) => g.lines.map((l) => [g.name, l.name, l.unit, l.quantity, l.price, l.total])),
    ['', 'Tổng cộng', '', '', '', e.total],
  ]
  return rows.map((r) => r.map(cell).join(';')).join('\r\n')
}
