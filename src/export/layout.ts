/** 1 mm giấy tính bằng px của CSS, để chữ và đường kích thước dùng chung cỡ với màn hình. */
export const PX = 96 / 25.4

export type Paper = 'A4' | 'A3'
const PAPERS: Record<Paper, [number, number]> = { A4: [297, 210], A3: [420, 297] }
const SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000]

const MARGIN = 10
export const TITLE_HEIGHT = 20
/** Chỗ cho hai dòng kích thước ở cạnh trên và cạnh trái. */
const DIMENSIONS = 24
const GAP = 6

export interface SheetLayout {
  /** Khổ giấy, mm. */
  w: number
  h: number
  margin: number
  /** Mẫu số tỉ lệ: 100 nghĩa là 1:100. */
  scale: number
  /** Khung nhìn theo px của bản vẽ. */
  view: { x: number; y: number; k: number }
}

/** Chọn hướng giấy và tỉ lệ chẵn lớn nhất mà cả căn nhà vẫn nằm gọn trong tờ giấy. */
export function layoutSheet(paper: Paper, bounds: { x: number; y: number; w: number; h: number }): SheetLayout {
  const [long, short] = PAPERS[paper]
  const options = [[long, short], [short, long]].map(([w, h]) => {
    const roomW = w - 2 * MARGIN - DIMENSIONS - GAP
    const roomH = h - 2 * MARGIN - TITLE_HEIGHT - DIMENSIONS - GAP
    const needed = Math.max(bounds.w / roomW, bounds.h / roomH)
    const scale = SCALES.find((s) => s >= needed) ?? Math.ceil(needed / 500) * 500
    const k = PX / scale
    const left = MARGIN + DIMENSIONS + (roomW - bounds.w / scale) / 2
    const top = MARGIN + DIMENSIONS + (roomH - bounds.h / scale) / 2
    return { w, h, margin: MARGIN, scale, view: { k, x: left * PX - bounds.x * k, y: top * PX - bounds.y * k } }
  })
  return options[1].scale < options[0].scale ? options[1] : options[0]
}
