import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  PlaneGeometry, ShaderMaterial, type Material,
} from 'three'
import { floorOf } from '../editor/floors'
import { useGraphics } from '../graphics'
import { footprint } from '../model/furniture'
import { derive } from '../model/plan'
import { roomContains } from '../model/rooms'
import type { Plan, Vec } from '../model/types'
import { pointInPolygon } from '../model/vec'
import { useStore } from '../store'
import { tuftGeometry } from './foliage'
import { farTree } from './furnitureGeometry'
import { M, useGeometry } from './geometry'
import { foliageMaterial, scenery, streetMaterials, useFloorMaterial } from './materials'
import { time } from './motion'
import { random } from './textures'

const GROUND = -0.152
const FAR = 340
const noRaycast = () => null

interface Plot {
  x: number
  z: number
  /** Nửa bề ngang và nửa bề sâu của nhà. */
  hw: number
  hd: number
}
/** Khuôn đất ôm quanh nhà, làm tròn theo mét để cảnh không dựng lại liên tục khi đang sửa. */
function usePlot(): Plot {
  const floors = useStore((s) => s.project.floors)
  const key = useMemo(() => {
    const pts = floors.flatMap((f) => Object.values(f.points))
    const [xs, zs] = [pts.map((p) => p.x * M), pts.map((p) => p.y * M)]
    return [Math.floor(Math.min(...xs)), Math.ceil(Math.max(...xs)), Math.floor(Math.min(...zs)), Math.ceil(Math.max(...zs) * 2) / 2].join()
  }, [floors])
  return useMemo(() => {
    const [x0, x1, z0, z1] = key.split(',').map(Number)
    return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2 }
  }, [key])
}

/** Mặt phẳng nằm ngang, tọa độ vân tính bằng mm. */
function sheet(x0: number, x1: number, z0: number, z1: number, y: number): BufferGeometry {
  const g = new BufferGeometry()
  const v = [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]]
  g.setAttribute('position', new Float32BufferAttribute(v.flatMap(([x, z]) => [x, y, z]), 3))
  g.setAttribute('normal', new Float32BufferAttribute(v.flatMap(() => [0, 1, 0]), 3))
  g.setAttribute('uv', new Float32BufferAttribute(v.flatMap(([x, z]) => [x / M, z / M]), 2))
  return g
}

const lawns = new WeakMap<Material, MeshStandardMaterial>()
/** Bãi cỏ rộng: thêm mảng đậm nhạt lớn để không lộ vân lặp lại. */
function lawn(base: MeshStandardMaterial): MeshStandardMaterial {
  let m = lawns.get(base)
  if (!m) {
    m = base.clone()
    m.onBeforeCompile = (shader) => {
      if (!base.map) return
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          float patchHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          float patchNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(patchHash(i), patchHash(i + vec2(1, 0)), f.x), mix(patchHash(i + vec2(0, 1)), patchHash(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `
          vec4 near = texture2D(map, vMapUv);
          vec4 wide = texture2D(map, vMapUv.yx * 0.23 + 0.37);
          float big = patchNoise(vMapUv * 0.35) * 0.6 + patchNoise(vMapUv * 0.09 + 5.0) * 0.4;
          diffuseColor.rgb *= mix(near.rgb, wide.rgb, 0.45) * mix(vec3(0.82, 0.92, 0.8), vec3(1.22, 1.12, 0.95), big);`)
    }
    m.customProgramCacheKey = () => (base.map ? 'lawn' : 'lawn-plain')
    lawns.set(base, m)
  }
  return m
}

const paintLine = new MeshStandardMaterial({ color: '#e9e6da', roughness: 0.8 })
const kerb = new MeshStandardMaterial({ color: '#b3b1a9', roughness: 0.95 })

/** Phía trước nhà là vỉa hè rồi tới đường; còn lại là cỏ tới chân trời. */
function Street({ plot }: { plot: Plot }) {
  const grass = lawn(useFloorMaterial('grass'))
  const { road: asphalt, paving } = streetMaterials()
  const start = plot.z + plot.hd + 0.9
  const [walk, road, end] = [start + 2.4, start + 9.4, start + 11.2]
  const [x0, x1] = [plot.x - FAR, plot.x + FAR]
  const back = useGeometry(() => sheet(x0, x1, plot.z - FAR, start, GROUND), [x0, x1, plot, start])
  const front = useGeometry(() => sheet(x0, x1, end, plot.z + FAR, GROUND), [x0, x1, plot, end])
  const lane = useGeometry(() => sheet(x0, x1, walk, road, GROUND - 0.02), [x0, x1, walk, road])
  const path = useGeometry(() => sheet(x0, x1, start, walk - 0.18, GROUND + 0.05), [x0, x1, start, walk])
  const far = useGeometry(() => sheet(x0, x1, road + 0.18, end, GROUND + 0.05), [x0, x1, road, end])
  const kerbs = useMemo(() => new BoxGeometry(FAR * 2, 0.24, 0.18), [])
  const dash = useMemo(() => new PlaneGeometry(2.4, 0.13).rotateX(-Math.PI / 2), [])
  const dashes = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const o = new Object3D()
    for (let i = 0; i < 90; i++) {
      o.position.set((i - 45) * 6, 0, 0)
      o.updateMatrix()
      dashes.current!.setMatrixAt(i, o.matrix)
    }
    dashes.current!.instanceMatrix.needsUpdate = true
  }, [])
  return (
    <group>
      <mesh geometry={back} material={grass} receiveShadow raycast={noRaycast} />
      <mesh geometry={front} material={grass} raycast={noRaycast} />
      <mesh geometry={lane} material={asphalt} receiveShadow raycast={noRaycast} />
      <mesh geometry={path} material={paving} receiveShadow raycast={noRaycast} />
      <mesh geometry={far} material={paving} raycast={noRaycast} />
      {[start - 0.05, walk - 0.09, road + 0.09, end + 0.05].map((z, i) => (
        <mesh key={i} geometry={kerbs} material={kerb} position={[plot.x, GROUND - 0.065, z]} receiveShadow raycast={noRaycast} />
      ))}
      <instancedMesh ref={dashes} args={[dash, paintLine, 90]} position={[plot.x, GROUND - 0.012, (walk + road) / 2]} frustumCulled={false} raycast={noRaycast} />
    </group>
  )
}

/* ---------- Hàng cây ---------- */

let shade: MeshBasicMaterial | null = null
/** Bóng râm mềm dưới gốc cây, vì cây ở xa không nằm trong vùng đổ bóng của nắng. */
function shadeMaterial() {
  if (shade) return shade
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const spot = ctx.createRadialGradient(64, 64, 8, 64, 64, 64)
  spot.addColorStop(0, 'rgba(12,20,10,.62)')
  spot.addColorStop(0.6, 'rgba(12,20,10,.4)')
  spot.addColorStop(1, 'rgba(12,20,10,0)')
  ctx.fillStyle = spot
  ctx.fillRect(0, 0, 128, 128)
  return (shade = scenery(new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false, side: DoubleSide })))
}

interface Kind {
  type: 'tree' | 'palm' | 'hedge'
  w: number
  h: number
}
const KINDS: Kind[] = [
  { type: 'tree', w: 5400, h: 6600 },
  { type: 'tree', w: 4000, h: 4500 },
  { type: 'palm', w: 3400, h: 6200 },
  { type: 'hedge', w: 1500, h: 1100 },
]
type Spot = { x: number; z: number; turn: number; size: number }

function spots(plot: Plot): Spot[][] {
  const r = random(17)
  const out: Spot[][] = KINDS.map(() => [])
  const front = plot.z + plot.hd
  const put = (kind: number, x: number, z: number, i: number) => out[kind].push({ x, z, turn: r(i + 5000) * 6.28, size: 0.75 + r(i + 6000) * 0.5 })
  // Cây rải quanh nhà, càng xa càng thưa nhưng nhìn chồng lên nhau thành rặng.
  for (let i = 0; i < 260; i++) {
    const a = r(i) * Math.PI * 2
    const reach = 5.5 + 95 * r(i + 1000) ** 1.5
    const x = plot.x + Math.cos(a) * (plot.hw + reach)
    const z = plot.z + Math.sin(a) * (plot.hd + reach)
    if (z > front - 1.5 && z < front + 15) continue
    const pick = r(i + 2000)
    const kind = pick < 0.42 ? 0 : pick < 0.68 ? 1 : pick < 0.8 ? 2 : 3
    if (kind === 0 && reach < 8) continue
    if (kind !== 3 && out.flat().some((s) => Math.hypot(s.x - x, s.z - z) < 3.4)) continue
    put(kind, x, z, i)
  }
  // Hàng cây vỉa hè hai bên đường.
  for (let i = -9; i <= 9; i++) {
    const x = plot.x + i * 9.5 + 3
    if (Math.abs(x - plot.x) > plot.hw + 2.5) put(2, x, front + 2.6, i + 300)
    put(1, x + 4, front + 13.4, i + 340)
  }
  return out
}

const Grove = memo(function Grove({ plot, dim }: { plot: Plot; dim: number }) {
  const all = useMemo(() => spots(plot), [plot])
  return KINDS.map((k, i) => <Stand key={i} kind={k} at={all[i]} dim={dim} />)
})

const white = new Color()
const copies = new Map<Material, Material>()
function sceneryOf(m: Material): Material {
  let copy = copies.get(m)
  if (!copy) copies.set(m, (copy = scenery(m)))
  return copy
}
function Stand({ kind, at, dim }: { kind: Kind; at: Spot[]; dim: number }) {
  const mesh = useMemo(() => farTree(kind.type, kind.w, kind.h), [kind])
  const parts = useMemo(
    () => [
      { geometry: mesh.solid, material: mesh.materials.map(sceneryOf) },
      ...mesh.leaves.map((l) => ({ geometry: l.geometry, material: sceneryOf(foliageMaterial(l.kind)) })),
    ],
    [mesh],
  )
  const disc = useMemo(() => new PlaneGeometry((kind.w * M) * 1.25, (kind.w * M) * 1.25).rotateX(-Math.PI / 2), [kind])
  useEffect(
    () => () => {
      parts.forEach((p) => p.geometry.dispose())
      disc.dispose()
    },
    [parts, disc],
  )
  const refs = useRef<(InstancedMesh | null)[]>([])
  useLayoutEffect(() => {
    const o = new Object3D()
    const r = random(at.length + 3)
    at.forEach((s, i) => {
      o.position.set(s.x, GROUND - 0.02, s.z)
      o.rotation.y = s.turn
      o.scale.setScalar(s.size)
      o.updateMatrix()
      refs.current.forEach((m, k) => {
        if (!m) return
        m.setMatrixAt(i, o.matrix)
        // Mỗi cây một sắc xanh hơi khác nhau.
        if (k === 1) m.setColorAt(i, white.setRGB(0.86 + r(i) * 0.34, 0.9 + r(i + 99) * 0.2, 0.8 + r(i + 199) * 0.25))
      })
    })
    refs.current.forEach((m) => {
      if (!m) return
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    })
  }, [at])
  const count = Math.max(1, at.length)
  return (
    <>
      {parts.map((p, i) => (
        <instancedMesh key={`${i}-${count}`} ref={(m) => void (refs.current[i] = m)} args={[p.geometry, p.material as Material, count]} frustumCulled={false} raycast={noRaycast} />
      ))}
      {dim > 0.02 && <Discs at={at} geometry={disc} />}
    </>
  )
}
function Discs({ at, geometry }: { at: Spot[]; geometry: BufferGeometry }) {
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const o = new Object3D()
    at.forEach((s, i) => {
      o.position.set(s.x, GROUND + 0.06, s.z)
      o.scale.setScalar(s.size)
      o.updateMatrix()
      ref.current!.setMatrixAt(i, o.matrix)
    })
    ref.current!.instanceMatrix.needsUpdate = true
  }, [at])
  return <instancedMesh ref={ref} args={[geometry, shadeMaterial(), Math.max(1, at.length)]} frustumCulled={false} raycast={noRaycast} />
}

/* ---------- Cỏ ---------- */

const tuft = tuftGeometry(150)
function Tufts({ points, y }: { points: Vec[]; y: number }) {
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const o = new Object3D()
    const r = random(5)
    points.forEach((p, i) => {
      const s = 0.5 + r(i) * 0.65
      o.position.set(p.x * M, y, p.y * M)
      o.rotation.y = r(i + 9000) * 6.28
      o.scale.set(s * 1.15, s * (0.55 + r(i + 18000) * 0.6), s * 1.15)
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
      const tone = 0.55 + r(i + 27000) * 0.4
      mesh.setColorAt(i, white.setRGB(tone * (0.44 + r(i + 36000) * 0.14), tone * 0.62, tone * 0.2))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [points, y])
  if (!points.length) return null
  return <instancedMesh key={points.length} ref={ref} args={[tuft, foliageMaterial('grass'), points.length]} receiveShadow raycast={noRaycast} />
}

/** Rải điểm đều trong khung chữ nhật, giữ lại những điểm hợp lệ. */
function scatter(x0: number, x1: number, y0: number, y1: number, perM2: number, seed: number, limit: number, ok: (p: Vec) => boolean): Vec[] {
  const r = random(seed)
  const n = Math.min(limit, Math.round(((x1 - x0) * (y1 - y0) * perM2) / 1e6))
  const out: Vec[] = []
  for (let i = 0; i < n; i++) {
    const p = { x: x0 + r(i) * (x1 - x0), y: y0 + r(i + 100_000) * (y1 - y0) }
    if (ok(p)) out.push(p)
  }
  return out
}

/** Cỏ mọc trong những sân lát cỏ của một tầng, chừa chỗ cho đồ đạc. */
export const Turf = memo(function Turf({ plan }: { plan: Plan }) {
  const rich = useGraphics((s) => s.rich)
  const settled = useDeferredValue(plan)
  const points = useMemo(() => {
    if (!rich) return []
    const blocked = settled.furniture.filter((f) => f.z < 100).flatMap(footprint)
    return derive(settled).rooms.filter((r) => floorOf(r.label) === 'grass').flatMap((room, i) => {
      const [xs, ys] = [room.outline.map((p) => p.x), room.outline.map((p) => p.y)]
      return scatter(Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys), 34, i + 3, 9000,
        (p) => roomContains(room, p) && !blocked.some((b) => pointInPolygon(p, b)))
    })
  }, [settled, rich])
  return <Tufts points={points} y={0} />
})

function NearLawn({ plot }: { plot: Plot }) {
  const rich = useGraphics((s) => s.rich)
  const plan = useDeferredValue(useStore((s) => s.project.floors[0]))
  const points = useMemo(() => {
    if (!rich) return []
    const { rooms, shapes } = derive(plan)
    const walls = [...shapes.values()].map((s) => s.outline)
    const mm = (n: number) => n / M
    return scatter(mm(plot.x - plot.hw - 7), mm(plot.x + plot.hw + 7), mm(plot.z - plot.hd - 7), mm(plot.z + plot.hd + 0.7), 14, 8, 16000,
      (p) => !rooms.some((r) => roomContains(r, p)) && !walls.some((w) => pointInPolygon(p, w)))
  }, [plan, plot, rich])
  return <Tufts points={points} y={GROUND} />
}

/* ---------- Đàn chim ---------- */

const birds = (() => {
  const g = new BufferGeometry()
  const [p, a]: number[][] = [[], []]
  const r = random(33)
  for (let i = 0; i < 9; i++) {
    const [phase, radius, height] = [i * 0.07 + r(i) * 0.09, 38 + (i % 3) * 3 + r(i + 9) * 3, 24 + r(i + 20) * 5]
    for (const s of [-1, 1])
      for (const v of [[0, 0, 0.16], [s * 0.42, 1, 0], [0, 0, -0.12], [s * 0.42, 1, 0], [s * 0.85, 2.4, -0.18], [s * 0.3, 0.7, -0.14]]) {
        p.push(...v)
        a.push(phase, radius, height)
      }
  }
  g.setAttribute('position', new Float32BufferAttribute(p, 3))
  g.setAttribute('aPath', new Float32BufferAttribute(a, 3))
  return g
})()
const feather = new ShaderMaterial({
  side: DoubleSide, transparent: true,
  uniforms: { uTime: time },
  vertexShader: /* glsl */ `
    uniform float uTime; attribute vec3 aPath;
    void main() {
      float a = -uTime * 0.07 + aPath.x * 6.2831;
      float beat = sin(uTime * 7.0 + aPath.x * 90.0) * smoothstep(-0.4, 0.5, sin(uTime * 0.5 + aPath.x * 50.0));
      vec3 p = vec3(position.x, position.y * (0.05 + 0.2 * beat), position.z);
      vec2 out2 = vec2(cos(a), sin(a)), on = vec2(sin(a), -cos(a));
      vec2 at = out2 * aPath.y + out2 * p.x + on * p.z;
      gl_Position = projectionMatrix * viewMatrix * vec4(modelMatrix[3].xyz + vec3(at.x, aPath.z + p.y + sin(a * 5.0 + aPath.x * 9.0), at.y), 1.0);
    }`,
  fragmentShader: /* glsl */ `void main() { gl_FragColor = vec4(0.09, 0.1, 0.12, 0.85); }`,
})

export function Landscape({ night }: { night: number }) {
  const plot = usePlot()
  return (
    <>
      <Street plot={plot} />
      <Grove plot={plot} dim={1 - night} />
      <NearLawn plot={plot} />
      {night < 0.5 && <mesh geometry={birds} material={feather} position={[plot.x, 0, plot.z]} frustumCulled={false} raycast={noRaycast} />}
    </>
  )
}
