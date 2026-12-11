# Revisão de segurança e fechamento de sprints

Revisão feita em 11/12/2026 contra o serviço em produção e contra o código do repositório. Cada item abaixo tem a evidência de como foi verificado, não só a conclusão.

## Achados corrigidos

### 1. XSS armazenado no balão do mapa (alto)

**O que era**: o balão é montado por concatenação de string e injetado com `setHTML`. Endereço e referência vêm do banco, e o endereço pode ter sido digitado por qualquer pessoa no formulário público `/indicar` e aprovado no painel. Um endereço como `<img src=x onerror="...">` executava script no navegador de todo visitante que abrisse aquela vaga.

**Correção**: `web/src/escape.js` com `escaparHtml`, aplicado em endereço, referência, data, contador e mensagem do servidor. Coberto por `tests/escape.test.mjs`, incluindo payload de fechamento de tag (`</div><script>`).

### 2. Dependência com vulnerabilidades de path traversal (alto)

**O que era**: `@fastify/static <= 10.1.1` acumula quatro advisories, entre eles path traversal em listagem de diretório, bypass de guard por separador codificado e bypass de autorização por caminho não canônico.

**Correção**: atualizado para `^11.0.0`. `npm audit --omit=dev` passou de 3 pacotes vulneráveis para **0 vulnerabilidades**. Rotas estáticas e SPA retestadas depois do upgrade.

**Teste de traversal**: sete tentativas com `curl --path-as-is` (`/../etc/passwd`, `/%2e%2e/%2e%2e/etc/passwd`, `/assets/../../.env`, entre outras). Todas devolveram 403 do static ou o HTML do SPA, e nenhuma expôs conteúdo de `/etc` ou do `.env`.

### 3. Upload aceitava qualquer conteúdo com nome de imagem (médio)

**O que era**: a validação olhava só o mimetype declarado pelo cliente, então um HTML renomeado para `.jpg` era aceito e gravado.

**Correção**: `src/arquivos.js` confere a assinatura real do arquivo (JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF...WEBP`). Coberto por `tests/arquivos.test.mjs`.

**Teste**: HTML com `type=image/jpeg` devolve **400**; JPEG real devolve **201**.

### 4. Arquivo inexistente devolvia o HTML do app com 200 (médio)

**O que era**: o fallback do SPA respondia qualquer rota desconhecida, então `/favicon.ico` e `/robots.txt` devolviam HTML com status 200. Navegador tenta interpretar HTML como ícone e rastreador indexa página vazia.

**Correção**: pedido com extensão de arquivo que não existe agora devolve **404**. Rotas sem extensão (`/`, `/admin`, `/indicar`) continuam servindo o SPA.

### 5. Cabeçalhos de segurança incompletos (médio)

**O que faltava**: HSTS, CSP e Permissions-Policy.

**Aplicado no server block do nginx**:

- `Strict-Transport-Security: max-age=31536000`, sem `includeSubDomains`, porque o certificado é deste host e incluir subdomínios forçaria HTTPS em vhosts que não são deste app.
- `Content-Security-Policy` com `script-src 'self'`, `frame-ancestors 'self'` e `connect-src` limitado ao próprio domínio mais os dois provedores de tile (`tiles.openfreemap.org` e `services.arcgisonline.com`). `style-src` mantém `'unsafe-inline'` porque o MapLibre escreve estilo inline no canvas e nos controles.
- `Permissions-Policy` liberando só geolocalização, que é usada pelo botão de localização.

**Teste de quebra**: página carregada pela porta do nginx no Chromium headless com log de console. Resultado: **zero violações de CSP**, canvas do mapa criado e as 4 vagas renderizadas.

### 6. Segredos e backups com permissão frouxa (médio)

**O que era**: `.env` com `644`, legível por qualquer usuário do sistema, e backups com `644` em diretório `755`.

**Correção**: `.env` e `.senha-admin` em `600`; `/var/backups/vaga-acessivel` em `750` com arquivos `600`; `scripts/backup.sh` passou a usar `umask 077`, então o próximo dump nasce fechado.

## O que foi verificado e está correto

| Verificação | Resultado |
|---|---|
| Rotas de admin sem sessão | `/api/admin/vagas`, `/api/admin/reportes` e `/api/admin/export` devolvem 401 |
| Cookie de sessão | `HttpOnly`, `Secure`, `SameSite=Lax`, `Max-Age` de 7 dias |
| Senha | `scrypt` com salt por senha, comparação em tempo constante, hash gerado pelo Node |
| Força bruta no login | 5 tentativas por IP em 15 minutos; a sexta devolve 429 |
| Injeção de SQL | todas as queries parametrizadas; nenhuma interpolação de entrada |
| Limite por IP atrás do proxy | `trustProxy` ligado e nginx sobrescrevendo `X-Forwarded-For` |
| Exposição de portas | app só em `127.0.0.1:8400`, Postgres sem porta publicada |
| Dados pessoais | nenhuma conta de usuário, IP guardado só como HMAC com o segredo da sessão |
| Dependências | `npm audit --omit=dev` com 0 vulnerabilidades |
| Testes automatizados | 18 passando |

## Riscos aceitos, com motivo

- **`style-src 'unsafe-inline'`**: sem isso o MapLibre não renderiza. O risco de injeção por estilo é menor que quebrar o mapa, e `script-src` continua restrito ao próprio site.
- **Rate limit em memória**: zerar ao recriar o container. Para o volume esperado (duas cidades) é suficiente; se houver abuso real, migrar para tabela ou Redis.
- **Sem token CSRF dedicado**: `SameSite=Lax` bloqueia envio de cookie em POST de outro site, e a API só aceita JSON. Aceitável para o desenho atual.
- **Sem 2FA no painel**: uma senha forte de 16 caracteres, hash `scrypt` e limite de tentativas. 2FA entra se o painel ganhar mais de um operador.
- **Sem monitoramento externo**: ficou fora do escopo declarado da Sprint 6. Se o app cair, você descobre abrindo.

## Sprints: o que ficou em aberto

| Sprint | Critério | Situação |
|---|---|---|
| 0 a 1 | fundação, mapa e filtro | completos |
| 2 | 20 vagas reais | **4 de 20**, limitado por dado, não por código |
| 3 e 4 | indicação e relatos | completos e testados |
| 5 | TalkBack no aparelho | **não validado**, depende de celular |
| 6 | backup testado e README | completos |

## Gaps que a revisão levantou e foram fechados agora

- `robots.txt` e `sitemap.xml` criados, com `/admin` e `/api/` fora do índice.
- `package-lock.json` versionado, para build reprodutível.
- GitHub Actions rodando testes e build em cada push e pull request.
