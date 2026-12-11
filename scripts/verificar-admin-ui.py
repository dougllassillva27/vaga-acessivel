import subprocess
import json
import pathlib
import tempfile
import os

ALVO = 'http://127.0.0.1:9222'
URL_ADMIN = os.environ.get('VAGA_URL', 'http://127.0.0.1:8400').rstrip('/') + '/admin'
RAIZ = pathlib.Path(__file__).resolve().parent.parent
senha = (RAIZ / '.senha-admin').read_text().strip()

aba = json.loads(subprocess.run(
    ['curl', '-s', '-X', 'PUT', f'{ALVO}/json/new?{URL_ADMIN}'],
    capture_output=True, text=True, timeout=20).stdout)

script = pathlib.Path(tempfile.gettempdir()) / 'vaga-admin-ui.mjs'
script.write_text("""
const SENHA = process.env.SENHA_ADMIN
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

for (let i = 0; i < 80; i++) {
  if (await avaliar("!!document.querySelector('#senha')")) break
  await new Promise((r) => setTimeout(r, 300))
}

// Digita de verdade pelo protocolo: React controlled nao aceita value via JS.
await avaliar("document.querySelector('#senha').focus()")
await enviar('Input.insertText', { text: SENHA })
await new Promise((r) => setTimeout(r, 400))
const preenchido = await avaliar("document.querySelector('#senha').value.length")
console.log('caracteres digitados :', preenchido)
await avaliar("document.querySelector('form button[type=submit]').click()")

for (let i = 0; i < 60; i++) {
  if (await avaliar("!!document.querySelector('.admin-lista')")) break
  await new Promise((r) => setTimeout(r, 400))
}

const logado = await avaliar("!document.querySelector('#senha')")
const totalVagas = await avaliar("document.querySelectorAll('.admin-lista')[0]?.querySelectorAll('li').length || 0")
const botoesEditar = await avaliar("Array.from(document.querySelectorAll('button')).filter(b => b.innerText.trim() === 'Editar').length")
console.log('login efetuado       :', logado)
console.log('botoes Editar na tela:', botoesEditar)

await avaliar("Array.from(document.querySelectorAll('button')).find(b => b.innerText.trim() === 'Editar').click()")
await new Promise((r) => setTimeout(r, 1200))

const endereco = await avaliar("document.querySelector('#endereco')?.value || ''")
const tipo = await avaliar("document.querySelector('#tipo')?.value || ''")
const rotuloSalvar = await avaliar("document.querySelector('form button[type=submit]')?.innerText.trim() || ''")
const temCancelar = await avaliar("Array.from(document.querySelectorAll('button')).some(b => b.innerText.includes('Cancelar'))")
const aviso = await avaliar("document.querySelector('.aviso')?.innerText.trim() || ''")
const marcador = await avaliar("document.querySelectorAll('.maplibregl-marker').length")

console.log('campo endereco       :', JSON.stringify(endereco))
console.log('campo tipo           :', tipo)
console.log('botao do formulario  :', JSON.stringify(rotuloSalvar))
console.log('botao cancelar       :', temCancelar)
console.log('aviso                :', JSON.stringify(aviso.slice(0, 70)))
console.log('marcador no mapa     :', marcador)

await avaliar("Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Cancelar')).click()")
await new Promise((r) => setTimeout(r, 800))
console.log('apos cancelar        :', JSON.stringify(await avaliar("document.querySelector('form button[type=submit]')?.innerText.trim() || ''")))
ws.close()
""" % json.dumps(aba['webSocketDebuggerUrl']))

ambiente = dict(os.environ, SENHA_ADMIN=senha)
resultado = subprocess.run(['node', str(script)], capture_output=True, text=True, timeout=300, env=ambiente)
print(resultado.stdout.strip() or resultado.stderr.strip()[-400:])
