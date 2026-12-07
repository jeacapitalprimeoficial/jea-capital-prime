# Instruções para quem trabalhar neste projeto (pessoas e modelos de IA)

Site da **J&A Capital Prime**: consórcio, cartas contempladas, área do cliente e painel do fundador.

## Antes de começar
1. Leia `docs/ROADMAP.md` (norte do projeto, o que está feito, decisões e pendências) e `docs/SISTEMA.md` (arquitetura).
2. Para rotas use `docs/API.md`; para tabelas, `docs/BANCO.md`; para parceiros, WhatsApp, Supabase e GitHub, `docs/INTEGRACOES.md`.

## Regras
- **Idioma:** toda comunicação com o usuário em **português do Brasil**, inclusive avisos curtos e descrições de comandos.
- **Desenvolvimento local** até o usuário pedir a publicação: não envie ao GitHub nem conecte ao Supabase sem pedido explícito.
- **Arquivos gerados:** não edite `supabase/functions/_shared/data.js`, `calc.js` e `schema.js`. Edite `jea-capital-prime/js/data.js`, `jea-capital-prime/js/calc.js` e `supabase/schema.sql` e rode `npm run sincronizar` (o `npm start` já faz isso).
- **Banco:** toda coluna nova vai em `supabase/schema.sql`, em `SQLITE_SCHEMA` e em `NOVAS_COLUNAS` (`supabase/functions/_shared/db.js`), para bancos existentes receberem a coluna. **Aumente `ESQUEMA_VERSAO`** (em `db.js`) sempre que mudar tabelas, colunas ou o preenchimento inicial: o banco publicado só se prepara de novo quando essa versão muda.
- **Núcleo da API** (`supabase/functions/_shared/`) roda no Node e no Deno: use só Web Crypto, `fetch`, `node:buffer` e imports dinâmicos para recursos exclusivos do Node.
- **Honestidade:** nada de depoimentos, números ou dados inventados apresentados como reais. Simulações sempre marcadas como estimativa.
- **Segredos:** nunca coloque senhas, tokens ou a chave `service_role` no código ou no Git (`server/.env` é ignorado).

## Manter a documentação (obrigatório a cada alteração)
- Rota nova/alterada/removida → atualize `docs/API.md` e rode `npm run docs:verificar` (precisa terminar com "Documentação da API em dia").
- Tabela/coluna → `docs/BANCO.md`. Integração ou variável de ambiente → `docs/INTEGRACOES.md` e `docs/SISTEMA.md`.
- Entrega, decisão ou pendência → `docs/ROADMAP.md`, sempre com data. Atualize "Última revisão" no topo dos arquivos alterados.

## Comandos
- `npm start` — site + API locais em http://localhost:5173 (banco em `server/data/`)
- `npm run docs:verificar` — confere a documentação da API
- `npm run migrar-supabase` — copia o banco local para o Supabase (exige `server/.env`)
