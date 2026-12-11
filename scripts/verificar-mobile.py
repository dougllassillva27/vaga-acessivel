import subprocess
import json
import pathlib

ALVO = 'http://127.0.0.1:9222'
URL_APP = 'http://127.0.0.1:8400/?debug'
SAIDA = '/home/ubuntu/dodo/_capturas/mobile-filtros.png'

aba = json.loads(subprocess.run(
    ['curl', '-s', '-X', 'PUT', f'{ALVO}/json/new?{URL_APP}'],
    capture_output=True, text=True, timeout=20).stdout)

js = """
import { writeFileSync } from 'node:fs'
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

await enviar('Emulation.setDeviceMetricsOverride', {
  width: 390, height: 844, deviceScaleFactor: 2, mobile: true
})

await enviar('Page.enable')
await enviar('Page.navigate', { url: __URL__ })

for (let i = 0; i < 90; i++) {
  if (await avaliar("!!window.__mapa")) break
  await new Promise((r) => setTimeout(r, 300))
}
await new Promise((r) => setTimeout(r, 8000))

const medidas = await avaliar(`(() => {
  const barra = document.querySelector('.filtros')
  const grupoTipo = document.querySelector('.barra-tipo')
  const select = document.querySelector('.select-cidade')
  const chips = document.querySelector('.chips-cidade')
  const retangulo = barra.getBoundingClientRect()
  const tipo = grupoTipo.getBoundingClientRect()
  const vista = document.querySelector('.barra-vista').getBoundingClientRect()
  return {
    alturaBarra: Math.round(retangulo.height),
    overflowHorizontal: document.documentElement.scrollWidth > window.innerWidth + 1,
    larguraPagina: document.documentElement.scrollWidth,
    janela: window.innerWidth,
    tipoNaPrimeiraLinha: Math.round(tipo.top),
    vistaNaSegundaLinha: Math.round(vista.top),
    selectVisivel: select ? getComputedStyle(select).display !== 'none' : false,
    chipsCidadeVisiveis: chips ? getComputedStyle(chips).display !== 'none' : false,
    zoom: window.__mapa.getZoom().toFixed(1),
    vagas: window.__mapa.getLayer('vagas-ponto') ? window.__mapa.queryRenderedFeatures({layers:['vagas-ponto']}).length : -1
  }
})()`)
console.log('mobile 390x844:', JSON.stringify(medidas))

const cap = await enviar('Page.captureScreenshot', { format: 'png' })
writeFileSync(__SAIDA__, Buffer.from(cap.result.data, 'base64'))
ws.close()
""".replace('__WS__', json.dumps(aba['webSocketDebuggerUrl'])) \
   .replace('__URL__', json.dumps(URL_APP)) \
   .replace('__SAIDA__', json.dumps(SAIDA))

script = pathlib.Path('/home/ubuntu/dodo/_mobile.mjs')
script.write_text(js)
print(subprocess.run(['node', str(script)], capture_output=True, text=True, timeout=300).stdout.strip())
print('captura:', pathlib.Path(SAIDA).exists(), pathlib.Path(SAIDA).stat().st_size if pathlib.Path(SAIDA).exists() else 0)
