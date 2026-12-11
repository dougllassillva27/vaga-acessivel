import assert from 'node:assert/strict'
import test from 'node:test'
import { cidadeDaCoordenada, filtrarPorCidade } from '../web/src/cidades.js'

const ponto = (id, lat, lon) => ({
  type: 'Feature',
  properties: { id },
  geometry: { type: 'Point', coordinates: [lon, lat] }
})

// coordenadas reais do seed
const SAPIRANGA = ponto(8, -29.6466, -51.0087)
const CAMPO_BOM = ponto(5, -29.6840, -51.0670)

test('reconhece a cidade pela coordenada', () => {
  assert.equal(cidadeDaCoordenada(-51.0087, -29.6466), 'sapiranga')
  assert.equal(cidadeDaCoordenada(-51.0670, -29.6840), 'campo-bom')
})

test('ponto distante nao pertence a nenhuma cidade', () => {
  assert.equal(cidadeDaCoordenada(-30.0, -30.0), null)
})

test('coordenada invalida devolve null', () => {
  assert.equal(cidadeDaCoordenada(null, -29.6), null)
  assert.equal(cidadeDaCoordenada(undefined, -29.6), null)
})

test('filtra as vagas por cidade', () => {
  const lista = [SAPIRANGA, CAMPO_BOM]
  assert.equal(filtrarPorCidade(lista, 'sapiranga').length, 1)
  assert.equal(filtrarPorCidade(lista, 'campo-bom').length, 1)
  assert.equal(filtrarPorCidade(lista, 'sapiranga')[0].properties.id, 8)
  assert.equal(filtrarPorCidade(lista, 'campo-bom')[0].properties.id, 5)
})

test('todas devolve a lista inteira', () => {
  const lista = [SAPIRANGA, CAMPO_BOM]
  assert.equal(filtrarPorCidade(lista, 'todas').length, 2)
  assert.equal(filtrarPorCidade(lista, '').length, 2)
})

test('lista vazia ou invalida devolve array', () => {
  assert.deepEqual(filtrarPorCidade([], 'sapiranga'), [])
  assert.deepEqual(filtrarPorCidade(null, 'sapiranga'), [])
})

test('cidade sem vaga devolve lista vazia, sem quebrar', () => {
  assert.deepEqual(filtrarPorCidade([CAMPO_BOM], 'sapiranga'), [])
})
