import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Choice } from '../editor/fields'
import { planBounds } from '../editor/PlanShapes'
import { download, fileName } from '../export/files'
import { layoutSheet, type Paper } from '../export/layout'
import { captureModel } from '../export/modelCapture'
import { PlanSheet } from '../export/PlanSheet'
import { sheetToPng } from '../export/rasterize'
import { markDone } from '../guide'
import type { Plan } from '../model/types'
import { useStore } from '../store'
import { Dialog } from './Dialog'

const IMAGE_WIDTH = 2400

export function ExportDialog() {
  const project = useStore((s) => s.project)
  const { name, floors } = project
  const drawn = floors.filter((f) => f.walls.length)
  const [shown, setShown] = useState(() => floors[Math.min(useStore.getState().floor, floors.length - 1)].id)
  const plan = drawn.find((f) => f.id === shown) ?? drawn[0]
  const [paper, setPaper] = useState<Paper>('A4')
  const [furniture, setFurniture] = useState(true)
  const [patterns, setPatterns] = useState(true)
  const [busy, setBusy] = useState<'plan' | 'model' | null>(null)
  const [error, setError] = useState('')
  const preview = useRef<HTMLDivElement>(null)

  // Mọi tầng dùng chung khổ, tỉ lệ và vị trí, nên các tờ chồng lên nhau là khớp.
  const layout = useMemo(() => {
    const all = project.floors.filter((f) => f.walls.length).map(planBounds)
    const x = Math.min(...all.map((b) => b.x))
    const y = Math.min(...all.map((b) => b.y))
    const w = Math.max(...all.map((b) => b.x + b.w)) - x
    return layoutSheet(paper, { x, y, w, h: Math.max(...all.map((b) => b.y + b.h)) - y })
  }, [paper, project.floors])
  const several = drawn.length > 1
  const sheetOf = (f: Plan) => (
    <PlanSheet
      key={f.id}
      plan={f}
      below={floors[floors.indexOf(f) - 1]}
      north={project.site?.north}
      several={several}
      name={name}
      layout={layout}
      furniture={furniture}
      patterns={patterns}
    />
  )

  const run = async (kind: 'plan' | 'model', make: () => Promise<Blob>, suffix: string, failure: string) => {
    setBusy(kind)
    setError('')
    try {
      download(await make(), fileName(name, suffix))
      markDone('export')
    } catch (e) {
      console.warn(e)
      setError(failure)
    }
    setBusy(null)
  }

  return (
    <Dialog title="Xuất bản vẽ" className="export">
      <div className="export-columns">
        <div className={`preview ${layout.w > layout.h ? 'landscape' : 'portrait'}`} ref={preview}>{sheetOf(plan)}</div>
        <div className="export-options">
          <section>
            <h3>Mặt bằng</h3>
            {several && (
              <Choice label="Tầng" value={plan.id} options={drawn.map((f) => ({ value: f.id, label: f.name }))} onChange={setShown} />
            )}
            <Choice
              label="Khổ giấy"
              value={paper}
              options={[{ value: 'A4', label: 'A4' }, { value: 'A3', label: 'A3' }]}
              onChange={setPaper}
            />
            <label className="check">
              <input type="checkbox" checked={furniture} onChange={(e) => setFurniture(e.target.checked)} />
              Kèm nội thất
            </label>
            <label className="check">
              <input type="checkbox" checked={patterns} onChange={(e) => setPatterns(e.target.checked)} />
              Kèm màu và hoa văn sàn
            </label>
            <p>Tỉ lệ 1:{layout.scale}. Khi in, chọn cỡ 100% để đo được bằng thước.</p>
            <button
              className="button primary"
              onClick={() => {
                markDone('export')
                window.print()
              }}
            >
              {several ? `In hoặc lưu PDF cả ${drawn.length} tầng` : 'In hoặc lưu PDF'}
            </button>
            <button
              className="button"
              disabled={!!busy}
              onClick={() =>
                run(
                  'plan',
                  () => sheetToPng(preview.current!.querySelector('svg')!),
                  several ? fileName(plan.name, '-mat-bang.png').replace(/^/, '-') : '-mat-bang.png',
                  'Không tạo được ảnh mặt bằng. Hãy thử lại, hoặc dùng “In hoặc lưu PDF”.',
                )
              }
            >
              {busy === 'plan' ? 'Đang tạo ảnh' : several ? `Tải ảnh ${plan.name.toLowerCase()}` : 'Tải ảnh mặt bằng'}
            </button>
          </section>
          <section>
            <h3>Hình 3D</h3>
            <p>Ảnh giữ đúng góc nhìn và cách hiện tường bạn đang chọn ở phần 3D.</p>
            <button
              className="button"
              disabled={!!busy}
              onClick={() =>
                run('model', () => captureModel(IMAGE_WIDTH), '-3d.png', 'Không chụp được hình 3D. Hãy mở phần 3D, đợi căn nhà hiện ra rồi thử lại.')
              }
            >
              {busy === 'model' ? 'Đang chụp' : 'Tải ảnh 3D'}
            </button>
          </section>
          {error && <p className="warning" role="alert">{error}</p>}
        </div>
      </div>
      {/* Bản dành cho máy in nằm ngoài giao diện; styles.css chỉ cho nó hiện lúc in. */}
      {createPortal(
        <div className="print-root">
          <style>{`@page { size: ${layout.w}mm ${layout.h}mm; margin: 0 }`}</style>
          {drawn.map(sheetOf)}
        </div>,
        document.body,
      )}
    </Dialog>
  )
}
