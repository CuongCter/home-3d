import { beforeEach, describe, expect, it } from 'vitest'
import { TEMPLATES } from './model/templates'
import { emptyProject } from './model/types'
import { planOf, useStore } from './store'

const get = useStore.getState

beforeEach(() => {
  useStore.setState({ base: null, past: [], future: [] })
  get().replaceProject(TEMPLATES.find((t) => t.id === 'nhat-ban')!.build())
})

describe('chế độ xem', () => {
  it('mở nhà có sẵn thì chỉ xem, mở trang trống thì vào vẽ luôn', () => {
    expect([get().editing, get().tool]).toEqual([false, 'select'])
    get().replaceProject(emptyProject())
    expect([get().editing, get().tool]).toEqual([true, 'wall'])
  })

  it('không thao tác nào đổi được bản vẽ', () => {
    const { project, past } = get()
    const plan = planOf(project)
    get().select({ type: 'furniture', id: plan.furniture[0].id })
    get().nudge(100, 0)
    get().rotate(90)
    get().duplicate()
    get().deleteSelected()
    get().pickUp('sofa3')
    expect(get().placing).toBeNull()
    get().placeGhost(false)
    get().beginDrag()
    get().dragTo({ ...plan, furniture: [] })
    get().endDrag()
    get().commit({ ...plan, furniture: [] })
    get().rename('Tên khác')
    get().setFacade('#000000')
    get().setTrim('#000000')
    get().setRoof({ kind: 'flat' })
    get().setSite({ north: 90 })
    get().addFloor('all')
    get().deleteFloor(0)
    get().undo()
    get().redo()
    expect(get().project).toBe(project)
    expect(get().past).toBe(past)
  })

  it('bật chỉnh sửa thì sửa được, tắt đi thì khóa lại và bỏ chọn', () => {
    const { id, x } = planOf(get().project).furniture[0]
    const at = () => planOf(get().project).furniture.find((f) => f.id === id)!.x
    get().setEditing(true)
    get().select({ type: 'furniture', id })
    get().nudge(100, 0)
    expect(at()).toBe(x + 100)
    get().setEditing(false)
    expect(get().selection).toBeNull()
    get().undo()
    expect(at()).toBe(x + 100)
    get().setEditing(true)
    get().undo()
    expect(at()).toBe(x)
  })

  it('chọn công cụ vẽ thì tự bật chỉnh sửa; đang kéo dở thì chưa tắt được', () => {
    get().setTool('door')
    expect(get().editing).toBe(true)
    get().beginDrag()
    get().setEditing(false)
    expect(get().editing).toBe(true)
    get().cancelDrag()
  })
})
