import { pool } from './db.js'
import { hashIp } from './geo.js'
import { exigirLogin } from './auth.js'
import {
  RELATOS_PARA_VERIFICAR,
  JANELA_SUMIU_DIAS,
  JANELA_OCUPADA_DIAS,
  LIMITE_SINALIZACOES_POR_DIA,
  deveMarcarEmVerificacao
} from './regras.js'

const segredo = () => process.env.SESSION_SECRET || ''

async function contarRelatosDistintos(vagaId) {
  const { rows } = await pool.query(
    `select count(distinct ip_hash)::int as total from sinalizacoes
      where vaga_id = $1 and tipo = 'sumiu'
        and criado_em > now() - ($2 || ' days')::interval`,
    [vagaId, JANELA_SUMIU_DIAS]
  )
  return rows[0].total
}

async function contarOcupada(vagaId) {
  const { rows } = await pool.query(
    `select count(*)::int as total from sinalizacoes
      where vaga_id = $1 and tipo = 'ocupada'
        and criado_em > now() - ($2 || ' days')::interval`,
    [vagaId, JANELA_OCUPADA_DIAS]
  )
  return rows[0].total
}

export async function registerSinalizacoes(app) {
  app.post('/api/vagas/:id/sinalizar', async (request, reply) => {
    const vagaId = Number(request.params.id)
    const tipo = request.body?.tipo

    if (!Number.isInteger(vagaId)) {
      reply.code(400)
      return { erro: 'Vaga inválida.' }
    }
    if (tipo !== 'sumiu' && tipo !== 'ocupada') {
      reply.code(400)
      return { erro: 'Informe o que aconteceu com a vaga.' }
    }

    const { rows: vaga } = await pool.query(
      'select id, status from vagas where id = $1 and status <> $2',
      [vagaId, 'removida']
    )
    if (!vaga.length) {
      reply.code(404)
      return { erro: 'Vaga não encontrada.' }
    }

    const ipHash = hashIp(request.ip, segredo())

    const { rows: doDia } = await pool.query(
      `select count(*)::int as total from sinalizacoes
        where ip_hash = $1 and criado_em > now() - interval '24 hours'`,
      [ipHash]
    )
    if (doDia[0].total >= LIMITE_SINALIZACOES_POR_DIA) {
      reply.code(429)
      return { erro: 'Muitos relatos hoje. Tente novamente amanhã.' }
    }

    const { rows: repetido } = await pool.query(
      `select 1 from sinalizacoes
        where vaga_id = $1 and ip_hash = $2 and tipo = $3
          and criado_em > now() - interval '24 hours' limit 1`,
      [vagaId, ipHash, tipo]
    )
    if (repetido.length) {
      return { ok: true, repetido: true, mensagem: 'Você já registrou isso para esta vaga hoje.' }
    }

    await pool.query('insert into sinalizacoes (vaga_id, tipo, ip_hash) values ($1, $2, $3)', [
      vagaId,
      tipo,
      ipHash
    ])

    let virouEmVerificacao = false
    if (tipo === 'sumiu' && vaga[0].status !== 'em_verificacao') {
      const distintos = await contarRelatosDistintos(vagaId)
      if (deveMarcarEmVerificacao(distintos)) {
        await pool.query(`update vagas set status = 'em_verificacao' where id = $1`, [vagaId])
        virouEmVerificacao = true
      }
    }

    const ocupadas = await contarOcupada(vagaId)

    return {
      ok: true,
      virou_em_verificacao: virouEmVerificacao,
      relatos_ocupada_30d: ocupadas,
      mensagem:
        tipo === 'sumiu'
          ? 'Obrigado. A vaga fica marcada para conferência quando houver mais relatos.'
          : 'Obrigado pelo relato. Ele aparece como contador de ocupação do mês.'
    }
  })

  app.get('/api/vagas/:id/sinalizacoes', async (request, reply) => {
    const vagaId = Number(request.params.id)
    if (!Number.isInteger(vagaId)) {
      reply.code(400)
      return { erro: 'Vaga inválida.' }
    }
    return {
      sumiu_90d: await contarRelatosDistintos(vagaId),
      ocupada_30d: await contarOcupada(vagaId)
    }
  })

  app.post('/api/admin/vagas/:id/reverificar', { preHandler: exigirLogin }, async (request, reply) => {
    const vagaId = Number(request.params.id)
    const { rowCount } = await pool.query(
      `update vagas set status = 'verificada', verificado_em = current_date where id = $1`,
      [vagaId]
    )
    if (rowCount === 0) {
      reply.code(404)
      return { erro: 'Vaga não encontrada.' }
    }
    await pool.query('delete from sinalizacoes where vaga_id = $1', [vagaId])
    return { ok: true }
  })
}
