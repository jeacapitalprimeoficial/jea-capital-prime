# J&A Capital Prime — site com banco de dados

## Site no ar (desde 08/12/2026)
- **Site:** https://www.jeacapitalprime.com.br · **Painel do Fundador:** https://www.jeacapitalprime.com.br/admin.html
- **Contas do dono:** código e publicação no GitHub `jeacapitalprimeoficial/jea-capital-prime`; API, banco e arquivos no Supabase (projeto `exwuxfkqgitxuxkssmhs`, São Paulo); domínio no Registro.br (vence 08/12/2027).
- **Alterar o site:** conteúdo pelo painel; código enviado à branch `main` é publicado sozinho em 1–3 min. Entrega, recuperação de acesso e rotina: `TRANSFERENCIA.md`.

## Como rodar (local)
Requisito: **Node.js 22.13 ou mais novo** (já instalado nesta máquina). Não precisa instalar mais nada.

- Dê dois cliques em **`Iniciar site.bat`**, ou rode `npm start`
- Abra http://localhost:5173
- Primeiro acesso ao painel: http://localhost:5173/admin.html → tela **"Criar conta de fundador"** (aparece uma única vez)

O banco local fica em `server/data/jea.db` (SQLite) e os arquivos enviados em `server/data/storage/`.
**Faça backup da pasta `server/data`** enquanto o site estiver só no computador.

## Cartas contempladas
- **Fontes:** PlayContempladas (API) e Fraga e Bitello (página de contemplados), atualizadas a cada 30 min, mais as **cartas próprias** cadastradas no painel (uma a uma ou por planilha Excel/CSV).
- Cartas repetidas entre parceiros aparecem **uma vez** (fica a versão com entrada informada).
- No painel: ligar/desligar fontes, atualizar agora, marcar **destaque** (aparece primeiro e na home), **ocultar** cartas e exigir cadastro para ver a entrada.

## Documentação técnica
Funções, rotas, banco, integrações e roadmap: **`docs/README.md`**. Instruções para quem for continuar o projeto: **`CLAUDE.md`**.

## Publicação
GitHub Pages (site) + Supabase (API, banco e arquivos), nas contas do dono → veja **`PUBLICACAO.md`**.

## Estrutura
| Pasta / arquivo | O que é |
|---|---|
| `jea-capital-prime/` | Site (HTML/CSS/JS) — publicado no GitHub Pages |
| `jea-capital-prime/js/config.js` | Endereço da API (preenchido automaticamente na publicação) |
| `jea-capital-prime/js/data.js` | Conteúdo **padrão**, usado só para preencher o banco na primeira vez |
| `jea-capital-prime/js/calc.js` | Fórmula da simulação (usada pelo site e pela API) |
| `supabase/functions/_shared/` | Núcleo da API: rotas e regras (`app.js`), cartas e parceiros (`cartas.js`), banco (`db.js`), arquivos (`storage.js`) |
| `supabase/functions/api/` | Edge Function do Supabase que expõe a API |
| `supabase/schema.sql` | Esquema do banco (PostgreSQL) |
| `server/server.js` | Servidor local: site + mesma API, com SQLite |
| `scripts/sincronizar.js` | Copia `data.js`, `calc.js` e o esquema para a Edge Function (roda sozinho) |
| `server/scripts/migrar-para-supabase.js` | Copia banco e arquivos locais para o Supabase (opcional) |
| `.github/workflows/publicar.yml` | Publicação automática pelo GitHub |

> Os arquivos `data.js`, `calc.js` e `schema.js` dentro de `supabase/functions/_shared/` são **gerados** — edite os originais.

## Banco de dados — tabelas
| Tabela | Conteúdo |
|---|---|
| `leads` | Um registro por pessoa (mesmo e-mail/telefone = mesmo lead), com status do funil e observações |
| `lead_interacoes` | Histórico de cada captação (simulação, carta, pop-up, alerta, indicação, cadastro…) |
| `simulacoes` | Toda simulação concluída, recalculada pelo servidor |
| `usuarios` / `sessoes` | Contas de clientes e do fundador (senha com hash PBKDF2) |
| `documentos` | Documentos enviados na Área do Cliente (arquivo no storage privado) |
| `indicacoes` | Indicações feitas pelos clientes |
| `parceiras` / `parceira_taxas` | Rodobens, HS, Serello e suas taxas (editáveis no painel) |
| `configuracoes` | Textos, imagens, contatos, KPIs, fontes de cartas ativas, opção de entrada só com cadastro |
| `cartas` | Cartas contempladas de todas as fontes (PlayContempladas, Fraga e Bitello, cartas próprias da J&A), com destaque/oculta |
| `depoimentos` | Depoimentos reais: enviados pelo cliente (pendentes até aprovação) ou cadastrados no painel |
| `eventos` | Visitas por página (para a taxa de conversão) |
| `auditoria` | Registro de tudo que o fundador faz no painel |

## Segurança já implementada
- Senhas com hash PBKDF2 (100 mil iterações) e sessões com expiração (fundador 12h, cliente 7 dias)
- Documentos validados pelo conteúdo real (PDF/JPG/PNG), até 10 MB, acessíveis só pelo dono e pelo fundador
- Limite de tentativas por minuto (login, leads, uploads) e campo anti-robô nos formulários
- Conta de fundador criada uma única vez; online exige o segredo `FOUNDER_SETUP_CODE`
- No Supabase, RLS ligado em todas as tabelas (a chave pública não acessa nada); só a Edge Function acessa o banco
