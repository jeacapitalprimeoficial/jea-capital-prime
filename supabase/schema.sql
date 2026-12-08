-- =============================================================
-- J&A Capital Prime — esquema definitivo (PostgreSQL / Supabase)
-- Espelho do banco local (SQLite). Rode no SQL Editor do Supabase
-- ou deixe o servidor criar automaticamente na primeira conexão.
-- =============================================================

create table if not exists usuarios (
  id text primary key,
  tipo text not null check (tipo in ('fundador','cliente')),
  nome text not null,
  email text not null unique,
  telefone text,
  senha_hash text not null,
  cpf text, renda text, profissao text, cidade text,
  criado_em timestamptz not null default now(),
  ultimo_login timestamptz
);

create table if not exists sessoes (
  token_hash text primary key,
  usuario_id text not null references usuarios(id) on delete cascade,
  expira_em timestamptz not null,
  criado_em timestamptz not null default now()
);

create table if not exists leads (
  id text primary key,
  nome text, email text, telefone text, telefone_norm text,
  cidade text, objetivo text, optin boolean default false,
  origem text not null,
  status text not null default 'novo',
  administradora text, segmento text, credito double precision,
  detalhe jsonb, utm jsonb, pagina text,
  usuario_id text references usuarios(id) on delete set null,
  observacoes text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists idx_leads_email on leads(email);
create index if not exists idx_leads_tel on leads(telefone_norm);
create index if not exists idx_leads_criado on leads(criado_em);

create table if not exists lead_interacoes (
  id text primary key,
  lead_id text not null references leads(id) on delete cascade,
  origem text not null, detalhe jsonb, pagina text,
  criado_em timestamptz not null default now()
);
create index if not exists idx_inter_lead on lead_interacoes(lead_id);

create table if not exists simulacoes (
  id text primary key,
  lead_id text references leads(id) on delete set null,
  usuario_id text references usuarios(id) on delete set null,
  parceira_id text not null, segmento text not null,
  credito double precision not null, prazo integer not null,
  parcela double precision not null, parcela_reduzida double precision,
  total double precision, economia double precision, lance text,
  criado_em timestamptz not null default now()
);
create index if not exists idx_sim_lead on simulacoes(lead_id);

create table if not exists documentos (
  id text primary key,
  usuario_id text not null references usuarios(id) on delete cascade,
  tipo text not null, nome_arquivo text not null, mime text not null,
  tamanho integer not null, caminho text not null,
  status text not null default 'em análise', observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (usuario_id, tipo)
);

create table if not exists indicacoes (
  id text primary key,
  usuario_id text not null references usuarios(id) on delete cascade,
  nome text not null, telefone text not null, interesse text, lead_id text,
  criado_em timestamptz not null default now()
);

create table if not exists parceiras (
  id text primary key, nome text not null, curto text not null,
  segmentos jsonb not null, destaque text,
  tabela_oficial boolean default false, ordem integer default 0
);

create table if not exists parceira_taxas (
  parceira_id text not null references parceiras(id) on delete cascade,
  segmento text not null,
  adm double precision not null, fundo double precision not null, seguro double precision not null,
  prazos jsonb not null,
  credito_min double precision not null, credito_max double precision not null,
  tabela jsonb, -- faixas oficiais da administradora: [{ credito, parcela, prazo?, parcela_cheia? }]
  primary key (parceira_id, segmento)
);

create table if not exists configuracoes (
  chave text primary key, valor jsonb not null,
  atualizado_em timestamptz not null default now()
);

create table if not exists cartas (
  codigo text not null, segmento text not null, administradora text not null, status text not null,
  credito double precision not null, entrada double precision not null,
  parcela double precision not null, prazo integer not null,
  saldo_devedor double precision, vencimento text, transferencia double precision,
  fundo_comum double precision, seguro double precision, observacoes text,
  destaque boolean default false, oculta boolean default false,
  fonte text not null, atualizado_em timestamptz not null default now(),
  primary key (codigo, fonte)
);

create table if not exists eventos (
  id text primary key, tipo text not null, pagina text, utm jsonb,
  criado_em timestamptz not null default now()
);
create index if not exists idx_eventos_criado on eventos(criado_em);

create table if not exists auditoria (
  id text primary key, usuario_id text, acao text not null, dados jsonb,
  criado_em timestamptz not null default now()
);

create table if not exists depoimentos (
  id text primary key, nome text not null, texto text not null, detalhe text, nota integer, foto_url text,
  status text not null default 'pendente', origem text not null default 'cliente', autoriza boolean default false,
  usuario_id text references usuarios(id) on delete set null,
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now()
);

create table if not exists stories (
  id text primary key, imagem_url text not null, legenda text, grupo text not null default 'Novidades',
  acao_tipo text, acao_valor text, fixo boolean default false, expira_em timestamptz, visualizacoes integer default 0,
  criado_em timestamptz not null default now()
);
create index if not exists idx_stories_criado on stories(criado_em);

-- Segurança: o site acessa o banco SOMENTE pelo servidor (conexão direta).
-- Com RLS ligado e nenhuma política, a API pública do Supabase (chave anon)
-- não consegue ler nem gravar nenhuma tabela.
alter table usuarios        enable row level security;
alter table sessoes         enable row level security;
alter table leads           enable row level security;
alter table lead_interacoes enable row level security;
alter table simulacoes      enable row level security;
alter table documentos      enable row level security;
alter table indicacoes      enable row level security;
alter table parceiras       enable row level security;
alter table parceira_taxas  enable row level security;
alter table configuracoes   enable row level security;
alter table cartas          enable row level security;
alter table eventos         enable row level security;
alter table auditoria       enable row level security;
alter table depoimentos     enable row level security;
alter table stories         enable row level security;

-- Limite de tentativas (login, redefinição de acesso etc.) compartilhado entre todas as cópias da API
create table if not exists limites (chave text primary key, inicio text not null, n integer not null default 0);
alter table limites         enable row level security;
