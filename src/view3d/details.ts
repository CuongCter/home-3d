import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SurfaceId } from './materials'
import { boxUv, cushion, drum, extrude, lathe, limb, move, orb, ring, slab, tube, type P3, type Piece } from './shapes'

/**
 * Mô hình chi tiết cho những món mà vài khối hộp không đủ giống thật. Món nào không có
 * ở đây thì dựng thẳng từ các khối trong danh mục. Đơn vị mm, z hướng ra mặt trước.
 */
interface Size {
  w: number
  d: number
  h: number
  main: string
  /** Gỗ mộc hay gỗ sơn, tùy màu đã chọn. */
  wood: SurfaceId
}
export interface Detail {
  pieces: Piece[]
  glass?: Piece[]
  water?: Piece[]
}

const tint = (hex: string, by: number) => new Color(hex).lerp(new Color(by > 0 ? '#ffffff' : '#000000'), Math.abs(by))
const both = <T,>(f: (side: 1 | -1) => T[]): T[] => [...f(-1), ...f(1)]
const corners = <T,>(f: (i: 1 | -1, j: 1 | -1) => T): T[] => both((i) => both((j) => [f(i, j)]))
const range = <T,>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i))

/** Uốn cong một tấm theo chiều ngang, như lưng ghế ôm người. */
function bend(g: BufferGeometry, k: number): BufferGeometry {
  const at = g.getAttribute('position')
  for (let i = 0; i < at.count; i++) at.setZ(i, at.getZ(i) + k * at.getX(i) ** 2)
  g.computeVertexNormals()
  return g
}

/** Vỏ căng qua các mặt cắt khép kín có cùng số điểm, bịt hai đầu. */
function loft(rings: P3[][], size: P3): BufferGeometry {
  const n = rings[0].length
  const p: number[] = []
  const quad = (a: P3, b: P3, c: P3, d: P3) => p.push(...a, ...b, ...c, ...a, ...c, ...d)
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < n; j++) quad(rings[i][j], rings[i][(j + 1) % n], rings[i + 1][(j + 1) % n], rings[i + 1][j])
  for (const [r, flip] of [[rings[0], true], [rings.at(-1)!, false]] as const) {
    const mid = [0, 1, 2].map((k) => r.reduce((s, q) => s + q[k], 0) / n) as P3
    for (let j = 0; j < n; j++) p.push(...mid, ...(flip ? [...r[(j + 1) % n], ...r[j]] : [...r[j], ...r[(j + 1) % n]]))
  }
  const raw = new BufferGeometry()
  raw.setAttribute('position', new Float32BufferAttribute(p, 3))
  const g = mergeVertices(raw, 0.01)
  g.computeVertexNormals()
  const out = g.toNonIndexed()
  raw.dispose()
  g.dispose()
  return boxUv(out, size)
}
/** Mặt cắt tròn góc: nửa rộng `a`, từ `y0` đến `y1`, `k` càng nhỏ càng vuông. */
const section = (a: number, y0: number, y1: number, z: number, k: number, n = 28, taper = 1): P3[] =>
  range(n, (i) => {
    const t = (i / n) * Math.PI * 2
    const [c, s] = [Math.cos(t), Math.sin(t)]
    const y = Math.sign(s) * Math.abs(s) ** k
    return [a * (1 + ((taper - 1) * (y + 1)) / 2) * Math.sign(c) * Math.abs(c) ** k, (y0 + y1) / 2 + ((y1 - y0) / 2) * y, z]
  })
/** Nội suy trơn theo bảng [vị trí, giá trị] xếp tăng dần. */
const curve = (table: [number, number][]) => (t: number) => {
  const i = Math.max(1, table.findIndex(([at]) => at >= t))
  const [[a, p], [b, q]] = [table[i - 1], table[i]]
  const s = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return p + (q - p) * s * s * (3 - 2 * s)
}

const feet = (w: number, d: number, h: number, r: number, inset: number, surface: SurfaceId, color: string): Piece[] =>
  corners((i, j) => ({
    geometry: limb([i * (w / 2 - inset), h, j * (d / 2 - inset)], [i * (w / 2 - inset * 0.6), 0, j * (d / 2 - inset * 0.6)], r, r * 0.6, 12),
    surface, color,
  }))

/* ---------- Ghế ngồi ---------- */

function sofaBody(seats: number, { w, d, h, main }: Size, armRight = true): Piece[] {
  const arm = Math.min(170, w * 0.2)
  const cloth = (geometry: BufferGeometry, color: string | Color = main): Piece => ({ geometry, surface: 'fabric', color })
  const inner = w - arm * (armRight ? 2 : 1)
  const x0 = -w / 2 + arm
  const seat = inner / seats
  const out: Piece[] = [
    ...feet(w, d, 110, 24, 70, 'wood', '#5f432f'),
    cloth(move(cushion(w - 24, 190, d - 24, { radius: 26, segments: 6 }), 0, 195, 0)),
    cloth(move(cushion(w - 30, h - 210, 190, { radius: 60, puff: 0.04, wrinkle: 2, segments: 12 }).rotateX(-0.09), 0, 110 + (h - 150) / 2, -d / 2 + 125)),
  ]
  for (const s of armRight ? [-1, 1] : [-1])
    out.push(cloth(move(cushion(arm, h * 0.72 - 110, d - 20, { radius: 58, puff: 0.06, wrinkle: 2, segments: 12, seed: s + 3 }), s * (w / 2 - arm / 2), 110 + (h * 0.72 - 110) / 2, 0)))
  for (let i = 0; i < seats; i++) {
    const x = x0 + seat * (i + 0.5)
    out.push(cloth(move(cushion(seat - 8, 165, d - 235, { radius: 52, puff: 0.13, wrinkle: 4, segments: 14, seed: i + 7 }), x, 360, 95), tint(main, 0.07)))
    out.push(cloth(move(cushion(seat - 18, h * 0.5, 190, { radius: 80, puff: 0.3, wrinkle: 6, segments: 14, seed: i + 17 }).rotateX(-0.2), x, 420 + h * 0.23, -d / 2 + 285), tint(main, 0.1)))
  }
  return out
}
const throwPillow = (x: number, y: number, z: number, turn: number, color: string, seed: number, size = 420): Piece => ({
  geometry: move(cushion(size, size, 150, { radius: 74, puff: 0.62, wrinkle: 5, segments: 14, seed }).rotateX(-0.32).rotateY(turn), x, y, z),
  surface: 'fabric', color,
})
const sofa = (seats: number) => (s: Size): Detail => ({
  pieces: [
    ...sofaBody(seats, s),
    // Ghế bành chật nên không để gối tựa.
    ...(seats > 1
      ? [throwPillow(-s.w / 2 + 330, 610, -40, 0.35, '#d9a441', 31), throwPillow(s.w / 2 - 330, 610, -30, -0.4, '#ece4d4', 32), ...(seats > 2 ? [throwPillow(s.w / 2 - 520, 590, 20, -0.12, '#6f8f8a', 33, 360)] : [])]
      : []),
  ],
})

function chair({ w, d, h, main, wood }: Size): Detail {
  const seat = 450
  const back = (g: BufferGeometry, y: number, z: number): Piece => ({ geometry: move(bend(g, 0.0009), 0, y, z), surface: wood, color: main })
  return {
    pieces: [
      ...both((i) => [
        { geometry: limb([i * (w / 2 - 40), seat, d / 2 - 45], [i * (w / 2 - 22), 0, d / 2 - 22], 19, 12, 12), surface: wood, color: main },
        { geometry: tube([[i * (w / 2 - 24), 0, -d / 2 + 14], [i * (w / 2 - 38), seat, -d / 2 + 52], [i * (w / 2 - 34), h * 0.8, -d / 2 + 30], [i * (w / 2 - 36), h - 12, -d / 2 + 8]], 17, { sides: 12, segments: 18 }), surface: wood, color: main } as Piece,
        { geometry: slab(24, 40, d - 110, 4).translate(i * (w / 2 - 36), seat - 42, 0), surface: wood, color: main },
      ]),
      { geometry: slab(w - 90, 40, 22, 4).translate(0, seat - 42, d / 2 - 50), surface: wood, color: main },
      { geometry: move(cushion(w - 18, 26, d - 36, { radius: 13, segments: 8 }), 0, seat - 8, 4), surface: wood, color: main },
      { geometry: move(cushion(w - 46, 52, d - 78, { radius: 26, puff: 0.3, wrinkle: 2, segments: 12, seed: 5 }), 0, seat + 26, 10), surface: 'fabric', color: tint(main, 0.35) },
      back(cushion(w - 76, 88, 20, { radius: 10, segments: 10 }), h - 62, -d / 2 - 18),
      back(cushion(w - 78, 40, 16, { radius: 8, segments: 10 }), h - 190, -d / 2 + 2),
      back(cushion(w - 80, 40, 16, { radius: 8, segments: 10 }), h - 290, -d / 2 + 14),
    ],
  }
}

function office({ w, d, h, main }: Size): Detail {
  const r = Math.min(w, d) / 2 - 34
  const cloth: SurfaceId = 'fabric'
  return {
    pieces: [
      ...range(5, (i) => {
        const a = (i / 5) * Math.PI * 2 + 0.3
        const [x, z] = [Math.sin(a) * r, Math.cos(a) * r]
        return [
          { geometry: limb([0, 118, 0], [x, 66, z], 26, 15, 10), surface: 'chrome', color: '#c5cacd' },
          { geometry: drum(52, 24, 52).rotateZ(Math.PI / 2).rotateY(a).translate(x + 13 * Math.cos(a), 27, z - 13 * Math.sin(a)), surface: 'rubber', color: '#24282b' },
          { geometry: drum(52, 24, 52).rotateZ(Math.PI / 2).rotateY(a).translate(x - 13 * Math.cos(a), 27, z + 13 * Math.sin(a)), surface: 'rubber', color: '#24282b' },
        ] as Piece[]
      }).flat(),
      { geometry: drum(58, 170, 58).translate(0, 190, 0), surface: 'dark', color: '#2a2f33' },
      { geometry: drum(32, 160, 32).translate(0, 340, 0), surface: 'chrome', color: '#c5cacd' },
      { geometry: slab(230, 36, 260, 10).translate(0, 420, 0), surface: 'dark', color: '#2a2f33' },
      { geometry: move(cushion(w * 0.82, 92, d * 0.8, { radius: 44, puff: 0.16, wrinkle: 2, segments: 14 }), 0, 478, 25), surface: cloth, color: main },
      { geometry: tube([[0, 420, -90], [0, 430, -d / 2 + 30], [0, 560, -d / 2 + 14], [0, 700, -d / 2 + 34]], 20, { sides: 10 }), surface: 'dark', color: '#2a2f33' },
      { geometry: move(bend(cushion(w * 0.76, h - 560, 60, { radius: 28, puff: 0.12, segments: 14 }), 0.0011).rotateX(-0.12), 0, 560 + (h - 560) / 2, -d / 2 + 34), surface: cloth, color: tint(main, 0.08) },
      ...both((i) => [
        { geometry: tube([[i * 120, 425, 0], [i * (w / 2 - 28), 440, 0], [i * (w / 2 - 20), 560, 0], [i * (w / 2 - 22), 650, 10]], 13), surface: 'dark', color: '#2a2f33' } as Piece,
        { geometry: move(cushion(62, 28, 240, { radius: 13, segments: 6 }), i * (w / 2 - 28), 662, 20), surface: 'leather', color: '#22272a' } as Piece,
      ]),
    ],
  }
}

/* ---------- Giường ---------- */

function bedding({ w, d, h, main, wood }: Size, pillows: number, headboard = true): Piece[] {
  const linen = '#f4f0e8'
  const each = (w - 120) / pillows
  const cover = WOODY_COVER(main)
  return [
    ...corners((i, j): Piece => ({ geometry: limb([i * (w / 2 - 70), 90, j * (d / 2 - 90)], [i * (w / 2 - 60), 0, j * (d / 2 - 80)], 32, 22, 12), surface: wood, color: main })),
    { geometry: slab(w, 210, d - 40, 14).translate(0, 185, 20), surface: wood, color: main },
    ...(headboard
      ? [
          { geometry: slab(w, h, 46, 12).translate(0, h / 2, -d / 2 + 26), surface: wood, color: main } as Piece,
          ...range(pillows * 2, (i): Piece => {
            const cell = (w - 100) / (pillows * 2)
            return { geometry: move(cushion(cell - 8, h * 0.42, 60, { radius: 26, puff: 0.18, segments: 8, seed: i }), -w / 2 + 50 + cell * (i + 0.5), h * 0.74, -d / 2 + 62), surface: 'fabric', color: tint(main, 0.42) }
          }),
        ]
      : []),
    { geometry: move(cushion(w - 50, 230, d - 110, { radius: 66, puff: 0.02, wrinkle: 2, segments: 12 }), 0, 385, 25), surface: 'fabric', color: linen },
    // Chăn trùm quá mép nệm, một đoạn gập lại ở phía gối.
    { geometry: move(cushion(w + 34, 250, d * 0.66, { radius: 74, puff: 0.05, wrinkle: 15, segments: 34, seed: 4 }), 0, 412, d * 0.165), surface: 'fabric', color: cover },
    { geometry: move(cushion(w + 40, 66, d * 0.13, { radius: 32, puff: 0.12, wrinkle: 9, segments: 26, seed: 8 }), 0, 535, -d * 0.14), surface: 'fabric', color: '#faf8f3' },
    ...range(pillows, (i): Piece => ({
      geometry: move(cushion(each - 30, 175, 440, { radius: 84, puff: 0.58, wrinkle: 7, segments: 18, seed: i + 20 }).rotateX(0.3).rotateY((i - (pillows - 1) / 2) * 0.05), -w / 2 + 60 + each * (i + 0.5), 575, -d / 2 + 285),
      surface: 'fabric', color: '#fbfaf6',
    })),
    ...(pillows > 1 ? [throwPillow(0, 640, -d / 2 + 560, 0.06, '#c9b28a', 28, 400)] : []),
  ]
}
/** Chăn hợp tông: sắc trầm nhạt của màu giường. */
const WOODY_COVER = (main: string) => new Color(main).lerp(new Color('#c9cfc6'), 0.72)

/* ---------- Xe cộ ---------- */

function wheel(x: number, z: number, radius: number, wide: number, spokes: number, rim: number): Piece[] {
  const spin = (g: BufferGeometry) => g.rotateY(Math.PI / 2).translate(x, radius, z)
  const s = Math.sign(x) || 1
  return [
    { geometry: spin(ring(radius - wide * 0.36, wide * 0.36, 14, 44).scale(1, 1, 1.35)), surface: 'rubber', color: '#1c1f21' },
    { geometry: drum(rim * 1.9, wide * 0.5, rim * 1.9).rotateZ(Math.PI / 2).translate(x - s * wide * 0.14, radius, z), surface: 'dark', color: '#33393d' },
    { geometry: spin(ring(rim * 0.97, 13, 8, 40)), surface: 'chrome', color: '#d4d8da' },
    { geometry: drum(rim * 0.42, wide * 0.72, rim * 0.42).rotateZ(Math.PI / 2).translate(x, radius, z), surface: 'chrome', color: '#d4d8da' },
    ...range(spokes, (i): Piece => {
      const a = (i / spokes) * Math.PI * 2
      return { geometry: limb([x + s * wide * 0.27, radius, z], [x + s * wide * 0.24, radius + Math.cos(a) * rim, z + Math.sin(a) * rim], rim * 0.13, rim * 0.09, 6), surface: 'chrome', color: '#c9ced1' }
    }),
  ]
}

function car({ w, d, h, main }: Size): Detail {
  const half = w / 2 - 65
  const L = d / 2
  const top = curve([[-1, 0.5], [-0.95, 0.585], [-0.72, 0.635], [0.3, 0.635], [0.62, 0.6], [0.88, 0.535], [0.97, 0.47], [1, 0.4]])
  const low = curve([[-1, 0.3], [-0.9, 0.16], [0.9, 0.14], [1, 0.24]])
  const wide = curve([[-1, 0.8], [-0.93, 0.92], [-0.6, 1], [0.55, 1], [0.86, 0.95], [0.96, 0.85], [1, 0.72]])
  const stops = [-1, -0.985, -0.95, -0.88, -0.78, -0.62, -0.4, -0.15, 0.1, 0.3, 0.45, 0.6, 0.72, 0.82, 0.9, 0.955, 0.985, 1]
  const body = loft(stops.map((t) => section(half * wide(t), h * low(t), h * top(t), L * t, 0.42, 36, 0.9)), [w, h, d])
  // Khoang kính thuôn dần về nóc, kính lái và kính hậu xuôi.
  const roof = curve([[-0.8, 0.63], [-0.5, 0.955], [-0.22, 1], [0.02, 0.99], [0.4, 0.625]])
  const cabinStops = [-0.8, -0.7, -0.6, -0.5, -0.38, -0.22, -0.08, 0.02, 0.12, 0.22, 0.32, 0.4]
  const cabin = (grow: number, from: number, to: number, base: (t: number) => number) =>
    loft(cabinStops.filter((t) => t >= from && t <= to).map((t) => section((half - 45) * wide(t) + grow, base(t), h * roof(t) + grow - 6, L * t, 0.5, 32, 0.74)), [w, h, d])
  const wheelR = Math.min(330, h * 0.22)
  const axles = [L * 0.62, -L * 0.6]
  const dark = '#1b1f22'
  const side = (t: number) => half * wide(t)
  const paint = (geometry: BufferGeometry): Piece => ({ geometry, surface: 'carpaint', color: main })
  return {
    pieces: [
      paint(body),
      { geometry: cabin(0, -0.8, 0.4, () => h * 0.56), surface: 'screen', color: '#14191c' },
      paint(cabin(7, -0.5, 0.02, (t) => h * roof(t) - 62)),
      // Trụ kính; trụ sau là cả một mảng thân xe ôm lấy khoang.
      paint(cabin(5, -0.7, -0.5, () => h * 0.56)),
      ...both((i) => [
        paint(tube([[i * (half - 45) * 0.93, h * 0.625, L * 0.39], [i * (half - 45) * 0.735, h * 0.79, L * 0.2], [i * (half - 45) * 0.67, h * 0.955, L * 0.02]], 22, { sides: 8 })),
        paint(limb([i * (half - 45) * 0.97, h * 0.62, -L * 0.16], [i * (half - 45) * 0.76, h * 0.95, -L * 0.2], 20, 16, 8)),
        // Khe cửa, tay nắm và gương.
        ...[0.3, -0.16, -0.52].map((t): Piece => ({ geometry: tube([[i * (side(t) * 0.955 + 3), h * 0.6, L * t], [i * (side(t) + 1), h * 0.42, L * t], [i * (side(t) * 0.99), h * 0.24, L * t]], 3.4, { sides: 5 }), surface: 'rubber', color: dark })),
        ...[0.0, -0.42].map((t): Piece => ({ geometry: move(cushion(16, 22, 170, { radius: 7, segments: 4 }), i * (side(t) * 0.985 + 3), h * 0.515, L * t), surface: 'chrome', color: '#d4d8da' })),
        paint(move(cushion(150, 105, 90, { radius: 42, segments: 8 }), i * (half + 20), h * 0.665, L * 0.29)),
        { geometry: tube([[i * (side(0) + 2), h * 0.17, L * 0.4], [i * (side(0) + 6), h * 0.165, 0], [i * (side(0) + 2), h * 0.17, -L * 0.4]], 20, { sides: 6 }), surface: 'rubber', color: dark } as Piece,
        ...axles.flatMap((z) => [
          { geometry: drum(wheelR * 2.32, 24, wheelR * 2.32, 1, 40).rotateZ(Math.PI / 2).translate(i * (side(z / L) - 5), wheelR + 6, z), surface: 'rubber', color: '#101314' } as Piece,
          ...wheel(i * (half - 62), z, wheelR, 215, 5, wheelR * 0.68),
        ]),
        // Đèn trước, đèn sau.
        { geometry: orb(330, 105, 190).rotateY(i * 0.42).translate(i * half * 0.7, h * 0.44, L * 0.925), surface: 'ceramic', color: '#eef4f6' } as Piece,
        { geometry: orb(120, 70, 120).translate(i * half * 0.66, h * 0.442, L * 0.975), surface: 'glow', color: '#fff6df' } as Piece,
        { geometry: orb(330, 120, 130).rotateY(-i * 0.35).translate(i * half * 0.72, h * 0.53, -L * 0.955), surface: 'ceramic', color: '#a51d1d' } as Piece,
      ]),
      { geometry: move(cushion(w * 0.5, 120, 46, { radius: 20, segments: 6 }), 0, h * 0.35, L + 1), surface: 'dark', color: dark },
      ...range(3, (i): Piece => ({ geometry: slab(w * 0.46, 8, 10, 2).translate(0, h * 0.35 - 34 + i * 34, L + 24), surface: 'chrome', color: '#cfd4d6' })),
      ...[1, -1].map((s): Piece => ({ geometry: slab(430, 105, 10, 2).translate(0, s > 0 ? h * 0.255 : h * 0.4, s * (L + 8)), surface: 'lacquer', color: '#f2f2ee' })),
    ],
  }
}

function scooter({ w, d, h, main }: Size): Detail {
  const [front, rear] = [d / 2 - 255, -d / 2 + 275]
  const paint = (geometry: BufferGeometry): Piece => ({ geometry, surface: 'carpaint', color: main })
  const dark = (geometry: BufferGeometry, surface: SurfaceId = 'dark'): Piece => ({ geometry, surface, color: '#23282b' })
  const tail = [[-0.485, 40, 560, 690], [-0.44, 88, 500, 735], [-0.34, 132, 430, 745], [-0.2, 150, 380, 735], [-0.06, 142, 350, 720], [0.02, 118, 300, 650], [0.05, 90, 290, 560]]
  return {
    pieces: [
      ...wheel(0.01, front, 250, 100, 8, 150), ...wheel(0.01, rear, 250, 110, 8, 150),
      paint(loft(tail.map(([t, a, y0, y1]) => section(a, y0, y1, d * t, 0.62, 24, 0.82)), [w, h, d])),
      // Yên hai đoạn.
      dark(loft([[-0.41, 60, 735, 775], [-0.39, 105, 725, 812], [-0.28, 128, 720, 822], [-0.17, 135, 715, 800], [-0.05, 118, 705, 785], [0.015, 84, 700, 760], [0.025, 40, 705, 735]].map(([t, a, y0, y1]) => section(a, y0, y1, d * t, 0.6, 24, 0.86)), [w, h, d]), 'leather'),
      // Sàn để chân và yếm.
      dark(loft([[0.0, 130, 250, 300], [0.1, 150, 245, 290], [0.2, 140, 260, 310], [0.23, 110, 300, 350]].map(([t, a, y0, y1]) => section(a, y0, y1, d * t, 0.4, 20)), [w, h, d])),
      paint(loft([[290, 150, 0.2, 60], [420, 205, 0.215, 66], [600, 215, 0.232, 74], [760, 170, 0.225, 82], [880, 95, 0.205, 78], [930, 60, 0.195, 66]].map(([y, a, t, deep]) =>
        range(20, (k): P3 => {
          const q = (k / 20) * Math.PI * 2
          return [a * Math.cos(q), y, d * t + deep * Math.sin(q) - (a * Math.cos(q)) ** 2 * 0.0011]
        }).toReversed()), [w, h, d])),
      paint(move(cushion(300, 150, 210, { radius: 74, segments: 12 }), 0, h - 110, d * 0.2)),
      { geometry: orb(170, 125, 90).translate(0, h - 105, d * 0.2 + 92), surface: 'ceramic', color: '#f1f5f5' },
      { geometry: orb(80, 70, 50).translate(0, h - 105, d * 0.2 + 118), surface: 'glow', color: '#fff6df' },
      ...both((i) => [
        { geometry: tube([[0, h - 100, d * 0.18], [i * 150, h - 82, d * 0.165], [i * (w / 2 - 110), h - 92, d * 0.13]], 13), surface: 'chrome', color: '#cfd4d6' } as Piece,
        dark(limb([i * (w / 2 - 125), h - 91, d * 0.132], [i * (w / 2 - 6), h - 98, d * 0.108], 18, 19, 12), 'rubber'),
        dark(tube([[i * 175, h - 85, d * 0.16], [i * 205, h - 10, d * 0.158], [i * 225, h + 30, d * 0.15]], 6)),
        { geometry: orb(115, 78, 26).rotateY(i * 0.12).translate(i * 235, h + 52, d * 0.147), surface: 'dark', color: '#23282b' } as Piece,
        { geometry: orb(98, 62, 10).rotateY(i * 0.12).translate(i * 234, h + 52, d * 0.147 - 11), surface: 'mirror', color: '#dfe7ea' } as Piece,
        { geometry: limb([i * 62, 250, front], [i * 58, 560, d * 0.235], 17, 21, 10), surface: 'chrome', color: '#b9bfc2' } as Piece,
        { geometry: orb(60, 46, 90).translate(i * 130, 640, -d * 0.45), surface: 'ceramic', color: '#e07b1c' } as Piece,
      ]),
      // Chắn bùn trước uốn theo bánh.
      paint(tube(range(7, (i): P3 => { const a = -0.6 + (i / 6) * 1.95; return [0, 250 + Math.cos(a) * 282, front - Math.sin(a) * 282] }), 44, { sides: 12, segments: 20 }).scale(1.35, 1, 1)),
      { geometry: orb(210, 60, 60).translate(0, 655, -d * 0.482), surface: 'ceramic', color: '#a51d1d' },
      dark(slab(190, 135, 8, 3).rotateX(-0.25).translate(0, 520, -d / 2 + 30)),
      { geometry: tube([[95, 260, -d * 0.05], [125, 235, -d * 0.16], [140, 270, rear], [150, 330, -d * 0.46]], 26, { tip: 48, sides: 14 }), surface: 'steel', color: '#8f979b' },
      { geometry: limb([-20, 250, 0.02 * d], [-150, 6, 0.0 * d], 12, 10, 8), surface: 'dark', color: '#23282b' },
      dark(cushion(170, 210, 330, { radius: 60, segments: 8 }).translate(-40, 290, rear + 120)),
    ],
  }
}

/* ---------- Vệ sinh ---------- */

const faucet = (x: number, y: number, z: number, tall: number, reach: number): Piece[] => [
  { geometry: drum(52, 12, 52).translate(x, y + 6, z), surface: 'chrome', color: '#d6dadc' },
  { geometry: tube([[x, y, z], [x, y + tall * 0.7, z], [x, y + tall, z + reach * 0.35], [x, y + tall * 0.94, z + reach * 0.85], [x, y + tall * 0.8, z + reach]], 14, { sides: 12, segments: 30 }), surface: 'chrome', color: '#d6dadc' },
  { geometry: limb([x + 18, y + 34, z], [x + 78, y + 62, z], 9, 6, 8), surface: 'chrome', color: '#d6dadc' },
]

function toilet({ w, d, h, main }: Size): Detail {
  const cz = d / 2 - 262
  const c = (geometry: BufferGeometry): Piece => ({ geometry, surface: 'ceramic', color: main })
  const oval = range(40, (i): [number, number] => {
    const t = (i / 40) * Math.PI * 2
    return [Math.cos(t) * w * 0.46, Math.sin(t) * 250 * (Math.sin(t) > 0 ? 1 : 0.86)]
  })
  return {
    pieces: [
      c(lathe([[0, 0], [112, 0], [118, 14], [106, 90], [112, 170], [150, 270], [184, 345], [188, 385], [0, 385]], w / 410, 1.32).translate(0, 0, cz)),
      c(move(cushion(w * 0.56, 330, d * 0.44, { radius: 50, segments: 8 }), 0, 185, -d * 0.17)),
      c(extrude(oval, 22, { bevel: 8 }).rotateX(Math.PI / 2).translate(0, 398, cz)),
      c(extrude(oval.map(([x, y]) => [x * 0.985, y * 0.985] as [number, number]), 24, { bevel: 10 }).rotateX(Math.PI / 2).translate(0, 424, cz)),
      c(move(cushion(w, h - 400, 185, { radius: 34, segments: 8 }), 0, 385 + (h - 400) / 2, -d / 2 + 96)),
      c(move(cushion(w + 8, 34, 196, { radius: 14, segments: 6 }), 0, h - 14, -d / 2 + 98)),
      { geometry: drum(46, 10, 46).translate(0, h + 6, -d / 2 + 96), surface: 'chrome', color: '#d6dadc' },
    ],
  }
}

function basin({ w, d, h, main, wood }: Size): Detail {
  const r = Math.min(w, d) * 0.41
  return {
    pieces: [
      { geometry: slab(w - 20, h - 420, d - 24, 6).translate(0, 300 + (h - 420) / 2, -8), surface: wood, color: main },
      ...both((i): Piece[] => [
        { geometry: slab(w / 2 - 18, h - 440, 18, 4).translate(i * (w / 4 - 3), 300 + (h - 420) / 2, d / 2 - 14), surface: wood, color: main },
        { geometry: slab(12, 130, 14, 4).translate(i * 34, h - 230, d / 2 + 2), surface: 'chrome', color: '#d6dadc' },
      ]),
      { geometry: slab(w, 36, d, 5).translate(0, h - 102, 0), surface: 'stone', color: '#e4e1da' },
      { geometry: lathe([[0, 6], [r * 0.5, 0], [r * 0.8, 24], [r, 118], [r - 6, 124], [r - 14, 118], [r * 0.74, 44], [r * 0.4, 28], [0, 26]], (w * 0.41) / r, 1).translate(0, h - 84, 20), surface: 'ceramic', color: '#f8f7f3' },
      { geometry: drum(34, 6, 34).translate(0, h - 54, 20), surface: 'chrome', color: '#d6dadc' },
      ...faucet(0, h - 84, -d / 2 + 52, 235, 130),
    ],
  }
}

function tub({ w, d, h, main }: Size): Detail {
  const [a, b] = [w / 2 - 6, d / 2 - 6]
  const shell = (k: number, y: number, e = 0.55) => section(1, 0, 0, 0, 1, 44).map((_, i): P3 => {
    const t = (i / 44) * Math.PI * 2
    const [c, s] = [Math.cos(t), Math.sin(t)]
    return [Math.sign(c) * Math.abs(c) ** e * (a - k), y, -Math.sign(s) * Math.abs(s) ** e * (b - k)]
  })
  return {
    pieces: [
      { geometry: loft([shell(60, 0), shell(48, 30), shell(22, h * 0.6), shell(4, h - 34), shell(0, h - 12), shell(8, h), shell(52, h), shell(66, h - 14), shell(90, h * 0.55), shell(130, 130), shell(220, 100)], [w, h, d]), surface: 'ceramic', color: main },
      ...faucet(w / 2 - 34, h, 0, 170, 0.1).map((p, i) => (i === 1 ? { ...p, geometry: tube([[w / 2 - 34, h, 0], [w / 2 - 34, h + 130, 0], [w / 2 - 80, h + 175, 0], [w / 2 - 150, h + 140, 0]], 15, { sides: 12, segments: 26 }) } : p)),
    ],
    water: [{ geometry: loft([shell(100, h * 0.6), shell(78, h - 110)], [w, h, d]), surface: 'ceramic', color: '#dff0f0' }],
  }
}

/* ---------- Đèn, quạt, rèm ---------- */

function lamp({ w, d, h, main }: Size): Detail {
  const r = Math.min(w, d) / 2
  return {
    pieces: [
      { geometry: lathe([[0, 0], [r * 0.62, 0], [r * 0.64, 12], [r * 0.2, 26], [0, 28]]), surface: 'brass', color: '#b8955a' },
      { geometry: drum(20, h - 260, 20).translate(0, (h - 240) / 2, 0), surface: 'brass', color: '#b8955a' },
      // Chao đèn mỏng, hở trên dưới nên nhìn thấy bóng bên trong.
      { geometry: lathe([[r * 0.985, h - 310], [r * 0.68, h - 4], [r * 0.7, h], [r, h - 312], [r * 0.985, h - 310]]), surface: 'glow', color: new Color(main).lerp(new Color('#ffe6b0'), 0.4) },
      { geometry: orb(74, 96, 74).translate(0, h - 200, 0), surface: 'glow', color: '#fff2cc' },
    ],
  }
}

function chandelier({ w, d, h, main }: Size): Detail {
  const brass = (geometry: BufferGeometry): Piece => ({ geometry, surface: 'brass', color: '#d0a85c' })
  const arms = 8
  return {
    pieces: [
      brass(lathe([[0, h], [70, h], [62, h - 26], [14, h - 44], [0, h - 44]])),
      ...range(Math.max(2, Math.round((h * 0.45) / 58)), (i) => brass(ring(15, 4, 6, 14).scale(1, 1.5, 1).rotateY((i % 2) * (Math.PI / 2)).translate(0, h - 62 - i * 40, 0))),
      brass(lathe([[0, h * 0.12], [22, h * 0.15], [52, h * 0.22], [30, h * 0.3], [18, h * 0.38], [44, h * 0.44], [20, h * 0.52], [10, h * 0.58], [0, h * 0.58]])),
      ...range(arms, (i): Piece[] => {
        const a = (i / arms) * Math.PI * 2
        const [c, s] = [Math.cos(a), Math.sin(a)]
        const at = (k: number, y: number): P3 => [c * (w / 2 - 55) * k, y, s * (d / 2 - 55) * k]
        const end = at(1, h * 0.28)
        return [
          brass(tube([at(0.08, h * 0.3), at(0.4, h * 0.14), at(0.8, h * 0.13), end], 8, { sides: 8, segments: 22 })),
          brass(lathe([[0, 0], [16, 4], [40, 18], [36, 20], [0, 14]]).translate(...end)),
          { geometry: drum(22, 78, 22).translate(end[0], end[1] + 54, end[2]), surface: 'lacquer', color: '#f6f0e2' },
          { geometry: lathe([[56, 84], [32, 176], [34, 178], [58, 85], [56, 84]], 1, 1, 24).translate(...end), surface: 'glow', color: new Color(main).lerp(new Color('#ffe9bd'), 0.5) },
          { geometry: orb(26, 44, 26).translate(end[0], end[1] + 116, end[2]), surface: 'glow', color: '#fff4d6' },
        ]
      }).flat(),
    ],
    glass: [
      ...range(arms, (i): Piece => { const a = (i / arms) * Math.PI * 2; return { geometry: orb(22, 46, 22).translate(Math.cos(a) * (w / 2 - 55), h * 0.23, Math.sin(a) * (d / 2 - 55)), surface: 'ceramic', color: '#ffffff' } }),
      { geometry: orb(76, 100, 76).translate(0, 52, 0), surface: 'ceramic', color: '#ffffff' },
    ],
  }
}

function fan({ w, h }: Size): Detail {
  return {
    pieces: [
      { geometry: lathe([[0, h], [72, h], [64, h - 40], [16, h - 62], [0, h - 62]]), surface: 'brass', color: '#8b6b43' },
      { geometry: drum(24, h - 210, 24).translate(0, 180 + (h - 210) / 2, 0), surface: 'brass', color: '#8b6b43' },
      { geometry: lathe([[0, 40], [60, 44], [118, 76], [128, 118], [112, 158], [40, 186], [0, 188]]), surface: 'brass', color: '#8b6b43' },
      { geometry: lathe([[0, -34], [58, -24], [88, 8], [92, 40], [0, 42]]).scale(Math.min(1, w / 1200), 1, Math.min(1, w / 1200)), surface: 'glow', color: '#fff3d6' },
    ],
  }
}
/** Cánh quạt, tách riêng để phần chuyển động quay. */
export function fanBlades(w: number, main: string, wood: SurfaceId): Piece[] {
  return range(5, (i): Piece[] => {
    const turn = (g: BufferGeometry) => g.rotateY((i / 5) * Math.PI * 2)
    return [
      { geometry: turn(move(cushion(w / 2 - 210, 12, 150, { radius: 6, segments: 8 }).rotateX(0.2), 210 + (w / 2 - 210) / 2, 100, 0)), surface: wood, color: main },
      { geometry: turn(slab(150, 10, 46, 3).translate(170, 104, 0)), surface: 'brass', color: '#8b6b43' },
    ]
  }).flat()
}

function curtain({ w, d, h, main }: Size): Detail {
  const panel = (from: number, to: number, seed: number): BufferGeometry => {
    const [cols, rows] = [64, 10]
    const p: number[] = []
    const folds = Math.max(4, Math.round((to - from) / 85))
    const at = (i: number, j: number): P3 => {
      const [u, v] = [i / cols, j / rows]
      const deep = (d / 2 - 22) * (0.42 + 0.3 * v)
      const drift = Math.sin(u * 9 + seed + v * 2) * 14 * v
      return [from + (to - from) * u + drift * 0.4, h - 60 - (h - 75) * v, Math.sin(u * folds * Math.PI * 2 + seed + Math.sin(v * 2 + seed) * 0.5) * deep + drift]
    }
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const [a, b, c, e] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
        p.push(...a, ...e, ...c, ...a, ...c, ...b)
      }
    const raw = new BufferGeometry()
    raw.setAttribute('position', new Float32BufferAttribute(p, 3))
    const g = mergeVertices(raw, 0.01)
    g.computeVertexNormals()
    const front = g.toNonIndexed()
    const back = front.clone().toNonIndexed()
    // Mặt sau: đảo chiều tam giác và pháp tuyến.
    const [bp, bn] = [back.getAttribute('position'), back.getAttribute('normal')]
    for (let i = 0; i < bp.count; i += 3) {
      const [x1, y1, z1, x2, y2, z2] = [bp.getX(i + 1), bp.getY(i + 1), bp.getZ(i + 1), bp.getX(i + 2), bp.getY(i + 2), bp.getZ(i + 2)]
      bp.setXYZ(i + 1, x2, y2, z2 - 1)
      bp.setXYZ(i + 2, x1, y1, z1 - 1)
      bp.setZ(i, bp.getZ(i) - 1)
      const [a, b, c] = [bn.getX(i + 1), bn.getY(i + 1), bn.getZ(i + 1)]
      bn.setXYZ(i, -bn.getX(i), -bn.getY(i), -bn.getZ(i))
      bn.setXYZ(i + 1, -bn.getX(i + 2), -bn.getY(i + 2), -bn.getZ(i + 2))
      bn.setXYZ(i + 2, -a, -b, -c)
    }
    const out = new BufferGeometry()
    for (const [name, n] of [['position', 3], ['normal', 3]] as const)
      out.setAttribute(name, new Float32BufferAttribute([...front.getAttribute(name).array, ...back.getAttribute(name).array], n))
    raw.dispose()
    g.dispose()
    return boxUv(out, [w, h, d], seed)
  }
  const each = Math.max(160, w * 0.27)
  return {
    pieces: [
      { geometry: drum(26, w, 26).rotateZ(Math.PI / 2).translate(0, h - 34, 0), surface: 'brass', color: '#8b6b43' },
      ...both((i): Piece[] => [
        { geometry: orb(52, 52, 52).translate(i * (w / 2 - 4), h - 34, 0), surface: 'brass', color: '#8b6b43' },
        { geometry: i < 0 ? panel(-w / 2 + 30, -w / 2 + 30 + each, 1) : panel(w / 2 - 30 - each, w / 2 - 30, 4), surface: 'fabric', color: tint(main, 0.3) },
      ]),
    ],
  }
}

function television({ w, d, h, main, wood }: Size): Detail {
  const wide = Math.min(w - 200, 1450)
  const doors = Math.max(2, Math.round(w / 600))
  const each = (w - 24) / doors
  return {
    pieces: [
      ...feet(w, d, 100, 22, 70, wood, main),
      { geometry: slab(w, 24, d, 5).translate(0, 448, 0), surface: wood, color: main },
      { geometry: slab(w, 24, d, 5).translate(0, 112, 0), surface: wood, color: main },
      ...both((i): Piece[] => [{ geometry: slab(24, 330, d, 5).translate(i * (w / 2 - 12), 280, 0), surface: wood, color: main }]),
      { geometry: slab(w - 40, 330, 14, 2).translate(0, 280, -d / 2 + 20), surface: wood, color: main },
      ...range(doors, (i): Piece[] => [
        { geometry: slab(each - 6, 306, 18, 4, i).translate(-w / 2 + 12 + each * (i + 0.5), 280, d / 2 - 14), surface: wood, color: main },
        { geometry: slab(each * 0.4, 10, 14, 4).translate(-w / 2 + 12 + each * (i + 0.5), 408, d / 2 + 2), surface: 'brass', color: '#b8955a' },
      ]).flat(),
      ...both((i): Piece[] => [{ geometry: tube([[i * wide * 0.3, 462, d * 0.22], [i * wide * 0.28, 500, -30], [i * wide * 0.32, 462, -d * 0.38]], 7), surface: 'dark', color: '#23282b' }]),
      { geometry: slab(wide, h - 500, 34, 6).translate(0, 500 + (h - 500) / 2, -36), surface: 'dark', color: '#1c2023' },
      { geometry: slab(wide - 16, h - 520, 3, 1).translate(0, 502 + (h - 500) / 2, -17), surface: 'screen', color: '#0c1116' },
      { geometry: move(cushion(Math.min(900, wide * 0.7), 58, 84, { radius: 24, segments: 6 }), 0, 490, 60), surface: 'dark', color: '#2a2f33' },
    ],
  }
}

function umbrella({ w, d, h, main }: Size): Detail {
  const r = 1
  const [sx, sz] = [w / 2, d / 2]
  const canopy = lathe([[0, h - 40], [r * 0.5, h - 215], [r, h - 470], [r, h - 478], [r * 0.5, h - 224], [0, h - 52]], sx, sz, 8)
  const skirt = lathe([[r, h - 470], [r * 1.0, h - 590], [r * 0.994, h - 590], [r * 0.994, h - 470], [r, h - 470]], sx, sz, 8)
  return {
    pieces: [
      { geometry: canopy, surface: 'fabric', color: main },
      { geometry: skirt, surface: 'fabric', color: tint(main, 0.25) },
      ...range(8, (i): Piece => { const a = (i / 8) * Math.PI * 2; return { geometry: limb([0, h - 62, 0], [Math.sin(a) * sx * 0.97, h - 486, Math.cos(a) * sz * 0.97], 9, 7, 6), surface: 'wood', color: '#8a6238' } }),
      { geometry: orb(60, 80, 60).translate(0, h - 14, 0), surface: 'wood', color: '#8a6238' },
      { geometry: drum(48, h - 80, 48).translate(0, (h - 40) / 2, 0), surface: 'wood', color: '#8a6238' },
      { geometry: drum(430, 60, 430).translate(0, 30, 0), surface: 'stone', color: '#8d8c86' },
      { geometry: drum(900, 34, 900, 1, 48).translate(0, 716, 0), surface: 'wood', color: '#b98a55' },
      ...range(3, (i): Piece => { const a = (i / 3) * Math.PI * 2; return { geometry: limb([Math.sin(a) * 90, 690, Math.cos(a) * 90], [Math.sin(a) * 330, 0, Math.cos(a) * 330], 20, 15, 8), surface: 'wood', color: '#a97b49' } }),
    ],
  }
}

function washer({ w, d, h, main }: Size): Detail {
  const [y, r, z] = [h * 0.5, w * 0.29, d / 2 - 22]
  const face = (g: BufferGeometry) => g.rotateX(Math.PI / 2).translate(0, y, z)
  return {
    pieces: [
      { geometry: move(cushion(w, h - 20, d - 40, { radius: 16, segments: 5 }), 0, h / 2 + 10, -2), surface: 'lacquer', color: main },
      ...feet(w, d - 40, 24, 22, 70, 'rubber', '#23282b'),
      { geometry: slab(w - 30, 96, 10, 3).translate(0, h - 82, z), surface: 'lacquer', color: tint(main, -0.06) },
      { geometry: slab(150, 46, 6, 2).translate(w * 0.16, h - 82, z + 6), surface: 'screen', color: '#10181c' },
      { geometry: drum(62, 26, 62).rotateX(Math.PI / 2).translate(-w * 0.12, h - 82, z + 14), surface: 'chrome', color: '#d6dadc' },
      { geometry: face(lathe([[r, 0], [r * 0.98, 22], [r * 0.8, 26], [r * 0.76, 0]])), surface: 'chrome', color: '#cfd4d6' },
      { geometry: face(lathe([[r * 0.78, 0], [r * 0.7, 10], [r * 0.4, 23], [0, 26]])), surface: 'screen', color: '#1a2329' },
      { geometry: slab(16, 90, 18, 4).translate(r * 0.92, y, z + 26), surface: 'chrome', color: '#d6dadc' },
      { geometry: slab(w - 60, 60, 6, 2).translate(0, 62, z), surface: 'lacquer', color: tint(main, -0.08) },
    ],
  }
}

/** Giường bốn cọc: giường thường cộng khung treo và màn buộc ở bốn góc. */
function canopyBed(s: Size): Detail {
  const { w, d, h, main, wood } = s
  const post = (geometry: BufferGeometry): Piece => ({ geometry, surface: wood, color: main })
  const veil = '#f6f1e6'
  return {
    pieces: [
      ...bedding({ ...s, w: w - 70, d: d - 60, h: 1050 }, 2),
      ...corners((i, j) => post(lathe([[0, 0], [38, 0], [38, 60], [26, 90], [34, 420], [24, 460], [36, 520], [26, 600], [22, h - 120], [32, h - 90], [30, h], [0, h]], 1, 1, 18).translate(i * (w / 2 - 38), 0, j * (d / 2 - 38)))),
      ...both((i) => [post(slab(w - 40, 60, 44).translate(0, h - 40, i * (d / 2 - 38))), post(slab(44, 60, d - 40).translate(i * (w / 2 - 38), h - 40, 0))]),
      { geometry: move(cushion(w - 70, 26, d - 70, { radius: 12, puff: 0.3, wrinkle: 6, segments: 20 }), 0, h - 22, 0), surface: 'fabric', color: veil },
      ...corners((i, j): Piece => ({ geometry: lathe([[0, 40], [84, 40], [38, h * 0.4], [34, h * 0.42], [70, h * 0.6], [96, h - 66], [0, h - 60]], 1, 1, 16).translate(i * (w / 2 - 88), 0, j * (d / 2 - 100)), surface: 'fabric', color: veil })),
    ],
  }
}

export const DETAILS: Record<string, (s: Size) => Detail> = {
  sofa3: sofa(3), sofa2: sofa(2), armchair: sofa(1),
  sofaL: (s) => {
    const long = sofaBody(3, { ...s, d: 880 }, false)
    for (const p of long) p.geometry.translate(0, 0, -s.d / 2 + 440)
    const cloth = (geometry: BufferGeometry, by = 0): Piece => ({ geometry, surface: 'fabric', color: tint(s.main, by) })
    return {
      pieces: [
        ...long,
        cloth(move(cushion(940, 190, s.d - 880, { radius: 26, segments: 6 }), s.w / 2 - 482, 195, s.d / 2 - (s.d - 880) / 2 - 12)),
        cloth(move(cushion(920, 165, s.d - 760, { radius: 52, puff: 0.1, wrinkle: 4, segments: 16, seed: 3 }), s.w / 2 - 485, 360, s.d / 2 - (s.d - 760) / 2 - 20), 0.07),
        ...both((i): Piece[] => [{ geometry: limb([s.w / 2 - 482 + i * 400, 110, s.d / 2 - 70], [s.w / 2 - 482 + i * 410, 0, s.d / 2 - 56], 24, 15, 12), surface: 'wood', color: '#5f432f' }]),
        throwPillow(-s.w / 2 + 340, 610, -s.d / 2 + 400, 0.35, '#d9a441', 31), throwPillow(s.w / 2 - 330, 610, -s.d / 2 + 400, -0.35, '#ece4d4', 32),
      ],
    }
  },
  chair, office,
  bed2: (s) => ({ pieces: bedding(s, 2) }), bed18: (s) => ({ pieces: bedding(s, 2) }), bed1: (s) => ({ pieces: bedding(s, 1) }),
  car, motorbike: scooter,
  toilet, basin, tub, washer,
  'bed-canopy': canopyBed,
  lamp, chandelier, fan, curtain,
  tv: television, parasol: umbrella,
}
