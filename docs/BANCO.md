# Banco de dados

> Última revisão: 08/12/2026
> Esquema: `supabase/schema.sql` (PostgreSQL) e `SQLITE_SCHEMA` em `supabase/functions/_shared/db.js` (SQLite). Os dois devem ficar iguais.
> Colunas acrescentadas depois da primeira versão ficam em `NOVAS_COLUNAS` (`db.js`) e são criadas sozinhas em bancos já existentes.
> **Versão do esquema:** `ESQUEMA_VERSAO` em `db.js`, gravada em `configuracoes.versao_esquema`. No Supabase, a preparação (tabelas, colunas, conteúdo padrão, buckets) só roda quando essa versão muda — aumente-a a cada mudança de banco ou de preenchimento inicial.

Datas são ISO 8601 (texto no SQLite, `timestamptz` no PostgreSQL). Campos JSON são texto no SQLite e `jsonb` no PostgreSQL. Booleanos são 0/1 no SQLite e `boolean` no PostgreSQL. O `db.js` normaliza tudo para o código.

## Tabelas

### `usuarios`
Contas de clientes e do fundador.
`id` · `tipo` (`fundador`\|`cliente`) · `nome` · `email` (único) · `telefone` · `senha_hash` (`pbkdf2$iter$salt$hash`) · `cpf` · `renda` · `profissao` · `cidade` · `criado_em` · `ultimo_login`

### `sessoes`
`token_hash` (SHA-256 do token) · `usuario_id` · `expira_em` · `criado_em`

### `leads`
Um registro por pessoa (casado por e-mail; se não houver, por telefone).
`id` · `nome` · `email` · `telefone` · `telefone_norm` (só dígitos, sem 55) · `cidade` · `objetivo` · `optin` · `origem` (última) · `status` (`novo`, `em contato`, `proposta`, `fechado`, `perdido`) · `administradora` · `segmento` · `credito` · `detalhe` (JSON da última captação) · `utm` (JSON) · `pagina` · `usuario_id` · `observacoes` · `criado_em` · `atualizado_em`

### `lead_interacoes`
Histórico de cada captação.
`id` · `lead_id` · `origem` · `detalhe` (JSON) · `pagina` · `criado_em`

`detalhe` de carta: `{ carta_id, carta (código), fonte (nome do parceiro), administradora, credito, entrada (anunciada no site), entrada_parceiro (original), parcela, prazo }`.
`detalhe` de junção: `{ juncao: [{ id, codigo, fonte, administradora, segmento, credito, entrada, entrada_parceiro, parcela, prazo }], credito (soma), parcela (soma) }`.

### `simulacoes`
`id` · `lead_id` · `usuario_id` · `parceira_id` · `segmento` · `credito` · `prazo` · `parcela` · `parcela_reduzida` · `total` · `economia` · `lance` · `criado_em`

### `documentos`
Um por cliente e tipo (`rg`, `cpf`, `residencia`, `renda`, `ir`, `civil`).
`id` · `usuario_id` · `tipo` · `nome_arquivo` · `mime` · `tamanho` · `caminho` (no bucket `documentos`) · `status` (`em análise`, `aprovado`, `reenviar`) · `observacao` · `criado_em` · `atualizado_em`

### `indicacoes`
`id` · `usuario_id` (quem indicou) · `nome` · `telefone` · `interesse` · `lead_id` · `criado_em`

### `parceiras` e `parceira_taxas`
`parceiras`: `id` (`rodobens`, `hs`, `serello`) · `nome` · `curto` · `segmentos` (JSON) · `destaque` (texto) · `tabela_oficial` · `ordem`
`parceira_taxas`: `parceira_id` · `segmento` (`imovel`\|`auto`) · `adm` · `fundo` · `seguro` (frações, ex.: 0.19 = 19%) · `prazos` (JSON) · `credito_min` · `credito_max` · `tabela` (JSON — faixas oficiais da administradora `[{ credito, parcela, prazo?, meia?, seguro?, parcela_cheia? }]`; `seguro: true` = parcela já inclui o seguro; `meia: true` = parcela da tabela é a meia parcela, paga até a contemplação — o simulador mostra só ela, sem custo total; `parcela_cheia` fica guardada só para referência; preenchida, o simulador usa só essas faixas; vazia/nula, usa a fórmula). As tabelas padrão vêm de `js/data.js` com `tabelaVersao`: quando a versão muda, o banco (inclusive o publicado) recebe a tabela nova; a versão aplicada fica em `configuracoes.tabelas_versao`

### `cartas`
Chave: (`codigo`, `fonte`).
`codigo` · `fonte` (`playcontempladas`, `fraga`, `propria`, `amostra`) · `segmento` (`imóvel`\|`veículo`) · `administradora` · `status` (`disponível`\|`reservada`) · `credito` · `entrada` (valor **original do parceiro**; 0 = sob consulta — o acréscimo da J&A é somado só na leitura) · `parcela` · `prazo` · `saldo_devedor` · `vencimento` (AAAA-MM-DD) · `transferencia` · `fundo_comum` · `seguro` · `observacoes` · `destaque` · `oculta` · `atualizado_em`

`destaque` e `oculta` são decisões do fundador e **não** são sobrescritas pelas importações. Cartas que saem da lista do parceiro são apagadas na próxima importação.

### `depoimentos`
`id` · `nome` · `texto` · `detalhe` · `nota` (1–5) · `foto_url` · `status` (`pendente`, `aprovado`, `recusado`) · `origem` (`cliente`\|`painel`) · `autoriza` · `usuario_id` · `criado_em` · `atualizado_em`

### `stories`
Publicações do fundador no formato do Instagram.
`id` · `imagem_url` (bucket `site`) · `legenda` · `grupo` (`Novidades` para os com prazo; nome do destaque para os fixos) · `acao_tipo` (`whatsapp`, `carta`, `simulador`, `link` ou vazio) · `acao_valor` · `fixo` · `expira_em` (nulo quando fixo) · `visualizacoes` · `criado_em`

### `configuracoes`
Chave/valor (JSON).

| Chave | Conteúdo |
|---|---|
| `empresa` | nome, slogan, bio, instagram, **whatsapp** (55+DDD+número; oficial `5514996568433`), telefone, email, endereço, **horario** (uma linha por período, ex.: "Sábado: 8h às 13h"), cnpj, logoUrl |
| `home` | heroTitulo, heroSubtitulo, heroImagem, kpis[], mercado[] |
| `financiamento` | `{ imovel: { jurosAno, entrada }, auto: { ... } }` (comparativos) |
| `vitrine` | `{ entradaSoComCadastro }` |
| `comissao` | `{ imovel, veiculo }` — R$ somados à entrada das cartas de parceiros (padrão 5.000 e 2.000) |
| `cartas_fontes` | `{ playcontempladas, fraga, propria, amostra }` (ligada/desligada) |
| `cartas_status` | por fonte: `{ atualizadoEm, quantidade, erro, tentativaEm }` |

### `eventos`
`id` · `tipo` (`pageview`) · `pagina` · `utm` · `criado_em`

### `limites`
`chave` (ex.: `login-conta|<hash do e-mail>`, `codigo-total`) · `inicio` (começo da janela) · `n` (tentativas na janela). Limite de tentativas compartilhado entre as cópias da API; linhas com mais de 1 dia são apagadas aos poucos (08/12/2026).

### `auditoria`
`id` · `usuario_id` · `acao` · `dados` (JSON) · `criado_em`

## Arquivos (Storage)

| Bucket | Acesso | Conteúdo |
|---|---|---|
| `documentos` | privado | `<usuario_id>/<tipo>-<data>.<ext>` |
| `site` | público | `imagens/...` (logo, imagem do topo, fotos de depoimentos) |

Local: `server/data/storage/<bucket>/...`. Supabase: criados sozinhos na primeira execução.
