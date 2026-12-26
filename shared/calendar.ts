import ICAL from 'ical.js'
import Papa from 'papaparse'
import { isAttendance } from './moodle'
import {
  colors,
  epoch,
  id,
  lessonSchema,
  local,
  shift,
  taskSchema,
  types,
  zone,
  type Task,
  type Lesson,
} from './model'
const clean = (v: unknown) =>
  String(v ?? '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .trim()
function stamp(t: ICAL.Time, tz: string) {
  const s = t.toString()
  if (t.isDate) return s + 'T00:00'
  if (s.endsWith('Z')) return local(Date.parse(s))
  if (t.zone.tzid !== 'floating') return local(t.toUnixTime() * 1000)
  return local(epoch(s, tz))
}
function linkOf(e: ICAL.Event) {
  const raw = String(e.component.getFirstPropertyValue('url') || '') + ' ' + e.description
  const found = raw.match(/https:\/\/lms\.astanait\.edu\.kz\/(?:mod|course)\/[\w/-]+\.php\?id=\d+/i)
  return found?.[0] || ''
}
async function uid(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('')
}
export async function calendar(text: string, source: 'ics' | 'moodle' | 'schedule') {
  if (
    text.length > 2000000 ||
    !/^BEGIN:VCALENDAR/i.test(text.trim()) ||
    !/END:VCALENDAR$/i.test(text.trim())
  )
    throw Error('ICS')
  const cal = new ICAL.Component(ICAL.parse(text.trim()))
  // A feed can contain a new revision before an older copy of the same UID.
  const latest = new Map<string, ICAL.Component>()
  for (const component of cal.getAllSubcomponents('vevent')) {
    const id = component.getFirstPropertyValue('uid')
    if (!id) throw Error('UID')
    const key = JSON.stringify([id, String(component.getFirstPropertyValue('recurrence-id') ?? '')])
    const prev = latest.get(key)
    const seq = (c: ICAL.Component) => Number(c.getFirstPropertyValue('sequence') ?? 0)
    const changed = (c: ICAL.Component) =>
      String(c.getFirstPropertyValue('last-modified') ?? c.getFirstPropertyValue('dtstamp') ?? '')
    if (
      !prev ||
      seq(component) > seq(prev) ||
      (seq(component) === seq(prev) && changed(component) >= changed(prev))
    )
      latest.set(key, component)
  }
  const exceptions = new Map<string, ICAL.Component[]>()
  for (const c of latest.values())
    if (c.hasProperty('recurrence-id')) {
      const key = String(c.getFirstPropertyValue('uid'))
      if (!exceptions.has(key)) exceptions.set(key, [])
      exceptions.get(key)!.push(c)
    }
  const tasks = new Map<string, Task>(),
    lessons: Lesson[] = []
  let count = 0,
    raw = 0
  for (const c of latest.values()) {
    if (c.hasProperty('recurrence-id')) continue
    const event = new ICAL.Event(c, {
      exceptions: exceptions.get(String(c.getFirstPropertyValue('uid'))) || [],
    })
    if (c.getFirstPropertyValue('status') === 'CANCELLED') continue
    if (!c.hasProperty('dtstart') || !event.uid) throw Error('VEVENT')
    const tz = String(c.getFirstProperty('dtstart')?.getParameter('tzid') || zone)
    const recurring = event.isRecurring()
    const it = event.iterator()
    for (let i = 0; i < 500; i++) {
      const occurrence = recurring ? it.next() : event.startDate
      if (!occurrence) break
      if (++raw > 10000) throw Error('limit')
      const { item, startDate, endDate } = recurring
        ? event.getOccurrenceDetails(occurrence)
        : { item: event, startDate: event.startDate, endDate: event.endDate }
      if (item.component.getFirstPropertyValue('status') !== 'CANCELLED') {
        const title = clean(item.summary).slice(0, 180) || (source === 'moodle' ? 'Moodle' : 'ICS')
        const link = linkOf(item)
        if (source === 'schedule') {
          if (++count > 1800) throw Error('limit')
          const start = stamp(startDate, tz),
            end = stamp(endDate, tz)
          if (startDate.isDate || end.slice(0, 10) !== start.slice(0, 10)) throw Error('duration')
          lessons.push(
            lessonSchema.parse({
              id: id(),
              subject: title,
              room: clean(item.location),
              kind: types[4],
              date: start.slice(0, 10),
              until: start.slice(0, 10),
              start: start.slice(11),
              end: end.slice(11),
              skip: [],
              online: false,
              teacher: '',
              link,
              color: colors[0],
            }),
          )
        } else {
          const value = (k: string) => clean(item.component.getFirstPropertyValue(k))
          const kind =
            value('x-moodle-eventtype') ||
            value('categories') ||
            (/\/mod\/assign\//.test(link) ? 'Assignment' : '')
          if (isAttendance({ source, title, kind, link })) {
            if (!recurring) break
            continue
          }
          if (++count > 1800) throw Error('limit')
          const start = stamp(startDate, tz),
            end = stamp(endDate, tz)
          const subject =
            value('x-moodle-course') || value('x-course-name') || value('x-moodle-course-name')
          const key = 'event_' + (await uid(item.uid + (recurring ? '@' + occurrence.toString() : '')))
          const due = startDate.isDate ? shift(end.slice(0, 10), -1) + 'T23:59' : start
          tasks.set(
            key,
            taskSchema.parse({
              id: key,
              title,
              kind: kind.slice(0, 180),
              due,
              note: clean(item.description).slice(0, 6000),
              subject: subject.slice(0, 180),
              link,
              priority: 1,
              remind: true,
              source,
            }),
          )
        }
      }
      if (!recurring) break
    }
  }
  return { tasks: Array.from(tasks.values()), lessons }
}
export async function readSchedule(text: string, ext: string) {
  if (text.length > 2000000) throw Error()
  if (ext === 'ics') return (await calendar(text, 'schedule')).lessons
  if (ext === 'csv') {
    const parsed = Papa.parse<Record<string, string>>(text.trim(), {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.trim().toLowerCase(),
    })
    if (parsed.errors.length) throw Error('CSV')
    return parsed.data.map((x) =>
      lessonSchema.parse({
        id: id(),
        subject: x.subject,
        date: x.date,
        until: x.until || x.date,
        start: x.start,
        end: x.end,
        room: x.room || '',
        teacher: x.teacher || '',
        kind: x.kind || types[4],
        link: x.link || '',
        online: /^(true|1|да)$/i.test(x.online),
        color: x.color || colors[0],
        skip: [],
      }),
    )
  }
  const data = JSON.parse(text)
  return lessonSchema
    .array()
    .max(1500)
    .parse(Array.isArray(data) ? data : data.lessons)
}
