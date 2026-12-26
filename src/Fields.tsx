import { CalendarDays, Clock3 } from 'lucide-react'
import { useHub } from './core'

const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const minutes = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))

export function DateField({
  value,
  onChange,
  min,
  max,
  required,
  label,
}: {
  value: string
  onChange: (value: string) => void
  min?: string
  max?: string
  required?: boolean
  label: string
}) {
  const { fmt, t } = useHub()
  const display = value
    ? fmt(value, { day: 'numeric', month: 'short', year: 'numeric' })
    : t('Выберите дату|Select date|Күнді таңдаңыз')
  return (
    <span className="field date-field">
      <CalendarDays size={16} aria-hidden="true" />
      <span className={value ? 'date-text' : 'date-text muted'}>{display}</span>
      <input
        type="date"
        aria-label={label}
        value={value}
        min={min}
        max={max}
        required={required}
        onChange={(e) => onChange(e.target.value)}
      />
    </span>
  )
}

export function TimeField({
  value,
  onChange,
  label,
}: {
  value: string
  onChange: (value: string) => void
  label: string
}) {
  const { t } = useHub()
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  const hh = match ? match[1] : '09'
  const mm = match ? match[2] : '00'
  return (
    <span className="field time-field" role="group" aria-label={label}>
      <Clock3 size={16} aria-hidden="true" />
      <select
        aria-label={`${label} (${t('час|hour|сағат')})`}
        value={hh}
        onChange={(e) => onChange(`${e.target.value}:${mm}`)}
      >
        {hours.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span className="time-sep" aria-hidden="true">
        :
      </span>
      <select
        aria-label={`${label} (${t('минуты|minutes|минут')})`}
        value={mm}
        onChange={(e) => onChange(`${hh}:${e.target.value}`)}
      >
        {minutes.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </span>
  )
}
