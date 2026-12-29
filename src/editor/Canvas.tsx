import { useEffect, useMemo, useRef, useState } from 'react'
import { saveProjectFile } from '../export/files'
import { formatLength, formatMm, parseLength } from '../model/format'
import { axes, furnitureIssues, normalizeAngle, snapFurniture, stairVoids, updateFurniture } from '../model/furniture'
import { addOpening, addWall, clampOffset, derive, movePoints, openingIssue, rigidPoints, updateOpening } from '../model/plan'
import { snapPoint, snapShift, type Snap } from '../model/snap'
import { newId, type Id, type Furniture, type Opening, type Plan, type Vec } from '../model/types'
import { add, clamp, cross, dist, dot, left, lerp, mul, roundTo, sub, unit } from '../model/vec'
import type { WallShape } from '../model/walls'
import { isEmptyProject } from '../model/storeys'
import { planOf, usePlan, usePlanBelow, useStore, type Selection, type View } from '../store'
import { DimLine, OuterDimensions, toScreen } from './Dimensions'
import { floorOf, FloorPatterns } from './floors'
import { FurnitureSymbol, StairVoids } from './FurnitureSymbol'
import { furnitureAt, hitTest } from './hitTest'
import { OpeningSymbol } from './OpeningSymbol'
import { ringPath } from './PlanShapes'
import { RoomLabels } from './RoomLabels'
import { NorthArrow } from './NorthArrow'
import { WalkerMark } from './WalkerMark'

type Drag =
  | { kind: 'pan'; at: Vec; view: Vec; moved: boolean; clear: boolean }
  | { kind: 'item'; at: Vec; start: Vec; plan: Plan; item: NonNullable<Selection>; moved: boolean }
  | { kind: 'draw'; at: Vec }
  | { kind: 'turn'; plan: Plan; item: Furniture }
  | { kind: 'placed' }

const gridFor = (k: number) => (k > 0.35 ? 10 : k > 0.05 ? 50 : 100)
/** Núm xoay nằm trước mặt món đồ, cách mép một khoảng cố định trên màn hình. */
const turnHandle = (f: Furniture, view: View): Vec => {
  const { front } = axes(f.angle)
  return add(toScreen(add(f, mul(front, f.d / 2)), view), mul(front, 22))
}
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && !!t.closest('input:not([type=radio]), select, textarea')

export function Canvas() {
  const plan = usePlan()
  const below = usePlanBelow()
  const holes = stairVoids(below)
  const north = useStore((s) => s.project.site?.north)
  const editing = useStore((s) => s.editing)
  const tool = useStore((s) => s.tool)
  const view = useStore((s) => s.view)
  const viewport = useStore((s) => s.viewport)
  const selection = useStore((s) => s.selection)
  const chain = useStore((s) => s.chain)
  const wallProps = useStore((s) => s.wall)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)

  const [hover, setHover] = useState<Selection>(null)
  const placing = useStore((s) => s.placing)
  const furnitureGhost = useStore((s) => s.ghost)
  const arranging = tool === 'select' || tool === 'furnish'
  const chosen = selection?.type === 'furniture' ? plan.furniture.find((f) => f.id === selection.id) : undefined

  const [snap, setSnap] = useState<Snap | null>(null)
  const [ghost, setGhost] = useState<Opening | null>(null)
  const [typed, setTyped] = useState('')
  const [space, setSpace] = useState(false)
  const [panning, setPanning] = useState(false)
  /** Vừa bấm vào một món khi đang chỉ xem: nhắc cách bật chỉnh sửa. */
  const [touched, setTouched] = useState(false)

  const { shapes, rooms } = derive(plan)
  const from = chain.at(-1)

  /* ---------- Khung nhìn ---------- */

  useEffect(() => {
    const el = svg.current!
    let fitted = { w: 0, h: 0 }
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      useStore.setState({ viewport: { w: width, h: height } })
      // Căn lại khi mới mở hoặc khi khung đổi cỡ nhiều, như lúc chuyển chế độ xem.
      const changed = (now: number, before: number) => Math.abs(now - before) > before * 0.2
      if (width > 0 && (changed(width, fitted.w) || changed(height, fitted.h))) {
        fitted = { w: width, h: height }
        useStore.getState().fit()
      }
    })
    observer.observe(el)
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const box = el.getBoundingClientRect()
      const speed = e.deltaMode === 1 ? 0.05 : e.ctrlKey ? 0.01 : 0.0015
      const factor = Math.exp(-clamp(e.deltaY * speed, -0.5, 0.5))
      useStore.getState().zoomBy(factor, { x: e.clientX - box.left, y: e.clientY - box.top })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      observer.disconnect()
      el.removeEventListener('wheel', onWheel)
    }
  }, [])

  useEffect(() => {
    setTyped('')
    if (!chain.length) setSnap((s) => (tool === 'wall' ? s : null))
  }, [chain, tool])
  useEffect(() => {
    setGhost(null)
    setHover(null)
    setTouched(false)
  }, [tool, editing])
  useEffect(() => {
    if (!touched) return
    const timer = setTimeout(() => setTouched(false), 5000)
    return () => clearTimeout(timer)
  }, [touched])

  /* ---------- Thao tác vẽ ---------- */

  function placeWall(to: Vec, stop: boolean) {
    const s = useStore.getState()
    const start = s.chain.at(-1)
    if (!start || dist(start, to) < 50) return
    s.commit(addWall(planOf(s.project), start, to, s.wall))
    useStore.setState({ chain: stop ? [] : [...s.chain, to] })
  }

  function placeTyped() {
    const mm = parseLength(typed)
    if (!mm || !from || !snap) return
    const dir = unit(sub(snap.p, from))
    if (dir.x === 0 && dir.y === 0) return
    const to = add(from, mul(dir, mm))
    const p = { x: Math.round(to.x), y: Math.round(to.y) }
    // Gõ số mà chạm đúng góc hoặc tường sẵn có thì cũng kết thúc chuỗi như khi bấm chuột.
    const touches =
      Object.values(plan.points).some((q) => dist(p, q) <= 5) ||
      plan.walls.some((w) => {
        const s = shapes.get(w.id)!
        const t = dot(sub(p, s.a), s.dir)
        return t >= 0 && t <= s.length && Math.abs(cross(s.dir, sub(p, s.a))) <= 3
      })
    placeWall(p, touches)
  }

  /** Cửa sẽ đặt nếu bấm tại `p`, hoặc null khi con trỏ không gần tường nào. */
  function openingAt(p: Vec, kind: 'door' | 'window'): Opening | null {
    let best: { shape: WallShape; d: number; t: number } | null = null
    for (const shape of shapes.values()) {
      const v = sub(p, shape.a)
      const t = dot(v, shape.dir)
      const d = Math.abs(cross(shape.dir, v))
      if (t < 0 || t > shape.length || d > shape.wall.thickness / 2 + 24 / view.k) continue
      if (!best || d < best.d) best = { shape, d, t }
    }
    if (!best) return null
    const { shape, t } = best
    const s = useStore.getState()
    const size = kind === 'door' ? { ...s.door, sill: 0 } : { ...s.window, style: 'sliding' as const }
    const offset = snapOffset(shape, t, size.width)
    return {
      id: 'ghost',
      wallId: shape.wall.id,
      kind,
      ...size,
      offset,
      hinge: offset <= (shape.clear[0] + shape.clear[1]) / 2 ? 'a' : 'b',
      side: cross(shape.dir, sub(p, shape.a)) >= 0 ? 1 : -1,
    }
  }

  /** Bắt vào giữa mảng tường, nếu không thì giữ khoảng hở tới góc là số chẵn. */
  function snapOffset(shape: WallShape, t: number, width: number) {
    const [lo, hi] = shape.clear
    const middle = (lo + hi) / 2
    if (Math.abs(t - middle) * view.k < 8) return clampOffset(shape, middle, width)
    const gap = roundTo(t - width / 2 - lo, gridFor(view.k))
    return clampOffset(shape, lo + gap + width / 2, width)
  }

  /* ---------- Chuột ---------- */

  const locate = (e: React.PointerEvent): { screen: Vec; world: Vec } => {
    const box = svg.current!.getBoundingClientRect()
    const screen = { x: e.clientX - box.left, y: e.clientY - box.top }
    return { screen, world: { x: (screen.x - view.x) / view.k, y: (screen.y - view.y) / view.k } }
  }
  const snapOptions = (e: { altKey: boolean; shiftKey: boolean }) => ({
    tol: 12 / view.k,
    grid: gridFor(view.k),
    off: e.altKey,
    ortho: e.shiftKey,
    below: below && Object.values(below.points),
  })

  /** Khi đang bày nội thất thì chỉ chọn đồ đạc, để thư viện luôn nằm sẵn bên cạnh. */
  const pickAt = (target: Plan, p: Vec): Selection => {
    if (tool !== 'furnish') return hitTest(target, p, view.k)
    const id = furnitureAt(target, p)
    return id ? { type: 'furniture', id } : null
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.button === 2) {
      useStore.setState({ chain: [] })
      return
    }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    svg.current!.setPointerCapture(e.pointerId)
    const { screen, world } = locate(e)
    if (e.button === 1 || space) {
      drag.current = { kind: 'pan', at: screen, view, moved: false, clear: false }
      setPanning(true)
      return
    }
    if (!editing) {
      // Chỉ xem thì bấm vào đâu cũng là kéo bản vẽ.
      drag.current = { kind: 'pan', at: screen, view, moved: false, clear: true }
      return
    }
    // Đọc lại từ store vì ô nhập vừa mất tiêu điểm có thể đã ghi thay đổi.
    const s = useStore.getState()
    const current = planOf(s.project)

    if (placing) {
      s.moveGhost(world, snapOptions(e))
      s.placeGhost(e.shiftKey)
      drag.current = { kind: 'placed' }
      return
    }
    if (chosen && dist(screen, turnHandle(chosen, view)) < 11) {
      s.beginDrag()
      drag.current = { kind: 'turn', plan: current, item: chosen }
      return
    }

    if (tool === 'wall') {
      const hit = snapPoint(current, world, { ...snapOptions(e), from })
      setSnap(hit)
      if (!from) useStore.setState({ chain: [hit.p] })
      else placeWall(hit.p, hit.on !== 'grid')
      drag.current = { kind: 'draw', at: screen }
      return
    }
    if (tool === 'door' || tool === 'window') {
      const o = openingAt(world, tool)
      if (!o || openingIssue(current, o)) return
      const placed = { ...o, id: newId() }
      s.commit(addOpening(current, placed))
      s.select({ type: 'opening', id: placed.id })
      setGhost(null)
      return
    }
    const item = pickAt(current, world)
    if (!item || item.type === 'room') {
      s.select(item)
      drag.current = { kind: 'pan', at: screen, view, moved: false, clear: !item }
      return
    }
    s.select(item)
    drag.current = { kind: 'item', at: screen, start: world, plan: current, item, moved: false }
  }

  function onPointerMove(e: React.PointerEvent) {
    const { screen, world } = locate(e)
    const d = drag.current
    if (d?.kind === 'pan') {
      if (!d.moved && dist(screen, d.at) < 4) return
      d.moved = true
      setPanning(true)
      useStore.setState({ view: { ...view, x: d.view.x + screen.x - d.at.x, y: d.view.y + screen.y - d.at.y } })
      return
    }
    if (d?.kind === 'item') {
      if (!d.moved) {
        if (dist(screen, d.at) < 4) return
        d.moved = true
        useStore.getState().beginDrag()
      }
      if (useStore.getState().base) dragItem(d, world, e)
      return
    }
    if (d?.kind === 'turn') {
      if (!useStore.getState().base) return
      const v = sub(world, d.item)
      const raw = (Math.atan2(-v.x, v.y) * 180) / Math.PI
      const angle = normalizeAngle(e.altKey ? raw : roundTo(raw, 15))
      useStore.getState().dragTo(updateFurniture(d.plan, d.item.id, { angle }))
      return
    }
    if (placing) return useStore.getState().moveGhost(world, snapOptions(e))
    if (!editing) return
    if (tool === 'wall') setSnap(snapPoint(plan, world, { ...snapOptions(e), from }))
    else if (arranging) setHover(pickAt(plan, world))
    else if (tool === 'door' || tool === 'window') setGhost(openingAt(world, tool))
  }

  function dragItem(d: Extract<Drag, { kind: 'item' }>, world: Vec, e: React.PointerEvent) {
    const s = useStore.getState()
    const opt = snapOptions(e)
    if (d.item.type === 'point') {
      const ids = new Set([d.item.id])
      const hit = snapPoint(d.plan, world, { ...opt, ortho: false, ignore: ids })
      setSnap(hit)
      s.dragTo(movePoints(d.plan, ids, sub(hit.p, d.plan.points[d.item.id])))
      return
    }
    if (d.item.type === 'wall') {
      const shape = derive(d.plan).shapes.get(d.item.id)!
      const n = left(shape.dir)
      const ids = rigidPoints(d.plan, [shape.wall.a, shape.wall.b], n)
      const shift = snapShift(d.plan, ids, shape.a, n, dot(sub(world, d.start), n), opt)
      s.dragTo(movePoints(d.plan, ids, mul(n, shift)))
      return
    }
    if (d.item.type === 'furniture') {
      const f = d.plan.furniture.find((x) => x.id === d.item.id)!
      const moved = snapFurniture(d.plan, f, add(f, sub(world, d.start)), opt)
      s.dragTo(updateFurniture(d.plan, f.id, moved))
      return
    }
    const o = d.plan.openings.find((x) => x.id === d.item.id)!
    const target = openingAt(world, o.kind)
    if (!target) return
    const shape = shapes.get(target.wallId)!
    const along = dot(sub(world, shape.a), shape.dir)
    // Trên cùng bức tường thì giữ khoảng cách từ chỗ bấm tới tâm cửa.
    const grab = target.wallId === o.wallId ? o.offset - dot(sub(d.start, shape.a), shape.dir) : 0
    const moved = { ...o, wallId: target.wallId, side: target.side, offset: snapOffset(shape, along + grab, o.width) }
    if (!openingIssue(d.plan, moved)) s.dragTo(updateOpening(d.plan, o.id, moved))
  }

  function onPointerUp(e: React.PointerEvent) {
    const d = drag.current
    drag.current = null
    setPanning(false)
    // Kéo từ thư viện sang rồi thả: chuột được nhấn ở ngoài nên ở đây chưa có thao tác nào.
    if (!d && placing) return useStore.getState().placeGhost(e.shiftKey)
    if (d?.kind === 'turn') useStore.getState().endDrag()
    if (d?.kind === 'item' && d.moved) {
      setSnap(null)
      useStore.getState().endDrag()
    }
    if (d?.kind === 'pan' && d.clear && !d.moved) {
      useStore.getState().select(null)
      const item = editing ? null : hitTest(plan, locate(e).world, view.k)
      setTouched(!!item && item.type !== 'room')
    }
    // Nhấn giữ rồi kéo cũng vẽ được một đoạn, tiện cho bút và màn hình cảm ứng.
    if (d?.kind === 'draw') {
      const { screen, world } = locate(e)
      const start = useStore.getState().chain.at(-1)
      if (!start || dist(screen, d.at) < 14) return
      const hit = snapPoint(planOf(useStore.getState().project), world, { ...snapOptions(e), from: start })
      placeWall(hit.p, hit.on !== 'grid')
    }
  }

  function onPointerCancel() {
    drag.current = null
    setPanning(false)
    setSnap(null)
    useStore.getState().cancelDrag()
  }

  /* ---------- Bàn phím ---------- */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState()
      const mod = e.ctrlKey || e.metaKey
      // Lệnh lưu và in của trình duyệt sẽ lấy cả trang web, nên thay bằng lệnh của bản vẽ.
      if (mod && !e.shiftKey && !e.altKey && (e.code === 'KeyS' || e.code === 'KeyP')) {
        e.preventDefault()
        if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
        if (e.code === 'KeyS') return saveProjectFile()
        if (!isEmptyProject(useStore.getState().project)) useStore.setState({ dialog: 'export' })
        return
      }
      // Khi đi dạo thì các phím chữ dùng để bước đi.
      if (s.dialog || s.walking || isTyping(e.target)) return
      // Dùng e.code vì bộ gõ tiếng Việt có thể đổi ký tự (w thành ư).
      if (mod && e.code === 'KeyZ') {
        e.preventDefault()
        return e.shiftKey ? s.redo() : s.undo()
      }
      if (mod && e.code === 'KeyY') {
        e.preventDefault()
        return s.redo()
      }
      if (mod && e.code === 'KeyD' && s.selection?.type === 'furniture') {
        e.preventDefault()
        return s.duplicate()
      }
      if (mod || e.altKey) return

      if (s.chain.length && snap) {
        if (/^[0-9.,]$/.test(e.key) || (typed && /^[mc]$/i.test(e.key))) {
          e.preventDefault()
          return setTyped((t) => t + e.key)
        }
        if (e.key === 'Backspace' && typed) return setTyped((t) => t.slice(0, -1))
        if (e.key === 'Enter') {
          e.preventDefault()
          return typed ? placeTyped() : useStore.setState({ chain: [] })
        }
      }
      if (e.key === '?') return useStore.setState({ dialog: 'help' })
      if (e.key === 'Escape') {
        if (s.base) {
          drag.current = null
          setSnap(null)
          return s.cancelDrag()
        }
        if (s.placing) return s.dropGhost()
        if (typed) return setTyped('')
        if (s.chain.length) return useStore.setState({ chain: [] })
        return s.tool === 'select' ? s.select(null) : s.setTool('select')
      }
      if (e.code === 'Space') {
        // Nút đang có tiêu điểm vẫn cần phím cách để bấm.
        if (e.target instanceof HTMLButtonElement) return
        e.preventDefault()
        return setSpace(true)
      }
      if (e.code === 'KeyE' && !(s.editing && isEmptyProject(s.project))) return s.setEditing(!s.editing)
      if (e.key === 'Delete' || e.key === 'Backspace') return s.base ? undefined : s.deleteSelected()
      if (s.base) return
      if (e.key === 'PageUp' || e.key === 'PageDown') {
        e.preventDefault()
        return s.setFloor(s.floor + (e.key === 'PageUp' ? 1 : -1))
      }
      if (e.code === 'KeyF') {
        s.fit()
        return s.fitModel()
      }
      // Các phím còn lại đều để sửa bản vẽ.
      if (!s.editing) return
      if (e.code === 'KeyR') return s.rotate(e.shiftKey ? 15 : 90)
      const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (arrow && s.selection?.type === 'furniture' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 50
        return s.nudge(arrow[0] * step, arrow[1] * step)
      }
      if (e.code === 'KeyN') s.setTool('furnish')
      if (e.code === 'KeyV') s.setTool('select')
      if (e.code === 'KeyW') s.setTool('wall')
      if (e.code === 'KeyD') s.setTool('door')
      if (e.code === 'KeyS') s.setTool('window')
    }
    const onKeyUp = (e: KeyboardEvent) => e.code === 'Space' && setSpace(false)
    const onBlur = () => setSpace(false)
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  })

  /* ---------- Vẽ ---------- */

  const world = useMemo(() => {
    const stateOf = (type: string, id: Id) =>
      selection?.type === type && selection.id === id
        ? 'selected'
        : hover?.type === type && hover.id === id
          ? 'hover'
          : ''
    return (
      <>
        {below && <Underlay plan={below} />}
        {rooms.map((r) => (
          <path
            key={r.label.id}
            className={`room ${stateOf('room', r.label.id)}`}
            d={[r.outline, ...r.holes].map(ringPath).join('')}
            fillRule="evenodd"
            fill={`url(#floor-${floorOf(r.label)})`}
          />
        ))}
        <StairVoids below={below} />
        {[...shapes.values()].map((s) => (
          <path key={s.wall.id} className={`wall ${stateOf('wall', s.wall.id)}`} d={ringPath(s.outline)} />
        ))}
        {plan.openings.map((o) => (
          <OpeningSymbol
            key={o.id}
            o={o}
            shape={shapes.get(o.wallId)!}
            state={`${stateOf('opening', o.id)} ${editing && openingIssue(plan, o) ? 'invalid' : ''}`}
          />
        ))}
        <g className={arranging ? undefined : 'faded'}>
          {plan.furniture
            .toSorted((a, b) => a.z + a.h - (b.z + b.h))
            .map((f) => (
              <FurnitureSymbol
                key={f.id}
                f={f}
                state={`${stateOf('furniture', f.id)} ${editing && furnitureIssues(plan, holes).has(f.id) ? 'invalid' : ''}`}
              />
            ))}
        </g>
      </>
    )
  }, [plan, below, holes, rooms, shapes, selection, hover, arranging, editing])

  const patternOpacity = Math.round(clamp((view.k - 0.035) / 0.045, 0, 1) * 10) / 10
  const patterns = useMemo(() => <FloorPatterns prefix="floor" opacity={patternOpacity} />, [patternOpacity])

  const px = (p: Vec) => toScreen(p, view)
  const cursor = space || panning || !editing ? (panning ? 'grabbing' : 'grab') : !arranging || placing ? 'crosshair' : hover && hover.type !== 'room' ? 'move' : 'default'
  const activeOpening = ghost ?? (selection?.type === 'opening' ? plan.openings.find((o) => o.id === selection.id) : null)
  const selectedWall = selection?.type === 'wall' ? shapes.get(selection.id) : null
  const activePoint = [selection, hover].find((s) => s?.type === 'point')?.id
  const ghostIssue = furnitureGhost && furnitureIssues({ ...plan, furniture: [...plan.furniture, furnitureGhost] }, holes).get('ghost')
  const isEmpty = !plan.walls.length && !chain.length

  return (
    <div className="canvas">
      <svg
        ref={svg}
        style={{ cursor }}
        role="application"
        aria-label="Mặt bằng"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={() => {
          setHover(null)
          setGhost(null)
          useStore.setState({ ghost: null })
          if (!chain.length) setSnap(null)
        }}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={() => useStore.setState({ chain: [] })}
      >
        {patterns}
        <Grid />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {world}
          {from && snap && (
            <path
              className="wall-ghost"
              d={`M${from.x} ${from.y}L${snap.p.x} ${snap.p.y}`}
              strokeWidth={wallProps.thickness}
            />
          )}
          {furnitureGhost && <FurnitureSymbol f={furnitureGhost} state={ghostIssue ? 'ghost invalid' : 'ghost'} />}
          {ghost && shapes.has(ghost.wallId) && (
            <OpeningSymbol o={ghost} shape={shapes.get(ghost.wallId)!} state={openingIssue(plan, ghost) ? 'invalid' : 'ghost'} />
          )}
        </g>

        <g className="overlay">
          <OuterDimensions plan={plan} view={view} />
          <RoomLabels plan={plan} view={view} holes={holes} />
          <WalkerMark view={view} />
          {chosen && !placing && <TurnHandle f={chosen} view={view} />}
          {selectedWall && (
            <WallLength shape={selectedWall} px={px} />
          )}
          {activeOpening && shapes.has(activeOpening.wallId) && (
            <OpeningGaps o={activeOpening} shape={shapes.get(activeOpening.wallId)!} px={px} />
          )}
          {activePoint && plan.points[activePoint] && (
            <circle className="handle" r={6} cx={px(plan.points[activePoint]).x} cy={px(plan.points[activePoint]).y} />
          )}
          {snap && (
            <>
              {snap.guides.map(([a, b], i) => (
                <path key={i} className="guide" d={`M${px(a).x} ${px(a).y}L${px(b).x} ${px(b).y}`} />
              ))}
              <SnapMark snap={snap} at={px(snap.p)} />
            </>
          )}
          {from && snap && <LengthBubble from={from} to={snap.p} px={px} typed={typed} />}
        </g>
      </svg>

      {north !== undefined && <NorthArrow north={north} />}
      {isEmpty && (
        <div className="empty">
          <p className="empty-title">{below ? `${plan.name} còn trống` : 'Bấm để đặt góc tường đầu tiên'}</p>
          <p>
            {below
              ? 'Vẽ tường chồng lên nét mờ của tầng dưới, góc tường sẽ tự bắt vào.'
              : 'Kéo chuột theo hướng muốn vẽ, gõ chiều dài rồi nhấn Enter.'}
          </p>
          {!below && (
            <button className="button" onClick={() => useStore.setState({ dialog: 'start' })}>
              Chọn mẫu nhà có sẵn
            </button>
          )}
        </div>
      )}
      <Hint touched={touched} typing={!!typed} ghostIssue={ghost ? openingIssue(plan, ghost) : null} />
      <div className="zoom" data-width={viewport.w}>
        <button onClick={() => useStore.getState().zoomBy(1 / 1.25)} aria-label="Thu nhỏ">−</button>
        <button onClick={() => useStore.getState().fit()} title="Vừa khung nhìn (F)">Vừa khung</button>
        <button onClick={() => useStore.getState().zoomBy(1.25)} aria-label="Phóng to">+</button>
      </div>
    </div>
  )
}

/** Tường tầng dưới hiện mờ làm nền để vẽ tầng trên cho thẳng hàng. */
function Underlay({ plan }: { plan: Plan }) {
  return (
    <g className="underlay">
      {[...derive(plan).shapes.values()].map((s) => (
        <path key={s.wall.id} d={ringPath(s.outline)} />
      ))}
    </g>
  )
}

/** Lưới 1 m, thêm lưới 100 mm khi phóng đủ gần. */
function Grid() {
  const { x, y, k } = useStore((s) => s.view)
  const m = 1000 * k
  const minor = clamp((k - 0.07) / 0.05, 0, 1)
  return (
    <>
      <defs>
        <pattern id="grid" width={m} height={m} x={x % m} y={y % m} patternUnits="userSpaceOnUse">
          {minor > 0 && (
            <path
              className="grid-minor"
              opacity={minor}
              d={Array.from({ length: 9 }, (_, i) => ((i + 1) * m) / 10).map((v) => `M${v} 0V${m}M0 ${v}H${m}`).join('')}
            />
          )}
          <path className="grid-major" d={`M0.5 0V${m}M0 0.5H${m}`} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#grid)" />
    </>
  )
}

function SnapMark({ snap, at }: { snap: Snap; at: Vec }) {
  if (snap.on === 'point') return <rect className="snap" x={at.x - 6} y={at.y - 6} width={12} height={12} />
  if (snap.on === 'wall') return <path className="snap" d={`M${at.x} ${at.y - 8}L${at.x + 8} ${at.y}L${at.x} ${at.y + 8}L${at.x - 8} ${at.y}Z`} />
  return <circle className="snap dot" cx={at.x} cy={at.y} r={3.5} />
}

function LengthBubble({ from, to, px, typed }: { from: Vec; to: Vec; px: (p: Vec) => Vec; typed: string }) {
  const length = dist(from, to)
  if (length < 1 && !typed) return null
  const a = px(from)
  const b = px(to)
  const n = left(unit(sub(b, a)))
  const side = n.y > 0 || (n.y === 0 && n.x > 0) ? -1 : 1
  const c = add(lerp(a, b, 0.5), mul(n, side * 30))
  const text = typed || formatLength(length)
  const width = text.length * 8 + 22
  return (
    <g className={`bubble ${typed ? 'typed' : ''}`} transform={`translate(${c.x} ${c.y})`}>
      <rect x={-width / 2} y={-14} width={width} height={28} rx={4} />
      <text y={5}>{text}{typed && <tspan className="caret">|</tspan>}</text>
    </g>
  )
}

function TurnHandle({ f, view }: { f: Furniture; view: View }) {
  const at = turnHandle(f, view)
  const edge = toScreen(add(f, mul(axes(f.angle).front, f.d / 2)), view)
  return (
    <g className="turn">
      <path d={`M${edge.x} ${edge.y}L${at.x} ${at.y}`} />
      <circle cx={at.x} cy={at.y} r={8} />
      <path className="arrow" d={`M${at.x - 3.5} ${at.y + 1.5}a4 4 0 1 1 3.5 2.5m-1.5 -2l1.5 2l-2 1.6`} />
    </g>
  )
}

function WallLength({ shape, px }: { shape: WallShape; px: (p: Vec) => Vec }) {
  const n = left(shape.dir)
  const side = n.y > 0 || (n.y === 0 && n.x > 0) ? -1 : 1
  const push = (p: Vec) => add(px(p), mul(n, side * 20))
  return <DimLine strong from={push(shape.a)} to={push(shape.b)} text={formatMm(shape.length)} />
}

/** Khoảng tường còn lại ở hai bên cửa. */
function OpeningGaps({ o, shape, px }: { o: Opening; shape: WallShape; px: (p: Vec) => Vec }) {
  const n = mul(left(shape.dir), -o.side)
  const at = (t: number) => add(px(add(shape.a, mul(shape.dir, t))), mul(n, 20))
  const [lo, hi] = shape.clear
  const x0 = o.offset - o.width / 2
  const x1 = o.offset + o.width / 2
  return (
    <>
      {x0 - lo > 1 && <DimLine strong from={at(lo)} to={at(x0)} text={formatMm(x0 - lo)} />}
      <DimLine strong from={at(x0)} to={at(x1)} text={formatMm(o.width)} />
      {hi - x1 > 1 && <DimLine strong from={at(x1)} to={at(hi)} text={formatMm(hi - x1)} />}
    </>
  )
}

function Hint({ touched, typing, ghostIssue }: { touched: boolean; typing: boolean; ghostIssue: string | null }) {
  const tool = useStore((s) => s.tool)
  const drawing = useStore((s) => s.chain.length > 0)
  const selection = useStore((s) => s.selection)
  const hasWalls = useStore((s) => planOf(s.project).walls.length > 0)
  const placing = useStore((s) => !!s.placing)
  let text = ''
  if (touched) text = 'Đang xem nên bản vẽ được khóa. Bấm Chỉnh sửa hoặc phím E để sửa'
  else if (typing) text = 'Enter để đặt tường, Esc để xóa số vừa gõ'
  else if (placing) text = 'Bấm để đặt, R để xoay. Giữ Shift để đặt thêm một món nữa, Esc để thôi'
  else if (drawing) text = 'Gõ chiều dài (3600 hoặc 3.6m) rồi Enter. Giữ Shift để khóa ngang dọc, Alt để tắt bắt dính, Esc để dừng'
  else if (tool === 'wall') text = hasWalls ? 'Bấm để bắt đầu một bức tường, có thể nối từ tường sẵn có' : ''
  else if (ghostIssue === 'overlap') text = 'Chỗ này đã có cửa khác'
  else if (ghostIssue === 'too-wide') text = 'Mảng tường này hẹp hơn cửa'
  else if (tool === 'door') text = hasWalls ? 'Rê dọc tường để chọn chỗ đặt cửa đi. Cánh mở về phía con trỏ' : 'Hãy vẽ tường trước rồi mới đặt cửa'
  else if (tool === 'window') text = hasWalls ? 'Rê dọc tường để chọn chỗ đặt cửa sổ' : 'Hãy vẽ tường trước rồi mới đặt cửa'
  else if (selection?.type === 'wall') text = 'Kéo để dời tường, Delete để xóa'
  else if (selection?.type === 'furniture') text = 'Kéo để dời, R để xoay 90°, Ctrl+D để nhân đôi, Delete để xóa'
  else if (tool === 'furnish') text = 'Chọn một món trong thư viện, hoặc kéo thẳng vào bản vẽ'
  else if (selection?.type === 'opening') text = 'Kéo dọc tường để dời cửa, Delete để xóa'
  if (!text) return null
  return <p className="hint" role="status">{text}</p>
}
