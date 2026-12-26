import { epoch, today, pairs, shift, type State, type Feed } from '../shared/model'
export type Job = { tag: string; at: number; title: string; body: string; path: string }
export function plan(s: State, feed: Feed, now: number, old?: State, previous?: Feed) {
  const jobs: Job[] = [],
    p = s.prefs
  if (!s.profile || !p.enabled) return jobs
  const t = (ru: string, en: string, kk: string) => (s.lang === 'ru' ? ru : s.lang === 'kk' ? kk : en)
  function add(tag: string, at: number, title: string, body: string, path: string) {
    if (at > now - 75000 && at <= now + 172800000) jobs.push({ tag, at, title, body, path })
  }
  if (p.classes)
    for (let i = 0; i < 3; i++) {
      const day = shift(today(now), i)
      for (const l of pairs(s.lessons, day)) {
        const when = epoch(day + 'T' + l.start) - p.minutes * 60000
        const n = p.minutes
        add(
          'c-' + l.id + '-' + when,
          when,
          t('Через ' + n + ' минут пара', 'Class in ' + n + ' min', n + ' минуттан кейін сабақ'),
          [l.subject, l.online ? 'Online' : l.room, l.start].filter(Boolean).join(' · '),
          '/schedule/' + l.id + '/' + day,
        )
      }
    }
  const before = new Map([...(old?.tasks || []), ...(previous?.events || [])].map((x) => [x.id, x]))
  for (const x of new Map([...s.tasks, ...feed.events].map((x) => [x.id, x])).values()) {
    if (s.done.includes(x.id) || !x.remind) continue
    const due = epoch(x.due),
      body = [x.title, x.subject].filter(Boolean).join(' · '),
      path = '/tasks/' + x.id
    if (p.deadlines)
      for (const n of p.offsets) {
        const at = due - n * 60000
        const text = n >= 60 ? n / 60 + t(' ч', ' h', ' сағ') : n + t(' мин', ' min', ' мин')
        add(
          'd-' + x.id + '-' + at,
          at,
          t('До дедлайна ', 'Due in ', 'Мерзімге дейін ') + text,
          body,
          path,
        )
      }
    const prior = before.get(x.id)
    if (due <= now || !old?.prefs.enabled) continue
    if (p.dueChange && prior && prior.due !== x.due)
      add(
        'u-' + x.id + '-' + due,
        now,
        t('Дедлайн изменён', 'Deadline changed', 'Мерзім өзгерді'),
        body,
        path,
      )
    if (p.newTask && !prior && x.source !== 'personal' && (x.source !== 'moodle' || previous?.connected))
      add('n-' + x.id, now, t('Новое событие', 'New event', 'Жаңа оқиға'), body, path)
  }
  if (
    p.scheduleChange &&
    old?.prefs.enabled &&
    JSON.stringify(old.lessons) !== JSON.stringify(s.lessons)
  )
    add(
      's-' + now,
      now,
      t('Расписание изменено', 'Schedule changed', 'Кесте өзгерді'),
      'ioStudy',
      '/schedule',
    )
  return jobs
}
