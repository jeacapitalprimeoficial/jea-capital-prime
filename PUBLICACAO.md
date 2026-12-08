# Publicação — GitHub Pages + Supabase (contas do dono)

> **Entrega ao dono (transferência das contas, domínio próprio): veja `TRANSFERENCIA.md`.** Este arquivo descreve a publicação original.

```
Visitante ──► GitHub Pages (site)  ──►  Supabase Edge Function "api"  ──►  Supabase (PostgreSQL + Storage)
                     ▲                              ▲
                     └──── GitHub Actions publica os dois a cada envio para a branch main
```

Só duas contas, ambas do **dono** e gratuitas. Você entra como colaborador e nunca precisa da senha dele.

## 1. O dono cria e te convida

**Supabase** (supabase.com)
1. Cria a organização e o projeto, região **South America (São Paulo)**. Guarda a senha do banco.
2. *Organization settings › Team › Invite member* → seu e-mail, papel **Developer**.
3. *Account › Access Tokens › Generate new token* → nome "GitHub" → copia o token (usado no passo 2).
4. Anota o **Project ref** (*Project Settings › General*; são as letras do endereço `https://<ref>.supabase.co`).
5. *Edge Functions › Secrets* → cria o segredo **`FOUNDER_SETUP_CODE`** com um código longo inventado por ele
   (usado uma única vez para criar a conta de fundador).

**GitHub** (github.com)
1. Cria o repositório (ex.: `jea-capital-prime`).
   - **Público**: GitHub Pages gratuito. Pode, porque o código não tem senhas nem dados — tudo fica no Supabase.
   - **Privado**: o GitHub Pages exige o plano **GitHub Pro** (cerca de US$ 4/mês).
2. *Settings › Collaborators* → adiciona seu usuário.
3. *Settings › Pages › Source* → **GitHub Actions**.
4. *Settings › Secrets and variables › Actions*:
   - aba **Variables** → `SUPABASE_PROJECT_REF` = o Project ref
   - aba **Secrets** → `SUPABASE_ACCESS_TOKEN` = o token do passo 3 do Supabase

> Em repositório de conta pessoal, só o dono altera *Settings*. Por isso os passos acima são dele; depois disso você trabalha só enviando código.

## 2. Primeira publicação (você)
1. Envie esta pasta para a branch `main` do repositório (o `.gitignore` já exclui `server/data`, `.env` e `node_modules`).
2. A aba **Actions** do GitHub roda "Publicar site e API":
   - publica a função `api` no Supabase;
   - publica o site no GitHub Pages já apontando para `https://<ref>.supabase.co/functions/v1`.
3. No primeiro acesso, a API cria sozinha as tabelas, o conteúdo padrão e as pastas de arquivos
   (`documentos` privada, `site` pública). Na Edge Function, o Supabase já fornece o banco e as chaves —
   **nenhuma chave secreta precisa passar por você nem ficar no GitHub**.
4. Abra `https://<usuario-do-dono>.github.io/<repositorio>/admin.html`, informe o `FOUNDER_SETUP_CODE` e crie a conta do fundador.

Depois disso, toda alteração enviada para a `main` é publicada sozinha em 1–2 minutos.

## 3. Opcional
- **Restringir quem chama a API:** segredo `ALLOWED_ORIGINS` na Edge Function com os endereços do site,
  separados por vírgula (configurado em 08/12/2026: `https://www.jeacapitalprime.com.br,https://jeacapitalprime.com.br`).
- **Domínio próprio:** registrar no **Registro.br** (conta do dono) e configurar em *GitHub › Settings › Pages › Custom domain*
  (o GitHub mostra os registros DNS e ativa o HTTPS).
- **Levar dados do banco local** (só se houver leads reais nele): preencha `server/.env` com
  `DATABASE_URL` (*Session pooler*), `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` e rode
  `npm install` e `npm run migrar-supabase`. Para isso seu papel no Supabase precisa permitir ver as chaves
  (Administrator); se não, o dono roda esse comando.

## O que foi testado
A função foi executada no **Deno 2.1.4** (mesma base das Edge Functions) ligada a um **PostgreSQL 17** real:
30 verificações (leads, simulação, cadastro e login, documentos, indicações, painel, relatório CSV, taxas, imagens,
permissões, CORS, exclusão LGPD) — todas aprovadas, e as mesmas 30 no servidor local.
Ainda não foi testado num projeto Supabase de verdade nem a publicação pelo GitHub Actions; o primeiro envio vai confirmar.

## Limites a saber
- Documentos: até 10 MB; fotos grandes são reduzidas no navegador antes do envio.
- A atualização das cartas do PlayContempladas (se ativada no painel) acontece quando alguém abre a vitrine e a lista tem mais de 30 minutos.
