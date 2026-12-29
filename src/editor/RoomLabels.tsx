import { useMemo } from 'react'
import { formatArea, formatMm } from '../model/format'
import { derive } from '../model/plan'
import { roomContains } from '../model/rooms'
import type { Plan, Vec } from '../model/types'
import type { View } from '../store'
import { toScreen } from './Dimensions'
import { floorOf, FLOORS } from './floors'
import { labelSpot } from './labelSpot'

/** Tên và diện tích từng phòng, đặt ở chỗ ít đè lên đồ đạc nhất. */
export function RoomLabels({ plan, view, plain, holes }: { plan: Plan; view: View; plain?: boolean; holes?: Vec[][] }) {
  const { rooms } = derive(plan)
  const labels = useMemo(
    () =>
      rooms.flatMap((room) => {
        const width = Math.sqrt(room.area) * view.k
        if (width < 46) return []
        const xs = room.outline.map((p) => p.x * view.k)
        const ys = room.outline.map((p) => p.y * view.k)
        const text = room.label.name.length * 7.5
        // Phòng hẹp và dài như hành lang thì viết dọc; không đủ chỗ cả hai chiều thì chờ phóng to.
        const fits = text * 0.92 <= Math.max(...xs) - Math.min(...xs)
        const upright = !fits && text <= Math.max(...ys) - Math.min(...ys)
        if (!fits && !upright) return []
        const items = plan.furniture.filter((f) => roomContains(room, f))
        const showSize = width >= 130 && !!room.size && !items.length && !upright
        const lines = width < 90 ? 1 : showSize ? 3 : 2
        const [w, h] = [text / view.k, (lines * 15) / view.k]
        const spot = upright ? labelSpot(room, items, h, w, holes) : labelSpot(room, items, w, h, holes)
        return [{ room, spot, width, showSize, upright }]
      }),
    [rooms, plan.furniture, view.k, holes],
  )
  return labels.map(({ room: r, spot, width, showSize, upright }) => {
    const c = toScreen(spot, view)
    const halo = { stroke: plain ? '#fff' : FLOORS[floorOf(r.label)].base }
    return (
      <g key={r.label.id} className="room-label" transform={`translate(${c.x} ${c.y})${upright ? ' rotate(-90)' : ''}`}>
        <text className="name" y={width < 90 ? 4 : -4} style={halo}>{r.label.name}</text>
        {width >= 90 && <text y={13} style={halo}>{formatArea(r.area)}</text>}
        {showSize && r.size && <text y={29} style={halo}>{`${formatMm(r.size[0])} × ${formatMm(r.size[1])}`}</text>}
      </g>
    )
  })
}
