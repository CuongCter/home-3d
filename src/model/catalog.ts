import { stairFootprint, stairParts, type StairKind } from './stairs'

/**
 * Danh mục nội thất. Mỗi món được mô tả bằng vài khối đơn giản theo mm, nên kích
 * thước đổi được tùy ý và cùng một mô tả dùng cho mô hình 3D, ký hiệu trên mặt
 * bằng lẫn hình thu nhỏ.
 *
 * Hệ tọa độ của món đồ: gốc ở tâm chân đế, x sang phải, y hướng ra mặt trước
 * (lưng tựa tường ở phía -y), z hướng lên.
 */
export type Slot =
  | 'main' | 'soft' | 'wood' | 'dark' | 'metal' | 'white' | 'linen' | 'glass' | 'leaf' | 'red' | 'glow'

export interface Part {
  shape: 'box' | 'soft' | 'cyl' | 'ball'
  slot: Slot
  /** Tâm theo x, y và cao độ mặt đáy. */
  x: number
  y: number
  z: number
  w: number
  d: number
  h: number
  /** Trụ nằm ngang theo trục x, dùng cho bánh xe. */
  lying?: boolean
  /** Tỉ lệ thu nhỏ ở đỉnh trụ. */
  taper?: number
  /** Nghiêng theo một trục: mỗi mm đi dọc trục thì cao thêm `rise` mm, dùng cho tay vịn thang. */
  slope?: { axis: 'x' | 'y'; rise: number }
}

export interface Rect {
  x: number
  y: number
  w: number
  d: number
}

export type Group = 'living' | 'bedroom' | 'kitchen' | 'bath' | 'stairs' | 'other'

export const GROUPS: { id: Group; label: string }[] = [
  { id: 'living', label: 'Phòng khách' },
  { id: 'bedroom', label: 'Phòng ngủ' },
  { id: 'kitchen', label: 'Bếp, ăn' },
  { id: 'bath', label: 'Vệ sinh' },
  { id: 'stairs', label: 'Cầu thang' },
  { id: 'other', label: 'Khác' },
]

export interface CatalogItem {
  type: string
  name: string
  group: Group
  w: number
  d: number
  h: number
  /** Cao độ treo so với sàn. */
  z?: number
  /** Tự quay lưng vào tường khi đặt gần tường. */
  hug?: boolean
  /** Trải sàn, không cản đồ khác và không cản cửa. */
  flat?: boolean
  /** Ghế đẩy được vào gầm bàn. */
  tucks?: boolean
  hasKneeRoom?: boolean
  color: string
  parts: (w: number, d: number, h: number) => Part[]
  /** Vùng chiếm chỗ thật nếu món đồ không phải hình chữ nhật. */
  footprint?: (w: number, d: number) => Rect[]
  /** Cầu thang luôn cao đúng một tầng và chừa lỗ ở sàn tầng trên. */
  stairs?: StairKind
}

export const FINISHES = [
  { name: 'Gỗ sồi', color: '#c79a63' },
  { name: 'Gỗ óc chó', color: '#7a5237' },
  { name: 'Trắng', color: '#f2f1ec' },
  { name: 'Kem', color: '#e0d2b8' },
  { name: 'Xám tro', color: '#8f979c' },
  { name: 'Than chì', color: '#3b4147' },
  { name: 'Xanh rêu', color: '#66806a' },
  { name: 'Xanh chàm', color: '#3f5f86' },
  { name: 'Vàng nghệ', color: '#d6a03c' },
  { name: 'Đỏ gạch', color: '#a9523c' },
]
const [OAK, WALNUT, WHITE, CREAM, GREY, , MOSS, INDIGO, , BRICK] = FINISHES.map((f) => f.color)

type Args = [slot: Slot, x: number, y: number, z: number, w: number, d: number, h: number]
const make = (shape: Part['shape']) => (...[slot, x, y, z, w, d, h]: Args): Part => ({ shape, slot, x, y, z, w, d, h })
const box = make('box')
const soft = make('soft')
const cyl = make('cyl')
const ball = make('ball')

const legs = (slot: Slot, w: number, d: number, h: number, t = 45, inset = 25) =>
  [-1, 1].flatMap((i) =>
    [-1, 1].map((j) => box(slot, i * (w / 2 - inset - t / 2), j * (d / 2 - inset - t / 2), 0, t, t, h)),
  )

/** Dãy cánh tủ hoặc ngăn kéo ở mặt trước. */
const fronts = (count: number, w: number, d: number, z: number, h: number, slot: Slot = 'main') =>
  Array.from({ length: count }, (_, i) => {
    const each = w / count
    const x = -w / 2 + each * (i + 0.5)
    const handle = count === 1 ? each / 2 - 60 : (i % 2 ? -1 : 1) * (each / 2 - 45)
    return [
      box(slot, x, d / 2 - 9, z + 4, each - 8, 18, h - 8),
      box('metal', x + handle, d / 2 + 6, z + h / 2 - 60, 12, 14, 120),
    ]
  }).flat()

const sofa = (seats: number) => (w: number, d: number, h: number): Part[] => {
  const arm = 170
  const seat = (w - arm * 2) / seats
  return [
    ...legs('dark', w, d, 90, 50, 40),
    soft('main', 0, 0, 90, w, d, 210),
    soft('main', 0, -d / 2 + 110, 90, w, 220, h - 90),
    soft('main', -w / 2 + arm / 2, 0, 90, arm, d, h * 0.72 - 90),
    soft('main', w / 2 - arm / 2, 0, 90, arm, d, h * 0.72 - 90),
    ...Array.from({ length: seats }, (_, i) => {
      const x = -w / 2 + arm + seat * (i + 0.5)
      return [
        soft('soft', x, 100, 290, seat - 12, d - 210, 150),
        soft('soft', x, -d / 2 + 270, 400, seat - 24, 160, h - 420),
      ]
    }).flat(),
  ]
}

const bed = (pillows: number) => (w: number, d: number, h: number): Part[] => {
  const each = (w - 160) / pillows
  return [
    box('main', 0, 0, 60, w, d, 220),
    box('main', 0, -d / 2 + 30, 0, w, 60, h),
    soft('linen', 0, 30, 270, w - 60, d - 90, 220),
    soft('soft', 0, d * 0.16, 330, w - 20, d * 0.62, 180),
    ...Array.from({ length: pillows }, (_, i) =>
      soft('white', -w / 2 + 80 + each * (i + 0.5), -d / 2 + 300, 470, each - 50, 380, 130),
    ),
  ]
}

const table = (w: number, d: number, h: number): Part[] => [
  box('main', 0, 0, h - 36, w, d, 36),
  ...legs('main', w, d, h - 36, 60, 40),
]

const cabinet = (doors: number) => (w: number, d: number, h: number): Part[] => [
  box('dark', 0, -20, 0, w - 20, d - 60, 90),
  box('white', 0, -10, 90, w, d - 20, h - 130),
  ...fronts(Math.max(1, Math.round((w / 600) * doors)), w, d, 90, h - 130),
  box('linen', 0, 0, h - 40, w, d, 40),
]

const stair = (kind: StairKind, type: string, name: string, w: number, d: number): CatalogItem => ({
  type, name, w, d, h: 3150, group: 'stairs', hug: true, color: WALNUT, stairs: kind,
  parts: stairParts(kind),
  footprint: (fw, fd) => stairFootprint(kind, fw, fd),
})

export const CATALOG: CatalogItem[] = [
  /* ---------- Phòng khách ---------- */
  { type: 'sofa3', name: 'Sofa 3 chỗ', group: 'living', w: 2100, d: 880, h: 820, hug: true, color: MOSS, parts: sofa(3) },
  { type: 'sofa2', name: 'Sofa 2 chỗ', group: 'living', w: 1550, d: 850, h: 820, hug: true, color: MOSS, parts: sofa(2) },
  {
    type: 'sofaL', name: 'Sofa góc', group: 'living', w: 2600, d: 1650, h: 820, hug: true, color: GREY,
    footprint: (w, d) => [
      { x: 0, y: -d / 2 + 440, w, d: 880 },
      { x: w / 2 - 480, y: 0, w: 960, d },
    ],
    parts: (w, d, h) => [
      ...sofa(3)(w, 880, h).map((p) => ({ ...p, y: p.y - d / 2 + 440 })),
      soft('main', w / 2 - 480, d / 2 - 440, 90, 960, 880, 210),
      soft('soft', w / 2 - 480, d / 2 - 460, 290, 780, 860, 150),
    ],
  },
  {
    type: 'armchair', name: 'Ghế bành', group: 'living', w: 800, d: 820, h: 820, color: BRICK,
    parts: sofa(1),
  },
  {
    type: 'coffee', name: 'Bàn trà', group: 'living', w: 1100, d: 600, h: 420, color: OAK,
    parts: (w, d, h) => [
      box('main', 0, 0, h - 40, w, d, 40),
      box('main', 0, 0, 130, w - 120, d - 120, 24),
      ...legs('dark', w, d, h - 40, 40),
    ],
  },
  {
    type: 'tv', name: 'Kệ và tivi', group: 'living', w: 1800, d: 400, h: 1250, hug: true, color: WALNUT,
    parts: (w, d, h) => [
      box('main', 0, 0, 80, w, d, 380),
      ...fronts(3, w, d, 80, 380),
      box('dark', 0, 0, 0, w - 120, d - 100, 80),
      box('dark', 0, -40, 460, 420, 200, 24),
      box('dark', 0, -60, 484, 60, 40, 90),
      box('dark', 0, -60, 560, Math.min(w - 200, 1450), 45, h - 560),
    ],
  },
  {
    type: 'bookcase', name: 'Kệ sách', group: 'living', w: 900, d: 320, h: 2000, hug: true, color: OAK,
    parts: (w, d, h) => {
      const rows = Math.max(2, Math.round(h / 380))
      const step = (h - 30) / rows
      const spines: Slot[] = ['red', 'linen', 'main', 'leaf', 'dark']
      return [
        box('main', -w / 2 + 12, 0, 0, 24, d, h),
        box('main', w / 2 - 12, 0, 0, 24, d, h),
        box('main', 0, -d / 2 + 6, 0, w, 12, h),
        ...Array.from({ length: rows + 1 }, (_, i) => box('main', 0, 0, i * step, w - 40, d, 26)),
        ...Array.from({ length: rows }, (_, i) =>
          Array.from({ length: 5 }, (_, j) =>
            box(spines[(i * 2 + j) % 5], -w / 2 + 70 + j * 62 + (i % 2) * w * 0.4, 10, i * step + 26, 50, d - 90, step * (0.6 + ((i + j) % 3) * 0.09)),
          ),
        ).flat(),
      ]
    },
  },
  {
    type: 'altar', name: 'Tủ thờ', group: 'living', w: 1270, d: 610, h: 1270, hug: true, color: WALNUT,
    parts: (w, d, h) => [
      box('main', 0, 0, 60, w - 80, d - 80, h - 130),
      box('main', 0, 0, h - 70, w, d, 70),
      box('main', 0, 0, 0, w - 20, d - 20, 60),
      ...fronts(3, w - 80, d - 60, 120, h - 260),
      cyl('metal', 0, 40, h, 190, 190, 130),
      cyl('red', -w / 2 + 180, 0, h, 70, 70, 220),
      cyl('red', w / 2 - 180, 0, h, 70, 70, 220),
      ball('glow', -w / 2 + 180, 0, h + 220, 46, 46, 60),
      ball('glow', w / 2 - 180, 0, h + 220, 46, 46, 60),
    ],
  },
  {
    type: 'rug', name: 'Thảm', group: 'living', w: 2000, d: 1400, h: 14, flat: true, color: CREAM,
    parts: (w, d, h) => [box('main', 0, 0, 0, w, d, h - 3), box('soft', 0, 0, h - 3, w - 200, d - 200, 3)],
  },
  {
    type: 'lamp', name: 'Đèn cây', group: 'living', w: 420, d: 420, h: 1600, color: CREAM,
    parts: (w, d, h) => [
      cyl('dark', 0, 0, 0, w * 0.65, d * 0.65, 25),
      cyl('metal', 0, 0, 25, 28, 28, h - 330),
      { ...cyl('glow', 0, 0, h - 320, w, d, 320), taper: 0.65 },
    ],
  },

  /* ---------- Phòng ngủ ---------- */
  { type: 'bed2', name: 'Giường đôi 1,6 m', group: 'bedroom', w: 1680, d: 2100, h: 1000, hug: true, color: WALNUT, parts: bed(2) },
  { type: 'bed18', name: 'Giường đôi 1,8 m', group: 'bedroom', w: 1880, d: 2100, h: 1000, hug: true, color: OAK, parts: bed(2) },
  { type: 'bed1', name: 'Giường đơn', group: 'bedroom', w: 1080, d: 2050, h: 900, hug: true, color: OAK, parts: bed(1) },
  {
    type: 'wardrobe', name: 'Tủ quần áo', group: 'bedroom', w: 1600, d: 600, h: 2200, hug: true, color: OAK,
    parts: (w, d, h) => [
      box('dark', 0, -20, 0, w - 20, d - 60, 70),
      box('main', 0, -10, 70, w, d - 20, h - 70),
      ...fronts(Math.max(2, Math.round(w / 450)), w, d, 70, h - 90),
    ],
  },
  {
    type: 'nightstand', name: 'Tủ đầu giường', group: 'bedroom', w: 450, d: 400, h: 500, hug: true, color: WALNUT,
    parts: (w, d, h) => [
      ...legs('dark', w, d, 120, 32),
      box('main', 0, -8, 120, w, d - 16, h - 120),
      box('main', 0, d / 2 - 9, 130, w - 16, 18, (h - 140) / 2 - 6),
      box('main', 0, d / 2 - 9, 130 + (h - 140) / 2, w - 16, 18, (h - 140) / 2 - 6),
      ball('metal', 0, d / 2 + 6, 120 + (h - 120) * 0.25, 28, 28, 28),
      ball('metal', 0, d / 2 + 6, 120 + (h - 120) * 0.72, 28, 28, 28),
    ],
  },
  {
    type: 'dresser', name: 'Bàn trang điểm', group: 'bedroom', w: 1000, d: 450, h: 1450, hug: true, hasKneeRoom: true, color: WHITE,
    parts: (w, d, h) => [
      ...legs('main', w, d, 600, 45),
      box('main', 0, 0, 600, w, d, 150),
      ball('metal', -w / 4, d / 2, 660, 28, 28, 28),
      ball('metal', w / 4, d / 2, 660, 28, 28, 28),
      box('metal', 0, -d / 2 + 25, 790, w * 0.62, 24, h - 790),
      box('glass', 0, -d / 2 + 40, 810, w * 0.62 - 50, 10, h - 850),
    ],
  },
  {
    type: 'desk', name: 'Bàn làm việc', group: 'bedroom', w: 1200, d: 600, h: 750, hug: true, hasKneeRoom: true, color: OAK,
    parts: (w, d, h) => [
      box('main', 0, 0, h - 30, w, d, 30),
      ...legs('dark', w, d, h - 30, 40),
      box('white', w / 2 - 230, 0, h - 330, 360, d - 100, 300),
      box('dark', -60, 20, h, 340, 230, 14),
      box('dark', -60, -100, h + 14, 340, 12, 220),
    ],
  },
  {
    type: 'office', name: 'Ghế làm việc', group: 'bedroom', w: 600, d: 600, h: 950, tucks: true, color: INDIGO,
    parts: (w, d, h) => [
      box('dark', 0, 0, 30, w * 0.9, 50, 40),
      box('dark', 0, 0, 30, 50, d * 0.9, 40),
      cyl('metal', 0, 0, 70, 55, 55, 350),
      soft('main', 0, 20, 420, w * 0.8, d * 0.78, 90),
      soft('main', 0, -d / 2 + 70, 540, w * 0.74, 80, h - 540),
    ],
  },

  /* ---------- Bếp, ăn ---------- */
  { type: 'base', name: 'Tủ bếp dưới', group: 'kitchen', w: 1200, d: 600, h: 850, hug: true, color: MOSS, parts: cabinet(1) },
  {
    type: 'sink', name: 'Tủ chậu rửa', group: 'kitchen', w: 800, d: 600, h: 850, hug: true, color: MOSS,
    parts: (w, d, h) => [
      ...cabinet(1)(w, d, h),
      box('metal', 0, 20, h - 2, w * 0.72, d * 0.62, 8),
      box('dark', 0, 20, h + 2, w * 0.62, d * 0.5, 6),
      cyl('metal', 0, -d / 2 + 80, h, 34, 34, 260),
      box('metal', 0, -d / 2 + 160, h + 235, 26, 180, 24),
    ],
  },
  {
    type: 'stove', name: 'Tủ bếp nấu', group: 'kitchen', w: 800, d: 600, h: 850, hug: true, color: MOSS,
    parts: (w, d, h) => [
      ...cabinet(1)(w, d, h),
      box('dark', 0, 0, h, w * 0.88, d * 0.76, 10),
      cyl('metal', -w * 0.21, 0, h + 10, 210, 210, 8),
      cyl('metal', w * 0.21, 0, h + 10, 210, 210, 8),
      cyl('dark', -w * 0.21, 0, h + 18, 120, 120, 4),
      cyl('dark', w * 0.21, 0, h + 18, 120, 120, 4),
    ],
  },
  {
    type: 'upper', name: 'Tủ bếp trên', group: 'kitchen', w: 1200, d: 350, h: 700, z: 1500, hug: true, color: WHITE,
    parts: (w, d, h) => [box('white', 0, -10, 0, w, d - 20, h), ...fronts(Math.max(1, Math.round(w / 450)), w, d, 0, h)],
  },
  {
    type: 'fridge', name: 'Tủ lạnh', group: 'kitchen', w: 700, d: 700, h: 1780, hug: true, color: GREY,
    parts: (w, d, h) => [
      box('dark', 0, -20, 0, w - 20, d - 60, 40),
      box('main', 0, -20, 40, w, d - 40, h - 40),
      soft('main', 0, d / 2 - 30, 46, w - 6, 60, h * 0.6 - 50),
      soft('main', 0, d / 2 - 30, h * 0.6 + 4, w - 6, 60, h * 0.4 - 8),
      box('metal', -w / 2 + 60, d / 2 + 14, h * 0.35, 20, 28, h * 0.22),
      box('metal', -w / 2 + 60, d / 2 + 14, h * 0.64, 20, 28, h * 0.2),
    ],
  },
  { type: 'dining4', name: 'Bàn ăn 4 người', group: 'kitchen', w: 1200, d: 750, h: 750, hasKneeRoom: true, color: OAK, parts: table },
  { type: 'dining6', name: 'Bàn ăn 6 người', group: 'kitchen', w: 1600, d: 900, h: 750, hasKneeRoom: true, color: OAK, parts: table },
  {
    type: 'round', name: 'Bàn tròn', group: 'kitchen', w: 1000, d: 1000, h: 750, hasKneeRoom: true, color: WALNUT,
    parts: (w, d, h) => [
      cyl('main', 0, 0, h - 36, w, d, 36),
      cyl('dark', 0, 0, 30, 90, 90, h - 66),
      cyl('dark', 0, 0, 0, w * 0.5, d * 0.5, 30),
    ],
  },
  {
    type: 'chair', name: 'Ghế ăn', group: 'kitchen', w: 450, d: 500, h: 880, tucks: true, color: OAK,
    parts: (w, d, h) => [
      ...legs('main', w, d, 430, 36, 10),
      box('main', 0, 0, 430, w, d, 24),
      soft('soft', 0, 15, 450, w - 40, d - 70, 40),
      box('main', -w / 2 + 28, -d / 2 + 24, 454, 32, 28, h - 454),
      box('main', w / 2 - 28, -d / 2 + 24, 454, 32, 28, h - 454),
      box('main', 0, -d / 2 + 24, h - 170, w - 40, 22, 170),
    ],
  },

  /* ---------- Vệ sinh ---------- */
  {
    type: 'toilet', name: 'Bồn cầu', group: 'bath', w: 400, d: 700, h: 780, hug: true, color: WHITE,
    parts: (w, d, h) => [
      soft('main', 0, -d / 2 + 95, 380, w, 190, h - 380),
      soft('main', 0, -60, 0, w * 0.6, d * 0.68, 380),
      cyl('main', 0, d / 2 - 250, 180, w * 0.92, 500, 210),
      cyl('white', 0, d / 2 - 250, 390, w * 0.96, 500, 36),
      cyl('metal', 0, -d / 2 + 95, h, 50, 50, 10),
    ],
  },
  {
    type: 'basin', name: 'Chậu rửa mặt', group: 'bath', w: 600, d: 460, h: 850, hug: true, color: OAK,
    parts: (w, d, h) => [
      box('main', 0, -8, 300, w - 30, d - 30, h - 420),
      soft('white', 0, 0, h - 120, w, d, 120),
      cyl('glass', 0, 30, h - 4, w * 0.66, d * 0.6, 8),
      cyl('metal', 0, -d / 2 + 60, h, 36, 36, 130),
      box('metal', 0, -d / 2 + 110, h + 115, 26, 120, 20),
    ],
  },
  {
    type: 'tub', name: 'Bồn tắm', group: 'bath', w: 1600, d: 750, h: 560, hug: true, color: WHITE,
    parts: (w, d, h) => [
      soft('main', 0, 0, 0, w, d, h),
      soft('glass', 0, 0, h - 26, w - 160, d - 160, 32),
      cyl('metal', w / 2 - 50, 0, h, 40, 40, 140),
    ],
  },
  {
    type: 'shower', name: 'Phòng tắm kính', group: 'bath', w: 900, d: 900, h: 2000, hug: true, color: WHITE,
    parts: (w, d, h) => [
      box('main', 0, 0, 0, w, d, 60),
      box('glass', 0, d / 2 - 8, 60, w, 10, h - 60),
      box('glass', w / 2 - 8, 0, 60, 10, d, h - 60),
      box('metal', 0, d / 2 - 8, h - 30, w, 26, 30),
      box('metal', w / 2 - 8, 0, h - 30, 16, d, 30),
      cyl('metal', -w / 4, -d / 2 + 40, 900, 26, 26, h - 950),
      cyl('metal', -w / 4, -d / 2 + 170, h - 90, 220, 220, 20),
    ],
  },
  {
    type: 'washer', name: 'Máy giặt', group: 'bath', w: 600, d: 600, h: 850, hug: true, color: WHITE,
    parts: (w, d, h) => [
      soft('main', 0, 0, 0, w, d - 20, h),
      box('dark', 0, d / 2 - 12, h - 130, w - 80, 14, 70),
      box('glass', 0, d / 2 - 8, h * 0.28, w * 0.55, 20, w * 0.55),
    ],
  },

  /* ---------- Cầu thang ---------- */
  stair('u', 'stair-u', 'Thang chữ U', 1900, 2900),
  stair('l', 'stair-l', 'Thang chữ L', 2900, 2900),
  stair('straight', 'stair-straight', 'Thang thẳng', 4000, 900),

  /* ---------- Khác ---------- */
  {
    type: 'plant', name: 'Cây cảnh', group: 'other', w: 500, d: 500, h: 1300, color: BRICK,
    parts: (w, d, h) => [
      { ...cyl('main', 0, 0, 0, w * 0.7, d * 0.7, h * 0.26), taper: 1.25 },
      cyl('wood', 0, 0, h * 0.26, 36, 36, h * 0.36),
      ball('leaf', 0, 0, h * 0.42, w, d, h * 0.42),
      ball('leaf', w * 0.14, -d * 0.1, h * 0.66, w * 0.66, d * 0.66, h * 0.34),
      ball('leaf', -w * 0.18, d * 0.14, h * 0.58, w * 0.58, d * 0.58, h * 0.3),
    ],
  },
  {
    type: 'shoes', name: 'Tủ giày', group: 'other', w: 1000, d: 350, h: 1000, hug: true, color: WHITE,
    parts: (w, d, h) => [
      ...legs('dark', w, d, 120, 36),
      box('main', 0, -8, 120, w, d - 16, h - 120),
      ...fronts(Math.max(2, Math.round(w / 500)), w, d, 120, h - 150),
      box('wood', 0, 0, h - 24, w, d, 24),
    ],
  },
  {
    type: 'motorbike', name: 'Xe máy', group: 'other', w: 700, d: 1880, h: 1100, color: BRICK,
    parts: (w, d, h) => [
      { ...cyl('dark', 0, -d / 2 + 280, 0, 100, 560, 560), lying: true },
      { ...cyl('dark', 0, d / 2 - 280, 0, 90, 560, 560), lying: true },
      soft('main', 0, -d * 0.2, 420, 300, d * 0.42, 260),
      soft('dark', 0, -d * 0.17, 680, 280, d * 0.38, 110),
      box('dark', 0, d * 0.08, 250, 280, d * 0.22, 60),
      soft('main', 0, d * 0.23, 270, 420, 110, 620),
      box('metal', 0, d * 0.3, 280, 60, 60, 620),
      box('dark', 0, d * 0.24, h - 160, w, 40, 40),
      soft('main', 0, d * 0.25, h - 230, 260, 170, 130),
      ball('glow', 0, d * 0.29, h - 210, 130, 90, 100),
    ],
  },
]

const byType = new Map(CATALOG.map((c) => [c.type, c]))
export const isKnownType = (type: string) => byType.has(type)
export function catalogItem(type: string): CatalogItem {
  const item = byType.get(type)
  if (!item) throw new Error(`Không có món nội thất "${type}"`)
  return item
}

type Shaped = { type: string; w: number; d: number; h: number; flip?: boolean }
const mirror = <T extends { x: number; slope?: Part['slope'] }>(items: T[]): T[] =>
  items.map((p) => ({ ...p, x: -p.x, ...(p.slope?.axis === 'x' ? { slope: { ...p.slope, rise: -p.slope.rise } } : {}) }))

/** Các khối của món đồ theo đúng kích thước, đã lật gương nếu cần. */
export function partsOf({ type, w, d, h, flip }: Shaped): Part[] {
  const parts = catalogItem(type).parts(w, d, h).filter((p) => p.w > 0 && p.d > 0 && p.h > 0)
  return flip ? mirror(parts) : parts
}

/** Vùng chiếm chỗ trên mặt sàn, theo hệ tọa độ của món đồ. */
export function footprintOf({ type, w, d, flip }: Omit<Shaped, 'h'>): Rect[] {
  const rects = catalogItem(type).footprint?.(w, d) ?? [{ x: 0, y: 0, w, d }]
  return flip ? mirror(rects) : rects
}

const channel = (hex: string, i: number) => Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
const mix = (hex: string, other: string, t: number) =>
  `#${[0, 1, 2]
    .map((i) => Math.round(channel(hex, i) * (1 - t) + channel(other, i) * t).toString(16).padStart(2, '0'))
    .join('')}`

/** Màu của từng phần; `main` do người dùng chọn, `soft` là sắc nhạt hơn của nó. */
export function slotColor(slot: Slot, main: string): string {
  switch (slot) {
    case 'main': return main
    case 'soft': return mix(main, '#ffffff', 0.22)
    case 'wood': return '#a9804f'
    case 'dark': return '#2f363b'
    case 'metal': return '#a9b0b3'
    case 'white': return '#f7f6f2'
    case 'linen': return '#e9e3d6'
    case 'glass': return '#a9d3e2'
    case 'leaf': return '#4f7d4c'
    case 'red': return '#a83a2c'
    case 'glow': return '#ffe9b8'
  }
}
