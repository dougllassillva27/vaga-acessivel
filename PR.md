# Mapa de vagas preferenciais: Sapiranga e Campo Bom

Design em validação. Nome do projeto ainda indefinido.

## Resumo do entendimento

- **O que**: mapa web colaborativo de vagas preferenciais (PCD e idoso) de Sapiranga e Campo Bom, com inventário próprio e data de verificação por vaga.
- **Por que existe**: o dado não existe em lugar nenhum. Medido no OSM em 10/12/2026: 77 estacionamentos mapeados na região das duas cidades, apenas 2 registros de vaga PCD, e zero vagas preferenciais de via pública (`parking_space=disabled` sem nenhum registro).
- **Para quem**: Douglas primeiro (uso real), pessoas com deficiência e idosos da região, e como peça pública de portfólio.
- **Escopo do mapa**: vaga sinalizada em via pública + estacionamentos de estabelecimentos abertos ao público (mercado, hospital, shopping, farmácia), sem distinguir dono.
- **Fonte do dado**: levantamento próprio por satélite e Street View, mais indicação de vaga nova por qualquer usuário.
- **Não-objetivos**: não informa disponibilidade em tempo real (descartado na primeira decisão), não cobre estacionamento privado fechado, não é app nativo de loja na primeira versão.

## Premissas verificadas

| Fato | Como foi medido |
|---|---|
| Conceito já existe no Brasil | VP: Vaga Preferencial (só BH e SP, parado desde 2019), Parknet (só capital SP), Biomob (nacional, mas genérico de acessibilidade) |
| Nenhum cobre o Vale do Sinos | busca por app/site de vagas preferenciais |
| OSM local está praticamente vazio | Overpass, bbox -29.75/-51.10/-29.58/-50.95: 77 estacionamentos, 2 registros de vaga PCD |
| Sapiranga tem Área Azul digitalizada | Rizzo Parking, mais de 900 vagas desde 2019, com app e georreferenciamento |
| VPS aguenta o serviço | 2 vCPU, 8,2 GB RAM disponível, 132 GB livres, Docker 29.1.3, nginx do host em 80/443 |
| Overpass público bloqueia a VPS | `overpass-api.de` retornou banimento permanente do IP; mirror kumi.systems funciona |

## Suposições adotadas

1. **Web app responsivo (PWA)**, não app nativo. Cabe no objetivo de portfólio em JS/React, instala na tela inicial sem loja, e o dado muda pouco, então não precisa de app em segundo plano.
2. **Sem login para o público.** Quem reporta é anônimo, com moderação antes de publicar. Login existe só para o painel do dono.
3. **Reporte de ocupação irregular sem foto de placa.** Placa legível é dado pessoal (LGPD) e vira risco de conflito. Registro anônimo com data e hora, agregado por vaga.
4. **Data de verificação em cada vaga.** Acima de 12 meses, aparece como "não verificada recentemente".
5. **Acessibilidade do próprio app como requisito** (WCAG 2.1 AA): fonte grande, alto contraste, alvos de toque grandes, leitor de tela. App de acessibilidade inacessível se anula.
6. **Sem banco geoespacial (PostGIS).** Poucas centenas de pontos; latitude, longitude e índice bastam.

## Log de decisões

1. **Dor principal: inventário, não disponibilidade em tempo real.**
   Escolhido inventário confiável com reporte de erro. Alternativa descartada: informar vaga livre agora. Motivo: tempo real exige massa crítica de usuários simultâneos que Sapiranga e Campo Bom não têm; morreria com mapa vazio e desatualizado.

2. **Projeto serve aos três propósitos: portfólio, produto real e uso próprio.**
   Alternativa considerada: escolher só portfólio, com escopo congelado. Motivo da escolha: o mesmo código serve aos três. O único custo extra é a rotina de manutenção (responder reporte, reverificar vaga), que Douglas aceitou, estimada em 30 minutos por mês.

3. **Fonte do dado: levantamento próprio por satélite e Street View, mais colaboração.**
   Alternativas descartadas: pedir por Lei de Acesso à Informação às prefeituras (pode vir em PDF, exige digitação, não bloqueia nada e pode ser feito depois), pedir à Rizzo Parking, mapa que nasce vazio.
   Motivo: é a única fonte que garante mapa com conteúdo no dia do lançamento, sem depender de terceiro.

4. **Escopo: via pública mais estacionamentos abertos ao público.**
   Alternativa descartada: só via pública. Motivo: o destino real do usuário é mercado, hospital, shopping e farmácia, e excluir esses pontos deixaria o mapa inútil na maior parte dos trajetos.

5. **Hospedagem na VPS Oracle com Docker, não em serviço estático.**
   Alternativa descartada: site estático com GeoJSON em Cloudflare Pages. Motivo da escolha (pedido do Douglas): ele quer dados e banco na própria VPS, e o padrão de Docker com Postgres já está estabelecido lá.
   Consequência registrada: Netlify Free ficaria inviável de qualquer forma, porque cobra 15 créditos por deploy de produção num total de 300 por mês, o que dá 20 publicações e estoura em poucos meses.

6. **Inventário no banco como fonte de verdade, com GeoJSON como seed e snapshot.**
   Alternativa considerada: inventário só no Git, com banco apenas para reportes. Rejeitada pelo Douglas, que quer o inventário no banco também.
   Regra que evita divergência: **direção única**. Aprovação de vaga grava no banco; o comando `npm run export` gera o `vagas.geojson` a partir do banco; o arquivo só é lido em banco vazio, ou com `--force` explícito. Depois do primeiro export, ninguém edita o `.geojson` à mão.

7. **Banco Postgres 16 em container, sem porta publicada no host.**
   Alternativa considerada: SQLite. Motivo da escolha: o padrão da VPS já é Postgres em container (contas, hubly, muninn), e o backup por `pg_dump` já é conhecido. Volume nomeado, acesso apenas pela rede interna do compose.

## Arquitetura

Dois containers num `docker-compose.yml`:

- **`app`**: Node 24 + Fastify, servindo API e front buildado (React/Vite) no mesmo processo. Escuta em `127.0.0.1:8400`, nunca em `0.0.0.0`.
- **`db`**: `postgres:16-alpine`, volume nomeado, sem porta publicada no host.
- **nginx do host**: novo `sites-enabled` com `server_name` próprio, `proxy_pass` para `127.0.0.1:8400`, certificado Let's Encrypt, no mesmo caminho do `vps.dougllassillva.com.br`.

Mapa: MapLibre com tiles vetoriais do OpenFreeMap (sem chave e sem violar a política de uso dos tiles públicos do OSM). **A validar no primeiro passo.**

## Fluxo de dado e moderação

**Levantamento (dono):** painel com camada de satélite e Street View. Clica no ponto, informa tipo (PCD ou idoso), quantidade, endereço e referência visual. Data de verificação automática. Status `verificada`.

**Reporte público de vaga nova (sem login):** tipo, quantidade estimada, pino arrastável, foto opcional, comentário curto. Entra como `pendente`. Antiabuso sem captcha no início: 5 reportes por IP por dia (IP guardado só como hash com sal por 24h), honeypot invisível, limite de tamanho.

**Moderação (dono):** login próprio com senha em hash e cookie HttpOnly. Basic auth descartado por ser péssimo em celular. Aprovar cria a vaga com `fonte=reporte_usuario`.

**Erro e ocupação (qualquer pessoa):** dois botões por vaga, "não existe mais" e "ocupada indevidamente".
- 3 relatos de "não existe mais" em 90 dias mudam a vaga para `em_verificacao`, com aparência distinta. Ela nunca desaparece sozinha, o que impede vandalismo.
- Ocupação vira contador agregado de 30 dias ("3 relatos neste mês"), sem foto de placa e sem identificar ninguém.

**Casos extremos:**
- Duplicata a menos de 25 metros com o mesmo tipo é barrada na aprovação, com aviso ao moderador.
- Reporte com coordenada fora dos dois municípios é recusado com mensagem clara.
- Sem permissão de GPS, a pessoa busca por endereço e posiciona o pino à mão.

**Privacidade:** sem conta de usuário, sem IP armazenado em claro, sem analytics de terceiro.

8. **Workflow de execução: PRD vivo com sprints, importado do Muse como skill `prd-vivo`.**
   Alternativa considerada: só o design neste `PR.md` e ir codando por demanda. Motivo da escolha: o ciclo de sprint (registra antes de codar, executa uma por vez, testa, atualiza o documento depois do teste) é o que impede o projeto de inchar e o que mantém este arquivo vivo em vez de virar documento morto.
   Ajuste registrado na importação: a skill original é para projeto que já tem código, e este não tem. O gatilho foi corrigido no acervo para não disparar errado, e o `PR.md` continua sendo o documento até a Sprint 0 gerar código.

9. **Nome: Vaga Acessível, com domínio `vagaacessivel.com.br`.**
   Candidato preferido era "Vaga Certa", descartado por medição: `vagacerta.com.br` está registrado (titular F R FERREIRA DA SILVA) e o `.com` também. `vagaacessivel.com.br` e `vagaacessivel.com` responderam "No match" no whois em 10/12/2026, portanto livres.
   Consequência aceita: "acessível" comunica PCD com clareza e idoso nem tanto, então o título da página e o H1 carregam o termo literal "vagas para PCD e idoso". Nome de marca não faz o trabalho do SEO.
   Custo: registro no Registro.br, ordem de R$ 40 por ano.

10. **Street View API adiada; levantamento manual com apoio de busca por endereço.**
    Medido: a Street View Static API dá 10.000 requisições grátis por mês, com US$ 7 por 1.000 acima disso, e o levantamento das duas cidades custaria de 200 a 500 imagens, ou seja de 2% a 5% da cota. O que barrou não foi o preço por requisição, foi o **pré-pagamento único de ativação de R$ 170** exigido pelo Google Cloud na verificação de risco da conta, que é crédito reembolsável mas imobiliza caixa, além de exigir cartão e ter relato documentado de conta fechada com saldo preso no Brasil.
    Alternativa escolhida: levantamento manual no painel, agora com busca por endereço via Nominatim (gratuito, limitado aos dois municípios) e o Street View aberto em nova aba quando for preciso conferir o local.
    Reavaliar quando o projeto justificar o pré-pagamento. Os scripts de coleta automática ficam no repositório, prontos, sem uso.

## Sprints

Uma por vez, na ordem. Cada uma termina em algo que se vê funcionando.

### Sprint 0: fundação no ar
- **Objetivo**: `https://<domínio>/health` respondendo `ok` em produção.
- **Escopo**: repositório, `docker-compose.yml` (app Node 24 + Fastify e db Postgres 16 sem porta publicada), volume, `site-enabled` do nginx com cert Let's Encrypt, rota de health.
- **Fora de escopo**: mapa, banco com tabela, qualquer tela.
- **Critério de aceite**: `docker compose up -d` sobe os dois containers; health responde pela internet; container não escuta em `0.0.0.0`; reiniciar a VPS traz o serviço de volta sozinho (`restart: unless-stopped`).
- **Estado**: concluída em 10/12/2026. No ar em `https://estacionamentos.dougllassillva.com.br/health`, respondendo `{"status":"ok","db":"up"}`. Repositório privado `dougllassillva27/vaga-acessivel`.

### Sprint 1: mapa na tela
- **Objetivo**: mapa abre no celular com três vagas de teste.
- **Escopo**: MapLibre com tiles do OpenFreeMap (validar primeiro, se falhar trocar por MapTiler), tabela `vagas`, seed de três pontos em Sapiranga, popup com tipo, endereço e data de verificação, filtro PCD e idoso.
- **Fora de escopo**: painel de admin, reporte público, banco alimentado por dado real.
- **Critério de aceite**: abre em Android e iPhone, `?tipo=pcd` filtra, popup correto, carrega em menos de 3 s em 4G simulado, e o teste roda a partir do geojson de seed.
- **Estado**: concluída em 10/12/2026. OpenFreeMap validado (200, estilo `liberty`, sem chave). DOM renderizado mostra 3 vagas sem filtro, 2 com `?tipo=pcd`, 1 com `?tipo=idoso`, canvas do mapa criado e nenhum erro. Teste de viewport mobile em 390x844. Peso na rede depois do gzip: 355 KB de JS e 10 KB de CSS.

### Sprint 2: inventário real
- **Objetivo**: as primeiras 20 vagas de Sapiranga no ar, levantadas por satélite e Street View.
- **Escopo**: login do dono, painel com satélite e Street View, formulário de vaga, data de verificação automática, comando `npm run export`, e o levantamento em si.
- **Fora de escopo**: Campo Bom, moderação de reporte.
- **Critério de aceite**: 20 vagas no banco com coordenada conferida, export gera `vagas.geojson`, mapa mostra as 20, e reimportar em banco vazio reproduz exatamente o mesmo conjunto.
- **Estado**: em andamento. Painel entregue e testado em 11/12/2026: login com senha em scrypt e cookie HttpOnly, lista de vagas, criação com clique no mapa mais formulário, exclusão, exportação em GeoJSON, satélite do Esri com botão que abre o Street View no ponto marcado. Validação: criação dentro da área devolve 201; ponto fora da área, tipo inválido e coordenada ausente devolvem 400; `/admin` renderiza a tela de login; rota de admin sem cookie devolve 401.
  **Bloqueio do levantamento**: o satélite do Esri não passa de z19 nessa área e não permite ler o símbolo no asfalto, medido e registrado nas lições. As 20 vagas reais dependem de Street View ou de conhecimento local, e não foram inventadas.
  **Dado real inserido em 11/12/2026**: 4 vagas PCD, 3 em Campo Bom (Caixa Econômica na Av. João Schumann, Voluntários da Pátria ao lado da Panvel, Av. Brasil) e 1 em Sapiranga (Chaves Barcelos, ao lado do Rissul). As 3 vagas de teste foram excluídas, a API pública passou a devolver 4 e o `vagas.geojson` foi exportado com elas. O critério de 20 vagas continua aberto.

### Sprint 3: reporte de vaga nova
- **Objetivo**: qualquer pessoa indica uma vaga sem login, e ela aparece depois da sua aprovação.
- **Escopo**: formulário público com pino arrastável, foto opcional, limite de 5 por IP por dia (hash com sal de 24h), honeypot, fila de moderação no painel, bloqueio de duplicata a menos de 25 m, recusa de coordenada fora dos dois municípios.
- **Fora de escopo**: reporte de erro em vaga existente.
- **Critério de aceite**: reporte entra como pendente e não aparece no mapa público; aprovar cria a vaga; rejeitar arquiva com motivo; sexto reporte do mesmo IP no dia é bloqueado com mensagem clara; duplicata em 24 m é barrada com aviso; coordenada em outro município devolve a mensagem de fora de área.
- **Estado**: concluída em 11/12/2026. Página `/indicar` com pino arrastável, botão de localização, tipo, quantidade, endereço, referência, observação, foto opcional até 4 MB e campo armadilha invisível. Fila de moderação no painel com miniatura da foto, aprovar e rejeitar com motivo. Link para indicar no rodapé do mapa público.
  Testado ponta a ponta: válido devolve 201; duplicata contra vaga existente e contra indicação pendente devolvem 409; fora da área, tipo inválido, coordenada ausente e honeypot preenchido devolvem 400; sexto envio do mesmo IP devolve 429; aprovar cria a vaga com `fonte=reporte_usuario` e ela aparece no mapa público; aprovar duas vezes devolve 404; foto só é servida com login (401 sem cookie); envio barrado por limite não deixa arquivo órfão. 7 testes unitários passando em `tests/geo.test.mjs`.

### Sprint 4: erro e ocupação irregular
- **Objetivo**: a comunidade sinaliza vaga que sumiu e vaga mal ocupada, sem acusar ninguém.
- **Escopo**: botão "não existe mais" com 3 relatos em 90 dias mudando o status para `em_verificacao` e alterando a aparência no mapa; botão "ocupada indevidamente" com contador agregado de 30 dias; nenhuma remoção automática.
- **Fora de escopo**: notificação à prefeitura (registrado como não-objetivo por decisão do Douglas).
- **Critério de aceite**: os 3 relatos mudam o status e o mapa mostra a diferença; a vaga não desaparece sozinha; o contador expira em 30 dias; nenhum dado pessoal é gravado no relato.
- **Estado**: concluída em 11/12/2026. Card da vaga no mapa com os botões "Não existe mais" e "Ocupada indevidamente"; pino cinza para vaga `em_verificacao`; contador de ocupação de 30 dias no card e no popup; no painel, etiqueta de status e botão "Reverificar", que devolve a vaga para verificada e zera os relatos.
  Testado: um relato não muda status; a mesma pessoa repetindo no mesmo dia é ignorada; o terceiro relato de pessoas diferentes marca `em_verificacao`; a vaga continua no mapa; o contador de ocupação soma e expira pela janela de 30 dias; tipo inválido devolve 400; vaga inexistente devolve 404; a 11ª sinalização do mesmo IP em 24h devolve 429; reverificar limpa tudo. 10 testes unitários passando.
  **Ajuste de UI em 11/12/2026**: detalhe e ações ficam num único lugar, o balão branco do mapa, com os botões "Não existe mais" e "Ocupada indevidamente" dentro dele e o pino selecionado marcado por anel azul. Houve uma tentativa de substituir o balão por um card fixo abaixo do mapa, revertida a pedido do Douglas, que preferia o balão branco ao tocar na vaga.
  **Rota em 11/12/2026**: botão "Ir até o local" no topo das ações do balão. No Android usa `geo:lat,lon?q=lat,lon(rótulo)`, que abre o seletor do sistema com Waze, Google Maps e outros instalados. Em outras plataformas abre `https://www.google.com/maps/dir/?api=1&destination=lat,lon` em nova aba. A API passou a devolver `lat` e `lon` nas propriedades para alimentar isso.

### Sprint 5: acessibilidade, PWA e honestidade do dado
- **Objetivo**: o app passa no critério WCAG 2.1 AA e se comporta como app instalado.
- **Escopo**: manifesto e instalação na tela inicial, alvos de toque grandes, contraste, navegação por leitor de tela, texto redimensionável, marcação "não verificada há mais de 12 meses".
- **Fora de escopo**: app nativo.
- **Critério de aceite**: navegação completa pelo TalkBack no Android, contraste conferido, funciona com fonte do sistema em 200%, instala na tela inicial, e a vaga antiga mostra o aviso de verificação.
- **Estado**: concluída em 11/12/2026, com uma ressalva de validação humana descrita no fim.
  PWA: `manifest.webmanifest` com ícones 192 e 512, `theme-color`, `apple-touch-icon`, instalação em tela cheia e service worker com cache do shell e estratégia de rede primeiro na navegação (para não prender versão antiga). Todos servindo com content-type correto. Ícones gerados por script, com pictograma de acessibilidade.
  Leitor de tela: o mapa é canvas e não tem conteúdo acessível, então foi adicionada uma lista em `<details>` com as mesmas informações do mapa, um item por vaga, com tipo, quantidade, endereço, referência, data e botão "Ir até o local". Confirmado no DOM: 4 itens renderizados.
  Contraste: todos os pares de texto passam AA (o pior é 4,51 no botão azul). O único par abaixo de 3:1 era a borda, que é limite de componente interativo (WCAG 1.4.11), e foi clareada: `--borda` de `#3a3a3a` para `#6b6b6b` (3,69 contra o fundo) e a borda dos botões do balão para `#8a8a8a` (3,14).
  Escala de texto: `body` passou de `font-size: 18px` para `112.5%`, e nenhum `font-size` em px sobrou no CSS, então a preferência de fonte do sistema escala o app.
  Vaga antiga: o servidor devolve `desatualizada` quando `verificado_em` é anterior a 365 dias, e o balão mostra "Não verificada há mais de 12 meses". Testado marcando a vaga 8 como 15/01/2024 (campo virou `true`) e revertendo para hoje (virou `false`).
  **Ressalva**: navegação com TalkBack real depende de aparelho, e não foi possível automatizar. Fica como validação do Douglas no celular.

### Sprint 6: operação
- **Objetivo**: o projeto sobrevive a você ficar uma semana fora.
- **Escopo**: backup diário por `pg_dump` com retenção, export semanal do inventário para o Git, README com o passo a passo de subir, backup e restaurar, e teste de restauração de verdade.
- **Fora de escopo**: monitoramento externo, alerta.
- **Critério de aceite**: restaurar do backup num container limpo devolve o inventário completo; README permite a uma pessoa de fora subir do zero.
- **Estado**: concluída em 11/12/2026. `scripts/backup.sh` gera `pg_dump` comprimido em `/var/backups/vaga-acessivel`, valida o gzip e exige as três tabelas antes de aceitar o arquivo, com retenção de 14 dias. `scripts/testar-restauracao.sh` sobe um Postgres limpo, restaura o último backup e confere contagem de vagas, coordenadas e presença de todas as tabelas: passou com 4 vagas. `scripts/exportar-inventario.sh` exporta do banco e commita só quando o dado muda, provado rodando duas vezes seguidas (a segunda diz "sem mudanca"). Dois systemd timers instalados e testados por `systemctl start`: backup diário às 03:20 e export semanal na segunda às 04:20, ambos em America/Sao_Paulo. README com subida do zero, variáveis, nginx, backup, restauração e o que é dado pessoal. `docs/nginx-exemplo.conf` adicionado.

## Pendências

- **Registrar o domínio** `vagaacessivel.com.br` no Registro.br, ordem de R$ 40 por ano. Hoje o app vive em `vagaacessivel.dougllassillva.com.br`.
- **Validar acessibilidade no aparelho**: instalação na tela inicial e navegação com TalkBack, que não podem ser automatizadas daqui.
- **Ampliar o inventário**: 4 vagas reais cadastradas, meta da Sprint 2 era 20. A Sprint 3 existe justamente para a comunidade preencher o resto.
- **Street View API** segue adiada até o projeto justificar o pré-pagamento de R$ 170. Os scripts de coleta estão prontos em `scripts/`.
- **Divulgar**: o app só ganha valor com uso. Caminhos naturais são grupos de PCD e idosos da região, associações locais e a Rizzo Parking, que opera a Área Azul de Sapiranga e tem o georreferenciamento das vagas.

## Revisão de segurança (11/12/2026)

Documento completo em `docs/REVISAO-SEGURANCA.md`. Seis achados corrigidos, entre eles dois de severidade alta: XSS armazenado no balão do mapa (endereço digitado no formulário público era interpolado em HTML) e `@fastify/static` desatualizado com quatro advisories de path traversal. Também corrigidos: upload que aceitava qualquer conteúdo com nome de imagem, arquivo inexistente que devolvia HTML com 200, ausência de CSP/HSTS/Permissions-Policy e permissões frouxas em `.env` e nos backups. `npm audit --omit=dev` passou de 3 pacotes vulneráveis para zero.

## Lições operacionais

- **Teste de dentro da VPS dá falso negativo.** A OCI não faz hairpin no próprio IP público: `curl https://estacionamentos.dougllassillva.com.br/` disparado da instância falha com timeout, e o serviço está no ar. Para provar acesso público, testar de fora (o `curl` para `https://r.jina.ai/<url>` devolve o corpo real) ou usar `--resolve` apontando para `127.0.0.1`.
- **`certbot` com DNS-01 pode falhar no finalize com `Certificate not found`.** É transitório do lado do Let's Encrypt: repetir o mesmo comando emite o certificado.
- **A credencial do Cloudflare que o certbot usa serve para criar registro DNS**, então subdomínio novo não depende de abrir o painel.
- **`gzip on` no `nginx.conf` não comprime JS.** O `gzip_types` daquele arquivo está comentado, e o default é só `text/html`. Medir peso pelo nginx, nunca direto na porta do app: o app entrega 1,28 MB e o nginx com `gzip_types` entrega 355 KB.
- **Screenshot do Chromium snap não sai do sandbox.** `--screenshot` responde "bytes written" mas o arquivo fica no `/tmp` privado do snap. Para provar renderização, usar `--dump-dom` e conferir o estado no DOM.
- **`docker compose` interpola `$` dentro do valor lido do `.env`.** Um hash no formato `scrypt$salt$hash` chega ao container como a string `scrypt`, sem erro, apenas com um `warning` de "variable is not set". Qualquer segredo com `$` precisa de separador alternativo (foi adotado `scrypt:salt:hash`) ou de escape `$$`.
- **Não gerar hash de senha em Python para verificar em Node.** `hashlib.scrypt` com `bytes.fromhex(salt)` usa 16 bytes de salt, e o `crypto.scryptSync` do Node trata a mesma string hex como UTF-8, com 32 bytes. Os dois nunca validam entre si. O hash tem que ser gerado pelo mesmo runtime que verifica: `scripts/gerar-hash-admin.mjs`, rodado via `docker run --rm -v <projeto>:/w -w /w node:24-alpine`.
- **Satélite não serve para levantar vaga PCD.** No Esri World Imagery a área urbana de Sapiranga tem imagem até z19 (0,3 m por pixel), e z20 e z21 devolvem "Map data not yet available". Em z19 o símbolo de acessibilidade pintado no asfalto fica com poucos pixels e a leitura é impossível, inclusive com modelo de visão. O levantamento depende de Street View ou de conferência em campo.
- **Volume nomeado nasce com dono root e o processo roda como `node`.** A primeira foto enviada falhou com `EACCES` porque o volume foi criado `root:root`. Solução: criar o diretório no Dockerfile com `chown node:node` **antes** do ponto de montagem existir na imagem, e recriar o volume (`docker compose rm -sf app`, `docker volume rm`, subir de novo). Volume antigo não herda a correção.
- **Upload gravado antes da validação deixa arquivo órfão.** Salvar o arquivo durante a leitura do multipart e só depois checar limite de IP significa que a requisição recusada deixa foto no disco para sempre. Segurar o buffer em memória e escrever só depois de todas as regras passarem resolve, e o teste que compara a contagem de arquivos antes e depois prova.
- **`node --test tests/` não aceita diretório no Node 22.** Passar a pasta devolve `MODULE_NOT_FOUND`. Usar `node --test tests/*.test.mjs`.
- **Sem `trustProxy`, todo usuário atrás do nginx chega como `127.0.0.1`.** Isso faz o limite por IP virar limite global e a contagem de relatos distintos nunca passar de um. Solução: `trustProxy: true` no Fastify **e** o nginx sobrescrevendo `X-Forwarded-For` com `$remote_addr`. Nunca usar `$proxy_add_x_forwarded_for`, que preserva o valor enviado pelo cliente e permite falsificar IP para burlar limite.
- **Teste de limite passa por vacuidade se não houver a tentativa excedente.** Uma asserção do tipo "10 aceitas e 0 bloqueadas" fica verde sem provar nada quando o loop faz exatamente 10 chamadas. Todo teste de limite precisa de uma chamada a mais, e o IP tem que ser novo a cada execução, senão o contador acumulado de execuções anteriores muda o resultado.
- **Regra de negócio não deve morar em módulo que importa banco.** `sinalizacoes.js` importa `pg`, que não existe no host, então qualquer teste que o importasse falhava na carga. Constantes e funções puras foram para `src/regras.js`, testável sem dependência instalada.
- **Duplicação de detalhe é o problema, não o balão.** Manter balão do MapLibre e card fixo ao mesmo tempo mostra os mesmos dados duas vezes e ocupa a tela à toa. A primeira tentativa foi eliminar o balão e deixar só o card; o Douglas preferiu o balão branco, que é o padrão que ele reconhece ao tocar na vaga. Regra adotada: **uma única superfície de detalhe por vaga, com as ações dentro dela**, e o pino selecionado marcado por anel para não perder a referência. Antes de remover um elemento de UI que o usuário já viu funcionando, perguntar.
- **`.dockerignore` sem âncora exclui diretório homônimo em qualquer nível.** A linha `public` derrubou `web/public` do contexto de build, e o `manifest.webmanifest`, o `sw.js` e os ícones simplesmente não chegaram no `dist`, sem erro nenhum. Usar `/public` e `/dist`, ancorados na raiz.
- **`font-size` em px ignora a preferência de fonte do usuário.** `body { font-size: 18px }` trava o app em 18 pixels mesmo se a pessoa configurou fonte grande no sistema. `112.5%` mantém o mesmo tamanho visual e escala junto, e nenhum `font-size` em px deve sobrar no CSS.
- **Borda é o par de contraste que mais escapa.** Todo texto pode passar em AA e a borda do botão continuar abaixo de 3:1, que é o mínimo da WCAG 1.4.11 para limite de componente interativo. Cinza escuro sobre fundo preto quase sempre reprova: `#3a3a3a` dá 1,73; `#6b6b6b` dá 3,69.
- **Mapa em canvas não tem conteúdo para leitor de tela.** Nenhum `aria-label` resolve um canvas: é preciso uma lista alternativa em HTML com as mesmas informações. Um `<details>` com um item por vaga resolve sem roubar espaço do mapa.
- **Arquivo copiado no build pertence a root.** `vagas.geojson` entrou na imagem como `root` e o processo, rodando como `node`, não conseguia sobrescrever no export (`EACCES`). Todo arquivo que o processo precisa escrever tem que entrar no `chown` do Dockerfile, não só os diretórios.
- **Timestamp em arquivo versionado quebra a idempotência.** Com `gerado_em: new Date()` dentro do `vagas.geojson`, cada export gerava diff e commit mesmo sem nenhuma mudança de dado. O arquivo versionado só leva dado; metadado de geração fica na resposta HTTP, que não é versionada.
- **Não existe `crontab` nesta VPS.** O agendamento é por systemd timer, que é o padrão já usado aqui (`vps-backup`, `contas-copiar-mensal`), com fuso declarado no próprio `OnCalendar` e não em `Timezone=`.
- **A raiz da home pode ser varrida e esvaziada pelo ambiente.** Um guard automático move qualquer diretório novo na raiz da home para a lixeira, com debounce, então o backup ficou em `/var/backups` (mesmo raciocínio vale para qualquer serviço com essa política).
- **`pg_isready` responde antes do banco existir.** Durante a inicialização do container Postgres, o `pg_isready` já aceita conexão enquanto o banco do `POSTGRES_DB` ainda está sendo criado, e o `psql -d vagas` falha com "database does not exist". Esperar por `psql -d <banco> -c 'select 1'` é o que prova que está pronto.

- **`setHTML` do MapLibre é sink de XSS quando o texto vem do banco.** Endereço digitado no formulário público e aprovado no painel vira HTML executado para todo visitante. Toda interpolação em string de HTML precisa passar por escape, mesmo campo que "parece só texto".
- **Validação de upload por mimetype declarado não é validação.** Qualquer um envia HTML renomeado para `.jpg` e o servidor aceita. Conferir a assinatura real do arquivo (JPEG, PNG, WebP) é o mínimo antes de gravar.
- **`npm audit --omit=dev` é parte do deploy, não luxo.** `@fastify/static` na versão do template acumulava quatro advisories de path traversal; o audit pegaria isso na primeira semana.
- **Fallback de SPA serve HTML para qualquer arquivo inexistente.** `/favicon.ico` e `/robots.txt` respondiam 200 com HTML. Regra por extensão (404 quando tem extensão e o arquivo não existe) resolve sem quebrar `/admin` e `/indicar`.
- **CSP precisa ser testada com o mapa carregado, não só aplicada.** Adivinhar a allowlist de tile quebra o app em silêncio. `chromium --headless --enable-logging=stderr` mostra as violações e prova que o canvas renderizou.
- **`curl` normaliza `../` antes de enviar.** Teste de path traversal com curl comum não prova nada: o servidor recebe `/etc/passwd` e responde 200 com o HTML do app. Use `--path-as-is` e confira o CONTEÚDO, não só o status.

- **"Map data not yet available" nao e limite de zoom do mapa, e corte de `maxzoom` nas CAMADAS do estilo.** O estilo do OpenFreeMap declara `maxzoom: 14` em todas as camadas; acima disso nenhuma camada e desenhada e sobra o fundo. Baixar o estilo, remover esse corte e passar o objeto para o Map acabou com a mensagem, porque o MapLibre passa a desenhar com o tile 14 esticado (overzoom).
- **Medir qualidade de mapa por pixel engana.** Ruas finas ocupam pouco da area, entao "93% de fundo" nao quer dizer mapa vazio. `queryRenderedFeatures` por camada da o numero real: z15=75 feicoes, z16=31, z17=12, z18=6. O teto util saiu dai, e ficou em 16.
- **Cookie com `Secure` nao e enviado em teste por HTTP local.** Testar o painel por `http://127.0.0.1` da 401 mesmo com login 200. Passar pelo nginx com `curl -k --resolve host:443:127.0.0.1` reproduz o painel real.
- **React controlled input nao aceita `input.value = x` por JavaScript.** O estado nao atualiza e o submit sai vazio. Pelo DevTools Protocol, usar `Input.insertText` depois do `focus()`.
- **Expor o mapa com `window.__mapa` so quando a URL tem `?debug`** permite diagnosticar zoom, camadas e feicoes renderizadas sem deixar atalho aberto em producao.

- **`setStyle` apaga as layers e sources que voce adicionou.** Ao trocar entre mapa e satelite, o MapLibre recarrega tudo e as layers de vaga somem. A reposicao precisa acontecer no `style.load`, e `isStyleLoaded()` evita tentar `addSource` com estilo no meio do carregamento.
- **Trocar de camada nao pode reenquadrar o mapa.** `fitBounds` preso ao estado das vagas resetava o zoom a cada troca de vista. Separar em efeito proprio (dependencia so nas vagas) manteve o zoom do usuario.
- **`maxZoom` e por vista, nao global.** Vetorial para em 16 porque o dado acaba ali; satelite da Esri tem detalhe real em 18. Um teto unico obrigava a escolher entre um mapa pobre e um mapa vazio.

- **Mapa criado em `fetch` assíncrono quebra o efeito que depende dele.** O estilo e baixado antes de criar o mapa; o efeito que monta as camadas rodava antes do mapa existir, saía cedo e nunca voltava. Sintoma: F5 mostrava pagina sem nenhuma vaga, e trocar de camada "consertava" porque mudava outra dependencia. Sinal explicito de `mapaPronto` (no evento `load`) resolve.
- **Filtro por cidade sem campo no banco: usar proximidade do centro.** Com duas cidades vizinhas, o ponto mais proximo com limite de ~4,5 km separa bem e nao exige migracao. Se o projeto crescer para mais municipios, o certo passa a ser coluna `cidade` no banco.
- **Duas vagas legitmas no mesmo ponto nao sao duplicata.** PCD e idoso lado a lado compartilham coordenada; a separacao e visual (`separarSobrepostas`). Ja duas vagas a 15 m com o mesmo endereco sao candidatas a duplicata e merecem conferencia manual.

- **`style.load` dispara antes de `isStyleLoaded()` virar verdadeiro.** Checar `isStyleLoaded()` dentro do handler do proprio evento aborta a criacao da camada, e o mapa fica sem nada. No evento, montar direto; usar a checagem so fora dele.
- **Handler registrado com id de layer acumula a cada `setStyle`.** Recolocar a camada reativa os handlers antigos e um clique abre varios baloes. Um handler por mapa, filtrando com `queryRenderedFeatures`, resolve.
- **Endereco reverso em cidade pequena repete o municipio no campo bairro.** O Nominatim devolve `suburb` igual a `city`; comparar antes de montar o texto evita "Sapiranga, Sapiranga".
- **Ponto sem rua no OSM nao tem endereco, mas tem referencia util.** Usar os tres primeiros campos do `display_name` da ao conferente algo melhor que vazio.


- **Nome de classe generico colide entre telas.** `.grupo` ja existia no CSS do formulario com padding proprio, e reaproveitar o nome fez a barra de filtros herdar 22px de sobra. Prefixo por componente (`.barra-grupo`) evita o problema sem precisar auditar o arquivo inteiro.
- **Barra de filtros no celular precisa de grupos, nao de uma linha com rolagem.** Tres grupos com rotulos curtos quebram em duas linhas; medir altura e numero de linhas no navegador (390x844) mostrou 234px antes e 116px depois.
- **Seletor nativo e melhor que chips quando o espaco aperta.** A cidade vira `<select>` abaixo de 640px e volta a ser chips no desktop; o resto do layout nao muda.

## Histórico

- **11/12/2026**: Barra de filtros reorganizada para celular: tres grupos (tipo, cidade, camada), rotulos curtos (Todas, PCD, Idoso) e cidade como `select` nativo abaixo de 640px. Altura da barra caiu de 234px para 116px em duas linhas, sem rolagem lateral; desktop segue em uma linha.
- **11/12/2026**: Bug do satelite corrigido (setStyle assincrono montava as camadas no estilo antigo; agora espera `style.load` e os handlers sao unicos por mapa). Painel ganhou as vagas ja cadastradas desenhadas no mapa com enquadramento inicial, `maxZoom` 19 e preenchimento automatico de endereco por geocodificacao reversa ao clicar ou arrastar o pino (`GET /api/admin/reverso`).
- **11/12/2026**: Corrigido bug de F5 que abria a pagina sem nenhuma vaga (faltava sinal de mapa pronto para o efeito das camadas). Mapa ganhou **filtro por cidade** (Todas, Sapiranga, Campo Bom) que filtra a lista e posiciona o mapa; cidade inferida pela proximidade do centro, com testes. Estado do banco: 12 vagas, sendo 4 cadastradas pelo painel (Rua Tiradentes).
- **11/12/2026**: Repositorio publicado como **publico** (https://github.com/dougllassillva27/vaga-acessivel), com descricao, homepage, topicos, licenca MIT e secret scanning com push protection ativos. Antes de publicar: varredura de segredos no working tree e no historico (`git log -S` por valor de cada chave do `.env` e da senha do painel), remocao do IP publico da VPS, troca de caminhos absolutos por caminhos derivados do proprio script, `.env.example`, e verificacao por clone anonimo.
- **11/12/2026**: Mapa publico ganhou alternancia **Mapa / Satelite**. Satelite (Esri, detalhe real ate z18) resolve o limite do vetorial, que acaba em z16. Testado no navegador: satelite em z18 com 8 vagas desenhadas, volta para mapa preservando zoom e layers. Script `scripts/verificar-vistas.py`.
- **11/12/2026**: Zoom corrigido de verdade: o estilo era o culpado (camadas cortadas em z14), nao o mapa. Overzoom habilitado e teto util medido em z16. Painel ganhou **editar vaga** (`PATCH /api/admin/vagas/:id`) com pino arrastavel, botao que muda para "Salvar alteracoes" e cancelar; validado no navegador com 8 vagas. Diagnostico por `?debug` e scripts `verificar-edicao-api.py` e `verificar-admin-ui.py`.
- **11/12/2026**: Lista de vagas passou a se anunciar como fechavel (titulo muda para "Fechar a lista de vagas", seta que gira e botao "Fechar a lista" no fim, devolvendo o foco ao titulo). Pinos de vagas na mesma coordenada sao separados na renderizacao (`web/src/sobrepostas.js`), sem alterar o dado. Quatro vagas novas em Campo Bom (Av. Brasil 3035 e Av. Adriano Dias), total de 8. Comportamento provado no navegador via `scripts/verificar-lista-ui.mjs`.
- **11/12/2026**: Revisão de segurança concluída. Corrigidos XSS armazenado no balão, `@fastify/static` vulnerável (agora zero no `npm audit`), upload sem validação de assinatura, arquivo inexistente devolvendo HTML e falta de CSP/HSTS/Permissions-Policy; `.env` e backups fechados em 600. Adicionados `robots.txt`, `sitemap.xml`, `package-lock.json` e CI de testes.
- **11/12/2026**: Sprint 6 concluída. Backup diário validado e testado por restauração real em Postgres limpo, export semanal idempotente, dois systemd timers ativos, README de subida do zero e exemplo de nginx. Correções no caminho: `EACCES` do export (`vagas.geojson` era root na imagem), timestamp que fazia o export commitar sem mudança, destino de backup movido da home para `/var/backups` porque o guard `raiz-limpa` varria a home, e espera de restauração passou a checar o banco e não só o `pg_isready`.
- **11/12/2026**: Sprint 5 concluída. PWA instalável com manifest, ícones e service worker; lista acessível em `<details>` com as mesmas informações do mapa; contraste de texto em AA e bordas em 3:1; tipografia passou a escalar com a preferência do sistema; aviso de vaga não verificada há mais de 12 meses vindo do servidor. Correção de build: `.dockerignore` sem âncora estava descartando `web/public`.
- **11/12/2026**: Sprint 4 concluída. Botões "Não existe mais" e "Ocupada indevidamente" no card da vaga, pino cinza para `em_verificacao`, contador de 30 dias, reverificação no painel. `trustProxy` ligado e nginx passou a sobrescrever `X-Forwarded-For`, corrigindo o limite por IP em produção. Banco devolvido ao estado limpo: 4 vagas verificadas, zero sinalizações.
- **11/12/2026**: Sprint 3 concluída. Reporte público em `/indicar` com foto opcional, honeypot, limite de 5 por IP em 24 horas e bloqueio de duplicata em 25 m; moderação no painel com aprovar e rejeitar; tabela `reportes` e volume `fotos` criados. Banco limpo dos dados de teste e mantido com as 4 vagas reais.
- **11/12/2026**: Sprint 1 concluída. OpenFreeMap servindo os tiles sem chave, React com MapLibre, tabela `vagas` criada no boot, seed de 3 pontos de teste, filtro por tipo lido da URL (`?tipo=pcd`), gzip ligado no server block. Endereço oficial passou a ser `https://vagaacessivel.dougllassillva.com.br` e o provisório redireciona 301.
- **10/12/2026**: Sprint 0 concluída. Containers `estacionamentos-app-1` (Fastify em `127.0.0.1:8400`) e `estacionamentos-db-1` (Postgres 16, sem porta publicada), `restart: unless-stopped`, nginx com cert Let's Encrypt DNS-01 válido até 10/03/2027, health respondendo publicamente.
- **10/12/2026**: nome e domínio decididos por medição de whois: Vaga Acessível, `vagaacessivel.com.br` livre.
- **10/12/2026**: skill `prd-vivo` importada do Muse para o acervo e ligada à `prd-tecnico`.
