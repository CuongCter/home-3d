import { memo } from 'react'
import { BufferGeometry, Float32BufferAttribute } from 'three'
import { DEFAULT_TRIM, NO_ROOF, ROOF_THICKNESS, roofShape, type Gable, type RoofFace } from '../model/roof'
import type { Plan, Vec } from '../model/types'
import { signedArea } from '../model/vec'
import { useStore } from '../store'
import { M, useGeometry } from './geometry'
import { materials, paintMaterial, tileMaterial, trimMaterial } from './materials'

const GABLE_WALL = 200
type Triple = [number, number, number]

/** Mái: mặt ngói, rồi mặt dưới và diềm. Tọa độ vân ngói tính bằng mm dọc theo mái. */
function roofGeometry(faces: RoofFace[]): BufferGeometry {
  const tiles: { p: number[]; n: number[]; uv: number[] } = { p: [], n: [], uv: [] }
  const under: { p: number[]; n: number[]; uv: number[] } = { p: [], n: [], uv: [] }
  const push = (to: typeof tiles, points: Triple[], normal: Triple, uv?: [number, number][]) =>
    points.forEach((v, i) => {
      to.p.push(v[0] * M, v[1] * M, v[2] * M)
      to.n.push(...normal)
      to.uv.push(...(uv?.[i] ?? [0, 0]))
    })

  for (const { poly, gx, gy, at, rim } of faces) {
    const z = (p: Vec) => at + gx * p.x + gy * p.y
    const slope = Math.hypot(gx, gy)
    const len = Math.hypot(slope, 1)
    const normal: Triple = [-gx / len, 1 / len, -gy / len]
    // Vân ngói chạy xuôi theo dốc, gốc tính theo tọa độ nhà nên các mảnh cạnh nhau liền mạch.
    const uv = (p: Vec): [number, number] =>
      Math.abs(gx) > Math.abs(gy) ? [p.y, -Math.sign(gx) * p.x * len] : [p.x, -Math.sign(gy || 1) * p.y * len]
    const down = signedArea(poly) < 0 ? poly : poly.toReversed()
    for (let i = 1; i + 1 < down.length; i++) {
      const tri = [down[0], down[i], down[i + 1]]
      push(tiles, tri.map((p): Triple => [p.x, z(p), p.y]), normal, tri.map(uv))
      push(under, tri.toReversed().map((p): Triple => [p.x, z(p) - ROOF_THICKNESS, p.y]), [-normal[0], -normal[1], -normal[2]])
    }
    const outward = signedArea(poly) > 0 ? 1 : -1
    poly.forEach((p, i) => {
      if (!rim[i]) return
      const q = poly[(i + 1) % poly.length]
      const l = Math.hypot(q.x - p.x, q.y - p.y)
      const n: Triple = [(outward * (q.y - p.y)) / l, 0, (outward * (p.x - q.x)) / l]
      const quad: Triple[] = [[p.x, z(p) - ROOF_THICKNESS, p.y], [p.x, z(p), p.y], [q.x, z(q), q.y], [q.x, z(q) - ROOF_THICKNESS, q.y]]
      const order = outward > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]
      push(under, order.map((k) => quad[k]), n)
    })
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute([...tiles.p, ...under.p], 3))
  g.setAttribute('normal', new Float32BufferAttribute([...tiles.n, ...under.n], 3))
  g.setAttribute('uv', new Float32BufferAttribute([...tiles.uv, ...under.uv], 2))
  const count = tiles.p.length / 3
  if (count) g.addGroup(0, count, 0)
  if (under.p.length) g.addGroup(count, under.p.length / 3, 1)
  return g
}

/** Tường hồi: khối tam giác đứng thẳng trên mặt ngoài của tường bên dưới. */
function gableGeometry(gables: Gable[]): BufferGeometry {
  const p: number[] = []
  const n: number[] = []
  for (const { a, b, normal, z0, z1 } of gables) {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    for (const side of [1, -1]) {
      const shift = side > 0 ? 0 : GABLE_WALL
      const at = (v: Vec, z: number): Triple => [v.x - normal.x * shift, z, v.y - normal.y * shift]
      const facing = (b.x - a.x) * -normal.y + (b.y - a.y) * normal.x > 0 ? 1 : -1
      const tri = [at(a, z0), at(mid, z1), at(b, z0)]
      for (const v of facing * side > 0 ? tri : tri.toReversed()) {
        p.push(v[0] * M, v[1] * M, v[2] * M)
        n.push(normal.x * side, 0, normal.y * side)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(p, 3))
  g.setAttribute('normal', new Float32BufferAttribute(n, 3))
  return g
}

const noRaycast = () => null

export const RoofModel = memo(function RoofModel({ plan, above, visible }: { plan: Plan; above?: Plan; visible: boolean }) {
  const roof = useStore((s) => s.project.roof)
  const trim = useStore((s) => s.project.trim) ?? DEFAULT_TRIM
  const shape = roofShape(plan, above, roof)
  const cover = useGeometry(() => roofGeometry(shape.faces), [shape])
  const ends = useGeometry(() => gableGeometry(shape.gables), [shape])
  if (shape === NO_ROOF) return null
  return (
    <>
      <mesh
        geometry={cover}
        material={visible ? [tileMaterial(roof!.color), trimMaterial(trim)] : materials.hidden}
        castShadow
        receiveShadow
        raycast={noRaycast}
      />
      {shape.gables.length > 0 && (
        <mesh geometry={ends} material={visible ? paintMaterial(plan.facade) : materials.hidden} castShadow receiveShadow raycast={noRaycast} />
      )}
    </>
  )
})
