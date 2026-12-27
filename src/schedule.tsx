import { DateField, TimeField } from './Fields'
import { MotionRows } from './MotionRows'
import { ScheduleOptions } from './ScheduleOptions'
import { useState, useMemo } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Clock3,
  MapPin,
  UserRound,
  Copy,
  Trash2,
  Pencil,
  Video,
  FileUp,
  CalendarOff,
  Settings2,
} from 'lucide-react'
import {
  colors,
  lessonSchema,
  types,
  today,
  occurs,
  day as validDay,
  pairs,
  monday,
  shift,
  id,
  nextPair,
  conflict,
  remove,
  mergeLessons,
  type Lesson,
  type Pair,
} from '../shared/model'
import {
  useHub,
  Sheet,
  Empty,
  readFile,
  saveLabel,
  addLabel,
  delLabel,
  editLabel,
  invalid,
  roomLabel,
  subjectLabel,
  todayLabel,
} from './core'
export const scheduleLabel = 'Расписание|Schedule|Кесте',
  importLabel = 'Импорт расписания|Import schedule|Кестені импорттау'
const oneLabel = 'Только эту пару|Only this class|Тек осы сабақ',
  allLabel = 'Все повторения|All occurrences|Барлық қайталану',
  teacherLabel = 'Преподаватель|Instructor|Оқытушы'
const kinds = [
  'Лекция|Lecture|Дәріс',
  'Практика|Practice|Практика',
  'Лабораторная|Lab|Зертхана',
  'Семинар|Seminar|Семинар',
  'Другое|Other|Басқа',
]
export const kindName = (l: Lesson) => kinds[types.indexOf(l.kind)]
export const pairPath = (p: Pair) => '/schedule/' + p.id + '/' + p.on
export function Room({ p }: { p: Lesson }) {
  if (p.online)
    return p.link ? (
      <a className="inline" href={p.link} target="_blank" rel="noreferrer">
        <Video size={15} />
        Online
      </a>
    ) : (
      <span className="inline">
        <Video size={15} />
        Online
      </span>
    )
  return p.room ? (
    <Link className="inline" to={'/map/' + encodeURIComponent(p.room)}>
      <MapPin size={15} />
      {p.room}
    </Link>
  ) : null
}
export function Import({ close, done = close }: { close: () => void; done?: () => void }) {
  const { s, save, t, toast, fmt } = useHub(),
    [list, show] = useState<Lesson[]>([]),
    [busy, load] = useState(false)
  const { all, rejected } = useMemo(() => mergeLessons(s.lessons, list), [s.lessons, list])
  return (
    <Sheet title={t(importLabel)} close={close}>
      <label className="primary">
        <FileUp size={19} />
        {busy ? '…' : 'JSON · CSV · ICS'}
        <input
          hidden
          type="file"
          accept=".json,.csv,.ics"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            e.target.value = ''
            load(true)
            show([])
            try {
              const lessons = await readFile<Lesson>(file, true)
              if (!lessons.length) throw Error()
              show(lessons)
            } catch {
              toast(t('Проверьте формат файла|Check the file format|Файл пішімін тексеріңіз'))
            } finally {
              load(false)
            }
          }}
        />
      </label>
      <details>
        <summary>{t('Формат CSV|CSV format|CSV пішімі')}</summary>
        <p>
          subject,date,start,end,until,room,teacher,kind,online,link
          <br />
          YYYY-MM-DD · HH:mm
        </p>
      </details>
      {list.length > 0 && (
        <>
          <p>
            {t('Дубли и пересечения|Duplicates and conflicts|Қайталану мен қабаттасу')} · {rejected}
          </p>
          <div className="preview">
            {all.slice(s.lessons.length).map((l) => (
              <div key={l.id}>
                <b>{l.subject}</b>
                <p>
                  {fmt(l.date)} · {l.start}–{l.end} · {l.room || l.teacher}
                </p>
              </div>
            ))}
          </div>
          <button
            className="primary"
            disabled={rejected === list.length}
            onClick={async () => {
              if (await save({ lessons: all })) done()
            }}
          >
            {t(addLabel)} · {list.length - rejected}
          </button>
        </>
      )}
    </Sheet>
  )
}
export function Suggestions({ field }: { field: 'subject' | 'teacher' | 'room' }) {
  const { s } = useHub()
  return (
    <datalist id={field}>
      {[
        ...new Set([
          ...s.lessons.map((x) => x[field]),
          ...(field === 'subject' ? s.tasks.map((x) => x.subject) : []),
        ]),
      ]
        .filter(Boolean)
        .map((v) => (
          <option key={v}>{v}</option>
        ))}
    </datalist>
  )
}
export function Editor({
  date,
  original,
  one = false,
  duplicate = false,
  close,
  done = close,
}: {
  date: string
  original?: Pair
  one?: boolean
  duplicate?: boolean
  close: () => void
  done?: (date?: string) => void
}) {
  const { s, t, toast, save } = useHub()
  const [l, set] = useState<Lesson>(() =>
    original
      ? {
          ...original,
          ...(one ? { date, until: date, skip: [] } : {}),
          ...(duplicate || one ? { id: id() } : {}),
          ...(duplicate ? { skip: [] } : {}),
        }
      : {
          date,
          until: date,
          id: id(),
          subject: '',
          kind: types[0],
          teacher: '',
          room: '',
          online: false,
          link: '',
          start: '09:00',
          end: '09:50',
          color: colors[0],
          skip: [],
        },
  )
  const [repeat, weekly] = useState(l.date !== l.until)
  function field(k: 'subject' | 'teacher' | 'room' | 'link', label: string) {
    return (
      <label>
        {t(label)}
        <input
          type={k === 'link' ? 'url' : 'text'}
          required={k === 'subject'}
          list={k}
          value={l[k]}
          onChange={(e) => set({ ...l, [k]: e.target.value })}
        />
        {k !== 'link' && <Suggestions field={k} />}
      </label>
    )
  }
  const edit = original && !duplicate
  return (
    <Sheet
      title={t(
        edit
          ? editLabel
          : duplicate
            ? 'Дублировать|Duplicate|Көшірме'
            : 'Новая пара|New class|Жаңа сабақ',
      )}
      close={close}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const r = lessonSchema.safeParse({
            ...l,
            until: repeat ? l.until : l.date,
            skip: repeat ? l.skip : [],
            room: l.online ? '' : l.room,
            link: l.online ? l.link : '',
          })
          if (!r.success)
            return toast(
              t(
                l.end <= l.start
                  ? 'Конец должен быть позже начала|End must be after start|Аяқталуы басталуынан кейін болуы керек'
                  : invalid,
              ),
            )
          const rest = edit ? remove(s.lessons, original, one) : s.lessons
          const overlap = rest.find((a) => conflict(a, r.data))
          if (overlap)
            return toast(
              t('Пересечение|Conflict|Қабаттасу') + ' · ' + overlap.subject + ' ' + overlap.start,
            )
          if (await save({ lessons: [...rest, r.data] }))
            done(edit && !one && original.date === r.data.date ? original.on : r.data.date)
        }}
      >
        {field('subject', subjectLabel)}
        <div className="cols">
          <label>
            {t('Дата|Date|Күні')}
            <DateField
              label={t('Дата|Date|Күні')}
              required
              value={l.date}
              onChange={(date) => set({ ...l, date })}
            />
          </label>
          <label>
            {t('Тип|Type|Түрі')}
            <select value={l.kind} onChange={(e) => set({ ...l, kind: e.target.value })}>
              {types.map((v, i) => (
                <option value={v} key={v}>
                  {t(kinds[i])}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="cols">
          {(['start', 'end'] as const).map((k) => {
            const label = t(k === 'start' ? 'Начало|Starts|Басы' : 'Конец|Ends|Соңы')
            return (
              <label key={k}>
                {label}
                <TimeField label={label} value={l[k]} onChange={(v) => set({ ...l, [k]: v })} />
              </label>
            )
          })}
        </div>
        {!one && (
          <label className="toggle">
            {t('Каждую неделю|Weekly|Апта сайын')}
            <input
              type="checkbox"
              checked={repeat}
              onChange={(e) => {
                weekly(e.target.checked)
                if (l.until <= l.date) set({ ...l, until: '' })
              }}
            />
          </label>
        )}
        {repeat && (
          <label>
            {t('Повторять до|Repeat until|Қайталану соңы')}
            <DateField
              label={t('Повторять до|Repeat until|Қайталану соңы')}
              min={l.date}
              value={l.until}
              required
              onChange={(until) => set({ ...l, until })}
            />
          </label>
        )}
        <label className="toggle">
          {t('Онлайн|Online|Онлайн')}
          <input type="checkbox" checked={l.online} onChange={() => set({ ...l, online: !l.online })} />
        </label>
        {l.online ? field('link', 'Ссылка|Link|Сілтеме') : field('room', roomLabel)}
        {field('teacher', teacherLabel)}
        <div className="colors">
          {colors.map((c) => (
            <button
              aria-label={c}
              aria-pressed={l.color === c}
              type="button"
              style={{ background: c }}
              key={c}
              onClick={() => set({ ...l, color: c })}
            />
          ))}
        </div>
        <button className="primary">{t(saveLabel)}</button>
      </form>
    </Sheet>
  )
}
function Detail({ p, close }: { p: Pair; close: (date?: string) => void }) {
  const { s, save, t, fmt } = useHub(),
    [mode, select] = useState(''),
    [one, only] = useState(p.date !== p.until)
  if (mode)
    return (
      <Editor
        original={p}
        one={mode === 'edit' && one}
        duplicate={mode === 'copy'}
        date={p.on}
        done={close}
        close={() => select('')}
      />
    )
  return (
    <Sheet title={t(kindName(p))} close={close}>
      <h2>{p.subject}</h2>
      <p className="inline">
        <Clock3 size={17} />
        {fmt(p.on)} · {p.start}–{p.end}
      </p>
      <Room p={p} />
      {p.teacher && (
        <p className="inline">
          <UserRound size={17} />
          {p.teacher}
        </p>
      )}
      {p.date !== p.until && (
        <>
          <p>
            {p.until >= '2099-01-01'
              ? `${fmt(p.date)} · ${t('каждую неделю|weekly|апта сайын')}`
              : `${fmt(p.date)} – ${fmt(p.until)}`}
          </p>
          <div className="segments">
            <button className={one ? 'active' : ''} onClick={() => only(true)}>
              {t(oneLabel)}
            </button>
            <button className={!one ? 'active' : ''} onClick={() => only(false)}>
              {t(allLabel)}
            </button>
          </div>
        </>
      )}
      <div className="pair-actions">
        <button type="button" onClick={() => select('edit')}>
          <Pencil size={18} />
          <span>{t('Редактировать|Edit|Өзгерту')}</span>
        </button>
        <button type="button" onClick={() => select('copy')}>
          <Copy size={18} />
          <span>{t('Дублировать|Duplicate|Көшірме')}</span>
        </button>
        <button
          type="button"
          className="danger"
          onClick={async () => {
            if (
              confirm(
                t(delLabel) +
                  ' · ' +
                  (p.date === p.until ? p.subject : t(one ? oneLabel : allLabel)) +
                  '?',
              )
            ) {
              if (await save({ lessons: remove(s.lessons, p, one) })) close()
            }
          }}
        >
          <Trash2 size={18} />
          <span>{t(delLabel)}</span>
        </button>
      </div>
    </Sheet>
  )
}
export function Timeline({ items, week = false }: { items: Pair[]; week?: boolean }) {
  const { s, now, t, remaining } = useHub(),
    next = useMemo(() => nextPair(s.lessons), [s.lessons, now]),
    following =
      next && now >= next.on + 'T' + next.start
        ? nextPair(s.lessons.filter((l) => l.id !== next.id))
        : undefined
  return (
    <div className="timeline">
      <MotionRows>
        {items.map((p) => {
          const focus =
              (p.id === next?.id && p.on === next.on) ||
              (p.id === following?.id && p.on === following.on),
            current = now >= p.on + 'T' + p.start && now < p.on + 'T' + p.end
          return (
            <article key={p.id} className={current ? 'focus current' : focus ? 'focus' : ''}>
              <div>
                <b>{p.start}</b>
                <small>{p.end}</small>
              </div>
              <div className="card" style={{ borderInlineStartColor: p.color }}>
                <Link to={pairPath(p) + (week ? '?week=1' : '')}>{p.subject}</Link>
                <footer>
                  <span>{t(kindName(p))}</span>
                  <Room p={p} />
                </footer>
                {focus && (
                  <small>
                    {t(current ? 'До конца|Ends in|Аяқталуына' : 'Через|Starts in|Басталуына')}{' '}
                    {remaining(p.on + 'T' + (current ? p.end : p.start))}
                  </small>
                )}
              </div>
            </article>
          )
        })}
      </MotionRows>
    </div>
  )
}
export function Schedule() {
  const { s, t, now, fmt } = useHub(),
    { id, on } = useParams(),
    nav = useNavigate(),
    [params, set] = useSearchParams()
  const [add, open] = useState(false),
    [options, setOptions] = useState(false)
  const candidate = on || params.get('date') || '',
    d = validDay.safeParse(candidate).success ? candidate : today(),
    week = params.has('week'),
    start = monday(d),
    days = Array.from({ length: 7 }, (_, i) => shift(start, i))
  const pick = (date: string, w = week) => set({ date, ...(w ? { week: '1' } : {}) }, { replace: true })
  const item = s.lessons.find((l) => l.id === id && occurs(l, d))
  return (
    <>
      <header>
        <h1>{t(scheduleLabel)}</h1>
        <div className="tools">
          <button
            type="button"
            className="circle"
            onClick={() => setOptions(true)}
            aria-label={t('Настройки расписания|Schedule settings|Кесте баптаулары')}
          >
            <Settings2 size={20} />
          </button>
          <button aria-label={t(addLabel)} className="circle blue" onClick={() => open(true)}>
            <Plus />
          </button>
        </div>
      </header>
      <div className="calendar card">
        <header>
          <label className="datepick">
            {fmt(d, { month: 'long', year: 'numeric' })}
            <CalendarDays size={17} />
            <input
              type="date"
              value={d}
              onChange={(e) => {
                if (e.target.value) pick(e.target.value)
              }}
            />
          </label>
          <button className="accent" onClick={() => pick(today(), false)}>
            {t(todayLabel)}
          </button>
        </header>
        <div className="strip" key={start}>
          <button aria-label="Previous" onClick={() => pick(shift(d, -7))}>
            <ChevronLeft />
          </button>
          {days.map((day) => (
            <button
              key={day}
              className={!week && day === d ? 'active' : day === now.slice(0, 10) ? 'accent' : ''}
              onClick={() => pick(day, false)}
            >
              <small>{fmt(day, { weekday: 'short' })}</small>
              <b>{Number(day.slice(-2))}</b>
              <i className={pairs(s.lessons, day).length ? 'dot' : ''} />
            </button>
          ))}
          <button aria-label="Next" onClick={() => pick(shift(d, 7))}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="segments">
        <button className={!week ? 'active' : ''} onClick={() => pick(d, false)}>
          {t('День|Day|Күн')}
        </button>
        <button className={week ? 'active' : ''} onClick={() => pick(d, true)}>
          {t('Неделя|Week|Апта')}
        </button>
      </div>
      <div className="dates" key={week ? start + 'week' : d}>
        {(week ? days : [d]).map((day) => {
          const list = pairs(s.lessons, day)
          return (
            <section key={day}>
              {week && <h3>{fmt(day, { weekday: 'long', day: 'numeric', month: 'short' })}</h3>}
              {list.length ? (
                <Timeline items={list} week={week} />
              ) : week ? (
                <p>—</p>
              ) : (
                <Empty icon={CalendarOff} label={t('Занятий нет|No classes|Сабақ жоқ')}>
                  <button className="accent" onClick={() => open(true)}>
                    {t('Добавить пару|Add class|Сабақ қосу')}
                  </button>
                </Empty>
              )}
            </section>
          )
        })}
      </div>
      {options && <ScheduleOptions close={() => setOptions(false)} showManage={false} />}
      {add && (
        <Editor
          date={d}
          close={() => open(false)}
          done={(date) => {
            open(false)
            if (date) pick(date)
          }}
        />
      )}
      {id &&
        (item ? (
          <Detail
            p={{ ...item, on: d }}
            close={(date = d) =>
              nav('/schedule?date=' + date + (week ? '&week=1' : ''), { replace: true })
            }
          />
        ) : (
          <Sheet
            title={t('Пара не найдена|Class not found|Сабақ табылмады')}
            close={() => nav('/schedule')}
          />
        ))}
    </>
  )
}
