import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode } from 'react'
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, type Group, type Material } from 'three'
import type { Opening } from '../model/types'
import type { WallShape } from '../model/walls'
import { M, useGeometry } from './geometry'
import { elevations } from '../model/storeys'
import { useStore } from '../store'
import { useWalker } from '../walker'
import { leafMaterial, materials, trimMaterial } from './materials'
import { boxUv, limb, move } from './shapes'

type Surface = 'frame' | 'leaf' | 'metal' | 'glass' | 'paper'
type Triple = [number, number, number]
interface Block {
  surface: Surface
  /** Tâm và kích thước theo mm: dọc tường, lên cao, ngang tường. */
  at: Triple
  size: Triple
  /** Khối thuộc một cánh cửa động; tọa độ khi đó tính từ gốc của cánh. */
  leaf?: Leaf
  /** Thanh tròn nối hai điểm thay cho hộp, dùng cho tay nắm. */
  bar?: { from: Triple; to: Triple; r: number }
}
/** Cánh quay quanh bản lề tại (x, z), hoặc trượt một quãng `slide` dọc tường. */
interface Leaf {
  x: number
  z: number
  angle: number
  slide: number
}

const FRAME = 50
const LEAF = 40
/** Cánh mở hé vừa đủ để thấy hướng mở mà không che lối đi. */
const OPEN_ANGLE = 1.25

/** Số ô chia đều một chiều sao cho mỗi ô gần bằng `size`. */
const split = (length: number, size: number) => Math.max(1, Math.round(length / size))

/**
 * Các khối của khung, cánh và kính. `top` là cao độ mà tường bị cắt hoặc kết thúc;
 * `outside` là phía ngoài trời của tường: 1 bên trái, -1 bên phải, 0 nếu không có.
 */
function openingBlocks(o: Opening, t: number, top: number, outside: number): { blocks: Block[]; leaves: Leaf[] } {
  const x0 = o.offset - o.width / 2
  const x1 = o.offset + o.width / 2
  const z1 = Math.min(o.sill + o.height, top)
  const h = z1 - o.sill
  if (o.style === 'open' || h <= 0) return { blocks: [], leaves: [] }
  const whole = z1 === o.sill + o.height
  const mid = o.sill + h / 2
  const leafH = h - (whole ? FRAME : 0)
  const blocks: Block[] = []
  const leaves: Leaf[] = []
  const add = (surface: Surface, at: Triple, size: Triple, leaf?: Leaf) => {
    if (size.every((n) => n > 0)) blocks.push({ surface, at, size, leaf })
  }
  const rod = (from: Triple, to: Triple, r: number, leaf?: Leaf) => blocks.push({ surface: 'metal', at: from, size: [r, r, r], leaf, bar: { from, to, r } })

  /** Phần lòng cánh: kính trơn, kính chia ô, giấy shoji hoặc các lá chớp. */
  const fill = (from: number, to: number, bottom: number, upTo: number, z: number, turn?: Leaf) => {
    const [w, tall] = [to - from, upTo - bottom]
    const [cx, cy] = [(from + to) / 2, (bottom + upTo) / 2]
    if (o.pattern === 'louver') {
      const count = split(tall, 85)
      for (let i = 0; i < count; i++) add('leaf', [cx, bottom + (tall * (i + 0.5)) / count, z], [w, (tall / count) * 0.72, 22], turn)
      return
    }
    const paper = o.pattern === 'shoji'
    add(paper ? 'paper' : 'glass', [cx, cy, z], [w, tall, 8], turn)
    if (!o.pattern) return
    const [bar, cw, ch] = paper ? [14, 230, 300] : [26, 380, 450]
    const [cols, rows] = [split(w, cw), split(tall, ch)]
    for (let i = 1; i < cols; i++) add('frame', [from + (w * i) / cols, cy, z], [bar, tall, 22], turn)
    for (let i = 1; i < rows; i++) add('frame', [cx, bottom + (tall * i) / rows, z], [w, bar, 22], turn)
  }
  const swing = (hinge: number, toward: 1 | -1, width: number) => {
    const turn: Leaf = { x: hinge, z: o.side * (t / 2 - LEAF / 2), angle: -toward * o.side * OPEN_ANGLE, slide: 0 }
    leaves.push(turn)
    const middle = (toward * width) / 2
    if (o.pattern && leafH > 400) {
      // Cánh có pa-nô ở chân, phía trên là kính chia ô, giấy hoặc lá chớp.
      const foot = o.pattern === 'louver' ? 160 : Math.min(700, leafH * 0.35)
      const edge = 90
      add('leaf', [middle, foot / 2, 0], [width - 6, foot, LEAF], turn)
      add('leaf', [middle, leafH - 12 - edge / 2, 0], [width - 6, edge, LEAF], turn)
      for (const s of [-1, 1]) add('leaf', [middle + (s * (width - 6 - edge)) / 2, leafH / 2, 0], [edge, leafH - 12, LEAF], turn)
      fill(middle - width / 2 + edge, middle + width / 2 - edge, foot, leafH - 12 - edge, 0, turn)
    } else {
      add('leaf', [middle, leafH / 2, 0], [width - 6, leafH - 12, LEAF], turn)
      // Hai pa-nô nổi trên mỗi mặt cánh, viền giật cấp để bắt bóng.
      const panel = width - 220
      if (panel > 150 && leafH > 1500)
        for (const [from, to] of [[130, 880], [1080, leafH - 140]])
          for (const [inset, out] of [[0, 10], [28, 3], [52, 14]])
            add(inset === 28 ? 'frame' : 'leaf', [middle, (from + to) / 2, 0], [panel - inset * 2, to - from - inset * 2, LEAF + out], turn)
    }
    if (leafH > 1000) {
      const x = toward * (width - 62)
      for (const s of [-1, 1]) {
        const z = s * (LEAF / 2)
        add('metal', [x, 985, z + s * 4], [38, 190, 8], turn)
        rod([x, 1015, z], [x, 1015, z + s * 52], 9, turn)
        rod([x + toward * 6, 1015, z + s * 50], [x - toward * 118, 1015, z + s * 50], 9, turn)
      }
      for (const y of [220, leafH / 2, leafH - 220]) rod([0, y - 50, o.side * 18], [0, y + 50, o.side * 18], 8, turn)
    }
  }
  const pane = (from: number, to: number, z: number, leaf?: Leaf) => {
    const bottom = o.sill + (o.kind === 'window' ? FRAME : 0)
    const paneTop = z1 - (whole ? FRAME : 0)
    const c = (bottom + paneTop) / 2
    const ph = paneTop - bottom
    const w = to - from
    fill(from + 40, to - 40, bottom + 40, paneTop - (whole ? 40 : 0), z, leaf)
    add('frame', [from + 20, c, z], [40, ph, 36], leaf)
    add('frame', [to - 20, c, z], [40, ph, 36], leaf)
    add('frame', [(from + to) / 2, bottom + 20, z], [w, 40, 36], leaf)
    if (whole) add('frame', [(from + to) / 2, paneTop - 20, z], [w, 40, 36], leaf)
    if (o.kind === 'door' && ph > 1300) for (const s of [-1, 1]) rod([to - 20, 900, z + s * 32], [to - 20, 1200, z + s * 32], 9, leaf)
  }

  add('frame', [x0 + FRAME / 2, mid, 0], [FRAME, h, t + 24])
  add('frame', [x1 - FRAME / 2, mid, 0], [FRAME, h, t + 24])
  if (whole) add('frame', [o.offset, z1 - FRAME / 2, 0], [o.width, FRAME, t + 24])
  if (o.kind === 'window') add('frame', [o.offset, o.sill + FRAME / 2, 0], [o.width, FRAME, t + 60])

  if (o.shutters && o.kind === 'window' && outside && whole) {
    const w = o.width / 2
    const z = outside * (t / 2 + 34)
    for (const s of [-1, 1]) {
      const x = o.offset + s * (o.width / 2 + w / 2 + 20)
      for (const e of [-1, 1]) add('leaf', [x + e * (w / 2 - 35), mid, z], [70, h, 40])
      for (const y of [o.sill + 45, mid, z1 - 45]) add('leaf', [x, y, z], [w, 90, 40])
      const slats = split(h, 90)
      for (let i = 0; i < slats; i++) add('leaf', [x, o.sill + (h * (i + 0.5)) / slats, z], [w - 140, (h / slats) * 0.7, 22])
    }
  }

  const inner0 = x0 + FRAME
  const inner1 = x1 - FRAME
  if (o.style === 'sliding') {
    let first: Leaf | undefined
    if (o.kind === 'door') leaves.push((first = { x: 0, z: 0, angle: 0, slide: o.offset - inner0 - 60 }))
    pane(inner0, o.offset + 20, -20, first)
    pane(o.offset - 20, inner1, 20)
  } else if (o.style === 'single') {
    if (o.hinge === 'a') swing(inner0, 1, inner1 - inner0)
    else swing(inner1, -1, inner1 - inner0)
  } else {
    swing(inner0, 1, o.offset - inner0)
    swing(inner1, -1, inner1 - o.offset)
  }
  return { blocks, leaves }
}

const SOLID: Surface[] = ['frame', 'leaf', 'metal']

/** Gộp các khối thành một lưới, mỗi loại bề mặt một nhóm. */
function mergeBlocks(blocks: Block[], surfaces: Surface[]): BufferGeometry {
  const out = new BufferGeometry()
  const [position, normal, uv]: number[][] = [[], [], []]
  surfaces.forEach((surface, i) => {
    const from = position.length / 3
    blocks.forEach((b, k) => {
      if (b.surface !== surface) return
      const box = b.bar ? limb(b.bar.from, b.bar.to, b.bar.r, b.bar.r, 10) : move(boxUv(new BoxGeometry(...b.size).toNonIndexed(), b.size, k), ...b.at)
      for (const n of box.getAttribute('position').array) position.push(n * M)
      for (const n of box.getAttribute('normal').array) normal.push(n)
      for (const n of box.getAttribute('uv').array) uv.push(n)
      box.dispose()
    })
    const count = position.length / 3 - from
    if (count) out.addGroup(from, count, i)
  })
  out.setAttribute('position', new Float32BufferAttribute(position, 3))
  out.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  out.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return out
}

const CLEAR: Surface[] = ['glass', 'paper']
const CLEAR_MATERIALS = [materials.glass, materials.paper]
const SELECTED = SOLID.map(() => materials.selected)
/** Lại gần chừng này (mm) thì cửa mở ra. */
const NEAR = 1500

export function OpeningModel({ o, shape, top, outside, floor, selected }: {
  o: Opening
  shape: WallShape
  top: number
  /** Phía ngoài trời của tường: 1 bên trái, -1 bên phải, 0 nếu không có. */
  outside: number
  floor: number
  selected: boolean
}) {
  const trim = useStore((s) => s.project.trim)
  const { blocks, leaves } = useMemo(() => openingBlocks(o, shape.wall.thickness, top, outside), [o, shape.wall.thickness, top, outside])
  const fixed = useMemo(() => blocks.filter((b) => !b.leaf), [blocks])
  if (!blocks.length) return null
  const skin = selected ? SELECTED : [trimMaterial(trim), leafMaterial(trim), materials.metal]
  return (
    <group position={[shape.a.x * M, 0, shape.a.y * M]} rotation-y={-Math.atan2(shape.dir.y, shape.dir.x)}>
      <Blocks blocks={fixed} skin={skin} />
      {leaves.map((leaf, i) => (
        <DoorLeaf key={i} leaf={leaf} o={o} shape={shape} floor={floor}>
          <Blocks blocks={blocks.filter((b) => b.leaf === leaf)} skin={skin} />
        </DoorLeaf>
      ))}
    </group>
  )
}

function Blocks({ blocks, skin }: { blocks: Block[]; skin: Material[] }) {
  // Danh sách khối được lọc lại mỗi lần vẽ, nên so theo từng khối.
  const solid = useGeometry(() => mergeBlocks(blocks, SOLID), blocks.length ? [blocks[0], blocks.length] : [null, 0])
  const glass = useGeometry(() => mergeBlocks(blocks, CLEAR), blocks.length ? [blocks[0], blocks.length] : [null, 0])
  return (
    <>
      <mesh geometry={solid} material={skin} castShadow receiveShadow />
      {glass.groups.length > 0 && <mesh geometry={glass} material={CLEAR_MATERIALS} />}
    </>
  )
}

/** Khi xem nhà thì cánh hé mở; khi đi dạo thì cửa khép và tự mở lúc người đi tới. */
function DoorLeaf({ leaf, o, shape, floor, children }: { leaf: Leaf; o: Opening; shape: WallShape; floor: number; children: ReactNode }) {
  const group = useRef<Group>(null)
  const open = useRef<number | null>(null)
  const { gl, invalidate } = useThree()
  const base = useStore((s) => elevations(s.project)[floor] ?? 0)
  const center = { x: shape.a.x + shape.dir.x * o.offset, y: shape.a.y + shape.dir.y * o.offset }
  useFrame((_, delta) => {
    const walking = useStore.getState().walking
    const { x, y, z } = useWalker.getState()
    const near = Math.hypot(x - center.x, y - center.y) < NEAR + o.width / 4 && Math.abs(z - base) < 1200
    const goal = walking ? (near ? 1 : 0) : leaf.slide ? 0 : 1
    const now = open.current
    const next = now === null || !walking ? goal : now + Math.sign(goal - now) * Math.min(Math.abs(goal - now), Math.min(delta, 0.05) * 1.7)
    if (next === now || !group.current) return
    open.current = next
    const eased = next * next * (3 - 2 * next)
    group.current.rotation.y = leaf.angle * eased
    group.current.position.x = (leaf.x + leaf.slide * eased) * M
    gl.shadowMap.needsUpdate = true
    invalidate()
  })
  return <group ref={group} position={[leaf.x * M, 0, leaf.z * M]}>{children}</group>
}
