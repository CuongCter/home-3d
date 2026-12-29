import { useEffect, useMemo, useState } from 'react'
import { Choice } from '../editor/fields'
import { floorOf, FLOORS } from '../editor/floors'
import { download, fileName } from '../export/files'
import { DEFAULT_COST, estimate, estimateCsv, type CostLine } from '../model/cost'
import type { CostSettings } from '../model/types'
import { useStore } from '../store'
import { Dialog } from './Dialog'

const money = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })
const amount = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })

/** 1 234 000 000 → "1,23 tỷ đồng" */
function shortMoney(n: number) {
  const [value, unit] = n >= 1e9 ? [n / 1e9, 'tỷ'] : [n / 1e6, 'triệu']
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: n >= 1e9 ? 2 : n < 1e8 ? 1 : 0 }).format(value)} ${unit} đồng`
}

export function CostDialog() {
  const project = useStore((s) => s.project)
  const setCost = useStore((s) => s.setCost)
  const cost = project.cost ?? DEFAULT_COST
  const result = useMemo(
    () => estimate(project, (l) => ({ id: floorOf(l), name: FLOORS[floorOf(l)].label })),
    [project],
  )
  const change = (patch: Partial<CostSettings>) => setCost({ ...cost, ...patch })
  const setPrice = (key: string, price: number | null) => {
    const { [key]: _, ...rest } = cost.prices
    change({ prices: price === null ? rest : { ...rest, [key]: price } })
  }

  return (
    <Dialog title="Dự toán chi phí" className="cost">
      <div className="cost-top">
        <p className="cost-total">
          <strong>{shortMoney(result.total)}</strong>
          {result.floorArea > 0 && <span>{shortMoney(result.total / result.floorArea)} cho mỗi m² sàn, tổng {amount.format(result.floorArea)} m²</span>}
        </p>
        <Choice
          label="Phạm vi"
          value={cost.scope}
          options={[{ value: 'build', label: 'Xây mới' }, { value: 'finish', label: 'Chỉ hoàn thiện' }]}
          onChange={(scope) => change({ scope })}
        />
        <Choice
          label="Mức vật tư"
          value={cost.level}
          options={[{ value: 'basic', label: 'Tiết kiệm' }, { value: 'mid', label: 'Trung bình' }, { value: 'good', label: 'Khá' }]}
          onChange={(level) => change({ level })}
        />
      </div>
      <p>
        Khối lượng lấy từ bản vẽ. Đơn giá chỉ là gợi ý để hình dung, hãy sửa theo báo giá của thợ và cửa hàng nơi bạn ở.
      </p>
      <div className="cost-table">
        <table>
          <thead>
            <tr><th>Hạng mục</th><th className="num">Khối lượng</th><th className="num">Đơn giá (đồng)</th><th className="num">Thành tiền</th></tr>
          </thead>
          {result.groups.map((g) => (
            <tbody key={g.name}>
              <tr className="cost-group"><th colSpan={3} scope="rowgroup">{g.name}</th><td className="num">{money.format(g.total)}</td></tr>
              {g.lines.map((l) => (
                <tr key={l.key}>
                  <td>{l.name}{l.note && <small>{l.note}</small>}</td>
                  <td className="num">{amount.format(l.quantity)} {l.unit}</td>
                  <td className="num"><PriceField line={l} onChange={(n) => setPrice(l.key, n)} /></td>
                  <td className="num">{money.format(l.total)}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <footer>
        <button
          className="button primary"
          // Ký tự đầu báo cho Excel biết tệp dùng UTF-8, nếu không chữ có dấu sẽ hỏng.
          onClick={() => download(new Blob(['\ufeff', estimateCsv(result)], { type: 'text/csv;charset=utf-8' }), fileName(project.name, '-du-toan.csv'))}
        >
          Tải bảng tính
        </button>
        {Object.keys(cost.prices).length > 0 && (
          <button className="button" onClick={() => change({ prices: {} })}>Dùng lại giá gợi ý</button>
        )}
        <p>Chưa gồm giấy phép, thiết kế, phá dỡ, ép cọc và thuế.</p>
      </footer>
    </Dialog>
  )
}

/** Gõ "4,5tr", "4.500.000" hay "4500000" đều được; để trống thì về giá gợi ý. */
export function parseMoney(text: string): number | null {
  const m = /^(\d[\d.,\s]*)\s*(k|nghìn|ngàn|tr|triệu|tỷ)?$/i.exec(text.trim())
  if (!m) return null
  const unit = m[2]?.toLowerCase()
  const scale = !unit ? 1 : unit === 'tỷ' ? 1e9 : unit.startsWith('tr') ? 1e6 : 1e3
  // Có đơn vị thì dấu phẩy, dấu chấm là phần lẻ; không thì chúng ngăn cách hàng nghìn.
  const n = unit ? Number(m[1].replace(/\s/g, '').replace(',', '.')) : Number(m[1].replace(/[.,\s]/g, ''))
  return Number.isFinite(n) && n * scale < 1e12 ? Math.round(n * scale) : null
}

function PriceField({ line, onChange }: { line: CostLine; onChange: (price: number | null) => void }) {
  const [text, setText] = useState(money.format(line.price))
  useEffect(() => setText(money.format(line.price)), [line.price])
  const save = () => {
    if (!text.trim()) {
      setText(money.format(line.price))
      return line.custom && onChange(null)
    }
    const n = parseMoney(text)
    setText(money.format(n ?? line.price))
    if (n !== null && n !== line.price) onChange(n)
  }
  return (
    <input
      className={line.custom ? 'custom' : undefined}
      aria-label={`Đơn giá ${line.name}`}
      title={line.custom ? 'Giá bạn nhập. Xóa trống để dùng lại giá gợi ý.' : 'Giá gợi ý'}
      value={text}
      inputMode="decimal"
      autoComplete="off"
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}
