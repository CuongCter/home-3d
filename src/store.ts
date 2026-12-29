import { create } from 'zustand'
import {
  addFurniture, createFurniture, deleteFurniture, duplicateFurniture, normalizeAngle, snapFurniture, updateFurniture,
  type FurnitureSnapOptions,
} from './model/furniture'
import { deleteOpening, deleteWall, derive, normalize } from './model/plan'
import type { Group } from './model/catalog'
import { elevations, fitStairs, isEmptyProject, newFloor, type CopyMode } from './model/storeys'
import { DEFAULT_ROOF } from './model/roof'
import { DEFAULT_SITE, type DayId } from './model/sun'
import { emptyProject, newId, type DoorStyle, type Furniture, type Id, type Plan, type Project, type Roof, type Site, type Vec } from './model/types'

export type Tool = 'select' | 'wall' | 'door' | 'window' | 'furnish'
export type Selection = { type: 'wall' | 'opening' | 'point' | 'room' | 'furniture'; id: Id } | null
/** Màn hình = tọa độ mm × k + (x, y). */
export interface View {
  x: number
  y: number
  k: number
}
/** Xem mặt bằng, xem cả hai cạnh nhau, hay chỉ xem 3D. */
export type ViewMode = 'plan' | 'split' | 'model'
/** Tự ẩn tường ngoài che khuất, cắt ngang ở 1,2 m, hay giữ đủ chiều cao. */
export type WallMode = 'auto' | 'cut' | 'full'
export type DialogId = 'start' | 'export' | 'help' | 'cost'
/** Nhà nhiều tầng: xem tới tầng đang vẽ, hay xem cả nhà. */
export type FloorsShown = 'active' | 'all'
export interface SunStudy {
  on: boolean
  day: DayId
  /** Phút tính từ 0 giờ. */
  minutes: number
}
export interface Notice {
  kind: 'error' | 'info'
  text: string
}
export type SaveState = 'saved' | 'saving' | 'failed'

const HISTORY_LIMIT = 200
export const MIN_ZOOM = 0.01
export const MAX_ZOOM = 1.5

interface State {
  project: Project
  past: Project[]
  future: Project[]
  /** Bản trước khi bắt đầu kéo; khác null nghĩa là đang kéo dở. */
  base: Project | null

  /** Tầng đang vẽ, đếm từ 0 ở dưới cùng. */
  floor: number
  /** Chỉ khi bật chỉnh sửa thì bản vẽ mới thay đổi được; còn lại là chỉ xem. */
  editing: boolean
  tool: Tool
  selection: Selection
  /** Các góc của chuỗi tường đang vẽ. */
  chain: Vec[]
  /** Món đang cầm trên tay, chờ đặt xuống. */
  placing: { type: string; angle: number } | null
  /** Vị trí món đang cầm nếu đặt ngay lúc này; cả 2D và 3D cùng hiện. */
  ghost: Furniture | null
  view: View
  viewport: { w: number; h: number }
  viewMode: ViewMode
  wallMode: WallMode
  floorsShown: FloorsShown
  sun: SunStudy
  /** Đang đi dạo trong nhà. */
  walking: boolean
  libraryGroup: Group
  /** Tăng lên mỗi khi cần đưa máy quay 3D về vị trí nhìn trọn căn nhà. */
  modelFit: number
  saveState: SaveState
  notice: Notice | null
  dialog: DialogId | null

  wall: { thickness: number; height: number }
  door: { style: DoorStyle; width: number; height: number }
  window: { width: number; height: number; sill: number }

  commit: (plan: Plan) => void
  replaceProject: (project: Project) => void
  rename: (name: string) => void
  setSite: (patch: Partial<Site>) => void
  /** Sơn mặt ngoài là của cả căn nhà nên áp cho mọi tầng. */
  setFacade: (color: string) => void
  setCost: (cost: Project['cost']) => void
  setRoof: (patch: Partial<Roof>) => void
  setTrim: (color: string) => void
  setFloor: (index: number) => void
  addFloor: (mode: CopyMode) => void
  deleteFloor: (index: number) => void
  beginDrag: () => void
  dragTo: (plan: Plan) => void
  endDrag: () => void
  cancelDrag: () => void
  undo: () => void
  redo: () => void
  setEditing: (on: boolean) => void
  setTool: (tool: Tool) => void
  select: (selection: Selection) => void
  deleteSelected: () => void
  pickUp: (type: string) => void
  moveGhost: (at: Vec, options: FurnitureSnapOptions) => void
  /** Đặt món đang cầm; `keep` để cầm tiếp một món giống vậy. */
  placeGhost: (keep: boolean) => void
  dropGhost: () => void
  /** Xoay món đang cầm hoặc đang chọn. */
  rotate: (degrees: number) => void
  nudge: (dx: number, dy: number) => void
  duplicate: () => void
  fit: () => void
  fitModel: () => void
  zoomBy: (factor: number, at?: Vec) => void
}

/** Mặt bằng của tầng `floor`, mặc định là tầng đang vẽ. */
export const planOf = (project: Project, floor = useStore.getState().floor): Plan =>
  project.floors[Math.min(floor, project.floors.length - 1)]
const withPlan = (project: Project, plan: Plan): Project => {
  const fitted = fitStairs(plan)
  return { ...project, floors: project.floors.map((f) => (f.id === plan.id ? fitted : f)) }
}

/** Hoàn tác một việc ở tầng khác thì chuyển sang tầng đó để thấy điều vừa đổi. */
function changedFloor(from: Project, to: Project, current: number): number {
  const last = to.floors.length - 1
  if (from.id !== to.id) return 0
  if (to.floors[current] && to.floors[current] !== from.floors[current]) return current
  const at = to.floors.findIndex((f, i) => f !== from.floors[i])
  return at >= 0 ? at : Math.min(current, last)
}

/** Bỏ chọn nếu đối tượng không còn sau khi hoàn tác hoặc xóa. */
function keepSelection(project: Project, s: Selection, floor?: number): Selection {
  if (!s) return null
  const plan = planOf(project, floor)
  const alive =
    s.type === 'point'
      ? s.id in plan.points
      : s.type === 'wall'
        ? plan.walls.some((w) => w.id === s.id)
        : s.type === 'opening'
          ? plan.openings.some((o) => o.id === s.id)
          : s.type === 'furniture'
          ? plan.furniture.some((f) => f.id === s.id)
          : derive(plan).rooms.some((r) => r.label.id === s.id)
  return alive ? s : null
}

export const useStore = create<State>()((set, get) => {
  const record = (project: Project) =>
    set((s) => ({
      project,
      past: [...s.past, s.project].slice(-HISTORY_LIMIT),
      future: [],
      selection: keepSelection(project, s.selection),
    }))

  /** Mọi thay đổi trên bản vẽ đi qua đây, nên ở chế độ xem không thao tác nào lọt được. */
  const edit = (project: Project) => {
    if (get().editing) record(project)
  }

  return {
    project: emptyProject(),
    past: [],
    future: [],
    base: null,
    floor: 0,
    editing: true,
    tool: 'wall',
    selection: null,
    chain: [],
    placing: null,
    ghost: null,
    view: { x: 200, y: 200, k: 0.08 },
    viewport: { w: 0, h: 0 },
    viewMode: 'plan',
    wallMode: 'auto',
    floorsShown: 'active',
    sun: { on: false, day: 'today', minutes: 9 * 60 },
    walking: false,
    libraryGroup: 'living',
    modelFit: 0,
    saveState: 'saved',
    notice: null,
    dialog: null,
    wall: { thickness: 110, height: 3000 },
    door: { style: 'single', width: 900, height: 2200 },
    window: { width: 1200, height: 1400, sill: 900 },

    commit: (plan) => edit(withPlan(get().project, plan)),
    replaceProject: (project) => {
      record(project)
      set({ notice: null, floor: 0, walking: false })
      // Nhà có sẵn thì mở ra để xem, trang trống thì vào vẽ luôn.
      const empty = isEmptyProject(project)
      get().setEditing(empty)
      if (empty) get().setTool('wall')
      get().fit()
    },
    rename: (name) => edit({ ...get().project, name }),
    setSite: (patch) => {
      const { project } = get()
      edit({ ...project, site: { ...DEFAULT_SITE, ...project.site, ...patch } })
    },
    setFacade: (facade) => {
      const { project } = get()
      edit({ ...project, floors: project.floors.map((f) => ({ ...f, facade })) })
    },
    // Đơn giá không thuộc bản vẽ, nên sửa được cả khi đang xem.
    setCost: (cost) => record({ ...get().project, cost }),
    setRoof: (patch) => {
      const { project, editing } = get()
      if (!editing) return
      const roof = { ...DEFAULT_ROOF, ...project.roof, ...patch }
      record({ ...project, roof })
      // Đang nhìn xuống các phòng thì mái bị bỏ đi, nên hiện đủ cả nhà để thấy ngay mái vừa chọn.
      if (roof.kind !== 'flat') set({ wallMode: 'full', floorsShown: 'all' })
    },
    setTrim: (trim) => edit({ ...get().project, trim }),

    setFloor: (index) => {
      const { floor, project, base, placing } = get()
      if (index === floor || !project.floors[index] || base) return
      // Món đang cầm vẫn giữ trên tay để đặt ở tầng mới.
      set({ floor: index, chain: [], selection: null, ghost: null, placing })
    },
    addFloor: (mode) => {
      const { project, base, editing } = get()
      if (base || !editing) return
      const floors = [...project.floors, newFloor(project, planOf(project), mode)]
      record({ ...project, floors })
      get().setFloor(floors.length - 1)
      get().setTool(mode === 'empty' ? 'wall' : 'select')
      get().fitModel()
    },
    deleteFloor: (index) => {
      const { project, base, floor, editing } = get()
      if (base || !editing || project.floors.length < 2) return
      set({ chain: [], selection: null, ghost: null, floor: Math.max(0, floor >= index ? floor - 1 : floor) })
      record({ ...project, floors: project.floors.filter((_, i) => i !== index) })
      get().fitModel()
    },

    beginDrag: () => set((s) => (s.editing ? { base: s.project } : {})),
    dragTo: (plan) => set((s) => (s.base ? { project: withPlan(s.project, plan) } : {})),
    endDrag: () => {
      const { base, project } = get()
      if (!base) return
      set({ project: base, base: null })
      if (project === base) return
      const [plan, before] = [planOf(project), planOf(base)]
      const onlyFurniture = plan.walls === before.walls && plan.points === before.points && plan.openings === before.openings
      record(withPlan(base, onlyFurniture ? plan : normalize(plan)))
    },
    cancelDrag: () => set((s) => (s.base ? { project: s.base, base: null } : {})),

    undo: () => {
      const { past, project, future, chain, base, selection, editing, floor: current } = get()
      if (base || !editing) return
      // Đang vẽ mà chưa đặt đoạn nào thì hoàn tác chỉ bỏ điểm bắt đầu.
      if (chain.length === 1) return set({ chain: [] })
      const prev = past.at(-1)
      if (!prev) return
      const floor = changedFloor(project, prev, current)
      set({
        floor,
        notice: null,
        project: prev,
        past: past.slice(0, -1),
        future: [project, ...future],
        chain: chain.slice(0, -1),
        selection: keepSelection(prev, selection, floor),
      })
    },
    redo: () => {
      const { past, project, future, base, selection, editing, floor: current } = get()
      if (base || !editing || !future.length) return
      const floor = changedFloor(project, future[0], current)
      set({
        floor,
        project: future[0],
        past: [...past, project],
        future: future.slice(1),
        chain: [],
        selection: keepSelection(future[0], selection, floor),
      })
    },

    setEditing: (editing) => {
      const { base, selection } = get()
      if (base) return
      get().setTool('select')
      // Đang xem một phòng mà bấm Chỉnh sửa thì sửa luôn phòng đó.
      set({ editing, selection: editing ? selection : null })
    },
    setTool: (tool) =>
      set((s) => ({
        tool,
        // Cầm một công cụ vẽ lên cũng là bắt đầu chỉnh sửa.
        editing: s.editing || tool !== 'select',
        walking: false,
        chain: [],
        selection: null,
        placing: null,
        ghost: null,
        // Vẽ cần có mặt bằng, nên đang xem riêng 3D thì mở mặt bằng ra bên cạnh.
        viewMode: tool !== 'select' && tool !== 'furnish' && s.viewMode === 'model' ? 'split' : s.viewMode,
      })),
    select: (selection) => set({ selection }),
    deleteSelected: () => {
      const { selection, project, commit } = get()
      const plan = planOf(project)
      if (selection?.type === 'wall') commit(deleteWall(plan, selection.id))
      if (selection?.type === 'opening') commit(deleteOpening(plan, selection.id))
      if (selection?.type === 'furniture') commit(deleteFurniture(plan, selection.id))
    },

    pickUp: (type) => set((s) => (s.editing ? { placing: { type, angle: 0 }, ghost: null, selection: null } : {})),
    moveGhost: (at, options) => {
      const { placing, project } = get()
      if (!placing) return
      const plan = planOf(project)
      const item = { ...createFurniture(placing.type, at, placing.angle), id: 'ghost' }
      const [fitted] = fitStairs({ ...plan, furniture: [item] }).furniture
      set({ ghost: snapFurniture(plan, fitted, at, options) })
    },
    placeGhost: (keep) => {
      const { ghost, project, placing, commit } = get()
      if (!ghost || !placing) return
      const placed = { ...ghost, id: newId() }
      commit(addFurniture(planOf(project), placed))
      set({
        placing: keep ? { ...placing, angle: ghost.angle } : null,
        ghost: null,
        selection: keep ? null : { type: 'furniture', id: placed.id },
      })
    },
    dropGhost: () => set({ placing: null, ghost: null }),
    rotate: (degrees) => {
      const { placing, ghost, selection, project, commit } = get()
      if (placing) {
        const angle = normalizeAngle((ghost?.angle ?? placing.angle) + degrees)
        return set({ placing: { ...placing, angle }, ghost: ghost && { ...ghost, angle } })
      }
      const plan = planOf(project)
      const f = selection?.type === 'furniture' && plan.furniture.find((x) => x.id === selection.id)
      if (!f) return
      const turned = { ...f, angle: normalizeAngle(f.angle + degrees) }
      commit(updateFurniture(plan, f.id, snapFurniture(plan, turned, turned, { tol: 0, grid: 1, keepAngle: true })))
    },
    nudge: (dx, dy) => {
      const { selection, project, commit } = get()
      const plan = planOf(project)
      const f = selection?.type === 'furniture' && plan.furniture.find((x) => x.id === selection.id)
      if (f) commit(updateFurniture(plan, f.id, { x: f.x + dx, y: f.y + dy }))
    },
    duplicate: () => {
      const { selection, project, commit, select } = get()
      const plan = planOf(project)
      const f = selection?.type === 'furniture' && plan.furniture.find((x) => x.id === selection.id)
      if (!f) return
      const copy = duplicateFurniture(f)
      commit(addFurniture(plan, copy))
      select({ type: 'furniture', id: copy.id })
    },

    fit: () => {
      const { viewport, project } = get()
      if (!viewport.w) return
      // Tầng còn trống thì căn theo tầng dưới, vì tường tầng dưới hiện mờ làm nền.
      const { floor } = get()
      const pts = [floor, floor - 1].map((i) => (i < 0 ? [] : Object.values(planOf(project, i).points))).find((p) => p.length) ?? []
      if (!pts.length) {
        // Khung nhìn trống: khoảng 12 m chiều ngang, đủ cho một căn hộ.
        const k = Math.min(viewport.w / 12000, viewport.h / 9000)
        return set({ view: { k, x: viewport.w / 2 - 5000 * k, y: viewport.h / 2 - 4000 * k } })
      }
      const xs = pts.map((p) => p.x)
      const ys = pts.map((p) => p.y)
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
      const pad = Math.min(226, viewport.w * 0.3, viewport.h * 0.3)
      const k = Math.min(
        0.3,
        Math.max(
          MIN_ZOOM,
          Math.min((viewport.w - pad) / Math.max(x1 - x0, 1000), (viewport.h - pad) / Math.max(y1 - y0, 1000)),
        ),
      )
      // Lệch nhẹ sang phải và xuống dưới để chừa chỗ cho đường kích thước.
      set({
        view: {
          k,
          x: viewport.w / 2 - ((x0 + x1) / 2) * k + 26,
          y: viewport.h / 2 - ((y0 + y1) / 2) * k + 18,
        },
      })
    },
    fitModel: () => set((s) => ({ modelFit: s.modelFit + 1 })),
    zoomBy: (factor, at) =>
      set(({ view, viewport }) => {
        const c = at ?? { x: viewport.w / 2, y: viewport.h / 2 }
        const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.k * factor))
        const r = k / view.k
        return { view: { k, x: c.x - (c.x - view.x) * r, y: c.y - (c.y - view.y) * r } }
      }),
  }
})

export const usePlan = () => useStore((s) => planOf(s.project, s.floor))
/** Tầng ngay dưới tầng đang vẽ. */
export const usePlanBelow = (): Plan | undefined => useStore((s) => s.project.floors[s.floor - 1])
export const floorElevation = () => {
  const { project, floor } = useStore.getState()
  return elevations(project)[Math.min(floor, project.floors.length - 1)]
}
