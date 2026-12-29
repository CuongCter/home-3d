import { useMemo } from 'react'
import { floorOf, FLOORS } from '../editor/floors'
import { planBounds, PlanShapes } from '../editor/PlanShapes'
import { pickProjectFile, saveProjectFile } from '../export/files'
import { frontElevation, type Elevation } from '../model/elevation'
import { LOCAL_TEMPLATES, type Template } from '../model/templates'
import { STYLE_TEMPLATES } from '../model/styleTemplates'
import { emptyProject, type Plan } from '../model/types'
import { isEmptyProject } from '../model/storeys'
import { useStore } from '../store'
import { closeDialog, Dialog } from './Dialog'

let drawings: { plans: Map<string, Plan>; fronts: Map<string, Elevation> } | null = null
const drawTemplates = () =>
  (drawings ??= {
    plans: new Map(LOCAL_TEMPLATES.map((t) => [t.id, t.build().floors[0]])),
    fronts: new Map(STYLE_TEMPLATES.map((t) => [t.id, frontElevation(t.build())])),
  })

export function StartDialog() {
  const busy = useStore((s) => !isEmptyProject(s.project))
  const { plans, fronts } = useMemo(drawTemplates, [])

  const open = (t: Template, whole: boolean) => {
    useStore.getState().replaceProject(t.build())
    // Nhà theo phong cách thì cho xem trọn vẻ ngoài trước, còn lại nhìn thẳng vào các phòng.
    useStore.setState(whole ? { wallMode: 'full', floorsShown: 'all' } : { wallMode: 'auto', floorsShown: 'active' })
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
        Các mẫu trong mỗi nhóm được vẽ cùng một tỉ lệ.
      </p>
      <h3>Theo phong cách</h3>
      <ul className="styles">
        {STYLE_TEMPLATES.map((t) => (
          <li key={t.id}>
            <button onClick={() => open(t, true)}>
              <FrontDrawing front={fronts.get(t.id)!} />
              <strong>{t.name}</strong>
              <span>{t.note}</span>
            </button>
          </li>
        ))}
      </ul>
      <h3>Nhà hay gặp ở Việt Nam</h3>
      <ul>
        {LOCAL_TEMPLATES.map((t) => (
          <li key={t.id}>
            <button onClick={() => open(t, false)}>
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
            useStore.setState({ wallMode: 'auto', floorsShown: 'active' })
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

function FrontDrawing({ front: { pieces, x, y, w, h } }: { front: Elevation }) {
  return (
    <svg
      className="front-drawing"
      viewBox={`${x} ${y} ${w} ${h + 90}`}
      style={{ '--w': w / 1000, '--h': (h + 90) / 1000 } as React.CSSProperties}
      aria-hidden
    >
      {pieces.map((p, i) => {
        if (!p.round) return <polygon key={i} points={p.points.map((q) => `${q.x},${q.y}`).join(' ')} fill={p.fill} stroke={p.fill} />
        const [a, , c] = p.points
        return <ellipse key={i} cx={(a.x + c.x) / 2} cy={(a.y + c.y) / 2} rx={Math.abs(c.x - a.x) / 2} ry={Math.abs(c.y - a.y) / 2} fill={p.fill} />
      })}
      <rect x={x} y={0} width={w} height={90} className="ground" />
    </svg>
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
