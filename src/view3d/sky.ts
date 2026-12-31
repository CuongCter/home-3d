import { Color, MathUtils } from 'three'

export interface SkyLook {
  /** Đỉnh trời và chân trời. */
  top: string
  bottom: string
  sun: string
  sunPower: number
  /** Độ mạnh của ánh sáng tản từ bầu trời. */
  ambient: number
  /** 0 là ban ngày, 1 là đêm: đèn sáng dần và sao hiện ra. */
  night: number
}

/** Bầu trời khi không xem nắng: buổi sáng quang mây, sáng đều, dễ nhìn. */
export const DAYLIGHT: SkyLook = { top: '#4583c2', bottom: '#d6e6ee', sun: '#fff0d8', sunPower: 3.1, ambient: 1.55, night: 0 }

/** Theo độ cao mặt trời: đêm, chạng vạng, nắng xiên, rồi nắng đứng bóng. */
const STOPS: [number, SkyLook][] = [
  [-10, { top: '#0c1628', bottom: '#2a3b55', sun: '#ffb070', sunPower: 0, ambient: 5.5, night: 1 }],
  [-1, { top: '#47638c', bottom: '#dfae90', sun: '#ff8a45', sunPower: 0, ambient: 1.9, night: 0.75 }],
  [6, { top: '#5a8dc2', bottom: '#f7d4a4', sun: '#ffa65c', sunPower: 2.6, ambient: 1.35, night: 0.15 }],
  [25, { top: '#4481c2', bottom: '#d8e6ec', sun: '#ffe2b8', sunPower: 3.3, ambient: 1.45, night: 0 }],
  [90, { top: '#3576bf', bottom: '#d2e4ef', sun: '#fff4e2', sunPower: 3.6, ambient: 1.45, night: 0 }],
]

export function skyAt(altitude: number): SkyLook {
  const i = STOPS.findIndex(([a]) => a >= altitude)
  if (i === 0) return STOPS[0][1]
  if (i < 0) return STOPS.at(-1)![1]
  const [[a0, from], [a1, to]] = [STOPS[i - 1], STOPS[i]]
  const t = (altitude - a0) / (a1 - a0)
  const mix = (p: string, q: string) => `#${new Color(p).lerp(new Color(q), t).getHexString()}`
  return {
    top: mix(from.top, to.top),
    bottom: mix(from.bottom, to.bottom),
    sun: mix(from.sun, to.sun),
    sunPower: MathUtils.lerp(from.sunPower, to.sunPower, t),
    ambient: MathUtils.lerp(from.ambient, to.ambient, t),
    night: MathUtils.lerp(from.night, to.night, t),
  }
}
