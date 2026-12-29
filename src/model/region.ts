import type { Vec } from './types'
import { cross, lerp, signedArea, sub } from './vec'

const MIN_AREA = 1

/** Giữ phần đa giác lồi nằm về phía `side` của đường thẳng a → b (1 là bên trái). */
function clip(poly: Vec[], a: Vec, b: Vec, side: 1 | -1): Vec[] {
  const at = (p: Vec) => side * cross(sub(b, a), sub(p, a))
  const out: Vec[] = []
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]
    const [dp, dq] = [at(p), at(q)]
    if (dp >= 0) out.push(p)
    if (dp * dq < 0) out.push(lerp(p, q, dp / (dp - dq)))
  })
  return out
}

const isSolid = (poly: Vec[]) => poly.length >= 3 && Math.abs(signedArea(poly)) > MIN_AREA

/** Khoét đa giác lồi `cut` ra khỏi các mảnh lồi; kết quả vẫn là các mảnh lồi. */
export function subtractConvex(pieces: Vec[][], cut: Vec[]): Vec[][] {
  const ring = signedArea(cut) < 0 ? cut.toReversed() : cut
  return pieces.flatMap((piece) => {
    const kept: Vec[][] = []
    let rest = piece
    for (let i = 0; i < ring.length && isSolid(rest); i++) {
      const [a, b] = [ring[i], ring[(i + 1) % ring.length]]
      const outside = clip(rest, a, b, -1)
      if (isSolid(outside)) kept.push(outside)
      rest = clip(rest, a, b, 1)
    }
    // Không chạm nhau thì giữ nguyên mảnh cũ, khỏi vụn ra vô ích.
    return isSolid(rest) ? kept : [piece]
  })
}
