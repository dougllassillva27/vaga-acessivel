#!/usr/bin/env bash
# Troca a senha do painel /admin: grava, gera o hash, recria o container e valida o login.
set -euo pipefail

PROJETO="/home/ubuntu/dodo/aplicacoes/estacionamentos"
cd "$PROJETO"

if [ -n "${1:-}" ]; then
  SENHA="$1"
else
  read -r -s -p "Nova senha do painel: " SENHA
  echo
  read -r -s -p "Repita a senha: " CONFIRMA
  echo
  if [ "$SENHA" != "$CONFIRMA" ]; then
    echo "As senhas nao conferem. Nada foi alterado." >&2
    exit 1
  fi
fi

if [ "${#SENHA}" -lt 8 ]; then
  echo "Use pelo menos 8 caracteres. Nada foi alterado." >&2
  exit 1
fi

printf '%s\n' "$SENHA" > .senha-admin
chmod 600 .senha-admin

# O hash tem que ser gerado pelo Node, nunca por Python: o salt do scrypt
# e interpretado de forma diferente entre os dois.
docker run --rm -v "$PROJETO":/w -w /w node:24-alpine node scripts/gerar-hash-admin.mjs

echo "Recriando o container para ele ler o novo .env..."
docker compose up -d app >/dev/null
sleep 7

STATUS=$(SENHA_TESTE="$SENHA" python3 - <<'EOF'
import json
import os
import urllib.error
import urllib.request

senha = os.environ['SENHA_TESTE']
pedido = urllib.request.Request(
    'http://127.0.0.1:8400/api/admin/login',
    data=json.dumps({'senha': senha}).encode(),
    headers={'Content-Type': 'application/json'},
    method='POST',
)
try:
    with urllib.request.urlopen(pedido, timeout=15) as resposta:
        print(resposta.status)
except urllib.error.HTTPError as erro:
    print(erro.code)
EOF
)

if [ "$STATUS" = "200" ]; then
  echo "Senha trocada e login validado."
else
  echo "ATENCAO: o login devolveu HTTP $STATUS." >&2
  echo "Confira os logs: docker compose logs --tail 30 app" >&2
  exit 1
fi
