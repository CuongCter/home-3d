import { catalogItem, FINISHES } from '../model/catalog'
import { deleteFurniture, furnitureIssues, ISSUE_TEXT, resizeFurniture, sizeLimits, stairVoids, updateFurniture } from '../model/furniture'
import { DEFAULT_PAINT, PAINTS } from '../model/paints'
import { DEFAULT_ROOF, DEFAULT_TRIM, isPitched, roofShape, ROOF_COLORS, TRIMS } from '../model/roof'
import { isOutdoors, sideRooms } from '../model/solids'
import { formatArea, formatMm } from '../model/format'
import type { Room } from '../model/rooms'
import { deleteOpening, deleteWall, derive, openingIssue, setWallLength, updateLabel, updateOpening, updateWall } from '../model/plan'
import { stairLayout } from '../model/stairs'
import { clearHeight, missingStairs, setClearHeight } from '../model/storeys'
import { facingName } from '../model/sun'
import { mul, left as leftOf } from '../model/vec'
import type { DoorStyle, Furniture, Opening, OpeningPattern, RoofKind, RoomKind, Wall } from '../model/types'
import { usePlan, usePlanBelow, useStore } from '../store'
import { Choice, LengthField, Swatches, TextField } from './fields'
import { FLOOR_IDS, FLOORS, floorOf, FloorPatterns, FloorSwatch, KIND_IDS, ROOM_KINDS } from './floors'
import { FirstSteps } from '../dialogs/FirstSteps'
import { Library } from './Library'

const DOOR_STYLES: { value: DoorStyle; label: string }[] = [
  { value: 'single', label: 'Một cánh' },
  { value: 'double', label: 'Hai cánh' },
  { value: 'sliding', label: 'Lùa' },
  { value: 'open', label: 'Ô trống' },
]
type Pattern = OpeningPattern | 'plain'
const PATTERNS: { value: Pattern; label: string }[] = [
  { value: 'plain', label: 'Trơn' },
  { value: 'grid', label: 'Chia ô' },
  { value: 'shoji', label: 'Shoji' },
  { value: 'louver', label: 'Lá chớp' },
]
const ROOFS: { value: RoofKind; label: string }[] = [
  { value: 'flat', label: 'Bằng' },
  { value: 'gable', label: 'Hai dốc' },
  { value: 'hip', label: 'Bốn dốc' },
  { value: 'japanese', label: 'Kiểu Nhật' },
]
const PITCHES = [
  { value: 20, label: 'Thoải' },
  { value: 30, label: 'Vừa' },
  { value: 42, label: 'Dốc' },
  { value: 52, label: 'Rất dốc' },
]
const swatch = (c: { name: string; color: string }) => ({ value: c.color, label: c.name, color: c.color })
const THICKNESS = [
  { value: 110, label: 'Tường 110' },
  { value: 220, label: 'Tường 220' },
]

export function Inspector() {
  const editing = useStore((s) => s.editing)
  const tool = useStore((s) => s.tool)
  const selection = useStore((s) => s.selection)
  const plan = usePlan()

  let body: React.ReactNode = null
  if (!editing) body = selection?.type === 'room' ? <RoomFacts id={selection.id} /> : <ViewingPanel />
  else if (selection?.type === 'wall') {
    const wall = plan.walls.find((w) => w.id === selection.id)
    body = wall && <WallPanel key={wall.id} wall={wall} />
  } else if (selection?.type === 'opening') {
    const o = plan.openings.find((x) => x.id === selection.id)
    body = o && <OpeningPanel key={o.id} o={o} />
  } else if (selection?.type === 'room') {
    body = <RoomPanel key={selection.id} id={selection.id} />
  } else if (selection?.type === 'furniture') {
    const f = plan.furniture.find((x) => x.id === selection.id)
    body = f && <FurniturePanel key={f.id} f={f} />
  } else if (tool !== 'select' && tool !== 'furnish') {
    body = <ToolPanel />
  }

  return (
    <aside className="inspector" aria-label="Thuộc tính">
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
        <FloorPatterns prefix="swatch" opacity={1} scale={0.075} />
      </svg>
      {body}
      {!selection && tool !== 'furnish' && <FirstSteps />}
      {editing && !selection && tool === 'select' && <FloorPanel />}
      {editing && !selection && tool === 'select' && <ExteriorPanel />}
      {tool === 'furnish' ? <Library /> : <RoomList />}
      <IssueList />
    </aside>
  )
}

/** Ở chế độ xem: nói rõ vì sao bấm vào đồ đạc không có gì xảy ra, và cách để sửa. */
function ViewingPanel() {
  return (
    <section>
      <h2>Đang xem</h2>
      <p>Tường, cửa và đồ đạc được khóa lại, bạn cứ thoải mái kéo và xoay để ngắm nhà.</p>
      <button className="button primary" onClick={() => useStore.getState().setEditing(true)}>Chỉnh sửa</button>
    </section>
  )
}

/** Thông tin một phòng, chỉ để đọc. */
function RoomFacts({ id }: { id: string }) {
  const room = derive(usePlan()).rooms.find((r) => r.label.id === id)
  if (!room) return null
  return (
    <section>
      <h2>{room.label.name}</h2>
      <RoomSize room={room} />
    </section>
  )
}

function RoomSize({ room }: { room: Room }) {
  return (
    <dl>
      <div><dt>Diện tích thông thủy</dt><dd>{formatArea(room.area)}</dd></div>
      {room.size && <div><dt>Lọt lòng</dt><dd>{formatMm(room.size[0])} × {formatMm(room.size[1])}</dd></div>}
    </dl>
  )
}

function ToolPanel() {
  const tool = useStore((s) => s.tool)
  const { wall, door, window: win } = useStore()
  if (tool === 'wall')
    return (
      <section>
        <h2>Tường sắp vẽ</h2>
        <Choice label="Độ dày" value={wall.thickness} options={THICKNESS} onChange={(thickness) => useStore.setState({ wall: { ...wall, thickness } })} />
        <LengthField label="Dày" value={wall.thickness} min={50} max={600} step={10} onChange={(thickness) => useStore.setState({ wall: { ...wall, thickness } })} />
        <LengthField label="Cao" value={wall.height} min={300} max={8000} onChange={(height) => useStore.setState({ wall: { ...wall, height } })} />
      </section>
    )
  if (tool === 'door')
    return (
      <section>
        <h2>Cửa đi sắp đặt</h2>
        <Choice
          label="Kiểu cửa"
          value={door.style}
          options={DOOR_STYLES}
          onChange={(style) => useStore.setState({ door: { ...door, style, width: { single: 900, double: 1600, sliding: 1800, open: 1000 }[style] } })}
        />
        <LengthField label="Rộng" value={door.width} min={400} max={8000} onChange={(width) => useStore.setState({ door: { ...door, width } })} />
        <LengthField label="Cao" value={door.height} min={500} max={6000} onChange={(height) => useStore.setState({ door: { ...door, height } })} />
      </section>
    )
  return (
    <section>
      <h2>Cửa sổ sắp đặt</h2>
      <LengthField label="Rộng" value={win.width} min={200} max={8000} onChange={(width) => useStore.setState({ window: { ...win, width } })} />
      <LengthField label="Cao" value={win.height} min={200} max={6000} onChange={(height) => useStore.setState({ window: { ...win, height } })} />
      <LengthField label="Bậu cửa cao" value={win.sill} min={1} max={4000} onChange={(sill) => useStore.setState({ window: { ...win, sill } })} />
    </section>
  )
}

function WallPanel({ wall }: { wall: Wall }) {
  const plan = usePlan()
  const commit = useStore((s) => s.commit)
  const { shapes, rooms } = derive(plan)
  const shape = shapes.get(wall.id)!
  const sides = sideRooms(shape, rooms)
  return (
    <section>
      <h2>Tường</h2>
      <LengthField label="Dài (tim tường)" value={Math.round(shape.length)} min={100} onChange={(mm) => commit(setWallLength(plan, wall.id, mm))} />
      <Choice label="Độ dày" value={wall.thickness} options={THICKNESS} onChange={(thickness) => commit(updateWall(plan, wall.id, { thickness }))} />
      <LengthField label="Dày" value={wall.thickness} min={50} max={600} step={10} onChange={(thickness) => commit(updateWall(plan, wall.id, { thickness }))} />
      <LengthField label="Cao" value={wall.height} min={300} max={8000} onChange={(height) => commit(updateWall(plan, wall.id, { height }))} />
      {(isOutdoors(sides.left) || isOutdoors(sides.right)) && (
        <Swatches
          label="Sơn mặt ngoài cả nhà"
          value={plan.facade ?? DEFAULT_PAINT}
          options={PAINTS.map((p) => ({ value: p.color, label: p.name, color: p.color }))}
          onChange={(facade) => useStore.getState().setFacade(facade)}
        />
      )}
      <button className="button danger" onClick={() => commit(deleteWall(plan, wall.id))}>Xóa tường</button>
    </section>
  )
}

/** Tên, chiều cao của tầng và nút xóa tầng. */
function FloorPanel() {
  const plan = usePlan()
  const { commit, deleteFloor, floor } = useStore()
  const several = useStore((s) => s.project.floors.length > 1)
  if (!plan.walls.length && !several) return null
  return (
    <section key={plan.id}>
      <h2>{plan.name}</h2>
      <TextField label="Tên" value={plan.name} onChange={(name) => commit({ ...plan, name })} />
      {plan.walls.length > 0 && (
        <LengthField label="Từ sàn tới trần" value={clearHeight(plan)} min={2000} max={8000} onChange={(h) => commit(setClearHeight(plan, h))} />
      )}
      {several && <button className="button danger" onClick={() => deleteFloor(floor)}>Xóa tầng này</button>}
    </section>
  )
}

/** Mái, màu tường ngoài và màu cửa: những thứ chung cho cả căn nhà. */
function ExteriorPanel() {
  const project = useStore((s) => s.project)
  const { setRoof, setTrim, setFacade } = useStore()
  const { floors } = project
  if (!floors.some((f) => f.walls.length)) return null
  const roof = project.roof ?? DEFAULT_ROOF
  const pitched = isPitched(project)
  const missing = pitched && !floors.some((f, i) => roofShape(f, floors[i + 1], roof).faces.length)
  // Mẫu nhà có thể mang độ dốc riêng, nên chọn mức gần nhất để hiện.
  const pitch = PITCHES.reduce((best, p) => (Math.abs(p.value - roof.pitch) < Math.abs(best - roof.pitch) ? p.value : best), PITCHES[0].value)
  return (
    <section>
      <h2>Mặt ngoài cả nhà</h2>
      <Choice label="Mái" value={roof.kind} options={ROOFS} onChange={(kind) => setRoof({ kind })} />
      {missing && <p className="warning">Mái dốc chỉ dựng được khi các bức tường vuông góc với nhau.</p>}
      {pitched && (
        <>
          <Choice label="Độ dốc" value={pitch} options={PITCHES} onChange={(p) => setRoof({ pitch: p })} />
          <LengthField label="Mái đua ra" value={roof.eave} min={0} max={2000} onChange={(eave) => setRoof({ eave })} />
          <Swatches label="Màu ngói" value={roof.color} options={ROOF_COLORS.map(swatch)} onChange={(color) => setRoof({ color })} />
        </>
      )}
      <Swatches label="Sơn tường ngoài" value={floors[0].facade ?? DEFAULT_PAINT} options={PAINTS.map(swatch)} onChange={setFacade} />
      <Swatches label="Khung và cánh cửa" value={project.trim ?? DEFAULT_TRIM} options={TRIMS.map(swatch)} onChange={setTrim} />
    </section>
  )
}

/** Cửa nằm trên tường ngoài thì cho biết nhìn ra hướng nào. */
function useFacing(o: Opening): string | null {
  const plan = usePlan()
  const north = useStore((s) => s.project.site?.north)
  const { shapes, rooms } = derive(plan)
  const shape = shapes.get(o.wallId)
  if (north === undefined || !shape) return null
  const sides = sideRooms(shape, rooms)
  if (isOutdoors(sides.left) === isOutdoors(sides.right)) return null
  return facingName(north, mul(leftOf(shape.dir), isOutdoors(sides.left) ? 1 : -1))
}

function useOnOuterWall(o: Opening): boolean {
  const { shapes, rooms } = derive(usePlan())
  const shape = shapes.get(o.wallId)
  if (!shape) return false
  const { left, right } = sideRooms(shape, rooms)
  return isOutdoors(left) !== isOutdoors(right)
}

function OpeningPanel({ o }: { o: Opening }) {
  const plan = usePlan()
  const facing = useFacing(o)
  const commit = useStore((s) => s.commit)
  const patch = (p: Partial<Opening>) => commit(updateOpening(plan, o.id, p))
  const issue = openingIssue(plan, o)
  const door = o.kind === 'door'
  const outside = useOnOuterWall(o)
  const swings = door && (o.style === 'single' || o.style === 'double')
  return (
    <section>
      <h2>{door ? 'Cửa đi' : 'Cửa sổ'}</h2>
      {facing && <p>Nhìn ra hướng {facing}.</p>}
      {issue && (
        <p className="warning">
          {issue === 'too-wide'
            ? 'Cửa rộng hơn mảng tường. Hãy giảm chiều rộng hoặc dời sang tường khác.'
            : 'Cửa đang chồng lên cửa khác. Hãy kéo ra hoặc giảm chiều rộng.'}
        </p>
      )}
      {door && <Choice label="Kiểu cửa" value={o.style} options={DOOR_STYLES} onChange={(style) => patch({ style })} />}
      {o.style !== 'open' && (
        <Choice
          label={swings ? 'Mặt cánh' : 'Mặt kính'}
          value={o.pattern ?? 'plain'}
          options={PATTERNS}
          onChange={(p) => patch({ pattern: p === 'plain' ? undefined : p })}
        />
      )}
      {!door && outside && (
        <label className="check">
          <input type="checkbox" checked={!!o.shutters} onChange={(e) => patch({ shutters: e.target.checked || undefined })} />
          Cửa chớp hai bên
        </label>
      )}
      <LengthField label="Rộng" value={o.width} min={200} max={8000} onChange={(width) => patch({ width })} />
      <LengthField label="Cao" value={o.height} min={200} max={6000} onChange={(height) => patch({ height })} />
      {!door && <LengthField label="Bậu cửa cao" value={o.sill} min={1} max={4000} onChange={(sill) => patch({ sill })} />}
      {swings && (
        <div className="row">
          <button className="button" onClick={() => patch({ side: o.side === 1 ? -1 : 1 })}>Đổi phía mở</button>
          {o.style === 'single' && (
            <button className="button" onClick={() => patch({ hinge: o.hinge === 'a' ? 'b' : 'a' })}>Đổi bản lề</button>
          )}
        </div>
      )}
      <button className="button danger" onClick={() => commit(deleteOpening(plan, o.id))}>
        {door ? 'Xóa cửa đi' : 'Xóa cửa sổ'}
      </button>
    </section>
  )
}

function FurniturePanel({ f }: { f: Furniture }) {
  const plan = usePlan()
  const { commit, rotate, duplicate } = useStore()
  const issue = furnitureIssues(plan, stairVoids(usePlanBelow())).get(f.id)
  const kind = catalogItem(f.type).stairs
  const stair = kind && stairLayout(kind, f.w, f.d, f.h)
  const size = (key: 'w' | 'd' | 'h', label: string) => {
    const [min, max] = sizeLimits(f.type, key)
    return (
      <LengthField
        label={label}
        value={f[key]}
        min={min}
        max={max}
        onChange={(mm) => commit(resizeFurniture(plan, f.id, { [key]: mm }))}
      />
    )
  }
  return (
    <section>
      <h2>{catalogItem(f.type).name}</h2>
      {issue && <p className="warning">{ISSUE_TEXT[issue]}</p>}
      {size('w', 'Rộng')}
      {size('d', 'Sâu')}
      {!stair && size('h', 'Cao')}
      {stair && (
        <>
          <dl>
            <div><dt>Số bậc</dt><dd>{stair.risers}</dd></div>
            <div><dt>Mỗi bậc cao</dt><dd>{Math.round(stair.rise)} mm</dd></div>
            <div><dt>Mặt bậc rộng</dt><dd>{Math.round(stair.going)} mm</dd></div>
          </dl>
          {(stair.going < 220 || stair.rise > 195) && (
            <p className="warning">Thang hơi dốc, khó đi. Hãy kéo dài thang để mặt bậc rộng ít nhất 220 mm.</p>
          )}
          {stair.width < 700 && <p className="warning">Vế thang chỉ rộng {Math.round(stair.width)} mm, nên có ít nhất 700 mm.</p>}
        </>
      )}
      {f.z > 0 && (
        <LengthField label="Treo cách sàn" value={f.z} min={1} max={4000} onChange={(z) => commit(updateFurniture(plan, f.id, { z }))} />
      )}
      <Swatches
        label="Màu"
        value={f.color}
        options={FINISHES.map((c) => ({ value: c.color, label: c.name, color: c.color }))}
        onChange={(color) => commit(updateFurniture(plan, f.id, { color }))}
      />
      <div className="row">
        <button className="button" title="R" onClick={() => rotate(90)}>Xoay 90°</button>
        <button className="button" title="Shift+R" onClick={() => rotate(15)}>Xoay 15°</button>
        <button className="button" title="Ctrl+D" onClick={duplicate}>Nhân đôi</button>
        {(stair || f.type === 'sofaL') && (
          <button className="button" onClick={() => commit(updateFurniture(plan, f.id, { flip: !f.flip }))}>
            {stair ? 'Đổi chiều lên' : 'Lật trái phải'}
          </button>
        )}
        <button className="button danger" title="Delete" onClick={() => commit(deleteFurniture(plan, f.id))}>Xóa</button>
      </div>
    </section>
  )
}

function IssueList() {
  const plan = usePlan()
  const issues = furnitureIssues(plan, stairVoids(usePlanBelow()))
  const floor = useStore((s) => s.floor)
  const project = useStore((s) => s.project)
  const noStairs = missingStairs(project)
  if (!issues.size && !noStairs.length) return null
  return (
    <section>
      <h2>Cần xem lại</h2>
      <ul className="issues">
        {noStairs.map((i) => (
          <li key={project.floors[i].id}>
            <button
              onClick={() => {
                const s = useStore.getState()
                if (i !== floor) s.setFloor(i)
                s.setTool('furnish')
                useStore.setState({ libraryGroup: 'stairs' })
              }}
            >
              <strong>{project.floors[i].name}</strong> chưa có cầu thang lên {project.floors[i + 1].name.toLowerCase()}
            </button>
          </li>
        ))}
        {plan.furniture.filter((f) => issues.has(f.id)).map((f) => (
          <li key={f.id}>
            <button
              onClick={() => {
                const s = useStore.getState()
                if (!s.editing) s.setEditing(true)
                s.select({ type: 'furniture', id: f.id })
              }}
            >
              <strong>{catalogItem(f.type).name}</strong> {ISSUE_TEXT[issues.get(f.id)!].toLowerCase()}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function RoomPanel({ id }: { id: string }) {
  const plan = usePlan()
  const commit = useStore((s) => s.commit)
  const { rooms } = derive(plan)
  const room = rooms.find((r) => r.label.id === id)
  if (!room) return null
  const { label } = room
  /** Chọn loại phòng thì đặt tên theo loại, trừ khi người dùng đã tự đặt tên. */
  const stem = label.name.replace(/ \d+$/, '')
  const autoNamed = stem === 'Phòng' || KIND_IDS.some((k) => ROOM_KINDS[k].label === stem)
  const nameFor = (kind: RoomKind) => {
    const taken = new Set(rooms.filter((r) => r !== room).map((r) => r.label.name))
    const base = ROOM_KINDS[kind].label
    let name = base
    for (let n = 2; taken.has(name); n++) name = `${base} ${n}`
    return name
  }
  return (
    <section>
      <h2>Phòng</h2>
      <TextField label="Tên" value={label.name} onChange={(name) => commit(updateLabel(plan, id, { name }))} />
      <Choice
        label="Loại phòng"
        value={label.kind}
        options={KIND_IDS.map((k) => ({ value: k, label: ROOM_KINDS[k].label }))}
        onChange={(kind) =>
          commit(updateLabel(plan, id, { kind, floor: undefined, ...(autoNamed && kind !== 'other' ? { name: nameFor(kind) } : {}) }))
        }
      />
      {label.kind === 'balcony' && (
        <label className="check">
          <input type="checkbox" checked={!!label.roofed} onChange={(e) => commit(updateLabel(plan, id, { roofed: e.target.checked || undefined }))} />
          Có mái che
        </label>
      )}
      <Swatches
        label="Sàn"
        value={floorOf(label)}
        options={FLOOR_IDS.map((f) => ({ value: f, label: FLOORS[f].label, art: <FloorSwatch id={f} /> }))}
        onChange={(floor) => commit(updateLabel(plan, id, { floor }))}
      />
      <Swatches
        label="Sơn tường"
        value={label.paint ?? (isOutdoors(room) ? plan.facade : undefined) ?? DEFAULT_PAINT}
        options={PAINTS.map((p) => ({ value: p.color, label: p.name, color: p.color }))}
        onChange={(paint) => commit(updateLabel(plan, id, { paint }))}
      />
      <RoomSize room={room} />
    </section>
  )
}

function RoomList() {
  const plan = usePlan()
  const selection = useStore((s) => s.selection)
  const { rooms } = derive(plan)
  return (
    <section className="rooms">
      <h2>Các phòng</h2>
      {rooms.length === 0 ? (
        <p>{plan.walls.length ? 'Chưa có phòng nào khép kín. Nối đầu tường lại với nhau để tạo phòng.' : 'Phòng sẽ hiện ở đây khi các bức tường khép kín.'}</p>
      ) : (
        <>
          <ul>
            {rooms.map((r) => (
              <li key={r.label.id}>
                <button
                  aria-pressed={selection?.type === 'room' && selection.id === r.label.id}
                  onClick={() => {
                    const s = useStore.getState()
                    const shown = s.selection?.type === 'room' && s.selection.id === r.label.id
                    s.setTool('select')
                    // Đang xem thì bấm lần nữa để thôi tô sáng phòng.
                    s.select(shown && !s.editing ? null : { type: 'room', id: r.label.id })
                  }}
                >
                  <FloorSwatch id={floorOf(r.label)} />
                  <span>{r.label.name}</span>
                  <span className="num">{formatArea(r.area)}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="total">
            <span>Tổng thông thủy</span>
            <span className="num">{formatArea(rooms.reduce((s, r) => s + r.area, 0))}</span>
          </p>
          <button className="button" onClick={() => useStore.setState({ dialog: 'cost' })}>Dự toán chi phí</button>
        </>
      )}
    </section>
  )
}
