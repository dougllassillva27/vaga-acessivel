import crypto from 'node:crypto'
import fs from 'node:fs'

const raiz = process.cwd()
const senha = fs.readFileSync(`${raiz}/.senha-admin`, 'utf8').trim()
const salt = crypto.randomBytes(16).toString('hex')
const hash = crypto.scryptSync(senha, salt, 64).toString('hex')

const restantes = fs
  .readFileSync(`${raiz}/.env`, 'utf8')
  .split('\n')
  .filter((l) => l && !l.startsWith('ADMIN_PASSWORD_HASH=') && !l.startsWith('SESSION_SECRET='))

restantes.push(`ADMIN_PASSWORD_HASH=scrypt:${salt}:${hash}`)
restantes.push(`SESSION_SECRET=${crypto.randomBytes(32).toString('hex')}`)
fs.writeFileSync(`${raiz}/.env`, restantes.join('\n') + '\n')

const conferido = `scrypt:${salt}:${hash}`
const alvo = Buffer.from(hash, 'hex')
const calculado = crypto.scryptSync(senha, salt, alvo.length)
console.log('hash gravado e conferido:', crypto.timingSafeEqual(alvo, calculado))
