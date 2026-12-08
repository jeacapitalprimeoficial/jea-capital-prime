# Integrações

> Última revisão: 08/12/2026

## Cartas contempladas

Código: `supabase/functions/_shared/cartas.js`. A J&A é **parceira e revendedora** dos dois sites abaixo, e o uso das cartas foi autorizado (decisão registrada no ROADMAP em 07/12/2026).

| Fonte | Como é lida | Endereço | Observações |
|---|---|---|---|
| **PlayContempladas** (`playcontempladas`) | API JSON: `{ total, cotas: [{ codigo, segmento, administradora, status, credito, entrada, parcela, prazo, saldo_devedor, vencimento, transferencia, fundo_comum, seguro, observacoes }] }` | `PLAYCONTEMPLADAS_API` (padrão `https://api.playcontempladas.com.br/v1/playcontempladas.com.br/contempladas/list`) | ~2.200 cartas, com entrada. A API não libera CORS: só o servidor consegue ler. |
| **Fraga e Bitello** (`fraga`) | HTML da página de contemplados. Cada carta vem em JSON dentro do atributo `selectedRows.push({...})` do botão de seleção | `FRAGA_URL` (padrão `https://fragaebitelloconsorcios.com.br/contemplados`) | ~300 cartas, **sem entrada** no site público (só na área do parceiro). Hoje **todas** também estão no PlayContempladas (código base igual, ex.: `14611` = `14611-4`). Se a Fraga mudar o HTML, a leitura para de funcionar e o painel mostra o erro na tabela de fontes. |
| **Cartas próprias** (`propria`) | Cadastro no painel ou planilha | — | Excluíveis; destaque opcional. |
| **Amostra** (`amostra`) | `JEA_CARTAS_AMOSTRA` em `js/data.js` | — | Desligada por padrão; entra só se nenhuma outra fonte tiver cartas. |

**Atualização:** a cada 30 minutos (`VALIDADE_MIN`). Se a fonte nunca foi carregada, a primeira visita à vitrine espera a leitura; depois, a atualização roda em segundo plano (`EdgeRuntime.waitUntil` no Supabase). Botão "Atualizar agora" no painel. Uma falha não apaga as cartas já gravadas.

**Acréscimo da J&A (intermediação):** valor fixo somado à **entrada** das cartas de parceiros (PlayContempladas, Fraga e Bitello e a amostra, que é cópia de cartas de parceiro): **R$ 5.000 em imóvel e R$ 2.000 em veículo**, editáveis no painel (`configuracoes.comissao`). O banco guarda sempre o valor original do parceiro; o acréscimo é aplicado na leitura (`entradaSite()` em `cartas.js`), então cada atualização das cartas usa o valor novo do parceiro. Crédito, parcelas e saldo devedor **nunca** mudam (são da administradora). Cartas próprias da J&A não recebem acréscimo (preço final). Cartas "sob consulta" continuam sob consulta. O painel mostra as duas entradas (parceiro e site) e o lead guarda ambas.

**Repetidas:** cartas com o mesmo crédito, prazo e parcela em **fontes diferentes** aparecem uma vez só. Fica a versão com entrada informada; no empate vale a ordem própria → PlayContempladas → Fraga → amostra; destaque tem prioridade. Dentro da mesma fonte nada é removido.

**Normalização:** segmento → `imóvel`/`veículo`; status → `disponível`/`reservada` (Fraga `Reservar` = disponível); datas → AAAA-MM-DD; números no formato brasileiro (`1.234,56`) ou internacional.

### Adicionar uma nova fonte de cartas

1. Em `cartas.js`, inclua a fonte em `FONTES` (nome, prefixo de uma letra único, `remota: true`).
2. Escreva uma função `lerNovaFonte()` que devolva a lista no formato interno (`codigo, segmento, administradora, status, credito, entrada, parcela, prazo` + opcionais) e registre em `LEITORES`.
3. Inclua a fonte em `FONTES_PADRAO` (ligada ou não) e na ordem de preferência `pref` de `listarPublico`.
4. Se a fonte puder ser atualizada pelo botão do painel, inclua-a na lista aceita por `POST /api/admin/cartas/atualizar` (`app.js`).
5. Atualize esta página, `API.md` e o ROADMAP.

### Planilha de cartas próprias

Primeira linha com os nomes das colunas (acentos, maiúsculas, espaços e `_` são ignorados):
`codigo*`, `tipo` (imóvel/veículo), `administradora*`, `credito*`, `entrada`, `parcelas*`, `valor_parcela*`, `situacao` (disponível/reservada), `vencimento` (dd/mm/aaaa ou aaaa-mm-dd), `saldo_devedor` (se vazio = parcelas × valor), `taxa_transferencia`, `fundo_comum`, `seguro`, `observacoes`.
Aceita `.xlsx`, `.xls` e `.csv` (lidos no navegador com SheetJS 0.18.5 via cdnjs). Até 5.000 linhas por envio.

## WhatsApp

- Links `https://wa.me/<numero>?text=<mensagem>` montados por `waLink()` em `js/app.js`, com o número de `configuracoes.empresa.whatsapp`. **Número oficial: +55 14 99656-8433** (`5514996568433`), cadastrado em 07/12/2026; alterável em Painel › Editar site.
- Celular: abre o aplicativo. Computador: abre o WhatsApp Desktop, se instalado, ou o WhatsApp Web.
- O lead é gravado **antes** de abrir o WhatsApp (o cliente informa nome, WhatsApp e e-mail uma vez).
- Sem número válido (`55` + DDD + 8/9 dígitos), o site não abre o WhatsApp: mostra "Recebemos seu contato!" e o painel exibe alerta.
- Mensagem de carta: código, tipo, administradora, crédito, entrada (com o acréscimo), parcelas. Junção: todas as cartas e os totais.
- Não há envio automático de mensagens (sem API do WhatsApp Business). Ver ROADMAP.

## Supabase

- **Edge Function `api`** (`supabase/functions/api/index.js`), publicada com `verify_jwt = false` (o site usa o próprio login).
- Banco via `SUPABASE_DB_URL` (automático). Storage via `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (automáticos).
- Primeira execução: cria tabelas (`schema.js`), aplica colunas novas, cria buckets e o conteúdo padrão.
- `npm run migrar-supabase` copia o banco local e os arquivos (exige `server/.env`).
- **Região:** a função deve rodar na **mesma região do banco**; senão cada consulta atravessa continentes (~175 ms cada; respostas de ~5 s). O site manda `forceFunctionRegion=<região>` em toda chamada (`js/config.js` → `JEA_API_REGIAO`, gravado pela publicação a partir da variável `SUPABASE_REGION`, padrão `sa-east-1`). Projeto atual: `exwuxfkqgitxuxkssmhs` em **sa-east-1 (São Paulo)** — conexão ~20 ms, consultas ~2 ms, respostas ~0,1–0,5 s. (O primeiro projeto, `rvwfmtdumoknwqoikplo`, estava em us-west-2/Oregon, foi substituído e **apagado** em 08/12/2026.)
- **Contas (desde 08/12/2026):** projeto na organização do dono; a publicação usa o token do dono (segredo `SUPABASE_ACCESS_TOKEN` no GitHub). Se ele apagar esse token, a publicação da função falha até um novo ser colocado no GitHub. Segredo `ALLOWED_ORIGINS` ativo com os dois endereços do domínio.
- **Chave de acesso:** o `SUPABASE_ACCESS_TOKEN` precisa ter permissão na organização do projeto; sem isso a publicação falha com erro 403 ("necessary privileges").
- **Diagnóstico:** toda resposta da API traz o cabeçalho `Server-Timing` (tempo total, conexão, preparo, se a função foi reaproveitada e, na primeira chamada, o tempo de abrir a conexão e da 1ª consulta).
- Limites relevantes: 150 s por requisição (plano gratuito) e pouco tempo de CPU por requisição. Projetos gratuitos são pausados após ~1 semana sem acesso.

## GitHub (Pages + Actions)

- `.github/workflows/publicar.yml`: a cada envio para `main`, confere o formato da configuração, publica a função no Supabase (variável `SUPABASE_PROJECT_REF`, segredo `SUPABASE_ACCESS_TOKEN`, opcionais `SUPABASE_REGION` e `SITE_URL` — domínio próprio, usado na imagem de compartilhamento das páginas) e o site no GitHub Pages, gravando `js/config.js` com o endereço e a região da API. Se a publicação da função falhar, o motivo aparece como aviso público do GitHub (sem expor o token).
- **Publicado em:** https://www.jeacapitalprime.com.br (GitHub Pages do repositório `jeacapitalprimeoficial/jea-capital-prime`, domínio no Registro.br, HTTPS Let's Encrypt) · API: https://exwuxfkqgitxuxkssmhs.supabase.co/functions/v1 (região sa-east-1)
- Pages gratuito exige repositório público (o código não contém segredos).
- **Domínio:** `jeacapitalprime.com.br` no Registro.br (DNS do Registro.br: 4 A + 4 AAAA para o GitHub, CNAME `www` → `jeacapitalprimeoficial.github.io`, TXT `_github-pages-challenge-jeacapitalprimeoficial` — nunca apagar). Vence em 08/12/2027. Sem `www` e `http://` redirecionam para `https://www.`.
- **Suporte:** quem altera o código precisa ser colaborador do repositório; o que é enviado à `main` é publicado em 1–3 min.

## Bibliotecas externas no navegador

> Desde 08/12/2026 as páginas têm **Content-Security-Policy**: qualquer serviço externo novo (script, fonte, imagem, API, Pixel/Analytics) precisa ser incluído na regra `<meta http-equiv="Content-Security-Policy">` das 6 páginas, senão o navegador bloqueia.

| Biblioteca | Onde | Para quê |
|---|---|---|
| Google Fonts (Cinzel, Cormorant Garamond, Inter, Montserrat 300/500 no nome da marca) | todas as páginas | Tipografia |
| SheetJS `xlsx@0.18.5` (cdnjs) | `admin.html`, sob demanda | Ler planilhas |
| Unsplash (imagem padrão do topo) | `index.html` | Substituível no painel |

## Origens de lead registradas

`Story` · `Simulação rápida (home)` · `Simulador — início` · `Simulação concluída` · `Carta contemplada` · `Junção de cartas` · `Cadastro para ver entradas` · `Alerta de cartas` · `Pop-up de saída` · `Consultoria de investimento` · `Cadastro na Área do Cliente` · `Indicação de cliente`
