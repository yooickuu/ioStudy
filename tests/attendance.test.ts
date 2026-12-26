import { describe, expect, it } from 'vitest'
import { isAttendance } from '../shared/moodle'
import { calendar } from '../shared/calendar'

describe('Attendance filtering', () => {
  it('identifies Moodle/ICS attendance events without excluding real assignments', () => {
    expect(isAttendance({ source: 'moodle', title: 'Attendance', link: '' })).toBe(true)
    expect(
      isAttendance({
        source: 'moodle',
        title: 'OOP Class',
        link: 'https://lms.astanait.edu.kz/mod/attendance/view.php?id=1234',
      }),
    ).toBe(true)
    expect(isAttendance({ source: 'moodle', title: 'Посещаемость: Лекция', kind: '' })).toBe(true)
    expect(isAttendance({ source: 'ics', title: 'Session', kind: 'attendance' })).toBe(true)
    expect(isAttendance({ source: 'personal', title: 'Attendance', kind: 'attendance' })).toBe(
      false,
    )
    expect(
      isAttendance({
        source: 'moodle',
        title: 'Assignment: Attendance Policy Essay',
        link: 'https://lms.astanait.edu.kz/mod/assign/view.php?id=999',
      }),
    ).toBe(false)
    expect(
      isAttendance({
        source: 'moodle',
        title: 'Quiz 1: Attendance tracking systems',
        kind: 'quiz',
      }),
    ).toBe(false)
  })

  it('excludes attendance events during ICS parsing', async () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:att-1',
      'DTSTART:20261228T050000Z',
      'SUMMARY:Attendance',
      'URL:https://lms.astanait.edu.kz/mod/attendance/view.php?id=1',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:assign-1',
      'DTSTART:20261229T180000Z',
      'SUMMARY:Lab 3 submission',
      'URL:https://lms.astanait.edu.kz/mod/assign/view.php?id=2',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
    const { tasks } = await calendar(ics, 'moodle')
    expect(tasks).toHaveLength(1)
    expect(tasks[0].title).toBe('Lab 3 submission')
  })

  it('does not hit the 1800 event limit because of filtered attendance events', async () => {
    const events = Array.from({ length: 1900 }, (_, i) =>
      [
        'BEGIN:VEVENT',
        `UID:att-${i}`,
        'DTSTART:20261228T050000Z',
        'SUMMARY:Attendance',
        'URL:https://lms.astanait.edu.kz/mod/attendance/view.php?id=1',
        'END:VEVENT',
      ].join('\r\n'),
    )
    events.push(
      [
        'BEGIN:VEVENT',
        'UID:assign-real',
        'DTSTART:20261229T180000Z',
        'SUMMARY:Real Assignment',
        'URL:https://lms.astanait.edu.kz/mod/assign/view.php?id=2',
        'END:VEVENT',
      ].join('\r\n'),
    )
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events, 'END:VCALENDAR'].join('\r\n')
    const { tasks } = await calendar(ics, 'moodle')
    expect(tasks).toHaveLength(1)
    expect(tasks[0].title).toBe('Real Assignment')
  })
})
