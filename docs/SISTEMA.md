# Sistema — visão geral

> Última revisão: 11/12/2026

Site da **J&A Capital Prime** (consórcio de imóveis e automóveis, cartas contempladas e investimentos). Capta leads, simula consórcios com as parceiras (Rodobens, HS Consórcios, Serello), exibe cartas contempladas de parceiros e tem Área do Cliente e Painel do Fundador.

## Arquitetura

```
Navegador ──► site estático (jea-capital-prime/)
                 │  fetch(JEA_API_BASE + "/api/...")
                 ▼
            API (núcleo único: supabase/functions/_shared/app.js)
                 ├── local:     server/server.js (Node 22+) + SQLite (server/data/jea.db) + disco (server/data/storage)
                 └── produção:  Supabase Edge Function "api" (Deno) + PostgreSQL + Supabase Storage
                 │
                 ├── cartas.js → PlayContempladas (API JSON) e Fraga e Bitello (página HTML)
                 └── WhatsApp: o site monta links wa.me com o número cadastrado no painel
```

- **Um único núcleo de API** roda nos dois ambientes. Ele usa apenas recursos comuns ao Node e ao Deno (Web Crypto, fetch, `node:buffer`).
- **Banco portátil:** as consultas usam SQL comum a SQLite e PostgreSQL, com `?` como parâmetro. O `db.js` converte para `$1, $2…` no PostgreSQL.
- **Arquivos gerados:** `supabase/functions/_shared/data.js`, `calc.js` e `schema.js` são cópias feitas por `scripts/sincronizar.js` (roda no `npm start` e na publicação). **Edite os originais** em `jea-capital-prime/js/` e `supabase/schema.sql`.

## Estrutura de pastas

| Caminho | Papel |
|---|---|
| `jea-capital-prime/` | Site estático (publicado no GitHub Pages) |
| `jea-capital-prime/js/config.js` | `window.JEA_API_BASE` — vazio no local; a publicação grava `https://<ref>.supabase.co/functions/v1` |
| `jea-capital-prime/js/data.js` | Conteúdo padrão (empresa, home, parceiras e taxas, financiamento, cartas de amostra). Usado só para preencher o banco na primeira vez |
| `jea-capital-prime/js/calc.js` | Fórmula da simulação, usada pelo site e pela API |
| `jea-capital-prime/js/app.js` | Núcleo do front-end (objeto global `JEA`) |
| `jea-capital-prime/js/stories.js` | Barra de stories e visualizador (`JEA.stories.montar`) |
| `supabase/functions/_shared/app.js` | Rotas e regras da API |
| `supabase/functions/_shared/cartas.js` | Fontes de cartas, importação, vitrine, cartas próprias |
| `supabase/functions/_shared/db.js` | Conexão e esquema (SQLite/PostgreSQL) e migrações de colunas |
| `supabase/functions/_shared/storage.js` | Arquivos (disco local ou Supabase Storage) |
| `supabase/functions/_shared/env.js` | Leitura de variáveis no Node e no Deno |
| `supabase/functions/api/index.js` | Edge Function (adaptador `Deno.serve` → `handle`) |
| `server/server.js` | Servidor local: arquivos do site + mesma API |
| `server/scripts/migrar-para-supabase.js` | Copia banco e arquivos locais para o Supabase |
| `scripts/sincronizar.js` | Gera as cópias em `_shared/` |
| `scripts/verificar-docs.js` | Confere se `docs/API.md` lista todas as rotas do código |
| `.github/workflows/publicar.yml` | Publica API (Supabase) e site (GitHub Pages) a cada envio para a branch `main` |

## Páginas do site

| Página | Função | Captação de lead (origem gravada) |
|---|---|---|
| `index.html` | Home: hero com simulação rápida, resultados, cartas em destaque, comparativo, mercado, parceiras, FAQ, depoimentos (só se houver aprovados) | `Simulação rápida (home)`, `Carta contemplada`, `Pop-up de saída` |
| `simulador.html` | Simulador em 5 etapas (dados obrigatórios → tipo → administradora → valores → resultado) | `Simulador — início`, `Simulação concluída` |
| `contempladas.html` | Vitrine de cartas: filtros, tabela/cards, detalhes, soma (junção), compartilhar, PDF | `Carta contemplada`, `Junção de cartas`, `Alerta de cartas`, `Cadastro para ver entradas` |
| `investimentos.html` | Consórcio como investimento + simulação de alavancagem | `Consultoria de investimento` |
| `cliente.html` | Área do Cliente: andamento, documentos, simulações, indicações, depoimento, dados | `Cadastro na Área do Cliente`, `Indicação de cliente` |
| `admin.html` | Painel do Fundador: dashboard, leads, documentos, edição do site, taxas, cartas, depoimentos, auditoria | — |

## Fluxos principais

**Lead.** Toda captação chama `POST /api/leads`. A pessoa é identificada por e-mail e, se não houver, por telefone: o mesmo contato vira **um lead só**, e cada captação entra como uma interação no histórico. O navegador guarda `jea_me` (nome/telefone/e-mail) e `jea_lead_id` para não pedir os dados de novo.

**Simulação.** O site calcula com `calc.js` e o servidor **recalcula** ao gravar (`POST /api/simulacoes`), exigindo um `lead_id` válido. Dois modos por administradora e tipo de bem: **tabela oficial** (faixas de crédito com a parcela informada pela administradora; o cliente escolhe uma faixa; sem prazo na tabela não há custo total nem comparativo com financiamento) e **fórmula** (taxa adm. + fundo + seguro, provisória onde não há tabela). Hoje: HS imóvel em tabela oficial; HS automóvel, Rodobens e Serello na fórmula. O fundador cola/edita as tabelas em Painel › Taxas.

**Cartas contempladas.** Ver [INTEGRACOES.md](INTEGRACOES.md#cartas-contempladas). Resumo: fontes remotas atualizadas a cada 30 min; a entrada das cartas de parceiros recebe o acréscimo fixo da J&A (R$ 5.000 imóvel / R$ 2.000 veículo, editável); repetidas entre fontes aparecem uma vez; a vitrine pública usa um id que não revela o parceiro (`P…`, `F…`, `J…`, `A…`); o lead registra código e parceiro para o fundador negociar.

**WhatsApp.** `waLink()` monta `https://wa.me/<empresa.whatsapp>?text=…` (oficial: +55 14 99656-8433). No celular abre o aplicativo; no computador, o WhatsApp Desktop (se instalado) ou o WhatsApp Web. Enquanto o número da empresa não estiver configurado (formato `55` + DDD + número), o site **não abre** o WhatsApp: registra o lead e mostra "Recebemos seu contato!", e o painel exibe um alerta.

**Documentos do cliente.** Envio de PDF/JPG/PNG validados pelo conteúdo real (até 10 MB; fotos grandes são reduzidas no navegador). Ficam no armazenamento privado; só o cliente e o fundador abrem.

**Stories.** O fundador publica fotos em *Painel › Stories* (a foto é reduzida no navegador para até 1080×1920). Os círculos aparecem no topo da home e da página de cartas: "Novidades" reúne os stories com prazo (24 h, 2 dias ou 7 dias) e cada destaque fixo vira um círculo próprio. Anel dourado com selo NOVO = há story que o visitante ainda não viu; anel cinza = tudo visto (controle por visitante em `jea_stories_vistos`). Visualizador em tela cheia: 6 s por story, toque à direita/esquerda, segurar pausa, Esc fecha. Botão opcional: WhatsApp (pede o contato e registra o lead com origem `Story`), ver carta (`contempladas.html?cod=`), simulador ou link. A barra some quando não há story no ar. Código: `js/stories.js`.

**Depoimentos.** Somente reais. Cliente envia → `pendente` → fundador aprova. A seção da home fica oculta sem nenhum aprovado.

**Endereço e horário.** Vêm de `configuracoes.empresa` (editáveis no painel), aparecem no rodapé (endereço com link para o Google Maps) e na Área do Cliente, e geram dados estruturados `schema.org/FinancialService` (endereço, horário, telefone) para o Google — o horário é lido de linhas no formato "Segunda a sexta: 8h às 18h".

## Contas e sessões

- **Cliente:** cria conta com e-mail e senha (mín. 8). Sessão de 7 dias; token em `localStorage` (`jea_token_cliente`).
- **Fundador:** conta criada uma única vez em `admin.html`. No computador local é liberada; online exige o segredo `FOUNDER_SETUP_CODE`. Depois, "Minha conta" troca nome, e-mail e senha; "Esqueci a senha / assumir a conta" redefine o acesso com o `FOUNDER_SETUP_CODE` (usado também na entrega ao dono, ver `TRANSFERENCIA.md`). Sessão de 12 h; token em `sessionStorage` (`jea_token_fundador`).
- Senhas com PBKDF2-SHA256 (100 mil iterações). Tokens guardados no banco apenas como hash SHA-256.

## Variáveis de ambiente

| Variável | Onde | Para quê |
|---|---|---|
| `PORT` | local | Porta do servidor (padrão 5173) |
| `SQLITE_FILE` | local | Caminho alternativo do banco SQLite (testes) |
| `DATABASE_URL` | local/migração | Conexão PostgreSQL do Supabase (Session pooler) |
| `SUPABASE_DB_URL` | Edge Function | Fornecida automaticamente pelo Supabase |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Edge Function (automáticas) / migração | Storage e criação de buckets |
| `DATABASE_SSL` | opcional | `false` desliga SSL (só testes locais) |
| `DB_POOL_MAX` | opcional | Conexões simultâneas (padrão 3) |
| `FOUNDER_SETUP_CODE` | segredo da Edge Function | Código para criar a conta de fundador online e para redefinir o acesso dele |
| `SITE_URL` | variável do GitHub (Actions) | Domínio próprio (ex.: `https://www.jeacapitalprime.com.br`); a publicação troca o endereço da imagem de compartilhamento |
| `ALLOWED_ORIGINS` | segredo da Edge Function | Origens aceitas no CORS. **Em produção desde 08/12/2026:** `https://www.jeacapitalprime.com.br,https://jeacapitalprime.com.br` (sem ela, aceita qualquer uma). Mudou o endereço do site? Inclua o novo aqui, senão simulador e login param |
| `MAX_DOC_MB` | opcional | Limite de documento (padrão 10) |
| `PLAYCONTEMPLADAS_API`, `FRAGA_URL` | opcional | Endereços das fontes de cartas |
| `JEA_API_BASE` (em `js/config.js`) | site | Endereço da API; gravado pela publicação |

## Identidade visual

- **Logo oficial:** imagem circular enviada pelo dono, recortada em círculo com cantos transparentes, em `jea-capital-prime/img/`: `logo-jea.png` (cabeçalho, 64 px; 54 px no celular; e avatar dos stories), `logo-completa.png` (rodapé), `favicon.png`, `apple-touch-icon.png` e `capa-compartilhamento.jpg` (1200×675, imagem ao compartilhar o link). Uma logo enviada pelo painel (`empresa.logoUrl`) substitui a do cabeçalho.
- **Fontes:** Cinzel (títulos), Cormorant Garamond, Inter (texto) e **Montserrat** Medium/Light no nome da marca (`--font-brand`).
- **Trocar uma imagem:** use um nome novo ou aumente o `?v=` nas páginas e em `js/app.js`; senão navegadores e WhatsApp continuam mostrando a versão antiga guardada.

## Armazenamento no navegador

| Chave | Tipo | Conteúdo |
|---|---|---|
| `jea_me` | local | Nome, telefone e e-mail já informados |
| `jea_lead_id` | local | Id do lead (libera entradas quando a opção de cadastro está ligada) |
| `jea_utm` | local | Origem da visita (utm_source/medium/campaign) |
| `jea_token_cliente` | local | Sessão do cliente |
| `jea_token_fundador` | sessão | Sessão do fundador |
| `jea_stories_vistos` | local | Ids dos stories já vistos (anel cinza) |
| `jea_exit_shown`, `jea_tem_conta` | local | Controles de interface |

## Segurança

- RLS ligado em todas as tabelas do Supabase sem políticas: só a Edge Function (conexão direta) acessa os dados.
- Limite de requisições por minuto por IP (leads, login, uploads, simulações, depoimentos) e campo anti-robô (`website`) nos formulários. Esse limite fica na memória de cada cópia da API.
- **Limite guardado no banco (tabela `limites`, desde 08/12/2026)**, que vale para todas as cópias da API: login 20/15 min por IP e **10/15 min por conta** (trocar de IP não ajuda a adivinhar a senha); código de configuração (`/api/admin/configurar` e `/api/admin/redefinir-acesso`) 5/15 min por IP e **30/hora no total**; senha atual em Minha conta 10/15 min por conta; cadastro de cliente 10/hora por IP. Efeito colateral aceito: errar a senha de uma conta 10 vezes trava o login dela por 15 min.
- Senhas com PBKDF2-SHA256 (100 mil iterações, sal aleatório). Login leva o mesmo tempo com ou sem conta cadastrada, e o código de configuração é comparado em tempo constante.
- **E-mail do cadastro de cliente não é confirmado**, então a Área do Cliente só mostra simulações feitas com a conta logada, e um lead já ligado a uma conta não passa para outra.
- **Content-Security-Policy** (meta nas 6 páginas): scripts só do próprio site e do cdnjs, conexões só com o site e `*.supabase.co`, sem iframes nem plugins. Scripts embutidos continuam permitidos (`unsafe-inline`), porque as páginas usam `<script>` no HTML. O SheetJS (cdnjs) é carregado com verificação de integridade (SRI). **Nova biblioteca ou serviço externo precisa entrar nessa regra**, senão é bloqueado.
- Respostas com `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` e `Cache-Control: no-store`.
- Toda ação do fundador entra na tabela `auditoria`.
- **Painel do Fundador:** desde 11/12/2026 nenhuma página do site tem link para ele (o dono usa o endereço direto); `admin.html` tem `noindex`. A página abre para qualquer pessoa, mas só mostra a tela de login; todos os dados vêm de rotas `/api/admin/*` que exigem sessão de fundador (sem login → 401). A página tem `noindex` (não aparece no Google). A API pública nunca devolve a entrada original do parceiro nem o nome do parceiro.

## Testes

Não há suíte versionada ainda (ver ROADMAP). Até agora a validação foi feita com roteiros pela API (Node + SQLite e Deno + PostgreSQL) e pelo navegador.
