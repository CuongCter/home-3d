import { useMemo } from 'react'
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Matrix4 } from 'three'
import type { Opening } from '../model/types'
import type { WallShape } from '../model/walls'
import { M, useGeometry } from './geometry'
import { materials } from './materials'

type Surface = 'frame' | 'leaf' | 'metal' | 'glass'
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

/** Các khối của khung, cánh và kính. `top` là cao độ mà tường bị cắt hoặc kết thúc. */
function openingBlocks(o: Opening, t: number, top: number): Block[] {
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

  const swing = (hinge: number, toward: 1 | -1, width: number) => {
    const turn = { x: hinge, z: o.side * (t / 2 - LEAF / 2), angle: -toward * o.side * OPEN_ANGLE }
    add('leaf', [(toward * width) / 2, leafH / 2, 0], [width - 6, leafH - 12, LEAF], turn)
    if (leafH > 1000) add('metal', [toward * (width - 70), 1000, 0], [24, 130, LEAF + 70], turn)
  }
  const pane = (from: number, to: number, z: number) => {
    const bottom = o.sill + (o.kind === 'window' ? FRAME : 0)
    const paneTop = z1 - (whole ? FRAME : 0)
    const c = (bottom + paneTop) / 2
    const ph = paneTop - bottom
    const w = to - from
    add('glass', [(from + to) / 2, c, z], [w, ph, 8])
    add('frame', [from + 20, c, z], [40, ph, 36])
    add('frame', [to - 20, c, z], [40, ph, 36])
    add('frame', [(from + to) / 2, bottom + 20, z], [w, 40, 36])
    if (whole) add('frame', [(from + to) / 2, paneTop - 20, z], [w, 40, 36])
  }

  add('frame', [x0 + FRAME / 2, mid, 0], [FRAME, h, t + 24])
  add('frame', [x1 - FRAME / 2, mid, 0], [FRAME, h, t + 24])
  if (whole) add('frame', [o.offset, z1 - FRAME / 2, 0], [o.width, FRAME, t + 24])
  if (o.kind === 'window') add('frame', [o.offset, o.sill + FRAME / 2, 0], [o.width, FRAME, t + 60])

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

const PLAIN = SOLID.map((s) => materials[s])
const SELECTED = SOLID.map(() => materials.selected)

export function OpeningModel({ o, shape, top, selected }: { o: Opening; shape: WallShape; top: number; selected: boolean }) {
  const blocks = useMemo(() => openingBlocks(o, shape.wall.thickness, top), [o, shape.wall.thickness, top])
  const solid = useGeometry(() => mergeBlocks(blocks, SOLID), [blocks])
  const glass = useGeometry(() => mergeBlocks(blocks, ['glass']), [blocks])
  if (!blocks.length) return null
  return (
    <group position={[shape.a.x * M, 0, shape.a.y * M]} rotation-y={-Math.atan2(shape.dir.y, shape.dir.x)}>
      <mesh geometry={solid} material={selected ? SELECTED : PLAIN} castShadow receiveShadow />
      {glass.groups.length > 0 && <mesh geometry={glass} material={materials.glass} />}
    </group>
  )
}
