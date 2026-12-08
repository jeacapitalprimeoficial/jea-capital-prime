# Entrega do site ao dono — passo a passo completo

> Última revisão: 08/12/2026
> ✅ **Entrega concluída em 08/12/2026.** Site no ar em **https://www.jeacapitalprime.com.br**, repositório `jeacapitalprimeoficial/jea-capital-prime`, Supabase `exwuxfkqgitxuxkssmhs` na organização do dono, painel com a conta do dono, `ALLOWED_ORIGINS` ativo, tokens do desenvolvedor e projeto de Oregon apagados. Domínio vence em **08/12/2027**.
> Em aberto: confirmar a renovação automática do domínio e, se desejado, o e-mail com o domínio (Fase 6). Este guia fica como referência para uma nova transferência ou recuperação.
>
> Da situação inicial (site nas contas do desenvolvedor) até o site **no domínio próprio, nas contas do dono, funcionando sozinho**.

## Situação antes da entrega

| Peça | Onde está | Conta |
|---|---|---|
| Código e publicação automática | GitHub `twentzz/jea-capital-prime` | desenvolvedor |
| Site | https://twentzz.github.io/jea-capital-prime/ (GitHub Pages) | desenvolvedor |
| API, banco de dados e arquivos (leads, clientes, documentos, cartas, stories) | Supabase, projeto `exwuxfkqgitxuxkssmhs`, São Paulo | desenvolvedor |
| Conta de fundador do painel | e-mail e senha do desenvolvedor | — |
| Domínio | ainda não existe | — |

## Estratégia: transferir, não recriar

O Supabase e o GitHub permitem **transferir** o projeto e o repositório para outra conta. Assim:

- **Nada se perde.** Leads, clientes, documentos enviados, cartas, stories, depoimentos e configurações vão juntos.
- **O endereço da API não muda** (`https://exwuxfkqgitxuxkssmhs.supabase.co`), e as chaves e segredos do Supabase continuam valendo.
- **Não há site fora do ar** durante a transferência do Supabase.
- Só muda o endereço do site no GitHub (de `twentzz.github.io/...` para `<usuario-do-dono>.github.io/...`), e logo depois entra o domínio próprio.

> ⚠️ Transferências **não têm "desfazer"**. Siga a ordem abaixo e confira cada passo antes de seguir.

Legenda: 👤 **Dono** faz · 🛠️ **Desenvolvedor** faz · 🤝 os dois juntos (ligação ou presencial ajuda).

---

## Fase 0 — Preparação (1 dia antes)

### 0.1 👤 Contas do dono (todas gratuitas)
1. **E-mail** que ele vai usar para tudo (de preferência um Gmail só da empresa). Ative a verificação em duas etapas.
2. **GitHub**: https://github.com/signup → anote o **nome de usuário** (ex.: `jeacapitalprime`).
   Ative a verificação em duas etapas (*Settings › Password and authentication*).
3. **Supabase**: https://supabase.com/dashboard/sign-up (pode entrar com a conta do GitHub).
   Ao entrar, ele cria uma **organização** (ex.: "J&A Capital Prime"), plano **Free**.
   Atenção: o plano Free permite **2 projetos ativos** por dono — a conta dele deve estar sem outros projetos.
4. **Registro.br** (para o domínio): https://registro.br → "Criar conta" com o **CPF ou CNPJ** do titular.

### 0.2 👤 Escolher e registrar o domínio
1. No Registro.br, pesquise o nome (o site já usa `jeacapitalprime.com.br` no e-mail de contato — confira se está livre).
2. Registre por 1 ano ou mais (cerca de **R$ 40/ano** para `.com.br`), em nome da empresa (CNPJ) se possível.
3. Deixe o DNS como **"DNS do Registro.br"** (é o padrão). Os registros serão criados na Fase 5.

### 0.3 🛠️ Conferências do desenvolvedor
1. Tudo enviado ao GitHub (`git status` limpo; a última publicação em *Actions* está verde).
2. No Supabase (projeto atual), *Project Settings › Integrations*: o projeto **não pode estar conectado ao GitHub** (não usamos essa integração; se estiver, desconecte).
3. Guarde num lugar seguro (fora do Git) os valores atuais de *Edge Functions › Secrets* — em especial o `FOUNDER_SETUP_CODE`.
4. Exporte os leads como segurança: Painel › Leads › **Exportar Excel (CSV)**.

---

## Fase 1 — Transferir o Supabase (banco, arquivos e API)

### 1.1 👤 Convidar o desenvolvedor para a organização do dono
Supabase › organização do dono › **Organization settings › Team › Invite** → e-mail do desenvolvedor, papel **Developer**.
(O papel Developer basta para receber a transferência e não conta no limite de projetos gratuitos do dono.)

### 1.2 🛠️ Aceitar o convite
Abrir o e-mail do Supabase e aceitar. A organização do dono aparece no seletor de organizações.

### 1.3 🛠️ Transferir o projeto
1. Abrir o projeto `exwuxfkqgitxuxkssmhs` › **Project Settings › General** › seção **Transfer project** › botão **Transfer project**.
2. Escolher a organização do dono. O botão só libera quando todas as verificações passam (se algo bloquear, a tela diz o quê).
3. Confirmar. O site continua funcionando normalmente durante e depois.

### 1.4 👤 Conferir e assumir o controle
1. O projeto aparece na organização do dono. Abra **Table Editor › leads**: os leads estão lá.
2. **Edge Functions › Secrets** › troque o `FOUNDER_SETUP_CODE` por um código novo, longo, que **só o dono** conheça
   (ex.: uma frase de 5 ou mais palavras). Guarde-o no gerenciador de senhas — é a chave para recuperar o painel.
3. **Account (foto) › Access Tokens › Generate new token** → nome `GitHub` → **copie o token** (começa com `sbp_`). Ele será usado na Fase 2.
   Não envie esse token por WhatsApp/e-mail; ele vai direto para o GitHub.

---

## Fase 2 — Transferir o GitHub (código e publicação)

### 2.1 🛠️ Transferir o repositório
1. GitHub › `twentzz/jea-capital-prime` › **Settings › General** › final da página (**Danger Zone**) › **Transfer ownership**.
2. Novo dono: o **nome de usuário do GitHub do dono**. Confirme digitando o nome do repositório.

### 2.2 👤 Aceitar (prazo: 1 dia)
O dono recebe um e-mail do GitHub e clica para aceitar. O repositório passa a ser `<usuario-do-dono>/jea-capital-prime`.

### 2.3 👤 Configurar a publicação no repositório do dono
Em `<usuario-do-dono>/jea-capital-prime` › **Settings**:
1. **Pages › Build and deployment › Source** = **GitHub Actions**.
2. **Secrets and variables › Actions**:
   - aba **Secrets** → `SUPABASE_ACCESS_TOKEN` → **Update** (ou *New repository secret*) → cole o token `sbp_...` do passo 1.4.3.
   - aba **Variables** → confira (ou crie, se não vieram junto):
     - `SUPABASE_PROJECT_REF` = `exwuxfkqgitxuxkssmhs`
     - `SUPABASE_REGION` = `sa-east-1`
3. (Opcional, se o desenvolvedor continuar cuidando do site) **Collaborators › Add people** → usuário do desenvolvedor.

### 2.4 👤 Publicar pela primeira vez na conta nova
**Actions › Publicar site e API › Run workflow › Run workflow**. Em 1–3 minutos fica verde.
O site passa a abrir em `https://<usuario-do-dono>.github.io/jea-capital-prime/` (o endereço antigo deixa de funcionar — o GitHub não redireciona o Pages).

### 2.5 🛠️ Atualizar a cópia do desenvolvedor (se continuar mantendo)
```
git remote set-url origin https://github.com/<usuario-do-dono>/jea-capital-prime.git
```

---

## Fase 3 — Dono assume o Painel do Fundador

👤 Abrir `https://<usuario-do-dono>.github.io/jea-capital-prime/admin.html`:
1. Na tela de login, clicar em **"Esqueci a senha / assumir a conta"**.
2. Informar o **código de configuração** (o novo, do passo 1.4.2), nome, **e-mail do dono** e uma **senha nova** (10+ caracteres).
3. Pronto: a conta de fundador passa a ser dele e **todos os acessos antigos (do desenvolvedor) são encerrados**.

Depois, a qualquer momento: **Painel › Minha conta** troca nome, e-mail e senha.
Se esquecer a senha: repita os passos 1–2 com o código de configuração.

---

## Fase 4 — Ajustes finais no painel (👤)
Painel › **Editar site**:
- **E-mail** de contato (o atual `contato@jeacapitalprime.com.br` só funciona depois da Fase 6) e **CNPJ** (hoje aparece `00.000.000/0001-00`).
- Conferir WhatsApp, endereço e horário.

---

## Fase 5 — Domínio próprio (ex.: `www.jeacapitalprime.com.br`)

> Faça na ordem: **primeiro o GitHub, depois o DNS** (evita que outra pessoa "sequestre" o domínio no GitHub).

### 5.1 👤 Verificar o domínio na conta do GitHub (segurança)
1. GitHub › foto › **Settings › Pages** (menu da esquerda, na conta — não no repositório) › **Add a domain** → `jeacapitalprime.com.br`.
2. O GitHub mostra um registro **TXT** com nome `_github-pages-challenge-<usuario-do-dono>` e um valor.
3. Registro.br › seu domínio › **DNS › Editar zona** › **Nova entrada** › tipo **TXT**, nome `_github-pages-challenge-<usuario-do-dono>`, valor copiado › Salvar.
4. Volte ao GitHub › **Verify** (pode levar alguns minutos/horas). **Nunca apague esse TXT.**

### 5.2 👤 Ligar o domínio ao site
1. Repositório › **Settings › Pages › Custom domain** → `www.jeacapitalprime.com.br` › **Save**.
2. Registro.br › **DNS › Editar zona** — criar:

| Tipo | Nome | Valor |
|---|---|---|
| A | *(vazio / raiz)* | `185.199.108.153` |
| A | *(vazio / raiz)* | `185.199.109.153` |
| A | *(vazio / raiz)* | `185.199.110.153` |
| A | *(vazio / raiz)* | `185.199.111.153` |
| AAAA | *(vazio / raiz)* | `2606:50c0:8000::153` |
| AAAA | *(vazio / raiz)* | `2606:50c0:8001::153` |
| AAAA | *(vazio / raiz)* | `2606:50c0:8002::153` |
| AAAA | *(vazio / raiz)* | `2606:50c0:8003::153` |
| CNAME | `www` | `<usuario-do-dono>.github.io` |

   (Sem o nome do repositório no CNAME. Não crie registros com `*`.)
3. Aguarde a propagação (minutos a **até 24 h**). Em *Settings › Pages* aparece "DNS check successful".
4. Marque **Enforce HTTPS** (a opção pode levar até 24 h para liberar). Pronto: `https://www.jeacapitalprime.com.br`.
   Quem digitar sem `www` é levado automaticamente para o endereço com `www`.

### 5.3 👤 Avisar o site do endereço novo
1. Repositório › **Settings › Secrets and variables › Actions › Variables** › **New variable**:
   `SITE_URL` = `https://www.jeacapitalprime.com.br` (sem barra no final).
   Isso corrige a imagem que aparece ao compartilhar o link no WhatsApp/Instagram.
2. **Actions › Publicar site e API › Run workflow**.

### 5.4 👤 Proteger a API (recomendado, depois que o domínio funcionar)
Supabase › **Edge Functions › Secrets** › novo segredo `ALLOWED_ORIGINS` =
```
https://www.jeacapitalprime.com.br,https://jeacapitalprime.com.br
```
Assim, só o site oficial consegue usar a API pelo navegador. Teste o simulador e o login logo depois; se algo parar, apague o segredo e avise o desenvolvedor.

---

## Fase 6 — E-mail com o domínio (opcional, recomendado)
O Registro.br **não** fornece caixa de e-mail. Opções:
- **Zoho Mail** (tem plano gratuito para poucos usuários) ou **Google Workspace** (pago, cerca de R$ 30/usuário/mês).
- O serviço escolhido informa registros **MX** e **TXT** (SPF/DKIM) — crie-os em Registro.br › DNS › Editar zona,
  **sem apagar** os registros do site (A, AAAA, CNAME `www`, TXT do GitHub).
- Depois, atualize o e-mail em Painel › Editar site.

## Fase 7 — Encerrar o acesso do desenvolvedor (👤 + 🛠️)
- 👤 Supabase › Organization settings › Team → remover o desenvolvedor (ou manter, se ele continuar dando suporte).
- 👤 GitHub › Settings › Collaborators → remover (ou manter).
- 🛠️ Apagar os próprios tokens do Supabase (*Account › Access Tokens*) e o arquivo `server/.env`, se existir.
- 🛠️ Apagar o projeto antigo do Supabase em Oregon (`rvwfmtdumoknwqoikplo`), que não é mais usado.
- Fase 3 já encerrou o acesso do desenvolvedor ao painel.

---

## Depois de entregue: como o site roda sozinho

| Item | O que acontece | Atenção |
|---|---|---|
| Site | GitHub Pages, gratuito, com HTTPS | nada a fazer |
| API e banco | Supabase Free | o projeto **pausa após ~7 dias sem nenhum acesso**; com visitas ao site, isso não acontece. Se pausar, *Dashboard › Restore project* |
| Atualizações do site | qualquer alteração enviada ao GitHub é publicada sozinha em 1–3 min | quem altera precisa ser colaborador do repositório |
| Conteúdo, taxas, cartas, stories | tudo pelo Painel do Fundador, sem programador | — |
| Domínio | renovação anual no Registro.br | ative a **renovação automática** e mantenha o e-mail do Registro.br atualizado |
| Backup | o plano Free **não tem backup automático** | exporte os leads (CSV) todo mês; quando o volume crescer, o plano **Pro** do Supabase (US$ 25/mês) inclui backups diários |
| Limites do plano Free | 500 MB de banco e 1 GB de arquivos (documentos dos clientes) | acompanhe em Supabase › *Usage* |
| Senha do painel esquecida | "Esqueci a senha / assumir a conta" + código de configuração | o código fica em Supabase › Edge Functions › Secrets |

## Checklist final
- [x] Projeto Supabase na organização do dono, `FOUNDER_SETUP_CODE` trocado
- [x] Repositório na conta do dono, token `SUPABASE_ACCESS_TOKEN` do dono, publicação verde
- [x] Dono entrou no painel com e-mail e senha próprios (acesso do desenvolvedor encerrado)
- [x] CNPJ e e-mail corretos no site
- [x] Domínio verificado no GitHub, DNS criado, HTTPS ativado, `SITE_URL` configurado
- [x] Simulação de teste feita no domínio novo (lead e simulação gravados; apague no painel o lead "TESTE - apagar")
- [x] `ALLOWED_ORIGINS` configurado e site testado
- [ ] Renovação automática do domínio ativada (confirmar com o dono — vencimento 08/12/2027)
- [x] Tokens do desenvolvedor apagados e projeto antigo de Oregon apagado; desenvolvedor mantido como colaborador no GitHub para suporte (o dono pode remover a qualquer momento)

## Se algo der errado
- **Publicação vermelha em Actions:** abra a execução; os avisos dizem o problema (ex.: token ausente ou com formato errado → refaça o passo 2.3).
- **Site abre, mas simulador/login dão erro:** confira `SUPABASE_PROJECT_REF` (passo 2.3) e, se configurado, `ALLOWED_ORIGINS` (passo 5.4).
- **Domínio não abre depois de 24 h:** confira os registros da tabela 5.2 (sem espaços, sem o nome do repositório no CNAME) e o campo *Custom domain* em Settings › Pages.
