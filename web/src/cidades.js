// Centro aproximado de cada cidade atendida. O ponto mais proximo decide a
// cidade da vaga; fora do limite, a vaga nao entra em nenhuma das duas.
export const CIDADES = [
  { id: 'todas', rotulo: 'Todas', centro: null },
  { id: 'sapiranga', rotulo: 'Sapiranga', centro: [-51.0065, -29.6381] },
  { id: 'campo-bom', rotulo: 'Campo Bom', centro: [-51.0594, -29.683] }
]

// Cerca de 4,5 km: as duas cidades ficam a aproximadamente 7 km uma da outra,
// entao o limite separa sem deixar buraco grande entre elas.
const LIMITE_GRAUS = 0.045

export function cidadeDaCoordenada(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null
  let melhor = null
  let menor = Infinity
  for (const cidade of CIDADES) {
    if (!cidade.centro) continue
    const [clon, clat] = cidade.centro
    const distancia = Math.hypot(lon - clon, lat - clat)
    if (distancia < menor) {
      menor = distancia
      melhor = cidade.id
    }
  }
  return menor <= LIMITE_GRAUS ? melhor : null
}

export function filtrarPorCidade(features, cidade) {
  if (!Array.isArray(features)) return []
  if (!cidade || cidade === 'todas') return features
  return features.filter((f) => {
    const [lon, lat] = f.geometry.coordinates
    return cidadeDaCoordenada(lon, lat) === cidade
  })
}
