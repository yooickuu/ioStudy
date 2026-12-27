import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { calendar, readSchedule } from '../shared/calendar'
import {
  colors,
  emptyFeed,
  epoch,
  exportSchedule,
  initial,
  local,
  mergeLessons,
  minutesLeft,
  nextPair,
  normalizeRoom,
  pairs,
  remove,
  template,
  shift,
  type State,
} from '../shared/model'
import { plan } from '../server/reminders'
import { findGroupTemplate, listGroupTemplates } from '../shared/templates'
import { calendarUrl, publicIP } from '../server/moodle'
const monday = '2026-12-28',
  ls = template(' se - 2628 ', monday, '2027-02-01'),
  start = epoch(monday + 'T11:55')
const file = readFileSync('tests/calendar.ics', 'utf8')
describe('schedule', () => {
  it('loads only requested template', () => {
    expect(listGroupTemplates()).toHaveLength(28)
    expect(ls).toHaveLength(13)
    expect(template('other', monday, '2027-01-01')).toHaveLength(0)
    expect(template('se_2601', monday, '2027-02-01').length).toBeGreaterThan(0)
    expect(template('SE–2615', monday, '2027-02-01').length).toBeGreaterThan(0)
    expect(Array.from({ length: 7 }, (_, i) => pairs(ls, shift(monday, i)).length)).toEqual([
      1, 3, 3, 0, 4, 2, 0,
    ])
    for (const [i, { day, ...row }] of findGroupTemplate('SE-2628')!.classes.entries())
      expect(ls[i]).toMatchObject({ ...row, date: shift(monday, day) })
    expect(ls[0].room).toBe('C1.1.328L')
    expect(ls.filter((l) => l.online)).toHaveLength(0)
    expect(new Set(ls.map((x) => x.id)).size).toBe(13)
  })
  it('moves one occurrence and retains later classes', () => {
    const p = pairs(ls, monday)[0],
      remaining = remove(ls, p, true),
      date = shift(monday, 3)
    const { all } = mergeLessons(remaining, [{ ...p, date, until: date }])
    expect(pairs(all, monday)).toHaveLength(0)
    expect(pairs(all, date)).toHaveLength(1)
    expect(pairs(all, shift(monday, 7))).toHaveLength(1)
    expect(pairs(remove(ls, p, false), shift(monday, 7))).toHaveLength(0)
    expect(pairs(all, '2027-02-08')).toHaveLength(0)
  })
  it('selects current, next and future', () => {
    expect(nextPair(ls, start)?.start).toBe('12:00')
    expect(nextPair(ls, start + 600000)?.start).toBe('12:00')
    expect(nextPair(ls, epoch(monday + 'T13:55'))?.start).toBe('10:00')
    expect(nextPair(ls, epoch('2026-12-31T12:00'))?.on).toBe('2027-01-01')
    expect(nextPair([], start)).toBeUndefined()
  })
  it('supports adding, editing, deduplication and safe roundtrip', async () => {
    const edited = { ...ls[0], teacher: 'Edited', color: colors[3], privateToken: 'no' }
    const json = exportSchedule([edited])
    expect(json).not.toContain('privateToken')
    const read = await readSchedule(json, 'json')
    expect(read[0].teacher).toBe('Edited')
    expect(mergeLessons(ls, read).rejected).toBe(1)
    expect(mergeLessons([], read).all).toHaveLength(1)
    await expect(readSchedule(json.replace('13:55', '11:50'), 'json')).rejects.toThrow()
  })
  it('imports CSV and ICS lessons', async () => {
    const csv = await readSchedule(
      'subject,date,start,end,room\nTest,2026-12-28,12:00,12:50,Hall',
      'csv',
    )
    expect(csv[0].room).toEqual('Hall')
    expect(
      await readSchedule(
        'BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:x\nDTSTART:20261228T070000Z\nDTEND:20261228T075000Z\nSUMMARY:Test\nEND:VEVENT\nEND:VCALENDAR',
        'ics',
      ),
    ).toMatchObject([{ start: '12:00', end: '12:50' }])
  })
  it('normalizes rooms', () => expect(normalizeRoom('с1.2.124 (Cisco)')).toBe('C12124'))
})
describe('calendar', () => {
  it('handles time zones and countdown', () => {
    expect(local(Date.parse('2026-12-26T19:00Z'))).toBe('2026-12-27T00:00')
    expect(minutesLeft(monday + 'T12:00', start)).toBe(5)
    expect(epoch('2026-12-28T07:00', 'Europe/London')).toBe(start + 300000)
  })
  it('handles recurrence, exclusions, day events and descriptions', async () => {
    const { tasks } = await calendar(file, 'moodle')
    expect(tasks.map((x) => x.due)).toEqual([
      '2026-12-28T12:00',
      '2026-12-29T10:00',
      '2027-01-12T10:00',
      '2027-01-01T23:59',
    ])
    expect(tasks[0]).toMatchObject({ note: 'Read', kind: 'Assignment', subject: 'Math' })
    expect(tasks[1].kind).toBe('')
  })
  it('refresh preserves uid on changes and drops removed events', async () => {
    const next = file.replace('070000', '080000').replace('UID:day', 'UID:day\nSTATUS:CANCELLED')
    const { tasks } = await calendar(file, 'moodle'),
      update = await calendar(next, 'moodle')
    expect(update.tasks).toHaveLength(3)
    expect(update.tasks[0].id).toEqual(tasks[0].id)
    expect(update.tasks[0].due).not.toEqual(tasks[0].due)
    const event = file.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/)![0]
    expect((await calendar(file.replace(event, event + '\n' + event), 'ics')).tasks).toHaveLength(4)
  })
  it('restricts calendar downloads', () => {
    for (const value of [
      'http://lms.astanait.edu.kz/',
      'https://evil.example/calendar/export_execute.php?id=1',
      'https://lms.astanait.edu.kz/login/',
      'https://user@lms.astanait.edu.kz/calendar/export_execute.php?id=1',
    ])
      expect(() => calendarUrl(value)).toThrow()
    expect(calendarUrl('https://lms.astanait.edu.kz/calendar/export_execute.php?id=1').hostname).toBe(
      'lms.astanait.edu.kz',
    )
    for (const ip of ['127.0.0.1', '192.168.1.1', '::1', '169.254.169.254', '::ffff:10.0.0.1'])
      expect(publicIP(ip)).toBe(false)
  })
})
describe('push', () => {
  const s: State = {
    ...initial,
    profile: { name: '', program: 'Software Engineering', group: 'SE-2628', year: 1 },
    lessons: ls,
    prefs: { ...initial.prefs, enabled: true },
  }
  it('respects class time, toggles and late cutoff', () => {
    expect(plan(s, emptyFeed, start)[0].at).toBe(start)
    expect(plan({ ...s, prefs: { ...s.prefs, classes: false } }, emptyFeed, start)).toEqual([])
    expect(plan(initial, emptyFeed, start)).toEqual([])
    expect(plan(s, emptyFeed, start + 90000).every((j) => j.at > start)).toBe(true)
  })
  it('cancels completed deadlines and supports multiple offsets', async () => {
    const x = (await calendar(file, 'moodle')).tasks[0],
      feed = { ...emptyFeed, events: [x] }
    const tasks = (done: string[]) =>
      plan({ ...s, done }, feed, start - 86400000).filter((j) => j.tag.startsWith('d-'))
    expect(tasks([])).toHaveLength(4)
    expect(tasks([x.id])).toEqual([])
  })
})
