import { BufferGeometry, Color, Float32BufferAttribute, Vector3, type Material } from 'three'
import { FINISHES, partsOf, slotColor, type Part, type Slot } from '../model/catalog'
import { DETAILS, fanBlades } from './details'
import { foliageGeometry, frondGeometry } from './foliage'
import { M } from './geometry'
import { foliageMaterial, surface, waterMaterial, type SurfaceId } from './materials'
import { cushion, drum, lathe, limb, move, orb, ring, rock, slab, trunk, type Piece } from './shapes'

/** Phần do người dùng chọn màu được làm bằng gì; không có trong bảng là gỗ. */
const MADE_OF: Record<string, SurfaceId> = {
  sofa3: 'fabric', sofa2: 'fabric', sofaL: 'fabric', armchair: 'fabric', 'sofa-classic': 'fabric', zabuton: 'fabric', futon: 'fabric', office: 'fabric', parasol: 'fabric',
  curtain: 'fabric', rug: 'carpet', toilet: 'ceramic', tub: 'ceramic', shower: 'ceramic', washer: 'lacquer', fridge: 'steel', car: 'carpaint', motorbike: 'carpaint',
  pool: 'stone', pond: 'stone', lantern: 'stone', rocks: 'stone', stepping: 'stone', column: 'plaster', fireplace: 'plaster', plant: 'clay', lamp: 'fabric', chandelier: 'fabric',
}
const SOFT_IS_FABRIC = new Set(['chair', 'bed2', 'bed18', 'bed1', 'bed-canopy'])
const BEDDING = new Set(['bed2', 'bed18', 'bed1', 'bed-canopy', 'futon', 'lounger', 'daybed'])
const WORKTOP = new Set(['base', 'sink', 'stove', 'island'])
const PLANTS = new Set(['tree', 'palm', 'pine', 'bamboo', 'plant', 'hedge', 'flowers', 'rocks'])
const WOODY = new Set(FINISHES.slice(0, 2).map((f) => f.color))

function surfaceOf(type: string, slot: Slot, main: string): SurfaceId {
  switch (slot) {
    case 'main': case 'soft':
      if (slot === 'soft' && (SOFT_IS_FABRIC.has(type) || type === 'rug')) return type === 'rug' ? 'carpet' : 'fabric'
      // Gỗ mộc thì thấy vân, còn chọn màu khác thì là gỗ sơn.
      return MADE_OF[type] ?? (WOODY.has(main) ? 'wood' : 'lacquer')
    case 'wood': return PLANTS.has(type) || type === 'fireplace' ? 'bark' : 'wood'
    case 'white': case 'linen':
      if (BEDDING.has(type)) return 'fabric'
      return slot === 'linen' && WORKTOP.has(type) ? 'quartz' : type === 'chabudai' ? 'ceramic' : 'lacquer'
    case 'metal': return type === 'fireplace' ? 'mirror' : type === 'sofa-classic' || type === 'chandelier' || type === 'altar' ? 'brass' : 'steel'
    case 'dark': return type === 'sink' ? 'steel' : 'dark'
    case 'red': return 'lacquer'
    case 'glow': return 'glow'
    case 'stone': return 'stone'
    case 'paper': return 'paper'
    case 'glass': return 'mirror'
    case 'leaf': return 'cane'
    default: return 'lacquer'
  }
}
const colorOf = (type: string, slot: Slot, main: string): string => {
  if (slot === 'wood' && PLANTS.has(type)) return '#a08a70'
  if (slot === 'linen' && WORKTOP.has(type)) return '#f1eee6'
  if (slot === 'main' && type === 'fridge') return `#${new Color(main).lerp(new Color('#ffffff'), 0.45).getHexString()}`
  if (slot === 'leaf') return type === 'bamboo' ? '#7f9a4a' : '#2c4424'
  if (slot === 'metal' && surfaceOf(type, slot, main) === 'brass') return '#d0a85c'
  return slotColor(slot, main)
}

const isCanopy = (p: Part) => p.slot === 'leaf' && (p.shape === 'ball' || p.shape === 'soft') && p.h > 0
const isBloom = (type: string, p: Part) => type === 'flowers' && p.shape === 'ball' && p.slot !== 'leaf'

function pieceOf(type: string, p: Part, main: string, seed: number): Piece {
  const surfaceId = surfaceOf(type, p.slot, main)
  const cloth = surfaceId === 'fabric' || surfaceId === 'carpet'
  let g: BufferGeometry
  if (p.shape === 'box') g = slab(p.w, p.h, p.d, 5, seed)
  else if (p.shape === 'soft')
    g = cloth
      ? cushion(p.w, p.h, p.d, { radius: 70, puff: 0.22, wrinkle: BEDDING.has(type) ? 7 : 3, segments: BEDDING.has(type) ? 14 : 9, seed })
      : cushion(p.w, p.h, p.d, { radius: 45, segments: 6, seed })
  else if (type === 'fireplace' && p.shape === 'ball') {
    // Ngọn lửa đứng yên cho hình thu nhỏ; trong cảnh 3D là lửa thật.
    return { geometry: lathe([[0, 0], [p.w * 0.34, p.h * 0.12], [p.w * 0.4, p.h * 0.3], [p.w * 0.2, p.h * 0.66], [0, p.h * 1.1]], 1, 1, 14).translate(p.x, p.z, p.y), surface: 'glow', color: p.slot === 'red' ? '#ff6a1f' : '#ffb347' }
  } else if (p.shape === 'ball') g = p.slot === 'stone' ? rock(p.w, p.h, p.d, seed) : orb(p.w, p.h, p.d)
  else if (p.lying) {
    g = drum(p.h, p.w, p.d, p.taper).rotateZ(Math.PI / 2)
  } else g = drum(p.w, p.h, p.d, p.taper)
  if (p.slope) {
    const at = g.getAttribute('position')
    for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) + p.slope.rise * (p.slope.axis === 'x' ? at.getX(i) : at.getZ(i)))
    g.computeVertexNormals()
  }
  return { geometry: move(g, p.x, p.z + p.h / 2, p.y), surface: surfaceId, color: colorOf(type, p.slot, main) }
}

/** Tán thưa thì nhìn xuyên qua được, không cần lõi tối. */
const AIRY = new Set(['bamboo', 'plant', 'flowers', 'rocks'])

/** Thân, cành và phần lõi tối của tán cây. */
function treePieces(type: string, parts: Part[], main: string, far = false): Piece[] {
  const canopies = parts.filter((p) => isCanopy(p))
  const stems = parts.filter((p) => p.slot === 'wood')
  const bark = colorOf(type, 'wood', main)
  const out: Piece[] = []
  parts.forEach((p, i) => {
    if (p.slot === 'wood') out.push({ geometry: trunk(p.x, p.z, p.y, p.w / 2, p.h, p.taper ?? 0.8, i, p.z === 0), surface: 'bark', color: bark })
    else if (p.slot === 'leaf' && p.shape === 'cyl') {
      // Thân trúc có đốt.
      out.push(pieceOf(type, p, main, i))
      for (let y = 260; y < p.h - 100; y += 330) out.push({ geometry: move(ring(p.w / 2, 4, 6, 14).rotateX(Math.PI / 2), p.x, p.z + y, p.y), surface: 'cane', color: '#a9b878' })
    } else if (isCanopy(p)) {
      const k = p.shape === 'soft' ? 0.88 : 0.62
      const core = p.shape === 'soft' ? cushion(p.w * k, p.h * 0.94, p.d * k, { radius: 50, segments: 4, seed: i }) : orb(p.w * k, p.h * k, p.d * k, far ? 9 : 16)
      if (!AIRY.has(type)) out.push({ geometry: move(core, p.x, p.z + p.h * (p.shape === 'soft' ? 0.47 : 0.5), p.y), surface: 'rubber', color: '#2f4a22' })
    } else if (!isBloom(type, p)) out.push(pieceOf(type, p, main, i))
  })
  const stem = stems.at(-1)
  if (stem && type !== 'rocks')
    for (const c of canopies) {
      const top = stem.z + stem.h
      const y = Math.min(top - stem.h * 0.06, c.z + c.h * 0.25)
      const r = Math.max(5, stem.w * 0.2)
      const [mx, mz] = [stem.x + (c.x - stem.x) * 0.55, stem.y + (c.y - stem.y) * 0.55]
      const reach = c.z + c.h * 0.55
      const mid = y + (reach - y) * 0.42
      out.push({ geometry: limb([stem.x, y, stem.y], [mx, mid, mz], r * 1.25, r * 0.8), surface: 'bark', color: bark })
      out.push({ geometry: limb([mx, mid, mz], [c.x, reach, c.y], r * 0.8, r * 0.3), surface: 'bark', color: bark })
      for (const s of [-1, 1]) out.push({ geometry: limb([mx, mid, mz], [c.x + s * c.w * 0.27, reach + c.h * 0.08, c.y - s * c.d * 0.24], r * 0.5, r * 0.15, 6), surface: 'bark', color: bark })
    }
  return out
}

export interface FurnitureMesh {
  /** Mọi khối đặc gộp thành một lưới, mỗi loại bề mặt một nhóm, nên chỉ cần rất ít lệnh vẽ. */
  solid: BufferGeometry
  materials: Material[]
  /** Kính tách riêng vì không đổ bóng. */
  glass: BufferGeometry | null
  /** Lá, nước: mỗi lớp một vật liệu riêng. */
  layers: { geometry: BufferGeometry; material: Material; casts: boolean }[]
}

/** Cây cau: thân có ngấn, bẹ lá xanh và tán tàu lá rủ. */
function palm(parts: Part[], w: number): { pieces: Piece[]; leaves: BufferGeometry } {
  const [stem, sheath] = parts
  const pieces: Piece[] = [
    { geometry: trunk(0, 0, 0, stem.w / 2, stem.h, 0.7, 3), surface: 'bark', color: '#b3a68c' },
    { geometry: limb([0, sheath.z, 0], [0, sheath.z + sheath.h, 0], sheath.w / 2, sheath.w * 0.28, 14), surface: 'cane', color: '#8aa354' },
  ]
  for (let y = 180; y < stem.h - 60; y += 170) pieces.push({ geometry: move(ring(stem.w * (0.5 - 0.15 * (y / stem.h)), 5, 5, 16).rotateX(Math.PI / 2), 0, y, 0), surface: 'bark', color: '#8f8268' })
  return { pieces, leaves: frondGeometry(new Vector3(0, sheath.z + sheath.h * 0.92, 0), w * 0.62) }
}

/** Dựng thẳng từ các khối, dùng cho phần chuyển động và cây quanh nhà. */
export function meshOf(pieces: Piece[]): Pick<FurnitureMesh, 'solid' | 'materials'> {
  const bySurface = groupBySurface(pieces)
  return { solid: merge([...bySurface.values()]), materials: [...bySurface.keys()].map(surface) }
}
function groupBySurface(pieces: Piece[]) {
  const out = new Map<SurfaceId, Piece[]>()
  for (const p of pieces) out.set(p.surface, [...(out.get(p.surface) ?? []), p])
  return out
}

/** Cây nhìn từ xa: đủ dáng nhưng rất ít mặt để lặp lại hàng trăm lần quanh nhà. */
export function farTree(type: 'tree' | 'palm' | 'hedge', w: number, h: number) {
  const parts: Part[] = type === 'hedge'
    // Bụi cây tròn mọc tự nhiên, khác với hàng rào cắt vuông trong vườn.
    ? ([[0, 0, 0.74, 1], [0.27, 0.1, 0.55, 0.72], [-0.25, 0.16, 0.6, 0.8], [0.04, -0.27, 0.56, 0.64]] as const).map(([x, y, s, t]) => ({ shape: 'ball', slot: 'leaf', x: x * w, y: y * w, z: -h * 0.12, w: w * s, d: w * s, h: h * t }))
    : partsOf({ type, w, d: w, h })
  if (type === 'palm') {
    const p = palm(parts, w)
    return { ...meshOf(p.pieces.slice(0, 2)), leaves: [{ kind: 'frond' as const, geometry: p.leaves }] }
  }
  return {
    ...meshOf(treePieces(type, parts, '#7a5237', true)),
    leaves: foliageGeometry(type, parts.filter(isCanopy), true),
  }
}

/** Cá và lửa do phần chuyển động vẽ, nên khi `live` thì bỏ khỏi khối tĩnh. */
const isLive = (type: string, p: Part) =>
  (type === 'pond' && p.shape === 'ball' && p.slot !== 'stone') || (type === 'fireplace' && p.shape === 'ball') 

export function furnitureGeometry(type: string, w: number, d: number, h: number, main: string, flip?: boolean, live = false): FurnitureMesh {
  const parts = partsOf({ type, w, d, h, flip }).filter((p) => !live || !isLive(type, p))
  const detail = DETAILS[type]?.({ w, d, h, main, wood: WOODY.has(main) ? 'wood' : 'lacquer' })
  const cau = type === 'palm' ? palm(parts, w) : null
  const pieces = cau?.pieces ?? detail?.pieces ?? (PLANTS.has(type)
    ? treePieces(type, parts, main)
    : parts.filter((p) => (p.slot !== 'glass' || type === 'dresser') && p.slot !== 'water').map((p, i) => pieceOf(type, p, main, i)))
  if (detail && flip) for (const p of [...pieces, ...(detail.glass ?? []), ...(detail.water ?? [])]) mirror(p.geometry)

  // Bờ đất dưới chân đá, và mặt nước thu vào để không ló ra ngoài.
  if (type === 'pond') pieces.push({ geometry: move(drum(w * 0.95, h * 0.24, d * 0.93), 0, h * 0.12, 0), surface: 'stone', color: '#8c8573' })
  if (type === 'fan' && !live) pieces.push(...fanBlades(w, main, WOODY.has(main) ? 'wood' : 'lacquer'))

  const bySurface = groupBySurface(pieces)
  const panes = detail ? (detail.glass ?? []) : parts.filter((p) => p.slot === 'glass' && type !== 'dresser').map((p, i) => pieceOf(type, p, main, i))
  const layers: FurnitureMesh['layers'] = []
  if (cau) layers.push({ geometry: cau.leaves, material: foliageMaterial('frond'), casts: true })
  else if (PLANTS.has(type)) {
    const leafy = parts.filter((p) => isCanopy(p) || isBloom(type, p))
    for (const l of foliageGeometry(type, leafy)) layers.push({ geometry: l.geometry, material: foliageMaterial(l.kind), casts: true })
  }
  const wet = detail ? (detail.water ?? []) : parts.filter((p) => p.slot === 'water').map((p, i) => pieceOf(type, type === 'pond' ? { ...p, w: p.w * 0.93, d: p.d * 0.9 } : p, main, i))
  if (wet.length)
    layers.push({
      geometry: planarUv(merge([wet])),
      material: waterMaterial(type === 'pool' ? 'pool' : type === 'pond' ? 'pond' : 'still'),
      casts: false,
    })
  return {
    solid: merge([...bySurface.values()]),
    materials: [...bySurface.keys()].map(surface),
    glass: panes.length ? merge([panes]) : null,
    layers,
  }
}
export const disposeMesh = (m: FurnitureMesh) => [m.solid, m.glass, ...m.layers.map((l) => l.geometry)].forEach((g) => g?.dispose())

/** Vân nước trải phẳng theo mặt nằm ngang, tính bằng mm. */
function planarUv(g: BufferGeometry): BufferGeometry {
  const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')]
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / M, p.getZ(i) / M)
  return g
}

function mirror(g: BufferGeometry) {
  g.scale(-1, 1, 1)
  // Lật gương đảo chiều tam giác, nên phải đổi lại thứ tự đỉnh.
  for (const name of ['position', 'normal', 'uv']) {
    const a = g.getAttribute(name)
    for (let i = 0; i < a.count; i += 3)
      for (let k = 0; k < a.itemSize; k++) {
        const keep = a.getComponent(i + 1, k)
        a.setComponent(i + 1, k, a.getComponent(i + 2, k))
        a.setComponent(i + 2, k, keep)
      }
  }
}

function merge(groups: Piece[][]): BufferGeometry {
  const total = groups.flat().reduce((n, p) => n + p.geometry.getAttribute('position').count, 0)
  const [position, normal, color, uv] = [3, 3, 3, 2].map((n) => new Float32Array(total * n))
  const out = new BufferGeometry()
  let at = 0
  groups.forEach((pieces, i) => {
    const from = at
    for (const p of pieces) {
      const count = p.geometry.getAttribute('position').count
      position.set(p.geometry.getAttribute('position').array, at * 3)
      normal.set(p.geometry.getAttribute('normal').array, at * 3)
      uv.set(p.geometry.getAttribute('uv').array, at * 2)
      const c = new Color(p.color)
      for (let v = at; v < at + count; v++) c.toArray(color, v * 3)
      at += count
      p.geometry.dispose()
    }
    out.addGroup(from, at - from, i)
  })
  for (let i = 0; i < position.length; i++) position[i] *= M
  out.setAttribute('position', new Float32BufferAttribute(position, 3))
  out.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  out.setAttribute('color', new Float32BufferAttribute(color, 3))
  out.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return out
}
