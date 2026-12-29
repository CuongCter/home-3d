import type { Part, Rect, Slot } from './catalog'
import type { Vec } from './types'

/** Thang thẳng một vế, thang chữ U hai vế có chiếu nghỉ, thang chữ L rẽ góc. */
export type StairKind = 'straight' | 'u' | 'l'

const COMFORT_RISE = 170
/** Khoảng trống giữa hai vế thang chữ U. */
const WELL = 90
const RAIL = 900
/** Bậc thấp hơn mức này thì sàn tầng trên che phía trên vẫn đủ cao để đi qua. */
const HEADROOM_RISE = 900

/** Số bậc theo lệ 4n + 1 (rơi vào cung Sinh), chọn số cho bậc dễ bước nhất. */
export function riserCount(h: number): number {
  let best = 5
  for (let n = 5; n <= 61; n += 4) if (Math.abs(h / n - COMFORT_RISE) < Math.abs(h / best - COMFORT_RISE)) best = n
  return best
}

interface Step extends Rect {
  top: number
}
interface Flight {
  /** Trục đi lên và chiều. */
  axis: 'x' | 'y'
  toward: 1 | -1
  steps: Step[]
  going: number
  /** Mép có tay vịn, nằm về phía dương hay âm của trục còn lại. */
  rail: 1 | -1
}

export interface Stair {
  risers: number
  rise: number
  /** Bề rộng mặt bậc hẹp nhất. */
  going: number
  /** Bề rộng vế thang. */
  width: number
  flights: Flight[]
  landings: Step[]
  /** Đường đi lên, từ bậc đầu tới chỗ bước ra tầng trên. */
  path: Vec[]
}

/** Vế thang gồm `count` bậc, chạy từ `from` tới `to` dọc theo trục `axis`. */
function flight(axis: 'x' | 'y', from: number, to: number, across: number, width: number, count: number, first: number, rise: number, rail: 1 | -1): Flight {
  const toward = to > from ? 1 : -1
  const going = Math.abs(to - from) / count
  const steps = Array.from({ length: count }, (_, i): Step => {
    const along = from + toward * going * (i + 0.5)
    const top = (first + i) * rise
    return axis === 'x' ? { x: along, y: across, w: going, d: width, top } : { x: across, y: along, w: width, d: going, top }
  })
  return { axis, toward, steps, going, rail }
}

export function stairLayout(kind: StairKind, w: number, d: number, h: number): Stair {
  const risers = riserCount(h)
  const rise = h / risers
  if (kind === 'straight') {
    const f = flight('x', -w / 2, w / 2, 0, d, risers - 1, 1, rise, 1)
    return { risers, rise, going: f.going, width: d, flights: [f], landings: [], path: [{ x: -w / 2, y: 0 }, { x: w / 2, y: 0 }] }
  }
  if (kind === 'u') {
    const width = (w - WELL) / 2
    const x = (width + WELL) / 2
    const back = -d / 2 + width
    const a = Math.floor((risers - 2) / 2)
    const up = flight('y', d / 2, back, -x, width, a, 1, rise, 1)
    const on = flight('y', back, d / 2, x, width, risers - 2 - a, a + 2, rise, -1)
    return {
      risers, rise, width,
      going: Math.min(up.going, on.going),
      flights: [up, on],
      landings: [{ x: 0, y: -d / 2 + width / 2, w, d: width, top: (a + 1) * rise }],
      path: [{ x: -x, y: d / 2 }, { x: -x, y: -d / 2 + width / 2 }, { x, y: -d / 2 + width / 2 }, { x, y: d / 2 }],
    }
  }
  const width = Math.min(900, w * 0.45, d * 0.45)
  const [runA, runB] = [d - width, w - width]
  const a = Math.min(risers - 3, Math.max(1, Math.round(((risers - 2) * runA) / (runA + runB))))
  const x = -w / 2 + width / 2
  const y = -d / 2 + width / 2
  const up = flight('y', d / 2, -d / 2 + width, x, width, a, 1, rise, 1)
  const on = flight('x', -w / 2 + width, w / 2, y, width, risers - 2 - a, a + 2, rise, 1)
  return {
    risers, rise, width,
    going: Math.min(up.going, on.going),
    flights: [up, on],
    landings: [{ x, y, w: width, d: width, top: (a + 1) * rise }],
    path: [{ x, y: d / 2 }, { x, y }, { x: w / 2, y }],
  }
}

const TREAD = 30
const SLAB = 110

export function stairParts(kind: StairKind) {
  return (w: number, d: number, h: number): Part[] => {
    const s = stairLayout(kind, w, d, h)
    const box = (slot: Slot, r: Rect, z: number, height: number, slope?: Part['slope']): Part =>
      ({ shape: 'box', slot, x: r.x, y: r.y, z, w: r.w, d: r.d, h: height, slope })
    const parts: Part[] = []
    for (const l of s.landings) parts.push(box('white', l, l.top - SLAB - TREAD, SLAB), box('main', l, l.top - TREAD, TREAD))
    for (const f of s.flights) {
      const slope = { axis: f.axis, rise: (f.toward * s.rise) / f.going }
      for (const r of f.steps) {
        const body = Math.min(r.top - TREAD, s.rise + 20)
        parts.push(box('white', r, r.top - TREAD - body, body), box('main', r, r.top - TREAD, TREAD))
      }
      const [first, last] = [f.steps[0], f.steps.at(-1)!]
      const run = f.going * f.steps.length
      const mid = { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 }
      const top = (first.top + last.top) / 2
      const along = f.axis === 'x'
      const edge = f.rail * (s.width / 2 - 25)
      const at = along ? { x: mid.x, y: mid.y + edge } : { x: mid.x + edge, y: mid.y }
      // Bản thang dốc bên dưới các bậc, rồi tới kính và tay vịn chạy song song với nó.
      if (first.top > s.rise * 1.5 || f.steps.length > 3)
        parts.push(box('white', { ...mid, w: along ? run : s.width, d: along ? s.width : run }, Math.max(10, top - s.rise - SLAB - 40), SLAB, slope))
      parts.push(
        box('glass', { ...at, w: along ? run : 12, d: along ? 12 : run }, top + 60, RAIL - 90, slope),
        box('metal', { ...at, w: along ? run : 45, d: along ? 45 : run }, top + RAIL - 40, 45, slope),
      )
    }
    return parts.filter((p) => p.h > 0)
  }
}

/** Phần sàn tầng trên phải chừa trống để đi lên không đụng đầu. */
export function stairVoid(kind: StairKind, w: number, d: number, h: number): Rect[] {
  const s = stairLayout(kind, w, d, h)
  if (kind === 'u') return [{ x: 0, y: 0, w, d }]
  if (kind === 'l') return stairFootprint(kind, w, d)
  const open = s.flights[0].steps.filter((r) => r.top > HEADROOM_RISE).length * s.going
  return [{ x: w / 2 - open / 2, y: 0, w: open, d }]
}

export function stairFootprint(kind: StairKind, w: number, d: number): Rect[] {
  if (kind !== 'l') return [{ x: 0, y: 0, w, d }]
  const width = Math.min(900, w * 0.45, d * 0.45)
  return [
    { x: -w / 2 + width / 2, y: 0, w: width, d },
    { x: width / 2, y: -d / 2 + width / 2, w: w - width, d: width },
  ]
}
