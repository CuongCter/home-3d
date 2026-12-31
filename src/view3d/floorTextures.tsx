import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { FLOORS } from '../editor/floors'
import type { FloorId } from '../model/types'
import { at, bake, noise, random, type Maps, type Texel } from './textures'

type RGB = [number, number, number]
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const mod = (n: number, m: number) => ((n % m) + m) % m
const pick = (seed: number, x: number, y: number) => random(seed)(mod(x, 997) + mod(y, 997) * 1009)

/** Màu gốc nhân sáng tối, `warm` đẩy sang ấm hoặc lạnh một chút. */
const paint = (out: Texel, [r, g, b]: RGB, shade: number, warm: number, height: number, rough: number) => {
  out[0] = r * shade * (1 + warm)
  out[1] = g * shade
  out[2] = b * shade * (1 - warm)
  out[3] = height
  out[4] = rough
}
const blend = (out: Texel, [r, g, b]: RGB, t: number) => {
  out[0] += (r - out[0]) * t
  out[1] += (g - out[1]) * t
  out[2] += (b - out[2]) * t
}

/** Một thanh gỗ: `along`, `across` theo mm, `id` cho mỗi thanh một khúc vân riêng. */
function plank(out: Texel, base: RGB, along: number, across: number, long: number, wide: number, id: number) {
  const [bend, fine, pore] = [noise(111, 2, 5, 4), noise(112, 3, 96, 3), noise(113, 12, 256, 1)]
  const u = along / 1900 + id * 0.37
  const v = across / 520 + id * 0.61
  const ring = Math.sin((v * 11 + at(bend, u, v) * 6 + id * 9) * Math.PI * 2) * 0.5 + 0.5
  const fibre = at(fine, u, v)
  const hole = smooth(0.82, 0.96, at(pore, u, v))
  const edge = Math.min(along, long - along, across, wide - across)
  const gap = 1 - smooth(0.6, 3.2, edge)
  const shade = 0.93 + (id - 0.5) * 0.24 + (ring - 0.5) * 0.13 + (fibre - 0.5) * 0.24 - hole * 0.12
  paint(out, base, shade * (1 - gap * 0.6), (id - 0.5) * 0.05 + (ring - 0.5) * 0.04, fibre * 0.3 - hole * 0.3 - gap * 2, 0.36 + fibre * 0.2 + hole * 0.2 + gap * 0.4)
}

function planks(base: RGB): Maps {
  const [w, h] = [2700, 1200]
  return bake([1024, 512], [w, h], (u, v, out) => {
    const [x, y] = [u * w, v * h]
    const row = Math.floor(y / 150)
    const along = mod(x + row * 380 + (row % 3) * 170, w)
    const board = Math.floor(along / 900)
    plank(out, base, along - board * 900, y - row * 150, 900, 150, pick(5, board, row))
  })
}

function herringbone(base: RGB): Maps {
  const [n, wide] = [5, 90]
  const size = 2 * n * wide
  const maps = bake([768, 768], [size, size], (u, v, out) => {
    const [x, y] = [u * 2 * n, v * 2 * n]
    const [i, j] = [Math.floor(x), Math.floor(y)]
    const k = mod(i - j, 2 * n)
    if (k < n) plank(out, base, (k + x - i) * wide, (y - j) * wide, n * wide, wide, pick(6, mod(i - k, 2 * n), j))
    else {
      const m = 2 * n - 1 - k
      plank(out, base, (m + y - j) * wide, (x - i) * wide, n * wide, wide, pick(7, i, mod(j - m, 2 * n)))
    }
  })
  // Xương cá chỉ đẹp khi nằm chéo so với tường.
  for (const t of Object.values(maps)) t.rotation = Math.PI / 4
  return maps
}

interface Tiled {
  base: RGB
  grout: RGB
  size: number
  count: number
  px?: number
  /** Độ lệch màu giữa các viên và độ loang trong một viên. */
  vary: number
  cloud: number
  rough: number
  gap?: number
  bump?: number
}
function tiles({ base, grout, size, count, px = 768, vary, cloud, rough, gap = 3, bump = 1 }: Tiled, extra?: (out: Texel, x: number, y: number) => void): Maps {
  const [wide, grain] = [noise(121, 4, 4, 5), noise(122, 64, 64, 3)]
  return bake([px, px], [size * count, size * count], (u, v, out) => {
    const [x, y] = [u * size * count, v * size * count]
    const [ix, iy] = [Math.floor(x / size), Math.floor(y / size)]
    const id = pick(8, ix, iy)
    const c = at(wide, u + id * 0.7, v + id * 0.3)
    const g = at(grain, u, v)
    const [fx, fy] = [x - ix * size, y - iy * size]
    paint(out, base, 1 + (id - 0.5) * vary + (c - 0.5) * cloud + (g - 0.5) * cloud * 0.5, (c - 0.5) * cloud * 0.3, g * 0.5 * bump + c * 2 * bump, rough + (g - 0.5) * 0.12)
    extra?.(out, x, y)
    const seam = 1 - smooth(gap * 0.5, gap * 0.5 + 2.5, Math.min(fx, fy, size - fx, size - fy))
    blend(out, grout, seam)
    out[3] -= seam * 2.5
    out[4] += (0.95 - out[4]) * seam
  })
}

/** Vẽ hoa văn của mặt bằng ra điểm ảnh, để sàn 3D đúng là loại gạch đã chọn. */
async function motif(id: FloorId, px: number): Promise<Uint8ClampedArray> {
  const { w, h, base, line, art } = FLOORS[id]
  const host = document.createElement('div')
  const root = createRoot(host)
  flushSync(() =>
    root.render(
      <svg xmlns="http://www.w3.org/2000/svg" width={px} height={px} viewBox={`0 0 ${w} ${h}`}>
        <rect width={w} height={h} fill={base} />
        {art(line)}
      </svg>,
    ),
  )
  const image = new Image()
  image.src = `data:image/svg+xml,${encodeURIComponent(host.innerHTML)}`
  root.unmount()
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = px
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(image, 0, 0, px, px)
  return ctx.getImageData(0, 0, px, px).data
}
/** Gạch bông xi măng: hoa văn hơi phai và lem như gạch đã dùng lâu năm. */
async function encaustic(id: FloorId, size: number): Promise<Maps> {
  const px = 256
  const art = await motif(id, px)
  const { w } = FLOORS[id]
  const fade = noise(131, 5, 5, 5)
  const span = size * 6
  return tiles({ base: [1, 1, 1], grout: [0.62, 0.6, 0.55], size, count: 6, px: 1024, vary: 0.07, cloud: 0.12, rough: 0.46, gap: 1.5, bump: 0.4 }, (out, x, y) => {
    const i = (Math.floor((mod(y, w) / w) * px) * px + Math.floor((mod(x, w) / w) * px)) * 4
    const f = at(fade, x / span, y / span)
    // Đậm hơn hoa văn trên giấy một chút, vì ánh sáng trong cảnh sẽ làm nhạt đi.
    for (let k = 0; k < 3; k++) out[k] *= (art[i + k] / 255) ** (1.55 - f * 0.4)
  })
}

/** Sỏi hoặc đá xếp ngẫu nhiên: khoảng cách tới viên gần nhất và viên kế tiếp. */
function cells(u: number, v: number, count: number, seed: number): [near: number, next: number, id: number] {
  const r = random(seed)
  const [x, y] = [u * count, v * count]
  const [ix, iy] = [Math.floor(x), Math.floor(y)]
  let [near, next, id] = [9, 9, 0]
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const k = mod(ix + i, count) + mod(iy + j, count) * count
      const d = Math.hypot(ix + i + 0.15 + r(k) * 0.7 - x, iy + j + 0.15 + r(k + 50000) * 0.7 - y)
      if (d < near) [next, near, id] = [near, d, r(k + 90000)]
      else if (d < next) next = d
    }
  return [near, next, id]
}

function gravel(): Maps {
  const [w, h] = [1200, 1200]
  const wide = noise(141, 3, 3, 4)
  return bake([1024, 1024], [w, h], (u, v, out) => {
    // Vệt cào uốn lượn như vườn thiền, sỏi nằm đè lên trên.
    const wave = Math.sin((v * 8 + Math.sin(u * Math.PI * 4) * 0.28) * Math.PI * 2)
    const [near, next, id] = cells(u, v, 64, 9)
    const round = smooth(0, 0.42, next - near)
    const c = at(wide, u, v)
    paint(out, [0.8, 0.775, 0.72], (0.46 + round * 0.5) * (0.84 + id * 0.3) * (0.95 + wave * 0.05) + (c - 0.5) * 0.1, (id - 0.5) * 0.06, wave * 16 + round * 7, 0.86)
  })
}

export function grassGround(): Maps {
  const [wide, mid, blade, dirt] = [noise(151, 3, 3, 4), noise(152, 14, 14, 4), noise(153, 128, 64, 2), noise(154, 5, 5, 4)]
  return bake([1024, 1024], [2400, 2400], (u, v, out) => {
    const [w, m, b] = [at(wide, u, v), at(mid, u, v), at(blade, u, v)]
    const shade = 0.5 + b * 0.62 + (m - 0.5) * 0.45 + (w - 0.5) * 0.25
    paint(out, [0.47, 0.56, 0.27], shade, (w - 0.5) * 0.35 + (b - 0.5) * 0.12, b * 18 + m * 22, 0.96)
    blend(out, [0.5, 0.45, 0.3], smooth(0.62, 0.8, at(dirt, u, v)) * 0.45)
  })
}

function flagstones(): Maps {
  const [w, h] = [1200, 1200]
  // Mỗi hàng cao 400 mm, các viên dài ngắn khác nhau.
  const rows = [[0, 400, 1000, 1200], [0, 200, 800, 1200], [0, 600, 1200]]
  const [wide, mid, grain] = [noise(161, 4, 4, 5), noise(162, 20, 20, 4), noise(163, 128, 128, 2)]
  return bake([1024, 1024], [w, h], (u, v, out) => {
    const [x, y] = [u * w, v * h]
    const row = Math.floor(y / 400)
    const at0 = rows[row].findIndex((e, i) => x >= e && x < rows[row][i + 1])
    const [x0, x1] = [rows[row][at0], rows[row][at0 + 1]]
    const id = pick(10, at0, row)
    const [c, m, g] = [at(wide, u + id, v + id * 0.4), at(mid, u, v), at(grain, u, v)]
    const edge = Math.min(x - x0, x1 - x, y - row * 400, row * 400 + 400 - y) + (m - 0.5) * 9
    const seam = 1 - smooth(4, 13, edge)
    paint(out, [0.68, 0.645, 0.575], 0.94 + (id - 0.5) * 0.22 + (c - 0.5) * 0.45 + (m - 0.5) * 0.25 + (g - 0.5) * 0.16, (id - 0.5) * 0.1, c * 9 + m * 4 + g * 0.8 - seam * 9, 0.82 + g * 0.12)
    blend(out, [0.4, 0.38, 0.33], seam * 0.85)
  })
}

function marble(): Maps {
  const [warp, fine, cloud] = [noise(171, 3, 3, 5), noise(172, 6, 6, 5), noise(173, 3, 3, 4)]
  const count = 2
  return bake([1024, 1024], [1600, 1600], (u, v, out) => {
    const [ix, iy] = [Math.floor(u * count), Math.floor(v * count)]
    const id = pick(11, ix, iy)
    const [a, b] = [u + id * 0.71, v + id * 0.37]
    const vein = 1 - smooth(0, 0.035, Math.abs(at(warp, a, b) - 0.5))
    const thin = 1 - smooth(0, 0.014, Math.abs(at(fine, a, b) - 0.5))
    const c = at(cloud, a, b)
    paint(out, [0.945, 0.935, 0.91], 0.97 + (c - 0.5) * 0.12 - vein * 0.17 * c * 1.6 - thin * 0.1, vein * 0.015, 0, 0.13 + c * 0.05)
    const [fx, fy] = [mod(u * count, 1) * 800, mod(v * count, 1) * 800]
    const seam = 1 - smooth(0.8, 2.4, Math.min(fx, fy, 800 - fx, 800 - fy))
    blend(out, [0.7, 0.68, 0.64], seam)
    out[3] -= seam
  })
}

function tatami(): Maps {
  const [w, h] = [1800, 2700]
  const [tone, straw] = [noise(181, 5, 5, 4), noise(182, 8, 256, 2)]
  return bake([1024, 1536], [w, h], (u, v, out) => {
    const [x, y] = [u * w, v * h]
    // Một chiếu nằm ngang ở trên, hai chiếu dựng đứng ở dưới.
    const flat = y < 900
    const [along, across, id] = flat ? [x, y, 0.2] : [y - 900, mod(x, 900), x < 900 ? 0.75 : 0.45]
    const cord = Math.sin((along / 15) * Math.PI) ** 2
    const s = at(straw, flat ? along / 1800 : u, flat ? v : along / 1800)
    const c = at(tone, u, v)
    paint(out, [0.75, 0.71, 0.45], 0.88 + (id - 0.5) * 0.1 + (s - 0.5) * 0.32 + cord * 0.1 + (c - 0.5) * 0.12, (c - 0.5) * 0.08, cord * 1.4 + s, 0.78)
    const border = Math.min(across, 900 - across)
    if (border < 32) paint(out, [0.17, 0.22, 0.17], 0.85 + 0.3 * (((Math.floor(along / 9) + Math.floor(across / 9)) & 1) as number), 0, 2.5, 0.9)
    const seam = 1 - smooth(1, 4, Math.min(along, 1800 - along, border))
    blend(out, [0.12, 0.12, 0.1], seam * 0.8)
  })
}

function cement(): Maps {
  const [wide, mid, pit] = [noise(191, 3, 3, 5), noise(192, 11, 11, 5), noise(193, 64, 64, 2)]
  return bake([768, 768], [2400, 2400], (u, v, out) => {
    const [w, m, p] = [at(wide, u, v), at(mid, u, v), smooth(0.78, 0.9, at(pit, u, v))]
    paint(out, [0.69, 0.69, 0.675], 1 + (w - 0.5) * 0.34 + (m - 0.5) * 0.2 - p * 0.12, (w - 0.5) * 0.04, m * 1.5 - p * 1.4, 0.55 + m * 0.3)
    const seam = 1 - smooth(1.5, 5, Math.min(mod(u * 2400, 1200), mod(v * 2400, 1200), 1200 - mod(u * 2400, 1200), 1200 - mod(v * 2400, 1200)))
    blend(out, [0.45, 0.45, 0.44], seam * 0.7)
    out[3] -= seam * 3
  })
}

function beveled(): Maps {
  return tiles({ base: [0.87, 0.865, 0.87], grout: [0.62, 0.62, 0.63], size: 600, count: 2, vary: 0.05, cloud: 0.08, rough: 0.24 }, (out, x, y) => {
    // Viên vuông nhỏ sẫm màu nằm ở chỗ bốn góc gạch gặp nhau.
    const d = Math.abs(mod(x + 300, 600) - 300) + Math.abs(mod(y + 300, 600) - 300)
    const dot = 1 - smooth(78, 81, d)
    blend(out, [0.29, 0.31, 0.36], dot)
    const seam = smooth(76, 78, d) * (1 - smooth(81, 83, d))
    blend(out, [0.62, 0.62, 0.63], seam)
  })
}

/** Mặt đá nhân tạo của bàn bếp: trắng ngà, lốm đốm hạt mịn và vân mờ. */
export function quartzMaps(): Maps {
  const [vein, cloud, fleck] = [noise(211, 2, 2, 5), noise(212, 3, 3, 4), noise(213, 128, 128, 2)]
  return bake([512, 512], [1300, 1300], (u, v, out) => {
    const line = 1 - smooth(0, 0.03, Math.abs(at(vein, u, v) - 0.5))
    const [c, f] = [at(cloud, u, v), at(fleck, u, v)]
    paint(out, [0.97, 0.965, 0.95], 0.97 + (c - 0.5) * 0.08 - line * c * 0.13 - smooth(0.68, 0.85, f) * 0.1, 0, 0, 0.17 + f * 0.06)
  })
}

/** Gạch vỉa hè: viên nhỏ màu xám pha hồng, mạch rộng. */
export const pavingMaps = () =>
  tiles({ base: [0.72, 0.69, 0.655], grout: [0.45, 0.44, 0.41], size: 300, count: 8, vary: 0.2, cloud: 0.22, rough: 0.85, gap: 5 }, (out, x, y) => {
    // Cứ hai viên lại có một viên sẫm, thành hoa văn ô cờ thưa.
    if (Math.floor(x / 300) % 4 === 1 && Math.floor(y / 300) % 4 === 1) blend(out, [0.55, 0.36, 0.3], 0.7)
  })
/** Nhựa đường: đá dăm li ti lẫn trong nền sẫm. */
export function asphaltMaps(): Maps {
  const [wide, grit, fine] = [noise(201, 3, 3, 4), noise(202, 128, 128, 2), noise(203, 256, 256, 1)]
  return bake([1024, 1024], [2600, 2600], (u, v, out) => {
    const [w, g, f] = [at(wide, u, v), at(grit, u, v), at(fine, v, u)]
    const stone = smooth(0.62, 0.85, g) * 0.35 + (f - 0.5) * 0.2
    paint(out, [0.38, 0.385, 0.395], 0.92 + (w - 0.5) * 0.3 + stone, 0, g * 2.5, 0.9)
  })
}

const build: Record<FloorId, () => Maps | Promise<Maps>> = {
  star: () => encaustic('star', 200),
  rings: () => encaustic('rings', 200),
  checks: () => encaustic('checks', 200),
  terracotta: () => tiles({ base: [0.715, 0.4, 0.28], grout: [0.62, 0.56, 0.48], size: 300, count: 5, vary: 0.24, cloud: 0.4, rough: 0.74, gap: 7, bump: 1.6 }),
  bevel: beveled,
  plain: () => tiles({ base: [0.885, 0.88, 0.86], grout: [0.68, 0.67, 0.65], size: 600, count: 3, vary: 0.04, cloud: 0.09, rough: 0.2, gap: 2 }),
  planks: () => planks([0.8, 0.645, 0.455]),
  walnut: () => planks([0.5, 0.325, 0.215]),
  herringbone: () => herringbone([0.75, 0.575, 0.385]),
  cement, tatami, marble, gravel,
  stone: flagstones,
  grass: grassGround,
}
const baked = new Map<FloorId, Promise<Maps>>()
/** Chỉ nung vân của loại sàn đang dùng, và mỗi loại một lần. */
export function floorMaps(id: FloorId): Promise<Maps> {
  let maps = baked.get(id)
  if (!maps) baked.set(id, (maps = new Promise((r) => setTimeout(r)).then(build[id])))
  return maps
}
