/* ============================================================
   Migra o banco LOCAL (SQLite + arquivos) para o Supabase do dono.
   Pré-requisitos em server/.env:
     DATABASE_URL (Session pooler), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
   Uso:  npm install   e depois   npm run migrar-supabase
   Pode ser rodado mais de uma vez: registros já copiados são ignorados.
   ============================================================ */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
const arqEnv = path.join(RAIZ, "server", ".env");
if (fs.existsSync(arqEnv)) for (const linha of fs.readFileSync(arqEnv, "utf8").split(/\r?\n/)) {
  const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !linha.trim().startsWith("#") && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
for (const v of ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"])
  if (!process.env[v]) { console.error(`Falta ${v} em server/.env`); process.exit(1); }

const { connect } = await import("../../supabase/functions/_shared/db.js");
const storage = await import("../../supabase/functions/_shared/storage.js");

const LOCAL_DB = process.env.SQLITE_FILE || path.join(RAIZ, "server", "data", "jea.db");
const TABELAS = ["usuarios", "parceiras", "parceira_taxas", "configuracoes", "leads", "lead_interacoes", "simulacoes", "documentos", "indicacoes", "cartas", "eventos", "auditoria"];
const PKS = { parceira_taxas: "parceira_id, segmento", configuracoes: "chave", cartas: "codigo, fonte" };

function arquivos(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? arquivos(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name)).replace(/\\/g, "/")]);
}

try {
  if (!fs.existsSync(LOCAL_DB)) throw new Error("Banco local não encontrado: " + LOCAL_DB);
  const local = new DatabaseSync(LOCAL_DB, { readOnly: true });
  const pg = await connect(); // cria o esquema no Supabase se ainda não existir
  console.log("Conectado ao Supabase (PostgreSQL).");
  await storage.garantirBuckets();

  // 1) Arquivos
  const raizArq = path.join(RAIZ, "server", "data", "storage");
  const mimes = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
  for (const bucket of ["documentos", "site"]) {
    const lista = arquivos(path.join(raizArq, bucket));
    for (const key of lista) await storage.put(bucket, key, fs.readFileSync(path.join(raizArq, bucket, key)), mimes[key.split(".").pop()] || "application/octet-stream");
    console.log(`Storage "${bucket}": ${lista.length} arquivo(s) enviados.`);
  }

  // 2) Tabelas
  for (const t of TABELAS) {
    const linhas = local.prepare(`SELECT * FROM ${t}`).all();
    let n = 0;
    for (const row of linhas) {
      if (t === "configuracoes") row.valor = row.valor.replace(/"\/storage\/site\/([^"]+)"/g, (_, k) => JSON.stringify(storage.publicUrl(decodeURIComponent(k))));
      const cols = Object.keys(row);
      // conteúdo/taxas editados localmente substituem os padrões; o restante só é copiado se ainda não existir
      const sobrescreve = ["configuracoes", "parceiras", "parceira_taxas"].includes(t);
      const pk = (PKS[t] || "id").split(", ");
      const acao = sobrescreve ? `DO UPDATE SET ${cols.filter(c => !pk.includes(c)).map(c => `${c} = excluded.${c}`).join(", ")}` : "DO NOTHING";
      const r = await pg.run(`INSERT INTO ${t} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")}) ON CONFLICT (${pk.join(", ")}) ${acao}`, cols.map(c => row[c]));
      n += r.changes;
    }
    console.log(`${t}: ${n} de ${linhas.length} registro(s) copiados.`);
  }
  await pg.close();
  console.log("\nMigração concluída.");
} catch (e) { console.error("Erro na migração:", e.message); process.exit(1); }
