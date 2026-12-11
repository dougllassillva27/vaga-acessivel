#!/usr/bin/env bash
# Exporta o inventario do banco para vagas.geojson e versiona no Git se mudou.
set -euo pipefail

PROJETO="/home/ubuntu/dodo/aplicacoes/estacionamentos"
cd "$PROJETO"

docker compose exec -T app node src/export.js
docker cp estacionamentos-app-1:/app/vagas.geojson "$PROJETO/vagas.geojson" >/dev/null

if git diff --quiet -- vagas.geojson; then
  echo "$(date -Iseconds) inventario sem mudanca"
  exit 0
fi

FEATURES=$(python3 -c "import json;print(len(json.load(open('vagas.geojson'))['features']))")
git add vagas.geojson
git commit -q -m "Inventario: $FEATURES vagas exportadas do banco"
git push -q origin main
echo "$(date -Iseconds) inventario versionado: $FEATURES vagas"
