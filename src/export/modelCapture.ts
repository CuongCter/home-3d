import { useStore } from '../store'

/** Chụp cảnh 3D đang xem thành ảnh rộng `width` px. */
export type Capture = (width: number) => Promise<Blob>

let current: Capture | null = null
const waiting = new Set<(c: Capture) => void>()

/** Phần 3D tự đăng ký khi đã dựng xong cảnh, và rút lại khi đóng. */
export function registerCapture(capture: Capture): () => void {
  current = capture
  waiting.forEach((resolve) => resolve(capture))
  waiting.clear()
  return () => {
    if (current === capture) current = null
  }
}

const WAIT = 20_000

/** Nếu phần 3D đang đóng thì mở ra cạnh mặt bằng rồi mới chụp. */
export async function captureModel(width: number): Promise<Blob> {
  if (useStore.getState().viewMode === 'plan') useStore.setState({ viewMode: 'split' })
  const capture =
    current ??
    (await new Promise<Capture>((resolve, reject) => {
      waiting.add(resolve)
      setTimeout(() => {
        waiting.delete(resolve)
        reject(new Error('Phần 3D không mở được'))
      }, WAIT)
    }))
  return capture(width)
}
