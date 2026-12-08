# API — referência das rotas

> Última revisão: 08/12/2026 · Código: `supabase/functions/_shared/app.js` (rotas de cartas em `cartas.js`)
> Conferência automática: `npm run docs:verificar`

## Endereço base

| Ambiente | Base |
|---|---|
| Local (`npm start`) | `http://localhost:5173` |
| Produção | `https://<project-ref>.supabase.co/functions/v1` (Edge Function `api`) |

Todas as rotas começam em `/api/`. Ex.: `GET {base}/api/cartas`.

## Convenções

- **Corpo e respostas em JSON** (UTF-8), exceto uploads (corpo binário) e downloads (arquivo).
- **Autenticação:** `Authorization: Bearer <token>`. O token vem de `POST /api/login`, `/api/cliente/registro` ou `/api/admin/configurar`.
  - **Acesso** nas tabelas: `público` · `logado` (qualquer conta) · `cliente` · `fundador`.
- **Erros:** status HTTP adequado e corpo `{ "erro": "mensagem em português" }`. 401 = sem login/sessão vencida; 403 = conta sem permissão; 413 = arquivo grande; 429 = muitas tentativas (limites em `docs/SISTEMA.md` › Segurança).
- **CORS:** liberado (ou restrito por `ALLOWED_ORIGINS`), cabeçalhos aceitos: `authorization, content-type, x-filename`.
- **Limites por minuto por IP:** leads 20 · login/cadastro 10 · simulações 30 · uploads 20 · indicações 10 · depoimentos 5 · visualizações de story 120.
- **Ids de cartas** na vitrine: prefixo da fonte + código (`P20967` PlayContempladas, `F14611` Fraga e Bitello, `JJA100` própria, `A14194` amostra).

---

## Público

| Método | Rota | Acesso | Recebe | Devolve |
|---|---|---|---|---|
| GET | `/api/saude` | público | — | `{ ok, banco: "sqlite"\|"postgres", storage: "local"\|"supabase" }` |
| GET | `/api/conteudo` | público | — | `{ empresa, home, financiamento, parceiras[], depoimentos[] (aprovados), vitrine: { entradaSoComCadastro }, limites: { documentoMB } }` |
| GET | `/api/cartas` | público | `?lead=<uuid>` opcional (libera entradas quando a opção de cadastro está ligada) | `{ total, atualizadoEm, entradaBloqueada, cotas: [{ id, codigo, segmento: "imóvel"\|"veículo", administradora, status: "disponível"\|"reservada", credito, entrada (já com o acréscimo da J&A nas cartas de parceiros; null = sob consulta/bloqueada), parcela, prazo, saldo_devedor?, vencimento? (AAAA-MM-DD), transferencia?, fundo_comum?, seguro?, observacoes?, destaque? }] }` — ordenado por crédito, sem repetidas entre fontes, sem revelar o parceiro |
| GET | `/api/depoimentos` | público | — | `{ depoimentos: [{ id, nome, texto, detalhe, nota, foto_url, criado_em }] }` (só aprovados, até 12) |
| GET | `/api/stories` | público | — | `{ stories: [{ id, imagem_url, legenda, grupo, acao_tipo, acao_valor, fixo, expira_em, criado_em }] }` — só os no ar (fixos ou ainda não expirados), do mais antigo ao mais novo |
| POST | `/api/stories/:id/visto` | público | — | `{ ok }` — soma uma visualização (o navegador chama uma vez por story) |
| POST | `/api/eventos` | público | `{ tipo: "pageview", pagina, utm }` | `{ ok }` — usado para visitas e taxa de conversão |
| POST | `/api/leads` | público | `{ nome*, telefone e/ou email*, origem, pagina, cidade, objetivo, optin, segmento, credito, administradora, utm, detalhe }` · `detalhe.carta_id` ou `detalhe.juncao_ids[]` são completados pelo servidor com código, parceiro e valores · `website` (anti-robô, deve vir vazio) | `{ ok, id }` — mesmo e-mail/telefone reaproveita o lead e soma uma interação |
| POST | `/api/simulacoes` | público | `{ lead_id*, parceira_id*, segmento* ("imovel"\|"auto"), credito*, prazo, lance }` | `{ ok, id, credito, prazo (null se a tabela não informa), parcela, modo: "tabela"\|"formula" }` — com tabela oficial o crédito precisa ser uma das faixas (senão 400); registra a interação "Simulação concluída" |

## Contas

| Método | Rota | Acesso | Recebe | Devolve |
|---|---|---|---|---|
| POST | `/api/cliente/registro` | público | `{ nome*, email*, telefone, senha* (mín. 8), optin }` | `{ ok, token, usuario }` — vincula leads anteriores do mesmo e-mail/telefone |
| POST | `/api/login` | público | `{ email*, senha*, tipo: "cliente"\|"fundador" }` | `{ ok, token, usuario }` |
| POST | `/api/logout` | público | (cabeçalho Authorization) | `{ ok }` |
| GET | `/api/me` | logado | — | `{ usuario: { id, tipo, nome, email, telefone, cpf, renda, profissao, cidade } }` |
| PUT | `/api/conta` | logado | `{ senhaAtual*, nome, email, novaSenha }` | `{ ok, usuario }` — trocar a senha encerra as outras sessões; senha atual errada → 403 |

## Área do Cliente

| Método | Rota | Acesso | Recebe | Devolve |
|---|---|---|---|---|
| PUT | `/api/cliente/dados` | cliente | `{ nome, telefone, cpf, renda, profissao, cidade }` | `{ ok, usuario }` |
| GET | `/api/cliente/documentos` | cliente | — | `{ documentos: [{ id, tipo, nome_arquivo, mime, tamanho, status, observacao, criado_em, atualizado_em }] }` |
| POST | `/api/cliente/documentos` | cliente | `?tipo=rg\|cpf\|residencia\|renda\|ir\|civil` · corpo = arquivo binário · cabeçalho `X-Filename` (codificado) | `{ ok }` — aceita PDF/JPG/PNG (conferido pelo conteúdo), substitui o anterior do mesmo tipo |
| GET | `/api/cliente/documentos/:id/arquivo` | cliente | — | arquivo (somente do próprio cliente) |
| GET | `/api/cliente/simulacoes` | cliente | — | `{ simulacoes: [...] }` (só as feitas com a conta logada; o e-mail do cadastro não é confirmado) |
| GET | `/api/cliente/indicacoes` | cliente | — | `{ indicacoes: [{ nome, telefone, interesse, criado_em }] }` |
| POST | `/api/cliente/indicacoes` | cliente | `{ nome*, telefone*, interesse }` | `{ ok }` — cria lead "Indicação de cliente" |
| GET | `/api/cliente/depoimentos` | cliente | — | `{ depoimentos: [{ id, texto, nota, status, criado_em }] }` |
| POST | `/api/cliente/depoimentos` | cliente | `{ texto* (mín. 20), nota (1–5), nome, detalhe, autoriza* (true) }` | `{ ok }` — entra como `pendente` |

## Painel do Fundador

| Método | Rota | Acesso | Recebe | Devolve |
|---|---|---|---|---|
| GET | `/api/admin/status` | público | — | `{ precisaConfigurar, exigeCodigo }` |
| POST | `/api/admin/configurar` | público (uma única vez) | `{ nome*, email*, senha* (mín. 10), codigo (= FOUNDER_SETUP_CODE quando definido) }` | `{ ok, token, usuario }` — sem o código só funciona no computador local |
| POST | `/api/admin/redefinir-acesso` | público (com o código) | `{ codigo* (= FOUNDER_SETUP_CODE), email*, senha* (mín. 10), nome }` | `{ ok, token, usuario }` — troca e-mail/senha do fundador e encerra todas as sessões dele; sem o código só funciona no computador local |
| GET | `/api/admin/resumo` | fundador | — | Totais de leads, visitas, conversão, simulações, documentos, contagens por origem/administradora/status e série dos 7 dias |
| GET | `/api/admin/leads` | fundador | `?q, origem, status, de (AAAA-MM-DD), ate` | `{ leads: [...com interacoes e simulacoes], origens: [...] }` |
| GET | `/api/admin/leads.csv` | fundador | mesmos filtros | arquivo CSV (separador `;`, abre no Excel) |
| GET | `/api/admin/leads/:id` | fundador | — | `{ lead, interacoes[], simulacoes[] }` |
| PATCH | `/api/admin/leads/:id` | fundador | `{ status: novo\|em contato\|proposta\|fechado\|perdido, observacoes }` | `{ ok }` |
| DELETE | `/api/admin/leads/:id` | fundador | — | `{ ok }` — exclusão definitiva (pedido do titular, LGPD) |
| GET | `/api/admin/documentos` | fundador | — | `{ documentos: [... + cliente, email, telefone] }` |
| GET | `/api/admin/documentos/:id/arquivo` | fundador | — | arquivo (registrado na auditoria) |
| PATCH | `/api/admin/documentos/:id` | fundador | `{ status: em análise\|aprovado\|reenviar, observacao }` | `{ ok }` |
| PUT | `/api/admin/conteudo` | fundador | `{ empresa, home }` | `{ ok, conteudo }` |
| PUT | `/api/admin/taxas` | fundador | `{ parceiras: [{ id, tabelaOficial, taxas: { imovel\|auto: { adm, fundo, seguro, prazos[], min, max, tabela: [{ credito, parcela, prazo?, parcela_cheia? }] } } }], financiamento }` | `{ ok, conteudo }` — tabela vazia volta a usar a fórmula |
| POST | `/api/admin/imagem` | fundador | corpo = imagem JPG/PNG/WEBP (até 3 MB) | `{ ok, url }` (bucket público `site`) |
| GET | `/api/admin/cartas/fontes` | fundador | — | `{ fontes: [{ fonte, nome, remota, ativa, quantidade, destaques, ocultas, atualizadoEm, erro }], vitrine, comissao: { imovel, veiculo } }` |
| PUT | `/api/admin/cartas/fontes` | fundador | `{ fontes: { playcontempladas: bool, fraga: bool, propria: bool, amostra: bool }, vitrine: { entradaSoComCadastro: bool }, comissao: { imovel: R$, veiculo: R$ } }` (todos opcionais) | `{ ok, fontes }` |
| POST | `/api/admin/cartas/atualizar` | fundador | `{ fonte: "playcontempladas"\|"fraga" }` | `{ ok, importadas }` — atualiza na hora |
| GET | `/api/admin/cartas` | fundador | `?q, fonte, segmento, status, so=destaques\|ocultas` | `{ total, comissao, cartas: [... até 300, com fonte, fonteNome, destaque, oculta, entrada (do parceiro), entrada_site] }` |
| POST | `/api/admin/cartas` | fundador | `{ codigo*, tipo, administradora*, situacao, credito*, entrada, parcelas*, valor_parcela*, vencimento, saldo_devedor, taxa_transferencia, observacoes, destaque }` | `{ ok, id }` — cria ou atualiza carta própria (mesmo código = edição) |
| POST | `/api/admin/cartas/importar` | fundador | `{ linhas: [{...colunas da planilha}], substituir: bool }` | `{ importadas, problemas: [{ linha, faltando[] }], totalProblemas }` |
| PATCH | `/api/admin/cartas/:id` | fundador | `{ destaque?: bool, oculta?: bool }` | `{ ok }` — mantido nas próximas importações |
| DELETE | `/api/admin/cartas/:id` | fundador | — | `{ ok }` — só cartas próprias (as de parceiros podem ser ocultadas) |
| GET | `/api/admin/stories` | fundador | — | `{ stories: [... + visualizacoes, ativo] }` (últimos 200) |
| POST | `/api/admin/stories` | fundador | `{ imagem_url* (de /api/admin/imagem), legenda, acao_tipo: ""|whatsapp|carta|simulador|link, acao_valor (mensagem, código da carta ou https://...), fixo: bool, grupo (nome do destaque, se fixo), horas (duração, padrão 24) }` | `{ ok, id }` |
| PATCH | `/api/admin/stories/:id` | fundador | mesmos campos (ex.: `{ horas: 24 }` publica de novo por 24 h) | `{ ok }` |
| DELETE | `/api/admin/stories/:id` | fundador | — | `{ ok }` |
| GET | `/api/admin/depoimentos` | fundador | — | `{ depoimentos: [... pendentes primeiro] }` |
| POST | `/api/admin/depoimentos` | fundador | `{ nome*, texto*, detalhe, nota, foto_url, autoriza }` | `{ ok, id }` — já entra aprovado |
| PATCH | `/api/admin/depoimentos/:id` | fundador | `{ status: pendente\|aprovado\|recusado, nome, texto, detalhe, foto_url }` | `{ ok }` |
| DELETE | `/api/admin/depoimentos/:id` | fundador | — | `{ ok }` |
| GET | `/api/admin/auditoria` | fundador | — | `{ registros: [{ acao, dados, criado_em, nome }] }` (últimos 200) |

## Exemplos

```bash
# Cartas da vitrine
curl http://localhost:5173/api/cartas

# Registrar interesse em uma carta (o servidor completa código e parceiro)
curl -X POST http://localhost:5173/api/leads -H "Content-Type: application/json" \
  -d '{"nome":"Maria","telefone":"11999998888","origem":"Carta contemplada","detalhe":{"carta_id":"P20967"}}'

# Login do fundador e lista de leads
TOKEN=$(curl -s -X POST http://localhost:5173/api/login -H "Content-Type: application/json" \
  -d '{"email":"...","senha":"...","tipo":"fundador"}' | jq -r .token)
curl http://localhost:5173/api/admin/leads -H "Authorization: Bearer $TOKEN"
```
