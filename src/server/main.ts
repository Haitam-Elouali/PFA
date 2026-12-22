import { serve } from '@hono/node-server'
import { api } from './api'
import { ensureDemoLogistics, ensureDemoNotifications, ensureSchema, ensureSeed, pool } from './db'

const port = Number(process.env.PORT ?? 5173)
const hostname = process.env.HOST ?? '127.0.0.1'

await ensureSchema()
await ensureSeed()
await ensureDemoLogistics()
await ensureDemoNotifications()

const server = serve({ fetch: api.fetch, port, hostname }, (info) => {
  console.log(`MadrassaSolidarité — http://${hostname}:${info.port}`)
})

/** Closes the HTTP server, then the connection pool, on Ctrl+C or SIGTERM. */
async function shutdown(signal: string): Promise<void> {
  console.log(`\n${signal} reçu : arrêt du serveur…`)
  server.close()
  await pool.end()
  process.exit(0)
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void shutdown(signal))
