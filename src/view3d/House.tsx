import { Line } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo, useRef } from 'react'
import type { Group, Mesh } from 'three'
import { floorOf } from '../editor/floors'
import { stairVoids } from '../model/furniture'
import { derive } from '../model/plan'
import type { Room } from '../model/rooms'
import { isPitched, sheltered } from '../model/roof'
import { isOutdoors, junctionFills, outwardNormal, sideRooms, wallPrisms } from '../model/solids'
import { clearHeight, elevations, SLAB } from '../model/storeys'
import type { Prism } from '../model/solids'
import type { Opening, Plan, Vec } from '../model/types'
import { left, lerp } from '../model/vec'
import type { WallShape } from '../model/walls'
import { useStore, type Selection, type WallMode } from '../store'
import { FurnitureLayer, Placement } from './FurnitureModel'
import { convexPieces, floorGeometry, M, prismGeometry, useGeometry } from './geometry'
import { Turf } from './Landscape'
import { materials, paintMaterial, useFloorMaterial } from './materials'
import { OpeningModel } from './OpeningModel'
import { RoofModel } from './RoofModel'

const CUT_HEIGHT = 1200
/** Phần chân tường còn lại khi tường được ẩn, đủ để thấy tường nằm ở đâu. */
const STUB_HEIGHT = 120

const NONE: Opening[] = []
const NO_PRISMS: Prism[] = []
const noRaycast = () => null

/** Bấm chứ không phải kéo để xoay thì mới chọn. Bấm vào tầng khác thì chuyển sang tầng đó. */
function pick(e: ThreeEvent<MouseEvent>, floor: number, selection: Selection) {
  if (e.delta > 4) return
  const s = useStore.getState()
  if (s.placing) return
  e.stopPropagation()
  s.setFloor(floor)
  // Khi đang bày nội thất thì chỉ chọn đồ đạc, giống trên mặt bằng.
  if (s.tool === 'furnish') return s.select(null)
  if (s.tool !== 'select') s.setTool('select')
  s.select(selection)
}

type Roof = 'none' | 'shadow' | 'solid'

export function House() {
  const project = useStore((s) => s.project)
  const active = useStore((s) => Math.min(s.floor, s.project.floors.length - 1))
  const wallMode = useStore((s) => s.wallMode)
  const shown = useStore((s) => s.floorsShown)
  const walking = useStore((s) => s.walking)
  const editing = useStore((s) => s.editing)
  const sun = useStore((s) => s.sun)
  const { gl, invalidate } = useThree()
  const heights = useMemo(() => elevations(project), [project])

  const { floors, site, roof, trim } = project
  // Bóng đổ chỉ phụ thuộc căn nhà và mặt trời, không phụ thuộc góc nhìn, nên chỉ tính lại khi chúng đổi.
  useEffect(() => {
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = true
    invalidate()
  }, [gl, invalidate, floors, site, roof, trim, wallMode, shown, active, walking, sun])

  const all = shown === 'all' || walking
  const top = all ? floors.length - 1 : active
  // Nhà một tầng mái bằng thì để hở cho dễ nhìn; có mái dốc thì mái là một phần của căn nhà.
  const roofable = floors.length > 1 || isPitched(project)
  return (
    <>
      {floors.map((plan, i) => {
        const hidden = i > top
        // Tầng trên không hiện thì vẫn phải che nắng cho tầng đang xem.
        if (hidden && !sun.on) return null
        const mode: WallMode =
          walking ? 'full'
          : wallMode === 'cut' ? (i === top ? 'cut' : 'full')
          : wallMode === 'auto' && !all && i < active ? 'full'
          : wallMode
        const closed = walking || (mode === 'full' && roofable && (all || i < top || floors.length === 1))
        return (
          <group key={plan.id} position-y={heights[i] * M}>
            <FloorModel
              plan={plan}
              index={i}
              below={floors[i - 1]}
              above={floors[i + 1]}
              mode={mode}
              shadowOnly={hidden}
              interactive={editing && !walking && !hidden && (all || i === active)}
              roof={closed ? 'solid' : sun.on ? 'shadow' : 'none'}
              // Đồ đạc ở tầng đã bị sàn tầng trên che kín thì khỏi vẽ, trừ cầu thang và đồ ngoài sân.
              furnished={all || i === active}
            />
          </group>
        )
      })}
      <Placement />
    </>
  )
}

const FloorModel = memo(function FloorModel({ plan, index, below, above, mode, shadowOnly, interactive, roof, furnished }: {
  plan: Plan
  index: number
  below?: Plan
  above?: Plan
  mode: WallMode
  shadowOnly: boolean
  interactive: boolean
  roof: Roof
  furnished: boolean
}) {
  const isActive = useStore((s) => s.floor === index)
  const chosen = useStore((s) => s.selection)
  const selection = isActive ? chosen : null
  const { shapes, rooms } = derive(plan)
  const voids = stairVoids(below)
  const fills = junctionFills(plan, shapes)

  const openings = useMemo(() => {
    const byWall = new Map<string, Opening[]>()
    for (const o of plan.openings) byWall.set(o.wallId, [...(byWall.get(o.wallId) ?? []), o])
    return byWall
  }, [plan.openings])

  const slab = useGeometry(
    () => prismGeometry([...shapes.values()].map((s) => ({ poly: s.outline, z0: -SLAB, z1: -1 })), -1),
    [shapes],
  )
  // Từ tầng hai trở lên, dưới mỗi phòng là một tấm sàn dày làm trần cho tầng dưới.
  const plate = useGeometry(
    () =>
      prismGeometry(
        index ? rooms.flatMap((r) => convexPieces(r.outline, r.holes, voids)).map((poly) => ({ poly, z0: -SLAB, z1: -6 })) : [],
        -1,
      ),
    [rooms, voids, index],
  )
  const hiddenOr = <T,>(m: T) => (shadowOnly ? materials.hidden : m)

  return (
    <>
      <mesh geometry={slab} material={hiddenOr(index ? materials.ceiling : materials.slab)} castShadow receiveShadow raycast={noRaycast} />
      {index > 0 && (
        <mesh geometry={plate} material={hiddenOr(materials.ceiling)} castShadow receiveShadow raycast={noRaycast} />
      )}
      {!shadowOnly &&
        rooms.map((r) => (
          <Floor
            key={r.label.id}
            room={r}
            voids={voids}
            selected={selection?.type === 'room' && selection.id === r.label.id}
            onPick={interactive ? index : null}
          />
        ))}
      {[...shapes.values()].map((shape) => (
        <WallModel
          key={shape.wall.id}
          shape={shape}
          floor={index}
          openings={openings.get(shape.wall.id) ?? NONE}
          fills={fills.get(shape.wall.id) ?? NO_PRISMS}
          rooms={rooms}
          facade={plan.facade}
          mode={mode}
          shadowOnly={shadowOnly}
          onPick={interactive ? index : null}
          selected={selection?.type === 'wall' && selection.id === shape.wall.id}
          selectedOpening={selection?.type === 'opening' ? selection.id : null}
        />
      ))}
      {roof !== 'none' && (
        <>
          <Ceiling plan={plan} above={above} visible={roof === 'solid' && !shadowOnly} />
          <RoofModel plan={plan} above={above} visible={roof === 'solid' && !shadowOnly} />
        </>
      )}
      {!shadowOnly && <Turf plan={plan} />}
      {!shadowOnly && (
        <FurnitureLayer plan={plan} index={index} voids={voids} mode={mode} interactive={interactive} stairsOnly={!furnished} />
      )}
    </>
  )
})

/** Mái bằng trên những phòng trong nhà chưa có tầng trên che. */
function Ceiling({ plan, above, visible }: { plan: Plan; above?: Plan; visible: boolean }) {
  const lower = derive(plan)
  const upper = above && derive(above)
  const holes = stairVoids(plan)
  const geometry = useGeometry(() => {
    const cuts = upper
      ? [...upper.rooms.flatMap((r) => convexPieces(r.outline, r.holes)), ...[...upper.shapes.values()].flatMap((s) => convexPieces(s.outline))]
      : []
    const z0 = clearHeight(plan)
    const { rooms: inside, walls } = sheltered(plan)
    const pieces = [
      ...inside.flatMap((r) => convexPieces(r.outline, r.holes, upper ? [...cuts, ...holes] : cuts)),
      ...walls.flatMap((s) => convexPieces(s.outline, [], cuts)),
      ...[...junctionFills(plan, lower.shapes).values()].flat().flatMap((p) => convexPieces(p.poly, [], cuts)),
    ]
    return prismGeometry(pieces.map((poly) => ({ poly, z0, z1: z0 + SLAB })), z0 + SLAB)
  }, [lower, upper, holes, plan.labels])
  // Thứ tự theo WALL_FACES: mặt dưới và cạnh, rồi mặt trên.
  return <mesh geometry={geometry} material={visible ? [materials.ceiling, materials.slab] : materials.hidden} castShadow receiveShadow raycast={noRaycast} />
}

function Floor({ room, voids, selected, onPick }: {
  room: Room
  voids: Vec[][]
  selected: boolean
  onPick: number | null
}) {
  const material = useFloorMaterial(floorOf(room.label))
  const geometry = useGeometry(() => floorGeometry(room.outline, room.holes, voids), [room, voids])
  const outline = useMemo(
    () => [...room.outline, room.outline[0]].map((p): [number, number, number] => [p.x * M, 0.02, p.y * M]),
    [room],
  )
  return (
    <>
      <mesh
        geometry={geometry}
        material={material}
        receiveShadow
        onClick={onPick === null ? undefined : (e) => pick(e, onPick, { type: 'room', id: room.label.id })}
      />
      {selected && <Line points={outline} color="#f0a51f" lineWidth={4} />}
    </>
  )
}

const WallModel = memo(function WallModel({ shape, floor, openings, fills, rooms, facade, mode, shadowOnly, onPick, selected, selectedOpening }: {
  shape: WallShape
  floor: number
  openings: Opening[]
  /** Những mẩu tường nằm trên đầu lan can nối vào tường này. */
  fills: Prism[]
  rooms: Room[]
  facade?: string
  mode: WallMode
  shadowOnly: boolean
  /** Số thứ tự tầng để chọn khi bấm; null là không bấm được. */
  onPick: number | null
  selected: boolean
  selectedOpening: string | null
}) {
  const invalidate = useThree((s) => s.invalidate)
  const top = Math.min(shape.wall.height, mode === 'cut' ? CUT_HEIGHT : Infinity)
  const stubTop = Math.min(STUB_HEIGHT, top)
  // Khi xem nắng, phần tường bị cắt bỏ vẫn phải che nắng như thật.
  const shades = useStore((s) => s.sun.on) && top < shape.wall.height
  // Kéo một cửa thì mọi tường đều nhận mảng cửa mới, nên so theo nội dung.
  const key = openings.map((o) => [o.offset, o.width, o.sill, o.height].join()).join(';')
  const prisms = (cut: number) => [
    ...wallPrisms(shape, openings, cut),
    ...fills.filter((p) => p.z0 < cut).map((p) => ({ ...p, z1: Math.min(p.z1, cut) })),
  ]
  const full = useGeometry(() => prismGeometry(prisms(top), top, left(shape.dir)), [shape, key, fills, top])
  const shade = useGeometry(
    () => prismGeometry(shades ? prisms(Infinity).filter((p) => p.z1 > top).map((p) => ({ ...p, z0: Math.max(p.z0, top) })) : [], -1),
    [shape, key, fills, top, shades],
  )
  const stub = useGeometry(() => prismGeometry(wallPrisms(shape, openings, stubTop), stubTop, left(shape.dir)), [shape, key, stubTop])

  const facing = useMemo((): { mid: Vec; normal: Vec } | null => {
    const normal = outwardNormal(shape, rooms)
    return normal && { mid: lerp(shape.a, shape.b, 0.5), normal }
  }, [shape, rooms])

  const wall = useRef<Mesh>(null)
  const base = useRef<Mesh>(null)
  const parts = useRef<Group>(null)
  const hidden = useRef(false)

  const sides = useMemo(() => sideRooms(shape, rooms), [shape, rooms])
  const outside = isOutdoors(sides.left) === isOutdoors(sides.right) ? 0 : isOutdoors(sides.left) ? 1 : -1
  const paint = (room: Room | null) => paintMaterial(room?.label.paint ?? (isOutdoors(room) ? facade : undefined))
  // Thứ tự theo WALL_FACES: má cửa, mặt trên, mặt trái, mặt phải.
  const skin = selected
    ? Array(4).fill(materials.selected)
    : [materials.wall, mode === 'full' ? paintMaterial(facade) : materials.cap, paint(sides.left), paint(sides.right)]

  useFrame(({ camera }) => {
    if (!wall.current || !base.current || !parts.current) return
    const { x, z } = camera.position
    hidden.current =
      shadowOnly ||
      (mode === 'auto' &&
        !!facing &&
        (x - facing.mid.x * M) * facing.normal.x + (z - facing.mid.y * M) * facing.normal.y > 0)
    wall.current.material = hidden.current ? Array(4).fill(materials.hidden) : skin
    base.current.material = skin
    base.current.visible = hidden.current && !shadowOnly
    parts.current.visible = !hidden.current
  })
  // Đổi vật liệu khi chọn không tự kích hoạt vẽ lại, nên phải yêu cầu.
  useEffect(() => invalidate())

  const select = (e: ThreeEvent<MouseEvent>) => onPick !== null && pick(e, onPick, { type: 'wall', id: shape.wall.id })
  return (
    <>
      <mesh ref={wall} geometry={full} castShadow receiveShadow onClick={onPick === null ? undefined : (e) => !hidden.current && select(e)} />
      <mesh ref={base} geometry={stub} receiveShadow onClick={onPick === null ? undefined : (e) => hidden.current && select(e)} />
      {shades && <mesh geometry={shade} material={materials.hidden} castShadow raycast={noRaycast} />}
      <group ref={parts}>
        {openings.map((o) => (
          <group key={o.id} onClick={onPick === null ? undefined : (e) => !hidden.current && pick(e, onPick, { type: 'opening', id: o.id })}>
            <OpeningModel o={o} shape={shape} top={top} outside={outside} floor={floor} selected={selectedOpening === o.id} />
          </group>
        ))}
      </group>
    </>
  )
})
