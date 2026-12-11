import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const CHAVE = process.env.STREETVIEW_API_KEY
const RAIZ = process.cwd()
const CACHE = path.join(RAIZ, 'data', 'streetview')
const INDICE = path.join(CACHE, 'indice.json')
const MAX_POR_EXECUCAO = Number(process.env.MAX_POR_EXECUCAO || 200)
const FOV = Number(process.env.FOV || 75)
const HEADINGS = (process.env.HEADINGS || '0,90,180,270').split(',').map(Number)

if (!CHAVE) {
  console.error('STREETVIEW_API_KEY ausente. Node: export STREETVIEW_API_KEY=... antes de rodar.')
  process.exit(1)
}

fs.mkdirSync(CACHE, { recursive: true })

const lerIndice = () => (fs.existsSync(INDICE) ? JSON.parse(fs.readFileSync(INDICE, 'utf8')) : {})
const indice = lerIndice()

function idDoArquivo(panoid, heading) {
  return crypto.createHash('sha1').update(`${panoid}:${heading}:${FOV}`).digest('hex').slice(0, 16)
}

async function metadados(lat, lon) {
  const url = `https://maps.googleapis.com/maps/api/streetview/metadata?location=${lat},${lon}&key=${CHAVE}`
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) })
  return r.json()
}

async function baixarImagem(panoid, heading) {
  const id = idDoArquivo(panoid, heading)
  const arquivo = path.join(CACHE, `${id}.jpg`)
  if (fs.existsSync(arquivo)) return { arquivo, cacheado: true }

  const url =
    `https://maps.googleapis.com/maps/api/streetview?size=640x640&pano=${panoid}` +
    `&heading=${heading}&fov=${FOV}&key=${CHAVE}`
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) })
  if (!r.ok) throw new Error(`imagem HTTP ${r.status}`)
  const buffer = Buffer.from(await r.arrayBuffer())
  fs.writeFileSync(arquivo, buffer)
  return { arquivo, cacheado: false }
}

const pontos = JSON.parse(fs.readFileSync(process.argv[2] || 'data/pontos.json', 'utf8'))
let requisicoes = 0

for (const ponto of pontos) {
  if (requisicoes >= MAX_POR_EXECUCAO) {
    console.log(`limite de ${MAX_POR_EXECUCAO} requisicoes atingido nesta execucao`)
    break
  }

  const meta = await metadados(ponto.lat, ponto.lon)
  requisicoes += 1

  if (meta.status !== 'OK') {
    console.log(`sem pano em ${ponto.lat},${ponto.lon}: ${meta.status} ${meta.error_message || ''}`.trim())
    continue
  }

  const panoid = meta.pano_id
  if (indice[panoid]) {
    console.log(`pano ${panoid} ja coletado em ${indice[panoid].coletado_em}`)
    continue
  }

  const registros = { panoid, lat: meta.location.lat, lon: meta.location.lng, data_pano: meta.date, imagens: [] }

  for (const heading of HEADINGS) {
    if (requisicoes >= MAX_POR_EXECUCAO) break
    try {
      const { arquivo, cacheado } = await baixarImagem(panoid, heading)
      if (!cacheado) requisicoes += 1
      registros.imagens.push({ heading, fov: FOV, arquivo: path.relative(RAIZ, arquivo) })
    } catch (erro) {
      console.log(`falha na imagem ${panoid} heading ${heading}: ${erro.message}`)
    }
  }

  registros.coletado_em = new Date().toISOString()
  indice[panoid] = registros
  fs.writeFileSync(INDICE, JSON.stringify(indice, null, 2))
  console.log(`pano ${panoid} coletado (${registros.imagens.length} imagens)`)
}

console.log(`requisicoes nesta execucao: ${requisicoes}`)
console.log(`panos no indice: ${Object.keys(indice).length}`)
