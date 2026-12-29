import { get, set } from 'idb-keyval'
import { isKnownType } from './model/catalog'
import { normalize } from './model/plan'
import { FLOORS, ROOM_KINDS } from './editor/floors'
import { fitStairs, isEmptyProject } from './model/storeys'
import { CITIES } from './model/sun'
import type { CostSettings, Opening, Plan, Project, Roof, Site } from './model/types'
import { clamp } from './model/vec'
import { useStore } from './store'

const KEY = 'home-3d/project'
const BACKUP_KEY = 'home-3d/project-loi'
const SAVE_DELAY = 300

const isText = (x: unknown): x is string => typeof x === 'string'
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e7
const isSize = (x: unknown) => isNumber(x) && x > 0
const isColor = (x: unknown) => x === undefined || (isText(x) && /^#[0-9a-f]{6}$/i.test(x))

/** Bản vẽ có thể đến từ tệp người khác gửi, nên mọi con số và màu đều phải kiểm tra. */
function checkPlan(f: Plan) {
  const walls = new Set(f.walls.map((w) => w.id))
  const ok =
    isText(f.id) &&
    isText(f.name) &&
    isColor(f.facade) &&
    Object.values(f.points).every((p) => isNumber(p.x) && isNumber(p.y)) &&
    f.walls.every((w) => isText(w.id) && Object.hasOwn(f.points, w.a) && Object.hasOwn(f.points, w.b) && isSize(w.thickness) && isSize(w.height)) &&
    f.openings.every(
      (o) =>
        isText(o.id) &&
        walls.has(o.wallId) &&
        ['door', 'window'].includes(o.kind) &&
        ['single', 'double', 'sliding', 'open'].includes(o.style) &&
        ['a', 'b'].includes(o.hinge) &&
        [1, -1].includes(o.side) &&
        isNumber(o.offset) && isSize(o.width) && isSize(o.height) && isNumber(o.sill),
    ) &&
    f.labels.every((l) => isText(l.id) && isText(l.name) && isNumber(l.x) && isNumber(l.y) && isColor(l.paint)) &&
    f.furniture.every(
      (x) => isText(x.id) && isNumber(x.x) && isNumber(x.y) && isNumber(x.angle) && isNumber(x.z) && isSize(x.w) && isSize(x.d) && isSize(x.h) && isText(x.color) && isColor(x.color),
    )
  if (!ok) throw new Error('Dữ liệu bản vẽ bị hỏng')
}

/** Hướng nhà và đơn giá chỉ là phần phụ: sai thì bỏ, không vì thế mà từ chối cả bản vẽ. */
function readSite(x: Site | undefined): Site | undefined {
  if (!x || !isNumber(x.north) || !CITIES.some((c) => c.id === x.city)) return undefined
  return { north: ((x.north % 360) + 360) % 360, city: x.city }
}
function readCost(x: CostSettings | undefined): CostSettings | undefined {
  if (!x || !['build', 'finish'].includes(x.scope) || !['basic', 'mid', 'good'].includes(x.level)) return undefined
  const prices = Object.entries(x.prices ?? {}).filter(([, n]) => typeof n === 'number' && n >= 0 && n < 1e12)
  return { scope: x.scope, level: x.level, prices: Object.fromEntries(prices) }
}

/** Kiểu kính lạ thì quay về kính trơn, cửa vẫn dùng được. */
function readLook({ pattern, shutters, ...o }: Opening): Opening {
  return {
    ...o,
    ...(pattern && ['grid', 'shoji', 'louver'].includes(pattern) ? { pattern } : {}),
    ...(shutters === true ? { shutters } : {}),
  }
}
function readRoof(x: Roof | undefined): Roof | undefined {
  if (!x || !['flat', 'gable', 'hip', 'japanese'].includes(x.kind) || !isNumber(x.pitch) || !isNumber(x.eave) || !isText(x.color) || !isColor(x.color)) return undefined
  return { kind: x.kind, pitch: clamp(x.pitch, 10, 60), eave: clamp(x.eave, 0, 2000), color: x.color }
}

export function parseProject(data: unknown): Project {
  const p = data as Project
  if (p?.version !== 1 || !isText(p.id) || !isText(p.name) || !Array.isArray(p.floors) || !p.floors.length) throw new Error('Sai định dạng')
  if (new Set(p.floors.map((f) => f.id)).size < p.floors.length) throw new Error('Trùng mã tầng')
  return {
    ...p,
    site: readSite(p.site),
    cost: readCost(p.cost),
    roof: readRoof(p.roof),
    trim: isColor(p.trim) ? p.trim : undefined,
    floors: p.floors.map((floor) => {
      const plan: Plan = {
        ...floor,
        // Loại phòng hoặc loại sàn lạ thì quay về mặc định, phần còn lại vẫn dùng được.
        labels: floor.labels.map((l) => ({
          ...l,
          kind: Object.hasOwn(ROOM_KINDS, l.kind) ? l.kind : 'other',
          roofed: l.roofed === true || undefined,
          floor: l.floor && Object.hasOwn(FLOORS, l.floor) ? l.floor : undefined,
        })),
        openings: floor.openings.map(readLook),
        // Bản lưu từ trước khi có nội thất thì chưa có danh sách này.
        furniture: (floor.furniture ?? []).filter((f) => isKnownType(f.type)),
      }
      checkPlan(plan)
      return fitStairs(normalize(plan))
    }),
  }
}

export async function loadProject() {
  let data: unknown
  try {
    data = await get(KEY)
  } catch {
    useStore.setState({
      saveState: 'failed',
      notice: {
        kind: 'error',
        text: 'Trình duyệt đang chặn bộ nhớ của trang, nên bản vẽ sẽ mất khi đóng tab. Hãy dùng cửa sổ thường thay vì ẩn danh, hoặc lưu tệp về máy.',
      },
    })
    return
  }
  // Người mới: mời chọn mẫu nhà thay vì để một trang giấy trống.
  if (data === undefined) return useStore.setState({ dialog: 'start' })
  try {
    const project = parseProject(data)
    const empty = isEmptyProject(project)
    useStore.setState({ project, editing: empty, tool: empty ? 'wall' : 'select' })
  } catch {
    await set(BACKUP_KEY, data).catch(() => {})
    useStore.setState({
      notice: { kind: 'error', text: 'Không đọc được bản vẽ đã lưu. Bản cũ đã được cất riêng, bạn đang ở một bản vẽ mới.' },
    })
  }
}

export function startAutosave() {
  let timer: ReturnType<typeof setTimeout> | undefined
  let saved = useStore.getState().project

  const save = async () => {
    clearTimeout(timer)
    timer = undefined
    const { project, base } = useStore.getState()
    const target = base ?? project
    if (target === saved) return
    try {
      await set(KEY, target)
      saved = target
      if (useStore.getState().project === target) useStore.setState({ saveState: 'saved' })
    } catch {
      useStore.setState({ saveState: 'failed' })
    }
  }

  useStore.subscribe((s, prev) => {
    if (s.base || (s.project === prev.project && s.base === prev.base)) return
    if (s.project === saved) return
    if (s.saveState !== 'saving') useStore.setState({ saveState: 'saving' })
    clearTimeout(timer)
    timer = setTimeout(save, SAVE_DELAY)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void save()
  })
}
