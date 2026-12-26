import { it, expect } from 'vitest'
import { applyChanges } from '../src/changes'
import { calendar } from '../shared/calendar'
import { initial, template, stateSchema, webLink } from '../shared/model'

it('preserves unrelated changes committed in another tab, including notification selections', () => {
  const [a, b] = template('SE-2628', '2026-12-28', '2027-02-01')
  const first = applyChanges(
    initial,
    { lessons: [a], done: ['one'], prefs: { ...initial.prefs, private: true } },
    initial,
  )
  const second = applyChanges(
    initial,
    { lessons: [b], done: ['two'], prefs: { ...initial.prefs, minutes: 30 } },
    first,
  )
  expect(second.lessons).toEqual([a, b])
  expect(second.done).toEqual(['one', 'two'])
  expect(second.prefs).toMatchObject({ private: true, minutes: 30 })
  const removed = applyChanges(first, { lessons: [], done: [] }, second)
  expect(removed.lessons).toEqual([b])
  expect(removed.done).toEqual(['two'])
})
it('does not resurrect a deleted row on save from a stale tab', () => {
  const [a, b] = template('SE-2628', '2026-12-28', '2027-01-02')
  const prior = { ...initial, lessons: [a, b] }
  const latest = applyChanges(prior, { lessons: [b] }, prior)
  expect(applyChanges(prior, { lessons: [a, { ...b, room: 'Edited' }] }, latest).lessons).toMatchObject([
    { room: 'Edited' },
  ])
})
it('rejects impossible periods, duplicate row IDs and secrets as lesson links', () => {
  expect(template('SE-2628', '2026-02-30', '2027-02-01')).toEqual([])
  const [a] = template('SE-2628', '2026-12-28', '2027-02-01')
  expect(stateSchema.safeParse({ ...initial, lessons: [a, a] }).success).toBe(false)
  for (const v of [
    'javascript:void(0)',
    'https://user@example.org',
    'https://lms.astanait.edu.kz/calendar/export_execute.php?id=1',
  ])
    expect(webLink.safeParse(v).success).toBe(false)
  expect(webLink.safeParse('https://example.org/meeting').success).toBe(true)
})
it('prefers the latest ICS revision regardless of ordering and respects a cancellation', async () => {
  const row = (v: number, status = 'CONFIRMED') =>
    'BEGIN:VEVENT\nUID:item\nSUMMARY:Review\nSEQUENCE:' +
    v +
    '\nDTSTART:20261228T0' +
    v +
    '0000Z\nSTATUS:' +
    status +
    '\nEND:VEVENT\n'
  const parse = async (rows: string) =>
    (await calendar('BEGIN:VCALENDAR\nVERSION:2.0\n' + rows + 'END:VCALENDAR', 'moodle')).tasks
  expect(await parse(row(8) + row(7))).toMatchObject([{ due: '2026-12-28T13:00' }])
  expect(await parse(row(7) + row(9, 'CANCELLED') + row(8))).toEqual([])
})
import { pastedCalendar } from '../shared/moodle'
import { calendarResponse } from '../server/moodle'
import { around } from '../src/mapView'
it('normalizes pasted Moodle exports and distinguishes login pages from malformed calendars', () => {
  const url =
    'https://lms.astanait.edu.kz/calendar/export_execute.php?username=demo&authtoken=' +
    encodeURIComponent('fixture')
  expect(pastedCalendar('  ' + url.replace('&', '&amp;\n  ') + '  ')).toEqual(url)
  expect(() => pastedCalendar(url.split('&')[0])).toThrow()
  expect(() => pastedCalendar(url.replace('https:', 'http:'))).toThrow()
  for (const status of [401, 403]) expect(() => calendarResponse(status, '')).toThrow('access')
  expect(() => calendarResponse(200, '<!DOCTYPE html><html>Sign in</html>')).toThrow('login')
  expect(() => calendarResponse(200, 'bad')).toThrow('format')
  expect(calendarResponse(200, 'BEGIN:VCALENDAR\nEND:VCALENDAR')).toContain('END:VCALENDAR')
})
it('keeps the same plan point under the gesture and clamps zoom', () => {
  const v = { x: 16, y: 20, z: 1.6 },
    center = { x: 142, y: 90 }
  const after = around(v, 2, center, { x: 14, y: 9 })
  expect((center.x + 14 - after.x) / after.z).toBeCloseTo((center.x - v.x) / v.z)
  expect((center.y + 9 - after.y) / after.z).toBeCloseTo((center.y - v.y) / v.z)
  expect(around(v, 500, center).z).toBe(8)
  expect(around(v, 0.001, center).z).toBe(0.8)
})
