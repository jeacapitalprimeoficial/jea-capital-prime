# Documentação — J&A Capital Prime

Documentação técnica para quem for manter, integrar ou continuar o sistema (pessoas ou outros modelos de IA).

| Arquivo | Conteúdo |
|---|---|
| [SISTEMA.md](SISTEMA.md) | Visão geral, arquitetura, páginas, fluxos principais, configurações e segurança |
| [API.md](API.md) | Todas as rotas da API: método, acesso, o que recebe e o que devolve |
| [BANCO.md](BANCO.md) | Tabelas, colunas e chaves de configuração |
| [INTEGRACOES.md](INTEGRACOES.md) | Parceiros de cartas, WhatsApp, Supabase, GitHub Pages, planilhas e como adicionar uma integração |
| [ROADMAP.md](ROADMAP.md) | Princípios, o que já foi feito, o que vem a seguir, decisões tomadas e pendências |

Outros documentos na raiz do projeto: `LEIA-ME.md` (como rodar), `PUBLICACAO.md` (como publicar nas contas do dono).

## Como manter esta documentação atualizada

Sempre que o sistema mudar, na mesma alteração:

1. **Rota nova, alterada ou removida** → atualize `API.md` e rode `npm run docs:verificar` (compara as rotas do código com as documentadas e acusa diferenças).
2. **Tabela ou coluna nova** → atualize `BANCO.md` (e `supabase/schema.sql` + migração em `supabase/functions/_shared/db.js`).
3. **Integração ou variável de ambiente nova** → atualize `INTEGRACOES.md` e a seção de variáveis em `SISTEMA.md`.
4. **Funcionalidade concluída, decisão tomada ou pendência nova** → atualize `ROADMAP.md` (inclua a data).
5. Atualize a linha "Última revisão" no topo de cada arquivo alterado.
