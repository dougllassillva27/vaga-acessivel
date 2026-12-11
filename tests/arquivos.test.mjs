import assert from 'node:assert/strict'
import test from 'node:test'
import { imagemValida } from '../src/arquivos.js'

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)])
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)])
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(20)])
const html = Buffer.from('<html><script>alert(1)</script></html>')

test('aceita as assinaturas reais de cada formato', () => {
  assert.equal(imagemValida(jpeg, 'image/jpeg'), true)
  assert.equal(imagemValida(png, 'image/png'), true)
  assert.equal(imagemValida(webp, 'image/webp'), true)
})

test('recusa arquivo que nao e imagem mesmo com mimetype de imagem', () => {
  assert.equal(imagemValida(html, 'image/jpeg'), false)
  assert.equal(imagemValida(html, 'image/png'), false)
  assert.equal(imagemValida(Buffer.from('GIF89a............'), 'image/webp'), false)
})

test('recusa mimetype desconhecido e buffer vazio ou curto', () => {
  assert.equal(imagemValida(png, 'image/gif'), false)
  assert.equal(imagemValida(Buffer.alloc(0), 'image/png'), false)
  assert.equal(imagemValida(Buffer.from([0xff, 0xd8]), 'image/jpeg'), false)
  assert.equal(imagemValida(null, 'image/png'), false)
})

test('nao confunde jpeg com png nem vice-versa', () => {
  assert.equal(imagemValida(jpeg, 'image/png'), false)
  assert.equal(imagemValida(png, 'image/jpeg'), false)
})
