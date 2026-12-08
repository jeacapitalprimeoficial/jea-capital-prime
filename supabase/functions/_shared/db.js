/* Camada de banco de dados portátil.
   - Local (Node, sem DATABASE_URL) → SQLite em server/data/jea.db (embutido no Node 22+)
   - Supabase (Edge Function)       → PostgreSQL do próprio projeto (SUPABASE_DB_URL, automático)
   - Node com DATABASE_URL          → PostgreSQL do Supabase (migração / testes)
   As consultas usam SQL comum aos dois bancos, com "?" como marcador de parâmetro. */
import { Buffer } from "node:buffer";
import { env, emSupabase } from "./env.js";
import { SCHEMA_SQL } from "./schema.js";

const JSON_COLS = new Set(["detalhe", "utm", "segmentos", "prazos", "valor", "dados", "tabela"]);
const BOOL_COLS = new Set(["optin", "tabela_oficial", "ativo", "destaque", "oculta", "autoriza", "fixo"]);

function normalizeRow(row) {
  if (!row) return row;
  const o = { ...row };
  for (const k in o) {
    if (JSON_COLS.has(k) && typeof o[k] === "string") { try { o[k] = JSON.parse(o[k]); } catch (e) {} }
    else if (BOOL_COLS.has(k) && (typeof o[k] === "number" || typeof o[k] === "bigint")) o[k] = !!o[k]; // texto (ex.: destaque da administradora) fica como está
    else if (o[k] instanceof Date) o[k] = o[k].toISOString();
    else if (typeof o[k] === "bigint") o[k] = Number(o[k]);
  }
  return o;
}

function prepParams(params, dialect) {
  return (params || []).map(v => {
    if (v === undefined) return null;
    if (v !== null && typeof v === "object" && !(v instanceof Uint8Array) && !(v instanceof Date)) return JSON.stringify(v);
    if (typeof v === "boolean") return dialect === "sqlite" ? (v ? 1 : 0) : v;
    if (v instanceof Date) return v.toISOString();
    return v;
  });
}

const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY, tipo TEXT NOT NULL CHECK (tipo IN ('fundador','cliente')),
  nome TEXT NOT NULL, email TEXT NOT NULL UNIQUE, telefone TEXT, senha_hash TEXT NOT NULL,
  cpf TEXT, renda TEXT, profissao TEXT, cidade TEXT,
  criado_em TEXT NOT NULL, ultimo_login TEXT
);
CREATE TABLE IF NOT EXISTS sessoes (
  token_hash TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_em TEXT NOT NULL, criado_em TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY, nome TEXT, email TEXT, telefone TEXT, telefone_norm TEXT,
  cidade TEXT, objetivo TEXT, optin INTEGER DEFAULT 0, origem TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'novo', administradora TEXT, segmento TEXT, credito REAL,
  detalhe TEXT, utm TEXT, pagina TEXT, usuario_id TEXT REFERENCES usuarios(id) ON DELETE SET NULL,
  observacoes TEXT, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(email);
CREATE INDEX IF NOT EXISTS idx_leads_tel ON leads(telefone_norm);
CREATE INDEX IF NOT EXISTS idx_leads_criado ON leads(criado_em);
CREATE TABLE IF NOT EXISTS lead_interacoes (
  id TEXT PRIMARY KEY, lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  origem TEXT NOT NULL, detalhe TEXT, pagina TEXT, criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inter_lead ON lead_interacoes(lead_id);
CREATE TABLE IF NOT EXISTS simulacoes (
  id TEXT PRIMARY KEY, lead_id TEXT REFERENCES leads(id) ON DELETE SET NULL,
  usuario_id TEXT REFERENCES usuarios(id) ON DELETE SET NULL,
  parceira_id TEXT NOT NULL, segmento TEXT NOT NULL, credito REAL NOT NULL, prazo INTEGER NOT NULL,
  parcela REAL NOT NULL, parcela_reduzida REAL, total REAL, economia REAL, lance TEXT, criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sim_lead ON simulacoes(lead_id);
CREATE TABLE IF NOT EXISTS documentos (
  id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL, nome_arquivo TEXT NOT NULL, mime TEXT NOT NULL, tamanho INTEGER NOT NULL,
  caminho TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'em análise', observacao TEXT,
  criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, UNIQUE (usuario_id, tipo)
);
CREATE TABLE IF NOT EXISTS indicacoes (
  id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome TEXT NOT NULL, telefone TEXT NOT NULL, interesse TEXT, lead_id TEXT, criado_em TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS parceiras (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, curto TEXT NOT NULL, segmentos TEXT NOT NULL,
  destaque TEXT, tabela_oficial INTEGER DEFAULT 0, ordem INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS parceira_taxas (
  parceira_id TEXT NOT NULL REFERENCES parceiras(id) ON DELETE CASCADE, segmento TEXT NOT NULL,
  adm REAL NOT NULL, fundo REAL NOT NULL, seguro REAL NOT NULL, prazos TEXT NOT NULL,
  credito_min REAL NOT NULL, credito_max REAL NOT NULL, tabela TEXT, PRIMARY KEY (parceira_id, segmento)
);
CREATE TABLE IF NOT EXISTS configuracoes (chave TEXT PRIMARY KEY, valor TEXT NOT NULL, atualizado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cartas (
  codigo TEXT NOT NULL, segmento TEXT NOT NULL, administradora TEXT NOT NULL, status TEXT NOT NULL,
  credito REAL NOT NULL, entrada REAL NOT NULL, parcela REAL NOT NULL, prazo INTEGER NOT NULL,
  fonte TEXT NOT NULL, atualizado_em TEXT NOT NULL, PRIMARY KEY (codigo, fonte)
);
CREATE TABLE IF NOT EXISTS eventos (id TEXT PRIMARY KEY, tipo TEXT NOT NULL, pagina TEXT, utm TEXT, criado_em TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_eventos_criado ON eventos(criado_em);
CREATE TABLE IF NOT EXISTS limites (chave TEXT PRIMARY KEY, inicio TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS auditoria (id TEXT PRIMARY KEY, usuario_id TEXT, acao TEXT NOT NULL, dados TEXT, criado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stories (
  id TEXT PRIMARY KEY, imagem_url TEXT NOT NULL, legenda TEXT, grupo TEXT NOT NULL DEFAULT 'Novidades',
  acao_tipo TEXT, acao_valor TEXT, fixo INTEGER DEFAULT 0, expira_em TEXT, visualizacoes INTEGER DEFAULT 0,
  criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stories_criado ON stories(criado_em);
CREATE TABLE IF NOT EXISTS depoimentos (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, texto TEXT NOT NULL, detalhe TEXT, nota INTEGER, foto_url TEXT,
  status TEXT NOT NULL DEFAULT 'pendente', origem TEXT NOT NULL DEFAULT 'cliente', autoriza INTEGER DEFAULT 0,
  usuario_id TEXT REFERENCES usuarios(id) ON DELETE SET NULL, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL
);
`;

/* Colunas acrescentadas depois da primeira versão (bancos já existentes recebem na inicialização). */
const NOVAS_COLUNAS = [
  ["cartas", "saldo_devedor", "REAL", "double precision"],
  ["cartas", "vencimento", "TEXT", "text"],
  ["cartas", "transferencia", "REAL", "double precision"],
  ["cartas", "fundo_comum", "REAL", "double precision"],
  ["cartas", "seguro", "REAL", "double precision"],
  ["cartas", "observacoes", "TEXT", "text"],
  ["cartas", "destaque", "INTEGER DEFAULT 0", "boolean default false"],
  ["cartas", "oculta", "INTEGER DEFAULT 0", "boolean default false"],
  ["parceira_taxas", "tabela", "TEXT", "jsonb"] // faixas oficiais: [{ credito, parcela, prazo?, parcela_cheia? }]
];
const PG_EXTRA = `
create table if not exists depoimentos (
  id text primary key, nome text not null, texto text not null, detalhe text, nota integer, foto_url text,
  status text not null default 'pendente', origem text not null default 'cliente', autoriza boolean default false,
  usuario_id text references usuarios(id) on delete set null,
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now()
);
alter table depoimentos enable row level security;
create table if not exists stories (
  id text primary key, imagem_url text not null, legenda text, grupo text not null default 'Novidades',
  acao_tipo text, acao_valor text, fixo boolean default false, expira_em timestamptz, visualizacoes integer default 0,
  criado_em timestamptz not null default now()
);
create index if not exists idx_stories_criado on stories(criado_em);
alter table stories enable row level security;
`;

/* Aumente ESQUEMA_VERSAO sempre que mudar tabelas/colunas (NOVAS_COLUNAS, PG_EXTRA, schema.sql)
   ou o preenchimento inicial (seed em app.js): o banco publicado só se prepara de novo quando ela muda. */
export const ESQUEMA_VERSAO = "2026-12-08.4";

export async function connect() {
  const url = env("DATABASE_URL") || env("SUPABASE_DB_URL");
  if (url) {
    const medicao = {}; let t0 = Date.now();
    const pg = (await import("pg")).default;
    medicao.importar = Date.now() - t0;
    try { const u = new URL(url); medicao.servidor = `${u.hostname.replace(/^[^.]+\./, "*.")}:${u.port || 5432}`; } catch (e) {}
    const ssl = env("DATABASE_SSL") === "false" ? false : { rejectUnauthorized: false };
    const pool = new pg.Pool({ connectionString: url, ssl, max: Number(env("DB_POOL_MAX")) || 3, idleTimeoutMillis: 10000 });
    t0 = Date.now(); const cli = await pool.connect(); medicao.conectar = Date.now() - t0;
    t0 = Date.now(); await cli.query("SELECT 1"); medicao.consulta = Date.now() - t0; cli.release();
    const toPg = sql => { let n = 0; return sql.replace(/\?/g, () => "$" + (++n)); };
    const db = {
      dialect: "postgres", medicao,
      async all(sql, params) { const r = await pool.query(toPg(sql), prepParams(params, "pg")); return r.rows.map(normalizeRow); },
      async get(sql, params) { return (await db.all(sql, params))[0] || null; },
      async run(sql, params) { const r = await pool.query(toPg(sql), prepParams(params, "pg")); return { changes: r.rowCount }; },
      async close() { await pool.end(); }
    };
    // Preparação do banco só quando a versão do esquema muda (no Supabase a função "acorda" muitas
    // vezes; refazer tudo a cada vez custava ~25 idas ao banco e deixava cada resposta com segundos).
    let versao = null;
    try { versao = (await db.get("SELECT valor FROM configuracoes WHERE chave = 'versao_esquema'"))?.valor; }
    catch (e) { if (e.code !== "42P01") throw e; } // 42P01 = tabela não existe (banco novo)
    db.precisaPreparar = versao !== ESQUEMA_VERSAO;
    if (db.precisaPreparar) {
      const existe = await db.get("SELECT to_regclass('public.parceiras') AS t");
      if (!existe || !existe.t) await pool.query(SCHEMA_SQL); // primeira execução: cria as tabelas
      for (const [t, c, , tipoPg] of NOVAS_COLUNAS) await pool.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS ${c} ${tipoPg}`);
      await pool.query(PG_EXTRA);
    }
    // "valor" é jsonb: a versão vai como texto JSON ("2026-12-07.2"), senão o PostgreSQL recusa
    db.marcarPreparado = () => db.run("INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES ('versao_esquema', ?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em", [JSON.stringify(ESQUEMA_VERSAO), new Date().toISOString()]);
    return db;
  }
  if (emSupabase()) throw new Error("Banco não configurado: a variável SUPABASE_DB_URL não está disponível.");

  // SQLite local (somente Node)
  const { DatabaseSync } = await import("node:sqlite");
  const fs = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  const dir = fileURLToPath(new URL("../../../server/data/", import.meta.url));
  fs.mkdirSync(dir, { recursive: true });
  const file = env("SQLITE_FILE") || dir + "jea.db";
  const s = new DatabaseSync(file);
  s.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  s.exec(SQLITE_SCHEMA);
  const colunas = {};
  for (const [t, c, tipo] of NOVAS_COLUNAS) {
    colunas[t] = colunas[t] || new Set(s.prepare(`PRAGMA table_info(${t})`).all().map(x => x.name));
    if (!colunas[t].has(c)) s.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${tipo}`);
  }
  const db = {
    dialect: "sqlite", file,
    async all(sql, params) { return s.prepare(sql).all(...prepParams(params, "sqlite")).map(normalizeRow); },
    async get(sql, params) { return normalizeRow(s.prepare(sql).get(...prepParams(params, "sqlite"))) || null; },
    async run(sql, params) { const r = s.prepare(sql).run(...prepParams(params, "sqlite")); return { changes: Number(r.changes) }; },
    async close() { s.close(); }
  };
  db.precisaPreparar = true; // local é instantâneo: prepara sempre
  db.marcarPreparado = async () => {};
  return db;
}
