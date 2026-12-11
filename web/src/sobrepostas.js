// Duas vagas legitimas no mesmo ponto (uma PCD e uma de idoso na mesma calcada)
// ficam com o pino exatamente sobreposto e o de baixo fica inacessivel ao toque.
// Aqui a sobreposicao e resolvida so na renderizacao: o dado gravado nao muda,
// e o deslocamento e pequeno o bastante para nao mentir sobre o local.
const RAIO_PADRAO = 0.00012 // cerca de 12 metros

export function separarSobrepostas(features, raioGraus = RAIO_PADRAO) {
  if (!Array.isArray(features)) return []

  const chaveDe = (f) => {
    const [lon, lat] = f.geometry.coordinates
    return `${lat.toFixed(5)},${lon.toFixed(5)}`
  }

  const grupos = new Map()
  for (const f of features) {
    const chave = chaveDe(f)
    if (!grupos.has(chave)) grupos.set(chave, [])
    grupos.get(chave).push(f)
  }

  const resultado = []
  for (const f of features) {
    const [lon, lat] = f.geometry.coordinates
    const grupo = grupos.get(chaveDe(f))

    let novoLon = lon
    let novoLat = lat

    if (grupo.length > 1) {
      const posicao = grupo.indexOf(f)
      const angulo = (2 * Math.PI * posicao) / grupo.length
      novoLon = lon + Math.cos(angulo) * raioGraus
      novoLat = lat + Math.sin(angulo) * raioGraus
    }

    resultado.push({
      ...f,
      geometry: { ...f.geometry, coordinates: [novoLon, novoLat] }
    })
  }

  return resultado
}
