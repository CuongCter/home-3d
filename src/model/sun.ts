import type { CityId, Site, Vec } from './types'

export const CITIES: { id: CityId; name: string; lat: number; lon: number }[] = [
  { id: 'hanoi', name: 'Hà Nội', lat: 21.03, lon: 105.85 },
  { id: 'haiphong', name: 'Hải Phòng', lat: 20.86, lon: 106.68 },
  { id: 'vinh', name: 'Vinh', lat: 18.68, lon: 105.68 },
  { id: 'danang', name: 'Đà Nẵng', lat: 16.05, lon: 108.21 },
  { id: 'nhatrang', name: 'Nha Trang', lat: 12.24, lon: 109.19 },
  { id: 'dalat', name: 'Đà Lạt', lat: 11.94, lon: 108.44 },
  { id: 'hcm', name: 'TP. Hồ Chí Minh', lat: 10.78, lon: 106.7 },
  { id: 'cantho', name: 'Cần Thơ', lat: 10.04, lon: 105.75 },
]
export const DEFAULT_SITE: Site = { north: 0, city: 'hanoi' }

/** Những ngày đáng xem: nắng cao nhất, thấp nhất và hai lần giữa mùa. */
export const DAYS = [
  { id: 'jun', name: 'Hạ chí, 21/6', day: 172 },
  { id: 'sep', name: 'Thu phân, 23/9', day: 266 },
  { id: 'dec', name: 'Đông chí, 22/12', day: 356 },
  { id: 'mar', name: 'Xuân phân, 20/3', day: 79 },
] as const
export type DayId = (typeof DAYS)[number]['id'] | 'today'

export const dayOfYear = (date: Date) =>
  Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 1)) / 86_400_000) + 1
export const dayNumber = (id: DayId) => DAYS.find((d) => d.id === id)?.day ?? dayOfYear(new Date())

const RAD = Math.PI / 180
const TIME_ZONE = 7

export interface SunPosition {
  /** Độ cao trên đường chân trời, độ. */
  altitude: number
  /** Hướng của mặt trời, độ theo chiều kim đồng hồ từ hướng bắc. */
  azimuth: number
}

function solar(day: number, minutes: number) {
  const g = ((2 * Math.PI) / 365) * (day - 1 + (minutes / 60 - TIME_ZONE - 12) / 24)
  return {
    /** Phương trình thời gian, phút. */
    shift: 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g)),
    decl:
      0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) -
      0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g),
  }
}

const cityOf = (id: CityId) => CITIES.find((c) => c.id === id) ?? CITIES[0]

/** Vị trí mặt trời theo công thức của NOAA; `minutes` là số phút từ 0 giờ, giờ Việt Nam. */
export function sunPosition(cityId: CityId, day: number, minutes: number): SunPosition {
  const { lat, lon } = cityOf(cityId)
  const { shift, decl } = solar(day, minutes)
  const hour = ((minutes + shift + 4 * lon - 60 * TIME_ZONE) / 4 - 180) * RAD
  const phi = lat * RAD
  const altitude = Math.asin(Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(hour)) / RAD
  const azimuth = Math.atan2(Math.sin(hour), Math.cos(hour) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) / RAD + 180
  return { altitude, azimuth: (azimuth + 360) % 360 }
}

/** Giờ mọc và lặn, phút từ 0 giờ. */
export function sunTimes(cityId: CityId, day: number): { rise: number; set: number } {
  const { lat, lon } = cityOf(cityId)
  const { shift, decl } = solar(day, 12 * 60)
  const phi = lat * RAD
  // 90,833° đã tính khúc xạ khí quyển và bán kính mặt trời.
  const half = Math.acos(Math.cos(90.833 * RAD) / (Math.cos(phi) * Math.cos(decl)) - Math.tan(phi) * Math.tan(decl)) / RAD
  const noon = 720 - 4 * lon - shift + 60 * TIME_ZONE
  return { rise: noon - 4 * half, set: noon + 4 * half }
}

/** Hướng trên mặt bằng (y xuống dưới) của một phương vị, khi bắc lệch `north` độ. */
export const planDirection = (north: number, azimuth: number): Vec => {
  const t = (north + azimuth) * RAD
  return { x: Math.sin(t), y: -Math.cos(t) }
}

const COMPASS = ['Bắc', 'Đông Bắc', 'Đông', 'Đông Nam', 'Nam', 'Tây Nam', 'Tây', 'Tây Bắc']

/** Tên hướng mà một vectơ trên mặt bằng nhìn tới. */
export function facingName(north: number, v: Vec): string {
  const azimuth = Math.atan2(v.x, -v.y) / RAD - north
  return COMPASS[((Math.round(azimuth / 45) % 8) + 8) % 8]
}

export const clockText = (minutes: number) => {
  const m = Math.round(minutes)
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}
