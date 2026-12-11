// Confere a assinatura real do arquivo, nao o mimetype declarado pelo cliente.
// Sem isso, qualquer um envia um HTML renomeado para .jpg e o servidor guarda.
export function imagemValida(buffer, mimetype) {
  if (!buffer || buffer.length < 12) return false
  const bytes = buffer

  if (mimetype === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }

  if (mimetype === 'image/png') {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
  }

  if (mimetype === 'image/webp') {
    return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  }

  return false
}
