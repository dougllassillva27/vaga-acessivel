export const RELATOS_PARA_VERIFICAR = 3
export const JANELA_SUMIU_DIAS = 90
export const JANELA_OCUPADA_DIAS = 30
export const LIMITE_SINALIZACOES_POR_DIA = 10

export function deveMarcarEmVerificacao(relatosDistintos) {
  return Number(relatosDistintos) >= RELATOS_PARA_VERIFICAR
}
