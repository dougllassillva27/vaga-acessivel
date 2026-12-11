import subprocess
import json
import pathlib
import tempfile

ALVO = 'http://127.0.0.1:9222'
URL_APP = 'http://127.0.0.1:8400/?debug'

aba = json.loads(subprocess.run(
    ['curl', '-s', '-X', 'PUT', f'{ALVO}/json/new?{URL_APP}'],
    capture_output=True, text=True, timeout=20).stdout)

script = pathlib.Path(tempfile.gettempdir()) / 'vaga-vistas.mjs'
script.write_text("""
import { writeFileSync } from 'node:fs'
const ws = new WebSocket(%s)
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
const esperarMapa = async () => {
  for (let i = 0; i < 80; i++) {
    if (await avaliar("!!window.__mapa")) return true
    await new Promise((r) => setTimeout(r, 300))
  }
  return false
}
await esperarMapa()
await new Promise((r) => setTimeout(r, 6000))

const clicar = async (rotulo) => avaliar(`(() => {
  const b = Array.from(document.querySelectorAll('.filtros button')).find(x => x.innerText.trim() === ${JSON.stringify('ROTULO')}.replace('ROTULO', ${JSON.stringify(rotulo)}))
  if (!b) return false
  b.click(); return true
})()`)

console.log('botao Satelite existe :', await clicar('Satélite'))
await new Promise((r) => setTimeout(r, 7000))

const sat = {
  maxZoom: await avaliar("window.__mapa.getMaxZoom()"),
  temLayerVagas: await avaliar("!!window.__mapa.getLayer('vagas-ponto')"),
  vagasDesenhadas: await avaliar("window.__mapa.getLayer('vagas-ponto') ? window.__mapa.queryRenderedFeatures({layers:['vagas-ponto']}).length : -1"),
  tipoSource: await avaliar("window.__mapa.getStyle().sources.esri?.type || 'sem esri'"),
  zoom: await avaliar("window.__mapa.getZoom().toFixed(2)")
}
console.log('satelite              :', JSON.stringify(sat))

await avaliar("window.__mapa.jumpTo({ zoom: 18, center: [-51.0581, -29.6789] })")
await new Promise((r) => setTimeout(r, 6000))
const cap = await enviar('Page.captureScreenshot', { format: 'png' })
writeFileSync(process.env.SAIDA_CAPTURA || '/tmp/satelite-z18.png', Buffer.from(cap.result.data, 'base64'))
console.log('zoom no satelite      :', await avaliar("window.__mapa.getZoom().toFixed(2)"))

await clicar('Mapa')
await new Promise((r) => setTimeout(r, 6000))
const mapa = {
  maxZoom: await avaliar("window.__mapa.getMaxZoom()"),
  temLayerVagas: await avaliar("!!window.__mapa.getLayer('vagas-ponto')"),
  vagasDesenhadas: await avaliar("window.__mapa.getLayer('vagas-ponto') ? window.__mapa.queryRenderedFeatures({layers:['vagas-ponto']}).length : -1"),
  zoomPreservado: await avaliar("window.__mapa.getZoom().toFixed(2)")
}
console.log('voltou para mapa      :', JSON.stringify(mapa))
ws.close()
""" % json.dumps(aba['webSocketDebuggerUrl']))

print(subprocess.run(['node', str(script)], capture_output=True, text=True, timeout=300).stdout.strip())
