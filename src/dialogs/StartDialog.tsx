import { useMemo } from 'react'
import { floorOf, FLOORS } from '../editor/floors'
import { planBounds, PlanShapes } from '../editor/PlanShapes'
import { pickProjectFile, saveProjectFile } from '../export/files'
import { TEMPLATES, type Template } from '../model/templates'
import { emptyProject, type Plan } from '../model/types'
import { isEmptyProject } from '../model/storeys'
import { useStore } from '../store'
import { closeDialog, Dialog } from './Dialog'

let drawings: Map<string, Plan> | null = null
const templatePlans = () => (drawings ??= new Map(TEMPLATES.map((t) => [t.id, t.build().floors[0]])))

export function StartDialog() {
  const busy = useStore((s) => !isEmptyProject(s.project))
  const plans = useMemo(templatePlans, [])

  const open = (t: Template) => {
    useStore.getState().replaceProject(t.build())
    // Lần đầu dùng thì cho thấy ngay căn nhà ở cả hai dạng, nếu màn hình đủ rộng.
    if (!busy && window.innerWidth > 860) useStore.setState({ viewMode: 'split' })
    closeDialog()
  }

  return (
    <Dialog title={busy ? 'Tạo bản vẽ mới' : 'Bạn muốn bắt đầu từ đâu?'} className="start">
      <p>
        {busy
          ? 'Bản đang mở sẽ được thay bằng bản mới. Lưu tệp về máy trước nếu bạn còn cần nó.'
          : 'Chọn một mẫu nhà rồi sửa theo ý bạn, hoặc tự vẽ từ bức tường đầu tiên.'}{' '}
        Các mẫu dưới đây được vẽ cùng một tỉ lệ.
      </p>
      <ul>
        {TEMPLATES.map((t) => (
          <li key={t.id}>
            <button onClick={() => open(t)}>
              <TemplateDrawing plan={plans.get(t.id)!} />
              <strong>{t.name}</strong>
              <span>{t.note}</span>
            </button>
          </li>
        ))}
      </ul>
      <footer>
        <button
          className="button"
          onClick={() => {
            useStore.getState().replaceProject(emptyProject())
            closeDialog()
          }}
        >
          Vẽ từ đầu
        </button>
        <button
          className="button"
          onClick={() => {
            pickProjectFile()
            closeDialog()
          }}
        >
          Mở tệp đã lưu
        </button>
        {busy && <button className="button" onClick={() => saveProjectFile()}>Lưu bản đang mở về máy</button>}
      </footer>
    </Dialog>
  )
}

function TemplateDrawing({ plan }: { plan: Plan }) {
  const b = planBounds(plan)
  return (
    <svg
      className="template-drawing"
      viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`}
      style={{ '--w': b.w / 1000, '--h': b.h / 1000 } as React.CSSProperties}
      aria-hidden
    >
      <PlanShapes plan={plan} fill={(l) => FLOORS[floorOf(l)].base} />
    </svg>
  )
}
