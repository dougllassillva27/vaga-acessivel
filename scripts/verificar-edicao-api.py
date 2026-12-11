import json
import subprocess
import pathlib
import tempfile

HOST = os.environ.get('VAGA_HOST', 'vagaacessivel.dougllassillva.com.br')
BASE = f'https://{HOST}'
RESOLVE = f'{HOST}:443:127.0.0.1'
JAR = tempfile.NamedTemporaryFile(delete=False).name

RAIZ = pathlib.Path(__file__).resolve().parent.parent
senha = (RAIZ / '.senha-admin').read_text().strip()


def chamar(metodo, caminho, corpo=None, usar_jar=True):
    cmd = ['curl', '-sk', '--max-time', '20', '--resolve', RESOLVE, '-X', metodo,
           '-w', '\n%{http_code}', BASE + caminho]
    if usar_jar:
        cmd += ['-b', JAR]
    if corpo is not None:
        cmd += ['-H', 'Content-Type: application/json', '-d', json.dumps(corpo)]
    saida = subprocess.run(cmd, capture_output=True, text=True, timeout=30).stdout
    corpo_txt, _, codigo = saida.rpartition('\n')
    try:
        dados = json.loads(corpo_txt) if corpo_txt.strip() else {}
    except json.JSONDecodeError:
        dados = {'bruto': corpo_txt[:120]}
    return int(codigo or 0), dados


print('1. PATCH sem sessao  ->', chamar('PATCH', '/api/admin/vagas/23', {'tipo': 'pcd', 'lat': -29.6, 'lon': -51.0}, usar_jar=False)[0], '(esperado 401)')

subprocess.run(['curl', '-sk', '--max-time', '20', '--resolve', RESOLVE, '-c', JAR, '-o', '/dev/null',
                '-X', 'POST', '-H', 'Content-Type: application/json',
                '-d', json.dumps({'senha': senha}), BASE + '/api/admin/login'], timeout=30)

status, dados = chamar('GET', '/api/admin/vagas')
vaga = next(v for v in dados.get('vagas', []) if v['id'] == 23)
print('2. vaga 23 atual     ->', vaga['id'], vaga['tipo'], '|', vaga['referencia'])

status, dados = chamar('PATCH', '/api/admin/vagas/23', {
    'tipo': 'idoso',
    'quantidade': 2,
    'endereco': vaga['endereco'],
    'referencia': 'TESTE DE EDICAO',
    'lat': float(vaga['lat']),
    'lon': float(vaga['lon']),
})
print('3. editar            ->', status, '| referencia:', dados.get('vaga', {}).get('referencia'),
      '| quantidade:', dados.get('vaga', {}).get('quantidade'))

status, dados = chamar('PATCH', '/api/admin/vagas/23', {
    'tipo': vaga['tipo'],
    'quantidade': vaga['quantidade'],
    'endereco': vaga['endereco'],
    'referencia': vaga['referencia'],
    'lat': float(vaga['lat']),
    'lon': float(vaga['lon']),
})
print('4. restaurar         ->', status, '| referencia:', dados.get('vaga', {}).get('referencia'))

print('5. id inexistente    ->', chamar('PATCH', '/api/admin/vagas/999999', {'tipo': 'pcd', 'lat': -29.6, 'lon': -51.0})[0], '(esperado 404)')
print('6. fora da area      ->', chamar('PATCH', '/api/admin/vagas/23', {'tipo': 'pcd', 'lat': -23.5, 'lon': -46.6})[0], '(esperado 400)')
print('7. tipo invalido     ->', chamar('PATCH', '/api/admin/vagas/23', {'tipo': 'moto', 'lat': -29.6, 'lon': -51.0})[0], '(esperado 400)')

status, dados = chamar('GET', '/api/vagas', usar_jar=False)
print('8. total publico     ->', len(dados.get('features', [])), 'vagas')
