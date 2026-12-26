import { useState, useRef, useLayoutEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Minus, Plus, Scan, ExternalLink, MapPin, X } from 'lucide-react'
import { normalizeRoom } from '../shared/model'
import { SearchBox, useHub, roomLabel } from './core'
import { mapView } from './mapView'
const plans = Object.entries(
  import.meta.glob('./maps/*.svg', { query: '?raw', import: 'default', eager: true }),
).map(([path, source]) => ({
  block: +path.slice(-7, -6),
  floor: +path.slice(-5, -4),
  svg: String(source),
}))
const rooms = plans.flatMap((p) =>
  Array.from(p.svg.matchAll(/data-name="([^"]+)"/g), (m) => ({
    ...p,
    name: m[1],
    code: normalizeRoom(m[1]),
  })),
)
export default function Campus() {
  const { room = '' } = useParams(),
    nav = useNavigate(),
    { t } = useHub()
  const [q, set] = useState(room),
    [level, select] = useState({ block: 1, floor: 1 })
  const panel = useRef<HTMLDivElement>(null),
    viewer = useRef<ReturnType<typeof mapView> | null>(null)
  const find = normalizeRoom(q),
    matches = rooms.filter((r) => find && r.code.includes(find))
  const baseCode = (v: string) => v.replace(/[A-Z]+$/, '')
  const similar = rooms.filter((r) => find && baseCode(r.code) === baseCode(find))
  const hit =
    matches.find((r) => r.code === find) ||
    (similar.length === 1
      ? similar[0]
      : /^\d{3}[A-Z]?$/.test(find) && matches.length === 1
        ? matches[0]
        : undefined)
  const plan = plans.find((p) => p.block === (hit || level).block && p.floor === (hit || level).floor)!
  useLayoutEffect(() => set(room), [room])
  useLayoutEffect(() => {
    const view = mapView(panel.current!)
    viewer.current = view
    return () => view.destroy()
  }, [plan])
  useLayoutEffect(() => {
    if (!hit) return
    const room = Array.from(panel.current!.querySelectorAll<SVGGElement>('g[data-name]')).find(
      (r) => r.dataset.name === hit.name,
    )
    if (!room) return
    room.classList.add('found')
    viewer.current?.focus(room)
    return () => room.classList.remove('found')
  }, [hit, plan])
  function manual(block: number, floor: number) {
    select({ block, floor })
    set('')
    viewer.current?.reset()
    if (room) nav('/map', { replace: true })
  }
  const floorLabel = t('Этаж|Floor|Қабат')
  return (
    <section className="campus">
      <div
        className="pan"
        key={plan.block + '-' + plan.floor}
        ref={panel}
        aria-label={'C1.' + plan.block + ', ' + floorLabel + ' ' + plan.floor}
        dangerouslySetInnerHTML={{ __html: plan.svg }}
      />
      <div className="mapTop">
        <div className="mapQuery">
          <SearchBox value={q} set={set} placeholder={t(roomLabel) + ' · C1.1.328L'} />
          {q && (
            <button
              aria-label={t('Очистить|Clear|Тазалау')}
              onClick={() => manual(plan.block, plan.floor)}
            >
              <X size={18} />
            </button>
          )}
        </div>
        {q && !hit && (
          <div className="suggestions">
            {matches.length ? (
              matches.slice(0, 9).map((m, i) => (
                <button key={m.name + i} onClick={() => set(m.name)}>
                  <MapPin size={15} />
                  {m.name}
                </button>
              ))
            ) : (
              <p>{t('Кабинет не найден|Room not found|Кабинет табылмады')}</p>
            )}
          </div>
        )}
        <div className="segments">
          {[1, 2, 3].map((n) => (
            <button
              key={n}
              aria-pressed={plan.block === n}
              className={plan.block === n ? 'active' : ''}
              onClick={() => manual(n, plan.floor)}
            >
              C1.{n}
            </button>
          ))}
        </div>
      </div>
      <div className="floors">
        <span>{floorLabel}</span>
        {[3, 2, 1].map((f) => (
          <button
            key={f}
            aria-pressed={plan.floor === f}
            aria-label={floorLabel + ' ' + f}
            className={plan.floor === f ? 'active' : ''}
            onClick={() => manual(plan.block, f)}
          >
            {f}
          </button>
        ))}
      </div>
      <div className="zoomPad">
        <button aria-label="Zoom in" onClick={() => viewer.current?.zoom(1.5)}>
          <Plus size={21} />
        </button>
        <button aria-label="Zoom out" onClick={() => viewer.current?.zoom(1 / 1.5)}>
          <Minus size={21} />
        </button>
        <button aria-label="Reset" onClick={() => viewer.current?.reset()}>
          <Scan size={20} />
        </button>
      </div>
      {hit && (
        <div className="mapHit" role="status">
          <MapPin size={18} />
          <div>
            <b>{hit.name}</b>
            <small>
              {floorLabel} {plan.floor}
              {find.startsWith('C1') && hit.code !== find
                ? t(' · По номеру| · Number match| · Нөмір бойынша')
                : ''}
            </small>
          </div>
        </div>
      )}
      <a
        className="attribution"
        href="https://yuujiso.github.io/aitumap/"
        target="_blank"
        rel="noreferrer"
      >
        © Yuujiso <ExternalLink size={12} />
      </a>
    </section>
  )
}
