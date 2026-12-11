import subprocess
import json
import pathlib

ALVO = 'http://127.0.0.1:9222'
URL_APP = 'http://127.0.0.1:8400/?debug'

aba = json.loads(subprocess.run(
    ['curl', '-s', '-X', 'PUT', f'{ALVO}/json/new?{URL_APP}'],
    capture_output=True, text=True, timeout=20).stdout)

script = pathlib.Path('/home/ubuntu/dodo/_bug-f5.mjs')
script.write_text("""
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

// espera o mapa existir
for (let i = 0; i < 80; i++) {
  if (await avaliar("!!window.__mapa")) break
  await new Promise((r) => setTimeout(r, 300))
}

// simula F5: recarrega e NAO toca em nada
await enviar('Page.enable')
await enviar('Page.reload', { ignoreCache: true })

for (let i = 0; i < 80; i++) {
  if (await avaliar("!!window.__mapa")) break
  await new Promise((r) => setTimeout(r, 300))
}
await new Promise((r) => setTimeout(r, 7000))

const semInteracao = {
  vagasNaTela: await avaliar("window.__mapa.getLayer('vagas-ponto') ? window.__mapa.queryRenderedFeatures({layers:['vagas-ponto']}).length : -1"),
  contadorLista: await avaliar("document.querySelector('.lista-vagas summary')?.innerText.trim() || ''"),
  rodape: await avaliar("document.querySelector('.rodape')?.innerText.trim().slice(0, 60) || ''")
}
console.log('apos recarregar, SEM clicar em nada:', JSON.stringify(semInteracao))

const clicar = (rotulo) => avaliar(`(() => {
  const b = Array.from(document.querySelectorAll('.filtros button')).find(x => x.innerText.trim() === ${JSON.stringify('ROTULO')}.replace('ROTULO', ${JSON.stringify(rotulo)}))
  if (!b) return false
  b.click(); return true
})()`)

for (const alvo of ['Sapiranga', 'Campo Bom', 'Todas']) {
  const clicou = await clicar(alvo)
  await new Promise((r) => setTimeout(r, 2500))
  const info = await avaliar(`(() => ({
    centro: window.__mapa.getCenter().toArray().map((n) => n.toFixed(3)).join(','),
    zoom: window.__mapa.getZoom().toFixed(1),
    vagas: window.__mapa.getLayer('vagas-ponto') ? window.__mapa.queryRenderedFeatures({layers:['vagas-ponto']}).length : -1,
    titulo: document.querySelector('.lista-vagas summary')?.innerText.trim() || ''
  }))()`)
  console.log(`clique ${alvo}: clicou=${clicou} ->`, JSON.stringify(info))
}
ws.close()
""" % json.dumps(aba['webSocketDebuggerUrl']))

print(subprocess.run(['node', str(script)], capture_output=True, text=True, timeout=300).stdout.strip())
