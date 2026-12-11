import crypto from 'node:crypto'

export function hashSenha(senha) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(senha, salt, 64).toString('hex')
  return `scrypt:${salt}:${hash}`
}

export function verificarSenha(senha, armazenado) {
  const partes = String(armazenado || '').split(':')
  if (partes.length !== 3 || partes[0] !== 'scrypt') return false
  const [, salt, hash] = partes
  const alvo = Buffer.from(hash, 'hex')
  if (alvo.length === 0) return false
  const calculado = crypto.scryptSync(senha, salt, alvo.length)
  return alvo.length === calculado.length && crypto.timingSafeEqual(alvo, calculado)
}

function segredo() {
  return process.env.SESSION_SECRET || ''
}

export function criarToken(dias = 7) {
  if (!segredo()) throw new Error('SESSION_SECRET ausente')
  const exp = Date.now() + dias * 86400000
  const payload = Buffer.from(JSON.stringify({ exp })).toString('base64url')
  const assinatura = crypto.createHmac('sha256', segredo()).update(payload).digest('base64url')
  return `${payload}.${assinatura}`
}

export function tokenValido(token) {
  if (!token || !segredo()) return false
  const partes = String(token).split('.')
  if (partes.length !== 2) return false
  const [payload, assinatura] = partes
  const esperado = crypto.createHmac('sha256', segredo()).update(payload).digest('base64url')
  const a = Buffer.from(esperado)
  const b = Buffer.from(assinatura)
  if (a.length !== b.length) return false
  if (!crypto.timingSafeEqual(a, b)) return false
  try {
    const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString())
    return typeof exp === 'number' && Date.now() < exp
  } catch {
    return false
  }
}

const NOME_COOKIE = 'va_sessao'

export const cookieDaRequisicao = (request) => request.cookies?.[NOME_COOKIE]
export const nomeDoCookie = NOME_COOKIE

export async function exigirLogin(request, reply) {
  if (!tokenValido(cookieDaRequisicao(request))) {
    reply.code(401)
    return reply.send({ erro: 'Sessao expirada. Entre novamente.' })
  }
}
