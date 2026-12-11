import { verificarSenha, criarToken, tokenValido, cookieDaRequisicao, nomeDoCookie, exigirLogin } from './auth.js'
import { pool } from './db.js'
import { dentroDaArea } from './geo.js'

const MAX_TENTATIVAS = 5
const JANELA_MS = 15 * 60 * 1000
const tentativas = new Map()
const cacheBusca = new Map()
const JANELA_CACHE_MS = 10 * 60 * 1000

function bloqueado(ip) {
  const registro = tentativas.get(ip)
  if (!registro) return false
  if (Date.now() > registro.ate) {
    tentativas.delete(ip)
    return false
  }
  return registro.total >= MAX_TENTATIVAS
}

function registrarFalha(ip) {
  const registro = tentativas.get(ip) || { total: 0, ate: Date.now() + JANELA_MS }
  registro.total += 1
  tentativas.set(ip, registro)
}

const OPCOES_COOKIE = {
  httpOnly: true,
  sameSite: 'lax',
  secure: true,
  path: '/',
  maxAge: 7 * 24 * 60 * 60
}

export async function registerAdmin(app) {
  app.post('/api/admin/login', async (request, reply) => {
    const ip = request.ip
    if (bloqueado(ip)) {
      reply.code(429)
      return { erro: 'Muitas tentativas. Aguarde 15 minutos.' }
    }

    const senha = String(request.body?.senha || '')
    const hashConfigurado = process.env.ADMIN_PASSWORD_HASH

    if (!hashConfigurado) {
      reply.code(500)
      return { erro: 'Painel sem senha configurada.' }
    }

    if (!senha || !verificarSenha(senha, hashConfigurado)) {
      registrarFalha(ip)
      reply.code(401)
      return { erro: 'Senha incorreta.' }
    }

    tentativas.delete(ip)
    reply.setCookie(nomeDoCookie, criarToken(), OPCOES_COOKIE)
    return { logado: true }
  })

  app.post('/api/admin/logout', async (request, reply) => {
    reply.clearCookie(nomeDoCookie, { path: '/' })
    return { logado: false }
  })

  app.get('/api/admin/sessao', async (request) => {
    return { logado: tokenValido(cookieDaRequisicao(request)) }
  })

  app.get('/api/admin/buscar', { preHandler: exigirLogin }, async (request, reply) => {
    const termo = String(request.query.q || '').trim()
    if (termo.length < 4) {
      reply.code(400)
      return { erro: 'Digite pelo menos 4 caracteres do endereço.' }
    }

    const chave = termo.toLowerCase()
    const emCache = cacheBusca.get(chave)
    if (emCache && Date.now() - emCache.quando < JANELA_CACHE_MS) return { resultados: emCache.dados }

    const url =
      'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=br' +
      '&viewbox=-51.10,-29.58,-50.95,-29.75&bounded=1' +
      `&q=${encodeURIComponent(termo)}`

    try {
      const resposta = await fetch(url, {
        headers: { 'User-Agent': 'vaga-acessivel/0.2 (projeto comunitario de vagas PCD)' },
        signal: AbortSignal.timeout(12000)
      })
      const lista = await resposta.json()
      const resultados = lista.map((item) => ({
        nome: item.display_name,
        lat: Number(item.lat),
        lon: Number(item.lon)
      }))
      cacheBusca.set(chave, { quando: Date.now(), dados: resultados })
      return { resultados }
    } catch (erro) {
      request.log.error({ err: erro.message }, 'falha na busca de endereco')
      reply.code(502)
      return { erro: 'Busca de endereço indisponível agora. Marque o ponto no mapa.' }
    }
  })

  app.get('/api/admin/reverso', { preHandler: exigirLogin }, async (request, reply) => {
    const lat = Number(request.query.lat)
    const lon = Number(request.query.lon)

    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      reply.code(400)
      return { erro: 'Coordenada invalida.' }
    }

    const chave = `rev:${lat.toFixed(5)},${lon.toFixed(5)}`
    const emCache = cacheBusca.get(chave)
    if (emCache && Date.now() - emCache.quando < JANELA_CACHE_MS) {
      return { endereco: emCache.dados }
    }

    const url =
      'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1' +
      `&lat=${lat}&lon=${lon}`

    try {
      const resposta = await fetch(url, {
        headers: { 'User-Agent': 'vaga-acessivel/0.2 (projeto comunitario de vagas PCD)' },
        signal: AbortSignal.timeout(12000)
      })
      const dados = await resposta.json()
      const a = dados.address || {}
      const rua = a.road || a.pedestrian || a.footway || a.path || ''
      const numero = a.house_number ? `, ${a.house_number}` : ''
      const bairro = a.suburb || a.neighbourhood || a.city_district || ''
      const cidade = a.city || a.town || a.village || ''
      // Em cidade pequena o "bairro" volta com o nome do municipio: nao repetir.
      const bairroUtil = bairro && bairro.toLowerCase() !== cidade.toLowerCase() ? bairro : ''
      const endereco = [
        `${rua}${numero}`.trim(),
        [bairroUtil, cidade].filter(Boolean).join(', ')
      ]
        .filter(Boolean)
        .join(' - ')

      const texto = (() => {
        if (endereco) return endereco
        // Ponto sem rua no OSM (area rural ou entre bairros): usa o comeco do
        // display_name, que ainda orienta quem vai conferir no local.
        const curto = String(dados.display_name || '')
          .split(',')
          .slice(0, 3)
          .join(', ')
          .trim()
        return curto
      })()
      if (!texto) {
        reply.code(404)
        return { erro: 'Sem endereco conhecido para este ponto.' }
      }

      cacheBusca.set(chave, { quando: Date.now(), dados: texto })
      return { endereco: texto }
    } catch (erro) {
      request.log.error({ err: erro.message }, 'falha no endereco reverso')
      reply.code(502)
      return { erro: 'Nao foi possivel descobrir o endereco deste ponto.' }
    }
  })

  app.get('/api/admin/vagas', { preHandler: exigirLogin }, async () => {
    const { rows } = await pool.query(
      `select id, tipo, quantidade, endereco, referencia, lat, lon, fonte, status, verificado_em
         from vagas order by id desc`
    )
    return { vagas: rows }
  })

  app.post('/api/admin/vagas', { preHandler: exigirLogin }, async (request, reply) => {
    const corpo = request.body || {}
    const tipo = corpo.tipo
    const quantidade = Number(corpo.quantidade || 1)
    const lat = Number(corpo.lat)
    const lon = Number(corpo.lon)

    if (tipo !== 'pcd' && tipo !== 'idoso') {
      reply.code(400)
      return { erro: 'Tipo deve ser pcd ou idoso.' }
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      reply.code(400)
      return { erro: 'Coordenada invalida. Clique no mapa para marcar o ponto.' }
    }
    if (!dentroDaArea(lat, lon)) {
      reply.code(400)
      return { erro: 'Ponto fora da area de Sapiranga e Campo Bom.' }
    }

    const { rows } = await pool.query(
      `insert into vagas (tipo, quantidade, endereco, referencia, lat, lon, fonte, status, verificado_em)
       values ($1, $2, $3, $4, $5, $6, 'manual', 'verificada', current_date)
       returning id, tipo, quantidade, endereco, referencia, lat, lon, fonte, status, verificado_em`,
      [tipo, quantidade, corpo.endereco || null, corpo.referencia || null, lat, lon]
    )
    reply.code(201)
    return { vaga: rows[0] }
  })

  app.patch('/api/admin/vagas/:id', { preHandler: exigirLogin }, async (request, reply) => {
    const id = Number(request.params.id)
    const corpo = request.body || {}
    const tipo = corpo.tipo
    const quantidade = Number(corpo.quantidade || 1)
    const lat = Number(corpo.lat)
    const lon = Number(corpo.lon)

    if (!Number.isInteger(id) || id <= 0) {
      reply.code(400)
      return { erro: 'Vaga invalida.' }
    }
    if (tipo !== 'pcd' && tipo !== 'idoso') {
      reply.code(400)
      return { erro: 'Tipo deve ser pcd ou idoso.' }
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      reply.code(400)
      return { erro: 'Coordenada invalida. Clique no mapa para marcar o ponto.' }
    }
    if (!dentroDaArea(lat, lon)) {
      reply.code(400)
      return { erro: 'Ponto fora da area de Sapiranga e Campo Bom.' }
    }

    // Corrigir no painel significa que a vaga foi conferida: volta a
    // verificada hoje, mesmo que estivesse marcada pela comunidade.
    const { rows } = await pool.query(
      `update vagas
          set tipo = $1, quantidade = $2, endereco = $3, referencia = $4,
              lat = $5, lon = $6, status = 'verificada', verificado_em = current_date
        where id = $7
        returning id, tipo, quantidade, endereco, referencia, lat, lon, fonte, status, verificado_em`,
      [tipo, quantidade, corpo.endereco || null, corpo.referencia || null, lat, lon, id]
    )

    if (!rows.length) {
      reply.code(404)
      return { erro: 'Vaga nao encontrada.' }
    }
    return { vaga: rows[0] }
  })

  app.delete('/api/admin/vagas/:id', { preHandler: exigirLogin }, async (request, reply) => {
    const id = Number(request.params.id)
    if (!Number.isInteger(id)) {
      reply.code(400)
      return { erro: 'Id invalido.' }
    }
    const { rowCount } = await pool.query('delete from vagas where id = $1', [id])
    if (rowCount === 0) {
      reply.code(404)
      return { erro: 'Vaga nao encontrada.' }
    }
    return { removida: id }
  })

  app.get('/api/admin/export', { preHandler: exigirLogin }, async (request, reply) => {
    const { rows } = await pool.query(
      `select tipo, quantidade, endereco, referencia, lat, lon, fonte, status, verificado_em
         from vagas where status <> 'removida' order by id`
    )
    const geojson = {
      type: 'FeatureCollection',
      gerado_em: new Date().toISOString(),
      features: rows.map((v) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [v.lon, v.lat] },
        properties: {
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
    reply.header('Content-Disposition', 'attachment; filename="vagas.geojson"')
    reply.type('application/geo+json')
    return geojson
  })
}
