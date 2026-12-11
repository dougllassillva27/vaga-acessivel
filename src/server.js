import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import fastifyCookie from '@fastify/cookie'
import fastifyMultipart from '@fastify/multipart'
import { pool, migrate, seedIfEmpty } from './db.js'
import { registerAdmin } from './admin.js'
import { registerReportes } from './reportes.js'
import { registerSinalizacoes } from './sinalizacoes.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = Fastify({ logger: true, trustProxy: true })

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
    `select v.id, v.tipo, v.quantidade, v.endereco, v.referencia, v.lat, v.lon, v.fonte, v.status, v.verificado_em,
            (v.verificado_em < current_date - interval '365 days') as desatualizada,
            (select count(*) from sinalizacoes s
              where s.vaga_id = v.id and s.tipo = 'ocupada'
                and s.criado_em > now() - interval '30 days')::int as ocupada_30d
       from vagas v
      where ${condicoes.map((c) => c.replace(/\bstatus\b/, 'v.status').replace(/\btipo\b/, 'v.tipo')).join(' and ')}
      order by v.id`,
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
        verificado_em: v.verificado_em,
        ocupada_30d: v.ocupada_30d,
        desatualizada: v.desatualizada,
        lat: v.lat,
        lon: v.lon
      }
    }))
  }
})

await registerAdmin(app)
await registerReportes(app)
await registerSinalizacoes(app)

await app.register(fastifyStatic, {
  root: path.join(__dirname, '..', 'public'),
  prefix: '/'
})

app.setNotFoundHandler((request, reply) => {
  const caminho = request.url.split('?')[0]

  if (caminho.startsWith('/api/')) {
    reply.code(404)
    return { erro: 'rota nao encontrada' }
  }

  // Pedido de arquivo que nao existe devolve 404 de verdade. Sem isso o SPA
  // serve index.html para /favicon.ico e /robots.txt, e o navegador recebe
  // HTML onde esperava imagem ou texto.
  if (/\.[a-z0-9]{2,5}$/i.test(caminho)) {
    reply.code(404)
    return { erro: 'arquivo nao encontrado' }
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
