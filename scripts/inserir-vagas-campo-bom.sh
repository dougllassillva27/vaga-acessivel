#!/usr/bin/env bash
set -euo pipefail

BASE="http://127.0.0.1:8400"
PROJETO="/home/ubuntu/dodo/aplicacoes/estacionamentos"
JAR=$(mktemp)

SENHA=$(tr -d '\n' < "$PROJETO/.senha-admin")
curl -s -c "$JAR" -o /dev/null -X POST -H "Content-Type: application/json" \
  -d "{\"senha\":\"$SENHA\"}" "$BASE/api/admin/login"

criar() {
  local tipo="$1" lat="$2" lon="$3" endereco="$4" referencia="$5"
  local corpo
  corpo=$(python3 -c "
import json, sys
print(json.dumps({
    'tipo': sys.argv[1],
    'quantidade': 1,
    'lat': float(sys.argv[2]),
    'lon': float(sys.argv[3]),
    'endereco': sys.argv[4],
    'referencia': sys.argv[5] or None,
}, ensure_ascii=False))
" "$tipo" "$lat" "$lon" "$endereco" "$referencia")

  local resposta
  resposta=$(curl -s -b "$JAR" -X POST -H "Content-Type: application/json" -d "$corpo" "$BASE/api/admin/vagas")
  python3 -c "
import json, sys
d = json.load(sys.stdin)
v = d.get('vaga')
if v:
    print(f\"  criada id={v['id']} {v['tipo']:5} {v['lat']:.6f},{v['lon']:.6f} {v.get('endereco') or ''}\")
else:
    print('  FALHOU:', d)
" <<< "$resposta"
}

echo "=== inserindo vagas ==="
criar idoso "-29.679574" "-51.058114" "Avenida Brasil, 3035 - Centro, Campo Bom" "Em frente ao Freeway Lanches"
criar pcd   "-29.678913" "-51.058253" "Avenida Adriano Dias, 242 - Centro, Campo Bom" "Ao lado da praça"
criar pcd   "-29.678415" "-51.057747" "Avenida Adriano Dias - Centro, Campo Bom" ""
criar idoso "-29.678415" "-51.057747" "Avenida Adriano Dias - Centro, Campo Bom" ""

echo "=== total ==="
curl -s "$BASE/api/vagas" | python3 -c "
import json, sys
d = json.load(sys.stdin)
print('vagas:', len(d['features']))
for f in d['features']:
    p = f['properties']
    print(f\"  id={p['id']:2} {p['tipo']:5} {p['endereco'] or '(sem endereco)'} | {p.get('referencia') or ''}\")
"

rm -f "$JAR"
