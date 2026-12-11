export function upsertEnv(conteudo, chave, valor) {
  const linhas = conteudo.split('\n')
  while (linhas.length && linhas[linhas.length - 1] === '') linhas.pop()

  const indice = linhas.findIndex((l) => l.startsWith(`${chave}=`))
  if (indice >= 0) linhas[indice] = `${chave}=${valor}`
  else linhas.push(`${chave}=${valor}`)

  return linhas.join('\n') + '\n'
}

export function mascara(valor) {
  if (valor.length <= 8) return '*'.repeat(valor.length)
  return `${valor.slice(0, 4)}${'*'.repeat(Math.min(valor.length - 8, 12))}${valor.slice(-4)}`
}
