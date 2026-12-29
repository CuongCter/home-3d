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
  tatami: {
    // Chiếu 900 × 1800 xếp so le, viền vải sẫm ở hai cạnh dài.
    label: 'Chiếu tatami', base: '#d9d9a8', line: '#5f6b46', w: 1800, h: 2700,
    art: (c) => (
      <>
        <path d="M0 0H1800M0 900H1800M0 1800H1800M900 0V0M900 900V2700" stroke="#a9a873" strokeWidth={10} fill="none" />
        <path d="M0 25H1800M0 875H1800M25 900V2700M875 900V2700M925 900V2700M1775 900V2700" stroke={c} strokeWidth={50} fill="none" />
      </>
    ),
  },
  marble: {
    label: 'Đá cẩm thạch', base: '#f3f1ec', line: '#bdb7ab', w: 1600, h: 1600,
    art: (c) => (
      <g stroke={c} fill="none">
        <path d="M0 0H1600M0 800H1600M0 0V1600M800 0V1600" strokeWidth={6} />
        <path d="M60 180C220 260 300 120 470 260S690 520 780 480M880 90C1010 240 1220 160 1330 340S1500 620 1570 700M120 1500C260 1330 330 1390 460 1180S650 960 760 900M860 1420C1010 1370 1080 1180 1250 1160S1490 980 1580 920" strokeWidth={9} opacity={0.6} />
      </g>
    ),
  },
  stone: {
    label: 'Đá lát sân', base: '#d5d0c4', line: '#a59e8e', w: 1200, h: 1200,
    art: (c) => <path d="M0 0H1200M0 400H1200M0 800H1200M400 0V400M1000 0V400M200 400V800M800 400V800M600 800V1200M0 800V1200" stroke={c} strokeWidth={18} fill="none" />,
  },
  grass: {
    label: 'Thảm cỏ', base: '#a9c48a', line: '#7ea35f', w: 900, h: 900,
    art: (c) => (
      <path
        d="M80 140l20-70l20 70M420 90l18-60l22 60M700 210l20-70l20 70M250 330l20-70l20 70M560 420l20-70l20 70M100 560l20-70l20 70M790 560l20-70l20 70M360 640l20-70l20 70M620 750l20-70l20 70M180 850l20-70l20 70M830 860l16-60l20 60"
        stroke={c} strokeWidth={13} fill="none" strokeLinecap="round"
      />
    ),
  },
  gravel: {
    // Sỏi trắng cào vân sóng như vườn thiền.
    label: 'Sỏi vườn', base: '#e6e2d6', line: '#c2bcab', w: 800, h: 400,
    art: (c) => (
      <path
        d="M0 50C200 -10 200 110 400 50S600 -10 800 50M0 150C200 90 200 210 400 150S600 90 800 150M0 250C200 190 200 310 400 250S600 190 800 250M0 350C200 290 200 410 400 350S600 290 800 350"
        stroke={c} strokeWidth={14} fill="none"
      />
    ),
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
