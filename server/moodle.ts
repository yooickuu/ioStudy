import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
import { Worker } from 'node:worker_threads'
import ipaddr from 'ipaddr.js'
import type { Task } from '../shared/model'
import { calendarUrl, moodleHost as host } from '../shared/moodle'
export { calendarUrl }
export function calendarResponse(status: number, text: string) {
  if (status === 401 || status === 403) throw Error('access')
  if (status !== 200) throw Error('upstream')
  if (/^\s*(?:<!doctype|<html|<form|<head)/i.test(text)) throw Error('login')
  if (!/^BEGIN:VCALENDAR\s/i.test(text.trim()) || !/END:VCALENDAR$/i.test(text.trim()))
    throw Error('format')
  return text
}
export const publicIP = (ip: string) => ipaddr.process(ip).range() === 'unicast'
export async function downloadCalendar(value: string, depth = 0): Promise<string> {
  const url = calendarUrl(value)
  if (depth > 2) throw Error('access')
  const records = await Promise.race([
    lookup(host, { all: true, family: 4 }),
    new Promise<never>((_, reject) => setTimeout(() => reject(Error('timeout')), 4000).unref()),
  ])
  if (!records.length || !records.every((r) => publicIP(r.address))) throw Error('address')
  return new Promise((resolve, reject) => {
    const req = get(
      {
        hostname: records[0].address,
        servername: host,
        headers: { Host: host, Accept: 'text/calendar' },
        path: url.pathname + url.search,
        agent: false,
        signal: AbortSignal.timeout(9000),
      },
      (res) => {
        res.on('error', reject)
        const status = res.statusCode || 0
        if (status >= 300 && status < 400 && res.headers.location) {
          res.destroy()
          try {
            const next = calendarUrl(new URL(res.headers.location, url).href)
            resolve(downloadCalendar(next.href, depth + 1))
          } catch {
            reject(Error('login'))
          }
          return
        }
        if (status !== 200) {
          res.destroy()
          reject(Error(status === 401 || status === 403 ? 'access' : 'upstream'))
          return
        }
        const chunks: Buffer[] = []
        let bytes = 0
        res.on('data', (chunk: Buffer) => {
          bytes += chunk.length
          if (bytes > 2000000) res.destroy(Error('size'))
          else chunks.push(chunk)
        })
        res.on('end', () => {
          try {
            resolve(calendarResponse(status, Buffer.concat(chunks).toString('utf8')))
          } catch (e) {
            reject(e)
          }
        })
      },
    )
    req.on('error', (e) => reject(Error(e.name === 'AbortError' ? 'timeout' : 'upstream')))
  })
}
// Bound expansion of untrusted calendar recurrence rules outside the API event loop.
export function parseRemote(text: string): Promise<Task[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./parse.mjs', import.meta.url), {
      workerData: text,
      resourceLimits: { maxOldGenerationSizeMb: 96 },
    })
    const timeout = setTimeout(() => {
      worker.terminate()
      reject(Error('timeout'))
    }, 6000)
    worker.once('message', resolve)
    worker.once('error', () => reject(Error('format')))
    worker.once('exit', (code) => {
      clearTimeout(timeout)
      if (code) reject()
    })
  })
}
