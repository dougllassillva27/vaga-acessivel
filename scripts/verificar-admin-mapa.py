import subprocess
import json
import pathlib
import os

ALVO = 'http://127.0.0.1:9222'
URL_ADMIN = 'http://127.0.0.1:8400/admin?debug'
senha = pathlib.Path('/home/ubuntu/dodo/aplicacoes/estacionamentos/.senha-admin').read_text().strip()

aba = json.loads(subprocess.run(
    ['curl', '-s', '-X', 'PUT', f'{ALVO}/json/new?{URL_ADMIN}'],
    capture_output=True, text=True, timeout=20).stdout)

js = """
const SENHA = process.env.SENHA_ADMIN
const ws = new WebSocket(__WS__)
const pend = new Map(); let id = 1
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id) }
})
await new Promise((ok) => ws.addEventListener('open', ok))
const enviar = (method, params = {}) => new Promise((ok) => {
  const meu = id++; pend.set(meu, ok); ws.send(JSON.stringify({ id: meu, method, params }))
})
const avaliar = async (expr) => {
  const r = await enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
  if (r.result?.exceptionDetails) return 'ERRO: ' + r.result.exceptionDetails.text
  return r.result?.result?.value
}

for (let i = 0; i < 80; i++) {
  if (await avaliar("!!document.querySelector('#senha')")) break
  await new Promise((r) => setTimeout(r, 300))
}
await avaliar("document.querySelector('#senha').focus()")
await enviar('Input.insertText', { text: SENHA })
await new Promise((r) => setTimeout(r, 300))
await avaliar("document.querySelector('form button[type=submit]').click()")

for (let i = 0; i < 80; i++) {
  if (await avaliar("!!document.querySelector('.maplibregl-canvas')")) break
  await new Promise((r) => setTimeout(r, 400))
}
await new Promise((r) => setTimeout(r, 7000))

const estado = await avaliar(`(() => {
  const canvas = document.querySelector('.maplibregl-canvas')
  const mapa = window.__mapaAdmin
  return {
    canvas: !!canvas,
    vagasNaLista: document.querySelectorAll('.admin-lista li').length
  }
})()`)
console.log('painel:', JSON.stringify(estado))

// conta os pinos desenhados consultando a layer direto no mapa do painel
const pinos = await avaliar(`(() => {
  const alvos = window.__mapaAdmin
  if (!alvos) return 'mapa nao exposto'
  if (!alvos.getLayer('vagas-admin-ponto')) return 'layer ausente'
  return alvos.queryRenderedFeatures({ layers: ['vagas-admin-ponto'] }).length
})()`)
console.log('pinos de vaga no mapa do painel:', pinos)

// simula clique no mapa para ver se o endereco vem preenchido
const caixa = await avaliar(`(() => {
  const c = document.querySelector('.maplibregl-canvas').getBoundingClientRect()
  return { x: c.left + c.width / 2, y: c.top + c.height / 2 }
})()`)
if (caixa && caixa.x) {
  for (const tipo of ['mousePressed', 'mouseReleased']) {
    await enviar('Input.dispatchMouseEvent', { type: tipo, x: caixa.x, y: caixa.y, button: 'left', clickCount: 1 })
  }
  await new Promise((r) => setTimeout(r, 6000))
  const campos = await avaliar(`(() => ({
    busca: document.querySelector('#busca')?.value || '',
    endereco: document.querySelector('#endereco')?.value || '',
    dica: document.querySelector('.dica')?.innerText.trim() || ''
  }))()`)
  console.log('apos clicar no mapa:', JSON.stringify(campos))
}

ws.close()
""".replace('__WS__', json.dumps(aba['webSocketDebuggerUrl']))

script = pathlib.Path('/home/ubuntu/dodo/_admin-mapa.mjs')
script.write_text(js)
ambiente = dict(os.environ, SENHA_ADMIN=senha)
print(subprocess.run(['node', str(script)], capture_output=True, text=True, timeout=300, env=ambiente).stdout.strip())
