import assert from 'node:assert/strict'
import test from 'node:test'
import {
  dentroDaArea,
  distanciaMetros,
  encontrarDuplicata,
  hashIp,
  validarReporte
} from '../src/geo.js'

const CENTRO_CAMPO_BOM = { lat: -29.6795, lon: -51.0583 }
const CENTRO_SAPIRANGA = { lat: -29.6381, lon: -51.0065 }

test('area aceita os dois municipios e recusa o resto', () => {
  assert.equal(dentroDaArea(CENTRO_CAMPO_BOM.lat, CENTRO_CAMPO_BOM.lon), true)
  assert.equal(dentroDaArea(CENTRO_SAPIRANGA.lat, CENTRO_SAPIRANGA.lon), true)
  assert.equal(dentroDaArea(-23.55, -46.63), false, 'Sao Paulo deve ser recusado')
  assert.equal(dentroDaArea(-30.02, -51.23), false, 'Porto Alegre deve ser recusado')
  assert.equal(dentroDaArea(Number.NaN, -51), false, 'NaN deve ser recusado')
})

test('distancia em metros bate com a ordem de grandeza', () => {
  const d = distanciaMetros({ lat: -29.6795, lon: -51.0583 }, { lat: -29.6795, lon: -51.0573 })
  assert.ok(d > 90 && d < 110, `esperado cerca de 96 m, veio ${d.toFixed(1)}`)
  assert.equal(Math.round(distanciaMetros(CENTRO_CAMPO_BOM, CENTRO_CAMPO_BOM)), 0)
})

test('duplicata e barrada abaixo de 25 m e liberada acima', () => {
  const vagas = [{ tipo: 'pcd', lat: -29.6795, lon: -51.0583 }]
  const perto = { tipo: 'pcd', lat: -29.6796, lon: -51.0583 }
  const longe = { tipo: 'pcd', lat: -29.6801, lon: -51.0583 }

  assert.ok(encontrarDuplicata(perto, vagas), '11 m deve ser duplicata')
  assert.equal(encontrarDuplicata(longe, vagas), null, '66 m nao deve ser duplicata')
})

test('tipo diferente no mesmo ponto continua sendo duplicata de local', () => {
  const vagas = [{ tipo: 'pcd', lat: -29.6795, lon: -51.0583 }]
  const mesmoPonto = { tipo: 'idoso', lat: -29.6795, lon: -51.0583 }
  assert.ok(encontrarDuplicata(mesmoPonto, vagas))
})

test('hash de IP e estavel, nao reversivel e depende do segredo', () => {
  const a = hashIp('203.0.113.10', 'segredo-1')
  const b = hashIp('203.0.113.10', 'segredo-1')
  const c = hashIp('203.0.113.10', 'segredo-2')
  const d = hashIp('203.0.113.11', 'segredo-1')

  assert.equal(a, b, 'mesmo IP e mesmo segredo devem gerar o mesmo hash')
  assert.notEqual(a, c, 'segredo diferente muda o hash')
  assert.notEqual(a, d, 'IP diferente muda o hash')
  assert.equal(a.length, 32)
  assert.ok(!a.includes('189'), 'hash nao pode conter o IP')
})

test('validacao aceita reporte completo e recusa os invalidos', () => {
  const bom = validarReporte({
    tipo: 'pcd',
    quantidade: 2,
    lat: CENTRO_CAMPO_BOM.lat,
    lon: CENTRO_CAMPO_BOM.lon,
    endereco: 'Avenida Brasil',
    referencia: 'em frente ao mercado'
  })
  assert.equal(bom.valido, true, bom.erros.join(' | '))

  assert.equal(validarReporte({ tipo: 'gestante', lat: -29.68, lon: -51.05 }).valido, false)
  assert.equal(validarReporte({ tipo: 'pcd', quantidade: 0, lat: -29.68, lon: -51.05 }).valido, false)
  assert.equal(validarReporte({ tipo: 'pcd', quantidade: 99, lat: -29.68, lon: -51.05 }).valido, false)
  assert.equal(validarReporte({ tipo: 'pcd' }).valido, false, 'sem coordenada deve falhar')

  const fora = validarReporte({ tipo: 'pcd', lat: -23.55, lon: -46.63 })
  assert.equal(fora.valido, false)
  assert.ok(fora.erros[0].includes('fora de Sapiranga'))
})

test('validacao barra texto gigante', () => {
  const r = validarReporte({
    tipo: 'pcd',
    lat: CENTRO_SAPIRANGA.lat,
    lon: CENTRO_SAPIRANGA.lon,
    endereco: 'x'.repeat(201)
  })
  assert.equal(r.valido, false)
})
