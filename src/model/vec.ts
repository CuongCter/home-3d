import type { Vec } from './types'

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y })
export const mul = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k })
export const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y
export const cross = (a: Vec, b: Vec) => a.x * b.y - a.y * b.x
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y)
/** Quay +90°; quy ước đây là "bên trái" của một hướng. */
export const left = (a: Vec): Vec => ({ x: -a.y, y: a.x })
export const lerp = (a: Vec, b: Vec, t: number): Vec => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
})
export const unit = (a: Vec): Vec => {
  const l = Math.hypot(a.x, a.y)
  return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l }
}
export const roundVec = (a: Vec): Vec => ({ x: Math.round(a.x), y: Math.round(a.y) })
export const roundTo = (n: number, step: number) => Math.round(n / step) * step
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Diện tích có dấu; dương khi phần bên trong nằm "bên trái" chiều đi. */
export function signedArea(poly: Vec[]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) s += cross(poly[i], poly[(i + 1) % poly.length])
  return s / 2
}

export function pointInPolygon(p: Vec, poly: Vec[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside
  }
  return inside
}

export function distToSegment(p: Vec, a: Vec, b: Vec): number {
  const ab = sub(b, a)
  const l2 = dot(ab, ab)
  const t = l2 === 0 ? 0 : clamp(dot(sub(p, a), ab) / l2, 0, 1)
  return dist(p, lerp(a, b, t))
}
