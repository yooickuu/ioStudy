import { useEffect, useState } from 'react'
import { ArrowUpRight, FileUp, CalendarCheck, RefreshCw } from 'lucide-react'
import { defaults, local, type Task } from '../shared/model'
import { pastedCalendar } from '../shared/moodle'
import { api, localOnly, readFile, Sheet, useHub } from './core'

export const notify = 'Уведомления|Notifications|Хабарландырулар'
const unavailable =
  'Сервер временно недоступен|Server temporarily unavailable|Сервер уақытша қолжетімсіз'
const messages: Record<string, string> = {
  owner: 'Для серверных функций введите ключ владельца в настройках.|Enter the owner key in settings to enable server features.|Сервер үшін баптауларда иесінің кілтін енгізіңіз.',
  url: 'Неверная ссылка. Скопируйте адрес из экспорта календаря Moodle.|Copy a valid calendar export URL from Moodle.|Moodle күнтізбесін экспорттау сілтемесін көшіріңіз.',
  login:
    'Moodle вернул страницу входа. Получите новую ссылку.|Moodle returned a login page. Get a new link.|Moodle кіру бетін қайтарды. Жаңа сілтеме алыңыз.',
  access:
    'Moodle отклонил ссылку. Создайте новую.|Moodle denied access. Generate a new link.|Moodle кіруге рұқсат бермеді. Жаңа сілтеме алыңыз.',
  format:
    'Moodle вернул некорректный календарь.|Moodle returned an invalid calendar.|Moodle күнтізбесі жарамсыз.',
  timeout:
    'Moodle не ответил вовремя. Повторите позже.|Moodle timed out. Try again later.|Moodle жауап бермеді. Кейін қайталаңыз.',
  upstream: 'Moodle временно недоступен.|Moodle is temporarily unavailable.|Moodle уақытша қолжетімсіз.',
  size: 'Сократите период экспорта календаря.|Choose a shorter export period.|Экспорт мерзімін қысқартыңыз.',
  offline: 'Нет сети. Проверьте подключение.|Check your connection.|Интернет байланысын тексеріңіз.',
  busy: 'Обновление уже идёт.|Sync in progress.|Жаңартылуда.',
  '403':
    'Сервер не разрешил доступ с этого сайта.|This site has no API access.|Сайтқа сервер рұқсаты жоқ.',
  '401':
    'Сессия истекла. Повторите подключение.|Session expired. Reconnect.|Сессия аяқталды. Қайта қосылыңыз.',
  '429':
    'Слишком много запросов. Повторите через минуту.|Try again in a minute.|Бір минуттан кейін қайталаңыз.',
}
export function Moodle({ close }: { close: () => void }) {
  const { s, save, feed, t, remote, toast } = useHub(),
    [url, set] = useState(''),
    [busy, load] = useState(false),
    [error, report] = useState('')
  async function call(path: string) {
    if (busy) return
    if (localOnly) { report(unavailable); return }
    load(true)
    report('')
    try {
      let body
      if (path === 'connect') {
        try {
          body = { url: pastedCalendar(url) }
        } catch {
          report(messages.url)
          return
        }
      }
      await remote('moodle/' + path, body)
      set('')
    } catch (err) {
      const key = err instanceof Error ? (err.name === 'TimeoutError' ? 'timeout' : err.message) : ''
      report(messages[key] || unavailable)
    } finally {
      load(false)
    }
  }
  return (
    <Sheet title="Moodle" close={close}>
      {localOnly ? (
        <div className="info">
          <FileUp size={22} />
          <p>
            {t(
              'Автосинхронизация пока недоступна. Импортируйте файл календаря.|Automatic sync is unavailable. Import a calendar file.|Автоматты синхрондау қолжетімсіз. Күнтізбе файлын жүктеңіз.',
            )}
          </p>
        </div>
      ) : feed.connected ? (
        <>
          <div className="info">
            <CalendarCheck />
            <div>
              <b>
                {t(
                  feed.error
                    ? 'Ошибка обновления|Sync failed|Жаңарту қатесі'
                    : feed.events.length
                      ? 'Календарь подключён|Calendar connected|Күнтізбе қосылды'
                      : 'Календарь подключён, событий нет|Connected, no events|Күнтізбе қосылды, оқиға жоқ',
                )}
              </b>
              <p>
                {t('События|Events|Оқиғалар')} · {feed.events.length}
              </p>
              {feed.last > 0 && (
                <p>
                  {t(
                    feed.error
                      ? 'Последняя синхронизация|Last sync|Соңғы синхрондау'
                      : 'Обновлено|Updated|Жаңартылды',
                  )}{' '}
                  · {local(feed.last).replace('T', ' ')}
                </p>
              )}
            </div>
          </div>
          <button className="primary" disabled={busy} onClick={() => call('refresh')}>
            <RefreshCw size={17} />
            {busy ? '…' : t('Обновить|Refresh|Жаңарту')}
          </button>
          <button
            className="text danger"
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  t(
                    'Отключить календарь Moodle?|Disconnect Moodle?|Moodle күнтізбесін ажырату керек пе?',
                  ),
                )
              )
                call('disconnect')
            }}
          >
            {t('Отключить|Disconnect|Ажырату')}
          </button>
        </>
      ) : null}
      {(!feed.connected || localOnly) && (
        <>
          <a
            className="inline accent"
            href="https://lms.astanait.edu.kz/calendar/view.php"
            target="_blank"
            rel="noreferrer"
          >
            {t('Открыть календарь Moodle|Open Moodle calendar|Moodle күнтізбесін ашу')}
            <ArrowUpRight size={18} />
          </a>
          <p>
            {t(
              'В разделе Export calendar выберите события и период.|Under Export calendar, choose events and a date range.|Export calendar бөлімінде оқиғалар мен мерзімді таңдаңыз.',
            )}{' '}
            {t('Нажмите Get calendar URL и скопируйте ссылку.|Choose Get calendar URL and copy the link.|Get calendar URL басып, сілтемені көшіріңіз.')}
          </p>
          {(
            <form
              onSubmit={(e) => {
                e.preventDefault()
                call('connect')
              }}
            >
              <label>
                {t('Личная ссылка календаря|Private calendar link|Күнтізбенің жеке сілтемесі')}
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="none"
                  placeholder="https://lms.astanait.edu.kz/…"
                  required
                  value={url}
                  onChange={(e) => {
                    set(e.target.value)
                    report('')
                  }}
                />
              </label>
              <button className="primary" disabled={!url.trim() || busy}>
                {t(busy ? 'Проверяем…|Checking…|Тексерілуде…' : 'Подключить|Connect|Қосу')}
              </button>
            </form>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="danger">
          {t(error)}
        </p>
      )}
      <label className="text">
        <FileUp size={18} />
        {t('Импорт файла .ics|Import .ics file|.ics файлын импорттау')}
        <input
          hidden
          disabled={busy}
          type="file"
          accept=".ics,text/calendar"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            e.target.value = ''
            load(true)
            report('')
            try {
              const items = await readFile<Task>(file, false)
              if (!items.length) {
                report('В календаре нет событий|No events in this calendar|Күнтізбеде оқиғалар жоқ')
                return
              }
              const tasks = Array.from(new Map([...s.tasks, ...items].map((a) => [a.id, a])).values())
              if (!(await save({ tasks }))) return
              close()
              toast(t('События|Events|Оқиғалар') + ' · ' + items.length)
            } catch {
              report('Проверьте формат файла .ics|Check the .ics file|.ics файлын тексеріңіз')
            } finally {
              load(false)
            }
          }}
        />
      </label>
      <p>
        {t(
          'В календаре видны только выбранные события. Выполнение отмечайте вручную.|Only exported events appear. Mark completion manually.|Тек таңдалған оқиғалар көрсетіледі. Орындалуын қолмен белгілеңіз.',
        )}
      </p>
    </Sheet>
  )
}

const ios =
  /iP(ad|hone|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const needsInstall =
  ios &&
  !matchMedia('(display-mode: standalone)').matches &&
  !(navigator as Navigator & { standalone?: boolean }).standalone
const blocked =
  'Уведомления заблокированы в настройках устройства.|Notifications are blocked in device settings.|Құрылғы баптауларында хабарландырулар бұғатталған.'
export function Notifications({ close }: { close: () => void }) {
  const { s, t, feed, save, remote, status } = useHub(),
    p = s.prefs
  const [busy, load] = useState(false),
    [error, report] = useState(''),
    [intent, show] = useState<boolean | null>(null)
  const [permission, permissionChanged] = useState(() => globalThis.Notification?.permission)
  useEffect(() => {
    const refresh = () => permissionChanged(globalThis.Notification?.permission)
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])
  const patch = (v: Partial<typeof p>) => save({ prefs: { ...p, ...v } })
  async function master(on: boolean) {
    if (busy) return
    load(true)
    report('')
    show(on)
    try {
      if (!on) {
        await patch({ enabled: false })
        return
      }
      if (
        !('PushManager' in window) ||
        !('Notification' in window) ||
        !navigator.serviceWorker?.controller
      ) {
        report(
          'Уведомления недоступны в этом браузере.|Push is unavailable in this browser.|Браузер хабарландыруларды қолдамайды.',
        )
        return
      }
      const decision =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission
      permissionChanged(decision)
      if (decision !== 'granted') {
        report(
          decision === 'denied'
            ? blocked
            : 'Разрешение не получено|Permission not granted|Рұқсат берілмеді',
        )
        return
      }
      const manager = (await navigator.serviceWorker.ready).pushManager
      const { key } = await api('key')
      let sub = await manager.getSubscription()
      if (
        sub?.options.applicationServerKey &&
        btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey)))
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=/g, '') !== key
      ) {
        await sub.unsubscribe()
        sub = null
      }
      sub ??= await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      await remote('subscribe', sub.toJSON())
      await patch({ enabled: true })
    } catch {
      report(
        navigator.onLine
          ? 'Не удалось оформить подписку. Проверьте доступ к серверу.|Subscription failed. Check server access.|Жазылу қатесі. Серверді тексеріңіз.'
          : messages.offline,
      )
    } finally {
      show(null)
      load(false)
    }
  }
  const pending = feed.pushActive !== undefined && feed.pushActive !== p.enabled
  const hint = localOnly
    ? 'Для push нужен сервер. В этой версии доступны настройки напоминаний.|Push requires a server. Reminder preferences are saved locally.|Push үшін сервер қажет. Еске салу баптаулары құрылғыда сақталады.'
    : needsInstall
      ? 'Откройте ioStudy с экрана «Домой» (iOS 16.4+).|Open ioStudy from the Home Screen (iOS 16.4+).|ioStudy қолданбасын басты экраннан ашыңыз (iOS 16.4+).'
      : error ||
        (permission === 'denied'
          ? blocked
          : !navigator.onLine
            ? 'Нет сети. Изменения применятся на сервере после подключения.|Offline. Changes will sync on reconnect.|Өзгерістер желіге қосылғанда жіберіледі.'
            : pending
              ? p.enabled
                ? 'Ожидается подтверждение сервера|Waiting for server|Сервер жауабын күтеміз'
                : 'Отключение ещё не подтверждено сервером|Server has not confirmed disabling notifications|Сервер өшіруді әлі растамады'
              : status === t('Нет связи с сервером|Server unavailable|Сервер қолжетімсіз')
                ? unavailable
                : '')
  const toggle = (
    k: 'classes' | 'deadlines' | 'newTask' | 'dueChange' | 'scheduleChange' | 'private',
    label: string,
  ) => (
    <label className="toggle">
      {t(label)}
      <input
        type="checkbox"
        role="switch"
        disabled={busy}
        checked={p[k]}
        onChange={() => patch({ [k]: !p[k] })}
      />
    </label>
  )
  const duration = (n: number) => (n >= 60 ? n / 60 + t(' ч| h| сағ') : n + t(' мин| min| мин'))
  return (
    <Sheet title={t(notify)} close={close}>
      <div className="group">
        <label className="toggle">
          {t('Все уведомления|All notifications|Барлық хабарландыру')}
          <input
            type="checkbox"
            role="switch"
            checked={localOnly ? false : (intent ?? p.enabled)}
            disabled={busy || localOnly || (!p.enabled && (needsInstall || permission === 'denied'))}
            onChange={(e) => master(e.target.checked)}
          />
        </label>
      </div>
      {hint && (
        <p role="status" className={error ? 'danger' : ''}>
          {t(hint)}
        </p>
      )}
      <div className="group">
        {toggle('classes', 'Занятия|Classes|Сабақтар')}
        {p.classes && (
          <div className="chips timers">
            {([5, 10, 15, 30] as const).map((minutes) => (
              <button
                key={minutes}
                disabled={busy}
                className={p.minutes === minutes ? 'active' : ''}
                aria-pressed={p.minutes === minutes}
                onClick={() => patch({ minutes })}
              >
                {duration(minutes)}
              </button>
            ))}
          </div>
        )}
        {toggle('deadlines', 'Дедлайны|Deadlines|Мерзімдер')}
        {p.deadlines && (
          <div className="chips timers">
            {defaults.offsets.map((n) => (
              <button
                key={n}
                disabled={busy}
                className={p.offsets.includes(n) ? 'active' : ''}
                aria-pressed={p.offsets.includes(n)}
                onClick={() =>
                  patch({
                    offsets: p.offsets.includes(n)
                      ? p.offsets.filter((x) => x !== n)
                      : [...p.offsets, n],
                  })
                }
              >
                {duration(n)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="group">
        {toggle('newTask', 'Новые дедлайны|New deadlines|Жаңа мерзімдер')}
        {toggle('dueChange', 'Изменения дедлайнов|Deadline changes|Мерзім өзгерістері')}
        {toggle('scheduleChange', 'Изменения расписания|Schedule changes|Кесте өзгерістері')}
        {toggle('private', 'Скрыть подробности|Hide details|Мәліметтерді жасыру')}
      </div>
      {!localOnly && feed.subscribed && (
        <button
          className="text danger"
          disabled={busy}
          onClick={async () => {
            load(true)
            try {
              await remote('unsubscribe')
              await patch({ enabled: false })
              await (await navigator.serviceWorker.getRegistration())?.pushManager
                .getSubscription()
                .then((x) => x?.unsubscribe())
              close()
            } catch {
              report(unavailable)
            } finally {
              load(false)
            }
          }}
        >
          {t('Удалить подписку|Remove subscription|Жазылымды жою')}
        </button>
      )}
    </Sheet>
  )
}
