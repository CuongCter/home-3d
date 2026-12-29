import { describe, expect, it } from 'vitest'
import { TEMPLATES } from './templates'
import { houseTop, pitchedArea, roofShape, ROOF_THICKNESS, type RoofShape } from './roof'
import { addWall, derive } from './plan'
import { clearHeight, elevations, SLAB } from './storeys'
import { emptyPlan, type Plan, type Roof, type Vec } from './types'
import { pointInPolygon } from './vec'

const roof = (kind: Roof['kind'], extra: Partial<Roof> = {}): Roof => ({ kind, pitch: 45, eave: 500, color: '#a5533d', ...extra })
const house = (...ring: number[]): Plan => {
  let plan = emptyPlan()
  for (let i = 0; i + 3 < ring.length; i += 2)
    plan = addWall(plan, { x: ring[i], y: ring[i + 1] }, { x: ring[i + 2], y: ring[i + 3] }, { thickness: 200, height: 3000 })
  return plan
}
/** Cao độ mặt mái tại một điểm, hoặc null nếu không có mái che. */
const heightAt = (s: RoofShape, p: Vec) => {
  const over = s.faces.filter((f) => pointInPolygon(p, f.poly)).map((f) => f.at + f.gx * p.x + f.gy * p.y)
  return over.length ? Math.max(...over) : null
}
const BASE = 3000 + SLAB + ROOF_THICKNESS
const box = house(0, 0, 10000, 0, 10000, 6000, 0, 6000, 0, 0)

describe('mái dốc', () => {
  it('bốn dốc: thoải đều về bốn phía, nóc nằm giữa', () => {
    const s = roofShape(box, undefined, roof('hip'))
    expect(s.gables).toEqual([])
    // Tường dày 200 nên mép ngoài cách tim 100: nửa bề ngang là 3100.
    expect(heightAt(s, { x: 5000, y: 3000 })).toBeCloseTo(BASE + 3100)
    expect(heightAt(s, { x: 1000, y: 3000 })).toBeCloseTo(BASE + 1100)
    expect(heightAt(s, { x: 5000, y: 6500 })).toBeCloseTo(BASE - 400)
    expect(heightAt(s, { x: 5000, y: 6700 })).toBeNull()
  })

  it('hai dốc: nóc chạy hết chiều dài, hai đầu có tường hồi', () => {
    const s = roofShape(box, undefined, roof('gable'))
    expect(heightAt(s, { x: 200, y: 3000 })).toBeCloseTo(BASE + 3100)
    expect(s.gables.map((g) => [g.normal.x, g.z1 - g.z0])).toEqual([[-1, 3100], [1, 3100]])
  })

  it('mái Nhật: hai đầu thoải ở dưới, có đầu hồi nhỏ ở trên', () => {
    const s = roofShape(box, undefined, roof('japanese'))
    expect(s.gables).toHaveLength(2)
    expect(heightAt(s, { x: 100, y: 3000 })).toBeCloseTo(BASE + 200)
    expect(heightAt(s, { x: 2000, y: 3000 })).toBeCloseTo(BASE + 3100)
  })

  it('nhà chữ L: mái phủ kín và không chui xuống trong phòng', () => {
    const plan = house(0, 0, 12000, 0, 12000, 6000, 5000, 6000, 5000, 11000, 0, 11000, 0, 0)
    for (const kind of ['hip', 'gable', 'japanese'] as const) {
      const s = roofShape(plan, undefined, roof(kind))
      const [room] = derive(plan).rooms
      for (let x = 50; x < 12000; x += 350)
        for (let y = 50; y < 11000; y += 350) {
          const p = { x, y }
          if (!pointInPolygon(p, room.outline)) continue
          expect(heightAt(s, p), `${kind} hở tại ${x}, ${y}`).not.toBeNull()
          for (const f of s.faces)
            if (pointInPolygon(p, f.poly)) expect(f.at + f.gx * x + f.gy * y, `${kind} thấp tại ${x}, ${y}`).toBeGreaterThan(BASE - 1)
        }
    }
    // Nhánh hẹp hơn chỉ chạy tới nóc khối chính nên mặt sau không có tường hồi thừa.
    expect(roofShape(plan, undefined, roof('gable')).gables.map((g) => g.normal)).toEqual(
      expect.arrayContaining([{ x: 1, y: 0 }, { x: 0, y: 1 }]),
    )
  })

  it('mái tầng dưới không lấn vào tầng trên và không che cửa sổ', () => {
    const lower = house(0, 0, 10000, 0, 10000, 6000, 0, 6000, 0, 0)
    const upper = house(0, 0, 6000, 0, 6000, 6000, 0, 6000, 0, 0)
    const s = roofShape(lower, upper, roof('hip'))
    expect(heightAt(s, { x: 3000, y: 3000 })).toBeNull()
    expect(heightAt(s, { x: 8000, y: 3000 })).not.toBeNull()
    expect(s.top).toBeLessThan(BASE + 801)
  })

  it('tường xiên thì giữ mái bằng', () => {
    const plan = house(0, 0, 9000, 1500, 8000, 7000, 0, 6000, 0, 0)
    expect(roofShape(plan, undefined, roof('hip')).faces).toEqual([])
  })

  it('diện tích tính theo mặt nghiêng', () => {
    const project = { ...TEMPLATES[0].build(), floors: [box], roof: roof('hip') }
    expect(pitchedArea(project)).toBeCloseTo((11.2 * 7.2) / Math.cos(Math.PI / 4))
    expect(pitchedArea({ ...project, roof: undefined })).toBe(0)
  })
})

describe.each(TEMPLATES)('mái của mẫu $name', ({ build }) => {
  it('lợp kín phần nhà trên cùng', () => {
    const project = build()
    if (!project.roof) return expect(houseTop(project)).toBe(elevations(project).at(-1)! + clearHeight(project.floors.at(-1)!))
    const top = project.floors.at(-1)!
    const s = roofShape(top, undefined, project.roof)
    for (const r of derive(top).rooms) if (r.label.kind !== 'balcony' || r.label.roofed) expect(heightAt(s, r.center), r.label.name).not.toBeNull()
  })
})
