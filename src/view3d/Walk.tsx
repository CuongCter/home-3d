import { useFrame, useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import type { PerspectiveCamera } from 'three'
import { clamp } from '../model/vec'
import { EYE, groundAt, walk, walkStart, walkWorld } from '../model/walk'
import { useStore } from '../store'
import { useWalker } from '../walker'
import { M } from './geometry'

const SPEED = 1700
const RUN = 3400
const TURN = 1.7
const LOOK = 0.0042
const FOV = 66

type Move = 'forward' | 'back' | 'left' | 'right' | 'turnLeft' | 'turnRight'
const KEYS: Record<string, Move> = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', KeyD: 'right', ArrowLeft: 'turnLeft', ArrowRight: 'turnRight',
}
const held = new Set<string>()
let wake = () => {}

/** Vào nhà: đứng ở phòng đang chọn, hoặc phòng rộng nhất của tầng đang xem. */
export function startWalk() {
  const { project, floor, selection } = useStore.getState()
  const at = walkStart(project, Math.min(floor, project.floors.length - 1), selection?.type === 'room' ? selection.id : undefined)
  useWalker.setState({ ...at, pitch: -0.06 })
  useStore.setState({ walking: true, tool: 'select', selection: null, placing: null, ghost: null, chain: [] })
}
export const stopWalk = () => useStore.setState({ walking: false })

/** Máy quay ngang tầm mắt; kéo để nhìn quanh, phím hoặc nút để bước đi. */
export function WalkRig() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const el = useThree((s) => s.gl.domElement)
  const invalidate = useThree((s) => s.invalidate)

  useEffect(() => {
    const before = { fov: camera.fov, near: camera.near }
    Object.assign(camera, { fov: FOV, near: 0.05 })
    camera.updateProjectionMatrix()
    wake = invalidate
    invalidate()
    return () => {
      Object.assign(camera, before)
      camera.updateProjectionMatrix()
      held.clear()
      wake = () => {}
    }
  }, [camera, invalidate])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const s = useStore.getState()
      if (s.dialog || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.target instanceof HTMLElement && e.target.closest('input, select, textarea')) return
      if (e.key === 'Escape') return stopWalk()
      if (!KEYS[e.code] && e.key !== 'Shift') return
      e.preventDefault()
      held.add(e.key === 'Shift' ? 'run' : KEYS[e.code])
      invalidate()
    }
    const up = (e: KeyboardEvent) => void held.delete(e.key === 'Shift' ? 'run' : KEYS[e.code])
    const clear = () => held.clear()
    let last: { id: number; x: number; y: number } | null = null
    const press = (e: PointerEvent) => {
      last = { id: e.pointerId, x: e.clientX, y: e.clientY }
      el.setPointerCapture(e.pointerId)
    }
    const look = (e: PointerEvent) => {
      if (last?.id !== e.pointerId) return
      const { yaw, pitch } = useWalker.getState()
      // Kéo cảnh theo tay: kéo sang phải thì nhìn sang trái.
      useWalker.setState({
        yaw: yaw - (e.clientX - last.x) * LOOK,
        pitch: clamp(pitch + (e.clientY - last.y) * LOOK, -1.3, 1.3),
      })
      last = { id: e.pointerId, x: e.clientX, y: e.clientY }
      invalidate()
    }
    const release = () => (last = null)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    el.addEventListener('pointerdown', press)
    el.addEventListener('pointermove', look)
    el.addEventListener('pointerup', release)
    el.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      el.removeEventListener('pointerdown', press)
      el.removeEventListener('pointermove', look)
      el.removeEventListener('pointerup', release)
      el.removeEventListener('pointercancel', release)
    }
  }, [el, invalidate])

  useFrame((_, delta) => {
    // Khung hình đầu sau lúc nghỉ có thể báo quãng thời gian rất dài.
    const dt = Math.min(delta, 0.05)
    const { project, floor } = useStore.getState()
    const world = walkWorld(project)
    let { x, y, z, yaw, pitch } = useWalker.getState()
    const on = (m: Move) => (held.has(m) ? 1 : 0)
    yaw += (on('turnRight') - on('turnLeft')) * TURN * dt
    const ahead = on('forward') - on('back')
    const aside = on('right') - on('left')
    if (ahead || aside) {
      const reach = ((held.has('run') ? RUN : SPEED) * dt) / Math.hypot(ahead, aside)
      const step = {
        x: (Math.sin(yaw) * ahead + Math.cos(yaw) * aside) * reach,
        y: (-Math.cos(yaw) * ahead + Math.sin(yaw) * aside) * reach,
      }
      ;({ x, y } = walk(world, { x, y, z }, step))
    }
    const ground = groundAt(world, { x, y }, z)
    const rising = Math.abs(ground - z) > 0.5
    z = rising ? z + clamp(ground - z, -4200 * dt, 2600 * dt) : ground
    useWalker.setState({ x, y, z, yaw, pitch })

    // Lên tới gần sàn tầng nào thì mặt bằng chuyển sang tầng đó.
    let level = 0
    world.levels.forEach((l, i) => (level = l.z <= z + 300 ? i : level))
    if (level !== floor) useStore.setState({ floor: level, selection: null })

    camera.position.set(x * M, (z + EYE) * M, y * M)
    camera.rotation.set(pitch, -yaw, 0, 'YXZ')
    if (held.size || rising) invalidate()
  })
  return null
}

const PAD: { id: Move; label: string; icon: string }[] = [
  { id: 'turnLeft', label: 'Quay trái', icon: 'M9 7L4 11l5 4M4 11h9a6 6 0 0 1 6 6' },
  { id: 'forward', label: 'Tiến', icon: 'M12 19V5M6 11l6-6 6 6' },
  { id: 'turnRight', label: 'Quay phải', icon: 'M15 7l5 4-5 4M20 11h-9a6 6 0 0 0-6 6' },
  { id: 'left', label: 'Sang trái', icon: 'M19 12H5M11 6l-6 6 6 6' },
  { id: 'back', label: 'Lùi', icon: 'M12 5v14M6 13l6 6 6-6' },
  { id: 'right', label: 'Sang phải', icon: 'M5 12h14M13 6l6 6-6 6' },
]

/** Nút giữ để đi, dùng cho màn hình cảm ứng và chuột. */
export function WalkPad() {
  const hold = (m: Move) => {
    held.add(m)
    wake()
  }
  return (
    <div className="walk-pad" role="group" aria-label="Bước đi">
      {PAD.map((b) => (
        <button
          key={b.id}
          title={b.label}
          aria-label={b.label}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            hold(b.id)
          }}
          onPointerUp={() => held.delete(b.id)}
          onPointerCancel={() => held.delete(b.id)}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && hold(b.id)}
          onKeyUp={() => held.delete(b.id)}
          onBlur={() => held.delete(b.id)}
        >
          <svg viewBox="0 0 24 24" aria-hidden><path d={b.icon} /></svg>
        </button>
      ))}
    </div>
  )
}
