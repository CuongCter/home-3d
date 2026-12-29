import { Color } from 'three'

export interface SkyLook {
  top: string
  bottom: string
  sun: string
  sunPower: number
  ambient: number
  fill: number
}

/** Bầu trời khi không xem nắng: sáng đều, dễ nhìn. */
export const DAYLIGHT: SkyLook = { top: '#dfe9ec', bottom: '#edf2f1', sun: '#fff3dd', sunPower: 1.5, ambient: 2, fill: 0.55 }

/** Theo độ cao mặt trời: đêm, chạng vạng, nắng xiên, rồi nắng đứng bóng. */
const STOPS: [number, SkyLook][] = [
  [-10, { top: '#2b3a4d', bottom: '#4a5866', sun: '#ffb070', sunPower: 0, ambient: 0.75, fill: 0.2 }],
  [-1, { top: '#7d8ea6', bottom: '#e2b594', sun: '#ff9a55', sunPower: 0, ambient: 1.15, fill: 0.25 }],
  [6, { top: '#b4cbd9', bottom: '#f6dcb8', sun: '#ffb873', sunPower: 1.9, ambient: 1.35, fill: 0.3 }],
  [25, { top: '#cfe1ea', bottom: '#eef2ee', sun: '#ffe6bf', sunPower: 2.5, ambient: 1.55, fill: 0.35 }],
  [90, { top: '#d3e5ee', bottom: '#eff4f3', sun: '#fff6e6', sunPower: 2.7, ambient: 1.6, fill: 0.35 }],
]

export function skyAt(altitude: number): SkyLook {
  const i = STOPS.findIndex(([a]) => a >= altitude)
  if (i === 0) return STOPS[0][1]
  if (i < 0) return STOPS.at(-1)![1]
  const [[a0, from], [a1, to]] = [STOPS[i - 1], STOPS[i]]
  const t = (altitude - a0) / (a1 - a0)
  const mix = (p: string, q: string) => `#${new Color(p).lerp(new Color(q), t).getHexString()}`
  const between = (p: number, q: number) => p + (q - p) * t
  return {
    top: mix(from.top, to.top),
    bottom: mix(from.bottom, to.bottom),
    sun: mix(from.sun, to.sun),
    sunPower: between(from.sunPower, to.sunPower),
    ambient: between(from.ambient, to.ambient),
    fill: between(from.fill, to.fill),
  }
}
