import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { CanvasTexture, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three'
import { FLOOR_IDS, FLOORS } from '../editor/floors'
import { DEFAULT_PAINT } from '../model/paints'
import type { FloorId } from '../model/types'

const matte = (color: string) => new MeshStandardMaterial({ color, roughness: 0.95 })

export const materials = {
  wall: matte(DEFAULT_PAINT),
  /** Mặt trên của tường tô mực như nét cắt trên mặt bằng. */
  cap: matte('#20303a'),
  selected: matte('#f0a51f'),
  slab: matte('#c9d2cf'),
  ceiling: matte('#fbfaf6'),
  frame: new MeshStandardMaterial({ color: '#1d6456', roughness: 0.6 }),
  leaf: new MeshStandardMaterial({ color: '#2c7a6a', roughness: 0.6 }),
  metal: new MeshStandardMaterial({ color: '#c9a14a', roughness: 0.35, metalness: 0.6 }),
  glass: new MeshStandardMaterial({ color: '#a9d3e2', roughness: 0.1, transparent: true, opacity: 0.35, depthWrite: false }),
  /** Tường đang ẩn: không hiện ra nhưng vẫn đổ bóng, để nắng trong nhà không nhảy khi xoay. */
  hidden: new MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
}

const paints = new Map<string, MeshStandardMaterial>()
export function paintMaterial(color: string = DEFAULT_PAINT): MeshStandardMaterial {
  let m = paints.get(color)
  if (!m) paints.set(color, (m = matte(color)))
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
