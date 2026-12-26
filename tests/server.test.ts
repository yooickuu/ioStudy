import { expect, it, vi, afterAll } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { initial, local, type State, type Task } from '../shared/model'
const { send, fetchIcs } = vi.hoisted(() => ({ send: vi.fn().mockResolvedValue({}), fetchIcs: vi.fn() }))
vi.mock('web-push', async (orig) => ({
  ...(await orig<typeof import('web-push')>()),
  sendNotification: send,
}))
vi.mock('../server/moodle', async (orig) => ({
  ...(await orig<typeof import('../server/moodle')>()),
  downloadCalendar: fetchIcs,
}))
process.env.DATA_DIR = mkdtempSync(tmpdir() + '/aitu-tests-')
const { session, hash, read, save, seal, refresh, db, tick } = await import('../server/store')
afterAll(() => db.close())
const a = hash(session()),
  b = hash(session())
const state: State = {
  ...initial,
  profile: { name: 'A', program: 'Software Engineering', group: 'SE-2628', year: 1 },
  prefs: { ...initial.prefs, enabled: true },
}
it('stores profiles in isolated sessions with opaque tokens', () => {
  save({ ...read(a)!, state })
  expect(read(a)?.state.profile?.name).toEqual('A')
  expect(read(b)?.state.profile).toBeNull()
  expect(read('missing')).toBeUndefined()
  expect(seal('secret')).not.toContain('secret')
})
it('syncs calendar updates, retains last good data on failure and honors done state', async () => {
  const fixture = readFileSync('tests/calendar.ics', 'utf8')
  fetchIcs.mockResolvedValueOnce(fixture)
  await refresh(read(a)!, 'https://lms.astanait.edu.kz/calendar/export_execute.php?id=1')
  const d = read(a)!,
    uid = d.feed.events[0].id
  expect(d.url).not.toContain('lms')
  save({ ...d, state: { ...state, done: [uid] } })
  fetchIcs.mockRejectedValueOnce(Error())
  await expect(refresh(read(a)!)).rejects.toThrow()
  expect(read(a)!.feed.events).toEqual(d.feed.events)
  expect(read(a)!.feed.error).toBe(true)
  fetchIcs.mockResolvedValueOnce(
    fixture.replace('070000', '080000').replace('UID:day', 'UID:day\nSTATUS:CANCELLED'),
  )
  await refresh(read(a)!)
  const updated = read(a)!
  expect(updated.feed.events[0]).toMatchObject({ id: uid, due: '2026-12-28T13:00' })
  expect(updated.state.done).toContain(uid)
  expect(updated.feed.events).toHaveLength(3)
  expect(read(b)?.feed.connected).toBe(false)
})
it('deduplicates pushes across ticks, hides content and cancels pending jobs', async () => {
  const task: Task = {
    id: 'task1',
    source: 'personal',
    remind: true,
    priority: 1,
    title: 'Hidden',
    subject: 'Math',
    due: local(Date.now() + 15 * 60000),
    note: '',
    link: '',
    kind: '',
  }
  const d = {
    ...read(b)!,
    state: { ...state, tasks: [task], prefs: { ...state.prefs, private: true } },
    subscription: seal('{}'),
  }
  save(d)
  save({ ...d, state: { ...d.state, done: [task.id] } })
  await tick()
  expect(send).not.toHaveBeenCalled()
  save(d)
  await tick()
  await tick()
  expect(send).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0][1]).not.toContain('Hidden')
  expect(db.prepare('SELECT sent FROM jobs WHERE device=?').get(b)?.sent).toBe(1)
})
it('invalidates expired subscriptions', async () => {
  send.mockRejectedValueOnce({ statusCode: 410 })
  const d = read(b)!
  save({ ...d, state: { ...d.state, tasks: [{ ...d.state.tasks[0], id: 'task2' }] } })
  await tick()
  expect(read(b)!.subscription).toBeNull()
})
it('serializes delivery when a targeted sync coincides with the minute tick', async () => {
  const owner = hash(session())
  const task: Task = {
    id: 'overlap',
    title: 'Check',
    subject: '',
    due: local(Date.now() + 15 * 60000),
    source: 'personal',
    priority: 0,
    note: '',
    link: '',
    remind: true,
    kind: '',
  }
  save({ ...read(owner)!, state: { ...state, tasks: [task] }, subscription: seal('{}') })
  const before = send.mock.calls.length
  await Promise.all([tick(owner), tick(), tick(owner)])
  expect(send).toHaveBeenCalledTimes(before + 1)
  expect(db.prepare('SELECT sent FROM jobs WHERE device=?').get(owner)?.sent).toBe(1)
})
it('stops pending reminders, preserves categories, and never replays old ones on re-enable', async () => {
  const owner = hash(session())
  const profile = {
    ...state,
    prefs: { ...state.prefs, classes: false, offsets: [15], dueChange: false },
  }
  const upcoming: Task = {
    id: 'pause',
    title: 'Pause',
    subject: '',
    due: local(Date.now() + 15 * 60000 - 3000),
    source: 'personal',
    priority: 1,
    note: '',
    link: '',
    remind: true,
    kind: '',
  }
  const d = { ...read(owner)!, state: { ...profile, tasks: [upcoming] }, subscription: seal('{}') }
  const count = () =>
    db.prepare('SELECT COUNT(*) as n FROM jobs WHERE device=? AND sent=0').get(owner)?.n
  save(d)
  expect(count()).toBe(1)
  const off = { ...d, state: { ...d.state, prefs: { ...profile.prefs, enabled: false } } }
  save(off, d)
  expect(count()).toBe(0)
  const before = send.mock.calls.length
  await tick(owner)
  save(d, off)
  await tick()
  expect(read(owner)?.state.prefs).toEqual(profile.prefs)
  expect(count()).toBe(0)
  expect(send).toHaveBeenCalledTimes(before)
  const later = read(owner)!
  save(
    {
      ...later,
      state: { ...later.state, tasks: [{ ...upcoming, due: local(Date.now() + 35 * 60000) }] },
    },
    later,
  )
  expect(count()).toBe(1)
})
