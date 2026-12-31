import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, IcosahedronGeometry,
  LatheGeometry, Matrix4, Quaternion, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SurfaceId } from './materials'
import { random } from './textures'

/**
 * Các khối dựng đồ đạc. Đơn vị mm, x sang phải, y lên cao, z hướng ra mặt trước;
 * tọa độ vân cũng tính bằng mm.
 */
export interface Piece {
  geometry: BufferGeometry
  surface: SurfaceId
  color: string | Color
}
export type P3 = [number, number, number]

/** Trải vân theo từng mặt hộp, thớ chạy dọc theo chiều dài của khối. */
export function boxUv(g: BufferGeometry, size: P3, shift = 0): BufferGeometry {
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')]
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))]
    const face = ax > ay && ax > az ? 0 : ay > az ? 1 : 2
    const others = [0, 1, 2].filter((k) => k !== face)
    const [long, short] = size[others[0]] >= size[others[1]] ? others : [others[1], others[0]]
    uv[i * 2] = p.getComponent(i, long) + shift * 137
    uv[i * 2 + 1] = p.getComponent(i, short) + shift * 91 + face * 57
  }
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return g
}

const flat = (g: BufferGeometry) => {
  const out = g.index ? g.toNonIndexed() : g
  if (out !== g) g.dispose()
  return out
}

/** Hộp có cạnh vê nhẹ: cạnh bắt sáng là thứ làm đồ gỗ trông thật. */
export function slab(w: number, h: number, d: number, radius = 5, shift = 0): BufferGeometry {
  const r = Math.min(radius, Math.min(w, h, d) * 0.3)
  const g = r < 0.8 ? new BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 1, r)
  return boxUv(flat(g), [w, h, d], shift)
}

/** Khối nệm: góc tròn, giữa phồng, mặt có thể nhăn nhẹ. */
export function cushion(w: number, h: number, d: number, { radius = 60, puff = 0, wrinkle = 0, segments = 8, seed = 1 } = {}): BufferGeometry {
  const half = [w / 2, h / 2, d / 2]
  const r = Math.min(radius, Math.min(...half) * 0.98)
  const thin = half.indexOf(Math.min(...half))
  const box = new BoxGeometry(2, 2, 2, segments, segments, segments)
  box.deleteAttribute('uv')
  box.deleteAttribute('normal')
  const g = mergeVertices(box, 1e-4)
  box.dispose()
  const at = g.getAttribute('position')
  const v = new Vector3()
  const rand = random(seed)
  const phase = [rand(1) * 9, rand(2) * 9, rand(3) * 9]
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i)
    // Dồn điểm về phía mép để góc tròn mịn.
    const c = v.toArray().map((n) => Math.sin((n * Math.PI) / 2))
    const p = c.map((n, k) => n * half[k])
    const inner = p.map((n, k) => Math.min(half[k] - r, Math.max(r - half[k], n)))
    const out = new Vector3(p[0] - inner[0], p[1] - inner[1], p[2] - inner[2])
    const l = out.length()
    if (l > 0) out.multiplyScalar(r / l)
    const q = [inner[0] + out.x, inner[1] + out.y, inner[2] + out.z]
    const [a, b] = [0, 1, 2].filter((k) => k !== thin)
    const middle = (1 - c[a] ** 4) * (1 - c[b] ** 4)
    q[thin] *= 1 - puff * (1 - middle)
    if (wrinkle) {
      const [x, y] = [q[a] / 100, q[b] / 100]
      const fold = Math.sin(x * 1.1 + Math.sin(y * 0.7 + phase[0]) * 1.7 + phase[1]) * 0.6 + Math.sin(y * 1.6 + Math.sin(x * 0.9 + phase[2]) * 1.3) * 0.4 + Math.sin((x + y) * 2.7 + phase[0]) * 0.25
      q[thin] += Math.sign(q[thin]) * fold * wrinkle * middle
    }
    at.setXYZ(i, q[0], q[1], q[2])
  }
  g.computeVertexNormals()
  return boxUv(flat(g), [w, h, d], seed)
}

/** Vân quấn quanh khối tròn; `along` là trục thớ. */
function wrapUv(g: BufferGeometry, around: number, tall: number, grainUp: boolean): BufferGeometry {
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) {
    const [a, b] = [uv.getX(i) * around, uv.getY(i) * tall]
    if (grainUp) uv.setXY(i, b, a)
    else uv.setXY(i, a, b)
  }
  return g
}

/** Vân của khối tròn xoay: mặt bên cuộn theo chu vi và độ dài thật của đường bao, mặt trên dưới trải phẳng. */
function turnedUv(g: BufferGeometry, profile: Vector2[], sx: number, sy: number, sz: number): BufferGeometry {
  const [p, n, uv] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv')]
  const r = (sx + sz) / 2
  const run = [0]
  for (let i = 1; i < profile.length; i++) run.push(run[i - 1] + Math.hypot((profile[i].x - profile[i - 1].x) * r, (profile[i].y - profile[i - 1].y) * sy))
  const around = 2 * Math.PI * Math.max(...profile.map((v) => v.x)) * r
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(n.getY(i)) > 0.85) uv.setXY(i, p.getX(i), p.getZ(i))
    else uv.setXY(i, run[Math.round(uv.getY(i) * (profile.length - 1))], uv.getX(i) * around)
  }
  return g
}

export function drum(w: number, h: number, d: number, taper = 1, sides = 32): BufferGeometry {
  // Vê mép trên dưới bằng hai vòng hẹp.
  const lip = Math.min(4 / Math.min(w, d), 0.12)
  const tip = Math.min(5 / h, 0.2)
  const pts = [[0, 0], [0.5 - lip, 0], [0.5, tip], [0.5 * taper, 1 - tip], [Math.max(0, 0.5 * taper - lip), 1], [0, 1]]
  // Lặp lại điểm ở mép để mặt phẳng và mặt cong không bị hòa sáng vào nhau.
  const profile = pts.flatMap(([x, y], i) => (i === 0 || i === pts.length - 1 ? [[x, y]] : [[x, y], [x, y + 1e-5]])).map(([x, y]) => new Vector2(x, y))
  const g = new LatheGeometry(profile, sides)
  g.translate(0, -0.5, 0).scale(w, h, d)
  return turnedUv(flat(g), profile, w, h, d)
}

/** Khối tròn xoay theo đường bao [bán kính, cao], sau đó co theo w và d. */
export function lathe(profile: [number, number][], w = 1, d = 1, sides = 36): BufferGeometry {
  const points = profile.map(([x, y]) => new Vector2(x, y))
  const g = new LatheGeometry(points, sides)
  if (w !== 1 || d !== 1) g.scale(w, 1, d)
  return turnedUv(flat(g), points, w, 1, d)
}

export const orb = (w: number, h: number, d: number, sides = 24) => wrapUv(flat(new SphereGeometry(0.5, sides, Math.round(sides * 0.66))).scale(w, h, d), Math.PI * w, h, true)

/** Ống cong đi qua các điểm; bán kính có thể nhỏ dần. */
export function tube(points: P3[], radius: number, { tip = radius, sides = 10, segments = points.length * 6, closed = false } = {}): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)), closed, 'catmullrom', 0.4)
  const g = new TubeGeometry(curve, segments, radius, sides, closed)
  const length = curve.getLength()
  if (tip !== radius) {
    const at = g.getAttribute('position')
    const v = new Vector3()
    for (let i = 0; i <= segments; i++) {
      const c = curve.getPointAt(i / segments)
      const k = 1 + (tip / radius - 1) * (i / segments)
      for (let j = 0; j <= sides; j++) {
        const at0 = i * (sides + 1) + j
        v.fromBufferAttribute(at, at0).sub(c).multiplyScalar(k).add(c)
        at.setXYZ(at0, v.x, v.y, v.z)
      }
    }
  }
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * length, uv.getY(i) * 2 * Math.PI * radius)
  return flat(g)
}

export function ring(radius: number, thick: number, sides = 12, around = 40): BufferGeometry {
  return wrapUv(flat(new TorusGeometry(radius, thick, sides, around)), 2 * Math.PI * radius, 2 * Math.PI * thick, false)
}

/** Đẩy một hình phẳng (x, y) dày `depth` theo z, đặt giữa gốc. */
export function extrude(outline: [number, number][], depth: number, { bevel = 0, steps = 1, smooth = false, holes = [] as [number, number][][] } = {}): BufferGeometry {
  const toShape = (ring: [number, number][]) => {
    const s = new Shape()
    if (smooth) {
      s.moveTo(...ring[0])
      s.splineThru([...ring.slice(1), ring[0]].map((p) => new Vector2(...p)))
    } else s.setFromPoints(ring.map((p) => new Vector2(...p)))
    return s
  }
  const shape = toShape(outline)
  shape.holes.push(...holes.map(toShape))
  const g = new ExtrudeGeometry(shape, {
    depth: depth - bevel * 2, steps, curveSegments: 6,
    bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3,
  })
  g.translate(0, 0, -(depth - bevel * 2) / 2)
  return flat(g)
}

/** Hòn đá: khối cầu bị đẩy lồi lõm, đáy bằng. */
export function rock(w: number, h: number, d: number, seed: number): BufferGeometry {
  const sphere = new IcosahedronGeometry(1, 5)
  sphere.deleteAttribute('uv')
  sphere.deleteAttribute('normal')
  const g = mergeVertices(sphere, 1e-4)
  sphere.dispose()
  const r = random(seed + 40)
  // Vài nhát cắt phẳng cho ra dáng đá vỡ, thay vì một củ khoai.
  const cuts = Array.from({ length: 9 }, (_, i) => ({
    n: new Vector3(r(i) * 2 - 1, r(i + 20) * 1.6 - 0.5, r(i + 40) * 2 - 1).normalize(),
    at: 0.68 + r(i + 60) * 0.25,
  }))
  const at = g.getAttribute('position')
  const v = new Vector3()
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i)
    const bump = Math.sin(v.x * 5 + r(1) * 9) * Math.sin(v.y * 4 + r(2) * 9) * Math.sin(v.z * 5 + r(3) * 9)
    v.multiplyScalar(1 + bump * 0.09)
    for (const c of cuts) {
      const over = v.dot(c.n) - c.at
      if (over > 0) v.addScaledVector(c.n, -over * 0.88)
    }
    at.setXYZ(i, (v.x * w) / 1.8, Math.max(-0.5, v.y / 1.75) * h, (v.z * d) / 1.8)
  }
  g.computeVertexNormals()
  return boxUv(flat(g), [w, h, d], seed)
}

/** Đoạn thân thuôn nối hai điểm, dùng cho cành cây và chân ghế nghiêng. */
export function limb(from: P3, to: P3, r0: number, r1: number, sides = 9): BufferGeometry {
  const [a, b] = [new Vector3(...from), new Vector3(...to)]
  const length = a.distanceTo(b)
  const g = wrapUv(flat(new CylinderGeometry(r1, r0, length, sides, 1)), Math.max(1, Math.round((2 * Math.PI * r0) / 420)) * 420, length, false)
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize())
  return g.applyMatrix4(new Matrix4().compose(a.add(b).multiplyScalar(0.5), turn, new Vector3(1, 1, 1)))
}

/** Thân cây: loe ở gốc, hơi cong và sần. */
export function trunk(x: number, y: number, z: number, radius: number, height: number, taper: number, seed: number, rooted = true): BufferGeometry {
  const [rows, sides] = [12, 14]
  const g = new CylinderGeometry(1, 1, 1, sides, rows, true)
  const at = g.getAttribute('position')
  const r = random(seed + 9)
  const [px, pz] = [r(1) * 7, r(2) * 7]
  for (let i = 0; i < at.count; i++) {
    const t = at.getY(i) + 0.5
    const angle = Math.atan2(at.getZ(i), at.getX(i))
    const flare = 1 + (rooted ? 0.75 : 0) * Math.exp(-t * 13) * (1 + 0.35 * Math.sin(angle * 5 + px))
    const knob = 1 + 0.07 * Math.sin(angle * 3 + t * 11 + pz)
    const k = radius * (1 + (taper - 1) * t) * flare * knob
    const lean = radius * 0.7 * Math.sin(t * 3.1)
    at.setXYZ(i, x + Math.cos(angle) * k + lean * Math.sin(px + t * 2), y + t * height, z + Math.sin(angle) * k + lean * Math.cos(pz + t * 2))
  }
  g.computeVertexNormals()
  return wrapUv(flat(g), Math.max(1, Math.round((2 * Math.PI * radius) / 420)) * 420, height, false)
}

export const move = (g: BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z)
