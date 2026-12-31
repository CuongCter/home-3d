import { useEffect, useState } from 'react'
import {
  Color, DoubleSide, type Material, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderChunk, Vector2,
  type MeshStandardMaterialParameters, type WebGLProgramParametersWithUniforms,
} from 'three'
import { DEFAULT_PAINT } from '../model/paints'
import { DEFAULT_TRIM } from '../model/roof'
import type { FloorId } from '../model/types'
import { FLOORS } from '../editor/floors'
import { asphaltMaps, floorMaps, pavingMaps, quartzMaps } from './floorTextures'
import { aim, daylight, eye, time, wind } from './motion'
import {
  barkMaps, causticMap, fabricMaps, leafTexture, metalMaps, plasterMaps, rippleMap, stoneMaps, tileMaps, woodMaps, type LeafKind, type Maps,
} from './textures'

/** Vật liệu có vân. `relief` là độ nổi của vân. */
const textured = (maps: Maps, relief: number, rest: MeshStandardMaterialParameters = {}) =>
  new MeshStandardMaterial({ ...maps, normalScale: new Vector2(relief, relief), roughness: 1, ...rest })
const plaster = (color: string) => textured(plasterMaps(), 0.5, { color })
/** Kính trong: nhìn thẳng thì xuyên qua, nhìn xiên thì soi bóng bầu trời. */
function clearGlass() {
  const m = new MeshPhysicalMaterial({ color: '#cfe3e4', roughness: 0.03, transparent: true, opacity: 0.13, depthWrite: false })
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      'diffuseColor.a = clamp(diffuseColor.a + dot(totalSpecular, vec3(0.6)), 0.0, 0.92);\n#include <opaque_fragment>',
    )
  }
  m.customProgramCacheKey = () => 'glass'
  return m
}
const plain = (color: string, roughness = 0.9) => new MeshStandardMaterial({ color, roughness })

export const materials = {
  wall: plaster(DEFAULT_PAINT),
  /** Mặt trên của tường tô mực như nét cắt trên mặt bằng. */
  cap: plain('#26343c'),
  selected: plain('#f0a51f'),
  slab: textured(plasterMaps(), 1, { color: '#b4b2aa' }),
  ceiling: plain('#f6f4ee'),
  metal: new MeshStandardMaterial({ color: '#c9a45a', roughness: 0.28, metalness: 1 }),
  glass: clearGlass(),
  /** Giấy của cửa shoji: đục nhưng vẫn cho ánh sáng tản qua. */
  paper: new MeshStandardMaterial({ color: '#fbf6e9', roughness: 1, transparent: true, opacity: 0.95, emissive: '#fff0cf', emissiveIntensity: 0.3 }),
  /** Tường đang ẩn: không hiện ra nhưng vẫn đổ bóng, để nắng trong nhà không nhảy khi xoay. */
  hidden: new MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
}

const paints = new Map<string, MeshStandardMaterial>()
export function paintMaterial(color: string = DEFAULT_PAINT): MeshStandardMaterial {
  let m = paints.get(color)
  if (!m) paints.set(color, (m = plaster(color)))
  return m
}

const trims = new Map<string, { frame: MeshStandardMaterial; leaf: MeshStandardMaterial }>()
/** Khung giữ đúng màu đã chọn, cánh nhạt hơn một chút để tách khỏi khung. */
function trimPair(color: string) {
  let pair = trims.get(color)
  if (!pair) {
    // Màu nâu gỗ thì thấy vân, các màu khác là gỗ đã sơn phủ nên nhẵn.
    const { h, s } = new Color(color).getHSL({ h: 0, s: 0, l: 0 })
    const bare = h > 0.02 && h < 0.13 && s > 0.22
    const make = (lighter: number) => {
      const shade = new Color(color).lerp(new Color('#ffffff'), lighter)
      return bare ? textured(woodMaps(), 0.35, { color: shade, roughness: 0.85 }) : new MeshStandardMaterial({ color: shade, roughness: 0.42, normalMap: plasterMaps().normalMap, normalScale: new Vector2(0.1, 0.1) })
    }
    trims.set(color, (pair = { frame: make(0), leaf: make(0.05) }))
  }
  return pair
}
export const trimMaterial = (color: string = DEFAULT_TRIM) => trimPair(color).frame
export const leafMaterial = (color: string = DEFAULT_TRIM) => trimPair(color).leaf

const roofs = new Map<string, MeshStandardMaterial>()
export function tileMaterial(color: string): MeshStandardMaterial {
  let m = roofs.get(color)
  if (!m) roofs.set(color, (m = textured(tileMaps(), 1, { color: new Color(color).multiplyScalar(1.2) })))
  return m
}

const ridges = new Map<string, MeshStandardMaterial>()
export function ridgeMaterial(color: string): MeshStandardMaterial {
  let m = ridges.get(color)
  if (!m) ridges.set(color, (m = textured(stoneMaps(), 0.4, { color, roughness: 0.8 })))
  return m
}

/* ---------- Bề mặt của đồ đạc: màu ghi vào từng đỉnh, vân dùng chung ---------- */

export type SurfaceId =
  | 'wood' | 'lacquer' | 'fabric' | 'leather' | 'carpet' | 'steel' | 'chrome' | 'brass' | 'dark' | 'ceramic' | 'stone' | 'plaster'
  | 'quartz' | 'glow' | 'bark' | 'cane' | 'paper' | 'carpaint' | 'rubber' | 'screen' | 'mirror' | 'clay'

const vertexColors = true
const makers: Record<SurfaceId, () => MeshStandardMaterial> = {
  wood: () => textured(woodMaps(), 0.8, { vertexColors }),
  lacquer: () => new MeshStandardMaterial({ vertexColors, roughness: 0.38 }),
  fabric: () => textured(fabricMaps(), 0.9, { vertexColors }),
  leather: () => new MeshStandardMaterial({ vertexColors, roughness: 0.5 }),
  carpet: () => textured(fabricMaps(), 1.8, { vertexColors }),
  steel: () => textured(metalMaps(), 0.3, { vertexColors, metalness: 0.72, roughness: 0.55 }),
  quartz: () => textured(quartzMaps(), 0, { vertexColors }),
  chrome: () => new MeshStandardMaterial({ vertexColors, metalness: 1, roughness: 0.12 }),
  brass: () => new MeshStandardMaterial({ vertexColors, metalness: 1, roughness: 0.26 }),
  dark: () => new MeshStandardMaterial({ vertexColors, roughness: 0.55 }),
  ceramic: () => new MeshPhysicalMaterial({ vertexColors, roughness: 0.16, clearcoat: 0.6, clearcoatRoughness: 0.05 }),
  stone: () => textured(stoneMaps(), 0.9, { vertexColors }),
  plaster: () => textured(plasterMaps(), 0.6, { vertexColors }),
  glow: () => new MeshStandardMaterial({ vertexColors, roughness: 0.8, emissive: '#ffd89a', emissiveIntensity: 0.75 }),
  bark: () => textured(barkMaps(), 1.2, { vertexColors }),
  cane: () => new MeshStandardMaterial({ vertexColors, roughness: 0.42 }),
  paper: () => new MeshStandardMaterial({ vertexColors, roughness: 1, emissive: '#fff0cf', emissiveIntensity: 0.18 }),
  carpaint: () => new MeshPhysicalMaterial({ vertexColors, roughness: 0.42, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 }),
  rubber: () => new MeshStandardMaterial({ vertexColors, roughness: 0.92 }),
  screen: () => new MeshPhysicalMaterial({ vertexColors, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 }),
  mirror: () => new MeshStandardMaterial({ vertexColors, metalness: 1, roughness: 0.02 }),
  clay: () => textured(plasterMaps(), 0.5, { vertexColors, roughness: 0.9 }),
}
const surfaces = new Map<SurfaceId, MeshStandardMaterial>()
export function surface(id: SurfaceId): MeshStandardMaterial {
  let m = surfaces.get(id)
  if (!m) surfaces.set(id, (m = makers[id]()))
  return m
}

/* ---------- Cây lá đung đưa theo gió ---------- */

const SWAY = `
  #ifdef USE_INSTANCING
    vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float tall = position.y * length(instanceMatrix[1].xyz);
  #else
    vec3 root = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float tall = position.y;
  #endif
  float gust = 0.6 + 0.4 * sin(uTime * 0.37 + root.x * 0.13);
  float bend = uWind * gust * 0.011 * pow(max(tall, 0.0), 1.25);
  float swing = uTime * 1.25 + root.x * 0.45 + root.z * 0.3;
  transformed.x += bend * (sin(swing) + 0.35 * sin(swing * 2.3 + 1.0));
  transformed.z += bend * 0.6 * cos(swing * 0.83);
  transformed += uWind * gust * uFlutter * sin(uTime * vec3(4.1, 5.3, 3.7) + position.yzx * 23.0 + root.x);
`
/** Cây quanh nhà co lại khi đứng chắn giữa mắt nhìn và căn nhà. */
const CLEAR_VIEW = `
  #ifdef USE_INSTANCING
    if (uAim.w > 0.0) {
      vec2 stand = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
      vec2 sight = uAim.xz - uEye.xz;
      float along = clamp(dot(stand - uEye.xz, sight) / max(dot(sight, sight), 0.01), 0.0, 1.0);
      float off = distance(stand, uEye.xz + sight * along) - uAim.w * along;
      transformed *= max(smoothstep(2.0, 5.5, off), smoothstep(9.0, 14.0, uEye.y * (1.0 - along)));
    }
  #endif
`
function clearView(shader: WebGLProgramParametersWithUniforms) {
  shader.uniforms.uEye = eye
  shader.uniforms.uAim = aim
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uEye;\nuniform vec4 uAim;')
    .replace('#include <project_vertex>', `${CLEAR_VIEW}\n#include <project_vertex>`)
}
/** Bản sao của một vật liệu dành cho cảnh quanh nhà. */
export function scenery<T extends Material>(base: T): T {
  const m = base.clone() as T
  const before = base.onBeforeCompile
  const key = base.customProgramCacheKey()
  m.onBeforeCompile = (shader, gl) => {
    before.call(base, shader, gl)
    clearView(shader)
  }
  m.customProgramCacheKey = () => `scenery-${key}`
  return m
}

function sway(shader: WebGLProgramParametersWithUniforms, flutter: number) {
  shader.uniforms.uTime = time
  shader.uniforms.uWind = wind
  shader.uniforms.uFlutter = { value: flutter }
  shader.uniforms.uDaylight = daylight
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;\nuniform float uFlutter;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWAY}`)
  // Pháp tuyến hướng ra khỏi tán lá nên không lật theo mặt sau, tán cây nhờ vậy sáng tối mềm như một khối.
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);\nnonPerturbedNormal = normal;')
    // Nắng xuyên qua lá làm tán cây sáng lên từ bên trong.
    .replace('#include <common>', '#include <common>\nuniform float uDaylight;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uDaylight * vec3(0.1, 0.12, 0.03);')
}

const foliage = new Map<string, MeshStandardMaterial>()
export function foliageMaterial(kind: LeafKind | 'frond'): MeshStandardMaterial {
  let m = foliage.get(kind)
  if (!m) {
    // Tàu cau dựng bằng hình thật, các loại lá khác là ảnh cành lá cắt theo viền.
    m = new MeshStandardMaterial({
      vertexColors, roughness: 0.7, side: DoubleSide,
      ...(kind === 'frond' ? {} : { map: leafTexture(kind), alphaTest: 0.42, alphaToCoverage: true }),
    })
    const flutter = { broad: 0.007, needle: 0.003, bamboo: 0.009, small: 0.003, petal: 0.003, grass: 0.006, frond: 0.01 }[kind]
    m.onBeforeCompile = (s) => sway(s, flutter)
    m.customProgramCacheKey = () => 'foliage'
    foliage.set(kind, m)
  }
  return m
}

/* ---------- Nước ---------- */

function makeWater(deep: string, tiled: boolean): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: deep, roughness: 0.05, normalMap: rippleMap(), normalScale: new Vector2(0.55, 0.55), envMapIntensity: 1.3 })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.uniforms.uCaustic = { value: causticMap() }
    shader.uniforms.uTiled = { value: tiled ? 1 : 0 }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform sampler2D uCaustic;\nuniform float uTiled;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 lap = texture2D(normalMap, vNormalMapUv * 1.3 + vec2(uTime * 0.021, uTime * 0.013)).xy - 0.5;
        vec2 bed = vNormalMapUv * 13.0 + lap * 1.6;
        vec2 seam = abs(fract(bed) - 0.5);
        float line = smoothstep(0.44, 0.49, max(seam.x, seam.y));
        diffuseColor.rgb *= 1.0 + uTiled * (0.28 * line - 0.06);
        float glint = texture2D(uCaustic, vNormalMapUv * 1.4 + lap * 0.5 + uTime * 0.012).r * texture2D(uCaustic, vNormalMapUv.yx * 1.15 - uTime * 0.009).r;
        diffuseColor.rgb *= 1.0 + glint * (0.5 + uTiled);`)
      .replace('#include <normal_fragment_maps>', ShaderChunk.normal_fragment_maps.replaceAll(
        'texture2D( normalMap, vNormalMapUv )',
        '0.5 * (texture2D(normalMap, vNormalMapUv + vec2(uTime * 0.016, uTime * 0.009)) + texture2D(normalMap, vNormalMapUv.yx * 1.7 - vec2(uTime * 0.011, uTime * 0.019)))',
      ))
  }
  m.customProgramCacheKey = () => 'water'
  return m
}
let waters: { pool: MeshStandardMaterial; pond: MeshStandardMaterial; still: MeshStandardMaterial } | null = null
export const waterMaterial = (kind: 'pool' | 'pond' | 'still') =>
  (waters ??= { pool: makeWater('#3fb4c9', true), pond: makeWater('#27483f', false), still: makeWater('#b9dde0', false) })[kind]

let street: { road: MeshStandardMaterial; paving: MeshStandardMaterial } | null = null
export const streetMaterials = () => (street ??= { road: textured(asphaltMaps(), 0.8), paving: textured(pavingMaps(), 0.8) })

/* ---------- Sàn ---------- */

const plainFloors = new Map<FloorId, MeshStandardMaterial>()
const floors = new Map<FloorId, MeshStandardMaterial>()
const RELIEF: Partial<Record<FloorId, number>> = { grass: 1, gravel: 1, stone: 1, tatami: 0.8, terracotta: 0.8 }

async function makeFloor(id: FloorId): Promise<MeshStandardMaterial> {
  const m = textured(await floorMaps(id), RELIEF[id] ?? 0.6)
  floors.set(id, m)
  return m
}
export const loadFloors = (ids: Iterable<FloorId>) => Promise.all([...ids].map((id) => floors.get(id) ?? makeFloor(id)))

/** Màu tạm của các sàn mà màu trên mặt bằng nhạt hơn hẳn vân thật, để cảnh không lóe sáng lúc mới mở. */
const WAITING: Partial<Record<FloorId, string>> = { grass: '#64782f', terracotta: '#b0583f' }

/** Sàn cùng loại với hoa văn trên mặt bằng; màu trơn trong lúc chờ tính vân. */
export function useFloorMaterial(id: FloorId): MeshStandardMaterial {
  const [ready, setReady] = useState(() => floors.has(id))
  useEffect(() => {
    let alive = true
    setReady(floors.has(id))
    if (!floors.has(id))
      loadFloors([id]).then(
        () => alive && setReady(true),
        (e) => console.warn('Không tạo được vân sàn, dùng màu trơn', e),
      )
    return () => {
      alive = false
    }
  }, [id])
  const done = ready && floors.get(id)
  if (done) return done
  let m = plainFloors.get(id)
  if (!m) plainFloors.set(id, (m = plain(WAITING[id] ?? FLOORS[id].base)))
  return m
}
