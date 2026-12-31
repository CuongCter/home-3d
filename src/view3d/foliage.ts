import { BufferGeometry, Color, Float32BufferAttribute, Quaternion, Vector3 } from 'three'
import type { Part } from '../model/catalog'
import { M } from './geometry'
import { random, type LeafKind } from './textures'

interface Spray {
  kind: LeafKind
  color: string
  /** Cạnh một tấm cành lá so với khối tán. */
  size: (p: Part) => number
  dense: number
}
const LEAVES: Record<string, Spray> = {
  tree: { kind: 'broad', color: '#66883f', size: (p) => Math.min(430, p.w * 0.3), dense: 3.6 },
  plant: { kind: 'broad', color: '#5d8f4c', size: (p) => Math.min(230, p.w * 0.46), dense: 3.6 },
  pine: { kind: 'needle', color: '#4f7050', size: (p) => Math.min(330, p.w * 0.4), dense: 3.6 },
  bamboo: { kind: 'bamboo', color: '#83a050', size: (p) => Math.max(240, p.w * 0.95), dense: 4.2 },
  hedge: { kind: 'small', color: '#5f8a42', size: () => 200, dense: 4.6 },
  flowers: { kind: 'small', color: '#6c974c', size: () => 170, dense: 7 },
  rocks: { kind: 'grass', color: '#7c9a4c', size: () => 190, dense: 2.4 },
}
const sprayOf = (type: string): Spray => LEAVES[type] ?? LEAVES.plant
const BLOOMS = { red: '#d4404c', glow: '#f6c64a', white: '#fbf2f4' } as const

interface Cards {
  position: number[]
  normal: number[]
  uv: number[]
  color: number[]
}
const empty = (): Cards => ({ position: [], normal: [], uv: [], color: [] })
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]

function card(to: Cards, at: Vector3, facing: Vector3, roll: number, size: number, normal: Vector3, color: Color) {
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), facing)
  const [c, s] = [Math.cos(roll), Math.sin(roll)]
  const v = new Vector3()
  for (const [x, y] of CORNERS) {
    // Tấm lá hơi khum nên nhìn nghiêng vẫn không bị mỏng dính.
    v.set((x * c - y * s) * size * 0.5, (x * s + y * c) * size * 0.5, 0).applyQuaternion(turn).add(at)
    to.position.push(v.x * M, v.y * M, v.z * M)
    to.normal.push(normal.x, normal.y, normal.z)
    to.uv.push((x + 1) / 2, (1 - y) / 2)
    to.color.push(color.r, color.g, color.b)
  }
}

const build = (c: Cards): BufferGeometry => {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(c.position, 3))
  g.setAttribute('normal', new Float32BufferAttribute(c.normal, 3))
  g.setAttribute('uv', new Float32BufferAttribute(c.uv, 2))
  g.setAttribute('color', new Float32BufferAttribute(c.color, 3))
  return g
}

export interface Leaves {
  kind: LeafKind | 'frond'
  geometry: BufferGeometry
}

/** Thay các khối tán tròn bằng hàng trăm cành lá xếp quanh mặt khối, bên trong sẫm dần. */
export function foliageGeometry(type: string, parts: Part[], /** Cây ở xa: ít lá hơn nhưng lá to hơn. */ far = false): Leaves[] {
  const spray = sprayOf(type)
  const green = empty()
  const bloom = empty()
  const base = new Color(spray.color)
  const tint = new Color()
  const [center, dir, at, face, normal] = Array.from({ length: 5 }, () => new Vector3())
  parts.forEach((p, k) => {
    const r = random(k * 13 + type.length)
    center.set(p.x, p.z + p.h / 2, p.y)
    if (p.slot !== 'leaf') {
      const color = new Color(BLOOMS[p.slot as keyof typeof BLOOMS])
      for (let i = 0; i < 5; i++) {
        at.set(p.x + (r(i) - 0.5) * p.w * 1.3, p.z + p.h * (0.5 + r(i + 9) * 0.5), p.y + (r(i + 18) - 0.5) * p.d * 1.3)
        face.set(r(i + 27) - 0.5, 0.75, r(i + 36) - 0.35).normalize()
        card(bloom, at, face, r(i + 45) * 6, 150, normal.set(0, 0.9, 0.3).normalize(), tint.copy(color).multiplyScalar(0.8 + r(i + 54) * 0.25))
      }
      return
    }
    const size = spray.size(p) * (far ? 1.5 : 1)
    const boxy = p.shape === 'soft'
    const area = 2 * (p.w * p.h + p.d * p.h + p.w * p.d) * (boxy ? 1 : 0.6)
    const count = Math.round(Math.min(boxy ? 2600 : 620, Math.max(9, (area / (size * size)) * spray.dense * (far ? 0.8 : 1))))
    for (let i = 0; i < count; i++) {
      const y = 1 - 2 * r(i)
      const a = r(i + 1000) * Math.PI * 2
      const flat = Math.sqrt(1 - y * y)
      dir.set(Math.cos(a) * flat, y, Math.sin(a) * flat)
      if (boxy) {
        // Hàng rào: rải đều theo diện tích trên mặt hộp, bỏ mặt đáy.
        const [top, long, short] = [p.w * p.d, 2 * p.w * p.h, 2 * p.d * p.h]
        const side = r(i + 1700) < 0.5 ? -1 : 1
        const [s, t] = [r(i + 1000) * 2 - 1, r(i + 1500) * 2 - 1]
        const pick = r(i) * (top + long + short)
        if (pick < top) dir.set(s, 1, t)
        else if (pick < top + long) dir.set(s, t, side)
        else dir.set(side, t, s)
      }
      const depth = boxy ? 0.9 + r(i + 2000) * 0.1 : 0.55 + Math.sqrt(r(i + 2000)) * 0.45
      const inset = boxy ? 1 : Math.max(0, 1 - (size * 0.55) / Math.min(p.w, p.d))
      at.set(dir.x * (p.w / 2) * depth * Math.max(0.55, inset), dir.y * (p.h / 2) * depth * 0.92, dir.z * (p.d / 2) * depth * Math.max(0.55, inset)).add(center)
      if (boxy) normal.set(Math.abs(dir.x) > 0.999 ? dir.x : 0, dir.y > 0.999 ? 1 : 0, Math.abs(dir.z) > 0.999 ? dir.z : 0).normalize()
      else normal.copy(dir).normalize()
      normal.y += 0.35
      normal.normalize()
      face.copy(normal).addScaledVector(new Vector3(r(i + 3000) - 0.5, r(i + 4000) - 0.5, r(i + 5000) - 0.5), 1.7).normalize()
      let roll = r(i + 9000) * 6.28
      if (spray.kind === 'grass') {
        // Cỏ mọc thẳng lên từ đất.
        face.setY(0).normalize()
        at.y = size * 0.42
        roll = 0
      }
      const lit = (0.5 + 0.5 * depth) * (0.72 + 0.28 * Math.min(1, dir.y * 0.7 + 0.6))
      tint.copy(base).offsetHSL((r(i + 6000) - 0.5) * 0.045, (r(i + 7000) - 0.5) * 0.12, (r(i + 8000) - 0.5) * 0.07).multiplyScalar(lit * 1.25)
      card(green, at, face, roll, size * (0.8 + r(i + 100) * 0.4), normal, tint)
    }
  })
  return [
    ...(green.position.length ? [{ kind: spray.kind, geometry: build(green) }] : []),
    ...(bloom.position.length ? [{ kind: 'petal' as const, geometry: build(bloom) }] : []),
  ]
}

/** Tán cau: các tàu lá cong rủ, mỗi tàu hai hàng lá chét nhọn. `top` là gốc các tàu lá. */
export function frondGeometry(top: Vector3, reach: number, seed = 1, fronds = 13): BufferGeometry {
  const c = empty()
  const r = random(seed + 70)
  const [spine, next, dir, side, tip, normal] = Array.from({ length: 6 }, () => new Vector3())
  const tint = new Color()
  const push = (v: Vector3, shade: number) => {
    c.position.push(v.x * M, v.y * M, v.z * M)
    c.normal.push(normal.x, normal.y, normal.z)
    c.uv.push(0, 0)
    c.color.push(tint.r * shade, tint.g * shade, tint.b * shade)
  }
  for (let k = 0; k < fronds; k++) {
    const a = (k / fronds) * Math.PI * 2 + r(k) * 0.5
    const lift = 0.35 + r(k + 20) * 0.95
    const long = reach * (0.8 + r(k + 40) * 0.3)
    tint.set('#6f9444').offsetHSL((r(k + 60) - 0.5) * 0.04, 0, (r(k + 80) - 0.5) * 0.06)
    const on = (t: number, to: Vector3) =>
      to.set(Math.cos(a) * long * t * (1 - 0.18 * t), long * (lift * t - (0.55 + lift * 0.62) * t * t), Math.sin(a) * long * t * (1 - 0.18 * t)).add(top)
    const n = 20
    for (let i = 1; i < n; i++) {
      on(i / n, spine)
      on((i + 1) / n, next)
      dir.copy(next).sub(spine).normalize()
      side.set(-Math.sin(a), 0, Math.cos(a))
      normal.copy(side).cross(dir).normalize()
      if (normal.y < 0) normal.negate()
      const leaf = long * 0.34 * Math.sin(Math.PI * Math.min(1, 0.18 + (i / n) * 0.8))
      for (const s of [-1, 1]) {
        tip.copy(spine).addScaledVector(side, s * leaf * 0.86).addScaledVector(dir, leaf * 0.62)
        tip.y -= leaf * (0.3 + r(i * 3 + k) * 0.2)
        const wide = dir.clone().multiplyScalar(long * 0.021)
        push(spine.clone().sub(wide), 0.75)
        push(spine.clone().add(wide), 0.75)
        push(tip, 1.1)
      }
      // Sống lá.
      const rib = side.clone().multiplyScalar(long * 0.007 * (1.3 - i / n))
      push(spine.clone().sub(rib), 1)
      push(spine.clone().add(rib), 1)
      push(next, 1)
    }
  }
  return build(c)
}

/** Một bụi cỏ gồm ba tấm bắt chéo, dùng lặp lại hàng nghìn lần trên sân. */
export function tuftGeometry(size: number): BufferGeometry {
  const c = empty()
  const up = new Vector3(0, 1, 0)
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI
    card(c, new Vector3(0, size * 0.42, 0), new Vector3(Math.sin(a), 0, Math.cos(a)), 0, size, up, new Color('#ffffff'))
  }
  return build(c)
}
