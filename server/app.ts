import express, { type Request } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { stateSchema, emptyFeed } from '../shared/model'
import { pastedCalendar } from '../shared/moodle'
import { db, hash, read, refresh, publicKey, save, seal, session, tick } from './store'
export const port = Number(process.env.PORT || 5173)
const secure = process.env.NODE_ENV === 'production'
const origins = (
  process.env.APP_ORIGIN || (!secure ? 'http://localhost:' + port + ',http://127.0.0.1:' + port : '')
)
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean)
const cookie = secure ? '__Host-aitu' : 'aitu'
const subscription = z.object({
  endpoint: z
    .url()
    .max(3000)
    .refine((value) => {
      const u = new URL(value)
      return (
        u.protocol === 'https:' &&
        !u.port &&
        !u.username &&
        !u.password &&
        /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)?push\.apple\.com|(?:[a-z0-9-]+\.)?notify\.windows\.com)$/.test(
          u.hostname,
        )
      )
    }),
  keys: z.object({ p256dh: z.string().regex(/^[\w-]{87}$/), auth: z.string().regex(/^[\w-]{22}$/) }),
})
export const app = express()
app.disable('x-powered-by')
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1)
app.use((_, res, next) => {
  if (secure)
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; form-action 'self'",
    )
  res.set({
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  })
  next()
})
app.use(
  '/api',
  (req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    const origin = req.get('Origin')
    if (!origin || !origins.includes(origin)) return res.sendStatus(403)
    res.vary('Origin')
    res.set({
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'Content-Type, X-Aitu, Authorization',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    })
    if (req.method === 'OPTIONS') return res.sendStatus(204)
    if (req.method !== 'POST' || req.get('X-Aitu') !== '1' || !req.is('application/json'))
      return res.sendStatus(403)
    next()
  },
  rateLimit({ windowMs: 60000, limit: 120 }),
  express.json({ limit: '3mb', inflate: false }),
)
function deviceToken(req: Request) {
  const auth = req.get('Authorization')
  if (auth !== undefined) return auth.match(/^Bearer ([\w-]{43})$/)?.[1]
  return req
    .get('Cookie')
    ?.split(/; */)
    .find((c) => c.startsWith(cookie + '='))
    ?.split('=')[1]
}
app.post('/api/session', rateLimit({ windowMs: 3600000, limit: 30 }), (req, res) => {
  // A reload should neither rotate the HttpOnly session nor provoke a 401.
  if (req.body.bearer !== true && req.body.fresh !== true) {
    const token = deviceToken(req)
    if (token && read(hash(token))) return res.json({})
  }
  const token = session()
  if (req.body.bearer === true) return res.json({ token })
  res.cookie(cookie, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure,
    path: '/',
    maxAge: 31536000000,
  })
  res.json({})
})
app.use('/api/moodle', rateLimit({ windowMs: 60000, limit: 8 }))
app.use('/api', async (req, res) => {
  const token = deviceToken(req)
  const d = token && read(hash(token))
  if (!d) return res.sendStatus(401)
  const path = req.path
  if (path === '/key') return res.json({ key: publicKey })
  if (path === '/delete') {
    db.prepare('DELETE FROM devices WHERE id=?').run(d.id)
    res.clearCookie(cookie, { secure, httpOnly: true, sameSite: 'strict', path: '/' })
    return res.json({})
  }
  let changed = false
  if (path === '/sync') {
    const state = stateSchema.safeParse(req.body)
    if (!state.success || state.data.tasks.some((x) => x.source === 'moodle')) return res.sendStatus(400)
    if (!d.subscription) state.data.prefs.enabled = false
    changed = JSON.stringify(d.state) !== JSON.stringify(state.data)
    if (changed) save({ ...d, state: state.data }, d)
  } else if (path === '/subscribe') {
    const parsed = subscription.safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    save({ ...d, subscription: seal(JSON.stringify(parsed.data)) })
  } else if (path === '/unsubscribe')
    save(
      { ...d, subscription: null, state: { ...d.state, prefs: { ...d.state.prefs, enabled: false } } },
      d,
    )
  else if (path === '/moodle/disconnect')
    save({ ...d, feed: emptyFeed, url: null, failures: 0, refresh: 0 }, d)
  else if (path === '/moodle/connect' || path === '/moodle/refresh') {
    let url: string | undefined
    if (path.endsWith('connect')) {
      try {
        url = pastedCalendar(z.string().max(4096).parse(req.body.url))
      } catch {
        return res.sendStatus(400)
      }
    } else if (!d.url) return res.sendStatus(400)
    try {
      await refresh(d, url)
    } catch (err) {
      return res.status(502).json({ code: err instanceof Error ? err.message : 'upstream' })
    }
  } else return res.sendStatus(404)
  const current = read(d.id)
  if (!current) return res.sendStatus(401)
  res.json({
    ...current.feed,
    pushActive: !!current.subscription && current.state.prefs.enabled,
    subscribed: !!current.subscription,
  })
  if (d.subscription && changed) void tick(d.id).catch(() => {})
})
app.use(
  '/api',
  (
    err: { status?: number },
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    void _next
    res.sendStatus(err.status === 413 ? 413 : 400)
  },
)
