const MAPA = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

// Escapa texto para interpolar em HTML. O conteudo do balao do mapa e montado
// por concatenacao de string, e o endereco pode ter sido digitado por qualquer
// pessoa no formulario publico de indicacao.
export function escaparHtml(valor) {
  if (valor === null || valor === undefined) return ''
  return String(valor).replace(/[&<>"']/g, (caractere) => MAPA[caractere])
}
