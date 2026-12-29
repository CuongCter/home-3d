/** Mọi kích thước trong mô hình đều là milimet. Trục y hướng xuống, giống màn hình. */
export type Id = string

export interface Vec {
  x: number
  y: number
}

export interface Wall {
  id: Id
  /** Id của hai điểm đầu mút; tọa độ là tim tường. */
  a: Id
  b: Id
  thickness: number
  height: number
}

export type DoorStyle = 'single' | 'double' | 'sliding' | 'open'

export interface Opening {
  id: Id
  wallId: Id
  kind: 'door' | 'window'
  style: DoorStyle
  /** Khoảng cách từ đầu a của tường tới tâm cửa. */
  offset: number
  width: number
  height: number
  /** Cao độ bậu cửa so với sàn; cửa đi bằng 0. */
  sill: number
  /** Bản lề nằm về phía đầu a hay đầu b. */
  hinge: 'a' | 'b'
  /** Cánh mở về bên trái (1) hay bên phải (-1) của hướng a → b. */
  side: 1 | -1
}

export type RoomKind =
  | 'living'
  | 'bedroom'
  | 'kitchen'
  | 'bath'
  | 'balcony'
  | 'hall'
  | 'other'

/**
 * Phòng được tính lại từ tường mỗi lần thay đổi, nên tên phòng được neo vào
 * một vị trí: phòng nào chứa điểm neo thì mang tên đó.
 */
export interface RoomLabel {
  id: Id
  x: number
  y: number
  name: string
  kind: RoomKind
  /** Loại sàn; bỏ trống thì theo loại phòng. */
  floor?: FloorId
  /** Màu sơn các mặt tường trong phòng. */
  paint?: string
}

export type FloorId =
  | 'star' | 'planks' | 'rings' | 'checks' | 'terracotta' | 'bevel' | 'plain' | 'walnut' | 'herringbone' | 'cement'

export interface Furniture {
  id: Id
  /** Mã trong danh mục. */
  type: string
  /** Tâm chân đế. */
  x: number
  y: number
  /** Độ, chiều quay từ trục x sang trục y. Góc 0 thì mặt trước hướng xuống trên bản vẽ. */
  angle: number
  w: number
  d: number
  h: number
  /** Cao độ đáy so với sàn. */
  z: number
  color: string
  /** Lật gương trái phải, ví dụ để cầu thang lên theo chiều ngược lại. */
  flip?: boolean
}

/** Mặt bằng một tầng. Các tầng dùng chung hệ tọa độ nên chồng khít lên nhau. */
export interface Plan {
  id: Id
  name: string
  points: Record<Id, Vec>
  walls: Wall[]
  openings: Opening[]
  labels: RoomLabel[]
  furniture: Furniture[]
  /** Màu sơn mặt ngoài nhà. */
  facade?: string
}

export type CityId = 'hanoi' | 'haiphong' | 'vinh' | 'danang' | 'nhatrang' | 'dalat' | 'hcm' | 'cantho'

export interface Site {
  /** Hướng bắc trên bản vẽ: số độ quay theo chiều kim đồng hồ từ cạnh trên. */
  north: number
  city: CityId
}

export type CostLevel = 'basic' | 'mid' | 'good'

export interface CostSettings {
  /** Xây mới, hay chỉ hoàn thiện một căn đã có phần thô. */
  scope: 'build' | 'finish'
  level: CostLevel
  /** Đơn giá người dùng tự nhập, ghi đè giá gợi ý. */
  prices: Record<string, number>
}

export interface Project {
  version: 1
  id: Id
  name: string
  /** Từ dưới lên trên. */
  floors: Plan[]
  site?: Site
  cost?: CostSettings
}

export const newId = (): Id => crypto.randomUUID().slice(0, 8)

export const emptyPlan = (): Plan => ({
  id: newId(),
  name: 'Tầng 1',
  points: {},
  walls: [],
  openings: [],
  labels: [],
  furniture: [],
})

export const emptyProject = (): Project => ({
  version: 1,
  id: newId(),
  name: 'Nhà của tôi',
  floors: [emptyPlan()],
})
