import assert from 'node:assert/strict'
import test from 'node:test'
import {
  deveMarcarEmVerificacao,
  JANELA_OCUPADA_DIAS,
  JANELA_SUMIU_DIAS,
  LIMITE_SINALIZACOES_POR_DIA,
  RELATOS_PARA_VERIFICAR
} from '../src/regras.js'

test('uma vaga so vira em verificacao com tres relatos de pessoas diferentes', () => {
  assert.equal(deveMarcarEmVerificacao(0), false)
  assert.equal(deveMarcarEmVerificacao(1), false, 'um relato nao basta')
  assert.equal(deveMarcarEmVerificacao(2), false, 'dois relatos nao bastam')
  assert.equal(deveMarcarEmVerificacao(3), true)
  assert.equal(deveMarcarEmVerificacao(10), true)
})

test('limiares do dominio estao nos valores acordados', () => {
  assert.equal(RELATOS_PARA_VERIFICAR, 3)
  assert.equal(JANELA_SUMIU_DIAS, 90)
  assert.equal(JANELA_OCUPADA_DIAS, 30)
  assert.equal(LIMITE_SINALIZACOES_POR_DIA, 10)
})

test('relato em texto nao quebra a comparacao', () => {
  assert.equal(deveMarcarEmVerificacao('3'), true, 'valor do banco pode vir como string')
  assert.equal(deveMarcarEmVerificacao('2'), false)
  assert.equal(deveMarcarEmVerificacao(null), false)
  assert.equal(deveMarcarEmVerificacao(undefined), false)
})
