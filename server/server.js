/* ============================================================
   J&A Capital Prime — servidor LOCAL (site + API)
   Uso:  npm start   (ou: node server/server.js)  →  http://localhost:5173
   Em produção o site fica no GitHub Pages e a API na Edge Function
   do Supabase (supabase/functions/api), que usa o mesmo núcleo.
   ============================================================ */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = fileURLToPath(new URL("..", import.meta.url));

/* .env opcional (server/.env) — precisa ser lido antes de carregar o núcleo */
const arqEnv = path.join(RAIZ, "server", ".env");
if (fs.existsSync(arqEnv)) for (const linha of fs.readFileSync(arqEnv, "utf8").split(/\r?\n/)) {
  const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !linha.trim().startsWith("#") && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const app = await import("../supabase/functions/_shared/app.js");

const PUBLIC_DIR = path.join(RAIZ, "jea-capital-prime");
const PORT = Number(process.env.PORT) || 5173;
const LIMITE_CORPO = 12 * 1024 * 1024;
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon" };

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    const partes = []; let tam = 0;
    req.on("data", c => { tam += c.length; if (tam > LIMITE_CORPO) { reject(new Error("grande")); req.destroy(); } else partes.push(c); });
    req.on("end", () => resolve(Buffer.concat(partes)));
    req.on("error", reject);
  });
}

async function estatico(res, pathname) {
  // imagens enviadas pelo painel (modo local; no Supabase são URLs públicas do Storage)
  if (pathname.startsWith("/storage/site/")) {
    const buf = await app.storage.get("site", decodeURIComponent(pathname.slice("/storage/site/".length)));
    if (!buf) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(pathname).toLowerCase()] || "application/octet-stream", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" });
    return res.end(buf);
  }
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith("/")) rel += "index.html";
  const fp = path.join(PUBLIC_DIR, path.normalize(rel));
  if (!fp.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(fp, (e, data) => {
    if (e) { res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" }); return res.end("<h1>404</h1><p><a href='/'>Voltar ao início</a></p>"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(fp).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (!url.pathname.startsWith("/api/")) return estatico(res, url.pathname).catch(() => { res.writeHead(500); res.end(); });
  let body;
  try { body = await lerCorpo(req); }
  catch (e) { res.writeHead(413, { "Content-Type": "application/json; charset=utf-8" }); return res.end(JSON.stringify({ erro: "Arquivo grande demais." })); }
  const r = await app.handle({ method: req.method, pathname: url.pathname, query: url.searchParams, headers: req.headers, ip: req.socket.remoteAddress, body });
  res.writeHead(r.status, r.headers);
  res.end(r.body);
});

try {
  const db = await app.init();
  setInterval(() => app.limparSessoes().catch(() => {}), 3600e3).unref();
  setInterval(() => app.atualizarCartasSeAtivo().catch(e => console.warn("Cartas:", e.message)), 30 * 60e3).unref();
  server.listen(PORT, () => console.log(`J&A Capital Prime em http://localhost:${PORT}  ·  banco: ${db.dialect}${db.file ? " (" + path.relative(process.cwd(), db.file) + ")" : ""}  ·  arquivos: ${app.storage.usaSupabase() ? "Supabase Storage" : "local"}`));
} catch (e) { console.error("Falha ao iniciar:", e.message); process.exit(1); }
