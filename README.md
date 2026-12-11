# Vaga Acessível

Mapa colaborativo das vagas de estacionamento reservadas para pessoas com deficiência e idosos em Sapiranga e Campo Bom, no Rio Grande do Sul.

No ar em https://vagaacessivel.dougllassillva.com.br

## O que tem dentro

- **Mapa público** com as vagas, filtro por tipo, balão com detalhes, rota para o app de mapas e lista acessível para leitor de tela.
- **Relato da comunidade**: "Não existe mais" e "Ocupada indevidamente". Três relatos de pessoas diferentes em 90 dias colocam a vaga em verificação, mas nada é removido automaticamente.
- **Indicação de vaga nova** em `/indicar`, sem login, com foto opcional, limite de 5 por IP em 24 horas e fila de moderação.
- **Painel em `/admin`** para cadastrar vaga, aprovar indicação, reverificar e exportar.
- **PWA**: instala na tela inicial e funciona com o conteúdo já visitado mesmo sem rede.

## Stack

| Peça | Tecnologia |
|---|---|
| App | Node 24 + Fastify, servindo API e o front buildado |
| Front | React 19 + Vite + MapLibre, tiles do OpenFreeMap |
| Banco | Postgres 16 em container, volume nomeado |
| Borda | nginx do host com Let's Encrypt (DNS-01 via Cloudflare) |
| Agendamento | systemd timers para backup e export |

## Subir do zero

### 1. Pré-requisitos

Docker com Compose, nginx no host e um domínio apontando para a máquina.

### 2. Clonar e configurar

```
git clone https://github.com/dougllassillva27/vaga-acessivel.git
cd vaga-acessivel
```

Crie o `.env` a partir do modelo (nunca versionado):

```
cp .env.example .env
```

E preencha:

```
POSTGRES_PASSWORD=<senha do banco>
SESSION_SECRET=<32 bytes em hex>
ADMIN_PASSWORD_HASH=scrypt:<salt>:<hash>
STREETVIEW_API_KEY=<opcional, só para coleta automática>
```

Gere o hash da senha do painel e o `SESSION_SECRET` com o próprio Node do projeto, nunca com Python, porque o salt do `scrypt` é interpretado de forma diferente entre os dois:

```
echo 'sua-senha-aqui' > .senha-admin
docker run --rm -v "$PWD":/w -w /w node:24-alpine node scripts/gerar-hash-admin.mjs
```

O script confere o hash gerado antes de gravar e imprime só a confirmação.

**Trocar a senha com o app já no ar** (pede a senha sem eco, gera o hash, recria o container e valida o login):

```
./scripts/trocar-senha-admin.sh
```

A senha em texto fica em `.senha-admin`, com permissão 600 e fora do Git. Para consultá-la: `cat .senha-admin`. Se o script terminar com `Senha trocada e login validado`, está funcionando de fato; se devolver erro, os logs do container dizem o motivo.

**Atenção**: não use `$` em valor de `.env` lido pelo Compose. O Compose interpola e o valor chega truncado no container, sem erro. Por isso o hash usa `:` como separador.

### 3. Subir

```
docker compose up -d --build
```

Serviços: `app` escutando em `127.0.0.1:8400` e `db` sem porta publicada. O app cria as tabelas no boot e importa `vagas.geojson` se o banco estiver vazio.

### 4. nginx e certificado

Copie `docs/nginx-exemplo.conf` para `/etc/nginx/sites-available/`, ajuste o domínio, habilite com symlink em `sites-enabled` e recarregue. Emita o certificado:

```
sudo certbot certonly --dns-cloudflare \
  --dns-cloudflare-credentials /etc/letsencrypt/cloudflare/credentials.ini \
  -d seu.dominio.com.br
```

O `certbot` às vezes falha no finalize com `Certificate not found`. É transitório: repita o mesmo comando.

### 5. Verificar

```
curl -s http://127.0.0.1:8400/health
```

Deve responder `{"status":"ok","db":"up","vagas":N}`.

Para provar acesso público, **não teste de dentro da VPS**: a OCI não faz hairpin no próprio IP público e o `curl` dá timeout com o serviço no ar. Use `--resolve` apontando para `127.0.0.1` ou teste de fora.

## Backup e restauração

O banco é pequeno (alguns MB), então o backup é `pg_dump` comprimido.

```
./scripts/backup.sh              # gera /var/backups/vaga-acessivel/vagas-<data>.sql.gz
./scripts/testar-restauracao.sh  # restaura o último backup num Postgres limpo e confere
```

O backup valida o gzip e exige as três tabelas antes de considerar sucesso, e apaga arquivos com mais de 14 dias.

Restaurar manualmente:

```
gzip -dc /var/backups/vaga-acessivel/vagas-<data>.sql.gz | \
  docker compose exec -T db psql -U vagas -d vagas
```

## Inventário e Git

O banco é a fonte de verdade em runtime; `vagas.geojson` é seed e snapshot auditável. A direção é única:

- cadastro pelo painel ou aprovação de indicação grava no banco;
- `./scripts/exportar-inventario.sh` exporta do banco para o arquivo e commita se houver mudança;
- o arquivo só é lido em banco vazio.

Nunca edite o `.geojson` à mão. O arquivo versionado não tem timestamp justamente para o export ser idempotente e não gerar commit vazio.

## Agendamento

Dois timers do systemd, com fuso declarado no `OnCalendar`:

| Timer | Quando | O que faz |
|---|---|---|
| `vaga-acessivel-backup.timer` | todo dia às 03:20 (America/Sao_Paulo) | backup do banco |
| `vaga-acessivel-export.timer` | segunda às 04:20 | export do inventário para o Git |

```
systemctl list-timers 'vaga-acessivel-*'
sudo journalctl -u vaga-acessivel-backup.service -n 20
```

## Testes

```
npm test     # node --test tests/*.test.mjs
```

Cobre área geográfica, distância, duplicata, hash de IP, validação de indicação e a regra dos três relatos. Os testes rodam no host porque as regras puras ficam em `src/regras.js` e `src/geo.js`, sem importar banco.

## Estrutura

```
src/
  server.js        rotas públicas e estáticas
  admin.js         login e CRUD do painel
  reportes.js      indicação pública e moderação
  sinalizacoes.js  relatos de vaga sumida e ocupada
  geo.js           área, distância, hash de IP, validação
  regras.js        constantes e regra dos três relatos
  auth.js          senha, sessão e exigirLogin
  db.js            pool, migração e seed
  export.js        exporta o inventário
web/
  index.html       entrada do Vite
  public/          manifest, service worker e ícones
  src/             App, Admin e Indicar
scripts/           backup, export, restauração e geração de hash
docs/              configuração da Street View e exemplo de nginx
tests/             testes unitários
```

## Dados pessoais

Nenhuma conta de usuário é criada. O IP de quem indica ou relata é guardado apenas como HMAC com o `SESSION_SECRET`, usado para limite de envio. Não há foto de placa nem identificação de pessoas nos relatos.

## Como contribuir

O dado é o projeto. Se você conhece uma vaga que não está no mapa, use **Indique aqui** no site ou abra uma issue informando endereço, tipo (PCD, idoso ou ambas) e a referência visual do local. Correção de posição, foto nova e relato de vaga que sumiu também são bem-vindos.

Código: issues e pull requests são aceitos. Antes de abrir PR, rode `npm test` e `npm run build`.

## Licença

MIT, veja `LICENSE`. O mapa de fundo é do OpenFreeMap e a imagem de satélite é da Esri, cada um com a sua própria atribuição, exibida no canto do mapa.
