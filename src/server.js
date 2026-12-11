import Fastify from 'fastify'
import pg from 'pg'

const { Pool } = pg

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 5000
})

const app = Fastify({ logger: true })

app.get('/health', async (request, reply) => {
  try {
    await pool.query('select 1')
    return { status: 'ok', db: 'up', uptime: Math.round(process.uptime()) }
  } catch (error) {
    request.log.error({ err: error.message }, 'healthcheck falhou no banco')
    reply.code(503)
    return { status: 'degraded', db: 'down' }
  }
})

const port = Number(process.env.PORT || 8400)
await app.listen({ port, host: '0.0.0.0' })
