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
  | 'stone' | 'water' | 'paper'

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

export type Group = 'living' | 'bedroom' | 'kitchen' | 'bath' | 'stairs' | 'garden' | 'other'

export const GROUPS: { id: Group; label: string }[] = [
  { id: 'living', label: 'Phòng khách' },
  { id: 'bedroom', label: 'Phòng ngủ' },
  { id: 'kitchen', label: 'Bếp, ăn' },
  { id: 'bath', label: 'Vệ sinh' },
  { id: 'stairs', label: 'Cầu thang' },
  { id: 'garden', label: 'Sân vườn' },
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

  {
    type: 'sofa-classic', name: 'Sofa tân cổ điển', group: 'living', w: 2200, d: 920, h: 1000, hug: true, color: INDIGO,
    parts: (w, d, h) => [
      ...[-1, 1].flatMap((i) => [-1, 1].map((j) => ball('metal', i * (w / 2 - 110), j * (d / 2 - 110), 0, 90, 90, 130))),
      soft('main', 0, 0, 110, w, d, 220),
      soft('main', 0, -d / 2 + 120, 110, w - 200, 240, h - 250),
      { ...cyl('main', 0, -d / 2 + 120, h - 230, w - 240, 230, 230), lying: true },
      ...[-1, 1].flatMap((i) => [soft('main', i * (w / 2 - 120), 30, 110, 240, d - 60, 480), ball('main', i * (w / 2 - 120), 30, 520, 240, d - 60, 200)]),
      ...[-0.5, 0.5].map((i) => soft('soft', i * (w - 500), 90, 320, (w - 510) , d - 330, 150)).map((p) => ({ ...p, w: p.w / 2, x: p.x / 2 })),
      ...Array.from({ length: 6 }, (_, i) => ball('metal', -w / 2 + 330 + ((w - 660) * i) / 5, -d / 2 + 246, h - 420, 32, 26, 32)),
    ],
  },
  {
    type: 'fireplace', name: 'Lò sưởi', group: 'living', w: 1500, d: 420, h: 1250, hug: true, color: WHITE,
    parts: (w, d, h) => [
      box('stone', 0, 0, 0, w, d, 50),
      box('main', -w / 2 + 170, 0, 50, 300, d - 60, h - 150),
      box('main', w / 2 - 170, 0, 50, 300, d - 60, h - 150),
      box('main', 0, 0, h - 430, w - 640, d - 60, 330),
      box('dark', 0, -d / 2 + 60, 50, w - 640, 120, h - 480),
      box('main', 0, 0, h - 100, w, d, 100),
      ...[-1, 0, 1].map((i): Part => ({ ...cyl('wood', i * 30, 20 + i * 70, 70 + (i ? 0 : 80), 460, 100, 100), lying: true })),
      ball('glow', -60, 20, 150, 180, 130, 260),
      ball('red', 80, 30, 140, 150, 120, 190),
      box('metal', 0, -40, h, 380, 60, 330),
    ],
  },
  {
    type: 'chandelier', name: 'Đèn chùm', group: 'living', w: 800, d: 800, h: 850, z: 2150, color: CREAM,
    parts: (w, d, h) => [
      cyl('metal', 0, 0, h * 0.45, 24, 24, h * 0.55),
      cyl('metal', 0, 0, h - 30, 130, 130, 30),
      ball('metal', 0, 0, h * 0.2, 150, 150, h * 0.3),
      box('metal', 0, 0, h * 0.26, w - 130, 22, 22),
      box('metal', 0, 0, h * 0.26, 22, d - 130, 22),
      ...Array.from({ length: 8 }, (_, i) => {
        const t = (i / 8) * 2 * Math.PI
        const [x, y] = [Math.cos(t) * (w / 2 - 60), Math.sin(t) * (d / 2 - 60)]
        return [cyl('metal', x, y, h * 0.24, 70, 70, 24), { ...cyl('glow', x, y, h * 0.3, 110, 110, 130), taper: 0.6 }]
      }).flat(),
      ball('glass', 0, 0, 0, 90, 90, 110),
    ],
  },
  {
    type: 'fan', name: 'Quạt trần', group: 'living', w: 1300, d: 1300, h: 450, z: 2550, color: WALNUT,
    parts: (w, d, h) => [
      cyl('metal', 0, 0, 40, 240, 240, 150),
      cyl('metal', 0, 0, 180, 30, 30, h - 180),
      cyl('glow', 0, 0, 0, 170, 170, 44),
      box('main', 0, 0, 90, w, 140, 14),
      box('main', 0, 0, 90, 140, d, 14),
    ],
  },
  {
    type: 'curtain', name: 'Rèm cửa', group: 'living', w: 2000, d: 160, h: 2600, hug: true, flat: true, color: CREAM,
    parts: (w, d, h) => {
      const each = Math.max(160, w * 0.27)
      return [
        { ...cyl('metal', 0, 0, h - 47, w, 26, 26), lying: true },
        ...[-1, 1].map((i) => soft('main', i * (w / 2 - 30 - each / 2), 0, 15, each, d - 40, h - 75)),
      ]
    },
  },
  {
    type: 'daybed', name: 'Sập gỗ', group: 'living', w: 1900, d: 1250, h: 480, hug: true, color: WALNUT,
    parts: (w, d, h) => [
      ...legs('main', w, d, h - 170, 130, 20),
      box('main', 0, 0, h - 170, w - 60, d - 60, 110),
      box('main', 0, 0, h - 60, w, d, 60),
      box('linen', 0, 0, h, w - 160, d - 160, 14),
      box('main', 0, 0, h + 14, 620, 420, 200),
      cyl('white', -90, 0, h + 214, 150, 150, 110),
      cyl('white', 130, 70, h + 214, 70, 70, 50),
    ],
  },
  {
    type: 'chabudai', name: 'Bàn trà kiểu Nhật', group: 'living', w: 1300, d: 850, h: 350, hasKneeRoom: true, color: OAK,
    parts: (w, d, h) => [soft('main', 0, 0, h - 50, w, d, 50), ...legs('main', w, d, h - 50, 80, 90), cyl('dark', 0, 0, h, 170, 170, 110), cyl('white', 220, 90, h, 80, 80, 60), cyl('white', -210, -80, h, 80, 80, 60)],
  },
  {
    type: 'zabuton', name: 'Đệm ngồi', group: 'living', w: 550, d: 550, h: 80, tucks: true, color: INDIGO,
    parts: (w, d, h) => [soft('main', 0, 0, 0, w, d, h), ball('soft', 0, 0, h - 8, 40, 40, 14)],
  },
  {
    type: 'screen', name: 'Bình phong', group: 'living', w: 1800, d: 300, h: 1700, color: WALNUT,
    parts: (w, d, h) => {
      const n = Math.max(2, Math.round(w / 450))
      const each = w / n
      return Array.from({ length: n }, (_, i): Part[] => {
        const x = -w / 2 + each * (i + 0.5)
        const y = (i % 2 ? 1 : -1) * (d / 2 - 30)
        return [
          box('paper', x, y, 60, each - 60, 12, h - 100),
          box('main', x - each / 2 + 20, y, 0, 36, 36, h), box('main', x + each / 2 - 20, y, 0, 36, 36, h),
          ...[0.03, 0.27, 0.5, 0.74, 0.975].map((t) => box('main', x, y, h * t, each - 40, 26, 26)),
          box('main', x, y, 60, 18, 24, h - 100),
          ...(i ? [box('main', x - each / 2, 0, h * 0.5, 24, d - 40, 24)] : []),
        ]
      }).flat()
    },
  },

  /* ---------- Phòng ngủ ---------- */
  {
    type: 'bed-canopy', name: 'Giường bốn cọc', group: 'bedroom', w: 1900, d: 2150, h: 2100, hug: true, color: WALNUT,
    parts: (w, d, h) => [
      ...bed(2)(w - 60, d - 60, 1050),
      ...legs('main', w, d, h, 70, 0),
      box('main', 0, -d / 2 + 35, h - 60, w, 60, 60), box('main', 0, d / 2 - 35, h - 60, w, 60, 60),
      box('main', -w / 2 + 35, 0, h - 60, 60, d, 60), box('main', w / 2 - 35, 0, h - 60, 60, d, 60),
      box('linen', 0, 0, h - 40, w - 90, d - 90, 12),
      ...[-1, 1].flatMap((i) => [-1, 1].map((j) => soft('linen', i * (w / 2 - 70), j * (d / 2 - 180), 60, 60, 240, h - 130))),
    ],
  },
  {
    type: 'futon', name: 'Nệm futon', group: 'bedroom', w: 1400, d: 2050, h: 260, hug: true, color: INDIGO,
    parts: (w, d, h) => [
      soft('white', 0, 0, 0, w, d, h * 0.5),
      soft('main', 0, d * 0.13, h * 0.32, w + 0, d * 0.72, h * 0.5),
      soft('soft', 0, -d * 0.2, h * 0.5, w - 10, d * 0.14, h * 0.36),
      ...[-1, 1].map((i) => soft('linen', (i * w) / 4, -d / 2 + 230, h * 0.46, w / 2 - 90, 330, h * 0.54)),
    ],
  },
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

  {
    type: 'island', name: 'Đảo bếp', group: 'kitchen', w: 1800, d: 900, h: 900, hasKneeRoom: true, color: MOSS,
    parts: (w, d, h) => [
      box('dark', 0, -110, 0, w - 80, d - 320, 80),
      box('main', 0, -110, 80, w - 40, d - 260, h - 120),
      ...Array.from({ length: 3 }, (_, i) => box('soft', (i - 1) * ((w - 40) / 3), d / 2 - 236, 120, (w - 40) / 3 - 40, 16, h - 200)),
      box('linen', 0, 0, h - 40, w, d, 40),
    ],
  },
  {
    type: 'stool', name: 'Ghế quầy', group: 'kitchen', w: 400, d: 400, h: 700, tucks: true, color: OAK,
    parts: (w, d, h) => [
      soft('main', 0, 0, h - 60, w, d, 60),
      ...legs('dark', w, d, h - 60, 30, 30),
      box('dark', 0, d / 2 - 45, 220, w - 60, 24, 24), box('dark', 0, -d / 2 + 45, 220, w - 60, 24, 24),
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

  /* ---------- Sân vườn ---------- */
  {
    type: 'tree', name: 'Cây bóng mát', group: 'garden', w: 2600, d: 2600, h: 4200, color: OAK,
    // Tán cây vươn qua đầu nên chỉ gốc cây chiếm chỗ.
    footprint: () => [{ x: 0, y: 0, w: 420, d: 420 }],
    parts: (w, d, h) => [
      { ...cyl('wood', 0, 0, 0, 240, 240, h * 0.5), taper: 0.6 },
      ball('leaf', 0, 0, h * 0.36, w * 0.8, d * 0.8, h * 0.46),
      ball('leaf', w * 0.2, -d * 0.12, h * 0.5, w * 0.6, d * 0.6, h * 0.38),
      ball('leaf', -w * 0.21, d * 0.14, h * 0.46, w * 0.58, d * 0.58, h * 0.36),
      ball('leaf', w * 0.02, d * 0.06, h * 0.64, w * 0.56, d * 0.56, h * 0.36),
      ball('leaf', -w * 0.08, -d * 0.24, h * 0.42, w * 0.5, d * 0.5, h * 0.32),
    ],
  },
  {
    type: 'palm', name: 'Cây cau', group: 'garden', w: 2400, d: 2400, h: 4200, color: MOSS,
    footprint: () => [{ x: 0, y: 0, w: 300, d: 300 }],
    parts: (w, d, h) => [
      { ...cyl('wood', 0, 0, 0, 170, 170, h * 0.72), taper: 0.7 },
      { ...cyl('leaf', 0, 0, h * 0.7, 130, 130, h * 0.14), taper: 0.6 },
      ball('leaf', 0, 0, h * 0.72, w, d, h * 0.28),
    ],
  },
  {
    type: 'pine', name: 'Cây tùng', group: 'garden', w: 1700, d: 1500, h: 2300, color: WALNUT,
    footprint: () => [{ x: 0, y: 0, w: 360, d: 360 }],
    parts: (w, d, h) => [
      { ...cyl('wood', 0, 0, 0, 170, 170, h * 0.42), taper: 0.8 },
      { ...cyl('wood', w * 0.06, 0, h * 0.4, 130, 130, h * 0.42), taper: 0.6 },
      ball('leaf', -w * 0.24, d * 0.08, h * 0.36, w * 0.52, d * 0.6, h * 0.14),
      ball('leaf', w * 0.24, -d * 0.1, h * 0.52, w * 0.52, d * 0.62, h * 0.14),
      ball('leaf', -w * 0.12, d * 0.02, h * 0.69, w * 0.5, d * 0.56, h * 0.14),
      ball('leaf', w * 0.08, 0, h * 0.84, w * 0.44, d * 0.48, h * 0.16),
    ],
  },
  {
    type: 'bamboo', name: 'Khóm trúc', group: 'garden', w: 1200, d: 450, h: 2800, color: MOSS,
    footprint: (w, d) => [{ x: 0, y: 0, w: w * 0.9, d: d * 0.6 }],
    parts: (w, d, h) => Array.from({ length: Math.max(3, Math.round(w / 170)) }, (_, i, all = Math.max(3, Math.round(w / 170))) => {
      const x = -w / 2 + 210 + ((w - 420) * i) / (all - 1)
      const y = ((i * 7) % 5 - 2) * (d * 0.09)
      const tall = h * (0.78 + ((i * 3) % 4) * 0.073)
      return [
        cyl('leaf', x, y, 0, 38, 38, tall),
        ball('leaf', x, y, tall * 0.42, 300, d * 0.6, tall * 0.2),
        ball('leaf', x + 40, y, tall * 0.66, 340, d * 0.72, tall * 0.24),
        ball('leaf', x - 30, y, tall * 0.86, 230, d * 0.5, tall * 0.14),
      ]
    }).flat(),
  },
  {
    type: 'hedge', name: 'Hàng rào cây', group: 'garden', w: 2000, d: 450, h: 900, hug: true, color: MOSS,
    parts: (w, d, h) => [
      soft('leaf', 0, 0, 0, w, d - 30, h - 40),
      ...Array.from({ length: Math.max(2, Math.round(w / 330)) }, (_, i, n = Math.max(2, Math.round(w / 330))) =>
        ball('leaf', -w / 2 + (w * (i + 0.5)) / n, (i % 2 ? 1 : -1) * 20, h * 0.62, w / n, d - 40, h * 0.38)),
    ],
  },
  {
    type: 'flowers', name: 'Bồn hoa', group: 'garden', w: 1600, d: 450, h: 550, hug: true, color: WHITE,
    parts: (w, d, h) => [
      box('stone', 0, 0, 0, w, d, h * 0.45),
      ...Array.from({ length: Math.max(3, Math.round(w / 200)) }, (_, i, n = Math.max(3, Math.round(w / 200))) => {
        const x = -w / 2 + (w * (i + 0.5)) / n
        return [
          ball('leaf', x, 0, h * 0.35, w / n, d * 0.8, h * 0.45),
          ball((['red', 'glow', 'white'] as Slot[])[i % 3], x, ((i % 3) - 1) * d * 0.16, h * 0.72, 120, 120, h * 0.26),
        ]
      }).flat(),
    ],
  },
  {
    type: 'pool', name: 'Bể bơi', group: 'garden', w: 6000, d: 3000, h: 160, color: '#e6e3da',
    parts: (w, d, h) => [
      box('main', 0, -d / 2 + 150, 0, w, 300, h),
      box('main', 0, d / 2 - 150, 0, w, 300, h),
      box('main', -w / 2 + 150, 0, 0, 300, d - 600, h),
      box('main', w / 2 - 150, 0, 0, 300, d - 600, h),
      box('water', 0, 0, 0, w - 600, d - 600, h - 60),
      cyl('metal', w / 2 - 260, -260, h, 40, 40, 620),
      cyl('metal', w / 2 - 260, 260, h, 40, 40, 620),
    ],
  },
  {
    type: 'pond', name: 'Hồ cá Koi', group: 'garden', w: 2600, d: 1600, h: 320, color: GREY,
    parts: (w, d, h) => [
      cyl('water', -w * 0.08, 0, 0, w * 0.76, d * 0.84, h * 0.4),
      cyl('water', w * 0.2, d * 0.06, 0, w * 0.5, d * 0.7, h * 0.4),
      ...Array.from({ length: 16 }, (_, i) => {
        const t = (i / 16) * 2 * Math.PI
        const size = 330 + ((i * 5) % 4) * 45
        return ball('stone', Math.cos(t) * (w / 2 - size / 2), Math.sin(t) * (d / 2 - size / 2.6), 0, size, size * 0.76, h * (0.62 + ((i * 3) % 4) * 0.12))
      }),
      ...[[-0.18, 0.1], [0.04, -0.12], [0.2, 0.12]].map(([x, y], i) => ball(i % 2 ? 'white' : 'red', w * x, d * y, h * 0.36, 260, 80, 40)),
    ],
  },
  {
    type: 'lantern', name: 'Đèn đá', group: 'garden', w: 520, d: 520, h: 1250, color: GREY,
    parts: (w, d, h) => [
      cyl('stone', 0, 0, 0, w * 0.8, d * 0.8, h * 0.09),
      { ...cyl('stone', 0, 0, h * 0.09, w * 0.34, d * 0.34, h * 0.42), taper: 0.86 },
      cyl('stone', 0, 0, h * 0.51, w * 0.74, d * 0.74, h * 0.08),
      box('glow', 0, 0, h * 0.59, w * 0.4, d * 0.4, h * 0.17),
      ...[-1, 1].flatMap((i) => [-1, 1].map((j) => box('stone', i * w * 0.2, j * d * 0.2, h * 0.59, 50, 50, h * 0.17))),
      { ...cyl('stone', 0, 0, h * 0.76, w, d, h * 0.14), taper: 0.3 },
      ball('stone', 0, 0, h * 0.88, w * 0.22, d * 0.22, h * 0.12),
    ],
  },
  {
    type: 'rocks', name: 'Đá cảnh', group: 'garden', w: 1300, d: 900, h: 700, color: GREY,
    parts: (w, d, h) => [
      ball('stone', -w * 0.14, -d * 0.06, 0, w * 0.6, d * 0.72, h),
      ball('stone', w * 0.26, d * 0.08, 0, w * 0.46, d * 0.6, h * 0.56),
      ball('stone', -w * 0.3, d * 0.28, 0, w * 0.32, d * 0.36, h * 0.34),
      ball('leaf', w * 0.06, d * 0.32, 0, w * 0.3, d * 0.28, h * 0.3),
    ],
  },
  {
    type: 'stepping', name: 'Lối đá', group: 'garden', w: 700, d: 2400, h: 30, flat: true, color: GREY,
    parts: (w, d, h) => {
      const n = Math.max(1, Math.round(d / 600))
      return Array.from({ length: n }, (_, i) =>
        soft('stone', (i % 2 ? 1 : -1) * w * 0.07, -d / 2 + (d * (i + 0.5)) / n, 0, w * 0.82, (d / n) * 0.76, h))
    },
  },
  {
    type: 'lounger', name: 'Ghế nằm', group: 'garden', w: 700, d: 1950, h: 700, color: OAK,
    parts: (w, d, h) => [
      ...legs('main', w, d, 260, 50, 60),
      box('main', 0, 0, 260, w, d, 40),
      soft('white', 0, d * 0.14, 300, w - 40, d * 0.7, 90),
      { ...soft('white', 0, -d * 0.33, 300 + (h - 390) / 2, w - 40, d * 0.3, 90), slope: { axis: 'y', rise: -(h - 390) / (d * 0.3) } },
    ],
  },
  {
    type: 'parasol', name: 'Bàn và ô che', group: 'garden', w: 2400, d: 2400, h: 2500, color: CREAM,
    footprint: () => [{ x: 0, y: 0, w: 900, d: 900 }],
    parts: (w, d, h) => [
      cyl('wood', 0, 0, 700, 900, 900, 36),
      cyl('dark', 0, 0, 0, 420, 420, 60),
      cyl('dark', 0, 0, 60, 55, 55, h - 100),
      { ...cyl('main', 0, 0, h - 480, w, d, 440), taper: 0.04 },
      cyl('soft', 0, 0, h - 540, w, d, 60),
    ],
  },
  {
    type: 'car', name: 'Ô tô', group: 'garden', w: 1850, d: 4500, h: 1500, color: WHITE,
    parts: (w, d, h) => [
      ...[-1, 1].flatMap((i) => [-0.31, 0.31].map((y): Part => ({ ...cyl('dark', i * (w / 2 - 130), d * y, 0, 230, 660, 660), lying: true }))),
      ...[-1, 1].flatMap((i) => [-0.31, 0.31].map((y): Part => ({ ...cyl('metal', i * (w / 2 - 125), d * y, 130, 236, 400, 400), lying: true }))),
      soft('main', 0, 0, 260, w - 40, d, h * 0.38),
      soft('dark', 0, -d * 0.05, h * 0.52, w - 190, d * 0.52, h * 0.4),
      soft('main', 0, -d * 0.06, h * 0.9, w - 260, d * 0.36, h * 0.1),
      ...[-1, 1].flatMap((i) => [
        box('glow', i * (w / 2 - 280), d / 2 - 14, 560, 330, 40, 110),
        box('red', i * (w / 2 - 260), -d / 2 + 14, 600, 300, 40, 100),
        box('main', i * (w / 2 - 65), d * 0.17, 900, 130, 90, 90),
      ]),
      box('dark', 0, d / 2 - 12, 330, w * 0.5, 40, 130),
    ],
  },
  {
    type: 'column', name: 'Cột tròn', group: 'garden', w: 420, d: 420, h: 3000, color: WHITE,
    parts: (w, d, h) => [
      box('main', 0, 0, 0, w, d, 120),
      cyl('main', 0, 0, 120, w * 0.88, d * 0.88, 80),
      { ...cyl('main', 0, 0, 200, w * 0.72, d * 0.72, h - 440), taper: 0.86 },
      cyl('main', 0, 0, h - 240, w * 0.8, d * 0.8, 90),
      box('main', 0, 0, h - 150, w, d, 150),
    ],
  },
  {
    type: 'post', name: 'Cột vuông', group: 'garden', w: 200, d: 200, h: 3000, color: WALNUT,
    parts: (w, d, h) => [box('main', 0, 0, 0, w - 50, d - 50, h), box('stone', 0, 0, 0, w, d, 90)],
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
    case 'stone': return '#a9a79e'
    case 'water': return '#5fb0c9'
    case 'paper': return '#f8f1de'
  }
}
