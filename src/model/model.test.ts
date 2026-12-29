import { describe, expect, it } from 'vitest'
import { formatArea, formatLength, parseLength } from './format'
import { CATALOG, catalogItem } from './catalog'
import {
  addFurniture, corners, createFurniture, duplicateFurniture, furnitureIssues, resizeFurniture, snapFurniture, updateFurniture, stairVoids,
} from './furniture'
import {
  addOpening, addWall, deleteWall, derive, movePoints, normalize, openingIssue, rigidPoints, setWallLength, updateLabel,
} from './plan'
import { TEMPLATES } from './templates'
import { snapPoint } from './snap'
import { planBounds } from '../editor/PlanShapes'
import { layoutSheet, PX, TITLE_HEIGHT } from '../export/layout'
import { parseProject } from '../persist'
import { roomContains } from './rooms'
import { outwardNormal, sideRooms, wallPrisms, type Prism } from './solids'
import { emptyPlan, type Opening, type Plan, type Vec } from './types'
import { dist, signedArea } from './vec'

const v = (x: number, y: number): Vec => ({ x, y })
const T = { thickness: 200, height: 3000 }

function draw(plan: Plan, ...path: Vec[]): Plan {
  for (let i = 1; i < path.length; i++) plan = addWall(plan, path[i - 1], path[i], T)
  return plan
}
const box = (w: number, h: number, x = 0, y = 0, plan = emptyPlan()) =>
  draw(plan, v(x, y), v(x + w, y), v(x + w, y + h), v(x, y + h), v(x, y))
const areas = (p: Plan) => derive(p).rooms.map((r) => Math.round(r.area / 1e4) / 100).sort((a, b) => a - b)
const door = (wallId: string, offset: number, width = 900): Opening => ({
  id: `d${offset}`, wallId, kind: 'door', style: 'single', offset, width, height: 2200, sill: 0, hinge: 'a', side: 1,
})
const wallBetween = (p: Plan, a: Vec, b: Vec) =>
  p.walls.find((w) => {
    const [s, e] = [p.points[w.a], p.points[w.b]]
    return (dist(s, a) < 1 && dist(e, b) < 1) || (dist(s, b) < 1 && dist(e, a) < 1)
  })!
const centerOf = (p: Plan, o: Opening) => {
  const s = derive(p).shapes.get(o.wallId)!
  return v(s.a.x + s.dir.x * o.offset, s.a.y + s.dir.y * o.offset)
}

describe('phòng', () => {
  it('tính diện tích thông thủy, trừ bề dày tường', () => {
    const p = box(4000, 3000)
    expect(Object.keys(p.points)).toHaveLength(4)
    expect(areas(p)).toEqual([10.64]) // 3,8 × 2,8
    expect(derive(p).rooms[0].size!.map(Math.round)).toEqual([3800, 2800])
  })

  it('cho kết quả như nhau dù vẽ theo chiều nào', () => {
    expect(areas(draw(emptyPlan(), v(0, 0), v(0, 3000), v(4000, 3000), v(4000, 0), v(0, 0)))).toEqual([10.64])
  })

  it('chưa khép kín thì chưa có phòng', () => {
    expect(derive(draw(emptyPlan(), v(0, 0), v(4000, 0), v(4000, 3000))).rooms).toHaveLength(0)
  })

  it('vách ngăn chữ T chia thành hai phòng', () => {
    const p = addWall(box(4000, 3000), v(1500, 0), v(1500, 3000), T)
    expect(p.walls).toHaveLength(7)
    expect(areas(p)).toEqual([3.64, 6.44])
  })

  it('hai vách cắt nhau chữ thập tạo bốn phòng', () => {
    let p = addWall(box(4000, 4000), v(2000, 0), v(2000, 4000), T)
    p = addWall(p, v(0, 2000), v(4000, 2000), T)
    expect(derive(p).rooms).toHaveLength(4)
    expect(p.walls).toHaveLength(12)
  })

  it('tường cụt không làm hỏng phòng', () => {
    const p = addWall(box(4000, 3000), v(2000, 0), v(2000, 1500), T)
    expect(derive(p).rooms).toHaveLength(1)
    expect(derive(p).rooms[0].size!.map(Math.round)).toEqual([3800, 2800])
  })

  it('khối rời nằm giữa phòng được trừ khỏi diện tích', () => {
    const p = box(1000, 1000, 3000, 3000, box(8000, 8000))
    expect(areas(p)).toEqual([0.64, 59.4]) // 7,8² − 1,2²
  })

  it('phòng chữ L đặt nhãn bên trong phòng và không báo kích thước chữ nhật', () => {
    const p = draw(emptyPlan(), v(0, 0), v(6000, 0), v(6000, 2000), v(2000, 2000), v(2000, 6000), v(0, 6000), v(0, 0))
    const [room] = derive(p).rooms
    expect(room.size).toBeNull()
    expect(room.center.x < 1900 || room.center.y < 1900).toBe(true)
  })

  it('giữ tên phòng khi ngăn, gộp rồi ngăn lại', () => {
    let p = addWall(box(6000, 3000), v(2000, 0), v(2000, 3000), T)
    const big = derive(p).rooms.find((r) => r.area > 8e6)!
    p = updateLabel(p, big.label.id, { name: 'Khách' })
    p = deleteWall(p, wallBetween(p, v(2000, 0), v(2000, 3000)).id)
    expect(derive(p).rooms).toHaveLength(1)
    p = addWall(p, v(2000, 0), v(2000, 3000), T)
    expect(derive(p).rooms.find((r) => r.area > 8e6)!.label.name).toBe('Khách')
  })
})

describe('tường', () => {
  it('nối góc kín: tổng diện tích các tường bằng vành khung', () => {
    const total = [...derive(box(4000, 3000)).shapes.values()].reduce((s, w) => s + Math.abs(signedArea(w.outline)), 0)
    expect(total).toBeCloseTo(4200 * 3200 - 3800 * 2800, 0)
  })

  it('tường dày nối thẳng tường mỏng ở góc nhà không bị khuyết', () => {
    const thick = { thickness: 220, height: 3000 }
    const thin = { thickness: 110, height: 3000 }
    let p = emptyPlan()
    const house = [v(0, 0), v(5000, 0), v(5000, 4000), v(0, 4000), v(0, 0)]
    for (let i = 1; i < house.length; i++) p = addWall(p, house[i - 1], house[i], thick)
    const porch = [v(2000, 0), v(2000, -1500), v(5000, -1500), v(5000, 0)]
    for (let i = 1; i < porch.length; i++) p = addWall(p, porch[i - 1], porch[i], thin)
    const walls = [...derive(p).shapes.values()].reduce((s, w) => s + Math.abs(signedArea(w.outline)), 0)
    const rooms = derive(p).rooms.reduce((s, r) => s + r.area, 0)
    // Hình bao ngoài: thân nhà 5,22 × 4,22 cộng ban công nhô lên trên mép tường dày.
    expect(walls + rooms).toBeCloseTo(5220 * 4220 + 3110 * (1500 + 55 - 110), 0)
  })

  it('vẽ đè lên tường có sẵn không tạo tường trùng', () => {
    const p = addWall(box(4000, 3000), v(1000, 0), v(3000, 0), T)
    expect(p.walls).toHaveLength(6)
    expect(areas(p)).toEqual([10.64])
  })

  it('xóa vách thì nối lại tường ngoài và giữ cửa đúng chỗ', () => {
    let p = addWall(box(4000, 3000), v(1500, 0), v(1500, 3000), T)
    p = addOpening(p, door(wallBetween(p, v(1500, 0), v(4000, 0)).id, 1000))
    const before = centerOf(p, p.openings[0])
    p = deleteWall(p, wallBetween(p, v(1500, 0), v(1500, 3000)).id)
    expect(p.walls).toHaveLength(4)
    expect(dist(centerOf(p, p.openings[0]), before)).toBeLessThan(1)
  })

  it('cắt tường thì cửa ở nửa sau vẫn đúng chỗ', () => {
    let p = box(6000, 3000)
    p = addOpening(p, door(wallBetween(p, v(0, 0), v(6000, 0)).id, 4500))
    const before = centerOf(p, p.openings[0])
    p = addWall(p, v(2000, 0), v(2000, 3000), T)
    expect(dist(centerOf(p, p.openings[0]), before)).toBeLessThan(1)
  })

  it('đổi chiều dài giữ phòng vuông vức', () => {
    let p = box(4000, 3000)
    p = setWallLength(p, wallBetween(p, v(0, 0), v(4000, 0)).id, 5000)
    expect(derive(p).rooms[0].size!.map(Math.round)).toEqual([4800, 2800])
  })

  it('kéo tường ngoài gồm nhiều đoạn thẳng hàng đi cùng nhau', () => {
    let p = addWall(box(4000, 3000), v(1500, 0), v(1500, 3000), T)
    const w = wallBetween(p, v(0, 0), v(1500, 0))
    p = normalize(movePoints(p, rigidPoints(p, [w.a, w.b], v(0, 1)), v(0, -1000)))
    expect(areas(p)).toEqual([4.94, 8.74])
  })
})

describe('cửa', () => {
  it('báo cửa chồng nhau và cửa rộng hơn tường', () => {
    let p = box(4000, 3000)
    const id = p.walls[0].id
    p = addOpening(p, door(id, 1000))
    expect(openingIssue(p, door(id, 1500))).toBe('overlap')
    expect(openingIssue(p, door(id, 2500))).toBeNull()
    expect(openingIssue(p, door(id, 2000, 3900))).toBe('too-wide')
  })
})

describe('khối 3D', () => {
  const volume = (list: Prism[]) => list.reduce((s, p) => s + Math.abs(signedArea(p.poly)) * (p.z1 - p.z0), 0)
  const plan = box(4000, 3000)
  const shape = derive(plan).shapes.get(plan.walls[0].id)!
  const solid = Math.abs(signedArea(shape.outline)) * 3000

  it('tường đặc giữ nguyên thể tích', () => {
    expect(volume(wallPrisms(shape, []))).toBeCloseTo(solid, -3)
  })
  it('trừ đúng lỗ cửa đi và cửa sổ', () => {
    const win: Opening = { ...door(shape.wall.id, 2800, 1000), kind: 'window', sill: 900, height: 1400 }
    const prisms = wallPrisms(shape, [win, door(shape.wall.id, 1000)])
    expect(volume(prisms)).toBeCloseTo(solid - 900 * 2200 * 200 - 1000 * 1400 * 200, -3)
  })
  it('cửa cao hơn tường thì không còn lanh tô', () => {
    const prisms = wallPrisms(shape, [{ ...door(shape.wall.id, 2000), height: 5000 }])
    expect(prisms).toHaveLength(2)
  })
  it('cắt ngang ở 1,2 m', () => {
    const prisms = wallPrisms(shape, [door(shape.wall.id, 1000)], 1200)
    expect(Math.max(...prisms.map((p) => p.z1))).toBe(1200)
  })
  it('tường ngoài có hướng quay ra, vách ngăn thì không', () => {
    const p = addWall(box(4000, 3000), v(1500, 0), v(1500, 3000), T)
    const { shapes, rooms } = derive(p)
    const normal = (a: Vec, b: Vec) => outwardNormal(shapes.get(wallBetween(p, a, b).id)!, rooms)
    expect(normal(v(0, 0), v(1500, 0))!.y).toBeCloseTo(-1)
    expect(normal(v(4000, 3000), v(1500, 3000))!.y).toBeCloseTo(1)
    expect(normal(v(1500, 0), v(1500, 3000))).toBeNull()
  })
})

describe('bắt dính', () => {
  const opt = { tol: 100, grid: 50 }
  it('ưu tiên góc tường', () => {
    expect(snapPoint(box(4000, 3000), v(3950, 40), opt)).toMatchObject({ p: v(4000, 0), on: 'point' })
  })
  it('khóa phương ngang và làm tròn chiều dài', () => {
    expect(snapPoint(emptyPlan(), v(3612, 90), { ...opt, from: v(0, 0) }).p).toEqual(v(3600, 0))
  })
  it('gặp tường thì dừng đúng tim tường', () => {
    const s = snapPoint(box(4000, 3000), v(3960, 1530), { ...opt, from: v(0, 1500) })
    expect(s).toMatchObject({ p: v(4000, 1500), on: 'wall' })
  })
  it('gióng thẳng hàng với góc khác', () => {
    const s = snapPoint(box(4000, 3000), v(4040, 5000), { ...opt, from: v(1000, 5000) })
    expect(s.p).toEqual(v(4000, 5000))
    expect(s.guides).toHaveLength(1)
  })
})

describe('nội thất', () => {
  // Phòng 4 × 3 m tim tường, tường 200: mặt trong nằm ở 100..3900 × 100..2900.
  const room = box(4000, 3000)
  const opt = { tol: 150, grid: 50 }
  const put = (p: Plan, type: string, x: number, y: number, angle = 0) => {
    const f = createFurniture(type, v(x, y), angle)
    return { plan: addFurniture(p, f), f }
  }

  it('mọi món trong danh mục nằm gọn trong kích thước khai báo', () => {
    for (const c of CATALOG)
      for (const p of c.parts(c.w, c.d, c.h)) {
        expect(p.w > 0 && p.d > 0 && p.h > 0, `${c.type} có khối rỗng`).toBe(true)
        expect(Math.abs(p.x) + p.w / 2, `${c.type} thò theo x`).toBeLessThanOrEqual(c.w / 2 + 1)
        // Tay nắm được phép thò ra trước một chút.
        expect(Math.abs(p.y) + p.d / 2, `${c.type} thò theo y`).toBeLessThanOrEqual(c.d / 2 + 30)
        expect(p.z).toBeGreaterThanOrEqual(0)
      }
  })

  it('áp lưng vào tường và quay mặt vào phòng ở cả bốn phía', () => {
    const sofa = createFurniture('sofa2', v(0, 0))
    const at = (x: number, y: number) => snapFurniture(room, sofa, v(x, y), opt)
    expect(at(2000, 480)).toMatchObject({ y: 100 + 425, angle: 0 })
    expect(at(2000, 2500)).toMatchObject({ y: 2900 - 425, angle: 180 })
    expect(at(500, 1500)).toMatchObject({ x: 100 + 425, angle: 270 })
    expect(at(3500, 1500)).toMatchObject({ x: 3900 - 425, angle: 90 })
  })

  it('kê vào góc phòng thì sát cả hai tường và không bị cảnh báo', () => {
    const f = snapFurniture(room, createFurniture('wardrobe', v(0, 0)), v(850, 350), opt)
    expect(f).toMatchObject({ x: 100 + 800, y: 100 + 300 })
    expect(furnitureIssues(addFurniture(room, f)).size).toBe(0)
  })

  it('tủ bếp tự áp sát tủ bên cạnh', () => {
    const { plan, f } = put(room, 'base', 1000, 400)
    const next = snapFurniture(plan, createFurniture('sink', v(0, 0)), v(f.x + 1080, 420), opt)
    expect(next).toMatchObject({ x: 1000 + 600 + 400, y: 400 })
  })

  it('Alt tắt bắt dính', () => {
    expect(snapFurniture(room, createFurniture('chair', v(0, 0)), v(1234, 1233), { ...opt, off: true })).toMatchObject({ x: 1234, y: 1233 })
  })

  it('báo chồng nhau, lấn tường, nhưng cho đẩy ghế vào bàn và trải thảm', () => {
    let { plan, f } = put(room, 'dining4', 2000, 1500)
    expect(furnitureIssues(plan).size).toBe(0)
    plan = put(put(plan, 'chair', 2000, 1800).plan, 'rug', 2000, 1500).plan
    expect(furnitureIssues(plan).size).toBe(0)
    const plant = put(plan, 'plant', 1500, 1500)
    expect(furnitureIssues(plant.plan).get(plant.f.id)).toBe('overlap')
    expect(furnitureIssues(plant.plan).get(f.id)).toBe('overlap')
    const stuck = put(room, 'fridge', 300, 1500)
    expect(furnitureIssues(stuck.plan).get(stuck.f.id)).toBe('wall')
  })

  it('tủ bếp trên treo được phía trên tủ dưới', () => {
    expect(furnitureIssues(put(put(room, 'base', 1000, 400).plan, 'upper', 1000, 275).plan).size).toBe(0)
  })

  it('bàn trà nằm được trong góc khuyết của sofa góc', () => {
    const { plan, f } = put(room, 'sofaL', 1500, 1000)
    const table = put(plan, 'coffee', f.x - 600, f.y + 550)
    expect(furnitureIssues(table.plan).size).toBe(0)
  })

  it('báo khi đồ chắn cánh cửa', () => {
    const wall = wallBetween(room, v(0, 0), v(4000, 0))
    const p = addOpening(room, { ...door(wall.id, 1000), side: 1 })
    const hit = put(p, 'nightstand', 1000, 500)
    expect(furnitureIssues(hit.plan).get(hit.f.id)).toBe('door')
    expect(furnitureIssues(put(p, 'nightstand', 2500, 500).plan).size).toBe(0)
  })

  it('đổi chiều sâu thì lưng vẫn áp tường', () => {
    const { plan, f } = put(room, 'wardrobe', 2000, 400)
    const p = resizeFurniture(plan, f.id, { d: 700 })
    expect(Math.min(...corners(p.furniture[0]).map((c) => c.y))).toBeCloseTo(100)
  })

  it('bản sao nằm kề bên, không chồng lên món gốc', () => {
    const { plan, f } = put(room, 'chair', 2000, 1500, 90)
    expect(furnitureIssues(addFurniture(plan, duplicateFurniture(f))).size).toBe(0)
    expect(updateFurniture(plan, f.id, { angle: 0 }).furniture[0].angle).toBe(0)
    expect(catalogItem('chair').tucks).toBe(true)
  })
})

describe('đọc và ghi kích thước', () => {
  it.each([['3600', 3600], ['3.6', 3600], ['3,6', 3600], ['4', 4000], ['360cm', 3600], ['900 mm', 900], ['abc', null], ['0', null]])(
    '%s → %s', (text, mm) => expect(parseLength(text)).toBe(mm),
  )
  it('theo kiểu Việt Nam', () => {
    expect(formatLength(3600)).toBe('3,60 m')
    expect(formatArea(12_340_000)).toBe('12,3 m²')
  })
})

describe.each(TEMPLATES)('mẫu $name', ({ build }) => {
  const project = build()
  describe.each(project.floors.map((plan, i) => ({ name: plan.name, plan, i })))('$name', ({ plan, i }) => {
  const { rooms, shapes } = derive(plan)

  it('phòng nào cũng có tên, cửa và nội thất đều đặt được', () => {
    expect(rooms.map((r) => r.label.name).filter((n) => /^Phòng \d+$/.test(n) && !plan.labels.some((l) => l.name === n))).toEqual([])
    expect(new Set(rooms.map((r) => r.label.name)).size).toBe(rooms.length)
    expect(plan.openings.map((o) => openingIssue(plan, o)).filter(Boolean)).toEqual([])
    const issues = furnitureIssues(plan, stairVoids(project.floors[i - 1]))
    expect(plan.furniture.filter((f) => issues.has(f.id)).map((f) => `${f.type} ${f.x},${f.y}: ${issues.get(f.id)}`)).toEqual([])
  })

  it('đi được từ ngoài vào tất cả các phòng', () => {
    const links = plan.openings
      .filter((o) => o.kind === 'door')
      .map((o) => {
        const { left, right } = sideRooms(shapes.get(o.wallId)!, rooms)
        return [left?.label.name ?? 'ngoài', right?.label.name ?? 'ngoài']
      })
    // Từ tầng hai trở lên thì đi vào bằng cầu thang.
    const holes = stairVoids(project.floors[i - 1])
    const landing = rooms.filter((r) => holes.some((h) => h.some((p) => roomContains(r, p)))).map((r) => r.label.name)
    const seen = new Set(i ? landing : ['ngoài'])
    for (let n = 0; n < rooms.length; n++)
      for (const [p, q] of links) if (seen.has(p) || seen.has(q)) seen.add(p).add(q)
    expect(rooms.map((r) => r.label.name).filter((n) => !seen.has(n))).toEqual([])
  })
  })
})

describe('đọc bản lưu', () => {
  it('mở được bản vẽ lưu từ trước khi có nội thất', () => {
    const project = TEMPLATES[0].build()
    const old = JSON.parse(JSON.stringify(project))
    delete old.floors[0].furniture
    const opened = parseProject(old)
    expect(opened.floors[0].furniture).toEqual([])
    expect(opened.floors[0].walls).toHaveLength(project.floors[0].walls.length)
  })

  it('giữ nội thất, sàn, màu sơn và bỏ món không còn trong danh mục', () => {
    const project = TEMPLATES[0].build()
    const plan = project.floors[0]
    plan.labels[0] = { ...plan.labels[0], floor: 'walnut', paint: '#123456' }
    const saved = JSON.parse(JSON.stringify(project))
    saved.floors[0].furniture.push({ ...plan.furniture[0], id: 'la', type: 'khong-co' })
    const opened = parseProject(saved).floors[0]
    expect(opened.furniture).toEqual(plan.furniture)
    expect(opened.labels.find((l) => l.id === plan.labels[0].id)).toMatchObject({ floor: 'walnut', paint: '#123456' })
  })
})

it('mỗi mặt tường nhận màu của đúng căn phòng nằm bên đó', () => {
  const plan = TEMPLATES[0].build().floors[0]
  const { shapes, rooms } = derive(plan)
  for (const shape of shapes.values()) {
    const sides = sideRooms(shape, rooms)
    const owners = rooms.filter((r) => r.wallIds.includes(shape.wall.id)).map((r) => r.key).sort()
    expect([sides.left?.key, sides.right?.key].filter(Boolean).sort()).toEqual(owners)
  }
})

describe('tệp bản vẽ', () => {
  const saved = () => JSON.parse(JSON.stringify(TEMPLATES[4].build()))

  it.each(TEMPLATES)('lưu rồi mở lại mẫu $name thì không đổi', ({ build }) => {
    const project = build()
    const opened = parseProject(JSON.parse(JSON.stringify(project)))
    expect(opened.floors[0].furniture).toEqual(project.floors[0].furniture)
    expect(opened.floors[0].openings).toEqual(project.floors[0].openings)
    expect(derive(opened.floors[0]).rooms.map((r) => [r.label.name, r.area])).toEqual(derive(project.floors[0]).rooms.map((r) => [r.label.name, r.area]))
  })

  it.each<[string, (p: ReturnType<typeof saved>) => void]>([
    ['số không hợp lệ', (p) => (p.floors[0].furniture[0].w = 'abc')],
    ['tường trỏ tới góc không có', (p) => (p.floors[0].walls[0].a = 'khong-co')],
    ['cửa trỏ tới tường không có', (p) => (p.floors[0].openings[0].wallId = 'khong-co')],
    ['màu lạ', (p) => (p.floors[0].facade = 'url(x)')],
    ['thiếu danh sách tường', (p) => delete p.floors[0].walls],
  ])('từ chối tệp hỏng: %s', (_, spoil) => {
    const p = saved()
    spoil(p)
    expect(() => parseProject(p)).toThrow()
  })
})

describe('khổ giấy', () => {
  it.each(TEMPLATES)('mẫu $name nằm gọn trong khung ở tỉ lệ chẵn', ({ build }) => {
    const b = planBounds(build().floors[0])
    for (const paper of ['A4', 'A3'] as const) {
      const { w, h, margin, scale, view } = layoutSheet(paper, b)
      const mm = (n: number, o: number) => (n * view.k + o) / PX
      expect(view.k * scale).toBeCloseTo(PX)
      expect(mm(b.x, view.x)).toBeGreaterThan(margin + 20)
      expect(mm(b.y, view.y)).toBeGreaterThan(margin + 20)
      expect(mm(b.x + b.w, view.x)).toBeLessThan(w - margin)
      expect(mm(b.y + b.h, view.y)).toBeLessThan(h - margin - TITLE_HEIGHT)
    }
  })
})

it('kéo nội thất không làm tính lại tường và phòng', () => {
  const plan = TEMPLATES[0].build().floors[0]
  const before = derive(plan)
  const after = derive({ ...plan, furniture: plan.furniture.slice(1) })
  expect(after.shapes).toBe(before.shapes)
  expect(after.rooms).toBe(before.rooms)
})
