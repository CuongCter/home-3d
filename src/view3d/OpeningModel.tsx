import { useMemo } from 'react'
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Matrix4 } from 'three'
import type { Opening } from '../model/types'
import type { WallShape } from '../model/walls'
import { M, useGeometry } from './geometry'
import { useStore } from '../store'
import { leafMaterial, materials, trimMaterial } from './materials'

type Surface = 'frame' | 'leaf' | 'metal' | 'glass' | 'paper'
type Triple = [number, number, number]
interface Block {
  surface: Surface
  /** Tâm và kích thước theo mm: dọc tường, lên cao, ngang tường. */
  at: Triple
  size: Triple
  /** Cánh cửa mở: quay quanh trục đứng đặt tại bản lề. */
  turn?: { x: number; z: number; angle: number }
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
function openingBlocks(o: Opening, t: number, top: number, outside: number): Block[] {
  const x0 = o.offset - o.width / 2
  const x1 = o.offset + o.width / 2
  const z1 = Math.min(o.sill + o.height, top)
  const h = z1 - o.sill
  if (o.style === 'open' || h <= 0) return []
  const whole = z1 === o.sill + o.height
  const mid = o.sill + h / 2
  const leafH = h - (whole ? FRAME : 0)
  const blocks: Block[] = []
  const add = (surface: Surface, at: Triple, size: Triple, turn?: Block['turn']) => {
    if (size.every((n) => n > 0)) blocks.push({ surface, at, size, turn })
  }

  /** Phần lòng cánh: kính trơn, kính chia ô, giấy shoji hoặc các lá chớp. */
  const fill = (from: number, to: number, bottom: number, upTo: number, z: number, turn?: Block['turn']) => {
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
    const turn = { x: hinge, z: o.side * (t / 2 - LEAF / 2), angle: -toward * o.side * OPEN_ANGLE }
    const middle = (toward * width) / 2
    if (o.pattern && leafH > 400) {
      // Cánh có pa-nô ở chân, phía trên là kính chia ô, giấy hoặc lá chớp.
      const foot = o.pattern === 'louver' ? 160 : Math.min(700, leafH * 0.35)
      const edge = 90
      add('leaf', [middle, foot / 2, 0], [width - 6, foot, LEAF], turn)
      add('leaf', [middle, leafH - 12 - edge / 2, 0], [width - 6, edge, LEAF], turn)
      for (const s of [-1, 1]) add('leaf', [middle + (s * (width - 6 - edge)) / 2, leafH / 2, 0], [edge, leafH - 12, LEAF], turn)
      fill(middle - width / 2 + edge, middle + width / 2 - edge, foot, leafH - 12 - edge, 0, turn)
    } else add('leaf', [middle, leafH / 2, 0], [width - 6, leafH - 12, LEAF], turn)
    if (leafH > 1000) add('metal', [toward * (width - 70), 1000, 0], [24, 130, LEAF + 70], turn)
  }
  const pane = (from: number, to: number, z: number) => {
    const bottom = o.sill + (o.kind === 'window' ? FRAME : 0)
    const paneTop = z1 - (whole ? FRAME : 0)
    const c = (bottom + paneTop) / 2
    const ph = paneTop - bottom
    const w = to - from
    fill(from + 40, to - 40, bottom + 40, paneTop - (whole ? 40 : 0), z)
    add('frame', [from + 20, c, z], [40, ph, 36])
    add('frame', [to - 20, c, z], [40, ph, 36])
    add('frame', [(from + to) / 2, bottom + 20, z], [w, 40, 36])
    if (whole) add('frame', [(from + to) / 2, paneTop - 20, z], [w, 40, 36])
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
    pane(inner0, o.offset + 20, -20)
    pane(o.offset - 20, inner1, 20)
  } else if (o.style === 'single') {
    if (o.hinge === 'a') swing(inner0, 1, inner1 - inner0)
    else swing(inner1, -1, inner1 - inner0)
  } else {
    swing(inner0, 1, o.offset - inner0)
    swing(inner1, -1, inner1 - o.offset)
  }
  return blocks
}

const SOLID: Surface[] = ['frame', 'leaf', 'metal']
const unitBox = new BoxGeometry(1, 1, 1).toNonIndexed()

/** Gộp các khối thành một lưới, mỗi loại bề mặt một nhóm. */
function mergeBlocks(blocks: Block[], surfaces: Surface[]): BufferGeometry {
  const out = new BufferGeometry()
  const position: number[] = []
  const normal: number[] = []
  surfaces.forEach((surface, i) => {
    const from = position.length / 3
    for (const b of blocks.filter((x) => x.surface === surface)) {
      const m = new Matrix4()
      if (b.turn) m.makeTranslation(b.turn.x, 0, b.turn.z).multiply(new Matrix4().makeRotationY(b.turn.angle))
      m.multiply(new Matrix4().makeTranslation(...b.at)).multiply(new Matrix4().makeScale(...b.size))
      const box = unitBox.clone().applyMatrix4(m)
      for (const n of box.getAttribute('position').array) position.push(n * M)
      normal.push(...box.getAttribute('normal').array)
      box.dispose()
    }
    const count = position.length / 3 - from
    if (count) out.addGroup(from, count, i)
  })
  out.setAttribute('position', new Float32BufferAttribute(position, 3))
  out.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  return out
}

const CLEAR: Surface[] = ['glass', 'paper']
const CLEAR_MATERIALS = [materials.glass, materials.paper]
const SELECTED = SOLID.map(() => materials.selected)

export function OpeningModel({ o, shape, top, outside, selected }: {
  o: Opening
  shape: WallShape
  top: number
  /** Phía ngoài trời của tường: 1 bên trái, -1 bên phải, 0 nếu không có. */
  outside: number
  selected: boolean
}) {
  const trim = useStore((s) => s.project.trim)
  const blocks = useMemo(() => openingBlocks(o, shape.wall.thickness, top, outside), [o, shape.wall.thickness, top, outside])
  const solid = useGeometry(() => mergeBlocks(blocks, SOLID), [blocks])
  const glass = useGeometry(() => mergeBlocks(blocks, CLEAR), [blocks])
  if (!blocks.length) return null
  return (
    <group position={[shape.a.x * M, 0, shape.a.y * M]} rotation-y={-Math.atan2(shape.dir.y, shape.dir.x)}>
      <mesh geometry={solid} material={selected ? SELECTED : [trimMaterial(trim), leafMaterial(trim), materials.metal]} castShadow receiveShadow />
      {glass.groups.length > 0 && <mesh geometry={glass} material={CLEAR_MATERIALS} />}
    </group>
  )
}
