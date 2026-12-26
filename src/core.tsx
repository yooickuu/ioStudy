import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  type ReactNode,
  type ComponentType,
} from 'react'
import { get as read, set as write, del as drop, createStore, update as transact } from 'idb-keyval'
import { applyChanges } from './changes'
import { createPortal } from 'react-dom'
import { X, ChevronRight, Search } from 'lucide-react'
import { emptyFeed, initial, local, minutesLeft, zone, type State, type Feed } from '../shared/model'
import { isAttendance } from '../shared/moodle'
export const base = import.meta.env.BASE_URL
const store = createStore('aitu-hub:' + base, 'app')
const get = <T,>(key: string) => read<T>(key, store)
const set = (key: string, value: unknown) => write(key, value, store)
const del = (key: string) => drop(key, store)
const origin = import.meta.env.VITE_API_ORIGIN?.replace(/\/$/, '') || ''
const cross = !!origin && origin !== location.origin
const tokenKey = 'device:' + origin
export const localOnly = location.hostname.endsWith('.github.io') && !origin
let pending: Promise<unknown> | undefined
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('aitu:' + base)
async function post(path: string, body: unknown, token?: string) {
  if (
    localOnly ||
    !navigator.onLine ||
    (cross && !origin.startsWith('https://') && !import.meta.env.DEV)
  )
    throw Error('offline')
  const r = await fetch(origin + '/api/' + path, {
    method: 'POST',
    credentials: cross ? 'omit' : 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Aitu': '1',
      ...(location.hostname.endsWith('.workers.dev') && localStorage.getItem('iostudy:owner') ? {'X-Owner':localStorage.getItem('iostudy:owner')!}:{}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  })
  if (!r.ok) {
    const reason = await r.json().catch(() => null)
    throw Error(reason?.code || String(r.status))
  }
  return r.json()
}
// A cached navigation can report online before the network state settles.
const retryKey = 'ioStudy:retry:' + base
function networkDelay() {
  try {
    return Math.min(15000, Math.max(0, Number(sessionStorage.getItem(retryKey)) - Date.now()))
  } catch {
    return 0
  }
}
function rememberOffline(offline: boolean) {
  try {
    if (offline) sessionStorage.setItem(retryKey, String(Date.now() + 15000))
    else sessionStorage.removeItem(retryKey)
  } catch {}
}
let cookieReady = false
let resetting = false
let syncing: { snapshot: State; request: Promise<Feed> } | undefined
export function syncState(snapshot: State): Promise<Feed> {
  if (syncing?.snapshot === snapshot) return syncing.request
  const request = api('sync', snapshot).finally(() => {
    if (syncing?.request === request) syncing = undefined
  })
  syncing = { snapshot, request }
  return request
}
export function api(path: string, body: unknown = {}) {
  const call = async () => {
    if (resetting && path !== 'delete') throw Error('reset')
    if (path === 'sync') {
      // Do not replay stale queued snapshots after a long request or network outage.
      if (await get<boolean>('paused')) throw Error('paused')
      const saved = await get<State>('data')
      if (!saved) throw Error('reset')
      body = { ...saved, draft: undefined, ...(location.hostname.endsWith('.workers.dev') ? {profile:null,theme:'system'} : {}) }
    }
    const fresh = await get<boolean>('fresh')
    let token = cross ? await get<string>(tokenKey) : undefined
    if (cross ? !token : !cookieReady || fresh) {
      const session = await post('session', { bearer: cross, fresh: !!fresh })
      if (cross) {
        token = session.token
        await set(tokenKey, token)
      } else cookieReady = true
      if (fresh) await del('fresh')
    }
    try {
      return await post(path, body, token)
    } catch (e) {
      if (String(e) !== 'Error: 401') throw e
      const session = await post('session', { bearer: cross })
      if (cross) await set(tokenKey, session.token)
      return post(path, body, session.token)
    }
  }
  const run = () => (navigator.locks ? navigator.locks.request('aitu-api:' + base, call) : call())
  const result = (pending || Promise.resolve()).then(run, run)
  pending = result.catch(() => {})
  return result
}
export async function erase(server: boolean, clear: boolean) {
  if (resetting) return
  resetting = true
  try {
    await pending
    if (server) {
      await api('delete')
      await del(tokenKey)
    }
    if (clear) {
      await del('data')
      await del('feed')
      await del('paused')
      await del(tokenKey)
      if (!cross) {
        await set('fresh', true)
      }
    }
    if (server && !clear) {
      const state = await get<State>('data')
      if (state) await set('data', { ...state, prefs: { ...state.prefs, enabled: false } })
      await set('paused', true)
      await del('feed')
    }
    // A new local profile must not inherit the previous push endpoint.
    try {
      const registration = await navigator.serviceWorker?.getRegistration()
      const sub = await registration?.pushManager?.getSubscription()
      if (sub) await sub.unsubscribe()
    } catch {
      /* Removal of local data must also work offline. */
    }
    channel?.postMessage('reset')
    location.replace(location.pathname + '#/')
    location.reload()
  } catch (e) {
    resetting = false
    throw e
  }
}
export type Translate = (s: string) => string
export function translator(lang: State['lang']) {
  return (s: string) => s.split('|')[['ru', 'en', 'kk'].indexOf(lang)] ?? s.split('|')[0]
}
type Hub = {
  s: State
  save: (p: Partial<State>) => Promise<boolean>
  feed: Feed
  remote: (p: string, b?: unknown) => Promise<void>
  now: string
  t: Translate
  toast: (v: string) => void
  status: string
  fmt: (d: string, opts?: Intl.DateTimeFormatOptions) => string
  remaining: (d: string) => string
}
const Context = createContext<Hub>(null!)
export const useHub = () => useContext(Context)
export function Provider({ children }: { children: ReactNode }) {
  const [s, change] = useState(initial),
    [feed, setFeed] = useState(emptyFeed),
    [ready, loaded] = useState(false),
    [msg, toast] = useState(''),
    [now, tick] = useState(local()),
    [sync, status] = useState(''),
    [paused, pause] = useState(false)
  const t = translator(s.lang),
    ref = useRef(s)
  const offline = 'Офлайн|Offline|Офлайн',
    failed = 'Нет связи с сервером|Server unavailable|Сервер қолжетімсіз'
  const generation = useRef(0)
  const urgent = useRef(false)
  async function save(p: Partial<State>) {
    if (resetting) return false
    const version = ++generation.current
    let committed: State | undefined
    try {
      await transact<State>(
        'data',
        (previous) => {
          committed = applyChanges(s, p, previous ?? initial)
          return committed
        },
        store,
      )
      if (committed && version === generation.current) {
        if (committed.prefs.enabled !== ref.current.prefs.enabled) urgent.current = true
        ref.current = committed
        change(committed)
        channel?.postMessage('data')
      }
      return true
    } catch {
      toast(
        t(
          'Не удалось сохранить. Проверьте свободное место и объём данных.|Save failed. Check storage and data size.|Сақтау қатесі. Бос орын мен деректер көлемін тексеріңіз.',
        ),
      )
      return false
    }
  }
  function update(f: Feed) {
    if (resetting) return
    const events = f.events.filter((x) => !isAttendance(x))
    const cleaned = events.length === f.events.length ? f : { ...f, events }
    setFeed((prev) =>
      prev.connected === cleaned.connected &&
      prev.last === cleaned.last &&
      prev.error === cleaned.error &&
      prev.events.length === cleaned.events.length &&
      prev.pushActive === cleaned.pushActive &&
      prev.subscribed === cleaned.subscribed
        ? prev
        : cleaned,
    )
    set('feed', cleaned).catch(() => toast('IndexedDB'))
    status(cleaned.error ? 'Ошибка Moodle|Moodle error|Moodle қатесі' : 'Сохранено|Saved|Сақталды')
  }
  async function remote(p: string, b?: unknown) {
    if (paused && p === 'unsubscribe') return
    if (paused) {
      await set('paused', false)
      pause(false)
      update(await syncState(ref.current))
    }
    update(await api(p, b))
  }
  useEffect(() => {
    Promise.all([get<State>('data'), get<Feed>('feed'), get<boolean>('paused')])
      .then(([v, f, b]) => {
        let nextState = v || initial
        if (v) {
          const tasks = v.tasks.filter((x) => x.source === 'personal' || !isAttendance(x))
          if (tasks.length !== v.tasks.length) {
            nextState = { ...v, tasks }
            set('data', nextState).catch(() => {})
          }
        }
        let nextFeed = f || emptyFeed
        if (f) {
          const events = f.events.filter((x) => !isAttendance(x))
          if (events.length !== f.events.length) {
            nextFeed = { ...f, events }
            set('feed', nextFeed).catch(() => {})
          }
        }
        ref.current = nextState
        change(ref.current)
        setFeed(nextFeed)
        pause(!!b)
        loaded(true)
      })
      .catch(() => {
        loaded(true)
        toast(t('Хранилище недоступно|Storage unavailable|Жад қолжетімсіз'))
      })
    if (channel)
      channel.onmessage = async (e) => {
        if (e.data === 'reset') return location.reload()
        const version = generation.current
        const saved = await get<State>('data')
        if (saved && version === generation.current) {
          change(saved)
          ref.current = saved
        }
      }
    let clock: ReturnType<typeof setTimeout>
    const time = () => {
      tick(local())
      clock = setTimeout(time, 60030 - (Date.now() % 60000))
    }
    time()
    return () => {
      clearTimeout(clock)
      if (channel) channel.onmessage = null
    }
  }, [])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = s.theme
    document.documentElement.lang = s.lang
  }, [s.theme, s.lang])
  useEffect(() => {
    if (!msg) return
    const tm = setTimeout(() => toast(''), 3200)
    return () => clearTimeout(tm)
  }, [msg])
  useEffect(() => {
    if (
      !ready ||
      s === initial ||
      (!s.profile &&
        !s.prefs.enabled &&
        !feed.connected &&
        (s.draft || (!s.lessons.length && !s.tasks.length && !cookieReady)))
    )
      return
    let alive = true,
      inflight = false,
      last = 0
    const refresh = () => {
      tick(local())
      if (!navigator.onLine) {
        last = 0
        rememberOffline(true)
        return status(offline)
      }
      const delay = networkDelay()
      if (delay) {
        clearTimeout(reconnect)
        reconnect = setTimeout(refresh, delay)
        return status(offline)
      }
      if (s.prefs.enabled && (!('Notification' in window) || Notification.permission !== 'granted')) {
        void save({ prefs: { ...s.prefs, enabled: false } })
        return
      }
      if (localOnly || paused) return status('На устройстве|On device|Құрылғыда')
      if (inflight || Date.now() - last < 1200) return
      inflight = true
      if (!last) status('Синхронизация|Syncing|Синхрондау')
      syncState(s)
        .then((f) => {
          if (alive && navigator.onLine) {
            if (f.subscribed === false && s.prefs.enabled && ref.current === s) {
              void save({ prefs: { ...s.prefs, enabled: false } })
              toast(
                t(
                  'Подписка истекла. Включите уведомления снова.|Subscription expired. Enable notifications again.|Жазылым аяқталды. Хабарландыруларды қайта қосыңыз.',
                ),
              )
            }
            urgent.current = false
            last = Date.now()
            update(f)
          }
        })
        .catch(() => {
          if (alive) status(navigator.onLine ? failed : offline)
        })
        .finally(() => {
          inflight = false
        })
    }
    const online = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const tm = setTimeout(refresh, urgent.current ? 0 : 180),
      timer = setInterval(online, 900000)
    let reconnect: ReturnType<typeof setTimeout>
    function connected() {
      rememberOffline(false)
      clearTimeout(reconnect)
      reconnect = setTimeout(refresh, 350)
    }
    window.addEventListener('online', connected)
    window.addEventListener('offline', refresh)
    document.addEventListener('visibilitychange', online)
    return () => {
      alive = false
      clearTimeout(tm)
      clearInterval(timer)
      clearTimeout(reconnect)
      window.removeEventListener('online', connected)
      window.removeEventListener('offline', refresh)
      document.removeEventListener('visibilitychange', online)
    }
  }, [s, ready, paused])
  const notice = msg ? (
    <div key={msg} role="status" className="toast">
      {msg}
    </div>
  ) : null
  const dialog = msg ? Array.from(document.querySelectorAll('dialog[open]')).at(-1) : null
  function fmt(d: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
    return new Intl.DateTimeFormat(s.lang === 'kk' ? 'kk-KZ' : s.lang, { ...opts, timeZone: zone })
      .format(new Date(d.slice(0, 10) + 'T06:00Z'))
      .replace(/\.$/, '')
  }
  function remaining(d: string) {
    const n = minutesLeft(d),
      m = Math.abs(n)
    const str =
      m >= 1440
        ? Math.floor(m / 1440) + t(' дн.| d| күн')
        : (m >= 60 ? Math.floor(m / 60) + t(' ч | h | сағ ') : '') +
          (m % 60 ? (m % 60) + t(' мин| min| мин') : '')
    return n < 0 ? '−' + str : n === 0 ? t('Сейчас|Now|Қазір') : str
  }
  return (
    <Context.Provider value={{ s, save, now, t, feed, remote, status: t(sync), toast, fmt, remaining }}>
      {ready ? children : <div className="skeleton" />}
      {dialog ? createPortal(notice, dialog) : notice}
    </Context.Provider>
  )
}
export type Icon = ComponentType<{ size?: number; className?: string }>
export function Row({
  icon: Icon,
  label,
  detail,
  action,
  danger = false,
}: {
  icon?: Icon
  label: string
  detail?: string
  action?: () => void
  danger?: boolean
}) {
  return (
    <button type="button" className={'row ' + (danger ? 'danger' : '')} onClick={action}>
      {Icon && <Icon size={20} />}
      <span>{label}</span>
      {detail && <small>{detail}</small>}
      {action && <ChevronRight size={17} />}
    </button>
  )
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children?: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = dialog.current!
    const opener = document.activeElement
    d.showModal()
    const active = d.querySelector<HTMLElement>('[aria-checked=true]')
    if (active) active.focus({ preventScroll: true })
    const viewport = window.visualViewport
    const fit = () => {
      if (!viewport) return
      d.style.setProperty('--visible', viewport.height + 'px')
      d.style.setProperty(
        '--keyboard',
        Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + 'px',
      )
    }
    fit()
    viewport?.addEventListener('resize', fit)
    viewport?.addEventListener('scroll', fit)
    return () => {
      viewport?.removeEventListener('resize', fit)
      viewport?.removeEventListener('scroll', fit)
      d.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  const dismiss = () => {
    const d = dialog.current
    if (!d || d.classList.contains('leaving')) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return close()
    d.classList.add('leaving')
    const end = () => {
      if (d.open && dialog.current === d) close()
    }
    const animation = d
      .getAnimations()
      .find((a) => a instanceof CSSAnimation && a.animationName === 'lower')
    if (animation) animation.finished.then(end, () => {})
    else end()
  }
  return (
    <dialog
      ref={dialog}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]'))
        if (!buttons.length) return
        e.preventDefault()
        buttons[
          (buttons.indexOf(document.activeElement as HTMLButtonElement) +
            (e.key === 'ArrowDown' ? 1 : -1) +
            buttons.length) %
            buttons.length
        ].focus()
      }}
      aria-label={title}
      onCancel={(e) => {
        e.stopPropagation()
        e.preventDefault()
        dismiss()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) dismiss()
      }}
    >
      <div className="sheet">
        <header>
          <h2>{title}</h2>
          <button type="button" className="circle" onClick={dismiss} aria-label="Close">
            <X size={19} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function SearchBox({
  value,
  set,
  placeholder,
}: {
  value: string
  set: (s: string) => void
  placeholder: string
}) {
  return (
    <label className="search">
      <Search size={18} />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  )
}
export function Empty({
  icon: I,
  label,
  children,
}: {
  icon: Icon
  label: string
  children?: ReactNode
}) {
  return (
    <div className="empty">
      <I size={28} />
      <p>{label}</p>
      {children}
    </div>
  )
}
export function download(name: string, text: string, share = false) {
  const f = new File([text], name, { type: 'application/json' })
  if (share && navigator.canShare?.({ files: [f] })) {
    navigator.share({ files: [f] }).catch((err) => {
      if (err.name !== 'AbortError') download(name, text)
    })
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(f)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
export async function readFile<T>(file: File, schedule: boolean): Promise<T[]> {
  if (file.size > 2000000) throw Error()
  const text = await file.text()
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./parser.ts', import.meta.url), { type: 'module' })
    const stop = () => {
      worker.terminate()
      clearTimeout(timeout)
    }
    const timeout = setTimeout(() => {
      stop()
      reject()
    }, 6000)
    worker.onmessage = (e) => {
      stop()
      if (e.data) resolve(e.data)
      else reject()
    }
    worker.onerror = () => {
      stop()
      reject()
    }
    worker.postMessage({ text, schedule, ext: file.name.split('.').pop()?.toLowerCase() })
  })
}
export const saveLabel = 'Сохранить|Save|Сақтау',
  addLabel = 'Добавить|Add|Қосу',
  delLabel = 'Удалить|Delete|Жою',
  editLabel = 'Изменить|Edit|Өзгерту',
  invalid = 'Проверьте поля|Check the fields|Өрістерді тексеріңіз',
  subjectLabel = 'Предмет|Subject|Пән',
  roomLabel = 'Кабинет|Room|Кабинет',
  todayLabel = 'Сегодня|Today|Бүгін'
