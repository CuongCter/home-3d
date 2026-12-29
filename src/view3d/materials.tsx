import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { CanvasTexture, Color, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three'
import { FLOOR_IDS, FLOORS } from '../editor/floors'
import { DEFAULT_PAINT } from '../model/paints'
import { DEFAULT_TRIM } from '../model/roof'
import type { FloorId } from '../model/types'

const matte = (color: string) => new MeshStandardMaterial({ color, roughness: 0.95 })

export const materials = {
  wall: matte(DEFAULT_PAINT),
  /** Mặt trên của tường tô mực như nét cắt trên mặt bằng. */
  cap: matte('#20303a'),
  selected: matte('#f0a51f'),
  slab: matte('#c9d2cf'),
  ceiling: matte('#fbfaf6'),
  metal: new MeshStandardMaterial({ color: '#c9a14a', roughness: 0.35, metalness: 0.6 }),
  glass: new MeshStandardMaterial({ color: '#a9d3e2', roughness: 0.1, transparent: true, opacity: 0.35, depthWrite: false }),
  /** Giấy của cửa shoji: đục nhưng vẫn cho ánh sáng tản qua. */
  paper: new MeshStandardMaterial({ color: '#fbf6e9', roughness: 1, transparent: true, opacity: 0.92, emissive: '#fff4d8', emissiveIntensity: 0.18 }),
  /** Tường đang ẩn: không hiện ra nhưng vẫn đổ bóng, để nắng trong nhà không nhảy khi xoay. */
  hidden: new MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
}

const paints = new Map<string, MeshStandardMaterial>()
export function paintMaterial(color: string = DEFAULT_PAINT): MeshStandardMaterial {
  let m = paints.get(color)
  if (!m) paints.set(color, (m = matte(color)))
  return m
}

const trims = new Map<string, { frame: MeshStandardMaterial; leaf: MeshStandardMaterial }>()
/** Khung giữ đúng màu đã chọn, cánh nhạt hơn một chút để tách khỏi khung. */
function trimPair(color: string) {
  let pair = trims.get(color)
  if (!pair) {
    const make = (lighter: number) =>
      new MeshStandardMaterial({ color: new Color(color).lerp(new Color('#ffffff'), lighter), roughness: 0.6 })
    trims.set(color, (pair = { frame: make(0), leaf: make(0.07) }))
  }
  return pair
}
export const trimMaterial = (color: string = DEFAULT_TRIM) => trimPair(color).frame
export const leafMaterial = (color: string = DEFAULT_TRIM) => trimPair(color).leaf

/** Vân ngói xám nhạt, nhân với màu ngói. Một ô rộng 300, cao 340 mm. */
let tilePattern: CanvasTexture | null = null
function tileTexture(): CanvasTexture {
  if (tilePattern) return tilePattern
  const [w, h] = [96, 108]
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const wave = ctx.createLinearGradient(0, 0, w, 0)
  for (const [at, shade] of [[0, '#b4b4b4'], [0.14, '#dcdcdc'], [0.45, '#ffffff'], [0.8, '#e2e2e2'], [1, '#b4b4b4']] as const) wave.addColorStop(at, shade)
  ctx.fillStyle = wave
  ctx.fillRect(0, 0, w, h)
  const lap = ctx.createLinearGradient(0, h * 0.78, 0, h)
  lap.addColorStop(0, 'rgba(0,0,0,0)')
  lap.addColorStop(1, 'rgba(0,0,0,.38)')
  ctx.fillStyle = lap
  ctx.fillRect(0, h * 0.78, w, h)
  const texture = new CanvasTexture(canvas)
  texture.flipY = false
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(1 / 300, 1 / 340)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return (tilePattern = texture)
}
const roofs = new Map<string, MeshStandardMaterial>()
export function tileMaterial(color: string): MeshStandardMaterial {
  let m = roofs.get(color)
  if (!m) roofs.set(color, (m = new MeshStandardMaterial({ color, map: tileTexture(), roughness: 0.9 })))
  return m
}

const PX_PER_MM = 1.28

async function motifTexture(id: FloorId): Promise<CanvasTexture> {
  const { w, h, base, line, art } = FLOORS[id]
  const width = Math.round(w * PX_PER_MM)
  const height = Math.round(h * PX_PER_MM)
  const host = document.createElement('div')
  const root = createRoot(host)
  flushSync(() =>
    root.render(
      <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`0 0 ${w} ${h}`}>
        <rect width={w} height={h} fill={base} />
        {art(line)}
      </svg>,
    ),
  )
  const image = new Image()
  image.src = `data:image/svg+xml,${encodeURIComponent(host.innerHTML)}`
  root.unmount()
  await image.decode()

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(image, 0, 0, width, height)
  const texture = new CanvasTexture(canvas)
  texture.flipY = false
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(1 / w, 1 / h)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

type FloorMaterials = Record<FloorId, MeshStandardMaterial>
const plainFloors = Object.fromEntries(FLOOR_IDS.map((k) => [k, matte(FLOORS[k].base)])) as FloorMaterials
let patterned: Promise<FloorMaterials> | null = null

export const loadFloors = () =>
  (patterned ??= Promise.resolve().then(async () => {
    const entries = FLOOR_IDS.map(
      async (k) => [k, new MeshStandardMaterial({ map: await motifTexture(k), roughness: 0.85 })] as const,
    )
    return Object.fromEntries(await Promise.all(entries)) as FloorMaterials
  }))

/** Sàn dùng lại đúng hoa văn của mặt bằng 2D; màu trơn trong lúc chờ vẽ hoa văn. */
export function useFloorMaterials(): FloorMaterials {
  const [floors, setFloors] = useState(plainFloors)
  useEffect(() => {
    let alive = true
    loadFloors().then(
      (f) => alive && setFloors(f),
      (e) => console.warn('Không vẽ được hoa văn sàn, dùng màu trơn', e),
    )
    return () => {
      alive = false
    }
  }, [])
  return floors
}
