import { useId } from 'react'
import { NorthNeedle } from '../editor/NorthArrow'
import { stairVoids } from '../model/furniture'
import { OuterDimensions } from '../editor/Dimensions'
import { FloorPatterns, floorOf } from '../editor/floors'
import { PlanShapes } from '../editor/PlanShapes'
import { RoomLabels } from '../editor/RoomLabels'
import { catalogItem } from '../model/catalog'
import { formatArea } from '../model/format'
import { derive } from '../model/plan'
import type { Plan } from '../model/types'
import { PX, TITLE_HEIGHT, type SheetLayout } from './layout'

/**
 * Toàn bộ kiểu dáng nằm trong tệp SVG, vì ảnh PNG được vẽ tách khỏi trang web nên
 * không đọc được styles.css. Nét trong mặt bằng tính theo px giấy rồi đổi ra mm thật.
 */
const sheetStyle = (k: number) => {
  const line = (px: number) => `stroke-width:${(px / k).toFixed(2)}px;vector-effect:none`
  return `
.sheet{--ink:#20303a;font-family:'Archivo Variable',system-ui,sans-serif;fill:#20303a}
.sheet text{font-variant-numeric:tabular-nums}
.sheet .room{stroke:none}
.sheet .wall{fill:#20303a;stroke:#20303a;${line(0.6)}}
.sheet .opening{fill:none}
.sheet .opening .gap{fill:#fff}
.sheet .opening path{stroke:#20303a;${line(0.9)}}
.sheet .opening .leaf{${line(1.8)}}
.sheet .opening .swing{${line(0.7)};opacity:.65}
.sheet .opening .glass{stroke:#2f7fa8;${line(1.1)}}
.sheet .opening .threshold{stroke-dasharray:${5 / k} ${4 / k}}
.sheet .furniture{stroke:#20303a;stroke-opacity:.6}
.sheet .furniture *{${line(0.5)}}
.sheet .furniture .bounds{fill:none;stroke:none}
.sheet .furniture.hanging{opacity:.55}
.sheet .furniture.hanging .bounds{stroke:#20303a;${line(0.9)};stroke-dasharray:${4 / k} ${3 / k}}
.sheet .stair-arrow *{fill:none;stroke:#20303a;stroke-opacity:1;${line(1)}}
.sheet .stair-arrow circle{fill:#20303a}
.sheet .voids .furniture{opacity:.35}
.sheet .void{fill:none;stroke:#20303a;${line(1)};stroke-dasharray:${5 / k} ${4 / k}}
.sheet .overlay text{text-anchor:middle;font-size:11px}
.sheet .room-label text{paint-order:stroke;stroke-width:4px;stroke-linejoin:round}
.sheet .room-label .name{font-size:12.5px;font-weight:650}
.sheet .dim path{stroke:#5d6f78;stroke-width:.8px;fill:none}
.sheet .dim text{font-size:11px;fill:#44555e;stroke:none}
.sheet .title{font-size:21px;font-weight:700;font-stretch:108%}
.sheet .meta{font-size:12px;fill:#44555e}
.sheet .value{font-size:15px;font-weight:650}
.sheet .frame{fill:none;stroke:#20303a;stroke-width:1.2px}
.sheet .bar{stroke:#20303a;stroke-width:.8px}`
}

const today = new Intl.DateTimeFormat('vi-VN')

/** Một tờ giấy hoàn chỉnh: mặt bằng đúng tỉ lệ, kích thước, khung tên và thước tỉ lệ. */
export function PlanSheet({ plan, below, north, several, name, layout, furniture, patterns }: {
  plan: Plan
  below?: Plan
  north?: number
  /** Nhà có nhiều tầng thì ghi rõ tờ này là tầng nào. */
  several?: boolean
  name: string
  layout: SheetLayout
  furniture: boolean
  patterns: boolean
}) {
  const { w, h, margin, scale, view } = layout
  // Bản xem trước và bản in cùng có mặt trên trang, nên mỗi bản cần bộ hoa văn riêng.
  const prefix = `sheet${useId().replace(/\W/g, '')}`
  const [W, H, m] = [w * PX, h * PX, margin * PX]
  const top = H - m - TITLE_HEIGHT * PX
  const shown = furniture ? plan : { ...plan, furniture: plan.furniture.filter((f) => catalogItem(f.type).stairs) }
  const area = derive(plan).rooms.reduce((s, r) => s + r.area, 0)

  // Thước dài một số mét chẵn, khoảng 30 tới 50 mm trên giấy.
  const meters = [0.5, 1, 2, 5, 10, 20, 50].find((n) => (n * 1000) / scale >= 25) ?? 50
  const bar = meters * 1000 * view.k
  const cell = (x: number, label: string, value: string) => (
    <>
      <text className="meta" x={x} y={top + 27}>{label}</text>
      <text className="value" x={x} y={top + 50}>{value}</text>
    </>
  )
  // Xếp khung tên từ phải sang trái, phần còn lại dành cho tên bản vẽ.
  const barAt = W - m - 16 - bar
  const dateAt = barAt - 100
  const scaleAt = dateAt - 72
  const areaAt = scaleAt - 122
  const titleSize = Math.min(21, Math.max(9, (areaAt - m - 32) / (name.length * 0.58)))
  return (
    <svg
      className="sheet"
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${W} ${H}`}
      width={`${w}mm`}
      height={`${h}mm`}
      role="img"
      aria-label={`Mặt bằng ${several ? `${plan.name}, ` : ''}${name}, tỉ lệ 1:${scale}`}
    >
      <style>{sheetStyle(view.k)}</style>
      <FloorPatterns prefix={prefix} opacity={patterns ? 0.7 : 0} />
      <rect width={W} height={H} fill="#fff" />
      <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
        <PlanShapes plan={shown} below={below} fill={(l) => (patterns ? `url(#${prefix}-${floorOf(l)})` : '#fff')} />
      </g>
      <g className="overlay">
        <OuterDimensions plan={plan} view={view} />
        <RoomLabels plan={shown} view={view} plain={!patterns} holes={stairVoids(below)} />
      </g>

      {north !== undefined && (
        <g transform={`translate(${W - m - 34} ${m + 40})`}>
          <NorthNeedle north={north} />
        </g>
      )}
      <rect className="frame" x={m} y={m} width={W - 2 * m} height={H - 2 * m} />
      <path className="frame" d={`M${m} ${top}H${W - m}`} />
      <text className="title" style={{ fontSize: titleSize }} x={m + 16} y={top + 31}>{name}</text>
      <text className="meta" x={m + 16} y={top + 52}>{several ? `Mặt bằng ${plan.name.toLowerCase()}` : 'Mặt bằng'}</text>
      {cell(areaAt, 'Tổng thông thủy', formatArea(area))}
      {cell(scaleAt, 'Tỉ lệ', `1:${scale}`)}
      {cell(dateAt, 'Ngày', today.format(new Date()))}
      <g transform={`translate(${barAt} ${top + 38})`}>
        <rect className="bar" width={bar / 2} height={6} fill="#20303a" />
        <rect className="bar" x={bar / 2} width={bar / 2} height={6} fill="#fff" />
        <text className="meta" x={bar} y={-7} textAnchor="end">{`${String(meters).replace('.', ',')} m`}</text>
        <text className="meta" y={-7}>0</text>
      </g>
    </svg>
  )
}
