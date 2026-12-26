import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useLayoutEffect, useState, useEffect } from 'react'
import { HashRouter, Routes, Route, NavLink, Link, Navigate, useLocation } from 'react-router-dom'
import {
  House,
  CalendarDays,
  ListChecks,
  Map as MapIcon,
  Settings as Gear,
  ArrowUpRight,
  CalendarPlus,
  ChevronRight,
  Clock3,
  CloudCheck,
  CloudOff,
} from 'lucide-react'
import { today, minutesLeft, nextPair, pairs } from '../shared/model'
import { Provider, useHub, base, Empty, todayLabel } from './core'
import { Brand, Welcome } from './profile'
import { Schedule, scheduleLabel, Room, kindName, pairPath, Timeline } from './schedule'
import { Tasks, tasksLabel, TaskList, useTasks } from './tasks'
import { Settings } from './settings'
import './style.css'
function MapUnavailable({ retry }: { retry: () => void }) {
  const { t } = useHub()
  useEffect(() => {
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [retry])
  return (
    <a className="accent" href="https://yuujiso.github.io/aitumap/">
      {t('Открыть карту онлайн|Open map online|Картаны онлайн ашу')} ↗
    </a>
  )
}
function loadCampus() {
  // Only the fallback retries on reconnect. A loaded plan retains its zoom and location.
  return lazy(() => import('./Campus').catch(() => ({ default: MapUnavailable })))
}
function Campus() {
  const [View, setView] = useState(loadCampus)
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <View retry={() => setView(() => loadCampus())} />
    </Suspense>
  )
}
const tabs = [
  ['/', House, 'Главная|Home|Басты'],
  ['/schedule', CalendarDays, scheduleLabel],
  ['/tasks', ListChecks, tasksLabel],
  ['/map', MapIcon, 'Карта|Map|Карта'],
  ['/settings', Gear, 'Настройки|Settings|Баптаулар'],
] as const
function Home() {
  const { s, t, fmt, now, remaining, status } = useHub(),
    { active } = useTasks(),
    d = today()
  const next = nextPair(s.lessons),
    list = pairs(s.lessons, d).filter((l) => l.end > now.slice(11)),
    urgent = active.filter((a) => minutesLeft(a.due) <= 1440).length
  const current = next && now >= next.on + 'T' + next.start
  return (
    <>
      <header className="homeTitle">
        <div>
          <p>{fmt(d, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
          <h1>{s.profile?.name ? t('Привет, |Hi, |Сәлем, ') + s.profile.name : t(todayLabel)}</h1>
        </div>
        <Link className="badge" to="/settings/profile">
          {s.profile?.group}
        </Link>
      </header>
      {next ? (
        <section className="hero">
          <header>
            <span>
              {t(current ? 'Идёт пара|In class|Сабақ өтуде' : 'Ближайшая пара|Next class|Келесі сабақ')}
            </span>
            <ArrowUpRight size={21} />
          </header>
          <Link to={pairPath(next)}>{next.subject}</Link>
          <footer>
            <span className="inline">
              <Clock3 size={16} />
              {next.on !== d ? fmt(next.on) + ' · ' : ''}
              {next.start}–{next.end}
            </span>
            <Room p={next} />
          </footer>
          <div>
            {t(kindName(next))} ·{' '}
            {t(current ? 'До конца|Ends in|Аяқталуына' : 'Через|Starts in|Басталуына')}{' '}
            {remaining(next.on + 'T' + (current ? next.end : next.start))}
          </div>
        </section>
      ) : (
        <Empty
          icon={CalendarPlus}
          label={t('Нет предстоящих пар|No upcoming classes|Алдағы сабақтар жоқ')}
        >
          <Link className="accent" to="/settings/schedule">
            {t('Настроить расписание|Manage schedule|Кестені баптау')}
          </Link>
        </Empty>
      )}
      <div className="dashboard">
        <section>
          <Link className="sectionTitle" to="/schedule">
            {t('Осталось сегодня|Today’s classes|Бүгін қалды')}
            <span>{list.length}</span>
            <ChevronRight size={18} />
          </Link>
          {list.length ? (
            <Timeline items={list} />
          ) : (
            <Empty icon={CalendarDays} label={t('На сегодня всё|All done today|Бүгінге болды')} />
          )}
        </section>
        <section>
          <Link className="sectionTitle" to="/tasks">
            {t('Дедлайны|Deadlines|Мерзімдер')}
            {urgent > 0 && (
              <span className="warn">
                {urgent} {t('срочно|urgent|шұғыл')}
              </span>
            )}
            <ChevronRight size={18} />
          </Link>
          <TaskList items={active.slice(0, 5)} />
        </section>
      </div>
      <Link className="status inline" to="/settings/moodle">
        {navigator.onLine ? <CloudCheck size={15} /> : <CloudOff size={15} />}
        {status}
      </Link>
    </>
  )
}
function App() {
  const { s, t, status } = useHub(),
    { pathname } = useLocation()
  const section = pathname.split('/')[1]
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [section])
  if (!s.profile) return <Welcome />
  return (
    <div className="app">
      <nav>
        <Brand />
        {tabs.map(([url, Icon, label]) => (
          <NavLink key={url} to={url}>
            <Icon size={22} />
            {t(label)}
          </NavLink>
        ))}
      </nav>
      <main key={section} className={section === 'map' ? 'mapPage' : pathname === '/' ? 'home' : ''}>
        {(!navigator.onLine || status === t('Офлайн|Offline|Офлайн')) && (
          <p className="offline">{status}</p>
        )}
        <Suspense fallback={<div className="skeleton" />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/schedule/:id?/:on?" element={<Schedule />} />
            <Route path="/tasks/:id?" element={<Tasks />} />
            <Route path="/map/:room?" element={<Campus />} />
            <Route path="/settings/:panel?" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(
  <Provider>
    <HashRouter>
      <App />
    </HashRouter>
  </Provider>,
)
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'open' && typeof e.data.route === 'string' && e.data.route.startsWith('#/'))
      location.hash = e.data.route
  })
  const controlled = !!navigator.serviceWorker.controller
  let lastCheck = Date.now()
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (controlled) location.reload()
  })
  navigator.serviceWorker
    .register(base + (import.meta.env.DEV ? 'dev-sw.js?dev-sw' : 'sw.js'), {
      scope: base,
      type: import.meta.env.DEV ? 'module' : 'classic',
      updateViaCache: 'none',
    })
    .then((r) =>
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && navigator.onLine && Date.now() - lastCheck > 300000) {
          lastCheck = Date.now()
          r.update().catch(() => {})
        }
      }),
    )
    .catch(() => {})
}
