# Configurar a Street View Static API com teto de gasto zero

Só precisa ser feito uma vez. Leva cerca de 10 minutos.

## 1. Criar o projeto

1. Abra https://console.cloud.google.com/projectcreate
2. Nome do projeto: `vaga-acessivel`
3. Criar.

## 2. Ativar o faturamento

1. Menu lateral, **Faturamento**: vincule uma conta de faturamento com cartão.
2. O cartão é exigência do Google para liberar qualquer API, mesmo dentro da cota gratuita.

## 3. Ativar a API

1. Menu **APIs e serviços**, **Biblioteca**.
2. Procure `Street View Static API`.
3. **Ativar**.

## 4. Criar a chave com restrição

1. **APIs e serviços**, **Credenciais**, **Criar credenciais**, **Chave de API**.
2. Clique em **Editar chave de API** e preencha:
   - **Restrições de API**: marcar apenas `Street View Static API`.
   - **Restrições de aplicativo**: Endereços IP, e colar o IP público do seu servidor (aquele que aparece no `curl ifconfig.me`).
3. Salvar. Sem esses dois campos, a chave funciona em qualquer lugar e qualquer pessoa que a veja gasta a sua cota.

## 5. Travar a cota diária em 250

1. Menu **Google Maps Platform**, **Quotas**.
2. Selecione `Street View Static API`.
3. Marque a quota `Requests per day` e clique em **Editar**.
4. Valor: `250`. Enviar.
5. Repita para `Static Street View Metadata`, se aparecer como SKU separado.

Efeito: ao chegar em 250 requisições no dia, a API para de responder. 250 por dia dá no máximo 7.500 por mês, e a cota gratuita é 10.000. Não tem como ultrapassar e ser cobrado.

## 6. Orçamento com alerta

1. Menu **Faturamento**, **Orçamentos e alertas**, **Criar orçamento**.
2. Escopo: projeto `vaga-acessivel`.
3. Valor: `1` (um dólar).
4. Alertas em 50%, 90% e 100%.
5. Salvar.

O alerta não bloqueia nada, ele avisa por e-mail. A proteção real é a cota do passo 5.

## Conferir que está tudo certo

Depois de ter a chave, o teste de uma chamada custa uma requisição das 250 do dia:

```
curl -s "https://maps.googleapis.com/maps/api/streetview/metadata?location=-29.638144,-51.006475&key=SUA_CHAVE"
```

Resposta com `"status" : "OK"` significa que a API está ativa e com faturamento vinculado. `"REQUEST_DENIED"` traz o motivo no campo `error_message`.

## Segurança da chave

Não colar a chave no chat, em commit, nem em arquivo versionado. Gravar em `.env` na VPS, que já está no `.gitignore`.
