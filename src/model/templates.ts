import { createFurniture, snapFurniture } from './furniture'
import { addOpening, addWall, derive, updateLabel } from './plan'
import { fitStairs } from './storeys'
import { roomContains } from './rooms'
import { emptyPlan, emptyProject, newId, type FloorId, type Furniture, type Opening, type Plan, type Project, type RoomKind, type Vec } from './types'
import { cross, dist, dot, sub, unit } from './vec'

/** Tường bao 220, tường ngăn 110, lan can thấp và tường rào. */
const WALLS = {
  outer: { thickness: 220, height: 3000 },
  inner: { thickness: 110, height: 3000 },
  rail: { thickness: 110, height: 1100 },
  fence: { thickness: 110, height: 1800 },
}

interface Spec {
  /** Các đường gấp khúc theo tim tường: loại, rồi lần lượt x, y của từng góc. */
  walls: [keyof typeof WALLS, ...number[]][]
  /** Loại, tâm x, y trên tường, chiều rộng, rồi hướng cánh mở và các thông số khác. */
  openings: ['door' | 'window', number, number, number, (Partial<Opening> & { toward?: [number, number] })?][]
  /** Một điểm trong phòng, tên, loại, màu sơn, sàn. */
  rooms: [number, number, string, RoomKind, string?, FloorId?][]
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
  for (const [kind, ...n] of spec.walls)
    for (let i = 0; i + 3 < n.length; i += 2) plan = addWall(plan, v(n[i], n[i + 1]), v(n[i + 2], n[i + 3]), WALLS[kind])
  for (const o of spec.openings) plan = openAt(plan, o)
  for (const [x, y, label, kind, paint, floor] of spec.rooms) {
    const room = derive(plan).rooms.find((r) => roomContains(r, v(x, y)))
    if (!room) throw new Error(`Không có phòng tại ${x}, ${y}`)
    plan = updateLabel(plan, room.label.id, { name: label, kind, paint, floor })
  }
  for (const [type, x, y, angle, extra] of spec.furniture) {
    const item = { ...createFurniture(type, v(x, y), angle), ...extra }
    // Đẩy sát vào tường cho khít, vì tọa độ ở trên chỉ cần gần đúng.
    const placed = snapFurniture(plan, item, item, { tol: 30, grid: 5, keepAngle: true })
    plan = { ...plan, furniture: [...plan.furniture, placed] }
  }
  return fitStairs({ ...plan, facade: spec.facade })
}

const apartment: Spec = {
  walls: [
    ['outer', 0, 0, 9000, 0, 9000, 8000, 0, 8000, 0, 0],
    ['inner', 3600, 0, 3600, 8000],
    ['inner', 0, 3400, 3600, 3400],
    ['inner', 0, 5000, 9000, 5000],
    ['rail', 3600, 0, 3600, -1400, 9000, -1400, 9000, 0],
  ],
  openings: [
    ['door', 9000, 4200, 900, { toward: [8000, 4200], hinge: 'b' }],
    ['door', 6300, 0, 2400, { style: 'sliding' }],
    ['door', 6300, 5000, 2200, { style: 'open' }],
    ['door', 3600, 2750, 800, { toward: [2000, 2700], hinge: 'b' }],
    ['door', 3600, 4200, 700, { toward: [2000, 4200] }],
    ['door', 3600, 5650, 800, { toward: [2000, 5700] }],
    ['window', 1800, 0, 1600],
    ['window', 0, 4200, 600, { height: 600, sill: 1600 }],
    ['window', 1800, 8000, 1600],
    ['window', 6300, 8000, 1800],
  ],
  rooms: [
    [1800, 1700, 'Phòng ngủ chính', 'bedroom', '#f0e5cd'],
    [1800, 4200, 'Vệ sinh', 'bath'],
    [1800, 6500, 'Phòng ngủ nhỏ', 'bedroom', '#bcd3e2'],
    [6300, 2500, 'Phòng khách', 'living', '#c3cfb8'],
    [6300, 6500, 'Bếp và ăn', 'kitchen'],
    [6300, -700, 'Ban công', 'balcony'],
  ],
  furniture: [
    ['bed2', 1160, 1400, 270],
    ['nightstand', 310, 335, 270],
    ['nightstand', 310, 2465, 270],
    ['wardrobe', 910, 3045, 180],
    ['dresser', 3320, 900, 90],
    ['toilet', 1900, 3805, 0],
    ['basin', 2500, 3685, 0],
    ['shower', 560, 4495, 270],
    ['washer', 1600, 4645, 180],
    ['bed1', 1135, 7350, 270],
    ['desk', 710, 5355, 0],
    ['office', 710, 5805, 180],
    ['wardrobe', 3245, 7000, 90, { color: '#f2f1ec' }],
    ['tv', 3855, 1200, 270],
    ['sofa3', 8450, 1300, 90],
    ['rug', 7250, 1300, 90],
    ['coffee', 7250, 1300, 90],
    ['armchair', 7250, 2750, 180],
    ['shoes', 8715, 3230, 90],
    ['plant', 4200, 4640, 0],
    ['fridge', 8540, 7540, 180],
    ['base', 7590, 7590, 180],
    ['sink', 6590, 7590, 180],
    ['base', 5590, 7590, 180],
    ['stove', 4590, 7590, 180],
    ['upper', 4600, 7715, 180],
    ['dining4', 6300, 6150, 0],
    ['chair', 6000, 5730, 0],
    ['chair', 6600, 5730, 0],
    ['chair', 6000, 6570, 180],
    ['chair', 6600, 6570, 180],
    ['plant', 8600, -1000, 0, { h: 900 }],
  ],
}

/** Nhà ống: đi từ sân trước vào khách, qua hành lang bên phải tới bếp và sân sau, giếng trời ở giữa. */
const tubeHouse: Spec = {
  facade: '#ecc878',
  walls: [
    ['outer', 0, 1400, 4000, 1400, 4000, 17600, 0, 17600, 0, 1400],
    ['fence', 0, 1400, 0, 0, 4000, 0, 4000, 1400],
    ['fence', 0, 17600, 0, 20000, 4000, 20000, 4000, 17600],
    ['inner', 0, 4800, 4000, 4800],
    ['inner', 0, 8000, 2900, 8000],
    ['inner', 0, 9800, 2900, 9800],
    ['inner', 0, 13000, 4000, 13000],
    ['inner', 2900, 4800, 2900, 13000],
    ['inner', 1200, 8000, 1200, 9800],
  ],
  openings: [
    ['door', 2650, 20000, 2000, { style: 'sliding', height: 1800 }],
    ['door', 2700, 17600, 1600, { style: 'double', toward: [2700, 17000], height: 2400 }],
    ['window', 1000, 17600, 1200],
    ['door', 3420, 13000, 800, { style: 'open', height: 2400 }],
    ['door', 2900, 12400, 800, { toward: [2000, 12400] }],
    ['window', 600, 9800, 800],
    ['door', 2900, 8500, 700, { toward: [2000, 8500] }],
    ['window', 1200, 9250, 600, { height: 600, sill: 1600 }],
    ['door', 600, 8000, 700, { toward: [600, 8500] }],
    ['door', 2900, 5400, 800, { toward: [2000, 5400] }],
    ['door', 3420, 4800, 800, { style: 'open', height: 2400 }],
    ['window', 1000, 1400, 700, { height: 900, sill: 1100 }],
    ['door', 3400, 1400, 800, { toward: [3400, 900] }],
  ],
  rooms: [
    [2000, 19000, 'Sân trước', 'balcony'],
    [2000, 15000, 'Phòng khách', 'living', '#f0e5cd'],
    [1500, 11500, 'Phòng ngủ 1', 'bedroom', '#c3cfb8'],
    [600, 9000, 'Giếng trời', 'balcony'],
    [2000, 9000, 'Vệ sinh', 'bath'],
    [3450, 9000, 'Hành lang', 'hall'],
    [1500, 6500, 'Phòng ngủ 2', 'bedroom', '#bcd3e2'],
    [2000, 3000, 'Bếp và ăn', 'kitchen'],
    [2000, 700, 'Sân sau', 'balcony'],
  ],
  furniture: [
    ['motorbike', 480, 18700, 0],
    ['motorbike', 1230, 18700, 0, { color: '#3d5a80' }],
    ['plant', 3650, 18050, 0],
    ['sofa3', 550, 15000, 270],
    ['rug', 1800, 15000, 90],
    ['coffee', 1800, 15000, 90],
    ['tv', 3690, 15000, 90],
    ['altar', 1500, 13360, 0],
    ['armchair', 1400, 16500, 180],
    ['shoes', 3715, 16400, 90],
    ['bed2', 1160, 11000, 270],
    ['nightstand', 310, 12065, 270],
    ['wardrobe', 910, 12645, 180],
    ['plant', 600, 9400, 0],
    ['shower', 1680, 8480, 270, { w: 850, d: 850 }],
    ['toilet', 2500, 9395, 180],
    ['basin', 1900, 9515, 180],
    ['bed1', 1135, 6400, 270],
    ['wardrobe', 910, 5155, 0, { color: '#f2f1ec' }],
    ['desk', 2545, 7300, 90],
    ['office', 1950, 7300, 270],
    ['fridge', 460, 1860, 0],
    ['sink', 1210, 1810, 0],
    ['stove', 2010, 1810, 0],
    ['base', 2660, 1810, 0, { w: 500 }],
    ['upper', 2010, 1685, 0],
    ['dining6', 1700, 3500, 0],
    ['chair', 1300, 2850, 0],
    ['chair', 2100, 2850, 0],
    ['chair', 1300, 4150, 180],
    ['chair', 2100, 4150, 180],
    ['washer', 355, 355, 0],
    ['plant', 1500, 400, 0],
  ],
}

const singleStorey: Spec = {
  facade: '#c3cfb8',
  walls: [
    ['outer', 0, 0, 9400, 0, 9400, 10500, 0, 10500, 0, 0],
    ['rail', 0, 10500, 0, 12000, 5600, 12000, 5600, 10500],
    ['inner', 5600, 0, 5600, 10500],
    ['inner', 4500, 0, 4500, 6300],
    ['inner', 0, 6300, 5600, 6300],
    ['inner', 0, 3000, 4500, 3000],
    ['inner', 5600, 4300, 9400, 4300],
    ['inner', 5600, 6500, 9400, 6500],
  ],
  openings: [
    ['door', 2800, 12000, 1800, { style: 'open', height: 1100 }],
    ['door', 2800, 10500, 1800, { style: 'double', toward: [2800, 10000], height: 2400 }],
    ['window', 900, 10500, 1000],
    ['window', 4700, 10500, 1000],
    ['door', 5050, 6300, 800, { style: 'open', height: 2400 }],
    ['door', 2250, 6300, 1800, { style: 'open', height: 2400 }],
    ['door', 5600, 7000, 800, { toward: [6500, 7000] }],
    ['window', 7600, 10500, 1600],
    ['window', 9400, 8500, 1200],
    ['door', 5600, 5850, 700, { toward: [6500, 5850] }],
    ['window', 9400, 5200, 600, { height: 600, sill: 1600 }],
    ['door', 5600, 3700, 800, { toward: [6500, 3700] }],
    ['window', 7500, 0, 1600],
    ['door', 4500, 2400, 800, { toward: [3500, 2400] }],
    ['window', 2200, 0, 1600],
    ['door', 5050, 0, 800, { toward: [5050, 500] }],
    ['window', 0, 4950, 900, { height: 1000, sill: 1000 }],
  ],
  rooms: [
    [2800, 11200, 'Hiên', 'balcony'],
    [2800, 8500, 'Phòng khách', 'living', '#f0e5cd'],
    [7500, 8500, 'Phòng ngủ chính', 'bedroom', '#c3cfb8'],
    [7500, 5400, 'Vệ sinh', 'bath'],
    [7500, 2000, 'Phòng ngủ 2', 'bedroom', '#e3bba8'],
    [2200, 1500, 'Phòng ngủ 3', 'bedroom', '#bcd3e2'],
    [2200, 4600, 'Bếp và ăn', 'kitchen'],
    [5050, 3000, 'Hành lang', 'hall'],
  ],
  furniture: [
    ['plant', 500, 11400, 0],
    ['motorbike', 4400, 11000, 90],
    ['sofa3', 550, 8200, 270],
    ['rug', 1800, 8200, 90],
    ['coffee', 1800, 8200, 90],
    ['tv', 5345, 8600, 90],
    ['altar', 3800, 6660, 0],
    ['plant', 5200, 10050, 0],
    ['shoes', 700, 10215, 180],
    ['bed18', 8240, 8500, 90],
    ['nightstand', 9090, 7335, 90],
    ['nightstand', 9090, 9665, 90],
    ['wardrobe', 5955, 8400, 270],
    ['dresser', 7600, 6780, 0],
    ['shower', 8840, 5995, 90],
    ['tub', 8490, 4730, 0],
    ['toilet', 7900, 6095, 180],
    ['basin', 7100, 6215, 180],
    ['washer', 6800, 4655, 0],
    ['bed2', 8240, 2000, 90],
    ['nightstand', 9090, 935, 90],
    ['nightstand', 9090, 3065, 90],
    ['wardrobe', 5955, 1500, 270],
    ['desk', 7800, 3945, 180],
    ['office', 7800, 3450, 0],
    ['bed1', 1135, 800, 270],
    ['bed1', 1135, 2250, 270],
    ['desk', 3000, 410, 0],
    ['office', 3000, 900, 180],
    ['wardrobe', 2850, 2645, 180, { w: 1300 }],
    ['fridge', 460, 3405, 270],
    ['stove', 410, 4155, 270],
    ['upper', 285, 4125, 270, { w: 740 }],
    ['sink', 410, 4955, 270],
    ['base', 410, 5755, 270, { w: 800 }],
    ['dining6', 2700, 4400, 0],
    ['chair', 2300, 3750, 0],
    ['chair', 3100, 3750, 0],
    ['chair', 2300, 5050, 180],
    ['chair', 3100, 5050, 180],
  ],
}

const studio: Spec = {
  walls: [
    ['outer', 0, 0, 5000, 0, 5000, 7000, 0, 7000, 0, 0],
    ['inner', 0, 4900, 2000, 4900, 2000, 7000],
    ['rail', 0, 0, 0, -1300, 5000, -1300, 5000, 0],
  ],
  openings: [
    ['door', 3100, 7000, 900, { toward: [3100, 6500] }],
    ['door', 3400, 0, 1800, { style: 'sliding' }],
    ['window', 1100, 0, 1200],
    ['door', 2000, 5500, 700, { toward: [1500, 5500] }],
    ['window', 0, 6200, 600, { height: 600, sill: 1600 }],
  ],
  rooms: [
    [3000, 3000, 'Phòng ở', 'living', '#f0e5cd', 'planks'],
    [1000, 6000, 'Vệ sinh', 'bath'],
    [2500, -700, 'Ban công', 'balcony'],
  ],
  furniture: [
    ['bed2', 1160, 1500, 270],
    ['nightstand', 310, 435, 270],
    ['nightstand', 310, 2565, 270],
    ['wardrobe', 910, 4545, 180],
    ['sofa2', 4465, 2000, 90],
    ['rug', 3500, 2000, 90],
    ['coffee', 3500, 2000, 90, { w: 900 }],
    ['fridge', 4540, 6540, 90],
    ['stove', 4590, 5790, 90],
    ['sink', 4590, 4990, 90],
    ['base', 4590, 3990, 90],
    ['upper', 4715, 3990, 90],
    ['round', 3000, 4000, 0, { w: 900, d: 900 }],
    ['chair', 2330, 4000, 270],
    ['chair', 3000, 3330, 0],
    ['shoes', 2230, 6390, 270],
    ['shower', 560, 5405, 270],
    ['washer', 410, 6590, 180],
    ['basin', 1010, 6660, 180],
    ['toilet', 1600, 6540, 180],
    ['plant', 4600, -900, 0],
  ],
}

const rentedRoom: Spec = {
  walls: [
    ['inner', 0, 0, 3400, 0, 3400, 6000, 0, 6000, 0, 0],
    ['inner', 0, 1700, 1500, 1700, 1500, 0],
  ],
  openings: [
    ['door', 2500, 6000, 900, { toward: [2500, 5500] }],
    ['window', 1250, 6000, 1000],
    ['door', 1000, 1700, 650, { toward: [1000, 2200] }],
    ['window', 0, 900, 500, { height: 500, sill: 1700 }],
    ['window', 2355, 0, 900, { height: 900, sill: 1100 }],
  ],
  rooms: [
    [2400, 4000, 'Phòng ở', 'bedroom', '#f0e5cd', 'plain'],
    [700, 900, 'Vệ sinh', 'bath'],
  ],
  furniture: [
    ['toilet', 355, 405, 0],
    ['basin', 1100, 285, 0],
    ['sink', 1955, 355, 0],
    ['stove', 2755, 355, 0],
    ['fridge', 2995, 1200, 90],
    ['bed2', 1105, 3400, 270],
    ['desk', 3045, 3400, 90],
    ['office', 2500, 3400, 270],
    ['wardrobe', 355, 5100, 270],
    ['shoes', 3170, 4500, 90],
  ],
}

/** Nhà phố ba tầng: cầu thang chữ U nằm giữa nhà, chồng thẳng hàng qua các tầng. */
const FACADE = '#f0e5cd'
const townHouse: Spec[] = [
  {
    facade: FACADE,
    walls: [
      ['outer', 0, 0, 5000, 0, 5000, 12500, 0, 12500, 0, 0],
      ['fence', 0, 12500, 0, 15000, 5000, 15000, 5000, 12500],
      ['inner', 0, 7600, 5000, 7600],
      ['inner', 0, 5500, 5000, 5500],
      ['inner', 0, 3900, 2000, 3900, 2000, 5500],
    ],
    openings: [
      ['door', 2500, 15000, 3000, { style: 'sliding', height: 1800 }],
      ['door', 2500, 12500, 1800, { style: 'double', toward: [2500, 12000], height: 2400 }],
      ['window', 900, 12500, 900],
      ['window', 4100, 12500, 900],
      ['door', 4000, 7600, 1400, { style: 'open', height: 2400 }],
      ['door', 4000, 5500, 1200, { style: 'open', height: 2400 }],
      ['door', 2000, 4950, 700, { toward: [1500, 4950] }],
      ['window', 1400, 0, 1400, { height: 1000, sill: 1100 }],
    ],
    rooms: [
      [2500, 13800, 'Sân để xe', 'balcony'],
      [2500, 10000, 'Phòng khách', 'living', '#f0e5cd'],
      [4000, 6500, 'Sảnh thang', 'hall'],
      [1000, 4700, 'Vệ sinh', 'bath'],
      [2500, 2000, 'Bếp và ăn', 'kitchen'],
    ],
    furniture: [
      ['motorbike', 550, 13700, 0],
      ['motorbike', 4350, 13700, 0, { color: '#3d5a80' }],
      ['sofa3', 550, 9800, 270],
      ['rug', 1850, 9800, 90],
      ['coffee', 1850, 9800, 90],
      ['tv', 4690, 9800, 90],
      ['armchair', 1600, 8300, 0],
      ['shoes', 4715, 11500, 90],
      ['plant', 400, 11200, 0],
      ['stair-u', 1560, 6550, 270],
      ['toilet', 460, 4750, 270],
      ['basin', 1000, 4185, 0],
      ['fridge', 4540, 460, 0],
      ['sink', 1410, 410, 0],
      ['base', 510, 410, 0, { w: 800 }],
      ['stove', 2310, 410, 0],
      ['base', 3210, 410, 0, { w: 900 }],
      ['upper', 2800, 285, 0, { w: 1300 }],
      ['dining6', 2300, 2300, 0],
      ['chair', 1900, 1650, 0],
      ['chair', 2700, 1650, 0],
      ['chair', 1900, 2950, 180],
      ['chair', 2700, 2950, 180],
    ],
  },
  {
    facade: FACADE,
    walls: [
      ['outer', 0, 0, 5000, 0, 5000, 12500, 0, 12500, 0, 0],
      ['rail', 0, 12500, 0, 13600, 5000, 13600, 5000, 12500],
      ['inner', 0, 7600, 5000, 7600],
      ['inner', 0, 5500, 2700, 5500, 2700, 3700],
      ['inner', 0, 3700, 5000, 3700],
    ],
    openings: [
      ['door', 3500, 12500, 1800, { style: 'sliding' }],
      ['window', 1200, 12500, 1400],
      ['door', 4000, 7600, 800, { toward: [4000, 8200] }],
      ['door', 2700, 4200, 700, { toward: [2000, 4200] }],
      ['door', 4000, 3700, 800, { toward: [4000, 3000] }],
      ['window', 1600, 0, 1600],
    ],
    rooms: [
      [2500, 13000, 'Ban công', 'balcony'],
      [2500, 10000, 'Phòng ngủ chính', 'bedroom', '#c3cfb8'],
      [4000, 5500, 'Sảnh thang', 'hall'],
      [1300, 4600, 'Phòng tắm', 'bath'],
      [2500, 1800, 'Phòng ngủ 2', 'bedroom', '#bcd3e2'],
    ],
    furniture: [
      ['bed18', 1160, 9900, 270],
      ['nightstand', 310, 8735, 270],
      ['nightstand', 310, 11065, 270],
      ['dresser', 4665, 9100, 90],
      ['wardrobe', 4590, 10700, 90],
      ['plant', 450, 13050, 0, { h: 900 }],
      ['stair-u', 1560, 6550, 270],
      ['shower', 560, 4995, 270],
      ['toilet', 1450, 5095, 180],
      ['basin', 2200, 5215, 180],
      ['washer', 410, 4055, 0],
      ['bed2', 1160, 1900, 270],
      ['nightstand', 310, 780, 270],
      ['desk', 3400, 410, 0],
      ['office', 3400, 900, 180],
      ['wardrobe', 4590, 1900, 90],
    ],
  },
  {
    facade: FACADE,
    walls: [
      ['outer', 0, 3700, 5000, 3700, 5000, 10000, 0, 10000, 0, 3700],
      ['inner', 0, 7600, 5000, 7600],
      ['rail', 0, 3700, 0, 0, 5000, 0, 5000, 3700],
      ['rail', 0, 5500, 3000, 5500],
      ['rail', 0, 10000, 0, 12500, 5000, 12500, 5000, 10000],
    ],
    openings: [
      ['door', 3500, 10000, 1600, { style: 'sliding' }],
      ['window', 1200, 10000, 1200],
      ['door', 4000, 7600, 800, { toward: [4000, 8200] }],
      ['door', 4000, 3700, 800, { toward: [4000, 3000] }],
      ['window', 1600, 3700, 1400],
    ],
    rooms: [
      [2500, 11200, 'Sân thượng', 'balcony'],
      [2500, 8800, 'Phòng thờ', 'other', '#f0e5cd', 'walnut'],
      [4000, 5500, 'Sảnh thang', 'hall'],
      [2500, 1800, 'Sân phơi', 'balcony'],
    ],
    furniture: [
      ['altar', 1700, 7960, 0],
      ['rug', 1700, 9100, 0],
      ['bookcase', 4730, 9200, 90],
      ['plant', 500, 12050, 0],
      ['plant', 1200, 12050, 0, { h: 900 }],
      ['plant', 4500, 12050, 0],
      ['round', 2500, 11200, 0, { w: 800, d: 800 }],
      ['washer', 410, 4110, 0],
      ['washer', 1010, 4110, 0],
      ['plant', 4500, 500, 0],
    ],
  },
]

export interface Template {
  id: string
  name: string
  note: string
  build: () => Project
}

const template = (id: string, name: string, note: string, ...floors: Spec[]): Template => ({
  id,
  name,
  note,
  build: () => ({ ...emptyProject(), name, floors: floors.map(buildFloor) }),
})

export const TEMPLATES: Template[] = [
  template('can-ho', 'Căn hộ hai phòng ngủ', '9 × 8 m, có ban công', apartment),
  template('nha-ong', 'Nhà ống một tầng', '4 × 20 m, có giếng trời và hai sân', tubeHouse),
  template('nha-pho', 'Nhà phố ba tầng', '5 × 15 m, có cầu thang và sân thượng', ...townHouse),
  template('cap-4', 'Nhà cấp 4 ba phòng ngủ', '9,4 × 12 m, có hiên trước', singleStorey),
  template('studio', 'Căn hộ studio', '5 × 7 m, một phòng ở', studio),
  template('phong-tro', 'Phòng trọ khép kín', '3,4 × 6 m, có bếp và vệ sinh', rentedRoom),
]
