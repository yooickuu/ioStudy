import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Bell,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  CloudOff,
  Download,
  Globe2,
  Info,
  MonitorSmartphone,
  Moon,
  MoreVertical,
  PlusSquare,
  RefreshCw,
  Settings2,
  Share,
  Smartphone,
  Trash2,
  UserRound,
} from 'lucide-react'
import { initial, local, stateSchema, taskSchema } from '../shared/model'
import { useHub, Sheet, Row, erase, download, localOnly, base } from './core'
import { ProfileForm, languages } from './profile'
import { scheduleLabel } from './schedule'
import { ScheduleOptions } from './ScheduleOptions'
import { Choice } from './Choice'
import { Moodle, Notifications, notify } from './Integrations'
export { Moodle, Notifications }
const profile = 'Профиль|Profile|Профиль',
  install = 'Установить приложение|Install app|Қолданбаны орнату',
  about = 'О приложении|About|Қолданба туралы',
  storage = 'Данные|Data|Деректер',
  unavailable = 'Сервер недоступен|Server unavailable|Сервер қолжетімсіз'
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
function isStandalone() {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  )
}
function InstallSheet({ close, title }: { close: () => void; title: string }) {
  const { t } = useHub()
  const [installed, setInstalled] = useState(() => isStandalone())
  const [deferred, setDeferred] = useState<InstallPromptEvent | null>(null)
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setDeferred(e as InstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setDeferred(null)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])
  return (
    <Sheet title={title} close={close}>
      {installed ? (
        <div className="info">
          <CheckCircle2 />
          <p>{t('Приложение уже установлено.|The app is already installed.|Қолданба орнатылған.')}</p>
        </div>
      ) : (
        <>
          {deferred && (
            <button
              className="primary"
              onClick={async () => {
                await deferred.prompt()
                const { outcome } = await deferred.userChoice
                if (outcome === 'accepted') setInstalled(true)
                setDeferred(null)
              }}
            >
              <Download size={18} />
              {t('Установить|Install|Орнату')}
            </button>
          )}
          <div className="install-card">
            <b>
              <Smartphone size={16} /> iPhone
            </b>
            <p>
              Safari → <Share size={14} />{' '}
              {t('Поделиться|Share|Бөлісу')} → <PlusSquare size={14} />{' '}
              {t(
                'На экран «Домой» → Добавить|Add to Home Screen → Add|Басты экранға қосу → Қосу',
              )}
            </p>
          </div>
          <div className="install-card">
            <b>
              <Smartphone size={16} /> Android
            </b>
            <p>
              Chrome → <MoreVertical size={14} /> →{' '}
              {t(
                'Установить приложение или Добавить на главный экран → Подтвердить|Install app or Add to Home screen → Confirm|Қолданбаны орнату немесе Басты экранға қосу → Растау',
              )}
            </p>
          </div>
        </>
      )}
    </Sheet>
  )
}
export function Settings() {
  const { s, t, save, feed, toast } = useHub(),
    nav = useNavigate(),
    modal = useParams().panel,
    open = (v: string) => () => nav('/settings/' + v),
    close = () => nav('/settings', { replace: true })
  const titles = {
    system: 'Системная|System|Жүйелік',
    light: 'Светлая|Light|Жарық',
    dark: 'Тёмная|Dark|Қараңғы',
  }
  const loc = 'Очистить локальные данные|Clear local data|Жергілікті деректерді өшіру',
    srv = 'Удалить серверные данные|Delete server data|Сервердегі деректерді жою'
  async function clear(server: boolean) {
    if (
      !confirm(
        t(
          server
            ? srv
            : 'Удалить локальные данные? Связь с серверными данными будет потеряна.|Clear local data? You will lose access to server data.|Жергілікті деректерді жою керек пе? Сервердегі деректерге қолжетімділік жоғалады.',
        ),
      )
    )
      return
    try {
      await erase(server, !server)
    } catch {
      toast(t(unavailable))
    }
  }
  return (
    <>
      <header>
        <h1>{t('Настройки|Settings|Баптаулар')}</h1>
        <img className="settingsBrand" src={base + 'iostudy-v2-brand.png'} alt="ioStudy" />
      </header>
      <div className="group">
        <Row
          icon={UserRound}
          label={s.profile?.name || t(profile)}
          detail={s.profile?.group}
          action={open('profile')}
        />
        <Row icon={CalendarDays} label={t(scheduleLabel)} action={open('schedule')} />
      </div>
      <div className="group">
        <Row
          icon={BookOpen}
          label="Moodle"
          detail={
            localOnly
              ? t('Файл .ics|.ics file|.ics файлы')
              : feed.connected
                ? local(feed.last).replace('T', ' ')
                : t('Подключить|Connect|Қосу')
          }
          action={open('moodle')}
        />
        <Row
          icon={Bell}
          label={t(notify)}
          detail={
            localOnly
              ? t('Нет сервера|No server|Сервер жоқ')
              : t(s.prefs.enabled ? 'Вкл.|On|Қосулы' : 'Выкл.|Off|Өшірулі')
          }
          action={open('notifications')}
        />
      </div>
      <div className="group">
        <Choice
          icon={Moon}
          title="Тема|Theme|Тақырып"
          options={titles}
          value={s.theme}
          select={(theme) => save({ theme })}
          preview
        />
        <Choice
          icon={Globe2}
          title="Язык|Language|Тіл"
          options={languages}
          value={s.lang}
          select={(lang) => save({ lang })}
        />
      </div>
      <div className="group">
        <Row icon={MonitorSmartphone} label={t(install)} action={open('install')} />
        <Row icon={Settings2} label={t(storage)} action={open('data')} />
        <Row icon={Info} label={t(about)} detail="1.0.0" action={open('about')} />
      </div>
      {modal === 'profile' && (
        <Sheet title={t(profile)} close={close}>
          <ProfileForm
            done={async (p) => {
              if (p.group !== s.profile?.group && s.lessons.length) {
                if (
                  !confirm(
                    t(
                      'Сменить группу и очистить расписание?|Switch groups and clear classes?|Топты өзгертіп, кестені тазарту керек пе?',
                    ),
                  )
                )
                  return
              }
              if (await save({ profile: p, ...(p.group !== s.profile?.group ? { lessons: [] } : {}) }))
                close()
            }}
          />
        </Sheet>
      )}
      {modal === 'schedule' && <ScheduleOptions close={close} showManage />}
      {modal === 'moodle' && <Moodle close={close} />}
      {modal === 'notifications' && <Notifications close={close} />}
      {modal === 'install' && <InstallSheet title={t(install)} close={close} />}
      {modal === 'about' && (
        <Sheet title="ioStudy · 1.0.0" close={close}>
          <img className="aboutBrand" src={base + 'iostudy-v2-brand.png'} alt="" />
          <p>
            {t(
              'Независимый студенческий проект. Неофициальное приложение.|Independent, unofficial student project.|Тәуелсіз студенттік жоба. Бейресми қосымша.',
            )}
          </p>
          <a className="accent" href="https://github.com/Yuujiso/aitumap">
            AITU Map © 2023 Yuujiso
          </a>{' '}
          · <a href={base + 'aitumap-license.txt'}>MIT</a>
          <p>
            <a className="accent" href={base + 'licenses.txt'}>
              {t('Лицензии|Licenses|Лицензиялар')}
            </a>
          </p>
        </Sheet>
      )}
      {modal === 'data' && (
        <Sheet title={t(storage)} close={close}>
          <div className="group">
            <label className="row">
              {t('Восстановить экспорт данных|Restore exported data|Экспортты қалпына келтіру')}
              <input type="file" accept=".json,application/json" onChange={async e => {
                const file=e.target.files?.[0]; e.target.value=''
                if(!file || file.size>5000000)return
                try {
                  const data=JSON.parse(await file.text())
                  const parsed=stateSchema.parse(data)
                  if(data.feed?.events) {
                    const events=taskSchema.array().max(2000).parse(data.feed.events)
                    parsed.tasks=Array.from(new Map([...parsed.tasks,...events.map(x=>({...x,source:'ics' as const}))].map(x=>[x.id,x])).values())
                    stateSchema.parse(parsed)
                  }
                  if(!confirm(t('Заменить локальные данные из экспорта?|Replace local data from export?|Жергілікті деректерді ауыстыру керек пе?')))return
                  parsed.prefs.enabled=false
                  await save(parsed)
                } catch { alert(t('Некорректный файл экспорта|Invalid export file|Экспорт файлы жарамсыз')) }
              }} />
            </label>
            <Row
              icon={Download}
              label={t('Экспорт данных|Export data|Деректерді экспорттау')}
              action={() => download('aitu.json', JSON.stringify({ ...s, feed }))}
            />
            <Row icon={Trash2} label={t(loc)} danger action={() => clear(false)} />
            {!localOnly && <Row icon={CloudOff} label={t(srv)} danger action={() => clear(true)} />}
            <Row
              icon={RefreshCw}
              label={t('Сброс профиля|Reset profile|Профильді қалпына келтіру')}
              danger
              action={() => {
                if (
                  confirm(
                    t(
                      'Удалить профиль и расписание?|Remove profile and schedule?|Профиль мен кестені жою керек пе?',
                    ),
                  )
                ) {
                  save({ profile: initial.profile, draft: undefined, lessons: [] })
                  nav('/')
                }
              }}
            />
          </div>
        </Sheet>
      )}
    </>
  )
}
