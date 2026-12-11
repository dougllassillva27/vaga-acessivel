#!/usr/bin/env bash
# Prova que o backup mais recente restaura num Postgres limpo.
set -euo pipefail

DESTINO="/var/backups/vaga-acessivel"
CONTAINER="teste-restauracao-vaga"
PORTA=55432

ARQUIVO=$(ls -1t "$DESTINO"/vagas-*.sql.gz 2>/dev/null | head -1)
if [ -z "$ARQUIVO" ]; then
  echo "ERRO: nenhum backup encontrado em $DESTINO" >&2
  exit 1
fi

echo "testando restauracao de $(basename "$ARQUIVO")"

limpar() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap limpar EXIT

limpar
docker run -d --name "$CONTAINER" \
  -e POSTGRES_PASSWORD=teste -e POSTGRES_USER=vagas -e POSTGRES_DB=vagas \
  -p "127.0.0.1:$PORTA:5432" postgres:16-alpine >/dev/null

# Esperar o banco existir de verdade. pg_isready sozinho responde cedo,
# durante a inicializacao, quando o banco ainda nao foi criado.
PRONTO=0
for _ in $(seq 1 60); do
  if docker exec "$CONTAINER" psql -U vagas -d vagas -c 'select 1' >/dev/null 2>&1; then
    PRONTO=1
    break
  fi
  sleep 1
done

if [ "$PRONTO" -ne 1 ]; then
  echo "ERRO: banco de teste nao ficou pronto em 60s" >&2
  exit 1
fi

gzip -dc "$ARQUIVO" | docker exec -i "$CONTAINER" psql -U vagas -d vagas -q >/dev/null

VAGAS=$(docker exec "$CONTAINER" psql -U vagas -d vagas -t -A -c 'select count(*) from vagas;')
REPORTES=$(docker exec "$CONTAINER" psql -U vagas -d vagas -t -A -c "select count(*) from reportes;")
SINALIZACOES=$(docker exec "$CONTAINER" psql -U vagas -d vagas -t -A -c 'select count(*) from sinalizacoes;')
COORDS=$(docker exec "$CONTAINER" psql -U vagas -d vagas -t -A -c 'select count(*) from vagas where lat is not null and lon is not null;')

echo "restaurado: vagas=$VAGAS reportes=$REPORTES sinalizacoes=$SINALIZACOES com_coordenada=$COORDS"

if [ "$VAGAS" -lt 1 ]; then
  echo "ERRO: restauracao sem vagas" >&2
  exit 1
fi
if [ "$VAGAS" != "$COORDS" ]; then
  echo "ERRO: vaga sem coordenada apos restaurar" >&2
  exit 1
fi

echo "OK: restauracao consistente"
