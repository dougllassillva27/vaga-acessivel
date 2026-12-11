import assert from 'node:assert/strict'
import test from 'node:test'
import { escaparHtml } from '../web/src/escape.js'

test('escapa os cinco caracteres perigosos de HTML', () => {
  assert.equal(escaparHtml('<script>'), '&lt;script&gt;')
  assert.equal(escaparHtml('a & b'), 'a &amp; b')
  assert.equal(escaparHtml('"aspas"'), '&quot;aspas&quot;')
  assert.equal(escaparHtml("'simples'"), '&#39;simples&#39;')
})

test('neutraliza payload de XSS armazenado', () => {
  const ataque = '<img src=x onerror="alert(1)">'
  const saida = escaparHtml(ataque)
  assert.ok(!saida.includes('<img'), 'nao pode sobrar tag de imagem')
  assert.ok(!saida.includes('onerror="'), 'aspas do atributo precisam ser escapadas')
  assert.equal(saida, '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;')
})

test('neutraliza fechamento de tag dentro do balao', () => {
  const ataque = '</div><script>fetch("/api/admin/vagas")</script>'
  const saida = escaparHtml(ataque)
  assert.ok(!saida.includes('</div>'))
  assert.ok(!saida.includes('<script>'))
})

test('preserva texto normal e trata nulos', () => {
  assert.equal(escaparHtml('Avenida João Corrêa, 793'), 'Avenida João Corrêa, 793')
  assert.equal(escaparHtml(null), '')
  assert.equal(escaparHtml(undefined), '')
  assert.equal(escaparHtml(0), '0')
  assert.equal(escaparHtml(12), '12')
})
