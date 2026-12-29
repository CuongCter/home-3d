import { describe, expect, it } from 'vitest'
import { floorOf, FLOORS } from '../editor/floors'
import { parseProject } from '../persist'
import { CATALOG } from './catalog'
import { estimate } from './cost'
import { frontElevation } from './elevation'
import { derive } from './plan'
import { junctionFills, outwardNormal } from './solids'
import { missingStairs } from './storeys'
import { STYLE_TEMPLATES } from './styleTemplates'
import { signedArea } from './vec'

const byId = (id: string) => STYLE_TEMPLATES.find((t) => t.id === id)!.build()
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

describe.each(STYLE_TEMPLATES)('mẫu theo phong cách: $name', ({ build }) => {
  it('lưu rồi mở lại giữ nguyên mái, màu cửa và kiểu kính ở mọi tầng', () => {
    const project = build()
    const opened = parseProject(copy(project))
    expect(opened.roof).toEqual(project.roof)
    expect(opened.trim).toBe(project.trim)
    opened.floors.forEach((f, i) => {
      expect(f.openings).toEqual(project.floors[i].openings)
      expect(f.furniture).toEqual(project.floors[i].furniture)
      expect(f.labels.map((l) => !!l.roofed)).toEqual(project.floors[i].labels.map((l) => !!l.roofed))
    })
  })

  it('có thang lên mọi tầng, vẽ được mặt tiền và tính được chi phí', () => {
    const project = build()
    expect(missingStairs(project)).toEqual([])
    const front = frontElevation(project)
    expect(front.pieces.length).toBeGreaterThan(40)
    expect(front.w).toBeGreaterThan(8000)
    expect(front.w).toBeLessThan(24000)
    for (const p of front.pieces) for (const q of p.points) expect(Number.isFinite(q.x) && Number.isFinite(q.y)).toBe(true)
    const cost = estimate(project, (l) => ({ id: floorOf(l), name: FLOORS[floorOf(l)].label }))
    expect(cost.total).toBeGreaterThan(5e8)
    expect(cost.groups.flatMap((g) => g.lines).filter((l) => !(l.price > 0)).map((l) => l.name)).toEqual([])
  })
})

describe('đọc tệp có thông tin mặt ngoài sai', () => {
  it('mái và màu lạ thì bỏ qua, số quá đà thì kéo về giới hạn', () => {
    const p = copy(byId('nhat-ban'))
    expect(parseProject({ ...p, roof: { kind: 'vom', pitch: 30, eave: 500, color: '#000000' }, trim: 'url(x)' })).toMatchObject({ roof: undefined, trim: undefined })
    expect(parseProject({ ...p, roof: { kind: 'hip', pitch: 89, eave: 90000, color: '#33393e' } }).roof).toMatchObject({ pitch: 60, eave: 2000 })
    const odd = copy(p)
    ;(odd.floors[0].openings[0] as { pattern: string }).pattern = 'la'
    expect(parseProject(odd).floors[0].openings[0].pattern).toBeUndefined()
  })
})

it('tường nhà quay ra vườn được coi là mặt ngoài, để tự ẩn khi nhìn vào', () => {
  const plan = byId('nhat-ban').floors[0]
  const { shapes, rooms } = derive(plan)
  const west = [...shapes.values()].find((s) => s.a.x === 0 && s.b.x === 0 && Math.min(s.a.y, s.b.y) === 4300)!
  expect(outwardNormal(west, rooms)).toMatchObject({ x: -1 })
})

it('chỗ lan can nối vào tường cao được lấp kín phía trên', () => {
  const plan = byId('chau-au').floors[1]
  const { shapes } = derive(plan)
  const fills = [...junctionFills(plan, shapes).values()].flat()
  // Hai đầu lan can ban công, mỗi đầu một mẩu tam giác từ tim tường ra tới mép ngoài.
  expect(fills.map((p) => [p.z0, p.z1, Math.abs(signedArea(p.poly))])).toEqual([[1100, 3300, 6050], [1100, 3300, 6050]])
})

it('món nội thất nào cũng có giá gợi ý, trừ xe cộ, cây cảnh và cầu thang', () => {
  const p = byId('nhat-ban')
  const plan = p.floors[0]
  const one = plan.furniture[0]
  const free = CATALOG.filter((c) => !c.stairs && !['motorbike', 'car', 'plant'].includes(c.type)).filter((c) => {
    const e = estimate({ ...p, floors: [{ ...plan, furniture: [{ ...one, type: c.type }] }] }, (l) => ({ id: floorOf(l), name: '' }))
    return !e.groups.some((g) => g.lines.some((l) => l.key === `item-${c.type}`))
  })
  expect(free.map((c) => c.type)).toEqual([])
})
