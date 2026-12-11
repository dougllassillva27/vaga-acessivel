import assert from 'node:assert/strict'
import test from 'node:test'
import { separarSobrepostas } from '../web/src/sobrepostas.js'

const ponto = (id, lat, lon) => ({
  type: 'Feature',
  properties: { id },
  geometry: { type: 'Point', coordinates: [lon, lat] }
})

test('vaga sozinha nao se move', () => {
  const [saida] = separarSobrepostas([ponto(1, -29.68, -51.05)])
  assert.deepEqual(saida.geometry.coordinates, [-51.05, -29.68])
})

test('duas vagas no mesmo ponto ficam separadas', () => {
  const saida = separarSobrepostas([ponto(1, -29.6784, -51.0577), ponto(2, -29.6784, -51.0577)])
  const [a, b] = saida.map((f) => f.geometry.coordinates)
  const distancia = Math.hypot(a[0] - b[0], a[1] - b[1])
  assert.ok(distancia > 0.0001, 'as duas precisam sair de cima uma da outra')
  assert.equal(saida.length, 2)
})

test('tres vagas no mesmo ponto formam triangulo, sem repetir posicao', () => {
  const saida = separarSobrepostas([
    ponto(1, -29.6784, -51.0577),
    ponto(2, -29.6784, -51.0577),
    ponto(3, -29.6784, -51.0577)
  ])
  const posicoes = new Set(saida.map((f) => f.geometry.coordinates.map((n) => n.toFixed(6)).join(',')))
  assert.equal(posicoes.size, 3)
})

test('deslocamento e pequeno o suficiente para nao mudar o local', () => {
  const original = [-51.0577, -29.6784]
  const saida = separarSobrepostas([ponto(1, -29.6784, -51.0577), ponto(2, -29.6784, -51.0577)])
  for (const f of saida) {
    const [lon, lat] = f.geometry.coordinates
    // 0.00012 grau e cerca de 12 m
    assert.ok(Math.abs(lon - original[0]) <= 0.0002)
    assert.ok(Math.abs(lat - original[1]) <= 0.0002)
  }
})

test('nao altera o objeto original nem as propriedades', () => {
  const entrada = [ponto(7, -29.68, -51.05), ponto(8, -29.68, -51.05)]
  const copia = JSON.parse(JSON.stringify(entrada))
  const saida = separarSobrepostas(entrada)
  assert.deepEqual(entrada, copia, 'a entrada precisa ficar intacta')
  assert.deepEqual(
    saida.map((f) => f.properties.id),
    [7, 8]
  )
})

test('lida com lista vazia e valor invalido', () => {
  assert.deepEqual(separarSobrepostas([]), [])
  assert.deepEqual(separarSobrepostas(null), [])
})
