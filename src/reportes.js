import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pool } from './db.js'
import { validarReporte, encontrarDuplicata, hashIp } from './geo.js'
import { exigirLogin } from './auth.js'
import { imagemValida } from './arquivos.js'

const LIMITE_POR_IP = 5
const LIMITE_GLOBAL_DIA = 200
const RAIO_DUPLICATA_METROS = 25
const TIPOS_FOTO = new Set(['image/jpeg', 'image/png', 'image/webp'])

const PASTA_FOTOS = process.env.FOTOS_DIR || path.join(process.cwd(), 'data', 'fotos')

function segredo() {
  return process.env.SESSION_SECRET || ''
}

async function contarPorIp(ipHash) {
  const { rows } = await pool.query(
    `select count(*)::int as total from reportes
      where ip_hash = $1 and criado_em > now() - interval '24 hours'`,
    [ipHash]
  )
  return rows[0].total
}

async function contarDoDia() {
  const { rows } = await pool.query(
    `select count(*)::int as total from reportes where criado_em > now() - interval '24 hours'`
  )
  return rows[0].total
}

async function vagasProximas(lat, lon) {
  const { rows } = await pool.query(
    `select id, tipo, lat, lon, endereco from vagas
      where lat between $1 and $2 and lon between $3 and $4`,
    [lat - 0.001, lat + 0.001, lon - 0.001, lon + 0.001]
  )
  return rows
}

async function reportesPendentesProximos(lat, lon) {
  const { rows } = await pool.query(
    `select id, tipo, lat, lon from reportes
      where status = 'pendente' and lat between $1 and $2 and lon between $3 and $4`,
    [lat - 0.001, lat + 0.001, lon - 0.001, lon + 0.001]
  )
  return rows
}

export async function registerReportes(app) {
  fs.mkdirSync(PASTA_FOTOS, { recursive: true })

  app.post('/api/reportes', async (request, reply) => {
    const campos = {}
    let fotoBuffer = null
    let fotoExt = null

    if (request.isMultipart()) {
      for await (const parte of request.parts()) {
        if (parte.type === 'file') {
          if (!parte.filename) continue
          if (!TIPOS_FOTO.has(parte.mimetype)) {
            reply.code(400)
            return { erro: 'A foto precisa ser JPG, PNG ou WebP.' }
          }
          const buffer = await parte.toBuffer()
          if (parte.file.truncated || buffer.length > 4 * 1024 * 1024) {
            reply.code(413)
            return { erro: 'A foto passou de 4 MB.' }
          }
          if (!imagemValida(buffer, parte.mimetype)) {
            reply.code(400)
            return { erro: 'O arquivo enviado não é uma imagem JPG, PNG ou WebP de verdade.' }
          }
          fotoBuffer = buffer
          fotoExt = parte.mimetype.split('/')[1].replace('jpeg', 'jpg')
        } else {
          campos[parte.fieldname] = parte.value
        }
      }
    } else {
      Object.assign(campos, request.body || {})
    }

    // campo armadilha: humano nao ve, bot preenche
    if (String(campos.site || '').trim() !== '') {
      reply.code(400)
      return { erro: 'Não foi possível registrar o reporte.' }
    }

    const { valido, erros, dados } = validarReporte(campos)
    if (!valido) {
      reply.code(400)
      return { erro: erros[0], erros }
    }

    const ipHash = hashIp(request.ip, segredo())

    if ((await contarPorIp(ipHash)) >= LIMITE_POR_IP) {
      reply.code(429)
      return { erro: 'Você já enviou 5 indicações hoje. Tente novamente amanhã.' }
    }
    if ((await contarDoDia()) >= LIMITE_GLOBAL_DIA) {
      reply.code(429)
      return { erro: 'Muitas indicações hoje. Tente novamente amanhã.' }
    }

    const ponto = { lat: dados.lat, lon: dados.lon, tipo: dados.tipo }
    const duplicataAtual = encontrarDuplicata(ponto, await vagasProximas(dados.lat, dados.lon), RAIO_DUPLICATA_METROS)
    if (duplicataAtual) {
      reply.code(409)
      return { erro: 'Já existe uma vaga cadastrada nesse ponto. Obrigado por conferir!' }
    }
    const duplicataPendente = encontrarDuplicata(
      ponto,
      await reportesPendentesProximos(dados.lat, dados.lon),
      RAIO_DUPLICATA_METROS
    )
    if (duplicataPendente) {
      reply.code(409)
      return { erro: 'Alguém já indicou uma vaga nesse ponto e ela está em análise.' }
    }

    let fotoCaminho = null
    if (fotoBuffer) {
      fotoCaminho = `${crypto.randomUUID()}.${fotoExt}`
      fs.writeFileSync(path.join(PASTA_FOTOS, fotoCaminho), fotoBuffer)
    }

    const { rows } = await pool.query(
      `insert into reportes (tipo, quantidade, endereco, referencia, comentario, lat, lon, foto_caminho, ip_hash)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning id`,
      [
        dados.tipo,
        dados.quantidade,
        dados.endereco || null,
        dados.referencia || null,
        String(campos.comentario || '').slice(0, 500) || null,
        dados.lat,
        dados.lon,
        fotoCaminho,
        ipHash
      ]
    )

    reply.code(201)
    return { ok: true, id: rows[0].id, mensagem: 'Indicação recebida. Ela aparece no mapa depois da conferência.' }
  })

  app.get('/api/admin/reportes', { preHandler: exigirLogin }, async (request) => {
    const status = request.query.status === 'aprovado' || request.query.status === 'rejeitado' ? request.query.status : 'pendente'
    const { rows } = await pool.query(
      `select id, tipo, quantidade, endereco, referencia, comentario, lat, lon,
              foto_caminho is not null as tem_foto, status, motivo, criado_em
         from reportes where status = $1 order by id`,
      [status]
    )
    return { reportes: rows }
  })

  app.post('/api/admin/reportes/:id/aprovar', { preHandler: exigirLogin }, async (request, reply) => {
    const id = Number(request.params.id)
    const { rows } = await pool.query(`select * from reportes where id = $1 and status = 'pendente'`, [id])
    if (!rows.length) {
      reply.code(404)
      return { erro: 'Reporte não encontrado ou já decidido.' }
    }
    const r = rows[0]

    const vaga = await pool.query(
      `insert into vagas (tipo, quantidade, endereco, referencia, lat, lon, fonte, status, verificado_em)
       values ($1, $2, $3, $4, $5, $6, 'reporte_usuario', 'verificada', current_date)
       returning id`,
      [r.tipo, r.quantidade, r.endereco, r.referencia, r.lat, r.lon]
    )
    await pool.query(
      `update reportes set status = 'aprovado', decidido_em = now(), vaga_id = $1 where id = $2`,
      [vaga.rows[0].id, id]
    )
    return { ok: true, vaga_id: vaga.rows[0].id }
  })

  app.post('/api/admin/reportes/:id/rejeitar', { preHandler: exigirLogin }, async (request, reply) => {
    const id = Number(request.params.id)
    const motivo = String(request.body?.motivo || '').slice(0, 300)
    const { rowCount } = await pool.query(
      `update reportes set status = 'rejeitado', decidido_em = now(), motivo = $1
        where id = $2 and status = 'pendente'`,
      [motivo || 'sem motivo informado', id]
    )
    if (rowCount === 0) {
      reply.code(404)
      return { erro: 'Reporte não encontrado ou já decidido.' }
    }
    return { ok: true }
  })

  app.get('/api/admin/reportes/:id/foto', { preHandler: exigirLogin }, async (request, reply) => {
    const id = Number(request.params.id)
    const { rows } = await pool.query('select foto_caminho from reportes where id = $1', [id])
    if (!rows.length || !rows[0].foto_caminho) {
      reply.code(404)
      return { erro: 'Sem foto.' }
    }
    const arquivo = path.join(PASTA_FOTOS, rows[0].foto_caminho)
    if (!fs.existsSync(arquivo)) {
      reply.code(404)
      return { erro: 'Foto não encontrada no disco.' }
    }
    const extensao = path.extname(arquivo).slice(1)
    reply.type(`image/${extensao === 'jpg' ? 'jpeg' : extensao}`)
    return reply.send(fs.createReadStream(arquivo))
  })
}
