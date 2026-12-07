/* Camada de banco de dados portátil.
   - Local (Node, sem DATABASE_URL) → SQLite em server/data/jea.db (embutido no Node 22+)
   - Supabase (Edge Function)       → PostgreSQL do próprio projeto (SUPABASE_DB_URL, automático)
   - Node com DATABASE_URL          → PostgreSQL do Supabase (migração / testes)
   As consultas usam SQL comum aos dois bancos, com "?" como marcador de parâmetro. */
import { Buffer } from "node:buffer";
import { env, emSupabase } from "./env.js";
import { SCHEMA_SQL } from "./schema.js";

const JSON_COLS = new Set(["detalhe", "utm", "segmentos", "prazos", "valor", "dados"]);
const BOOL_COLS = new Set(["optin", "tabela_oficial", "ativo"]);

function normalizeRow(row) {
  if (!row) return row;
  const o = { ...row };
  for (const k in o) {
    if (JSON_COLS.has(k) && typeof o[k] === "string") { try { o[k] = JSON.parse(o[k]); } catch (e) {} }
    else if (BOOL_COLS.has(k) && o[k] !== null && o[k] !== undefined) o[k] = !!o[k];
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
  credito_min REAL NOT NULL, credito_max REAL NOT NULL, PRIMARY KEY (parceira_id, segmento)
);
CREATE TABLE IF NOT EXISTS configuracoes (chave TEXT PRIMARY KEY, valor TEXT NOT NULL, atualizado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cartas (
  codigo TEXT NOT NULL, segmento TEXT NOT NULL, administradora TEXT NOT NULL, status TEXT NOT NULL,
  credito REAL NOT NULL, entrada REAL NOT NULL, parcela REAL NOT NULL, prazo INTEGER NOT NULL,
  fonte TEXT NOT NULL, atualizado_em TEXT NOT NULL, PRIMARY KEY (codigo, fonte)
);
CREATE TABLE IF NOT EXISTS eventos (id TEXT PRIMARY KEY, tipo TEXT NOT NULL, pagina TEXT, utm TEXT, criado_em TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_eventos_criado ON eventos(criado_em);
CREATE TABLE IF NOT EXISTS auditoria (id TEXT PRIMARY KEY, usuario_id TEXT, acao TEXT NOT NULL, dados TEXT, criado_em TEXT NOT NULL);
`;

export async function connect() {
  const url = env("DATABASE_URL") || env("SUPABASE_DB_URL");
  if (url) {
    const pg = (await import("pg")).default;
    const ssl = env("DATABASE_SSL") === "false" ? false : { rejectUnauthorized: false };
    const pool = new pg.Pool({ connectionString: url, ssl, max: Number(env("DB_POOL_MAX")) || 3, idleTimeoutMillis: 10000 });
    const toPg = sql => { let n = 0; return sql.replace(/\?/g, () => "$" + (++n)); };
    const db = {
      dialect: "postgres",
      async all(sql, params) { const r = await pool.query(toPg(sql), prepParams(params, "pg")); return r.rows.map(normalizeRow); },
      async get(sql, params) { return (await db.all(sql, params))[0] || null; },
      async run(sql, params) { const r = await pool.query(toPg(sql), prepParams(params, "pg")); return { changes: r.rowCount }; },
      async close() { await pool.end(); }
    };
    const existe = await db.get("SELECT to_regclass('public.parceiras') AS t");
    if (!existe || !existe.t) await pool.query(SCHEMA_SQL); // primeira execução: cria as tabelas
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
  const db = {
    dialect: "sqlite", file,
    async all(sql, params) { return s.prepare(sql).all(...prepParams(params, "sqlite")).map(normalizeRow); },
    async get(sql, params) { return normalizeRow(s.prepare(sql).get(...prepParams(params, "sqlite"))) || null; },
    async run(sql, params) { const r = s.prepare(sql).run(...prepParams(params, "sqlite")); return { changes: Number(r.changes) }; },
    async close() { s.close(); }
  };
  return db;
}
