import 'dotenv/config'
import express from 'express'
import { app, port } from './app'
import { poll, tick } from './store'
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite')
  const vite = await createServer({
    server: {
      middlewareMode: true,
      hmr: { port: port + 1 },
      fs: {
        deny: ['.env', '.env.*', '**/data/**', '**/server/**', '**/*.sqlite*', '**/*.pem', '**/.git/**'],
      },
    },
  })
  app.use(vite.middlewares)
} else {
  app.use(process.env.BASE_PATH || '/', express.static('dist', { maxAge: 0 }))
}
const host = process.env.HOST || '127.0.0.1'
app.listen(port, host, () =>
  console.log('ioStudy · http://' + host + ':' + port + (process.env.BASE_PATH || '/')),
)
function run() {
  void tick().catch(() => console.error('Scheduler failed'))
  void poll().catch(() => console.error('Calendar sync failed'))
}
run()
setInterval(run, 60000)
