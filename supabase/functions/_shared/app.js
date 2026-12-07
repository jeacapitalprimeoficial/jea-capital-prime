/* ============================================================
   J&A Capital Prime — núcleo da API (rotas, regras e banco)
   Usado por:
     - server/server.js            → servidor local (node server/server.js)
     - supabase/functions/api      → produção (Supabase Edge Function)
   Escrito só com recursos que existem no Node e no Deno (Supabase).
   ============================================================ */
import { Buffer } from "node:buffer";
import { env, emSupabase } from "./env.js";
import { connect } from "./db.js";
import * as storage from "./storage.js";
import "./data.js";
import "./calc.js";

const PLAY_API = env("PLAYCONTEMPLADAS_API") || "https://api.playcontempladas.com.br/v1/playcontempladas.com.br/contempladas/list";
const SERVERLESS = emSupabase;
const LIMITE_DOC_MB = () => Number(env("MAX_DOC_MB")) || 10;

/* ---------- Dados padrão (vêm do próprio site: js/data.js) ---------- */
// data.js e calc.js são cópias dos arquivos do site (scripts/sincronizar.js)
const DEFAULTS = globalThis.JEA_DEFAULTS, CARTAS_AMOSTRA = globalThis.JEA_CARTAS_AMOSTRA;
const { simular } = globalThis.JEACalc;

const uid = () => crypto.randomUUID();
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join("");
const aleatorio = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const now = () => new Date().toISOString();
const normTel = t => String(t || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
const str = (v, max = 200) => (v === undefined || v === null) ? null : String(v).trim().slice(0, max) || null;
const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || "");

let db;

/* ---------- Senhas e sessões ---------- */
const ITER = 100000;
async function derivar(senha, salt, iter) {
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: iter }, chave, 256));
}
const hashSenha = async senha => { const salt = aleatorio(16); return `pbkdf2$${ITER}$${salt}$${await derivar(senha, salt, ITER)}`; };
const confereSenha = async (senha, h) => {
  const [alg, iter, salt, hash] = String(h).split("$");
  if (alg !== "pbkdf2") return false;
  const calc = await derivar(senha, salt, Number(iter));
  let dif = calc.length ^ hash.length;
  for (let i = 0; i < calc.length; i++) dif |= calc.charCodeAt(i) ^ (hash.charCodeAt(i) || 0);
  return dif === 0;
};
const sha = async t => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
async function criaSessao(usuario) {
  await db.run("DELETE FROM sessoes WHERE expira_em < ?", [now()]); // limpeza de sessões vencidas
  const token = aleatorio(32);
  const horas = usuario.tipo === "fundador" ? 12 : 24 * 7;
  await db.run("INSERT INTO sessoes (token_hash, usuario_id, expira_em, criado_em) VALUES (?,?,?,?)", [await sha(token), usuario.id, new Date(Date.now() + horas * 3600e3).toISOString(), now()]);
  await db.run("UPDATE usuarios SET ultimo_login = ? WHERE id = ?", [now(), usuario.id]);
  return token;
}
async function usuarioDaReq(req) {
  const m = (req.headers.authorization || "").match(/^Bearer ([a-f0-9]{64})$/);
  if (!m) return null;
  const s = await db.get("SELECT u.* FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = ? AND s.expira_em > ?", [await sha(m[1]), now()]);
  return s;
}
const publicUser = u => u && ({ id: u.id, tipo: u.tipo, nome: u.nome, email: u.email, telefone: u.telefone, cpf: u.cpf, renda: u.renda, profissao: u.profissao, cidade: u.cidade });

/* ---------- Limite de requisições (anti-spam) ---------- */
const hits = new Map();
function limitado(req, chave, max, janelaMs = 60e3) {
  const ip = req.ip || "?";
  const k = chave + "|" + ip, t = Date.now();
  const arr = (hits.get(k) || []).filter(x => t - x < janelaMs);
  arr.push(t); hits.set(k, arr);
  return arr.length > max;
}
{ const t = setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (!v.some(x => n - x < 600e3)) hits.delete(k); }, 600e3); if (t && typeof t.unref === "function") t.unref(); }

/* ---------- Helpers ---------- */
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };

async function readRaw(req, limit) {
  const b = req.body || Buffer.alloc(0);
  if (b.length > limit) fail(413, `Arquivo grande demais (máximo ${Math.round(limit / 1024 / 1024)} MB).`);
  return b;
}
async function readJson(req) {
  const b = await readRaw(req, 1024 * 1024);
  if (!b.length) return {};
  try { return JSON.parse(b.toString("utf8")); } catch (e) { fail(400, "JSON inválido."); }
}
function tipoArquivo(buf) {
  if (buf.slice(0, 4).toString() === "%PDF") return "application/pdf";
  if (buf[0] === 0x89 && buf.slice(1, 4).toString() === "PNG") return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP") return "image/webp";
  return null;
}
const ext = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

async function auditar(usuario, acao, dados) {
  await db.run("INSERT INTO auditoria (id, usuario_id, acao, dados, criado_em) VALUES (?,?,?,?,?)", [uid(), usuario && usuario.id, acao, dados || null, now()]);
}

/* ---------- Seed inicial ---------- */
async function seed() {
  const p = await db.get("SELECT COUNT(*) AS n FROM parceiras");
  if (!Number(p.n)) {
    for (const [i, pa] of DEFAULTS.parceiras.entries()) {
      await db.run("INSERT INTO parceiras (id, nome, curto, segmentos, destaque, tabela_oficial, ordem) VALUES (?,?,?,?,?,?,?) ON CONFLICT (id) DO NOTHING", [pa.id, pa.nome, pa.curto, pa.segmentos, pa.destaque, !!pa.tabelaOficial, i]);
      for (const [seg, t] of Object.entries(pa.taxas))
        await db.run("INSERT INTO parceira_taxas (parceira_id, segmento, adm, fundo, seguro, prazos, credito_min, credito_max) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (parceira_id, segmento) DO NOTHING", [pa.id, seg, t.adm, t.fundo, t.seguro, t.prazos, t.min, t.max]);
    }
  }
  for (const chave of ["empresa", "home", "depoimentos", "financiamento"]) {
    const c = await db.get("SELECT chave FROM configuracoes WHERE chave = ?", [chave]);
    if (!c) await db.run("INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES (?,?,?) ON CONFLICT (chave) DO NOTHING", [chave, DEFAULTS[chave], now()]);
  }
  if (!(await db.get("SELECT chave FROM configuracoes WHERE chave = 'cartas_fonte'")))
    await db.run("INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES (?,?,?) ON CONFLICT (chave) DO NOTHING", ["cartas_fonte", { fonte: "amostra" }, now()]);
  const c = await db.get("SELECT COUNT(*) AS n FROM cartas WHERE fonte = 'amostra'");
  if (!Number(c.n)) await upsertCartas(CARTAS_AMOSTRA, "amostra");
}

/* ---------- Conteúdo do site ---------- */
async function getConfig(chave) { const r = await db.get("SELECT valor FROM configuracoes WHERE chave = ?", [chave]); return r ? r.valor : null; }
async function setConfig(chave, valor) {
  await db.run("INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES (?,?,?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em", [chave, valor, now()]);
}
async function getConteudo() {
  const [empresa, home, depoimentos, financiamento] = await Promise.all(["empresa", "home", "depoimentos", "financiamento"].map(getConfig));
  const ps = await db.all("SELECT * FROM parceiras ORDER BY ordem");
  const tx = await db.all("SELECT * FROM parceira_taxas");
  const parceiras = ps.map(p => ({
    id: p.id, nome: p.nome, curto: p.curto, segmentos: p.segmentos, destaque: p.destaque, tabelaOficial: !!p.tabela_oficial,
    taxas: Object.fromEntries(tx.filter(t => t.parceira_id === p.id).map(t => [t.segmento, { adm: t.adm, fundo: t.fundo, seguro: t.seguro, prazos: t.prazos, min: t.credito_min, max: t.credito_max }]))
  }));
  return { empresa, home, depoimentos, financiamento, parceiras, limites: { documentoMB: LIMITE_DOC_MB() } };
}

/* ---------- Cartas contempladas ---------- */
// Grava várias cartas por comando (rápido também no Supabase, onde cada ida ao banco custa rede)
async function upsertCartas(lista, fonte, quando = now()) {
  const unicas = [...new Map(lista.map(x => [String(x.codigo), x])).values()];
  for (let i = 0; i < unicas.length; i += 200) {
    const lote = unicas.slice(i, i + 200);
    await db.run(`INSERT INTO cartas (codigo, segmento, administradora, status, credito, entrada, parcela, prazo, fonte, atualizado_em) VALUES ${lote.map(() => "(?,?,?,?,?,?,?,?,?,?)").join(",")}
      ON CONFLICT (codigo, fonte) DO UPDATE SET segmento = excluded.segmento, administradora = excluded.administradora, status = excluded.status, credito = excluded.credito,
      entrada = excluded.entrada, parcela = excluded.parcela, prazo = excluded.prazo, atualizado_em = excluded.atualizado_em`,
      lote.flatMap(x => [String(x.codigo), x.segmento, x.administradora, x.status, Number(x.credito), Number(x.entrada) || 0, Number(x.parcela) || 0, Number(x.prazo) || 0, fonte, quando]));
  }
}
let atualizando = null;
async function atualizarPlayContempladas() {
  if (atualizando) return atualizando;
  atualizando = (async () => {
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch(PLAY_API, { headers: { Accept: "application/json" }, signal: ctrl.signal });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      const cotas = (j.cotas || []).filter(c => c.codigo && c.credito && c.segmento && c.administradora);
      if (!cotas.length) throw new Error("lista vazia");
      const inicio = now();
      await upsertCartas(cotas, "playcontempladas", inicio);
      // remove só o que saiu da lista (o site nunca fica sem cartas durante a atualização)
      await db.run("DELETE FROM cartas WHERE fonte = 'playcontempladas' AND atualizado_em < ?", [inicio]);
      return new Set(cotas.map(c => String(c.codigo))).size;
    } finally { clearTimeout(to); atualizando = null; }
  })();
  return atualizando;
}
async function listarCartas() {
  const { fonte } = (await getConfig("cartas_fonte")) || { fonte: "amostra" };
  if (fonte === "playcontempladas") {
    const ult = await db.get("SELECT MAX(atualizado_em) AS t, COUNT(*) AS n FROM cartas WHERE fonte = 'playcontempladas'");
    const velho = !ult.t || Date.now() - new Date(ult.t) > 30 * 60e3;
    if (!Number(ult.n)) { try { await atualizarPlayContempladas(); } catch (e) { console.warn("PlayContempladas indisponível:", e.message); } }
    else if (velho) {
      const tarefa = atualizarPlayContempladas().catch(e => console.warn("PlayContempladas:", e.message));
      // no Supabase, mantém a atualização viva depois de responder ao visitante
      if (globalThis.EdgeRuntime && typeof globalThis.EdgeRuntime.waitUntil === "function") globalThis.EdgeRuntime.waitUntil(tarefa);
    }
    const l = await db.all("SELECT codigo, segmento, administradora, status, credito, entrada, parcela, prazo, atualizado_em FROM cartas WHERE fonte = 'playcontempladas' ORDER BY credito DESC");
    if (l.length) return { fonte, cotas: l };
  }
  return { fonte: "amostra", cotas: await db.all("SELECT codigo, segmento, administradora, status, credito, entrada, parcela, prazo, atualizado_em FROM cartas WHERE fonte = 'amostra' ORDER BY credito DESC") };
}

/* ---------- Leads ---------- */
async function registrarLead(d, usuario) {
  const nome = str(d.nome, 120), email = str(d.email, 160) && String(d.email).trim().toLowerCase(), telefone = str(d.telefone, 30);
  if (!nome) fail(400, "Informe o nome.");
  if (!email && !normTel(telefone)) fail(400, "Informe telefone ou e-mail.");
  if (email && !emailOk(email)) fail(400, "E-mail inválido.");
  const origem = str(d.origem, 80) || "Site", pagina = str(d.pagina, 80), detalhe = d.detalhe && typeof d.detalhe === "object" ? d.detalhe : null;
  const utm = d.utm && typeof d.utm === "object" ? { source: str(d.utm.source, 60), medium: str(d.utm.medium, 60), campaign: str(d.utm.campaign, 100) } : null;
  const tel = normTel(telefone) || null;
  const t = now();

  let lead = null;
  if (email) lead = await db.get("SELECT * FROM leads WHERE email = ? ORDER BY criado_em LIMIT 1", [email]);
  if (!lead && tel) lead = await db.get("SELECT * FROM leads WHERE telefone_norm = ? ORDER BY criado_em LIMIT 1", [tel]);

  const extra = { cidade: str(d.cidade, 80), objetivo: str(d.objetivo, 80), administradora: str(d.administradora, 60), segmento: str(d.segmento, 20), credito: Number(d.credito) || null };
  if (lead) {
    await db.run(`UPDATE leads SET nome = ?, email = COALESCE(?, email), telefone = COALESCE(?, telefone), telefone_norm = COALESCE(?, telefone_norm),
      cidade = COALESCE(?, cidade), objetivo = COALESCE(?, objetivo), optin = ?, origem = ?, administradora = COALESCE(?, administradora),
      segmento = COALESCE(?, segmento), credito = COALESCE(?, credito), detalhe = COALESCE(?, detalhe), usuario_id = COALESCE(?, usuario_id), atualizado_em = ? WHERE id = ?`,
      [nome, email, telefone, tel, extra.cidade, extra.objetivo, !!d.optin || !!lead.optin, origem, extra.administradora, extra.segmento, extra.credito, detalhe, usuario && usuario.id, t, lead.id]);
  } else {
    lead = { id: uid() };
    await db.run(`INSERT INTO leads (id, nome, email, telefone, telefone_norm, cidade, objetivo, optin, origem, status, administradora, segmento, credito, detalhe, utm, pagina, usuario_id, criado_em, atualizado_em)
      VALUES (?,?,?,?,?,?,?,?,?,'novo',?,?,?,?,?,?,?,?,?)`,
      [lead.id, nome, email, telefone, tel, extra.cidade, extra.objetivo, !!d.optin, origem, extra.administradora, extra.segmento, extra.credito, detalhe, utm, pagina, usuario && usuario.id, t, t]);
  }
  await db.run("INSERT INTO lead_interacoes (id, lead_id, origem, detalhe, pagina, criado_em) VALUES (?,?,?,?,?,?)", [uid(), lead.id, origem, detalhe, pagina, t]);
  return lead.id;
}

function filtroLeads(q) {
  const w = [], p = [];
  if (q.q) {
    const s = "%" + String(q.q).toLowerCase() + "%", tel = normTel(q.q);
    if (tel) { w.push("(LOWER(nome) LIKE ? OR LOWER(email) LIKE ? OR telefone_norm LIKE ?)"); p.push(s, s, "%" + tel + "%"); }
    else { w.push("(LOWER(nome) LIKE ? OR LOWER(email) LIKE ?)"); p.push(s, s); }
  }
  if (q.origem) { w.push("origem = ?"); p.push(q.origem); }
  if (q.status) { w.push("status = ?"); p.push(q.status); }
  if (q.de) { w.push("criado_em >= ?"); p.push(new Date(q.de + "T00:00:00").toISOString()); }
  if (q.ate) { w.push("criado_em <= ?"); p.push(new Date(q.ate + "T23:59:59").toISOString()); }
  return { where: w.length ? "WHERE " + w.join(" AND ") : "", params: p };
}
async function listarLeads(q) {
  const { where, params } = filtroLeads(q);
  const rows = await db.all(`SELECT l.*, (SELECT COUNT(*) FROM lead_interacoes i WHERE i.lead_id = l.id) AS interacoes,
    (SELECT COUNT(*) FROM simulacoes s WHERE s.lead_id = l.id) AS simulacoes FROM leads l ${where.replace(/\b(nome|email|telefone_norm|origem|status|criado_em)\b/g, "l.$1")} ORDER BY l.atualizado_em DESC LIMIT 5000`, params);
  return rows.map(r => ({ ...r, interacoes: Number(r.interacoes), simulacoes: Number(r.simulacoes) }));
}

/* ---------- Rotas ---------- */
const routes = [];
const route = (method, pattern, handler, opts = {}) => routes.push({ method, re: new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), handler, ...opts });

// Público
route("GET", "/api/saude", async () => ({ ok: true, banco: db.dialect, storage: storage.usaSupabase() ? "supabase" : "local" }));
route("GET", "/api/conteudo", async () => getConteudo());
route("GET", "/api/cartas", async () => listarCartas());
route("POST", "/api/eventos", async ({ req, body }) => {
  if (limitado(req, "evento", 60)) return { ok: true };
  await db.run("INSERT INTO eventos (id, tipo, pagina, utm, criado_em) VALUES (?,?,?,?,?)", [uid(), str(body.tipo, 30) || "pageview", str(body.pagina, 80), body.utm && typeof body.utm === "object" ? body.utm : null, now()]);
  return { ok: true };
}, { json: true });
route("POST", "/api/leads", async ({ req, body, user }) => {
  if (limitado(req, "lead", 20)) fail(429, "Muitas tentativas. Aguarde um minuto.");
  if (body.website) return { ok: true }; // honeypot anti-robô
  return { ok: true, id: await registrarLead(body, user) };
}, { json: true });
route("POST", "/api/simulacoes", async ({ req, body, user }) => {
  if (limitado(req, "sim", 30)) fail(429, "Muitas simulações seguidas. Aguarde um minuto.");
  const lead = body.lead_id && await db.get("SELECT id, nome, email, telefone FROM leads WHERE id = ?", [String(body.lead_id)]);
  if (!lead) fail(400, "Preencha seus dados antes de simular.");
  const conteudo = await getConteudo();
  const p = conteudo.parceiras.find(x => x.id === body.parceira_id);
  const t = p && p.taxas[body.segmento];
  if (!t) fail(400, "Administradora não atende este tipo de bem.");
  const credito = Math.min(Math.max(Number(body.credito) || 0, t.min), t.max);
  const prazo = t.prazos.includes(Number(body.prazo)) ? Number(body.prazo) : t.prazos[t.prazos.length - 1];
  const r = simular(conteudo, { parceiraId: p.id, segmento: body.segmento, credito, prazo });
  const id = uid();
  await db.run(`INSERT INTO simulacoes (id, lead_id, usuario_id, parceira_id, segmento, credito, prazo, parcela, parcela_reduzida, total, economia, lance, criado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, [id, lead.id, user && user.id, p.id, body.segmento, credito, prazo, r.parcela, r.parcelaReduzida, r.totalConsorcio, r.economia, str(body.lance, 20), now()]);
  await registrarLead({ ...lead, origem: "Simulação concluída", pagina: "simulador.html", administradora: p.curto, segmento: body.segmento, credito,
    detalhe: { administradora: p.nome, segmento: body.segmento, credito, prazo, parcela: Math.round(r.parcela * 100) / 100, lance: str(body.lance, 20) } }, user);
  return { ok: true, id, credito, prazo, parcela: r.parcela };
}, { json: true });

// Contas
route("POST", "/api/cliente/registro", async ({ req, body }) => {
  if (limitado(req, "auth", 10)) fail(429, "Muitas tentativas. Aguarde um minuto.");
  const nome = str(body.nome, 120), email = String(body.email || "").trim().toLowerCase(), telefone = str(body.telefone, 30), senha = String(body.senha || "");
  if (!nome || !emailOk(email)) fail(400, "Informe nome e e-mail válidos.");
  if (senha.length < 8) fail(400, "A senha precisa ter pelo menos 8 caracteres.");
  if (await db.get("SELECT id FROM usuarios WHERE email = ?", [email])) fail(409, "Já existe uma conta com este e-mail. Faça login.");
  const u = { id: uid(), tipo: "cliente" };
  await db.run("INSERT INTO usuarios (id, tipo, nome, email, telefone, senha_hash, criado_em) VALUES (?,?,?,?,?,?,?)", [u.id, "cliente", nome, email, telefone, await hashSenha(senha), now()]);
  await db.run("UPDATE leads SET usuario_id = ? WHERE email = ? OR (telefone_norm = ? AND telefone_norm IS NOT NULL)", [u.id, email, normTel(telefone) || "-"]);
  await registrarLead({ nome, email, telefone, optin: !!body.optin, origem: "Cadastro na Área do Cliente", pagina: "cliente.html" }, u);
  return { ok: true, token: await criaSessao(u), usuario: publicUser(await db.get("SELECT * FROM usuarios WHERE id = ?", [u.id])) };
}, { json: true });
route("POST", "/api/login", async ({ req, body }) => {
  if (limitado(req, "auth", 10)) fail(429, "Muitas tentativas. Aguarde um minuto.");
  const u = await db.get("SELECT * FROM usuarios WHERE email = ?", [String(body.email || "").trim().toLowerCase()]);
  if (!u || !(await confereSenha(String(body.senha || ""), u.senha_hash)) || (body.tipo && u.tipo !== body.tipo)) fail(401, "E-mail ou senha incorretos.");
  return { ok: true, token: await criaSessao(u), usuario: publicUser(u) };
}, { json: true });
route("POST", "/api/logout", async ({ req }) => {
  const m = (req.headers.authorization || "").match(/^Bearer ([a-f0-9]{64})$/);
  if (m) await db.run("DELETE FROM sessoes WHERE token_hash = ?", [await sha(m[1])]);
  return { ok: true };
});
route("GET", "/api/me", async ({ user }) => ({ usuario: publicUser(user) }), { auth: true });

// Área do cliente
const DOC_TIPOS = ["rg", "cpf", "residencia", "renda", "ir", "civil"];
route("PUT", "/api/cliente/dados", async ({ user, body }) => {
  await db.run("UPDATE usuarios SET nome = COALESCE(?, nome), telefone = COALESCE(?, telefone), cpf = ?, renda = ?, profissao = ?, cidade = ? WHERE id = ?",
    [str(body.nome, 120), str(body.telefone, 30), str(body.cpf, 20), str(body.renda, 30), str(body.profissao, 80), str(body.cidade, 80), user.id]);
  return { ok: true, usuario: publicUser(await db.get("SELECT * FROM usuarios WHERE id = ?", [user.id])) };
}, { auth: "cliente", json: true });
route("GET", "/api/cliente/documentos", async ({ user }) => ({ documentos: await db.all("SELECT id, tipo, nome_arquivo, mime, tamanho, status, observacao, criado_em, atualizado_em FROM documentos WHERE usuario_id = ?", [user.id]) }), { auth: "cliente" });
route("POST", "/api/cliente/documentos", async ({ req, user, query }) => {
  if (limitado(req, "upload", 20)) fail(429, "Muitos envios seguidos. Aguarde um minuto.");
  const tipo = query.get("tipo");
  if (!DOC_TIPOS.includes(tipo)) fail(400, "Tipo de documento inválido.");
  const buf = await readRaw(req, LIMITE_DOC_MB() * 1024 * 1024);
  const mime = tipoArquivo(buf);
  if (!mime) fail(415, "Envie PDF, JPG ou PNG.");
  const nome = str(decodeURIComponent(req.headers["x-filename"] || "documento"), 150);
  const antigo = await db.get("SELECT * FROM documentos WHERE usuario_id = ? AND tipo = ?", [user.id, tipo]);
  const caminho = `${user.id}/${tipo}-${Date.now()}.${ext[mime]}`;
  await storage.put("documentos", caminho, buf, mime);
  const t = now();
  if (antigo) {
    await db.run("UPDATE documentos SET nome_arquivo = ?, mime = ?, tamanho = ?, caminho = ?, status = 'em análise', observacao = NULL, atualizado_em = ? WHERE id = ?", [nome, mime, buf.length, caminho, t, antigo.id]);
    await storage.remove("documentos", antigo.caminho).catch(() => {});
  } else {
    await db.run("INSERT INTO documentos (id, usuario_id, tipo, nome_arquivo, mime, tamanho, caminho, status, criado_em, atualizado_em) VALUES (?,?,?,?,?,?,?,'em análise',?,?)", [uid(), user.id, tipo, nome, mime, buf.length, caminho, t, t]);
  }
  return { ok: true };
}, { auth: "cliente" });
route("GET", "/api/cliente/documentos/:id/arquivo", async ({ user, params }) => {
  const d = await db.get("SELECT * FROM documentos WHERE id = ? AND usuario_id = ?", [params.id, user.id]);
  if (!d) fail(404, "Documento não encontrado.");
  return { __file: await storage.get("documentos", d.caminho), mime: d.mime, nome: d.nome_arquivo };
}, { auth: "cliente" });
route("GET", "/api/cliente/simulacoes", async ({ user }) => ({
  simulacoes: await db.all(`SELECT s.*, p.nome AS administradora FROM simulacoes s LEFT JOIN parceiras p ON p.id = s.parceira_id
    WHERE s.usuario_id = ? OR s.lead_id IN (SELECT id FROM leads WHERE usuario_id = ? OR email = ?) ORDER BY s.criado_em DESC LIMIT 50`, [user.id, user.id, user.email])
}), { auth: "cliente" });
route("GET", "/api/cliente/indicacoes", async ({ user }) => ({ indicacoes: await db.all("SELECT nome, telefone, interesse, criado_em FROM indicacoes WHERE usuario_id = ? ORDER BY criado_em DESC", [user.id]) }), { auth: "cliente" });
route("POST", "/api/cliente/indicacoes", async ({ req, user, body }) => {
  if (limitado(req, "ind", 10)) fail(429, "Muitas indicações seguidas. Aguarde um minuto.");
  const nome = str(body.nome, 120), telefone = str(body.telefone, 30);
  if (!nome || !normTel(telefone)) fail(400, "Informe nome e WhatsApp do indicado.");
  const lead_id = await registrarLead({ nome, telefone, origem: "Indicação de cliente", pagina: "cliente.html", detalhe: { indicadoPor: user.nome, indicadoPorEmail: user.email, interesse: str(body.interesse, 40) } }, null);
  await db.run("INSERT INTO indicacoes (id, usuario_id, nome, telefone, interesse, lead_id, criado_em) VALUES (?,?,?,?,?,?,?)", [uid(), user.id, nome, telefone, str(body.interesse, 40), lead_id, now()]);
  return { ok: true };
}, { auth: "cliente", json: true });

// Fundador
const ehLocal = req => !SERVERLESS() && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.ip);
route("GET", "/api/admin/status", async () => ({ precisaConfigurar: !(await db.get("SELECT id FROM usuarios WHERE tipo = 'fundador' LIMIT 1")), exigeCodigo: !!env("FOUNDER_SETUP_CODE") }));
route("POST", "/api/admin/configurar", async ({ req, body }) => {
  if (limitado(req, "auth", 10)) fail(429, "Muitas tentativas. Aguarde um minuto.");
  if (await db.get("SELECT id FROM usuarios WHERE tipo = 'fundador' LIMIT 1")) fail(403, "A conta de fundador já foi criada.");
  if (env("FOUNDER_SETUP_CODE") ? body.codigo !== env("FOUNDER_SETUP_CODE") : !ehLocal(req)) fail(403, "Código de configuração inválido.");
  const nome = str(body.nome, 120), email = String(body.email || "").trim().toLowerCase(), senha = String(body.senha || "");
  if (!nome || !emailOk(email)) fail(400, "Informe nome e e-mail válidos.");
  if (senha.length < 10) fail(400, "A senha do fundador precisa ter pelo menos 10 caracteres.");
  if (await db.get("SELECT id FROM usuarios WHERE email = ?", [email])) fail(409, "E-mail já usado por outra conta.");
  const u = { id: uid(), tipo: "fundador" };
  await db.run("INSERT INTO usuarios (id, tipo, nome, email, telefone, senha_hash, criado_em) VALUES (?,?,?,?,?,?,?)", [u.id, "fundador", nome, email, null, await hashSenha(senha), now()]);
  await auditar(u, "conta_fundador_criada", { email });
  return { ok: true, token: await criaSessao(u), usuario: publicUser({ ...u, nome, email }) };
}, { json: true });

route("GET", "/api/admin/resumo", async () => {
  const L = await db.all("SELECT id, origem, status, administradora, criado_em FROM leads");
  const I = await db.all("SELECT lead_id, origem FROM lead_interacoes");
  const sims = await db.get("SELECT COUNT(*) AS n, COUNT(DISTINCT lead_id) AS leads FROM simulacoes");
  const desde7 = new Date(Date.now() - 7 * 864e5).toISOString();
  const ev = await db.all("SELECT criado_em FROM eventos WHERE tipo = 'pageview' AND criado_em >= ?", [desde7]);
  const docs = await db.get("SELECT COUNT(*) AS n, SUM(CASE WHEN status = 'em análise' THEN 1 ELSE 0 END) AS pend FROM documentos");
  const conta = (arr, f) => arr.reduce((o, x) => { const k = f(x); if (k) o[k] = (o[k] || 0) + 1; return o; }, {});
  const dias = [...Array(7)].map((_, i) => { const d = new Date(Date.now() - (6 - i) * 864e5); return { dia: d.toLocaleDateString("sv"), leads: 0, visitas: 0 }; });
  const diaLocal = iso => new Date(iso).toLocaleDateString("sv");
  L.forEach(l => { const x = dias.find(d => d.dia === diaLocal(l.criado_em)); if (x) x.leads++; });
  ev.forEach(e => { const x = dias.find(d => d.dia === diaLocal(e.criado_em)); if (x) x.visitas++; });
  const leads7 = L.filter(l => l.criado_em >= desde7).length;
  return {
    totalLeads: L.length, leads7, visitas7: ev.length,
    conversao7: ev.length ? leads7 / ev.length : null,
    simulacoes: Number(sims.n), leadsComSimulacao: Number(sims.leads),
    interesseCartas: new Set(I.filter(i => /Carta/.test(i.origem)).map(i => i.lead_id)).size,
    documentos: Number(docs.n || 0), documentosPendentes: Number(docs.pend || 0),
    porOrigem: conta(I, i => i.origem), porAdministradora: conta(L, l => l.administradora), porStatus: conta(L, l => l.status), dias
  };
}, { auth: "fundador" });
route("GET", "/api/admin/leads", async ({ query }) => ({ leads: await listarLeads(Object.fromEntries(query)), origens: (await db.all("SELECT DISTINCT origem FROM lead_interacoes ORDER BY origem")).map(r => r.origem) }), { auth: "fundador" });
route("GET", "/api/admin/leads.csv", async ({ query }) => {
  const L = await listarLeads(Object.fromEntries(query));
  const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const interesse = l => { const d = l.detalhe || {}; return d.carta ? `Carta #${d.carta} ${d.credito || ""}` : d.credito ? `${d.administradora || ""} ${d.credito} ${d.prazo ? d.prazo + "m" : ""}` : d.indicadoPor ? `Indicado por ${d.indicadoPor}` : ""; };
  const linhas = [["Criado em", "Atualizado em", "Nome", "Telefone", "E-mail", "Cidade", "Objetivo", "Última origem", "Interesse", "Administradora", "Crédito", "Status", "Aceita WhatsApp", "UTM source", "UTM campaign", "Interações", "Simulações", "Observações"]]
    .concat(L.map(l => [new Date(l.criado_em).toLocaleString("pt-BR"), new Date(l.atualizado_em).toLocaleString("pt-BR"), l.nome, l.telefone, l.email, l.cidade, l.objetivo, l.origem, interesse(l), l.administradora, l.credito, l.status, l.optin ? "sim" : "não", l.utm && l.utm.source, l.utm && l.utm.campaign, l.interacoes, l.simulacoes, l.observacoes]));
  return { __file: Buffer.from("﻿" + linhas.map(r => r.map(esc).join(";")).join("\r\n"), "utf8"), mime: "text/csv; charset=utf-8", nome: `leads-jea-${new Date().toISOString().slice(0, 10)}.csv`, download: true };
}, { auth: "fundador" });
route("GET", "/api/admin/leads/:id", async ({ params }) => {
  const lead = await db.get("SELECT * FROM leads WHERE id = ?", [params.id]);
  if (!lead) fail(404, "Lead não encontrado.");
  return { lead, interacoes: await db.all("SELECT * FROM lead_interacoes WHERE lead_id = ? ORDER BY criado_em DESC", [params.id]), simulacoes: await db.all("SELECT * FROM simulacoes WHERE lead_id = ? ORDER BY criado_em DESC", [params.id]) };
}, { auth: "fundador" });
route("PATCH", "/api/admin/leads/:id", async ({ params, body, user }) => {
  const st = ["novo", "em contato", "proposta", "fechado", "perdido"];
  if (body.status && !st.includes(body.status)) fail(400, "Status inválido.");
  await db.run("UPDATE leads SET status = COALESCE(?, status), observacoes = COALESCE(?, observacoes) WHERE id = ?", [body.status || null, body.observacoes !== undefined ? str(body.observacoes, 2000) : null, params.id]);
  await auditar(user, "lead_atualizado", { id: params.id, status: body.status });
  return { ok: true };
}, { auth: "fundador", json: true });
route("DELETE", "/api/admin/leads/:id", async ({ params, user }) => {
  await db.run("DELETE FROM lead_interacoes WHERE lead_id = ?", [params.id]);
  await db.run("UPDATE simulacoes SET lead_id = NULL WHERE lead_id = ?", [params.id]);
  await db.run("DELETE FROM leads WHERE id = ?", [params.id]);
  await auditar(user, "lead_excluido", { id: params.id });
  return { ok: true };
}, { auth: "fundador" });

route("GET", "/api/admin/documentos", async () => ({
  documentos: await db.all(`SELECT d.id, d.tipo, d.nome_arquivo, d.mime, d.tamanho, d.status, d.observacao, d.criado_em, d.atualizado_em, u.nome AS cliente, u.email, u.telefone
    FROM documentos d JOIN usuarios u ON u.id = d.usuario_id ORDER BY d.atualizado_em DESC`)
}), { auth: "fundador" });
route("GET", "/api/admin/documentos/:id/arquivo", async ({ params, user }) => {
  const d = await db.get("SELECT * FROM documentos WHERE id = ?", [params.id]);
  if (!d) fail(404, "Documento não encontrado.");
  await auditar(user, "documento_aberto", { id: d.id });
  return { __file: await storage.get("documentos", d.caminho), mime: d.mime, nome: d.nome_arquivo };
}, { auth: "fundador" });
route("PATCH", "/api/admin/documentos/:id", async ({ params, body, user }) => {
  const st = ["em análise", "aprovado", "reenviar"];
  if (!st.includes(body.status)) fail(400, "Status inválido.");
  await db.run("UPDATE documentos SET status = ?, observacao = ?, atualizado_em = ? WHERE id = ?", [body.status, str(body.observacao, 500), now(), params.id]);
  await auditar(user, "documento_status", { id: params.id, status: body.status });
  return { ok: true };
}, { auth: "fundador", json: true });

route("PUT", "/api/admin/conteudo", async ({ body, user }) => {
  for (const chave of ["empresa", "home", "depoimentos"]) if (body[chave] && typeof body[chave] === "object") await setConfig(chave, body[chave]);
  await auditar(user, "conteudo_editado", { chaves: Object.keys(body) });
  return { ok: true, conteudo: await getConteudo() };
}, { auth: "fundador", json: true });
route("PUT", "/api/admin/taxas", async ({ body, user }) => {
  for (const p of body.parceiras || []) {
    await db.run("UPDATE parceiras SET tabela_oficial = ? WHERE id = ?", [!!p.tabelaOficial, p.id]);
    for (const [seg, t] of Object.entries(p.taxas || {})) {
      const prazos = (t.prazos || []).map(Number).filter(n => n > 0 && n <= 400);
      if (!prazos.length || !(t.max > t.min)) fail(400, `Revise os valores de ${p.id} (${seg}).`);
      await db.run("UPDATE parceira_taxas SET adm = ?, fundo = ?, seguro = ?, prazos = ?, credito_min = ?, credito_max = ? WHERE parceira_id = ? AND segmento = ?",
        [Number(t.adm), Number(t.fundo), Number(t.seguro), prazos, Number(t.min), Number(t.max), p.id, seg]);
    }
  }
  if (body.financiamento) await setConfig("financiamento", body.financiamento);
  await auditar(user, "taxas_editadas", body);
  return { ok: true, conteudo: await getConteudo() };
}, { auth: "fundador", json: true });
route("POST", "/api/admin/imagem", async ({ req, user }) => {
  const buf = await readRaw(req, 3 * 1024 * 1024);
  const mime = tipoArquivo(buf);
  if (!mime || mime === "application/pdf") fail(415, "Envie uma imagem JPG, PNG ou WEBP.");
  const key = `imagens/${Date.now()}-${aleatorio(4)}.${ext[mime]}`;
  await storage.put("site", key, buf, mime);
  await auditar(user, "imagem_enviada", { key });
  return { ok: true, url: storage.publicUrl(key) };
}, { auth: "fundador" });
route("GET", "/api/admin/cartas-fonte", async () => {
  const f = (await getConfig("cartas_fonte")) || { fonte: "amostra" };
  const n = await db.all("SELECT fonte, COUNT(*) AS n, MAX(atualizado_em) AS t FROM cartas GROUP BY fonte");
  return { ...f, contagem: n.map(x => ({ ...x, n: Number(x.n) })) };
}, { auth: "fundador" });
route("PUT", "/api/admin/cartas-fonte", async ({ body, user }) => {
  if (!["amostra", "playcontempladas"].includes(body.fonte)) fail(400, "Fonte inválida.");
  await setConfig("cartas_fonte", { fonte: body.fonte });
  await auditar(user, "cartas_fonte", body);
  let importadas = null, erro = null;
  if (body.fonte === "playcontempladas") { try { importadas = await atualizarPlayContempladas(); } catch (e) { erro = e.message; } }
  return { ok: true, importadas, erro };
}, { auth: "fundador", json: true });
route("GET", "/api/admin/auditoria", async () => ({ registros: await db.all("SELECT a.acao, a.dados, a.criado_em, u.nome FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id ORDER BY a.criado_em DESC LIMIT 200") }), { auth: "fundador" });

/* ---------- Ponto de entrada da API ----------
   req = { method, pathname, query (URLSearchParams), headers (minúsculas), ip, body (Buffer) }
   Retorna { status, headers, body } — usado pelo servidor local e pela Edge Function do Supabase. */
const SEC_HEADERS = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "X-Frame-Options": "SAMEORIGIN", "Cache-Control": "no-store" };

// O site (GitHub Pages / domínio próprio) chama a API em outro endereço → precisa de CORS.
// ALLOWED_ORIGINS = lista separada por vírgula (ex.: https://jeacapitalprime.com.br,https://usuario.github.io).
// Sem a variável, qualquer origem é aceita (seguro aqui: o login usa token no cabeçalho, não cookie).
function cors(origin) {
  const lista = (env("ALLOWED_ORIGINS") || "").split(",").map(s => s.trim().replace(/\/$/, "")).filter(Boolean);
  const permitido = !lista.length ? "*" : (lista.includes(origin) ? origin : lista[0]);
  return {
    "Access-Control-Allow-Origin": permitido,
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type, x-filename, apikey, x-client-info",
    "Access-Control-Expose-Headers": "content-disposition",
    "Access-Control-Max-Age": "86400",
    ...(lista.length ? { Vary: "Origin" } : {})
  };
}
// Na Edge Function o caminho chega como /api/... (ou /functions/v1/api/...): normaliza para /api/...
const normalizaCaminho = p => { const i = p.indexOf("/api/"); return i >= 0 ? p.slice(i) : (p.endsWith("/api") ? "/api/" : p); };
let iniciando = null;
function init() {
  if (!iniciando) iniciando = (async () => {
    db = await connect();
    await seed();
    await storage.garantirBuckets();
    return db;
  })().catch(e => { iniciando = null; throw e; });
  return iniciando;
}
async function handle(req) {
  const c = cors(req.headers.origin);
  if (req.method === "OPTIONS") return { status: 204, headers: c, body: null };
  const r = await processa({ ...req, pathname: normalizaCaminho(req.pathname) });
  r.headers = { ...r.headers, ...c };
  return r;
}
async function processa(req) {
  try {
    await init();
    const r = routes.find(x => x.method === req.method && x.re.test(req.pathname));
    if (!r) fail(404, "Rota não encontrada.");
    const user = await usuarioDaReq(req);
    if (r.auth) {
      if (!user) fail(401, "Faça login para continuar.");
      if (typeof r.auth === "string" && user.tipo !== r.auth) fail(403, "Acesso não permitido para esta conta.");
    }
    const body = r.json ? await readJson(req) : {};
    const out = await r.handler({ req, user, body, query: req.query, params: req.pathname.match(r.re).groups || {} });
    if (out && out.__file !== undefined) {
      if (!out.__file) fail(404, "Arquivo não encontrado.");
      return { status: 200, headers: { ...SEC_HEADERS, "Content-Type": out.mime, "Content-Disposition": `${out.download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(out.nome)}` }, body: out.__file };
    }
    return { status: 200, headers: { ...SEC_HEADERS, "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify(out) };
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    return { status: e.status || 500, headers: { ...SEC_HEADERS, "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify({ erro: e instanceof HttpError ? e.message : "Erro interno. Tente novamente." }) };
  }
}

// Atualização periódica das cartas (servidor local; no Supabase acontece ao abrir a vitrine)
async function atualizarCartasSeAtivo() {
  await init();
  const { fonte } = (await getConfig("cartas_fonte")) || {};
  return fonte === "playcontempladas" ? atualizarPlayContempladas() : 0;
}
async function limparSessoes() { await init(); await db.run("DELETE FROM sessoes WHERE expira_em < ?", [now()]); }

export { handle, init, atualizarCartasSeAtivo, limparSessoes, storage };
