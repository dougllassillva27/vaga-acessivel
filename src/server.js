import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import fastifyCookie from '@fastify/cookie'
import fastifyMultipart from '@fastify/multipart'
import { pool, migrate, seedIfEmpty } from './db.js'
import { registerAdmin } from './admin.js'
import { registerReportes } from './reportes.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = Fastify({ logger: true })

await app.register(fastifyCookie)
await app.register(fastifyMultipart, { limits: { fileSize: 4 * 1024 * 1024, files: 1, fields: 15 } })

app.get('/health', async (request, reply) => {
  try {
    const { rows } = await pool.query('select count(*)::int as total from vagas')
    return { status: 'ok', db: 'up', vagas: rows[0].total, uptime: Math.round(process.uptime()) }
  } catch (error) {
    request.log.error({ err: error.message }, 'healthcheck falhou no banco')
    reply.code(503)
    return { status: 'degraded', db: 'down' }
  }
})

app.get('/api/vagas', async (request) => {
  const { tipo } = request.query
  const condicoes = ["status <> 'removida'"]
  const valores = []

  if (tipo === 'pcd' || tipo === 'idoso') {
    valores.push(tipo)
    condicoes.push(`tipo = $${valores.length}`)
  }

  const { rows } = await pool.query(
    `select id, tipo, quantidade, endereco, referencia, lat, lon, fonte, status, verificado_em
       from vagas
      where ${condicoes.join(' and ')}
      order by id`,
    valores
  )

  return {
    type: 'FeatureCollection',
    features: rows.map((v) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [v.lon, v.lat] },
      properties: {
        id: v.id,
        tipo: v.tipo,
        quantidade: v.quantidade,
        endereco: v.endereco,
        referencia: v.referencia,
        fonte: v.fonte,
        status: v.status,
        verificado_em: v.verificado_em
      }
    }))
  }
})

await registerAdmin(app)
await registerReportes(app)

await app.register(fastifyStatic, {
  root: path.join(__dirname, '..', 'public'),
  prefix: '/'
})

app.setNotFoundHandler((request, reply) => {
  if (request.url.startsWith('/api/')) {
    reply.code(404)
    return { erro: 'rota nao encontrada' }
  }
  return reply.sendFile('index.html')
})

try {
  await migrate()
  const inseridas = await seedIfEmpty()
  app.log.info({ inseridas }, 'banco pronto')
} catch (error) {
  app.log.error({ err: error.message }, 'falha ao preparar o banco')
}

const port = Number(process.env.PORT || 8400)
await app.listen({ port, host: '0.0.0.0' })
