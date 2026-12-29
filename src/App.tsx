import { lazy, Suspense, useEffect } from 'react'
import { Canvas } from './editor/Canvas'
import { TextField } from './editor/fields'
import { Inspector } from './editor/Inspector'
import { FloorStack } from './editor/FloorStack'
import { CostDialog } from './dialogs/CostDialog'
import { ExportDialog } from './dialogs/ExportDialog'
import { HelpDialog } from './dialogs/HelpDialog'
import { StartDialog } from './dialogs/StartDialog'
import { openProjectFile, pickProjectFile, saveProjectFile } from './export/files'
import { isEmptyProject } from './model/storeys'
import { useStore, type Tool, type ViewMode } from './store'

// Three.js khá nặng nên chỉ tải khi người dùng mở phần 3D.
const loadView3D = () => import('./view3d/View3D')
const View3D = lazy(loadView3D)

const TOOLS: { id: Tool; label: string; key: string; icon: string }[] = [
  { id: 'select', label: 'Chọn', key: 'V', icon: 'M6 3l13 9-6 1.2L10 19z' },
  { id: 'wall', label: 'Tường', key: 'W', icon: 'M3 3h18v18h-4V7H3z' },
  { id: 'door', label: 'Cửa đi', key: 'D', icon: 'M2 20h4M18 20h4M6 20V6a14 14 0 0 1 12 14' },
  { id: 'window', label: 'Cửa sổ', key: 'S', icon: 'M2 8v8M22 8v8M2 8h20M2 16h20M2 12h20' },
  { id: 'furnish', label: 'Nội thất', key: 'N', icon: 'M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11a2 2 0 0 1 4 0v3h10v-3a2 2 0 0 1 4 0v7H3zM5 18v2M19 18v2' },
]

const VIEWS: { id: ViewMode; label: string }[] = [
  { id: 'plan', label: 'Mặt bằng' },
  { id: 'split', label: 'Song song' },
  { id: 'model', label: '3D' },
]

const LOCKED = 'Bấm Chỉnh sửa trước'

const SAVE_TEXT = { saved: 'Đã lưu trên máy này', saving: 'Đang lưu', failed: 'Chưa lưu được' }

export function App() {
  const { project, past, future, tool, saveState, notice, viewMode, editing, setTool, setEditing, undo, redo, rename, dialog } = useStore()
  const empty = isEmptyProject(project)
  useEffect(() => {
    // Tải sẵn lúc máy rảnh để lần đầu mở 3D không phải chờ.
    const load = () => void loadView3D().catch(() => {})
    if (!('requestIdleCallback' in window)) return void setTimeout(load, 2000)
    const id = requestIdleCallback(load, { timeout: 5000 })
    return () => cancelIdleCallback(id)
  }, [])
  return (
    <div
      className="app"
      // Thả tệp bản vẽ vào trang là mở luôn.
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const file = e.dataTransfer.files[0]
        if (file) void openProjectFile(file)
      }}
    >
      <header>
        <TextField label="Tên bản vẽ" hideLabel value={project.name} readOnly={!editing} onChange={rename} />
        <span className={`save ${saveState}`} role="status">{SAVE_TEXT[saveState]}</span>
        <div className="segments" role="group" aria-label="Chế độ xem">
          {VIEWS.map((v) => (
            <button key={v.id} aria-pressed={viewMode === v.id} onClick={() => useStore.setState({ viewMode: v.id })}>
              {v.label}
            </button>
          ))}
        </div>
        <div className="actions">
          <button className="button" onClick={undo} disabled={!editing || !past.length} title={editing ? 'Ctrl+Z' : LOCKED}>Hoàn tác</button>
          <button className="button" onClick={redo} disabled={!editing || !future.length} title={editing ? 'Ctrl+Shift+Z' : LOCKED}>Làm lại</button>
          <button className="button" popoverTarget="file-menu">Tệp</button>
          <div id="file-menu" popover="auto" className="menu" onClick={(e) => e.currentTarget.hidePopover()}>
            <button onClick={() => useStore.setState({ dialog: 'start' })}>Bản vẽ mới</button>
            <button onClick={pickProjectFile}>Mở tệp</button>
            <button onClick={() => saveProjectFile()} disabled={empty}>Lưu tệp về máy <kbd>Ctrl S</kbd></button>
            <button onClick={() => useStore.setState({ dialog: 'cost' })} disabled={empty}>Dự toán chi phí</button>
            <button onClick={() => useStore.setState({ dialog: 'help' })}>Phím tắt và thao tác <kbd>?</kbd></button>
          </div>
          <button className="button primary" disabled={empty} title="Ctrl+P" onClick={() => useStore.setState({ dialog: 'export' })}>
            Xuất
          </button>
        </div>
      </header>
      <nav aria-label="Công cụ">
        {/* Bản vẽ còn trống thì chưa có gì để xem. */}
        <button
          className="mode"
          disabled={editing && empty}
          title={editing ? 'Khóa bản vẽ lại và chỉ xem (E)' : 'Dời đồ, sửa tường, cửa và màu sắc (E)'}
          onClick={() => setEditing(!editing)}
        >
          <svg viewBox="0 0 24 24" aria-hidden><path d={editing ? 'M4 12.5l5.5 5.5L20 6.5' : 'M4 20l1-5L16 4l4 4L9 19zM13.5 6.5l4 4'} /></svg>
          {editing ? 'Xong' : 'Chỉnh sửa'}
        </button>
        {editing && TOOLS.map((t) => (
          <button key={t.id} aria-pressed={tool === t.id} title={`${t.label} (${t.key})`} onClick={() => setTool(t.id)}>
            <svg viewBox="0 0 24 24" aria-hidden><path d={t.icon} /></svg>
            {t.label}
          </button>
        ))}
        <FloorStack />
      </nav>
      <main>
        {notice && (
          <div className={`notice ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
            <p>{notice.text}</p>
            <button className="button" onClick={() => useStore.setState({ notice: null })}>Đóng</button>
          </div>
        )}
        <div className={`panes ${viewMode}`}>
          {/* Mặt bằng luôn được giữ lại vì nó cũng xử lý phím tắt. */}
          <Canvas />
          {viewMode !== 'plan' && (
            <Suspense fallback={<p className="view3d-message">Đang mở phần 3D</p>}>
              <View3D />
            </Suspense>
          )}
        </div>
      </main>
      <Inspector />
      {dialog === 'start' && <StartDialog />}
      {dialog === 'export' && !empty && <ExportDialog />}
      {dialog === 'cost' && !empty && <CostDialog />}
      {dialog === 'help' && <HelpDialog />}
    </div>
  )
}
