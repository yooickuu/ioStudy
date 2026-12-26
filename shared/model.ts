import { z } from 'zod'
import { findGroupTemplate } from './templates'

// https://astanait.edu.kz/en/bachelor
export const programs = [
  'Software Engineering',
  'Computer Science',
  'Big Data Analysis',
  'Mathematical and Computational Science',
  'Cybersecurity',
  'Smart Security Technologies',
  'Industrial Internet of Things',
  'Electronic Engineering',
  'Smart Technologies',
  'Digital Technologies in Nuclear Power Engineering',
  'IT Management',
  'IT Entrepreneurship',
  'AI Business',
  'Media Technologies',
  'Digital Journalism',
  'Digital Public Administration',
  'Digital Jurisprudence',
]
export const normalize = (s: string) => s.toUpperCase().replace(/\s/g, '').replace(/[–—‑]/g, '-')
export const zone = 'Asia/Almaty'
const dateFmt = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
export const local = (ms = Date.now()) => dateFmt.format(ms).replace(' ', 'T')
export const today = (ms = Date.now()) => local(ms).slice(0, 10)
export function epoch(s: string, tz = zone) {
  const utc = Date.parse(s.slice(0, 16) + ':00Z')
  if (!Number.isFinite(utc)) throw Error('date')
  let wall: string
  if (tz === zone) {
    wall = local(utc)
  } else {
    try {
      wall = new Intl.DateTimeFormat('sv-SE', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
        .format(utc)
        .replace(' ', 'T')
    } catch {
      wall = local(utc)
    }
  }
  return utc * 2 - Date.parse(wall + ':00Z')
}
export const shift = (d: string, n: number) =>
  new Date(Date.parse(d) + 86400000 * n).toISOString().slice(0, 10)
export const weekday = (d: string) => (new Date(d).getUTCDay() + 6) % 7
export const monday = (d: string) => shift(d, -weekday(d))
export const id = () => crypto.randomUUID() as string
const key = z.string().regex(/^[\w-]{1,100}$/)
export const day = z.iso.date().refine((s) => s >= '1970-01-01' && s < '2100-01-01')
const clock = z.iso.time({ precision: -1 })
const short = z.string().trim().max(180),
  title = short.min(1)
export const webLink = z.union([
  z.literal(''),
  z
    .url({ protocol: /^https?$/ })
    .max(2048)
    .refine((value) => {
      try {
        const url = new URL(value)
        return (
          !url.username &&
          !url.password &&
          !/\/calendar\/(?:export_execute|ical_export)\.php/i.test(url.pathname) &&
          !url.searchParams.has('authtoken')
        )
      } catch {
        return false
      }
    }),
])
export const types = ['Лекция', 'Практика', 'Лабораторная', 'Семинар', 'Другое']
export const colors = ['#2369ed', '#7163d7', '#198eaa', '#486182', '#337bd0', '#8c5eb8']
export const lessonSchema = z
  .object({
    id: key,
    subject: title,
    kind: z.enum(types),
    room: short,
    teacher: short,
    online: z.boolean(),
    link: webLink,
    color: z.enum(colors),
    date: day,
    until: day,
    start: clock,
    end: clock,
    skip: z.array(day).max(1000),
  })
  .refine((x) => x.start < x.end && x.date <= x.until)
export type Lesson = z.infer<typeof lessonSchema>
export const taskSchema = z.object({
  id: key,
  title,
  subject: short,
  due: z
    .string()
    .refine(
      (d) =>
        d.length === 16 &&
        day.safeParse(d.slice(0, 10)).success &&
        d[10] === 'T' &&
        clock.safeParse(d.slice(11)).success,
    ),
  note: z.string().max(6000),
  priority: z.number().int().min(0).max(2),
  remind: z.boolean(),
  source: z.enum(['personal', 'ics', 'moodle']),
  kind: short,
  link: webLink,
})
export type Task = z.infer<typeof taskSchema>
export const defaults = {
  enabled: false,
  classes: true,
  minutes: 5,
  deadlines: true,
  offsets: [1440, 180, 60, 15],
  newTask: true,
  dueChange: true,
  scheduleChange: true,
  private: false,
}
const prefs = z.object({
  enabled: z.boolean(),
  classes: z.boolean(),
  minutes: z.union([z.literal(5), z.literal(10), z.literal(15), z.literal(30)]),
  deadlines: z.boolean(),
  offsets: z.array(z.number().refine((n) => defaults.offsets.includes(n))).max(4),
  newTask: z.boolean(),
  dueChange: z.boolean(),
  scheduleChange: z.boolean(),
  private: z.boolean(),
})
export const profileSchema = z.object({
  name: short,
  program: z.enum(programs),
  year: z.number().int().min(1).max(3),
  group: title.max(40).transform(normalize),
})
export type Profile = z.infer<typeof profileSchema>
export const stateSchema = z.object({
  profile: profileSchema.nullable(),
  lessons: z
    .array(lessonSchema)
    .max(1500)
    .refine((list) => new Set(list.map((x) => x.id)).size === list.length),
  tasks: z
    .array(taskSchema)
    .max(2000)
    .refine((list) => new Set(list.map((x) => x.id)).size === list.length),
  done: z.array(key).max(5000),
  prefs,
  theme: z.enum(['system', 'light', 'dark']),
  lang: z.enum(['ru', 'en', 'kk']),
})
export type State = z.infer<typeof stateSchema> & { draft?: Profile }
export const initial: State = {
  profile: null,
  lessons: [],
  tasks: [],
  done: [],
  lang: 'ru',
  theme: 'system',
  prefs: { ...defaults, minutes: 5 },
}
export function template(group: string, from: string, until = '2099-12-31'): Lesson[] {
  const entry = findGroupTemplate(group)
  if (
    !entry ||
    !day.safeParse(from).success ||
    !day.safeParse(until).success ||
    until < from
  )
    return []
  const subjects = [...new Set(entry.classes.map((x) => x.subject))]
  return entry.classes
    .map((x) => ({
      ...x,
      id: id(),
      link: '',
      skip: [],
      date: shift(from, (x.day - weekday(from) + 7) % 7),
      until,
      color: colors[subjects.indexOf(x.subject) % colors.length],
    }))
    .filter((x) => x.date <= until)
    .map((x) => lessonSchema.parse(x))
}
export function occurs(l: Lesson, date: string) {
  return date >= l.date && date <= l.until && weekday(date) === weekday(l.date) && !l.skip.includes(date)
}
export type Pair = Lesson & { on: string }
export function pairs(ls: Lesson[], on: string): Pair[] {
  return ls
    .filter((l) => occurs(l, on))
    .map((l) => ({ ...l, on }))
    .sort((a, b) => a.start.localeCompare(b.start))
}
export function nextPair(ls: Lesson[], now = Date.now()) {
  const d = today(now),
    time = local(now).slice(11)
  const result: Pair[] = []
  for (const l of ls) {
    let on = d < l.date ? l.date : shift(d, (weekday(l.date) - weekday(d) + 7) % 7)
    if (on === d && l.end <= time) on = shift(on, 7)
    while (on <= l.until && l.skip.includes(on)) on = shift(on, 7)
    if (on <= l.until) result.push({ ...l, on })
  }
  return result.sort((a, b) => (a.on + a.start).localeCompare(b.on + b.start))[0] as Pair | undefined
}
export function conflict(a: Lesson, b: Lesson) {
  if (a.end <= b.start || a.start >= b.end || weekday(a.date) !== weekday(b.date)) return false
  for (let d = a.date > b.date ? a.date : b.date; d <= a.until && d <= b.until; d = shift(d, 7))
    if (!a.skip.includes(d) && !b.skip.includes(d)) return true
  return false
}
export function remove(ls: Lesson[], item: Pair, one: boolean) {
  return one && item.date !== item.until
    ? ls.map((l) => (l.id === item.id ? { ...l, skip: [...l.skip, item.on] } : l))
    : ls.filter((l) => l.id !== item.id)
}
export function mergeLessons(ls: Lesson[], incoming: Lesson[]) {
  const all = [...ls]
  let rejected = 0
  for (const l of incoming) {
    if (all.some((x) => conflict(l, x)) || all.length >= 1500) rejected++
    else all.push({ ...l, id: id() })
  }
  return { all, rejected }
}
export function exportSchedule(ls: Lesson[]) {
  return JSON.stringify({ version: 1, lessons: ls.map((l) => lessonSchema.parse(l)) }, null, 2)
}
export const minutesLeft = (due: string, now = Date.now()) => Math.ceil((epoch(due) - now) / 60000)
export const normalizeRoom = (s: string) =>
  normalize(s)
    .replace(/\(.*?\)/g, '')
    .replace(/[С]/g, 'C')
    .replace(/К/g, 'K')
    .replace(/[^A-Z0-9]/g, '')
export type Feed = {
  pushActive?: boolean
  subscribed?: boolean
  connected: boolean
  last: number
  error: boolean
  events: Task[]
}
export const emptyFeed: Feed = { connected: false, last: 0, error: false, events: [] }
