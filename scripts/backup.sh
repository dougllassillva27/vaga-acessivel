#!/usr/bin/env bash
# Backup diario do banco do Vaga Acessivel, com validacao e retencao.
set -euo pipefail

PROJETO="/home/ubuntu/dodo/aplicacoes/estacionamentos"
# Fora da home de proposito: a raiz de /home/ubuntu e varrida pelo guard
# raiz-limpa do Hermes, que move tudo para a lixeira.
DESTINO="/var/backups/vaga-acessivel"
RETENCAO_DIAS=14
TABELAS_ESPERADAS=3

# Dump tem dado de gente: arquivo nasce 600, diretorio 750.
umask 077

mkdir -p "$DESTINO"
chmod 750 "$DESTINO"
CARIMBO=$(date +%Y%m%d-%H%M%S)
ARQUIVO="$DESTINO/vagas-$CARIMBO.sql.gz"

cd "$PROJETO"
docker compose exec -T db pg_dump -U vagas -d vagas --clean --if-exists --no-owner | gzip -9 > "$ARQUIVO"

if ! gzip -t "$ARQUIVO" 2>/dev/null; then
  echo "ERRO: arquivo de backup corrompido" >&2
  rm -f "$ARQUIVO"
  exit 1
fi

TABELAS=$(gzip -dc "$ARQUIVO" | grep -c 'CREATE TABLE' || true)
if [ "$TABELAS" -lt "$TABELAS_ESPERADAS" ]; then
  echo "ERRO: backup com $TABELAS tabelas, esperado ao menos $TABELAS_ESPERADAS" >&2
  rm -f "$ARQUIVO"
  exit 1
fi

find "$DESTINO" -name 'vagas-*.sql.gz' -mtime +"$RETENCAO_DIAS" -delete

echo "$(date -Iseconds) backup ok: $(basename "$ARQUIVO") $(du -h "$ARQUIVO" | cut -f1) tabelas=$TABELAS"
