import fs from 'node:fs'
import path from 'node:path'
import { upsertEnv, mascara } from './env-utils.mjs'

const ARQUIVO_ENV = process.env.STREETVIEW_SETUP_ENV_FILE || path.join(process.cwd(), '.env')
const VARIAVEL = 'STREETVIEW_API_KEY'
const PONTO_TESTE = '-29.638144,-51.006475'

function lerArquivo() {
  return fs.existsSync(ARQUIVO_ENV) ? fs.readFileSync(ARQUIVO_ENV, 'utf8') : ''
}

function valorAtual() {
  const linha = lerArquivo()
    .split('\n')
    .find((l) => l.startsWith(`${VARIAVEL}=`))
  return linha ? linha.slice(VARIAVEL.length + 1).trim() : ''
}

function perguntar(rotulo) {
  return new Promise((resolve) => {
    const stdin = process.stdin
    const stdout = process.stdout

    if (!stdin.isTTY) {
      let buffer = ''
      let resolvido = false
      const aoDados = (pedaco) => {
        buffer += pedaco.toString()
        const corte = buffer.indexOf('\n')
        if (corte >= 0 && !resolvido) {
          resolvido = true
          stdin.removeListener('data', aoDados)
          resolve(buffer.slice(0, corte).replace(/\r$/, ''))
        }
      }
      stdin.on('data', aoDados)
      stdin.on('end', () => {
        if (!resolvido) resolve(buffer.trim())
      })
      return
    }

    stdout.write(rotulo)
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    let valor = ''

    const encerrar = (resultado) => {
      stdin.setRawMode(false)
      stdin.pause()
      stdin.removeListener('data', aoDados)
      stdout.write('\n')
      resolve(resultado)
    }

    const aoDados = (tecla) => {
      if (tecla === '\u0003') {
        stdout.write('\n')
        process.exit(130)
      }
      if (tecla === '\r' || tecla === '\n') return encerrar(valor.trim())
      if (tecla === '\u007f' || tecla === '\b') {
        if (valor.length) {
          valor = valor.slice(0, -1)
          stdout.write('\b \b')
        }
        return
      }
      if (tecla.startsWith('\u001b')) return
      if (/^[\x20-\x7e]+$/.test(tecla)) {
        valor += tecla
        stdout.write('*'.repeat(tecla.length))
      }
    }

    stdin.on('data', aoDados)
  })
}

async function validar(chave) {
  const url = `https://maps.googleapis.com/maps/api/streetview/metadata?location=${PONTO_TESTE}&key=${chave}`
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) })
  const dados = await r.json()
  return dados
}

const existente = valorAtual()
if (existente) console.log(`Ja existe uma chave gravada: ${mascara(existente)} (Enter mantem)`)

const informada = await perguntar(`> aguardando ${VARIAVEL} - cole e Enter: `)
if (!/^[\x20-\x7e]+$/.test(informada)) {
  console.error('Valor vazio ou com caractere invalido. Nada foi gravado.')
  process.exit(1)
}

const chave = informada || existente
console.log('Validando na API do Google...')
const resposta = await validar(chave)

if (resposta.status !== 'OK') {
  console.error(`Falhou: ${resposta.status} ${resposta.error_message || ''}`.trim())
  console.error('Nada foi gravado.')
  process.exit(1)
}

fs.writeFileSync(ARQUIVO_ENV, upsertEnv(lerArquivo(), VARIAVEL, chave))
fs.chmodSync(ARQUIVO_ENV, 0o600)

console.log('Chave valida e gravada em', ARQUIVO_ENV)
console.log('Efeito verificado na API: pano', resposta.pano_id, 'em', resposta.date, 'para', resposta.location.lat, resposta.location.lng)
console.log('Mascara:', mascara(chave))
console.log('Falta: reiniciar o servico para a variavel chegar no processo.')
