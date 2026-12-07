/* Armazenamento de arquivos.
   - Supabase Storage: quando SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY existem
     (na Edge Function elas são preenchidas automaticamente pelo Supabase).
   - Local (Node): server/data/storage/<bucket>/<caminho>
   Buckets: "documentos" (privado) e "site" (público: logo e imagens). */
import { Buffer } from "node:buffer";
import { env } from "./env.js";

const SB_URL = () => (env("SUPABASE_URL") || "").replace(/\/$/, "");
const SB_KEY = () => env("SUPABASE_SERVICE_ROLE_KEY") || "";
export const usaSupabase = () => !!(SB_URL() && SB_KEY());
const cab = extra => ({ Authorization: `Bearer ${SB_KEY()}`, apikey: SB_KEY(), ...extra });

const safe = p => {
  const clean = String(p).replace(/\\/g, "/").split("/").filter(x => x && x !== "." && x !== "..").join("/");
  if (!clean) throw new Error("caminho inválido");
  return clean;
};
async function caminhoLocal(bucket, key) {
  const { fileURLToPath } = await import("node:url");
  return fileURLToPath(new URL(`../../../server/data/storage/${bucket}/${key}`, import.meta.url));
}

export async function put(bucket, key, buffer, mime) {
  key = safe(key);
  if (usaSupabase()) {
    const r = await fetch(`${SB_URL()}/storage/v1/object/${bucket}/${encodeURI(key)}`, { method: "POST", headers: cab({ "Content-Type": mime, "x-upsert": "true" }), body: buffer });
    if (!r.ok) throw new Error("Falha no upload ao Supabase Storage: " + r.status + " " + (await r.text()));
    return key;
  }
  const fs = await import("node:fs"), path = await import("node:path");
  const fp = await caminhoLocal(bucket, key);
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  fs.writeFileSync(fp, buffer);
  return key;
}

export async function get(bucket, key) {
  key = safe(key);
  if (usaSupabase()) {
    const r = await fetch(`${SB_URL()}/storage/v1/object/${bucket}/${encodeURI(key)}`, { headers: cab() });
    return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  }
  const fs = await import("node:fs");
  const fp = await caminhoLocal(bucket, key);
  return fs.existsSync(fp) ? fs.readFileSync(fp) : null;
}

export async function remove(bucket, key) {
  key = safe(key);
  if (usaSupabase()) {
    await fetch(`${SB_URL()}/storage/v1/object/${bucket}`, { method: "DELETE", headers: cab({ "Content-Type": "application/json" }), body: JSON.stringify({ prefixes: [key] }) });
    return;
  }
  const fs = await import("node:fs");
  const fp = await caminhoLocal(bucket, key);
  if (fs.existsSync(fp)) fs.unlinkSync(fp);
}

// Cria os buckets no Supabase se ainda não existirem
export async function garantirBuckets() {
  if (!usaSupabase()) return;
  for (const [id, publico, mb] of [["documentos", false, 10], ["site", true, 3]]) {
    const r = await fetch(`${SB_URL()}/storage/v1/bucket`, { method: "POST", headers: cab({ "Content-Type": "application/json" }), body: JSON.stringify({ id, name: id, public: publico, file_size_limit: mb * 1024 * 1024 }) });
    if (!r.ok && r.status !== 400 && r.status !== 409) throw new Error(`Falha ao criar o bucket ${id} no Supabase: ${r.status}`);
  }
}

// URL pública de um arquivo do bucket "site"
export const publicUrl = key => usaSupabase() ? `${SB_URL()}/storage/v1/object/public/site/${encodeURI(safe(key))}` : `/storage/site/${encodeURI(safe(key))}`;
