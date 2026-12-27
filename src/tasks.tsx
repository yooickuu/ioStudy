import { DateField, TimeField } from './Fields'
import { MotionRows } from './MotionRows'
import { useState, useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  CalendarClock,
  Check,
  Circle,
  ClipboardCheck,
  Plus,
  SlidersHorizontal,
  ArrowUpRight,
  Flag,
} from 'lucide-react'
import { id, local, minutesLeft, taskSchema, type Task } from '../shared/model'
import {
  useHub,
  SearchBox,
  Sheet,
  Empty,
  delLabel,
  editLabel,
  saveLabel,
  addLabel,
  subjectLabel,
  invalid,
  todayLabel,
} from './core'
import { Suggestions } from './schedule'
export const tasksLabel = 'Дедлайны|Deadlines|Мерзімдер'
const doneLabel = 'Выполненные|Completed|Орындалған',
  priority = ['Низкий|Low|Төмен', 'Обычный|Normal|Қалыпты', 'Высокий|High|Жоғары']
export function useTasks() {
  const { s, feed, save } = useHub()
  const tasks = useMemo(
    () =>
      Array.from(new Map([...s.tasks, ...feed.events].map((a) => [a.id, a])).values()).sort((a, b) =>
        a.due.localeCompare(b.due),
      ),
    [s.tasks, feed.events],
  )
  const completed = useMemo(() => new Set(s.done), [s.done])
  const done = (x: Task) => completed.has(x.id)
  function toggle(x: Task) {
    return save({ done: done(x) ? s.done.filter((v) => v !== x.id) : [...s.done, x.id] })
  }
  return { tasks, done, toggle, active: tasks.filter((x) => !done(x)) }
}
export function TaskList({ items }: { items: Task[] }) {
  const { remaining, t, fmt, now } = useHub(),
    { toggle, done } = useTasks()
  return (
    <>
      <div className="group taskList">
        <MotionRows>
          {items.map((x) => {
            const isDone = done(x)
            const left = minutesLeft(x.due)
            const tone = isDone
              ? 'done'
              : left < 0
                ? 'overdue'
                : left < 1440
                  ? 'soon'
                  : left <= 2880
                    ? 'upcoming'
                    : 'later'
            return (
              <article key={x.id} className={isDone ? 'checked urgency-done' : `urgency-${tone}`}>
                <button
                  aria-label={t('Выполнено|Complete|Орындалды')}
                  aria-pressed={isDone}
                  onClick={() => toggle(x)}
                >
                  {isDone ? <Check /> : <Circle />}
                </button>
                <Link to={'/tasks/' + x.id}>
                  <b>
                    {x.priority === 2 && <Flag size={14} className="danger" />} {x.title}
                  </b>
                  <small>
                    {[
                      x.subject,
                      x.source === 'personal' ? null : x.source === 'ics' ? 'ICS' : 'Moodle',
                      x.kind || (x.source !== 'personal' && t('Событие|Event|Оқиға')),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  <footer>
                    <span>
                      {now.slice(0, 10) === x.due.slice(0, 10) ? t(todayLabel) : fmt(x.due)} ·{' '}
                      {x.due.slice(11)}
                    </span>
                    {!isDone && <span className={`time-${tone}`}>{remaining(x.due)}</span>}
                  </footer>
                </Link>
              </article>
            )
          })}
        </MotionRows>
      </div>
      {!items.length && (
        <Empty icon={ClipboardCheck} label={t('Нет заданий|No tasks|Тапсырмалар жоқ')} />
      )}
    </>
  )
}
function TaskForm({ item, close }: { item?: Task; close: () => void }) {
  const { s, save, t, toast } = useHub(),
    [x, set] = useState<Task>(
      () =>
        item || {
          title: '',
          subject: '',
          due: local(Date.now() + 3600000),
          remind: true,
          priority: 1,
          id: id(),
          note: '',
          link: '',
          source: 'personal',
          kind: '',
        },
    )
  return (
    <Sheet title={t(item ? editLabel : 'Новое задание|New task|Жаңа тапсырма')} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const r = taskSchema.safeParse(x)
          if (!r.success) return toast(t(invalid))
          if (await save({ tasks: [...s.tasks.filter((a) => a.id !== x.id), r.data] })) close()
        }}
      >
        <label>
          {t('Название|Title|Атауы')}
          <input
            required
            maxLength={180}
            value={x.title}
            onChange={(e) => set({ ...x, title: e.target.value })}
          />
        </label>
        <label>
          {t(subjectLabel)}
          <input
            list="subject"
            value={x.subject}
            onChange={(e) => set({ ...x, subject: e.target.value })}
          />
          <Suggestions field="subject" />
        </label>
        <div className="cols">
          <label>
            {t('Дата|Date|Күні')}
            <DateField
              label={t('Дата|Date|Күні')}
              required
              value={x.due.slice(0, 10)}
              onChange={(date) => set({ ...x, due: `${date}T${x.due.slice(11, 16) || '23:59'}` })}
            />
          </label>
          <label>
            {t('Время|Time|Уақыты')} · 24h
            <TimeField
              label={t('Время|Time|Уақыты')}
              value={x.due.slice(11, 16) || '23:59'}
              onChange={(time) => set({ ...x, due: `${x.due.slice(0, 10)}T${time}` })}
            />
          </label>
        </div>
        <label>
          {t('Приоритет|Priority|Басымдық')}
          <select value={x.priority} onChange={(e) => set({ ...x, priority: +e.target.value })}>
            {priority.map((v, i) => (
              <option value={i} key={v}>
                {t(v)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Описание|Notes|Сипаттама')}
          <textarea
            maxLength={6000}
            value={x.note}
            onChange={(e) => set({ ...x, note: e.target.value })}
          />
        </label>
        <label className="toggle">
          {t('Напоминание|Reminder|Еске салу')}
          <input type="checkbox" checked={x.remind} onChange={() => set({ ...x, remind: !x.remind })} />
        </label>
        <button className="primary">{t(saveLabel)}</button>
      </form>
    </Sheet>
  )
}
export function Tasks() {
  const { s, t, save, now, fmt, remaining } = useHub(),
    { tasks, toggle, done } = useTasks(),
    param = useParams().id,
    nav = useNavigate()
  const [query, search] = useState(''),
    [filter, select] = useState(0),
    [subject, choose] = useState(''),
    [edit, open] = useState(false)
  const x = tasks.find((a) => a.id === param)
  const close = () => {
    open(false)
    if (param) nav('/tasks', { replace: true })
  }
  const filtered = tasks.filter(
    (a) =>
      [
        !done(a),
        !done(a) && a.due.startsWith(now.slice(0, 10)),
        !done(a) && a.due >= now,
        !done(a) && a.due < now,
        done(a),
      ][filter] &&
      (!subject || subject === a.subject) &&
      (a.title + ' ' + a.subject + ' ' + a.note).toLowerCase().includes(query.toLowerCase()),
  )
  return (
    <>
      <header>
        <h1>{t(tasksLabel)}</h1>
        <button aria-label={t(addLabel)} className="circle blue" onClick={() => open(true)}>
          <Plus />
        </button>
      </header>
      <div className="tools">
        <SearchBox value={query} set={search} placeholder={t('Поиск дедлайнов|Find deadlines|Іздеу')} />
        <label className="circle">
          <SlidersHorizontal size={19} />
          <select aria-label={t(subjectLabel)} value={subject} onChange={(e) => choose(e.target.value)}>
            <option value="">{t('Все предметы|All subjects|Барлық пәндер')}</option>
            {[...new Set(tasks.map((a) => a.subject))].filter(Boolean).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="chips">
        {[
          'Активные|Active|Белсенді',
          todayLabel,
          'Предстоящие|Upcoming|Алдағы',
          'Просроченные|Overdue|Мерзімі өткен',
          doneLabel,
        ].map((v, i) => (
          <button key={i} className={filter === i ? 'active' : ''} onClick={() => select(i)}>
            {t(v)}
          </button>
        ))}
      </div>
      {subject && (
        <button className="accent" onClick={() => choose('')}>
          {subject} ×
        </button>
      )}
      <div key={filter + subject} className="results">
        <TaskList items={filtered} />
      </div>
      {edit ? (
        <TaskForm item={x} close={close} />
      ) : (
        param && (
          <Sheet
            title={
              x
                ? x.source === 'personal'
                  ? t('Личное|Personal|Жеке')
                  : x.source === 'ics'
                    ? 'ICS'
                    : 'Moodle'
                : t('Не найдено|Not found|Табылмады')
            }
            close={close}
          >
            {x && (
              <>
                <h2>{x.title}</h2>
                <p>{[x.subject, x.kind].filter(Boolean).join(' · ')}</p>
                <div className="inline">
                  <CalendarClock size={18} />
                  {fmt(x.due)} · {x.due.slice(11)} · {remaining(x.due)}
                </div>
                <p className="note">{x.note}</p>
                {x.link && (
                  <a className="accent inline" href={x.link} rel="noreferrer" target="_blank">
                    Moodle <ArrowUpRight size={16} />
                  </a>
                )}
                <button
                  className="primary"
                  onClick={async () => {
                    if (await toggle(x)) close()
                  }}
                >
                  {t(done(x) ? 'Вернуть в активные|Reopen|Қайта ашу' : 'Выполнено|Complete|Орындалды')}
                </button>
                {x.source === 'personal' && (
                  <button className="text" onClick={() => open(true)}>
                    {t(editLabel)}
                  </button>
                )}
                {x.source !== 'moodle' && (
                  <button
                    className="text danger"
                    onClick={async () => {
                      if (confirm(t(delLabel) + '?')) {
                        if (
                          await save({
                            tasks: s.tasks.filter((v) => v.id !== x.id),
                            done: s.done.filter((v) => v !== x.id),
                          })
                        )
                          close()
                      }
                    }}
                  >
                    {t(delLabel)}
                  </button>
                )}
              </>
            )}
          </Sheet>
        )
      )}
    </>
  )
}
