# Roadmap — J&A Capital Prime

> Última revisão: 11/12/2026 · Atualize a cada entrega, decisão ou pendência nova (sempre com data).

## Norte do projeto (não perder de vista)

1. **Captar e converter leads.** Toda tela útil termina em contato (WhatsApp, simulação, cadastro) e todo contato vai para o Painel do Fundador com a origem.
2. **Cartas contempladas são o carro-chefe.** Vitrine sempre atualizada, fácil de filtrar e negociar.
3. **O dono administra sozinho.** Textos, imagens, taxas, cartas e depoimentos são editados no painel, sem programador.
4. **Projeto transferível.** Desenvolvido 100% local; na entrega vai para as contas do dono (GitHub + Supabase) sem reescrever nada.
5. **Honestidade e LGPD.** Nada de depoimento, resultado ou dado inventado; simulações marcadas como estimativa; dados pessoais protegidos.

## Concluído

| Data | Entrega |
|---|---|
| 01/12/2026 | Fase 1 — layout completo: home, simulador, vitrine, investimentos, área do cliente, painel (identidade visual tirada do Instagram @jeacapitalprime) |
| 01/12/2026 | Fase 2 — banco de dados e API: leads com histórico, simulações recalculadas no servidor, contas, documentos, indicações, painel com relatório e CSV, auditoria |
| 01/12/2026 | Fase 3 — portabilidade: núcleo único Node/Deno, Supabase (Edge Function + PostgreSQL + Storage), publicação automática GitHub Pages; testado com Deno 2.1.4 + PostgreSQL 17 |
| 01/12/2026 | Guia em PDF para o dono criar as contas (pasta `guia-dono/`, fora do Git) |
| 07/12/2026 | Fase 4 — vitrine de cartas: PlayContempladas + Fraga e Bitello + cartas próprias, sem repetidas, filtros completos, tabela/cards, detalhes com custo total, soma (junção), compartilhar, PDF, entrada só com cadastro (opcional) |
| 07/12/2026 | Painel: fontes de cartas, destaque/ocultar, cadastro e planilha de cartas próprias; depoimentos reais com aprovação |
| 07/12/2026 | WhatsApp: proteção quando o número da empresa não está configurado + alerta no painel; correção da janela "Tudo pronto" que aparecia sempre |
| 07/12/2026 | Documentação técnica (`docs/`) e este roadmap |
| 07/12/2026 | Acréscimo fixo na entrada das cartas de parceiros (R$ 5.000 imóvel / R$ 2.000 veículo), editável no painel; painel e leads mostram entrada do parceiro e do site |
| 07/12/2026 | WhatsApp oficial cadastrado: +55 14 99656-8433 |
| 07/12/2026 | Stories como no Instagram: publicação pelo painel (foto, legenda, botão, 24 h/2 d/7 d ou destaque fixo), anel dourado/NOVO para não vistos e cinza para vistos, contagem de visualizações |
| 07/12/2026 | Endereço (Rua Capitão João Gomide, 93 — São José do Rio Preto/SP) e horário de atendimento no site, editáveis no painel, com dados estruturados para o Google |
| 07/12/2026 | **Site publicado** (GitHub Pages `twentzz/jea-capital-prime` + Supabase), nas contas do desenvolvedor, para transferir ao dono depois |
| 07/12/2026 | Desempenho no Supabase: preparação do banco só quando muda a versão do esquema; site busca conteúdo e cartas em paralelo; função na mesma região do banco (respostas de ~5 s → ~0,3–0,7 s) |
| 08/12/2026 | Simulador com **tabela oficial** por administradora (faixas de crédito e parcela), editável no painel (Taxas); tabela da HS imóvel cadastrada (18 faixas, R$ 100 mil a R$ 800 mil) |
| 08/12/2026 | Tabelas oficiais: **HS imóvel** (18 faixas, 220 meses) e **HS automóvel** (5 faixas, 120 meses) e **Serello automóvel** (9 faixas, 120 meses) com **meia parcela**; **Rodobens imóvel** (R$ 100 mil e R$ 200 mil) com parcela integral. Simulador mostra "Meia parcela — até a contemplação" e não calcula custo total nesses casos; tabelas novas chegam também ao banco publicado (`tabelaVersao`) |
| 08/12/2026 | **Guia de entrega ao dono** (`TRANSFERENCIA.md`): transferir Supabase e GitHub sem perder dados, assumir o painel, domínio no Registro.br, HTTPS, e-mail, rotina. Painel ganhou **Minha conta** (trocar nome/e-mail/senha) e **Esqueci a senha / assumir a conta** (com o código de configuração); variável `SITE_URL` para o domínio próprio |
| 08/12/2026 | **Logo oficial** aplicada: monograma no cabeçalho e nos stories, logo completa no rodapé, ícone da aba/celular e imagem de compartilhamento (WhatsApp/Instagram) em `jea-capital-prime/img/`. A logo enviada no painel continua tendo prioridade no cabeçalho |
| 08/12/2026 | **Site entregue ao dono:** repositório transferido para `jeacapitalprimeoficial/jea-capital-prime`, projeto Supabase `exwuxfkqgitxuxkssmhs` na organização do dono (token de publicação dele), site no ar em **https://www.jeacapitalprime.com.br** com HTTPS (sem `www` e `http` redirecionam), `SITE_URL` configurado. Endereço antigo `twentzz.github.io` desativado |
| 08/12/2026 | **Logo oficial completa** (imagem circular enviada pelo dono) no cabeçalho, rodapé, stories, ícone da aba/celular e imagem de compartilhamento, recortada em círculo com borda suave e cantos transparentes. Cabeçalho com a logo circular em 64 px (`img/logo-jea.png`, 54 px no celular); imagens com `?v=2` para os navegadores não mostrarem a versão antiga |
| 11/12/2026 | Rodapé sem o link "Acesso Fundador": o painel não é mais divulgado no site; o dono entra direto pelo endereço `/admin.html` (que já não aparece no Google: `noindex`) |
| 08/12/2026 | **Conferência final no domínio** depois da revisão de segurança: páginas, fontes, logos, vitrine (1.817 cartas), stories e login do painel funcionando, sem bloqueios indevidos. Projeto encerrado com o site no ar nas contas do dono; novas alterações entram pelo repositório e são publicadas sozinhas |
| 08/12/2026 | **Revisão de segurança:** limite de tentativas guardado no banco (por IP, por conta e total para o código de configuração), login com tempo igual com ou sem conta, código comparado em tempo constante, Área do Cliente sem acesso a simulações de terceiros pelo e-mail não confirmado, Content-Security-Policy nas páginas e verificação de integridade do SheetJS |
| 08/12/2026 | **Entrega concluída:** dono assumiu o painel (e-mail e senha próprios), CNPJ e e-mail atualizados, `ALLOWED_ORIGINS` ativo (só o domínio oficial usa a API pelo navegador), tokens do desenvolvedor e projeto de Oregon apagados. Desenvolvedor segue como colaborador no GitHub para suporte |
| 08/12/2026 | Nome da marca no cabeçalho com a fonte oficial **Montserrat** (Medium em "J&A", Light em "CAPITAL PRIME"); teste no domínio: simulação grava lead e simulação, login recusa senha errada |
| 08/12/2026 | Simulação nunca trava por falta de dados: resultado aparece mesmo se a gravação falhar (o contato já foi salvo), avisos de "simulação de referência" e botão principal "Falar com consultor" (WhatsApp com os dados da simulação). Rodobens: parcela com seguro incluso |
| 08/12/2026 | Correção: texto de destaque das administradoras aparecia como "true" no simulador |
| 08/12/2026 | Banco e API movidos para o Supabase em **São Paulo** (projeto `exwuxfkqgitxuxkssmhs`); respostas de ~0,1–0,5 s |
| 07/12/2026 | Faixa de cartas da home mais lenta (~40 px/s, calculada pelo tamanho) e pausa ao passar o mouse |

## Em andamento / aguardando decisão

| Item | Situação | Depende de |
|---|---|---|
| Tabelas oficiais (08/12/2026) | Cadastradas: HS imóvel e automóvel, Serello automóvel, Rodobens imóvel (2 faixas). Falta a **Serello imóvel** (usa estimativa por fórmula) | Usuário |
| Detalhes das tabelas (08/12/2026) | **Não bloqueiam a simulação** (decisão do dono: o simulador serve para captar o contato; o consultor completa os dados). Confirmados: Rodobens só R$ 100 mil e R$ 200 mil, parcela com seguro; meia parcela vale até a contemplação e depende do lance. Opcionais para melhorar: prazo da Rodobens, faixas fora do padrão da HS imóvel, vigência/reajuste das tabelas | Usuário (opcional) |

## Próximos passos (em ordem sugerida)

1. Avaliar aviso na vitrine de que "os valores de entrada incluem a intermediação da J&A" (transparência ao consumidor).
2. **Tabelas oficiais** das administradoras → ajustar `calc.js` se a fórmula delas for diferente.
3. **Página de Política de Privacidade e Termos de Uso** (os formulários já citam a política, mas a página ainda não existe) — exigência da LGPD.
4. **Aviso de novo lead** para o dono (e-mail e/ou WhatsApp) — hoje ele precisa abrir o painel.
5. **Suíte de testes versionada** (`npm test`) com os roteiros usados até aqui (API local e Deno/PostgreSQL).
6. **Desempenho da vitrine:** hoje envia ~2.000 cartas de uma vez (~550 KB); avaliar compressão/paginação no servidor.
7. **SEO:** sitemap, metadados por página, dados estruturados; página individual por carta (link compartilhável indexável).
8. Stories em vídeo (hoje só foto) e agendamento de publicação.
9. **Métricas de marketing:** Pixel da Meta (Instagram) e Google Analytics/Tag Manager, com aviso de cookies.
10. **Backup do banco publicado:** hoje manual (exportar leads em CSV todo mês); avaliar Supabase Pro (backup diário) quando o volume crescer.

## Decisões registradas

| Data | Decisão |
|---|---|
| 08/12/2026 | **O simulador é ferramenta de captação:** informação faltante nas tabelas não impede a simulação; mostra-se o que houver, marcado como referência, e o cliente é levado a falar com um consultor |
| 01/12/2026 | Comunicação sempre em português do Brasil |
| 01/12/2026 | Publicação: GitHub Pages + Supabase (Netlify descartado) |
| 07/12/2026 | Desenvolver tudo local e publicar/entregar ao dono só no final (convites tinham expirado) |
| 07/12/2026 | A J&A é parceira/revendedora de PlayContempladas e Fraga e Bitello; uso e importação das cartas autorizados |
| 07/12/2026 | Depoimentos: somente reais (não copiar de outros sites); seção oculta enquanto não houver aprovados |
| 07/12/2026 | Cartas repetidas entre parceiros aparecem uma vez (versão com entrada) |
| 08/12/2026 | Supabase em São Paulo (sa-east-1), perto do público; a função roda na mesma região do banco |
| 07/12/2026 | Intermediação: valor fixo somado à **entrada** das cartas de parceiros — R$ 5.000 imóvel, R$ 2.000 veículo, editável no painel; recalculado a cada atualização sobre o valor do parceiro; cartas próprias sem acréscimo; crédito/parcelas nunca alterados (substitui o pedido inicial de 3%) |

## Decisões pendentes

Nenhuma no momento.

## Pendências do dono / externas

- E-mail com o domínio (Zoho/Google Workspace) — opcional (08/12/2026).
- Tabelas das administradoras.
- Depoimentos reais de clientes (pela Área do Cliente ou cadastrados no painel).

## Riscos conhecidos

- **Leitura da Fraga e Bitello depende do HTML deles.** Se o site mudar, a importação para (o painel mostra o erro; as cartas já gravadas continuam). Hoje todas também vêm pelo PlayContempladas.
- **Supabase gratuito pausa** projetos sem acesso por ~1 semana.
- **Publicação depende do token do dono** (`SUPABASE_ACCESS_TOKEN` no GitHub): se for apagado ou expirar, a API deixa de ser atualizada até um novo ser colocado (o site continua no ar).
- **Sem backup automático** no plano gratuito do Supabase: exportar leads periodicamente.
- **Segurança (08/12/2026):** o e-mail do cadastro de cliente não é confirmado (falta serviço de envio de e-mail); a regra de segurança das páginas ainda permite scripts embutidos (tirar os `<script>` do HTML deixaria a regra mais rígida); alguém pode travar o login de uma conta por 15 min errando a senha 10 vezes.
- **Serello imóvel** ainda usa taxas provisórias (estimativa) até chegar a tabela oficial.
- **Meia parcela:** o simulador mostra só o valor até a contemplação; o cliente precisa saber, no atendimento, quanto a parcela sobe depois (transparência/CDC).
