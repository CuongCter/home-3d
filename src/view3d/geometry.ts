import { useEffect, useMemo, type DependencyList } from 'react'
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three'
import { subtractConvex } from '../model/region'
import type { Prism } from '../model/solids'
import type { Vec } from '../model/types'
import { cross, dist, dot, signedArea, sub } from '../model/vec'

/** Mô hình dùng mm, cảnh 3D dùng mét. Trục x giữ nguyên, trục y của mặt bằng thành trục z. */
export const M = 0.001

const clean = (ring: Vec[]) => ring.filter((p, i) => dist(p, ring[(i + 1) % ring.length]) > 0.1)

/** Chia đa giác thành các tam giác có mặt ngửa lên trên trong cảnh 3D. */
function trianglesUp(outline: Vec[], holes: Vec[][] = []): Vec[] {
  const toV2 = (ring: Vec[]) => ring.map((p) => new Vector2(p.x, p.y))
  const all = [outline, ...holes].flat()
  return ShapeUtils.triangulateShape(toV2(outline), holes.map(toV2)).flatMap(([i, j, k]) => {
    const [a, b, c] = [all[i], all[j], all[k]]
    return cross(sub(b, a), sub(c, a)) > 0 ? [a, c, b] : [a, b, c]
  })
}

/** Nhóm vật liệu của tường: mặt cắt và má cửa, mặt trên cùng, mặt bên trái, mặt bên phải. */
export type WallFace = 'body' | 'cap' | 'left' | 'right'
export const WALL_FACES: WallFace[] = ['body', 'cap', 'left', 'right']

/**
 * Dựng các khối lăng trụ. `top` là cao độ được coi là mặt trên cùng; `side` là hướng
 * "bên trái" của tường, dùng để tách hai mặt tường ra sơn màu riêng.
 */
export function prismGeometry(prisms: Prism[], top: number, side?: Vec): BufferGeometry {
  const position: Record<WallFace, number[]> = { body: [], cap: [], left: [], right: [] }
  const normal: Record<WallFace, number[]> = { body: [], cap: [], left: [], right: [] }
  const uv: Record<WallFace, number[]> = { body: [], cap: [], left: [], right: [] }

  for (const { poly, z0, z1 } of prisms) {
    let ring = clean(poly)
    if (ring.length < 3) continue
    if (signedArea(ring) < 0) ring = ring.toReversed()
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]
      const l = dist(p, q)
      const n = { x: (q.y - p.y) / l, y: (p.x - q.x) / l }
      const along = side ? dot(n, side) : 0
      const face: WallFace = along > 0.98 ? 'left' : along < -0.98 ? 'right' : 'body'
      for (const [v, z] of [[p, z0], [p, z1], [q, z1], [p, z0], [q, z1], [q, z0]] as const) {
        position[face].push(v.x * M, z * M, v.y * M)
        normal[face].push(n.x, 0, n.y)
        // Vân tính theo mm dọc tường, gốc chung cho cả nhà nên các mảng cạnh nhau liền mạch.
        uv[face].push(v.x * n.y - v.y * n.x, z)
      }
    })
    const up = trianglesUp(ring)
    const lid: WallFace = Math.abs(z1 - top) < 0.5 ? 'cap' : 'body'
    for (const v of up) {
      position[lid].push(v.x * M, z1 * M, v.y * M)
      normal[lid].push(0, 1, 0)
      uv[lid].push(v.x, v.y)
    }
    // Khối đứng trên sàn thì mặt dưới không bao giờ thấy.
    if (z0 !== 0)
      for (const v of up.toReversed()) {
        position.body.push(v.x * M, z0 * M, v.y * M)
        normal.body.push(0, -1, 0)
        uv.body.push(v.x, v.y)
      }
  }

  const g = new BufferGeometry()
  const join = (chunks: Record<WallFace, number[]>, size = 3) =>
    new Float32BufferAttribute(WALL_FACES.flatMap((f) => chunks[f]), size)
  g.setAttribute('position', join(position))
  g.setAttribute('normal', join(normal))
  g.setAttribute('uv', join(uv, 2))
  let start = 0
  WALL_FACES.forEach((f, i) => {
    const count = position[f].length / 3
    if (count) g.addGroup(start, count, i)
    start += count
  })
  return g
}

/** Mặt sàn; tọa độ vân tính bằng mm để hoa văn lát đúng cỡ và liền mạch giữa các phòng. */
export function floorGeometry(outline: Vec[], holes: Vec[][], voids: Vec[][] = []): BufferGeometry {
  const pieces = voids.length ? convexPieces(outline, holes, voids) : null
  const up = pieces ? pieces.flatMap((p) => trianglesUp(p)) : trianglesUp(clean(outline), holes.map(clean))
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(up.flatMap((p) => [p.x * M, 0, p.y * M]), 3))
  g.setAttribute('normal', new Float32BufferAttribute(up.flatMap(() => [0, 1, 0]), 3))
  g.setAttribute('uv', new Float32BufferAttribute(up.flatMap((p) => [p.x, p.y]), 2))
  return g
}

/** Chia vùng thành các mảnh lồi, sau khi khoét bỏ các lỗ lồi trong `cuts`. */
export function convexPieces(outline: Vec[], holes: Vec[][] = [], cuts: Vec[][] = []): Vec[][] {
  const up = trianglesUp(clean(outline), holes.map(clean))
  let pieces: Vec[][] = []
  for (let i = 0; i < up.length; i += 3) pieces.push([up[i], up[i + 1], up[i + 2]])
  for (const cut of cuts) pieces = subtractConvex(pieces, cut)
  return pieces
}

/** Tạo hình khối theo `deps` và giải phóng bộ nhớ GPU khi nó được thay. */
export function useGeometry(create: () => BufferGeometry, deps: DependencyList): BufferGeometry {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geometry = useMemo(create, deps)
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}
