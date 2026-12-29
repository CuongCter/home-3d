import { create } from 'zustand'
import { isEmptyProject } from './model/storeys'
import { useStore } from './store'

/** Những bước đầu tiên mà người mới nên thử; tự đánh dấu khi họ làm xong. */
export type Step = 'wall' | 'opening' | 'furnish' | 'model' | 'export'

const KEY = 'home-3d/huong-dan'

interface Guide {
  done: Step[]
  hidden: boolean
}

function load(): Guide {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (Array.isArray(saved?.done)) return { done: saved.done, hidden: !!saved.hidden }
  } catch {
    // Trình duyệt chặn bộ nhớ thì hướng dẫn chỉ hiện lại từ đầu.
  }
  return { done: [], hidden: false }
}

export const useGuide = create<Guide>()(load)

useGuide.subscribe((s) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // Không lưu được thì thôi, không ảnh hưởng tới bản vẽ.
  }
})

export function markDone(step: Step) {
  const { done } = useGuide.getState()
  if (!done.includes(step)) useGuide.setState({ done: [...done, step] })
}

export function startGuide() {
  if (!isEmptyProject(useStore.getState().project)) markDone('wall')
  useStore.subscribe((s, prev) => {
    if (s.viewMode !== 'plan') markDone('model')
    if (s.project === prev.project) return
    if (!isEmptyProject(s.project)) markDone('wall')
    // Mở mẫu có sẵn cửa và nội thất thì chưa tính là đã tự làm.
    if (s.project.id !== prev.project.id || s.project.floors.length !== prev.project.floors.length) return
    const count = (key: 'openings' | 'furniture') =>
      s.project.floors.reduce((n, f, i) => n + f[key].length - prev.project.floors[i][key].length, 0)
    if (count('openings') > 0) markDone('opening')
    if (count('furniture') > 0) markDone('furnish')
  })
}
