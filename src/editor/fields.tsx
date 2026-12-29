import { useEffect, useId, useState } from 'react'
import { parseLength } from '../model/format'

/** Ô nhập kích thước: chỉ ghi khi nhấn Enter hoặc rời ô, số sai thì trả về số cũ. */
export function LengthField({ label, value, min = 1, max = 100_000, step = 50, onChange }: {
  label: string
  value: number
  min?: number
  max?: number
  step?: number
  onChange: (mm: number) => void
}) {
  const id = useId()
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])

  const save = (mm: number | null) => {
    if (mm === null) return setText(String(value))
    const next = Math.min(max, Math.max(min, mm))
    setText(String(next))
    if (next !== value) onChange(next)
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="length">
        <input
          id={id}
          value={text}
          inputMode="decimal"
          autoComplete="off"
          onFocus={(e) => e.target.select()}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== String(value) && save(parseLength(text))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save(parseLength(text))
            if (e.key === 'Escape') {
              setText(String(value))
              e.currentTarget.blur()
            }
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              save(value + (e.key === 'ArrowUp' ? step : -step))
            }
          }}
        />
        <span aria-hidden>mm</span>
      </span>
    </div>
  )
}

export function TextField({ label, value, hideLabel, readOnly, onChange }: {
  label: string
  value: string
  hideLabel?: boolean
  readOnly?: boolean
  onChange: (text: string) => void
}) {
  const id = useId()
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const save = () => {
    const next = text.trim()
    if (!next) setText(value)
    else if (next !== value) onChange(next)
  }
  return (
    <div className="field">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : undefined}>{label}</label>
      <input
        id={id}
        value={text}
        maxLength={60}
        readOnly={readOnly}
        autoComplete="off"
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </div>
  )
}

export function Choice<T extends string | number>({ label, value, options, onChange }: {
  label: string
  value: T
  options: { value: T; label: React.ReactNode }[]
  onChange: (value: T) => void
}) {
  const name = useId()
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** Dãy ô màu hoặc hoa văn; tên của ô đang chọn hiện cạnh nhãn. */
export function Swatches<T extends string>({ label, value, options, onChange }: {
  label: string
  value: T
  options: { value: T; label: string; color?: string; art?: React.ReactNode }[]
  onChange: (value: T) => void
}) {
  const name = useId()
  return (
    <fieldset className="swatches">
      <legend>
        {label} <span>{options.find((o) => o.value === value)?.label}</span>
      </legend>
      <div>
        {options.map((o) => (
          <label key={o.value} title={o.label}>
            <input type="radio" name={name} aria-label={o.label} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span style={{ background: o.color }}>{o.art}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
