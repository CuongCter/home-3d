import type { FloorId, RoomKind, RoomLabel } from '../model/types'

export const ROOM_KINDS: Record<RoomKind, { label: string; floor: FloorId }> = {
  living: { label: 'Phòng khách', floor: 'star' },
  bedroom: { label: 'Phòng ngủ', floor: 'planks' },
  kitchen: { label: 'Bếp, ăn', floor: 'rings' },
  bath: { label: 'Vệ sinh', floor: 'checks' },
  balcony: { label: 'Ban công, sân', floor: 'terracotta' },
  hall: { label: 'Hành lang, cầu thang', floor: 'bevel' },
  other: { label: 'Khác', floor: 'plain' },
}
export const KIND_IDS = Object.keys(ROOM_KINDS) as RoomKind[]
export const floorOf = (label: RoomLabel): FloorId => label.floor ?? ROOM_KINDS[label.kind].floor

const petal = (angle: number) => (
  <path key={angle} d="M200 200C160 150 165 90 200 50C235 90 240 150 200 200Z" transform={`rotate(${angle} 200 200)`} />
)
const corners = (r: number) => (
  <>
    {[[0, 0], [400, 0], [0, 400], [400, 400]].map(([x, y]) => (
      <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />
    ))}
  </>
)
const planks = (c: string) => (
  <path d="M0 0H900M0 150H900M0 300H900M200 0V150M500 150V300M800 300V450" stroke={c} strokeWidth={9} fill="none" />
)

interface Floor {
  label: string
  base: string
  line: string
  /** Kích thước một ô lặp lại, mm. */
  w: number
  h: number
  art: (line: string) => React.ReactNode
}

/**
 * Sàn vẽ đúng tỉ lệ thật (mm), để nhìn mặt bằng là cảm được phòng to nhỏ ra sao:
 * gạch bông 200, gạch tàu 300, ván gỗ 150 × 900...
 */
export const FLOORS: Record<FloorId, Floor> = {
  star: {
    label: 'Gạch bông hoa', base: '#dfece7', line: '#8dbbac', w: 400, h: 400,
    art: (c) => (
      <>
        <g fill={c} opacity={0.55}>{[0, 45, 90, 135, 180, 225, 270, 315].map(petal)}</g>
        <g fill="none" stroke={c} strokeWidth={14}>{corners(110)}</g>
        <g fill={c}>{corners(45)}</g>
      </>
    ),
  },
  rings: {
    label: 'Gạch bông tròn', base: '#f7e7b8', line: '#d9b765', w: 400, h: 400,
    art: (c) => (
      <>
        <g fill="none" stroke={c} strokeWidth={26}>{corners(200)}</g>
        <path d="M200 140L260 200L200 260L140 200Z" fill={c} opacity={0.7} />
      </>
    ),
  },
  checks: {
    label: 'Gạch ca rô', base: '#dde8f2', line: '#98b7d1', w: 200, h: 200,
    art: (c) => <path d="M0 0H100V100H0ZM100 100H200V200H100Z" fill={c} opacity={0.5} />,
  },
  terracotta: {
    label: 'Gạch tàu', base: '#e9b9a4', line: '#c58a70', w: 300, h: 300,
    art: (c) => <path d="M0 0H300M0 0V300" stroke={c} strokeWidth={16} fill="none" />,
  },
  bevel: {
    label: 'Gạch vát góc', base: '#e6e6ec', line: '#b7b8c9', w: 600, h: 600,
    art: (c) => <path d="M0 0H600M0 0V600M0 80L80 0M520 0L600 80M0 520L80 600M600 520L520 600" stroke={c} strokeWidth={10} fill="none" />,
  },
  plain: {
    label: 'Gạch trơn 600', base: '#ecefee', line: '#c3ccca', w: 600, h: 600,
    art: (c) => <path d="M0 0H600M0 0V600" stroke={c} strokeWidth={8} fill="none" />,
  },
  planks: { label: 'Gỗ sáng', base: '#f1e6cf', line: '#d3bb8b', w: 900, h: 450, art: planks },
  walnut: { label: 'Gỗ sẫm', base: '#b98f68', line: '#8d6543', w: 900, h: 450, art: planks },
  herringbone: {
    label: 'Gỗ xương cá', base: '#e3c79b', line: '#b9935c', w: 200, h: 200,
    art: (c) => <path d="M0 100L100 0L200 100M0 200L100 100L200 200M100 0V200M0 0V200M200 0V200" stroke={c} strokeWidth={7} fill="none" />,
  },
  cement: {
    label: 'Xi măng', base: '#cfd2d1', line: '#b3b8b7', w: 1200, h: 1200,
    art: (c) => <path d="M0 0H1200M0 0V1200" stroke={c} strokeWidth={8} fill="none" />,
  },
}
export const FLOOR_IDS = Object.keys(FLOORS) as FloorId[]

/** `opacity` giảm dần khi thu nhỏ để hoa văn không bị nhiễu hạt. */
export function FloorPatterns({ prefix, opacity, scale = 1 }: { prefix: string; opacity: number; scale?: number }) {
  return (
    <defs>
      {FLOOR_IDS.map((id) => {
        const { w, h, base, line, art } = FLOORS[id]
        return (
          <pattern
            key={id}
            id={`${prefix}-${id}`}
            width={w}
            height={h}
            patternUnits="userSpaceOnUse"
            patternTransform={scale === 1 ? undefined : `scale(${scale})`}
          >
            <rect width={w} height={h} fill={base} />
            {opacity > 0 && <g opacity={opacity}>{art(line)}</g>}
          </pattern>
        )
      })}
    </defs>
  )
}

export function FloorSwatch({ id }: { id: FloorId }) {
  return (
    <svg className="swatch" viewBox="0 0 30 30" aria-hidden>
      <rect width="30" height="30" fill={`url(#swatch-${id})`} />
    </svg>
  )
}
