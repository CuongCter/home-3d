import { useEffect, useRef, useState } from 'react'
import { NorthNeedle } from '../editor/NorthArrow'
import { CITIES, clockText, DAYS, dayNumber, DEFAULT_SITE, facingName, sunPosition, sunTimes, type DayId } from '../model/sun'
import type { CityId } from '../model/types'
import { useStore } from '../store'

const STEP = 5
/** Cả ngày nắng trôi qua trong khoảng này khi bấm chạy. */
const PLAY_MS = 12_000

/** Xem nắng theo giờ: kéo giờ, chọn ngày, nơi ở và hướng nhà. */
export function SunPanel() {
  const { day, minutes } = useStore((s) => s.sun)
  const site = useStore((s) => s.project.site) ?? DEFAULT_SITE
  const editing = useStore((s) => s.editing)
  const [playing, setPlaying] = useState(false)
  const number = dayNumber(day)
  const { rise, set } = sunTimes(site.city, number)
  const { altitude, azimuth } = sunPosition(site.city, number, minutes)
  const from = Math.floor(rise / 30) * 30
  // Kéo qua lúc mặt trời lặn để xem nhà lên đèn.
  const to = 22 * 60
  const update = (patch: { day?: DayId; minutes?: number }) =>
    useStore.setState((s) => ({ sun: { ...s.sun, ...patch } }))

  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let id = requestAnimationFrame(function tick(now) {
      const next = useStore.getState().sun.minutes + ((now - last) / PLAY_MS) * (to - from)
      last = now
      update({ minutes: Math.min(next, to) })
      if (next >= to) setPlaying(false)
      else id = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(id)
  }, [playing, from, to])

  const sunDirection = { x: Math.sin((azimuth * Math.PI) / 180), y: -Math.cos((azimuth * Math.PI) / 180) }
  return (
    <div className="sun-panel" role="group" aria-label="Nắng theo giờ">
      <div className="sun-time">
        <button
          className="button"
          onClick={() => {
            if (!playing && minutes >= to - 1) update({ minutes: from })
            setPlaying(!playing)
          }}
        >
          {playing ? 'Dừng' : 'Chạy'}
        </button>
        <input
          type="range"
          aria-label="Giờ trong ngày"
          aria-valuetext={clockText(minutes)}
          min={from}
          max={to}
          step={STEP}
          value={Math.min(to, Math.max(from, minutes))}
          onChange={(e) => {
            setPlaying(false)
            update({ minutes: Number(e.target.value) })
          }}
        />
        <output>{clockText(minutes)}</output>
      </div>
      <div className="sun-place">
        <select aria-label="Ngày" value={day} onChange={(e) => update({ day: e.target.value as DayId })}>
          <option value="today">Hôm nay</option>
          {DAYS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select aria-label="Nơi ở" value={site.city} disabled={!editing} title={editing ? undefined : 'Bấm Chỉnh sửa để đổi nơi ở'} onChange={(e) => useStore.getState().setSite({ city: e.target.value as CityId })}>
          {CITIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <NorthDial north={site.north} locked={!editing} />
      </div>
      <p>
        Cạnh dưới bản vẽ nhìn về hướng <strong>{facingName(site.north, { x: 0, y: 1 })}</strong>.{' '}
        {altitude > 0
          ? `Nắng chiếu từ hướng ${facingName(0, sunDirection)}, cao ${Math.round(altitude)}°.`
          : `Mặt trời mọc ${clockText(rise)}, lặn ${clockText(set)}.`}
      </p>
    </div>
  )
}

/** Vòng xoay chỉnh hướng bắc; chỉ ghi vào lịch sử một lần khi thả tay. */
function NorthDial({ north, locked }: { north: number; locked: boolean }) {
  const [turning, setTurning] = useState<number | null>(null)
  const ref = useRef<SVGSVGElement>(null)
  const shown = turning ?? north
  const save = (n: number) => useStore.getState().setSite({ north: ((n % 360) + 360) % 360 })
  const angleAt = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    const raw = (Math.atan2(e.clientX - r.x - r.width / 2, r.y + r.height / 2 - e.clientY) * 180) / Math.PI
    return (Math.round(raw / 5) * 5 + 360) % 360
  }
  return (
    <svg
      ref={ref}
      className="dial"
      aria-disabled={locked}
      viewBox="-32 -32 64 64"
      role="slider"
      tabIndex={0}
      aria-label="Hướng bắc trên bản vẽ"
      aria-valuemin={0}
      aria-valuemax={359}
      aria-valuenow={Math.round(shown)}
      aria-valuetext={`${Math.round(shown)}°, cạnh dưới nhìn về hướng ${facingName(shown, { x: 0, y: 1 })}`}
      onPointerDown={(e) => {
        if (locked) return
        e.currentTarget.setPointerCapture(e.pointerId)
        setTurning(angleAt(e))
      }}
      onPointerMove={(e) => turning !== null && setTurning(angleAt(e))}
      onPointerUp={() => {
        if (turning !== null) save(turning)
        setTurning(null)
      }}
      onPointerCancel={() => setTurning(null)}
      onKeyDown={(e) => {
        const by = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]
        if (!by || locked) return
        e.preventDefault()
        e.stopPropagation()
        save(north + by)
      }}
    >
      <title>{locked ? 'Bấm Chỉnh sửa để đổi hướng nhà' : 'Kéo để xoay hướng bắc'}</title>
      <circle r={30} fill="#fff" stroke="#cfdad7" />
      <NorthNeedle north={shown} />
    </svg>
  )
}
