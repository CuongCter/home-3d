import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, MeshStandardMaterial, SphereGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { partsOf, slotColor, type Part, type Slot } from '../model/catalog'
import { M } from './geometry'

function partGeometry(p: Part): BufferGeometry {
  let g: BufferGeometry
  if (p.shape === 'box') g = new BoxGeometry(p.w, p.h, p.d)
  else if (p.shape === 'soft') g = new RoundedBoxGeometry(p.w, p.h, p.d, 2, Math.min(45, Math.min(p.w, p.h, p.d) * 0.45))
  else if (p.shape === 'ball') g = new SphereGeometry(0.5, 18, 12).scale(p.w, p.h, p.d)
  else {
    g = new CylinderGeometry(0.5 * (p.taper ?? 1), 0.5, 1, 24)
    if (p.lying) g.rotateZ(Math.PI / 2)
    g.scale(p.w, p.h, p.d)
  }
  if (p.slope) {
    const at = g.getAttribute('position')
    for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) + p.slope.rise * (p.slope.axis === 'x' ? at.getX(i) : at.getZ(i)))
  }
  g.translate(p.x, p.z + p.h / 2, p.y).scale(M, M, M)
  const flat = g.index ? g.toNonIndexed() : g
  if (flat !== g) g.dispose()
  if (p.slope) flat.computeVertexNormals()
  return flat
}

export interface FurnitureMesh {
  /** Mọi khối của món đồ gộp thành một lưới, màu ghi vào từng đỉnh nên chỉ cần rất ít lệnh vẽ. */
  solid: BufferGeometry
  materials: MeshStandardMaterial[]
  /** Kính tách riêng vì không đổ bóng. */
  glass: BufferGeometry | null
}

const surface = (roughness: number, metalness = 0) => new MeshStandardMaterial({ vertexColors: true, roughness, metalness })
const SURFACES = { matte: surface(0.78), metal: surface(0.35, 0.5) }
/** Chao đèn tự sáng nhẹ. */
const GLOW = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, emissive: slotColor('glow', ''), emissiveIntensity: 0.45 })
const surfaceOf = (slot: Slot) => (slot === 'glow' ? GLOW : slot === 'metal' ? SURFACES.metal : SURFACES.matte)

export function furnitureGeometry(type: string, w: number, d: number, h: number, main: string, flip?: boolean): FurnitureMesh {
  const bySurface = new Map<MeshStandardMaterial, Part[]>()
  const glass: Part[] = []
  for (const p of partsOf({ type, w, d, h, flip })) {
    if (p.slot === 'glass') glass.push(p)
    else {
      const m = surfaceOf(p.slot)
      bySurface.set(m, [...(bySurface.get(m) ?? []), p])
    }
  }
  return {
    solid: merge([...bySurface.values()], main),
    materials: [...bySurface.keys()],
    glass: glass.length ? merge([glass], main) : null,
  }
}

function merge(groups: Part[][], main: string): BufferGeometry {
  const pieces = groups.map((parts) => parts.map((p) => ({ geometry: partGeometry(p), color: new Color(slotColor(p.slot, main)) })))
  const total = pieces.flat().reduce((n, p) => n + p.geometry.getAttribute('position').count, 0)
  const [position, normal, color] = [new Float32Array(total * 3), new Float32Array(total * 3), new Float32Array(total * 3)]
  const out = new BufferGeometry()
  let at = 0
  pieces.forEach((parts, i) => {
    const from = at
    for (const p of parts) {
      const count = p.geometry.getAttribute('position').count
      position.set(p.geometry.getAttribute('position').array, at * 3)
      normal.set(p.geometry.getAttribute('normal').array, at * 3)
      for (let v = at; v < at + count; v++) p.color.toArray(color, v * 3)
      at += count
      p.geometry.dispose()
    }
    out.addGroup(from, at - from, i)
  })
  out.setAttribute('position', new Float32BufferAttribute(position, 3))
  out.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  out.setAttribute('color', new Float32BufferAttribute(color, 3))
  return out
}
