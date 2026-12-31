import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, type Group } from 'three'
import type { Furniture } from '../model/types'
import { fanBlades } from './details'
import { meshOf } from './furnitureGeometry'
import { M, useGeometry } from './geometry'
import { time } from './motion'
import { random } from './textures'

/** Phần biết cử động của một món đồ, vẽ trong hệ tọa độ của chính món đó. */
export function Live({ f }: { f: Furniture }) {
  if (f.type === 'pond') return <Koi f={f} />
  if (f.type === 'fireplace') return <Flames f={f} />
  if (f.type === 'fan') return <Blades f={f} />
  return null
}

/* ---------- Cá Koi ---------- */

const noRaycast = () => null

/** Thân cá nhìn từ trên xuống, dài 1 đơn vị, đầu hướng về +z; `spots` là các mảng màu. */
function koi(base: string, patch: string, seed: number): BufferGeometry {
  const r = random(seed)
  const rows = 14
  const half = (t: number) => 0.13 * Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.95)) ** 0.75 * (0.35 + 0.65 * Math.min(1, t * 1.5)) + 0.004
  const p: number[] = []
  const c: number[] = []
  const color = new Color()
  const add = (x: number, y: number, z: number, fin = false) => {
    p.push(x, y, z)
    const spot = Math.sin(z * 11 + r(1) * 9) + Math.sin(x * 22 + r(2) * 9) * 0.6 + Math.sin(z * 23 + r(3) * 9) * 0.4
    color.set(!fin && spot > 0.25 ? patch : base).multiplyScalar(fin ? 0.85 : 1)
    c.push(color.r, color.g, color.b)
  }
  const at = (i: number) => i / rows
  for (let i = 0; i < rows; i++) {
    const [z0, z1, a, b] = [at(i) - 0.4, at(i + 1) - 0.4, half(at(i)), half(at(i + 1))]
    const columns = [-1, -0.5, 0, 0.5, 1]
    for (let k = 0; k + 1 < columns.length; k++) {
      const [s, t] = [columns[k], columns[k + 1]]
      const top = (x: number, w: number) => w * 0.55 * Math.sqrt(1 - x * x)
      add(s * a, top(s, a), z0); add(s * b, top(s, b), z1); add(t * a, top(t, a), z0)
      add(t * a, top(t, a), z0); add(s * b, top(s, b), z1); add(t * b, top(t, b), z1)
    }
  }
  for (const s of [-1, 1]) {
    // Vây ngực và hai thùy đuôi.
    add(s * 0.09, 0.02, 0.28, true); add(s * 0.09, 0.02, 0.16, true); add(s * 0.25, 0.005, 0.12, true)
    add(0, 0.02, -0.36, true); add(s * 0.02, 0.01, -0.46, true); add(s * 0.13, 0.005, -0.62, true)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(p, 3))
  g.setAttribute('color', new Float32BufferAttribute(c, 3))
  g.computeVertexNormals()
  return g
}

const COATS: [string, string][] = [['#f6efe4', '#d9481e'], ['#e8872c', '#f3e6d0'], ['#f4eee6', '#33302e'], ['#e0582a', '#e0582a'], ['#f2c14e', '#f6e7c0']]
let school: { geometry: BufferGeometry; material: MeshStandardMaterial }[] | null = null
/** Thân uốn lượn từ đầu tới đuôi, mỗi con lệch một nhịp. */
const fishes = () =>
  (school ??= COATS.map(([base, patch], i) => {
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.35, side: DoubleSide })
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed.x += sin(uTime * 5.0 + modelMatrix[3].x * 9.0 - position.z * 5.0) * 0.055 * smoothstep(0.35, -0.6, position.z);`)
    }
    material.customProgramCacheKey = () => 'koi'
    return { geometry: koi(base, patch, i + 1), material }
  }))

function Koi({ f }: { f: Furniture }) {
  const refs = useRef<(Group | null)[]>([])
  const count = Math.min(9, Math.max(3, Math.round((f.w * f.d) / 700_000)))
  const swim = useMemo(() => {
    const r = random(Math.round(f.w + f.d))
    return Array.from({ length: count }, (_, i) => ({ start: r(i) * 60, pace: 0.16 + r(i + 20) * 0.14, wide: 0.45 + r(i + 40) * 0.55, spin: i % 3 ? 1 : -1, size: 0.24 + r(i + 60) * 0.14 }))
  }, [count, f.w, f.d])
  useFrame(() => {
    const at = (s: (typeof swim)[number], t: number) => {
      const a = (t * s.pace + s.start) * s.spin
      const k = s.wide * (0.85 + 0.15 * Math.sin(a * 2.3 + s.start))
      return [Math.cos(a) * f.w * 0.27 * k, Math.sin(a) * f.d * 0.24 * k + Math.sin(a * 1.7) * f.d * 0.03]
    }
    swim.forEach((s, i) => {
      const g = refs.current[i]
      if (!g) return
      const [x, z] = at(s, time.value)
      const [x1, z1] = at(s, time.value + 0.1)
      g.position.set(x * M, f.h * 0.4 * M + 0.004, z * M)
      g.rotation.y = Math.atan2(x1 - x, z1 - z)
    })
  })
  return swim.map((s, i) => {
    const fish = fishes()[i % COATS.length]
    return (
      <group key={i} ref={(g) => void (refs.current[i] = g)} scale={[s.size, s.size * 0.35, s.size]}>
        <mesh geometry={fish.geometry} material={fish.material} raycast={noRaycast} receiveShadow />
      </group>
    )
  })
}

/* ---------- Lửa trong lò sưởi ---------- */

const flame = new PlaneGeometry(1, 1).translate(0, 0.5, 0)
const fire = new ShaderMaterial({
  transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
  uniforms: { uTime: time },
  vertexShader: /* glsl */ `varying vec2 vUv; varying float vSeed; void main() { vUv = uv; vSeed = modelMatrix[3].x * 3.7 + modelMatrix[3].z * 5.1; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform float uTime; varying vec2 vUv; varying float vSeed;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float value(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      vec2 p = vUv;
      float t = uTime * 1.7 + vSeed;
      float n = value(vec2(p.x * 4.0 + vSeed, p.y * 3.0 - t * 1.6)) * 0.6 + value(vec2(p.x * 9.0, p.y * 6.0 - t * 2.9)) * 0.4;
      float x = abs(p.x - 0.5 + (n - 0.5) * 0.34 * p.y) * 2.0;
      float tongue = 0.55 + 0.45 * value(vec2(p.x * 5.0 + 3.0, t * 0.9));
      float body = smoothstep(0.0, 0.42, (1.0 - x) * (1.0 - p.y / tongue) - (1.0 - n) * 0.42 * p.y - 0.04);
      vec3 c = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.72, 0.24), smoothstep(0.2, 0.95, body * (1.15 - p.y)));
      gl_FragColor = vec4(c * body * 2.4, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
})
function Flames({ f }: { f: Furniture }) {
  const wide = Math.max(0.3, (f.w - 740) * M)
  return [-0.24, 0.02, 0.25].map((x, i) => (
    <mesh key={x} geometry={flame} material={fire} position={[x * wide, 0.14, 0.02 + (i % 2) * 0.07]} rotation-y={(i - 1) * -0.25} scale={[wide * 0.66, 0.36 + (i % 2) * 0.14, 1]} raycast={noRaycast} />
  ))
}

/* ---------- Quạt trần ---------- */

function Blades({ f }: { f: Furniture }) {
  const spin = useRef<Group>(null)
  const mesh = useMemo(() => meshOf(fanBlades(f.w, f.color, 'wood')), [f.w, f.color])
  const geometry = useGeometry(() => mesh.solid, [mesh])
  useFrame(() => {
    if (spin.current) spin.current.rotation.y = -time.value * 3.4
  })
  return (
    <group ref={spin}>
      <mesh geometry={geometry} material={mesh.materials} raycast={noRaycast} />
    </group>
  )
}
