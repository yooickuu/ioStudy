import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Bell,
  BookOpen,
  CalendarDays,
  CloudOff,
  Download,
  FileUp,
  Globe2,
  Info,
  MonitorSmartphone,
  Moon,
  RefreshCw,
  Settings2,
  Share,
  Trash2,
  UserRound,
} from 'lucide-react'
import { exportSchedule, initial, local, stateSchema, taskSchema } from '../shared/model'
import { findGroupTemplate } from '../shared/templates'
import { useHub, Sheet, Row, erase, download, localOnly, base } from './core'
import { ProfileForm, Template, languages } from './profile'
import { Import, scheduleLabel, importLabel } from './schedule'
import { Choice } from './Choice'
import { Moodle, Notifications, notify } from './Integrations'
export { Moodle, Notifications }
const profile = 'Профиль|Profile|Профиль',
  install = 'Установить приложение|Install app|Қолданбаны орнату',
  about = 'О приложении|About|Қолданба туралы',
  storage = 'Данные|Data|Деректер',
  unavailable = 'Сервер недоступен|Server unavailable|Сервер қолжетімсіз'
export function Settings() {
  const { s, t, save, feed, toast } = useHub(),
    nav = useNavigate(),
    modal = useParams().panel,
    open = (v: string) => () => nav('/settings/' + v),
    close = () => nav('/settings', { replace: true })
  const [panel, set] = useState('')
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
      {modal === 'schedule' &&
        (!panel ? (
          <Sheet title={t(scheduleLabel)} close={close}>
            <div className="group">
              <Row
                icon={CalendarDays}
                label={t('Управление|Manage|Басқару')}
                action={() => nav('/schedule')}
              />
              <Row icon={FileUp} label={t(importLabel)} action={() => set('import')} />
              {[false, true].map((share) => (
                <Row
                  key={String(share)}
                  icon={share ? Share : Download}
                  label={t(
                    share
                      ? 'Поделиться расписанием|Share schedule|Кестемен бөлісу'
                      : 'Экспорт JSON|Export JSON|JSON экспорттау',
                  )}
                  action={() => download('schedule.json', exportSchedule(s.lessons), share)}
                />
              ))}
              {s.profile && findGroupTemplate(s.profile.group) && (
                <Row
                  icon={RefreshCw}
                  label={
                    t('Шаблон|Template|Үлгі') + ' ' + findGroupTemplate(s.profile.group)!.group
                  }
                  action={() => set('seed')}
                />
              )}
            </div>
          </Sheet>
        ) : panel === 'seed' ? (
          <Sheet title={findGroupTemplate(s.profile!.group)?.group || s.profile!.group} close={() => set('')}>
            <Template
              group={s.profile!.group}
              done={() => {
                set('')
                close()
              }}
            />
          </Sheet>
        ) : (
          <Import close={() => set('')} />
        ))}
      {modal === 'moodle' && <Moodle close={close} />}
      {modal === 'notifications' && <Notifications close={close} />}
      {modal === 'install' && (
        <Sheet title={t(install)} close={close}>
          <p>
            iPhone · Safari →{' '}
            {t(
              'Поделиться → На экран «Домой» → Открывать как веб-приложение|Share → Add to Home Screen → Open as Web App|Бөлісу → Басты экранға қосу → Веб-қолданба ретінде ашу',
            )}
          </p>
          <p>Chrome → ⋮ → {t(install)}</p>
        </Sheet>
      )}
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
            {location.hostname.endsWith('.workers.dev') && <Row icon={CloudOff} label={t('Доступ владельца|Owner access|Иесінің рұқсаты')} action={() => {
              const key = prompt(t('Введите ключ владельца|Enter owner key|Иесінің кілтін енгізіңіз'))
              if (key?.trim()) { localStorage.setItem('iostudy:owner', key.trim()); location.reload() }
            }} />}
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
