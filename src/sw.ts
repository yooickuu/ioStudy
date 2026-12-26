import { setCacheNameDetails } from 'workbox-core'
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { registerRoute } from 'workbox-routing'
import { CacheFirst } from 'workbox-strategies'
declare let self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string }> }
const mapCache = 'aitu-map-' + self.registration.scope
setCacheNameDetails({ precache: 'precache-iostudy-v2' })
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
registerRoute(
  ({ url }) =>
    url.href.startsWith(self.registration.scope) &&
    /\/assets\/(Campus|plans)-[^/]+\.js$/.test(url.pathname),
  new CacheFirst({ cacheName: mapCache }),
)
self.addEventListener('install', (e) => e.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('push', (e) => {
  const { title, body, tag, path } = e.data!.json()
  e.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      icon: new URL('iostudy-v2-192.png', self.registration.scope).href,
      data: path,
    }),
  )
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const route = String(e.notification.data || '/')
  const url = self.registration.scope + '#' + (/^\/(tasks|schedule)(\/|$)/.test(route) ? route : '/')
  e.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async (clients) => {
      const win = clients.find((w) => w.url.startsWith(self.registration.scope))
      if (win) {
        const focused = await win.focus()
        focused.postMessage({ type: 'open', route: new URL(url).hash })
        return focused
      }
      return self.clients.openWindow(url)
    }),
  )
})
