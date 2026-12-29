import { describe, expect, it } from 'vitest'
import { floorOf, FLOORS } from '../editor/floors'
import { parseProject } from '../persist'
import { partsOf } from './catalog'
import { DEFAULT_COST, estimate, estimateCsv } from './cost'
import { furnitureIssues, isStairs, stairVoids } from './furniture'
import { derive } from './plan'
import { subtractConvex } from './region'
import { riserCount, stairLayout, type StairKind } from './stairs'
import { clearHeight, elevations, fitStairs, missingStairs, newFloor, setClearHeight, storeyHeight } from './storeys'
import { facingName, planDirection, sunPosition, sunTimes } from './sun'
import { TEMPLATES } from './templates'
import type { Project, Vec } from './types'
import { signedArea } from './vec'
import { clearance, groundAt, walk, walkStart, walkWorld } from './walk'

const town = () => TEMPLATES.find((t) => t.id === 'nha-pho')!.build()
const area = (pieces: Vec[][]) => pieces.reduce((s, p) => s + Math.abs(signedArea(p)), 0)
const square = (x: number, y: number, w: number, d = w): Vec[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + d }, { x, y: y + d }]
const costOf = (p: Project) => estimate(p, (l) => ({ id: floorOf(l), name: FLOORS[floorOf(l)].label }))

describe('khoét vùng', () => {
  it('phần còn lại đúng bằng phần bị trừ đi', () => {
    expect(area(subtractConvex([square(0, 0, 100)], square(20, 20, 30)))).toBeCloseTo(9100)
    expect(area(subtractConvex([square(0, 0, 100)], square(80, 80, 50)))).toBeCloseTo(9600)
    expect(area(subtractConvex([square(0, 0, 100)], square(20, 20, 30).toReversed()))).toBeCloseTo(9100)
    expect(subtractConvex([square(0, 0, 10)], square(-5, -5, 50))).toEqual([])
  })
  it('không chạm thì giữ nguyên mảnh', () => {
    const piece = square(0, 0, 100)
    expect(subtractConvex([piece], square(200, 0, 50))[0]).toBe(piece)
    expect(subtractConvex([piece], square(100, 0, 50))[0]).toBe(piece)
  })
})

describe('cầu thang', () => {
  it('số bậc theo lệ 4n + 1 và dễ bước', () => {
    for (const h of [2700, 3000, 3150, 3300, 3600, 4000]) {
      expect(riserCount(h) % 4).toBe(1)
      expect(h / riserCount(h)).toBeGreaterThan(145)
      expect(h / riserCount(h)).toBeLessThan(200)
    }
  })
  it.each(['straight', 'u', 'l'] as StairKind[])('thang %s lên đều từng bậc tới sát sàn trên', (kind) => {
    const s = stairLayout(kind, 2900, 2900, 3150)
    const tops = [...s.flights.flatMap((f) => f.steps), ...s.landings].map((x) => x.top).sort((a, b) => a - b)
    expect(tops).toHaveLength(s.risers - 1)
    tops.forEach((t, i) => expect(t).toBeCloseTo((i + 1) * s.rise))
  })
  it('lật gương thì các khối đối xứng', () => {
    const f = { type: 'stair-l', w: 2900, d: 2900, h: 3150 }
    const [a, b] = [partsOf(f), partsOf({ ...f, flip: true })]
    a.forEach((p, i) => expect(b[i].x).toBeCloseTo(-p.x))
  })
})

describe('nhiều tầng', () => {
  it('mẫu nhà phố có thang nối các tầng, không món nào vướng', () => {
    const p = town()
    expect(p.floors).toHaveLength(3)
    expect(missingStairs(p)).toEqual([])
    p.floors.forEach((f, i) => {
      const issues = [...furnitureIssues(f, stairVoids(p.floors[i - 1]))].map(([id, v]) => `${f.furniture.find((x) => x.id === id)!.type}: ${v}`)
      expect(issues).toEqual([])
      expect(derive(f).rooms.every((r) => r.label.name)).toBe(true)
    })
  })
  it('cao độ cộng dồn và thang cao theo tầng', () => {
    const p = town()
    expect(elevations(p)).toEqual([0, storeyHeight(p.floors[0]), storeyHeight(p.floors[0]) + storeyHeight(p.floors[1])])
    const taller = fitStairs(setClearHeight(p.floors[0], 3600))
    expect(clearHeight(taller)).toBe(3600)
    expect(taller.furniture.find(isStairs)!.h).toBe(3750)
    expect(taller.walls.some((w) => w.height < 3000)).toBe(true)
  })
  it('chép tường bao bỏ tường ngăn, cửa đi và đồ đạc', () => {
    const p = town()
    const shell = newFloor(p, p.floors[1], 'shell')
    expect(shell.name).toBe('Tầng 4')
    expect(derive(shell).rooms).toHaveLength(1)
    expect(shell.openings.every((o) => o.kind === 'window')).toBe(true)
    expect(shell.furniture).toEqual([])
    const all = newFloor(p, p.floors[1], 'all')
    const ids = new Set([...p.floors[1].walls, ...p.floors[1].furniture, ...p.floors[1].openings].map((x) => x.id))
    expect([...all.walls, ...all.furniture, ...all.openings].some((x) => ids.has(x.id))).toBe(false)
    expect(derive(all).rooms).toHaveLength(derive(p.floors[1]).rooms.length)
    expect(newFloor(p, p.floors[1], 'empty').walls).toEqual([])
  })
  it('lưu rồi mở lại vẫn nguyên, phần phụ sai thì bỏ', () => {
    const p: Project = { ...town(), site: { north: 370, city: 'danang' }, cost: { scope: 'finish', level: 'good', prices: { paint: 50000, build: -1 } } }
    const back = parseProject(JSON.parse(JSON.stringify(p)))
    expect(back.floors.map((f) => f.furniture.length)).toEqual(p.floors.map((f) => f.furniture.length))
    expect(back.site).toEqual({ north: 10, city: 'danang' })
    expect(back.cost!.prices).toEqual({ paint: 50000 })
    expect(parseProject(JSON.parse(JSON.stringify({ ...p, site: { north: 'x' } }))).site).toBeUndefined()
    expect(() => parseProject(JSON.parse(JSON.stringify({ ...p, floors: [p.floors[0], p.floors[0]] })))).toThrow()
  })
})

describe('nắng', () => {
  const noon = (day: number) => Math.max(...Array.from({ length: 180 }, (_, i) => sunPosition('hanoi', day, 630 + i).altitude))
  it('độ cao giữa trưa ở Hà Nội đúng với thiên văn', () => {
    expect(noon(172)).toBeCloseTo(90 - (23.44 - 21.03), 0)
    expect(noon(356)).toBeCloseTo(90 - 21.03 - 23.44, 0)
    expect(noon(80)).toBeCloseTo(90 - 21.03, 0)
  })
  it('sáng ở phía đông, chiều ở phía tây, mọc lặn khớp chân trời', () => {
    expect(sunPosition('hcm', 80, 8 * 60).azimuth).toBeGreaterThan(80)
    expect(sunPosition('hcm', 80, 8 * 60).azimuth).toBeLessThan(110)
    expect(sunPosition('hcm', 80, 16 * 60).azimuth).toBeGreaterThan(250)
    const { rise, set } = sunTimes('hanoi', 172)
    expect(Math.abs(rise - (5 * 60 + 16))).toBeLessThan(4)
    expect(Math.abs(set - (18 * 60 + 40))).toBeLessThan(4)
    expect(sunPosition('hanoi', 172, rise).altitude).toBeCloseTo(-0.83, 0)
  })
  it('hướng trên bản vẽ xoay theo hướng bắc', () => {
    expect(planDirection(0, 90).x).toBeCloseTo(1)
    expect(facingName(0, { x: 0, y: 1 })).toBe('Nam')
    expect(facingName(90, { x: 0, y: 1 })).toBe('Đông')
    expect(facingName(180, { x: 0, y: 1 })).toBe('Bắc')
  })
})

describe('đi dạo', () => {
  it.each(TEMPLATES.map((t) => [t.id, t] as const))('mẫu %s có chỗ đứng thoáng ở mọi tầng', (_, t) => {
    const p = t.build()
    p.floors.forEach((_f, i) => {
      const at = walkStart(p, i)
      expect(clearance(walkWorld(p), at, at.z)).toBeGreaterThan(190)
      expect(groundAt(walkWorld(p), at, at.z)).toBeCloseTo(at.z)
    })
  })
  it('không đi xuyên tường dù đi hướng nào', () => {
    const p = town()
    const world = walkWorld(p)
    const from = walkStart(p, 1)
    for (let a = 0; a < 16; a++) {
      let at = { ...from }
      for (let i = 0; i < 400; i++) {
        at = { ...at, ...walk(world, at, { x: 28 * Math.cos((a * Math.PI) / 8), y: 28 * Math.sin((a * Math.PI) / 8) }) }
        at.z = groundAt(world, at, at.z)
        expect(clearance(world, at, at.z)).toBeGreaterThanOrEqual(0)
      }
      // Ban công có lan can nên không rơi xuống đất.
      expect(at.z).toBeGreaterThan(1000)
    }
  })
  it('leo thang từ tầng một lên tầng ba', () => {
    const p = town()
    const world = walkWorld(p)
    const heights = elevations(p)
    let at = { x: 0, y: 0, z: 0 }
    const go = (to: Vec) => {
      for (let i = 0; i < 600; i++) {
        const [dx, dy] = [to.x - at.x, to.y - at.y]
        const l = Math.hypot(dx, dy)
        if (l < 30) return
        const next = walk(world, at, { x: (dx / l) * 28, y: (dy / l) * 28 })
        at = { ...next, z: groundAt(world, next, at.z) }
      }
      throw new Error(`kẹt ở ${Math.round(at.x)}, ${Math.round(at.y)}, ${Math.round(at.z)}`)
    }
    for (const level of [0, 1]) {
      const f = p.floors[level].furniture.find(isStairs)!
      const a = (f.angle * Math.PI) / 180
      const place = (q: Vec) => ({ x: f.x + q.x * Math.cos(a) - q.y * Math.sin(a), y: f.y + q.x * Math.sin(a) + q.y * Math.cos(a) })
      const path = stairLayout('u', f.w, f.d, f.h).path
      const start = place({ x: path[0].x, y: path[0].y + 400 })
      if (!level) at = { ...start, z: heights[0] }
      go(start)
      path.slice(0, -1).forEach((q) => go(place(q)))
      go(place({ x: path[3].x, y: path[3].y + 400 }))
      expect(at.z).toBeCloseTo(heights[level + 1])
    }
  })
})

describe('dự toán', () => {
  it('tổng bằng tổng các dòng, giá tự nhập ghi đè giá gợi ý', () => {
    const p = town()
    const e = costOf(p)
    const lines = e.groups.flatMap((g) => g.lines)
    expect(e.total).toBe(lines.reduce((s, l) => s + l.total, 0))
    expect(lines.every((l) => l.price > 0 && Number.isFinite(l.total))).toBe(true)
    expect(lines.find((l) => l.key === 'stair-step')!.quantity).toBe(2 * riserCount(3150))
    const custom = costOf({ ...p, cost: { ...DEFAULT_COST, prices: { paint: 0 } } })
    expect(custom.groups.flatMap((g) => g.lines).find((l) => l.key === 'paint')).toMatchObject({ price: 0, total: 0, custom: true })
  })
  it('diện tích sàn nhà phố khớp phép tính tay', () => {
    // Hai tầng 5 × 12,5 và một tum 5 × 6,3, đo theo tim tường, cộng nửa bề dày tường bao.
    const byHand = (5.22 * 12.72 * 2 + 5.22 * 6.52)
    expect(Math.abs(costOf(town()).floorArea - byHand)).toBeLessThan(1.5)
  })
  it('bảng tính đủ cột trên mọi dòng', () => {
    const rows = estimateCsv(costOf(town())).split('\r\n')
    expect(rows.every((r) => r.split(';').length === 6)).toBe(true)
  })
})
