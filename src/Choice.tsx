import { useState, type ReactNode } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { Sheet, useHub, type Icon } from './core'

export function Choice<T extends string>({
  options,
  value,
  select,
  title,
  icon: Icon,
  compact,
  preview = false,
}: {
  options: Record<T, string>
  value: T
  select: (v: T) => void
  title: string
  icon?: Icon
  compact?: ReactNode
  preview?: boolean
}) {
  const [open, set] = useState(false)
  const { t } = useHub()
  return (
    <>
      <button
        type="button"
        className={compact ? 'language' : 'row'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t(title)}
        onClick={() => set(true)}
      >
        {compact || (
          <>
            {Icon && <Icon size={20} />}
            <span>{t(title)}</span>
            <small>{t(options[value])}</small>
            <ChevronRight size={17} />
          </>
        )}
      </button>
      {open && (
        <Sheet title={t(title)} close={() => set(false)}>
          <div className="group choices" role="radiogroup" aria-label={t(title)}>
            {(Object.keys(options) as T[]).map((k) => (
              <button
                className="row"
                role="radio"
                type="button"
                key={k}
                aria-checked={k === value}
                onClick={(e) => {
                  select(k)
                  e.currentTarget
                    .closest('dialog')
                    ?.querySelector<HTMLButtonElement>('header button')
                    ?.click()
                }}
              >
                {preview ? (
                  <i className={'themePreview ' + k} />
                ) : (
                  <i className="langPreview">{k.toUpperCase()}</i>
                )}
                <span>{t(options[k])}</span>
                {k === value && <Check size={20} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  )
}
