import { useEffect, useState } from 'react'
import { CATALOG, GROUPS, type CatalogItem } from '../model/catalog'
import { derive } from '../model/plan'
import { planOf, useStore } from '../store'
import { FurnitureTop } from './FurnitureSymbol'

let images: Record<string, string> | null = null
let rendering: Promise<Record<string, string>> | null = null
const renderOnce = () => (rendering ??= import('../view3d/thumbnails').then((m) => m.renderThumbnails()))

/** Hình chụp 3D của từng món; trong lúc chờ (hoặc máy không có WebGL) thì dùng hình nhìn từ trên. */
function useThumbnails() {
  const [ready, setReady] = useState(images)
  useEffect(() => {
    if (images) return
    let alive = true
    renderOnce()
      .then((done) => {
        images = done
        if (alive) setReady(done)
      })
      .catch((e) => console.warn('Không chụp được hình thu nhỏ, dùng hình nhìn từ trên', e))
    return () => {
      alive = false
    }
  }, [])
  return ready
}

const plainText = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase()

export function Library() {
  const group = useStore((s) => s.libraryGroup)
  const [query, setQuery] = useState('')
  const placing = useStore((s) => s.placing?.type)
  const thumbs = useThumbnails()
  const words = plainText(query.trim())
  // Tìm không cần gõ dấu và tìm trên toàn danh mục.
  const items = CATALOG.filter((c) => (words ? plainText(c.name).includes(words) : c.group === group))

  return (
    <section className="library">
      <h2>Nội thất</h2>
      <input
        type="search"
        value={query}
        placeholder="Tìm món đồ"
        aria-label="Tìm món đồ"
        onChange={(e) => setQuery(e.target.value)}
      />
      {!words && (
        <div className="chips" role="group" aria-label="Nhóm nội thất">
          {GROUPS.map((g) => (
            <button key={g.id} aria-pressed={group === g.id} onClick={() => useStore.setState({ libraryGroup: g.id })}>{g.label}</button>
          ))}
        </div>
      )}
      {items.length === 0 && <p>Không có món nào tên “{query.trim()}”. Thử từ ngắn hơn, ví dụ “bàn” hoặc “tủ”.</p>}
      <ul>
        {items.map((c) => (
          <li key={c.type}>
            <Card item={c} image={thumbs?.[c.type]} active={placing === c.type} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function Card({ item, image, active }: { item: CatalogItem; image?: string; active: boolean }) {
  const { type, name, w, d, h, color } = item
  const span = Math.max(w, d) * 1.1
  return (
    <button
      aria-pressed={active}
      title={`${name}: ${w} × ${d} × ${h} mm`}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        // Trả con trỏ lại cho trang để bản vẽ nhận được thao tác kéo sang.
        e.currentTarget.releasePointerCapture?.(e.pointerId)
        useStore.getState().pickUp(type)
      }}
      onClick={(e) => {
        // detail bằng 0 là bấm từ bàn phím: đặt luôn vào phòng rộng nhất, rồi dời bằng phím mũi tên.
        if (e.detail !== 0) return
        const s = useStore.getState()
        const room = derive(planOf(s.project)).rooms.toSorted((a, b) => b.area - a.area)[0]
        s.pickUp(type)
        s.moveGhost(room?.center ?? { x: 0, y: 0 }, { tol: 0, grid: 50 })
        s.placeGhost(false)
      }}
      // Ngón tay đang cuộn danh sách chứ không phải chọn món.
      onPointerCancel={() => useStore.getState().dropGhost()}
    >
      {image ? (
        <img src={image} alt="" draggable={false} />
      ) : (
        <svg viewBox={`${-span / 2} ${-span / 2} ${span} ${span}`} aria-hidden>
          <FurnitureTop type={type} w={w} d={d} h={h} color={color} />
        </svg>
      )}
      <span>{name}</span>
    </button>
  )
}
