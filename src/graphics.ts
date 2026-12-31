import { create } from 'zustand'

/** Lựa chọn hình ảnh của phần 3D, nhớ riêng trên từng máy vì tùy sức máy. */
interface Graphics {
  /** Gió, nước, mây, cá, lửa… Tắt thì cảnh đứng yên và máy đỡ tốn pin. */
  motion: boolean
  /** Bóng tiếp xúc, quầng sáng và vườn cỏ dày. */
  rich: boolean
}
const KEY = 'home-3d/hinh-anh'

function initial(): Graphics {
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const defaults = { motion: !calm, rich: true }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return {
      motion: typeof saved?.motion === 'boolean' ? saved.motion : defaults.motion,
      rich: typeof saved?.rich === 'boolean' ? saved.rich : defaults.rich,
    }
  } catch {
    return defaults
  }
}

export const useGraphics = create<Graphics>()(initial)

export function setGraphics(patch: Partial<Graphics>) {
  useGraphics.setState(patch)
  try {
    const { motion, rich } = useGraphics.getState()
    localStorage.setItem(KEY, JSON.stringify({ motion, rich }))
  } catch {
    // Không lưu được thì lựa chọn chỉ có tác dụng trong lần mở này.
  }
}
