import { useGuide, type Step } from '../guide'
import { isEmptyProject } from '../model/storeys'
import { useStore } from '../store'

const STEPS: { id: Step; label: string; go: () => void }[] = [
  { id: 'wall', label: 'Chọn mẫu nhà hoặc tự vẽ tường', go: () => useStore.setState({ dialog: 'start' }) },
  { id: 'opening', label: 'Đặt một cửa đi hoặc cửa sổ', go: () => useStore.getState().setTool('door') },
  { id: 'furnish', label: 'Kê một món nội thất', go: () => useStore.getState().setTool('furnish') },
  { id: 'model', label: 'Xem căn nhà ở dạng 3D', go: () => useStore.setState({ viewMode: 'split' }) },
  { id: 'export', label: 'Xuất ảnh hoặc bản in', go: () => useStore.setState({ dialog: 'export' }) },
]

export function FirstSteps() {
  const { done, hidden } = useGuide()
  const empty = useStore((s) => isEmptyProject(s.project))
  if (hidden || STEPS.every((s) => done.includes(s.id))) return null
  return (
    <section className="first-steps">
      <h2>Các bước đầu</h2>
      <ol>
        {STEPS.map((s) => {
          const finished = done.includes(s.id)
          return (
            <li key={s.id} className={finished ? 'done' : undefined}>
              {/* Chưa có tường thì các bước sau chưa làm được. */}
              <button onClick={s.go} disabled={empty && s.id !== 'wall'}>
                <svg viewBox="0 0 18 18" aria-hidden>
                  <circle cx="9" cy="9" r="8" />
                  {finished && <path d="M5 9.3l2.7 2.7L13 6.5" />}
                </svg>
                {s.label}
                {finished && <span className="sr-only"> (đã xong)</span>}
              </button>
            </li>
          )
        })}
      </ol>
      <button className="link" onClick={() => useGuide.setState({ hidden: true })}>Ẩn hướng dẫn</button>
    </section>
  )
}
