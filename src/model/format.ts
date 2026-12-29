const meters = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const area = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const plain = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })

/** 3600 → "3,60 m" */
export const formatLength = (mm: number) => `${meters.format(mm / 1000)} m`
/** 3600 → "3.600", kiểu ghi milimet trên bản vẽ */
export const formatMm = (mm: number) => plain.format(mm)
export const formatArea = (mm2: number) => `${area.format(mm2 / 1e6)} m²`

/**
 * Đọc kích thước người dùng gõ, trả về mm. Có đơn vị thì theo đơn vị;
 * không có thì số lẻ hoặc số nhỏ (3.6, 3,6, 4) là mét, còn lại là milimet.
 */
export function parseLength(text: string): number | null {
  const m = /^(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?$/i.exec(text.trim())
  if (!m) return null
  const n = Number(m[1].replace(',', '.'))
  const unit = m[2]?.toLowerCase()
  const scale = unit
    ? { mm: 1, cm: 10, m: 1000 }[unit as 'mm' | 'cm' | 'm']
    : /[.,]/.test(m[1]) || n <= 30
      ? 1000
      : 1
  const mm = Math.round(n * scale)
  return mm > 0 ? mm : null
}
