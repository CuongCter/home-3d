import { useStore } from '../store'

/** Các tầng xếp chồng như mặt cắt căn nhà: tầng trên cùng nằm trên cùng. */
export function FloorStack() {
  const floors = useStore((s) => s.project.floors)
  const active = useStore((s) => Math.min(s.floor, s.project.floors.length - 1))
  const editing = useStore((s) => s.editing)
  const { setFloor, addFloor } = useStore.getState()
  const name = floors[active].name
  const hasWalls = floors[active].walls.length > 0
  return (
    <div className="floors" role="group" aria-label="Các tầng">
      {editing && (
        <button className="add-floor" popoverTarget="floor-menu" disabled={!hasWalls} title="Thêm một tầng ở trên cùng">
          Thêm tầng
        </button>
      )}
      <div id="floor-menu" popover="auto" className="menu floor-menu" onClick={(e) => e.currentTarget.hidePopover()}>
        <button onClick={() => addFloor('shell')}>Chép tường bao của {name}</button>
        <button onClick={() => addFloor('all')}>Chép cả {name}</button>
        <button onClick={() => addFloor('empty')}>Tầng trống</button>
      </div>
      <div className="stack">
        {floors.map((f, i) => (
          <button key={f.id} aria-pressed={i === active} title={`${f.name} (Page Up, Page Down để chuyển)`} onClick={() => setFloor(i)}>
            {f.name}
          </button>
        ))}
      </div>
    </div>
  )
}
