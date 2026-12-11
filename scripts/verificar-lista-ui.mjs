// Prova o comportamento de abrir e fechar a lista no navegador real,
// via Chrome DevTools Protocol. Node 22 tem WebSocket global.
const ALVO = 'http://127.0.0.1:9222'
const URL_APP = 'http://127.0.0.1:8400/'

const aba = await fetch(`${ALVO}/json/new?${URL_APP}`, { method: 'PUT' }).then((r) => r.json())
console.log('aba criada:', aba.id, '| url:', aba.url)

const ws = new WebSocket(aba.webSocketDebuggerUrl)
const pendentes = new Map()
let proximoId = 1

ws.addEventListener('message', (evento) => {
  const msg = JSON.parse(evento.data)
  if (msg.id && pendentes.has(msg.id)) {
    pendentes.get(msg.id)(msg)
    pendentes.delete(msg.id)
  }
})

await new Promise((ok) => ws.addEventListener('open', ok))

function enviar(method, params = {}) {
  const id = proximoId++
  return new Promise((ok) => {
    pendentes.set(id, ok)
    ws.send(JSON.stringify({ id, method, params }))
  })
}

async function avaliar(expressao) {
  const r = await enviar('Runtime.evaluate', {
    expression: expressao,
    returnByValue: true,
    awaitPromise: true
  })
  if (r.result?.exceptionDetails) return undefined
  return r.result?.result?.value
}

let achou = false
for (let i = 0; i < 60; i++) {
  achou = await avaliar("!!document.querySelector('.lista-vagas summary')")
  if (achou) break
  await new Promise((r) => setTimeout(r, 300))
}

if (!achou) {
  console.log('URL atual:', await avaliar('location.href'))
  console.log('titulo:', await avaliar('document.title'))
  console.log('corpo:', (await avaliar('document.body.innerText') || '').slice(0, 200))
  console.log('RESULTADO: a pagina nao montou o app')
  ws.close()
  process.exit(1)
}

const antes = await avaliar("document.querySelector('.lista-vagas summary').innerText.trim()")
const abertoAntes = await avaliar("document.querySelector('.lista-vagas').open")
const setaExiste = await avaliar("!!document.querySelector('.lista-vagas .seta')")
const itensAntes = await avaliar("document.querySelectorAll('.lista-vagas ul li').length")

await avaliar("document.querySelector('.lista-vagas summary').click()")
await new Promise((r) => setTimeout(r, 500))

const depois = await avaliar("document.querySelector('.lista-vagas summary').innerText.trim()")
const abertoDepois = await avaliar("document.querySelector('.lista-vagas').open")
const rotuloBotao = await avaliar("document.querySelector('.botao-fechar-lista')?.innerText.trim() || ''")
const itensDepois = await avaliar("document.querySelectorAll('.lista-vagas ul li').length")

await avaliar("document.querySelector('.botao-fechar-lista').click()")
await new Promise((r) => setTimeout(r, 500))

const abertoAposFechar = await avaliar("document.querySelector('.lista-vagas').open")
const foco = await avaliar(
  "document.activeElement.tagName + ':' + (document.activeElement.innerText || '').trim().slice(0, 28)"
)

console.log('titulo fechado        :', JSON.stringify(antes))
console.log('titulo aberto         :', JSON.stringify(depois))
console.log('aberto no inicio      :', abertoAntes)
console.log('seta presente         :', setaExiste)
console.log('abriu no clique       :', abertoDepois === true)
console.log('itens na lista        :', itensAntes, '->', itensDepois)
console.log('botao fechar rotulo   :', JSON.stringify(rotuloBotao))
console.log('fechou pelo botao     :', abertoAposFechar === false)
console.log('foco volta ao titulo  :', foco)

ws.close()
