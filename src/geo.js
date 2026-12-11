import crypto from 'node:crypto'

export const AREA = { latMin: -29.75, latMax: -29.58, lonMin: -51.1, lonMax: -50.95 }

export function dentroDaArea(lat, lon) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= AREA.latMin &&
    lat <= AREA.latMax &&
    lon >= AREA.lonMin &&
    lon <= AREA.lonMax
  )
}

export function distanciaMetros(a, b) {
  const R = 6371000
  const rad = (g) => (g * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function hashIp(ip, segredo) {
  return crypto.createHmac('sha256', segredo || 'sem-segredo').update(String(ip)).digest('hex').slice(0, 32)
}

export function validarReporte(corpo) {
  const erros = []
  const tipo = corpo?.tipo
  const quantidade = Number(corpo?.quantidade ?? 1)
  const lat = Number(corpo?.lat)
  const lon = Number(corpo?.lon)
  const endereco = String(corpo?.endereco || '').trim()
  const referencia = String(corpo?.referencia || '').trim()

  if (tipo !== 'pcd' && tipo !== 'idoso') erros.push('Escolha o tipo da vaga.')
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 20) {
    erros.push('Quantidade deve ser entre 1 e 20.')
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) erros.push('Marque o ponto da vaga no mapa.')
  else if (!dentroDaArea(lat, lon)) erros.push('Este ponto está fora de Sapiranga e Campo Bom.')
  if (endereco.length > 200) erros.push('Endereço longo demais.')
  if (referencia.length > 200) erros.push('Referência longa demais.')

  return {
    valido: erros.length === 0,
    erros,
    dados: { tipo, quantidade, lat, lon, endereco, referencia }
  }
}

export function encontrarDuplicata(novoPonto, vagas, raioMetros = 25) {
  for (const vaga of vagas) {
    const ponto = { lat: Number(vaga.lat), lon: Number(vaga.lon) }
    if (vaga.tipo !== novoPonto.tipo) {
      // tipo diferente no mesmo ponto continua sendo duplicata de local
      if (distanciaMetros(ponto, novoPonto) < raioMetros) return vaga
      continue
    }
    if (distanciaMetros(ponto, novoPonto) < raioMetros) return vaga
  }
  return null
}
