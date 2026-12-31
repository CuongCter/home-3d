import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, type Texture } from 'three'

/**
 * Mọi vân bề mặt đều được tính ra ngay trên máy: màu, độ gồ ghề (thành pháp tuyến) và
 * độ bóng. Không phải tải ảnh nào, và vân luôn lặp lại liền mạch ở mép.
 */

const N = 512

const hash = (x: number, y: number, seed: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** Số ngẫu nhiên cố định theo thứ tự, để cùng một món luôn ra cùng một hình. */
export const random = (seed: number) => (i: number) => hash(i, seed * 7 + 3, seed)

const noises = new Map<string, Float32Array>()
/** Nhiễu mịn 0..1 lặp lại được, `cx` × `cy` ô trên một tấm, cộng dồn nhiều lớp nhỏ dần. */
export function noise(seed: number, cx: number, cy = cx, octaves = 4): Float32Array {
  const key = [seed, cx, cy, octaves].join()
  const known = noises.get(key)
  if (known) return known
  const out = new Float32Array(N * N)
  let amp = 0.5
  let total = 0
  for (let o = 0; o < octaves; o++, amp /= 2) {
    const [px, py] = [cx << o, cy << o]
    if (Math.max(px, py) > N) break
    total += amp
    for (let y = 0; y < N; y++) {
      const fy = (y / N) * py
      const y0 = Math.floor(fy)
      const ty = (fy - y0) * (fy - y0) * (3 - 2 * (fy - y0))
      const y1 = (y0 + 1) % py
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * px
        const x0 = Math.floor(fx)
        const tx = (fx - x0) * (fx - x0) * (3 - 2 * (fx - x0))
        const x1 = (x0 + 1) % px
        const a = hash(x0, y0, seed + o)
        const b = hash(x1, y0, seed + o)
        const c = hash(x0, y1, seed + o)
        const d = hash(x1, y1, seed + o)
        out[y * N + x] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty)
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total
  noises.set(key, out)
  return out
}
/** Đọc nhiễu tại tọa độ 0..1, tự lặp. */
export const at = (field: Float32Array, u: number, v: number) =>
  field[(Math.floor(v * N) & (N - 1)) * N + (Math.floor(u * N) & (N - 1))]

export interface Maps {
  map: Texture
  normalMap: Texture
  roughnessMap: Texture
}
/** Kết quả tại một điểm: màu 0..1, độ cao tính bằng mm, độ nhám 0..1. */
export type Texel = [r: number, g: number, b: number, height: number, rough: number]

function dataTexture(data: Uint8Array, w: number, h: number, mm: [number, number], color: boolean): DataTexture {
  const t = new DataTexture(data, w, h, RGBAFormat)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace
  t.repeat.set(1 / mm[0], 1 / mm[1])
  t.needsUpdate = true
  return t
}

const byte = (n: number) => (n <= 0 ? 0 : n >= 1 ? 255 : Math.round(n * 255))

/** Nung một bề mặt rộng `mm`; `sample` nhận tọa độ 0..1. */
export function bake(px: [number, number], mm: [number, number], sample: (u: number, v: number, out: Texel) => void): Maps {
  const [w, h] = px
  const color = new Uint8Array(w * h * 4)
  const normal = new Uint8Array(w * h * 4)
  const rough = new Uint8Array(w * h * 4)
  const height = new Float32Array(w * h)
  const out: Texel = [0, 0, 0, 0, 0]
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      sample((x + 0.5) / w, (y + 0.5) / h, out)
      color[i * 4] = byte(out[0])
      color[i * 4 + 1] = byte(out[1])
      color[i * 4 + 2] = byte(out[2])
      color[i * 4 + 3] = 255
      height[i] = out[3]
      rough[i * 4 + 1] = byte(out[4])
      rough[i * 4 + 3] = 255
    }
  const [sx, sy] = [(2 * mm[0]) / w, (2 * mm[1]) / h]
  for (let y = 0, i = 0; y < h; y++) {
    const [up, down] = [((y + h - 1) % h) * w, ((y + 1) % h) * w]
    for (let x = 0; x < w; x++, i++) {
      const dx = (height[y * w + ((x + 1) % w)] - height[y * w + ((x + w - 1) % w)]) / sx
      const dy = (height[down + x] - height[up + x]) / sy
      const l = Math.hypot(dx, dy, 1)
      normal[i * 4] = byte(0.5 - dx / l / 2)
      normal[i * 4 + 1] = byte(0.5 - dy / l / 2)
      normal[i * 4 + 2] = byte(0.5 + 0.5 / l)
      normal[i * 4 + 3] = 255
    }
  }
  return {
    map: dataTexture(color, w, h, mm, true),
    normalMap: dataTexture(normal, w, h, mm, false),
    roughnessMap: dataTexture(rough, w, h, mm, false),
  }
}

const once = <T,>(make: () => T) => {
  let value: T | undefined
  return () => (value ??= make())
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const grey = (out: Texel, shade: number, height: number, rough: number) => {
  out[0] = out[1] = out[2] = shade
  out[3] = height
  out[4] = rough
}

/* Các vân dưới đây là màu xám sáng, nhân với màu người dùng chọn. */

/** Thớ gỗ dài theo trục u. */
export const woodMaps = once(() => {
  const [bend, fine, pore, tone] = [noise(11, 2, 5, 3), noise(12, 4, 128, 2), noise(13, 16, 256, 1), noise(14, 1, 6, 2)]
  return bake([512, 512], [1100, 420], (u, v, out) => {
    const ring = Math.sin((v * 9 + at(bend, u, v) * 5) * Math.PI * 2) * 0.5 + 0.5
    const fibre = at(fine, u, v)
    const hole = smooth(0.8, 0.95, at(pore, u, v))
    const shade = 0.8 + ring * 0.1 + fibre * 0.13 + (at(tone, u, v) - 0.5) * 0.14 - hole * 0.13
    out[0] = shade
    out[1] = shade * 0.985
    out[2] = shade * 0.96
    out[3] = fibre * 0.25 - hole * 0.25
    out[4] = 0.42 + (1 - ring) * 0.12 + hole * 0.2
  })
})

/** Vải dệt: sợi ngang dọc đan xen, hơi xù. */
export const fabricMaps = once(() => {
  const [fuzz, wide] = [noise(21, 64, 64, 2), noise(22, 5, 5, 3)]
  return bake([512, 512], [180, 180], (u, v, out) => {
    const [x, y] = [u * 64, v * 64]
    const over = (Math.floor(x) + Math.floor(y)) & 1
    const [fx, fy] = [x % 1, y % 1]
    const thread = Math.sin((over ? fy : fx) * Math.PI) * (0.65 + 0.35 * Math.sin((over ? fx : fy) * Math.PI))
    const f = at(fuzz, u, v)
    grey(out, 0.76 + thread * 0.17 + (f - 0.5) * 0.16 + (at(wide, u, v) - 0.5) * 0.08, thread * 0.75 + f * 0.35, 0.95)
  })
})

/** Tường sơn: gần như phẳng, chỉ gợn nhẹ vết lăn sơn. */
export const plasterMaps = once(() => {
  const [roll, wide] = [noise(31, 96, 96, 2), noise(32, 3, 3, 4)]
  return bake([512, 512], [900, 900], (u, v, out) => {
    const [r, w] = [at(roll, u, v), at(wide, u, v)]
    grey(out, 0.965 + (w - 0.5) * 0.05 + (r - 0.5) * 0.02, r * 0.55 + w * 1.5, 0.86 + r * 0.1)
  })
})

export const stoneMaps = once(() => {
  const [big, mid, grain, crack] = [noise(41, 3, 3, 5), noise(42, 12, 12, 4), noise(43, 128, 128, 2), noise(44, 5, 5, 4)]
  return bake([512, 512], [900, 900], (u, v, out) => {
    const [b, m, g] = [at(big, u, v), at(mid, u, v), at(grain, u, v)]
    const line = 1 - smooth(0, 0.018, Math.abs(at(crack, u, v) - 0.5))
    const shade = 0.7 + (b - 0.5) * 0.4 + (m - 0.5) * 0.35 + (g - 0.5) * 0.25 + 0.1 - line * 0.2
    out[0] = shade
    out[1] = shade * (0.985 + (m - 0.5) * 0.03)
    out[2] = shade * 0.955
    out[3] = b * 16 + m * 9 + g * 1.6 - line * 4
    out[4] = 0.82 + g * 0.16
  })
})

/** Vỏ cây nứt dọc theo trục v. */
export const barkMaps = once(() => {
  const [ridge, fine, moss] = [noise(51, 18, 4, 3), noise(52, 64, 32, 3), noise(53, 4, 4, 3)]
  return bake([256, 512], [420, 840], (u, v, out) => {
    const r = Math.abs(at(ridge, u, v) - 0.5) * 2
    const f = at(fine, u, v)
    const green = smooth(0.55, 0.8, at(moss, u, v)) * 0.25
    const shade = 0.42 + smooth(0, 0.5, r) * 0.42 + (f - 0.5) * 0.3
    out[0] = shade * (1 - green)
    out[1] = shade * (0.93 + green * 0.2)
    out[2] = shade * (0.86 - green * 0.3)
    out[3] = smooth(0, 0.45, r) * 9 + f * 2.5
    out[4] = 0.95
  })
})

/** Kim loại xước nhẹ theo một chiều. */
export const metalMaps = once(() => {
  const [scratch, smudge] = [noise(61, 2, 256, 1), noise(62, 6, 6, 4)]
  return bake([256, 512], [300, 200], (u, v, out) =>
    grey(out, 0.95 + at(scratch, u, v) * 0.05, at(scratch, u, v) * 0.03, 0.55 + at(scratch, u, v) * 0.35 + (at(smudge, u, v) - 0.5) * 0.4))
})

/** Tấm ngói 300 × 340 mm, mỗi viên một sắc khác nhau. */
export const tileMaps = once(() => {
  const [cols, rows] = [6, 6]
  const [stain, grain] = [noise(71, 4, 4, 4), noise(72, 96, 96, 2)]
  return bake([768, 768], [300 * cols, 340 * rows], (u, v, out) => {
    const [x, y] = [u * cols, v * rows]
    const [fx, fy] = [x % 1, y % 1]
    const [ix, iy] = [Math.floor(x), Math.floor(y)]
    const wave = fx < 0.14 ? Math.sin((fx / 0.14) * Math.PI) * 0.5 - 0.35 : Math.sin(((fx - 0.14) / 0.86) * Math.PI) ** 0.8
    const lap = smooth(0.9, 1, fy)
    const tone = hash(ix, iy, 73) - 0.5
    const s = at(stain, u, v)
    const g = at(grain, u, v)
    const shade = 0.74 + wave * 0.17 + tone * 0.17 + (s - 0.5) * 0.35 + (g - 0.5) * 0.12 - lap * 0.35
    out[0] = shade
    out[1] = shade * (1 + tone * 0.05)
    out[2] = shade * (1 - tone * 0.05)
    out[3] = wave * 46 + fy * 26 * (1 - lap) + g * 1.2
    out[4] = 0.7 + s * 0.25
  })
})

/** Mặt nước gợn, dùng hai lớp trôi ngược chiều nhau. */
export const rippleMap = once(() => {
  const [a, b] = [noise(81, 6, 6, 4), noise(82, 11, 9, 3)]
  return bake([512, 512], [2600, 2600], (u, v, out) => grey(out, 1, at(a, u, v) * 90 + at(b, u, v) * 45, 0)).normalMap
})
/** Vân sáng lăn tăn dưới đáy nước. */
export const causticMap = once(() => {
  const [a, b] = [noise(83, 7, 7, 2), noise(84, 7, 7, 2)]
  return bake([256, 256], [1900, 1900], (u, v, out) => {
    const d = Math.min(Math.abs(at(a, u, v) - 0.5), Math.abs(at(b, u, v) - 0.5))
    grey(out, (1 - smooth(0, 0.07, d)) ** 1.5, 0, 0)
  }).map
})

/* ---------- Cành lá: ảnh có nền trong suốt ---------- */

export type LeafKind = 'broad' | 'needle' | 'bamboo' | 'small' | 'petal' | 'grass'

/** Vẽ bằng canvas rồi thay phần trong suốt bằng màu trung bình, để mép lá không viền đen. */
function cutout(size: number, draw: (ctx: CanvasRenderingContext2D) => void): DataTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  draw(ctx)
  const { data } = ctx.getImageData(0, 0, size, size)
  const mean = [0, 0, 0]
  let n = 0
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3] > 200) {
      for (let k = 0; k < 3; k++) mean[k] += data[i + k]
      n++
    }
  const out = new Uint8Array(data)
  for (let i = 0; i < out.length; i += 4) if (out[i + 3] < 40) for (let k = 0; k < 3; k++) out[i + k] = mean[k] / n
  return dataTexture(out, size, size, [1, 1], true)
}

function leaf(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, length: number, width: number, shade: number, vein = true) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  const light = (k: number) => `rgb(${Math.min(255, 205 * shade * k)},${Math.min(255, 232 * shade * k)},${Math.min(255, 170 * shade * k)})`
  const g = ctx.createLinearGradient(0, -width / 2, 0, width / 2)
  g.addColorStop(0, light(0.86))
  g.addColorStop(0.5, light(1.04))
  g.addColorStop(0.52, light(0.78))
  g.addColorStop(1, light(0.98))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.bezierCurveTo(length * 0.25, -width * 0.75, length * 0.7, -width * 0.6, length, 0)
  ctx.bezierCurveTo(length * 0.7, width * 0.6, length * 0.25, width * 0.75, 0, 0)
  ctx.fill()
  if (vein) {
    ctx.strokeStyle = light(1.2)
    ctx.lineWidth = Math.max(1, width * 0.05)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(length * 0.94, 0)
    ctx.stroke()
  }
  ctx.restore()
}

const leaves = new Map<LeafKind, DataTexture>()
/** Một nhánh lá sáng màu, nhân với màu lá của cây. */
export function leafTexture(kind: LeafKind): DataTexture {
  const known = leaves.get(kind)
  if (known) return known
  const S = 256
  const r = random({ broad: 1, needle: 2, bamboo: 3, small: 4, petal: 5, grass: 6 }[kind])
  const texture = cutout(S, (ctx) => {
    ctx.lineCap = 'round'
    if (kind === 'broad' || kind === 'small') {
      const [n, long, wide] = kind === 'broad' ? [15, 84, 40] : [42, 42, 26]
      ctx.strokeStyle = 'rgb(120,110,80)'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(S / 2, S - 4)
      ctx.quadraticCurveTo(S * 0.46, S * 0.55, S * 0.52, S * 0.2)
      ctx.stroke()
      for (let i = 0; i < n; i++) {
        const t = r(i)
        const a = r(i + 50) * Math.PI * 2
        const d = Math.sqrt(t) * S * 0.33
        leaf(ctx, S / 2 + Math.cos(a) * d * 0.75, S / 2 + Math.sin(a) * d * 0.75, a + (r(i + 90) - 0.5) * 1.5, long * (0.7 + r(i + 20) * 0.45), wide * (0.8 + r(i + 30) * 0.4), 0.66 + r(i + 70) * 0.4)
      }
    } else if (kind === 'needle') {
      for (let k = 0; k < 9; k++) {
        const [cx, cy] = [S * (0.2 + r(k) * 0.6), S * (0.25 + r(k + 20) * 0.5)]
        for (let i = 0; i < 46; i++) {
          const a = (i / 46) * Math.PI * 2 + r(i + k * 50) * 0.2
          const l = 34 + r(i + k * 70) * 22
          const s = 130 + r(i + k * 90) * 110
          ctx.strokeStyle = `rgb(${s * 0.8},${s},${s * 0.72})`
          ctx.lineWidth = 2.6
          ctx.beginPath()
          ctx.moveTo(cx, cy)
          ctx.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l)
          ctx.stroke()
        }
      }
    } else if (kind === 'bamboo') {
      for (let i = 0; i < 17; i++) {
        const side = i % 2 ? 1 : -1
        const y = S * (0.12 + (i / 17) * 0.7)
        leaf(ctx, S / 2 + side * 3, y, Math.PI / 2 - side * (0.45 + r(i) * 0.75), 78 + r(i + 9) * 34, 15, 0.72 + r(i + 30) * 0.4)
      }
    } else if (kind === 'petal') {
      // Hoa nhiều cánh, nhụy vàng.
      for (let k = 0; k < 5; k++) {
        const [cx, cy] = [S * (0.24 + (k % 2) * 0.5 + (r(k) - 0.5) * 0.1), S * (0.2 + k * 0.15)]
        for (let ring = 0; ring < 2; ring++)
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2 + ring * 0.45
            const l = 44 - ring * 14
            const s = 205 + ring * 40
            ctx.fillStyle = `rgb(${s},${s},${s})`
            ctx.beginPath()
            ctx.ellipse(cx + Math.cos(a) * l * 0.55, cy + Math.sin(a) * l * 0.55, l * 0.55, l * 0.34, a, 0, Math.PI * 2)
            ctx.fill()
          }
        ctx.fillStyle = 'rgb(255,214,90)'
        ctx.beginPath()
        ctx.arc(cx, cy, 8, 0, Math.PI * 2)
        ctx.fill()
      }
    } else {
      for (let i = 0; i < 26; i++) {
        const x = S * (0.06 + (i / 26) * 0.88)
        const lean = (r(i) - 0.5) * 90
        const top = S * (0.04 + r(i + 40) * 0.5)
        const s = 0.6 + r(i + 80) * 0.45
        const g = ctx.createLinearGradient(0, S, 0, top)
        g.addColorStop(0, `rgb(${110 * s},${125 * s},${80 * s})`)
        g.addColorStop(1, `rgb(${225 * s},${240 * s},${165 * s})`)
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(x - 5, 0 + S)
        ctx.quadraticCurveTo(x - 3 + lean * 0.3, (S + top) / 2, x + lean, top)
        ctx.quadraticCurveTo(x + 4 + lean * 0.3, (S + top) / 2, x + 5, S)
        ctx.fill()
      }
    }
  })
  leaves.set(kind, texture)
  return texture
}
