import { Line } from '@react-three/drei'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo } from 'react'
import { Plane, Raycaster, Vector2, Vector3, type Camera } from 'three'
import { furnitureIssues, isStairs, snapFurniture, updateFurniture, type FurnitureIssue } from '../model/furniture'
import { derive } from '../model/plan'
import { roomContains } from '../model/rooms'
import { isOutdoors } from '../model/solids'
import type { Furniture, Plan, Vec } from '../model/types'
import { floorElevation, planOf, useStore, type WallMode } from '../store'
import { disposeMesh, furnitureGeometry } from './furnitureGeometry'
import { M } from './geometry'
import { Live } from './Live'
import { materials } from './materials'

const SNAP = { tol: 180, grid: 50 }
const HANGING = 1200

/** Điểm trên mặt phẳng nằm ngang ở cao độ `height` (mét) dưới con trỏ, tính bằng mm. */
function pointerOnPlane(e: PointerEvent | MouseEvent, el: HTMLElement, camera: Camera, height: number): Vec | null {
  const box = el.getBoundingClientRect()
  const ray = new Raycaster()
  ray.setFromCamera(
    new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2),
    camera,
  )
  const hit = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -height), new Vector3())
  return hit && { x: hit.x / M, y: hit.z / M }
}

export function FurnitureLayer({ plan, index, voids, mode, interactive, stairsOnly }: {
  plan: Plan
  index: number
  voids: Vec[][]
  mode: WallMode
  interactive: boolean
  stairsOnly: boolean
}) {
  const isActive = useStore((s) => s.floor === index)
  const chosen = useStore((s) => s.selection)
  const held = useStore((s) => s.ghost)
  const [selection, ghost] = isActive ? [chosen, held] : [null, null]
  const issues = furnitureIssues(plan, voids)
  const { rooms } = derive(plan)
  // Cây cối, hồ nước ngoài vườn không bị tầng trên che nên vẫn hiện khi đang xem tầng khác.
  const inYard = (f: Furniture) => rooms.some((r) => isOutdoors(r) && roomContains(r, f))
  const ghostIssue = ghost && furnitureIssues({ ...plan, furniture: [...plan.furniture, ghost] }, voids).get(ghost.id)
  return (
    <>
      {plan.furniture
        .filter((f) => (stairsOnly ? isStairs(f) || inYard(f) : mode !== 'cut' || f.z < HANGING))
        .map((f) => (
          <FurnitureItem
            key={f.id}
            f={f}
            floor={interactive ? index : null}
            issue={interactive ? issues.get(f.id) : undefined}
            selected={selection?.type === 'furniture' && selection.id === f.id}
          />
        ))}
      {ghost && (
        <group raycast={() => null}>
          <FurnitureBody f={ghost} />
          <Outline f={ghost} color={ghostIssue ? '#b23a22' : '#1d6456'} />
        </group>
      )}
    </>
  )
}

function FurnitureBody({ f }: { f: Furniture }) {
  const mesh = useMemo(() => furnitureGeometry(f.type, f.w, f.d, f.h, f.color, f.flip, true), [f.type, f.w, f.d, f.h, f.color, f.flip])
  useEffect(() => () => disposeMesh(mesh), [mesh])
  return (
    <group position={[f.x * M, f.z * M, f.y * M]} rotation-y={(-f.angle * Math.PI) / 180}>
      <mesh geometry={mesh.solid} material={mesh.materials} castShadow receiveShadow />
      {mesh.layers.map((l, i) => <mesh key={i} geometry={l.geometry} material={l.material} castShadow={l.casts} receiveShadow />)}
      {mesh.glass && <mesh geometry={mesh.glass} material={materials.glass} />}
      <Live f={f} />
    </group>
  )
}

function Outline({ f, color }: { f: Furniture; color: string }) {
  const points = useMemo(() => {
    const x = (f.w / 2 + 25) * M
    const z = (f.d / 2 + 25) * M
    return [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], [-x, 0, -z]] as [number, number, number][]
  }, [f.w, f.d])
  return (
    <group position={[f.x * M, f.z * M + 0.025, f.y * M]} rotation-y={(-f.angle * Math.PI) / 180}>
      <Line points={points} color={color} lineWidth={3.5} />
    </group>
  )
}

const FurnitureItem = memo(function FurnitureItem({ f, floor, issue, selected }: {
  f: Furniture
  /** Tầng của món đồ; null là chỉ để nhìn. */
  floor: number | null
  issue?: FurnitureIssue
  selected: boolean
}) {
  const { camera, gl, get } = useThree()

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (floor === null || e.button !== 0 || useStore.getState().placing) return
    e.stopPropagation()
    useStore.getState().setFloor(floor)
    const s = useStore.getState()
    if (s.tool !== 'select' && s.tool !== 'furnish') s.setTool('select')
    s.select({ type: 'furniture', id: f.id })

    // Kéo trên mặt phẳng ngang đi qua chỗ vừa bấm, nên món đồ đi đúng theo con trỏ.
    const height = e.point.y
    const start = { x: e.point.x / M, y: e.point.z / M }
    const plan = planOf(s.project)
    const pointer = e.pointerId
    const from = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY }
    const controls = get().controls as { enabled: boolean } | null
    if (controls) controls.enabled = false
    let dragging = false

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return
      const now = useStore.getState()
      if (!dragging) {
        if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 4) return
        dragging = true
        now.beginDrag()
      } else if (!now.base) return
      const at = pointerOnPlane(ev, gl.domElement, camera, height)
      if (!at) return
      const target = { x: f.x + at.x - start.x, y: f.y + at.y - start.y }
      const moved = snapFurniture(plan, f, target, { ...SNAP, off: ev.altKey })
      now.dragTo(updateFurniture(plan, f.id, moved))
    }
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      if (controls) controls.enabled = true
      if (!dragging) return
      if (ev.type === 'pointercancel') useStore.getState().cancelDrag()
      else useStore.getState().endDrag()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  return (
    <group
      onPointerDown={floor === null ? undefined : onPointerDown}
      onClick={floor === null ? undefined : (e) => !useStore.getState().placing && e.stopPropagation()}
    >
      <FurnitureBody f={f} />
      {(selected || issue) && <Outline f={f} color={issue ? '#b23a22' : '#f0a51f'} />}
    </group>
  )
})

/** Đặt món đang cầm thẳng trong khung 3D: rê để ngắm, bấm hoặc thả để đặt. */
export function Placement() {
  const active = useStore((s) => !!s.placing)
  const { camera, gl } = useThree()
  useEffect(() => {
    if (!active) return
    const el = gl.domElement
    let down: Vec | null = null
    const aim = (e: PointerEvent) => {
      const at = pointerOnPlane(e, el, camera, floorElevation() * M)
      if (at) useStore.getState().moveGhost(at, { ...SNAP, off: e.altKey })
    }
    const press = (e: PointerEvent) => {
      if (e.button === 0) down = { x: e.clientX, y: e.clientY }
    }
    const release = (e: PointerEvent) => {
      if (e.button !== 0) return
      // Nhấn rồi kéo là đang xoay góc nhìn; không có lần nhấn nào nghĩa là thả từ thư viện sang.
      const orbiting = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5
      const pressedHere = down
      down = null
      if (orbiting) return
      if (pressedHere) {
        // Lần bấm này đã dùng để đặt đồ, đừng để nó chọn luôn cái sàn bên dưới.
        const swallow = (ev: Event) => ev.stopPropagation()
        window.addEventListener('click', swallow, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', swallow, true), 100)
      }
      aim(e)
      useStore.getState().placeGhost(e.shiftKey)
    }
    const leave = () => useStore.setState({ ghost: null })
    el.addEventListener('pointermove', aim)
    el.addEventListener('pointerdown', press)
    el.addEventListener('pointerup', release)
    el.addEventListener('pointerleave', leave)
    return () => {
      el.removeEventListener('pointermove', aim)
      el.removeEventListener('pointerdown', press)
      el.removeEventListener('pointerup', release)
      el.removeEventListener('pointerleave', leave)
    }
  }, [active, camera, gl])
  return null
}
