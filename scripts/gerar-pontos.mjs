import fs from 'node:fs'

const PASSO_METROS = Number(process.env.PASSO_METROS || 20)

const TRECHOS = [
  { nome: 'Av. João Corrêa (oeste)', de: [-29.637386, -51.010484], ate: [-29.638144, -51.006475] },
  { nome: 'Av. João Corrêa (leste)', de: [-29.638144, -51.006475], ate: [-29.63797, -51.002141] }
]

const distancia = (a, b) => {
  const R = 6371000
  const rad = (g) => (g * Math.PI) / 180
  const dLat = rad(b[0] - a[0])
  const dLon = rad(b[1] - a[1])
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

const pontos = []

for (const trecho of TRECHOS) {
  const [lat1, lon1] = trecho.de
  const [lat2, lon2] = trecho.ate
  const url =
    `https://router.project-osrm.org/route/v1/driving/${lon1},${lat1};${lon2},${lat2}` +
    '?geometries=geojson&overview=full&steps=false'
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) })
  const dados = await r.json()
  if (!dados.routes?.length) {
    console.log(`sem rota para ${trecho.nome}`)
    continue
  }

  const linha = dados.routes[0].geometry.coordinates.map(([lon, lat]) => [lat, lon])
  let acumulado = 0
  let ultimo = linha[0]

  for (let i = 1; i < linha.length; i += 1) {
    acumulado += distancia(ultimo, linha[i])
    if (acumulado >= PASSO_METROS) {
      pontos.push({ lat: Number(linha[i][0].toFixed(6)), lon: Number(linha[i][1].toFixed(6)), trecho: trecho.nome })
      acumulado = 0
      ultimo = linha[i]
    }
  }
  console.log(`${trecho.nome}: ${dados.routes[0].distance.toFixed(0)} m de via`)
}

fs.mkdirSync('data', { recursive: true })
fs.writeFileSync('data/pontos.json', JSON.stringify(pontos, null, 2) + '\n')
console.log(`pontos gerados: ${pontos.length} (passo de ${PASSO_METROS} m)`)
console.log(`estimativa de imagens com 4 headings: ${pontos.length * 4}`)
