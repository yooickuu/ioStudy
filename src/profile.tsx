import { Choice } from './Choice'
import { DateField } from './Fields'
import { useState } from 'react'
import {
  ArrowRight,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  Globe2,
  UsersRound,
  UserRound,
  GraduationCap,
  CalendarDays,
  FileUp,
  Plus,
  Bell,
  School,
} from 'lucide-react'
import { programs, normalize, profileSchema, template, today, monday, type Profile } from '../shared/model'
import {
  canonicalGroup,
  filterGroupTemplates,
  findGroupTemplate,
} from '../shared/templates'
import { useHub, Sheet, Row, SearchBox, saveLabel, invalid, base } from './core'
import { Import, Editor } from './schedule'
import { Moodle, Notifications } from './settings'
export const languages = { ru: 'Русский', en: 'English', kk: 'Қазақша' }
export function Brand() {
  return (
    <div className="brand">
      <img src={base + 'iostudy-v2-brand.png'} alt="" />
      ioStudy
    </div>
  )
}
export function Language() {
  const { s, save } = useHub()
  return (
    <Choice
      title="Язык|Language|Тіл"
      options={languages}
      value={s.lang}
      select={(lang) => save({ lang })}
      compact={
        <>
          <Globe2 size={16} />
          {s.lang.toUpperCase()}
          <ChevronDown size={13} />
        </>
      }
    />
  )
}
export function ProfileForm({
  done,
  first = false,
  draft,
}: {
  draft?: Profile | null
  done: (p: Profile) => void
  first?: boolean
}) {
  const { s, t, toast } = useHub(),
    [p, set] = useState(draft || s.profile || { name: '', program: '', year: 1, group: '' }),
    [search, query] = useState<string | null>(null),
    [groupOpen, setGroupOpen] = useState(false)
  const program = t('Образовательная программа|Degree program|Білім беру бағдарламасы')
  const matchedTemplate = p.group.trim() ? findGroupTemplate(p.group) : undefined
  const groupMatches = filterGroupTemplates(p.group)
  const countLabel = (n: number) =>
    `${n} ${t('пар|classes|сабақ')}`
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const r = profileSchema.safeParse({
            ...p,
            group: canonicalGroup(p.group) || normalize(p.group),
          })
          if (!r.success)
            return r.error.issues.some((x) => x.path.includes('program')) ? query('') : toast(t(invalid))
          done(r.data)
        }}
      >
        <label>
          {t('Имя|Name|Аты')} <small>· {t('необязательно|optional|міндетті емес')}</small>
          <span className="field">
            <UserRound />
            <input
              placeholder={t('Ваше имя|Your name|Атыңыз')}
              maxLength={80}
              autoComplete="given-name"
              value={p.name}
              onChange={(e) => set({ ...p, name: e.target.value })}
            />
          </span>
        </label>
        <div>
          <label>{program}</label>
          <button type="button" className="field" onClick={() => query('')}>
            <BookOpen />
            <span className={p.program ? '' : 'muted'}>
              {p.program || t('Выберите программу|Select a program|Бағдарламаны таңдаңыз')}
            </span>
            <ChevronDown />
          </button>
        </div>
        <div className="cols">
          <label>
            {t('Курс|Year|Курс')}
            <span className="field">
              <GraduationCap />
              <select value={p.year} onChange={(e) => set({ ...p, year: +e.target.value })}>
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {s.lang === 'en' ? 'Year ' + n : n + t(' курс||-курс')}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </span>
          </label>
          <label className="group-picker">
            {t('Группа|Group|Топ')}
            <span className="field">
              <UsersRound />
              <input
                required
                maxLength={40}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="SE-2628"
                role="combobox"
                aria-expanded={groupOpen && groupMatches.length > 0}
                aria-autocomplete="list"
                aria-controls="group-suggestions"
                value={p.group}
                onFocus={() => setGroupOpen(true)}
                onBlur={() => {
                  const next = canonicalGroup(p.group) || normalize(p.group)
                  if (next !== p.group) set({ ...p, group: next })
                  setTimeout(() => setGroupOpen(false), 120)
                }}
                onChange={(e) => {
                  set({ ...p, group: e.target.value })
                  setGroupOpen(true)
                }}
              />
            </span>
            {groupOpen && groupMatches.length > 0 && (
              <div id="group-suggestions" role="listbox" className="group-suggestions">
                {groupMatches.map((item) => {
                  const active = matchedTemplate?.group === item.group
                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      key={item.group}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        set({ ...p, group: item.group })
                        setGroupOpen(false)
                      }}
                    >
                      <b>{item.group}</b>
                      <small>{countLabel(item.classes.length)}</small>
                    </button>
                  )
                })}
              </div>
            )}
          </label>
        </div>
        {p.group.trim() && (
          <p className={matchedTemplate ? 'group-hint found' : 'group-hint'} role="status">
            {matchedTemplate
              ? `${matchedTemplate.group} · ${countLabel(matchedTemplate.classes.length)} (${t('шаблон готов|template ready|үлгі дайын')})`
              : t(
                  'Шаблона пока нет — расписание можно добавить вручную или импортировать|No template yet — add or import schedule later|Әзірге үлгі жоқ — кестені кейін қосуға болады',
                )}
          </p>
        )}
        <button className="primary">
          {first ? (
            <>
              {t('Продолжить|Continue|Жалғастыру')}
              <ArrowRight size={19} />
            </>
          ) : (
            t(saveLabel)
          )}
        </button>
      </form>
      {search !== null && (
        <Sheet title={program} close={() => query(null)}>
          <SearchBox value={search} set={query} placeholder={t('Поиск|Search|Іздеу')} />
          <div className="group">
            {!programs.some((v) => v.toLowerCase().includes(search.toLowerCase().trim())) && (
              <p className="row">{t('Нет совпадений|No matches|Нәтиже жоқ')}</p>
            )}
            {programs
              .filter((v) => v.toLowerCase().includes(search.toLowerCase().trim()))
              .map((v) => (
                <Row
                  key={v}
                  label={v}
                  icon={p.program === v ? Check : undefined}
                  action={() => {
                    set({ ...p, program: v })
                    query(null)
                  }}
                />
              ))}
          </div>
        </Sheet>
      )}
    </>
  )
}
export function Template({ group, done }: { group: string; done: () => void }) {
  const { s, save, t, toast } = useHub()
  const entry = findGroupTemplate(group)
  const [from, start] = useState(today()),
    [end, until] = useState('')
  if (!entry) return null
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        const lessons = template(group, from, end || '2099-12-31')
        if (!lessons.length) return toast(t(invalid))
        if (
          s.lessons.length &&
          !confirm(t('Заменить текущее расписание?|Replace your schedule?|Кестені ауыстыру керек пе?'))
        )
          return
        if (await save({ lessons })) done()
      }}
    >
      <div className="info">
        <CalendarDays />
        <div>
          <b>
            {entry.group} · {entry.program}
          </b>
          <p>
            {entry.year} {t('курс|year|курс')} · {entry.classes.length}{' '}
            {t('пары в неделю|classes per week|сабақ аптасына')}
          </p>
        </div>
      </div>
      <p>
        {t(
          'Без физкультуры и языков. Укажите период действия или оставьте конец пустым.|PE and languages excluded. Set dates or leave end empty.|Дене шынықтыру мен тілдер кірмейді. Мерзімді көрсетіңіз немесе соңын бос қалдырыңыз.',
        )}
      </p>
      <div className="cols">
        <label>
          {t('Начало|From|Басы')}
          <DateField
            label={t('Начало|From|Басы')}
            required
            min="1970-01-01"
            max="2099-12-31"
            value={from}
            onChange={start}
          />
        </label>
        <label>
          {t('Конец|Until|Соңы')}
          <DateField
            label={t('Конец|Until|Соңы')}
            min={from}
            max="2099-12-31"
            value={end}
            onChange={until}
          />
        </label>
      </div>
      <button className="primary">
        {t('Сохранить период|Save dates|Мерзімді сақтау')}
      </button>
    </form>
  )
}
export function Welcome() {
  const { s, save, t } = useHub()
  const [step, go] = useState(0),
    [profile, choose] = useState<Profile | null>(s.draft ?? null),
    [modal, open] = useState(''),
    [autoLoaded, setAutoLoaded] = useState<{ group: string; count: number } | null>(null)
  function finish() {
    save({ profile, draft: undefined })
  }
  const next = () => {
      open('')
      go(2)
    },
    close = () => open('')
  return (
    <div className="welcome">
      <main className="welcomeBox">
        <aside>
          <Brand />
          <Language />
          <div className="art" />
        </aside>
        <section key={step}>
          <div className="steps">
            {step > 0 && (
              <button onClick={() => go(step - 1)}>
                <ArrowLeft size={20} />
              </button>
            )}
            {[0, 1, 2].map((i) => (
              <i key={i} className={i === step ? 'active' : ''} />
            ))}
          </div>
          <h1>
            {t(
              [
                'Ваш профиль|Your profile|Профиліңіз',
                'Расписание|Schedule|Сабақ кестесі',
                'Подключения|Connections|Байланыстар',
              ][step],
            )}
          </h1>
          {step === 0 ? (
            <ProfileForm
              first
              draft={profile}
              done={async (p) => {
                const matched = findGroupTemplate(p.group)
                const shouldLoad = !!matched && s.lessons.length === 0
                const lessons = shouldLoad ? template(p.group, monday(today())) : undefined
                if (!(await save({ draft: p, ...(lessons?.length ? { lessons } : {}) })))
                  return
                choose(p)
                if (lessons?.length && matched) {
                  setAutoLoaded({ group: matched.group, count: lessons.length })
                  go(2)
                } else {
                  setAutoLoaded(null)
                  go(1)
                }
              }}
            />
          ) : step === 1 ? (
            <>
              {
                <div className="group">
                  <Row
                    icon={Plus}
                    label={t('Создать занятие|Create class|Сабақ қосу')}
                    action={() => open('new')}
                  />
                  <Row
                    icon={FileUp}
                    label={t('Импорт расписания|Import schedule|Кестені импорттау')}
                    detail="JSON, CSV, ICS"
                    action={() => open('import')}
                  />
                </div>
              }
              <button className="text" onClick={next}>
                {t('Пропустить|Skip|Өткізу')}
              </button>
            </>
          ) : (
            <>
              {autoLoaded && (
                <div className="info">
                  <CalendarDays />
                  <div>
                    <b>
                      {autoLoaded.group} · {autoLoaded.count}{' '}
                      {t('пар загружено|classes loaded|сабақ жүктелді')}
                    </b>
                    <p>
                      {t(
                        'Период можно изменить в Настройках → Расписание.|Dates can be changed in Settings → Schedule.|Мерзімді Баптаулар → Кесте бөлімінде өзгертуге болады.',
                      )}
                    </p>
                  </div>
                </div>
              )}
              <div className="group">
                <Row
                  icon={School}
                  label="Moodle"
                  detail={s.tasks.length ? String(s.tasks.length) : undefined}
                  action={() => open('moodle')}
                />
                <Row
                  icon={Bell}
                  label={t('Уведомления|Notifications|Хабарландырулар')}
                  detail={s.prefs.enabled ? t('Вкл.|On|Қосулы') : undefined}
                  action={() => open('push')}
                />
              </div>
              <button className="primary" onClick={finish}>
                {t('Начать|Get started|Бастау')}
                <ArrowRight size={19} />
              </button>
            </>
          )}
        </section>
        <footer>
          {t('Независимый студенческий проект|Independent student project|Тәуелсіз студенттік жоба')}
        </footer>
      </main>
      {modal === 'new' && <Editor date={today()} close={close} done={next} />}
      {modal === 'import' && <Import close={close} done={next} />}
      {modal === 'moodle' && <Moodle close={close} />}
      {modal === 'push' && <Notifications close={close} />}
    </div>
  )
}
