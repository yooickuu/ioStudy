import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { randomBytes, createHash, createCipheriv, createDecipheriv } from 'node:crypto'
import * as push from 'web-push'
import { emptyFeed, initial, type Feed, type State } from '../shared/model'
import { downloadCalendar, parseRemote } from './moodle'
import { plan, type Job } from './reminders'
const dir = process.env.DATA_DIR || 'data'
mkdirSync(dir, { recursive: true, mode: 0o700 })
const file = dir + '/keys.json'
if (!existsSync(file))
  writeFileSync(
    file,
    JSON.stringify({ ...push.generateVAPIDKeys(), secret: randomBytes(32).toString('base64') }),
    { mode: 0o600, flag: 'wx' },
  )
const keys = JSON.parse(readFileSync(file, 'utf8'))
export const publicKey = process.env.VAPID_PUBLIC_KEY || keys.publicKey
push.setVapidDetails(
  process.env.VAPID_SUBJECT || 'mailto:dev@example.com',
  publicKey,
  process.env.VAPID_PRIVATE_KEY || keys.privateKey,
)
const secret = Buffer.from(process.env.DATA_KEY || keys.secret, 'base64')
if (secret.length !== 32) throw Error('Invalid DATA_KEY')
export const hash = (token: string) => createHash('sha256').update(token).digest('hex')
export function seal(value: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', secret, iv)
  return Buffer.concat([iv, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString(
    'base64',
  )
}
function unseal(v: string) {
  const buf = Buffer.from(v, 'base64'),
    d = createDecipheriv('aes-256-gcm', secret, buf.subarray(0, 12))
  d.setAuthTag(buf.subarray(-16))
  return Buffer.concat([d.update(buf.subarray(12, -16)), d.final()]).toString()
}
export const db = new DatabaseSync(dir + '/hub.sqlite')
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000')
if (!db.prepare('PRAGMA user_version').get()?.user_version)
  db.exec(`
BEGIN;
CREATE TABLE devices(id TEXT PRIMARY KEY,expires INTEGER NOT NULL,state TEXT NOT NULL,feed TEXT NOT NULL,
 url TEXT,subscription TEXT,refresh INTEGER DEFAULT 0,failures INTEGER DEFAULT 0);
CREATE TABLE jobs(device TEXT REFERENCES devices(id) ON DELETE CASCADE,tag TEXT,at INTEGER,payload TEXT,tries INTEGER DEFAULT 0,sent INTEGER DEFAULT 0,retry INTEGER DEFAULT 0,PRIMARY KEY(device,tag));
CREATE INDEX jobs_due ON jobs(sent,at);
CREATE TABLE templates(name TEXT PRIMARY KEY,data TEXT);
PRAGMA user_version=1;
COMMIT;`)
if (db.prepare('PRAGMA user_version').get()?.user_version === 1)
  db.exec(
    'BEGIN; ALTER TABLE devices ADD COLUMN pushFrom INTEGER NOT NULL DEFAULT 0; PRAGMA user_version=2; COMMIT;',
  )
db.prepare('INSERT OR REPLACE INTO templates VALUES(?,?)').run(
  'SE-2628',
  readFileSync(new URL('../shared/se-2628.json', import.meta.url), 'utf8'),
)
type Device = {
  id: string
  state: State
  feed: Feed
  url: string | null
  subscription: string | null
  failures: number
  refresh: number
  pushFrom: number
}
export function read(id: string): Device | undefined {
  const r = db.prepare('SELECT * FROM devices WHERE id=? AND expires>?').get(id, Date.now())
  return r
    ? ({ ...r, state: JSON.parse(String(r.state)), feed: JSON.parse(String(r.feed)) } as Device)
    : undefined
}
export function session() {
  const token = randomBytes(32).toString('base64url')
  db.prepare('INSERT INTO devices(id,expires,state,feed) VALUES(?,?,?,?)').run(
    hash(token),
    Date.now() + 31536000000,
    JSON.stringify(initial),
    JSON.stringify(emptyFeed),
  )
  return token
}
export function schedule(d: Device, old?: Device, now = Date.now()) {
  const jobs = d.subscription
    ? plan(d.state, d.feed, now, old?.state, old?.feed).filter((j) => j.at >= d.pushFrom)
    : []
  const keep = new Set(jobs.map((j) => j.tag))
  for (const j of db.prepare('SELECT tag FROM jobs WHERE device=? AND sent=0').all(d.id)) {
    const tag = String(j.tag)
    if (!keep.has(tag) && (old || !d.state.prefs.enabled || !d.subscription || /^[cd]-/.test(tag)))
      db.prepare('DELETE FROM jobs WHERE device=? AND tag=?').run(d.id, tag)
  }
  const put = db.prepare(
    'INSERT INTO jobs(device,tag,at,payload) VALUES(?,?,?,?) ON CONFLICT(device,tag) DO UPDATE SET payload=excluded.payload WHERE sent=0 AND payload<>excluded.payload',
  )
  for (const j of jobs) put.run(d.id, j.tag, j.at, JSON.stringify(j))
}
export function save(d: Device, old?: Device) {
  if (old && !old.state.prefs.enabled && d.state.prefs.enabled) d = { ...d, pushFrom: Date.now() }
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(
      'UPDATE devices SET state=?,feed=?,url=?,subscription=?,refresh=?,failures=?,pushFrom=? WHERE id=?',
    ).run(
      JSON.stringify(d.state),
      JSON.stringify(d.feed),
      d.url,
      d.subscription,
      d.refresh,
      d.failures,
      d.pushFrom,
      d.id,
    )
    schedule(d, old)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
const running = new Set<string>()
export async function refresh(d: Device, url?: string) {
  if (running.has(d.id)) throw Error('busy')
  running.add(d.id)
  try {
    const events = await parseRemote(await downloadCalendar(url || unseal(d.url!)))
    const current = read(d.id)
    if (!current || current.url !== d.url) return
    const now = Date.now()
    save(
      {
        ...current,
        url: url ? seal(url) : d.url,
        feed: { events, connected: true, error: false, last: now },
        failures: 0,
        refresh: now + 900000,
      },
      current,
    )
  } catch (err) {
    const current = read(d.id)
    if (!url && current && current.url === d.url)
      save({
        ...current,
        feed: { ...current.feed, error: true },
        failures: current.failures + 1,
        refresh: Date.now() + Math.min(3600000, 60000 * 2 ** current.failures),
      })
    throw Error(
      err instanceof Error &&
        ['login', 'access', 'timeout', 'format', 'size', 'upstream'].includes(err.message)
        ? err.message
        : 'calendar',
    )
  } finally {
    running.delete(d.id)
  }
}
export async function send(d: Device, job: Job) {
  if (!d.subscription || !d.state.prefs.enabled) throw Error('disabled')
  const payload = d.state.prefs.private
    ? {
        ...job,
        title: d.state.lang === 'ru' ? 'Напоминание' : d.state.lang === 'kk' ? 'Еске салу' : 'Reminder',
        body: '• • •',
      }
    : job
  try {
    await push.sendNotification(JSON.parse(unseal(d.subscription)), JSON.stringify(payload), {
      TTL: 90,
      timeout: 9000,
      urgency: 'high',
    })
  } catch (err) {
    if ([404, 410].includes((err as { statusCode: number }).statusCode))
      db.prepare('UPDATE devices SET subscription=NULL WHERE id=? AND subscription=?').run(
        d.id,
        d.subscription,
      )
    throw Error('push')
  }
}
const dispatching = new Set<string>()
export async function tick(only?: string) {
  const lock = only || '*'
  if (dispatching.has(lock)) return
  dispatching.add(lock)
  try {
    const now = Date.now()
    if (!only) {
      db.prepare('DELETE FROM devices WHERE expires<=?').run(now)
      db.prepare('DELETE FROM jobs WHERE at<? OR (sent=0 AND at<?)').run(now - 259200000, now - 75000)
      for (const r of db.prepare('SELECT id FROM devices WHERE subscription IS NOT NULL').all()) {
        const d = read(String(r.id))
        if (d?.state.prefs.enabled) schedule(d, undefined, now)
      }
    }
    for (const row of db
      .prepare(
        'SELECT device,tag FROM jobs WHERE sent=0 AND tries<3 AND retry<=? AND at BETWEEN ? AND ? AND (? IS NULL OR device=?)',
      )
      .all(now, now - 75000, now, only ?? null, only ?? null)) {
      const device = String(row.device),
        tag = String(row.tag)
      const d = read(device),
        job = db.prepare('SELECT * FROM jobs WHERE device=? AND tag=? AND sent=0').get(device, tag)
      if (
        !d ||
        !job ||
        Number(job.retry) > Date.now() ||
        !d.subscription ||
        !d.state.prefs.enabled ||
        Number(job.at) < Date.now() - 75000
      )
        continue
      db.prepare('UPDATE jobs SET tries=tries+1,retry=? WHERE device=? AND tag=?').run(
        Date.now() + 20000,
        device,
        tag,
      )
      try {
        await send(d, JSON.parse(String(job.payload)))
        db.prepare('UPDATE jobs SET sent=1 WHERE device=? AND tag=?').run(device, tag)
      } catch {
        /* Retry only within the delivery window. */
      }
    }
  } finally {
    dispatching.delete(lock)
  }
}
export async function poll() {
  for (const r of db
    .prepare('SELECT id FROM devices WHERE url IS NOT NULL AND refresh<=?')
    .all(Date.now())) {
    const d = read(String(r.id))
    if (d?.url && !running.has(d.id)) await refresh(d).catch(() => {})
  }
}
