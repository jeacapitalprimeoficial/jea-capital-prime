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
import { criarCartas } from "./cartas.js";
import "./data.js";
import "./calc.js";

const SERVERLESS = emSupabase;
const LIMITE_DOC_MB = () => Number(env("MAX_DOC_MB")) || 10;

/* ---------- Dados padrão (vêm do próprio site: js/data.js) ---------- */
// data.js e calc.js são cópias dos arquivos do site (scripts/sincronizar.js)
const DEFAULTS = globalThis.JEA_DEFAULTS, CARTAS_AMOSTRA = globalThis.JEA_CARTAS_AMOSTRA;
const { simular, faixas } = globalThis.JEACalc;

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
const SENHA_FALSA = `pbkdf2${ITER}$00000000000000000000000000000000${"0".repeat(64)}`; // usada quando o e-mail não existe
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

/* Limite guardado no banco: vale para todas as cópias da API no Supabase (o Map acima é só por cópia).
   Conta tentativas por chave numa janela; devolve true quando passou do máximo. Se o banco falhar, não bloqueia. */
async function excedeu(chave, max, janelaMs) {
  const agora = now(), corte = new Date(Date.now() - janelaMs).toISOString();
  try {
    if (Math.random() < 0.02) await db.run("DELETE FROM limites WHERE inicio < ?", [new Date(Date.now() - 864e5).toISOString()]);
    const r = await db.get(`INSERT INTO limites (chave, inicio, n) VALUES (?, ?, 1) ON CONFLICT (chave) DO UPDATE
      SET n = CASE WHEN limites.inicio < ? THEN 1 ELSE limites.n + 1 END, inicio = CASE WHEN limites.inicio < ? THEN ? ELSE limites.inicio END RETURNING n`, [chave, agora, corte, corte, agora]);
    return Number(r && r.n) > max;
  } catch (e) { console.error("limite:", e.message); return false; }
}
const MIN15 = 15 * 60e3, HORA = 60 * 60e3;
const bloqueia = async (...testes) => { for (const [k, max, j] of testes) if (await excedeu(k, max, j)) fail(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo."); };
// comparação em tempo constante (não revela, pelo tempo de resposta, quantos caracteres do código acertaram)
async function iguais(a, b) {
  const x = await sha("cmp|" + String(a)), y = await sha("cmp|" + String(b));
  let d = 0; for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
const codigoOk = async (req, codigo) => env("FOUNDER_SETUP_CODE") ? await iguais(codigo || "", env("FOUNDER_SETUP_CODE")) : ehLocal(req);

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
  // Tabelas oficiais das administradoras (data.js). Cada tabela tem "tabelaVersao": quando ela muda,
  // o banco recebe a tabela nova (com prazos) — inclusive bancos já existentes. Edições feitas no painel
  // ficam valendo até a próxima versão publicada para aquela administradora/tipo de bem.
  const aplicadas = (await getConfig("tabelas_versao")) || {};
  let mudou = false;
  for (const pa of DEFAULTS.parceiras) for (const [seg, tx] of Object.entries(pa.taxas)) {
    if (!Array.isArray(tx.tabela) || !tx.tabela.length || !tx.tabelaVersao) continue;
    const chave = `${pa.id}.${seg}`;
    if (aplicadas[chave] === tx.tabelaVersao) continue;
    await db.run("UPDATE parceira_taxas SET tabela = ?, prazos = ?, credito_min = ?, credito_max = ? WHERE parceira_id = ? AND segmento = ?",
      [tx.tabela, tx.prazos, tx.min, tx.max, pa.id, seg]);
    aplicadas[chave] = tx.tabelaVersao; mudou = true;
  }
  for (const pa of DEFAULTS.parceiras) if (pa.tabelaOficial) await db.run("UPDATE parceiras SET tabela_oficial = ? WHERE id = ? AND tabela_oficial = ?", [true, pa.id, false]);
  if (mudou) await setConfig("tabelas_versao", aplicadas);
  for (const chave of ["empresa", "home", "financiamento"]) {
    const c = await db.get("SELECT chave FROM configuracoes WHERE chave = ?", [chave]);
    if (!c) await db.run("INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES (?,?,?) ON CONFLICT (chave) DO NOTHING", [chave, DEFAULTS[chave], now()]);
  }
  // depoimentos agora ficam na tabela "depoimentos" (só reais, aprovados pelo fundador)
  await db.run("DELETE FROM configuracoes WHERE chave IN ('depoimentos', 'cartas_fonte')");
  await cartas.semearAmostra();
}

/* ---------- Conteúdo do site ---------- */
async function getConfig(chave) { const r = await db.get("SELECT valor FROM configuracoes WHERE chave = ?", [chave]); return r ? r.valor : null; }
async function setConfig(chave, valor) {
  await db.run("INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES (?,?,?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em", [chave, valor, now()]);
}
async function getConteudo() {
  const [empresa, home, financiamento, vitrine] = await Promise.all(["empresa", "home", "financiamento", "vitrine"].map(getConfig));
  const depoimentos = await depoimentosAprovados();
  const ps = await db.all("SELECT * FROM parceiras ORDER BY ordem");
  const tx = await db.all("SELECT * FROM parceira_taxas");
  const parceiras = ps.map(p => ({
    id: p.id, nome: p.nome, curto: p.curto, segmentos: p.segmentos, destaque: p.destaque, tabelaOficial: !!p.tabela_oficial,
    taxas: Object.fromEntries(tx.filter(t => t.parceira_id === p.id).map(t => [t.segmento, { adm: t.adm, fundo: t.fundo, seguro: t.seguro, prazos: t.prazos, min: t.credito_min, max: t.credito_max, tabela: Array.isArray(t.tabela) ? t.tabela : [] }]))
  }));
  return { empresa, home, depoimentos, financiamento, parceiras, vitrine: { entradaSoComCadastro: !!(vitrine && vitrine.entradaSoComCadastro) }, limites: { documentoMB: LIMITE_DOC_MB() } };
}

/* ---------- Cartas contempladas (ver cartas.js) ---------- */
const cartas = criarCartas({ db: () => db, getConfig: (k) => getConfig(k), setConfig: (k, v) => setConfig(k, v), now, CARTAS_AMOSTRA });

/* ---------- Depoimentos (somente reais) ---------- */
async function depoimentosAprovados() {
  return (await db.all("SELECT id, nome, texto, detalhe, nota, foto_url, criado_em FROM depoimentos WHERE status = 'aprovado' ORDER BY criado_em DESC LIMIT 12"));
}

/* ---------- Leads ---------- */
async function registrarLead(dados, usuario) {
  let d = dados;
  const nome = str(d.nome, 120), email = str(d.email, 160) && String(d.email).trim().toLowerCase(), telefone = str(d.telefone, 30);
  if (!nome) fail(400, "Informe o nome.");
  if (!email && !normTel(telefone)) fail(400, "Informe telefone ou e-mail.");
  if (email && !emailOk(email)) fail(400, "E-mail inválido.");
  const origem = str(d.origem, 80) || "Site", pagina = str(d.pagina, 80);
  const detalhe = d.detalhe && typeof d.detalhe === "object" ? await cartas.enriquecerDetalhe({ ...d.detalhe }) : null;
  if (detalhe && detalhe.credito && !d.credito) d = { ...d, credito: detalhe.credito, administradora: d.administradora || detalhe.administradora };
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
      segmento = COALESCE(?, segmento), credito = COALESCE(?, credito), detalhe = COALESCE(?, detalhe), usuario_id = COALESCE(usuario_id, ?), atualizado_em = ? WHERE id = ?`,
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
route("GET", "/api/cartas", async ({ query }) => {
  const lead = query.get("lead");
  const leadValido = !!(lead && /^[0-9a-f-]{36}$/i.test(lead) && await db.get("SELECT id FROM leads WHERE id = ?", [lead]));
  return cartas.listarPublico({ leadValido });
});
route("GET", "/api/depoimentos", async () => ({ depoimentos: await depoimentosAprovados() }));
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
  const usaTabela = faixas(conteudo, p.id, body.segmento).length > 0;
  const credito = usaTabela ? Number(body.credito) || 0 : Math.min(Math.max(Number(body.credito) || 0, t.min), t.max);
  const prazoPedido = t.prazos.includes(Number(body.prazo)) ? Number(body.prazo) : t.prazos[t.prazos.length - 1];
  const r = simular(conteudo, { parceiraId: p.id, segmento: body.segmento, credito, prazo: prazoPedido });
  if (!r) fail(400, usaTabela ? "Escolha uma das faixas de crédito da tabela da administradora." : "Não foi possível simular com esses valores.");
  const prazo = r.prazo || 0; // 0 = prazo não informado pela tabela da administradora
  const id = uid();
  await db.run(`INSERT INTO simulacoes (id, lead_id, usuario_id, parceira_id, segmento, credito, prazo, parcela, parcela_reduzida, total, economia, lance, criado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, [id, lead.id, user && user.id, p.id, body.segmento, credito, prazo, r.parcela, r.parcelaReduzida, r.totalConsorcio, r.economia, str(body.lance, 20), now()]);
  await registrarLead({ ...lead, origem: "Simulação concluída", pagina: "simulador.html", administradora: p.curto, segmento: body.segmento, credito,
    detalhe: { administradora: p.nome, segmento: body.segmento, credito, prazo: prazo || null, tabela: usaTabela, meia_parcela: !!r.meia, parcela: Math.round(r.parcela * 100) / 100, lance: str(body.lance, 20) } }, user);
  return { ok: true, id, credito, prazo: prazo || null, parcela: r.parcela, meia: !!r.meia, modo: r.modo };
}, { json: true });

// Contas
route("POST", "/api/cliente/registro", async ({ req, body }) => {
  if (limitado(req, "auth", 10)) fail(429, "Muitas tentativas. Aguarde um minuto.");
  await bloqueia(["registro-ip|" + req.ip, 10, HORA]);
  const nome = str(body.nome, 120), email = String(body.email || "").trim().toLowerCase(), telefone = str(body.telefone, 30), senha = String(body.senha || "");
  if (!nome || !emailOk(email)) fail(400, "Informe nome e e-mail válidos.");
  if (senha.length < 8) fail(400, "A senha precisa ter pelo menos 8 caracteres.");
  if (await db.get("SELECT id FROM usuarios WHERE email = ?", [email])) fail(409, "Já existe uma conta com este e-mail. Faça login.");
  const u = { id: uid(), tipo: "cliente" };
  await db.run("INSERT INTO usuarios (id, tipo, nome, email, telefone, senha_hash, criado_em) VALUES (?,?,?,?,?,?,?)", [u.id, "cliente", nome, email, telefone, await hashSenha(senha), now()]);
  await registrarLead({ nome, email, telefone, optin: !!body.optin, origem: "Cadastro na Área do Cliente", pagina: "cliente.html" }, u);
  return { ok: true, token: await criaSessao(u), usuario: publicUser(await db.get("SELECT * FROM usuarios WHERE id = ?", [u.id])) };
}, { json: true });
route("POST", "/api/login", async ({ req, body }) => {
  if (limitado(req, "auth", 10)) fail(429, "Muitas tentativas. Aguarde um minuto.");
  const email = String(body.email || "").trim().toLowerCase();
  // por endereço (IP) e por conta: trocar de IP não ajuda a adivinhar a senha de uma conta
  await bloqueia(["login-ip|" + req.ip, 20, MIN15], ["login-conta|" + await sha(email), 10, MIN15]);
  const u = await db.get("SELECT * FROM usuarios WHERE email = ?", [email]);
  const senhaOk = await confereSenha(String(body.senha || ""), u ? u.senha_hash : SENHA_FALSA); // mesmo tempo com ou sem conta
  if (!u || !senhaOk || (body.tipo && u.tipo !== body.tipo)) fail(401, "E-mail ou senha incorretos.");
  return { ok: true, token: await criaSessao(u), usuario: publicUser(u) };
}, { json: true });
route("POST", "/api/logout", async ({ req }) => {
  const m = (req.headers.authorization || "").match(/^Bearer ([a-f0-9]{64})$/);
  if (m) await db.run("DELETE FROM sessoes WHERE token_hash = ?", [await sha(m[1])]);
  return { ok: true };
});
route("GET", "/api/me", async ({ user }) => ({ usuario: publicUser(user) }), { auth: true });
// Minha conta: trocar nome, e-mail e senha (exige a senha atual). Trocar a senha encerra as outras sessões.
route("PUT", "/api/conta", async ({ req, user, body }) => {
  if (limitado(req, "auth", 10)) fail(429, "Muitas tentativas. Aguarde um minuto.");
  await bloqueia(["conta|" + user.id, 10, MIN15]);
  const u = await db.get("SELECT * FROM usuarios WHERE id = ?", [user.id]);
  if (!(await confereSenha(String(body.senhaAtual || ""), u.senha_hash))) fail(403, "Senha atual incorreta.");
  const nome = str(body.nome, 120) || u.nome;
  const email = body.email ? String(body.email).trim().toLowerCase() : u.email;
  if (!emailOk(email)) fail(400, "Informe um e-mail válido.");
  if (email !== u.email && await db.get("SELECT id FROM usuarios WHERE email = ? AND id <> ?", [email, u.id])) fail(409, "E-mail já usado por outra conta.");
  const nova = String(body.novaSenha || "");
  const minimo = u.tipo === "fundador" ? 10 : 8;
  if (nova && nova.length < minimo) fail(400, `A nova senha precisa ter pelo menos ${minimo} caracteres.`);
  await db.run("UPDATE usuarios SET nome = ?, email = ?, senha_hash = ? WHERE id = ?", [nome, email, nova ? await hashSenha(nova) : u.senha_hash, u.id]);
  if (nova) {
    const m = (req.headers.authorization || "").match(/^Bearer ([a-f0-9]{64})$/);
    await db.run("DELETE FROM sessoes WHERE usuario_id = ? AND token_hash <> ?", [u.id, m ? await sha(m[1]) : "-"]);
  }
  if (u.tipo === "fundador") await auditar(u, "conta_alterada", { email, senhaTrocada: !!nova });
  return { ok: true, usuario: publicUser(await db.get("SELECT * FROM usuarios WHERE id = ?", [u.id])) };
}, { auth: true, json: true });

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
    WHERE s.usuario_id = ? ORDER BY s.criado_em DESC LIMIT 50`, [user.id]) // só as feitas logado: o e-mail do cadastro não é confirmado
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
  await bloqueia(["codigo-ip|" + req.ip, 5, MIN15], ["codigo-total", 30, HORA]);
  if (!(await codigoOk(req, body.codigo))) fail(403, "Código de configuração inválido.");
  const nome = str(body.nome, 120), email = String(body.email || "").trim().toLowerCase(), senha = String(body.senha || "");
  if (!nome || !emailOk(email)) fail(400, "Informe nome e e-mail válidos.");
  if (senha.length < 10) fail(400, "A senha do fundador precisa ter pelo menos 10 caracteres.");
  if (await db.get("SELECT id FROM usuarios WHERE email = ?", [email])) fail(409, "E-mail já usado por outra conta.");
  const u = { id: uid(), tipo: "fundador" };
  await db.run("INSERT INTO usuarios (id, tipo, nome, email, telefone, senha_hash, criado_em) VALUES (?,?,?,?,?,?,?)", [u.id, "fundador", nome, email, null, await hashSenha(senha), now()]);
  await auditar(u, "conta_fundador_criada", { email });
  return { ok: true, token: await criaSessao(u), usuario: publicUser({ ...u, nome, email }) };
}, { json: true });
// Redefinir o acesso do fundador com o código de configuração (FOUNDER_SETUP_CODE, guardado no Supabase do dono).
// Serve para "esqueci a senha" e para a entrega do site: troca e-mail, nome e senha e derruba todas as sessões antigas.
route("POST", "/api/admin/redefinir-acesso", async ({ req, body }) => {
  if (limitado(req, "redefinir", 5)) fail(429, "Muitas tentativas. Aguarde um minuto.");
  await bloqueia(["codigo-ip|" + req.ip, 5, MIN15], ["codigo-total", 30, HORA]);
  if (!(await codigoOk(req, body.codigo))) fail(403, "Código de configuração inválido.");
  const f = await db.get("SELECT * FROM usuarios WHERE tipo = 'fundador' ORDER BY criado_em LIMIT 1");
  if (!f) fail(404, "Ainda não existe conta de fundador. Use a tela de primeiro acesso.");
  const nome = str(body.nome, 120) || f.nome, email = String(body.email || "").trim().toLowerCase(), senha = String(body.senha || "");
  if (!emailOk(email)) fail(400, "Informe um e-mail válido.");
  if (senha.length < 10) fail(400, "A senha do fundador precisa ter pelo menos 10 caracteres.");
  if (await db.get("SELECT id FROM usuarios WHERE email = ? AND id <> ?", [email, f.id])) fail(409, "E-mail já usado por outra conta.");
  await db.run("UPDATE usuarios SET nome = ?, email = ?, senha_hash = ? WHERE id = ?", [nome, email, await hashSenha(senha), f.id]);
  await db.run("DELETE FROM sessoes WHERE usuario_id = ?", [f.id]);
  const u = { id: f.id, tipo: "fundador" };
  await auditar(u, "acesso_redefinido", { email });
  return { ok: true, token: await criaSessao(u), usuario: publicUser({ ...f, nome, email }) };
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
  const ent = x => x.entrada ? ` entrada site ${x.entrada}${x.entrada_parceiro && x.entrada_parceiro !== x.entrada ? ` (parceiro ${x.entrada_parceiro})` : ""}` : " entrada sob consulta";
  const interesse = l => { const d = l.detalhe || {}; return d.carta ? `Carta #${d.carta} (${d.fonte || "?"}) crédito ${d.credito || ""}${ent(d)}`
    : Array.isArray(d.juncao) ? `Junção: ${d.juncao.map(x => `#${x.codigo} (${x.fonte}) crédito ${x.credito}${ent(x)}`).join(" | ")}`
    : d.credito ?`${d.administradora || ""} ${d.credito} ${d.prazo ? d.prazo + "m" : ""}` : d.indicadoPor ? `Indicado por ${d.indicadoPor}` : ""; };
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
  for (const chave of ["empresa", "home"]) if (body[chave] && typeof body[chave] === "object") await setConfig(chave, body[chave]);
  await auditar(user, "conteudo_editado", { chaves: Object.keys(body) });
  return { ok: true, conteudo: await getConteudo() };
}, { auth: "fundador", json: true });
route("PUT", "/api/admin/taxas", async ({ body, user }) => {
  for (const p of body.parceiras || []) {
    await db.run("UPDATE parceiras SET tabela_oficial = ? WHERE id = ?", [!!p.tabelaOficial, p.id]);
    for (const [seg, t] of Object.entries(p.taxas || {})) {
      const prazos = (t.prazos || []).map(Number).filter(n => n > 0 && n <= 400);
      if (!prazos.length || !(t.max > t.min)) fail(400, `Revise os valores de ${p.id} (${seg}).`);
      // tabela oficial: [{ credito, parcela, prazo?, parcela_cheia? }] — vazia volta a usar a fórmula
      const tabela = [];
      for (const l of Array.isArray(t.tabela) ? t.tabela.slice(0, 300) : []) {
        const linha = { credito: Number(l.credito), parcela: Number(l.parcela) };
        if (!(linha.credito > 0) || !(linha.parcela > 0) || linha.parcela >= linha.credito) fail(400, `Tabela de ${p.id} (${seg}): linha inválida (crédito ${l.credito}, parcela ${l.parcela}).`);
        if (Number(l.prazo) > 0) linha.prazo = Math.round(Number(l.prazo));
        if (l.meia) linha.meia = true;
        if (l.seguro) linha.seguro = true; // parcela da tabela já inclui o seguro
        if (Number(l.parcela_cheia) > 0) linha.parcela_cheia = Number(l.parcela_cheia);
        tabela.push(linha);
      }
      tabela.sort((a, b) => a.credito - b.credito);
      await db.run("UPDATE parceira_taxas SET adm = ?, fundo = ?, seguro = ?, prazos = ?, credito_min = ?, credito_max = ?, tabela = ? WHERE parceira_id = ? AND segmento = ?",
        [Number(t.adm), Number(t.fundo), Number(t.seguro), prazos, Number(t.min), Number(t.max), tabela.length ? tabela : null, p.id, seg]);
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
route("GET", "/api/admin/cartas/fontes", async () => ({ fontes: await cartas.resumoFontes(), vitrine: (await getConfig("vitrine")) || { entradaSoComCadastro: false }, comissao: await cartas.configComissao() }), { auth: "fundador" });
route("PUT", "/api/admin/cartas/fontes", async ({ body, user }) => {
  const atual = await cartas.configFontes();
  for (const k of Object.keys(cartas.FONTES)) if (body.fontes && typeof body.fontes[k] === "boolean") atual[k] = body.fontes[k];
  await setConfig("cartas_fontes", atual);
  if (body.vitrine && typeof body.vitrine === "object") await setConfig("vitrine", { entradaSoComCadastro: !!body.vitrine.entradaSoComCadastro });
  if (body.comissao && typeof body.comissao === "object") {
    const v = k => { const n = Number(body.comissao[k]); if (!Number.isFinite(n) || n < 0 || n > 1e6) fail(400, "Valor de acréscimo inválido."); return Math.round(n * 100) / 100; };
    await setConfig("comissao", { imovel: v("imovel"), veiculo: v("veiculo") });
  }
  await auditar(user, "cartas_config", body);
  return { ok: true, fontes: await cartas.resumoFontes() };
}, { auth: "fundador", json: true });
route("POST", "/api/admin/cartas/atualizar", async ({ body, user }) => {
  const fonte = body.fonte;
  if (!["playcontempladas", "fraga"].includes(fonte)) fail(400, "Fonte inválida.");
  try { const n = await cartas.atualizarFonte(fonte); await auditar(user, "cartas_atualizadas", { fonte, n }); return { ok: true, importadas: n }; }
  catch (e) { fail(502, `Não foi possível ler ${cartas.FONTES[fonte].nome}: ${e.message}`); }
}, { auth: "fundador", json: true });
route("GET", "/api/admin/cartas", async ({ query }) => cartas.listarAdmin(Object.fromEntries(query)), { auth: "fundador" });
route("POST", "/api/admin/cartas", async ({ body, user }) => {
  const r = await cartas.salvarPropria(body);
  if (r.erro) fail(400, r.erro);
  await auditar(user, "carta_propria_salva", { id: r.id });
  return r;
}, { auth: "fundador", json: true });
route("POST", "/api/admin/cartas/importar", async ({ body, user }) => {
  if (!Array.isArray(body.linhas) || !body.linhas.length) fail(400, "A planilha está vazia.");
  const r = await cartas.importarPlanilha(body.linhas, !!body.substituir);
  await auditar(user, "cartas_importadas", { importadas: r.importadas, problemas: r.totalProblemas, substituir: !!body.substituir });
  return r;
}, { auth: "fundador", json: true });
route("PATCH", "/api/admin/cartas/:id", async ({ params, body, user }) => {
  const k = cartas.deId(params.id);
  if (!k) fail(404, "Carta não encontrada.");
  const sets = [], p = [];
  if (typeof body.destaque === "boolean") { sets.push("destaque = ?"); p.push(body.destaque); }
  if (typeof body.oculta === "boolean") { sets.push("oculta = ?"); p.push(body.oculta); }
  if (!sets.length) fail(400, "Nada para alterar.");
  await db.run(`UPDATE cartas SET ${sets.join(", ")} WHERE fonte = ? AND codigo = ?`, [...p, k.fonte, k.codigo]);
  await auditar(user, "carta_marcada", { id: params.id, ...body });
  return { ok: true };
}, { auth: "fundador", json: true });
route("DELETE", "/api/admin/cartas/:id", async ({ params, user }) => {
  const k = cartas.deId(params.id);
  if (!k || k.fonte !== "propria") fail(400, "Só é possível excluir cartas próprias da J&A. Cartas de parceiros podem ser ocultadas.");
  await db.run("DELETE FROM cartas WHERE fonte = 'propria' AND codigo = ?", [k.codigo]);
  await auditar(user, "carta_propria_excluida", { id: params.id });
  return { ok: true };
}, { auth: "fundador" });

route("GET", "/api/admin/auditoria", async () => ({ registros: await db.all("SELECT a.acao, a.dados, a.criado_em, u.nome FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id ORDER BY a.criado_em DESC LIMIT 200") }), { auth: "fundador" });

// Stories (como no Instagram): o fundador publica fotos; somem após a duração escolhida, a não ser que fiquem fixas em um destaque
const ACOES_STORY = ["", "whatsapp", "carta", "simulador", "link"];
const camposStory = s => ({ id: s.id, imagem_url: s.imagem_url, legenda: s.legenda, grupo: s.grupo, acao_tipo: s.acao_tipo, acao_valor: s.acao_valor, fixo: !!s.fixo, expira_em: s.expira_em, criado_em: s.criado_em });
function validarStory(b, parcial) {
  const out = {};
  if (!parcial || b.imagem_url !== undefined) { out.imagem_url = str(b.imagem_url, 500); if (!out.imagem_url) fail(400, "Envie uma foto para o story."); }
  if (b.legenda !== undefined) out.legenda = str(b.legenda, 300);
  if (!parcial || b.fixo !== undefined) out.fixo = !!b.fixo;
  if (b.grupo !== undefined || !parcial) out.grupo = out.fixo ? (str(b.grupo, 24) || "Destaques") : "Novidades";
  if (b.acao_tipo !== undefined) { if (!ACOES_STORY.includes(b.acao_tipo || "")) fail(400, "Botão do story inválido."); out.acao_tipo = b.acao_tipo || null; }
  if (b.acao_valor !== undefined) out.acao_valor = str(b.acao_valor, 500);
  if (out.acao_tipo === "link" && out.acao_valor && !out.acao_valor.toLowerCase().startsWith("https://")) fail(400, "O link do botão precisa começar com https://");
  if (!parcial || b.horas !== undefined) {
    const h = Math.min(24 * 30, Math.max(1, Math.round(Number(b.horas) || 24)));
    out.expira_em = out.fixo ? null : new Date(Date.now() + h * 3600e3).toISOString();
  }
  return out;
}
route("GET", "/api/stories", async () => {
  const l = await db.all("SELECT * FROM stories WHERE fixo = ? OR expira_em > ? ORDER BY criado_em ASC", [true, now()]);
  return { stories: l.map(camposStory) };
});
route("POST", "/api/stories/:id/visto", async ({ req, params }) => {
  if (!limitado(req, "story-visto", 120)) await db.run("UPDATE stories SET visualizacoes = visualizacoes + 1 WHERE id = ?", [params.id]);
  return { ok: true };
});
route("GET", "/api/admin/stories", async () => {
  const l = await db.all("SELECT * FROM stories ORDER BY criado_em DESC LIMIT 200");
  const agora = now();
  return { stories: l.map(s => ({ ...camposStory(s), visualizacoes: Number(s.visualizacoes || 0), ativo: !!s.fixo || (s.expira_em && s.expira_em > agora) })) };
}, { auth: "fundador" });
route("POST", "/api/admin/stories", async ({ body, user }) => {
  const s = { id: uid(), ...validarStory(body, false), criado_em: now() };
  await db.run("INSERT INTO stories (id, imagem_url, legenda, grupo, acao_tipo, acao_valor, fixo, expira_em, visualizacoes, criado_em) VALUES (?,?,?,?,?,?,?,?,0,?)",
    [s.id, s.imagem_url, s.legenda || null, s.grupo, s.acao_tipo || null, s.acao_valor || null, s.fixo, s.expira_em, s.criado_em]);
  await auditar(user, "story_publicado", { id: s.id, fixo: s.fixo });
  return { ok: true, id: s.id };
}, { auth: "fundador", json: true });
route("PATCH", "/api/admin/stories/:id", async ({ params, body, user }) => {
  const atual = await db.get("SELECT * FROM stories WHERE id = ?", [params.id]);
  if (!atual) fail(404, "Story não encontrado.");
  const v = validarStory({ fixo: atual.fixo, grupo: atual.grupo, ...body }, true);
  const cols = Object.keys(v);
  if (!cols.length) fail(400, "Nada para alterar.");
  await db.run(`UPDATE stories SET ${cols.map(c => c + " = ?").join(", ")} WHERE id = ?`, [...cols.map(c => v[c]), params.id]);
  await auditar(user, "story_alterado", { id: params.id, ...body });
  return { ok: true };
}, { auth: "fundador", json: true });
route("DELETE", "/api/admin/stories/:id", async ({ params, user }) => {
  await db.run("DELETE FROM stories WHERE id = ?", [params.id]);
  await auditar(user, "story_excluido", { id: params.id });
  return { ok: true };
}, { auth: "fundador" });

// Depoimentos: o cliente envia; o fundador aprova, edita ou cadastra
route("GET", "/api/cliente/depoimentos", async ({ user }) => ({ depoimentos: await db.all("SELECT id, texto, nota, status, criado_em FROM depoimentos WHERE usuario_id = ? ORDER BY criado_em DESC", [user.id]) }), { auth: "cliente" });
route("POST", "/api/cliente/depoimentos", async ({ req, user, body }) => {
  if (limitado(req, "depo", 5)) fail(429, "Aguarde um minuto para enviar de novo.");
  const texto = str(body.texto, 1000), nome = str(body.nome, 80) || user.nome.split(" ")[0];
  if (!texto || texto.length < 20) fail(400, "Conte um pouco mais (mínimo de 20 caracteres).");
  if (!body.autoriza) fail(400, "É preciso autorizar a publicação.");
  const nota = Math.min(5, Math.max(1, Math.round(Number(body.nota) || 5)));
  await db.run("INSERT INTO depoimentos (id, nome, texto, detalhe, nota, status, origem, autoriza, usuario_id, criado_em, atualizado_em) VALUES (?,?,?,?,?,'pendente','cliente',?,?,?,?)",
    [uid(), nome, texto, str(body.detalhe, 120), nota, true, user.id, now(), now()]);
  return { ok: true };
}, { auth: "cliente", json: true });
route("GET", "/api/admin/depoimentos", async () => ({ depoimentos: await db.all("SELECT d.*, u.email AS email_cliente FROM depoimentos d LEFT JOIN usuarios u ON u.id = d.usuario_id ORDER BY CASE WHEN d.status = 'pendente' THEN 0 ELSE 1 END, d.criado_em DESC") }), { auth: "fundador" });
route("POST", "/api/admin/depoimentos", async ({ body, user }) => {
  const nome = str(body.nome, 80), texto = str(body.texto, 1000);
  if (!nome || !texto) fail(400, "Informe nome e texto.");
  const id = uid();
  await db.run("INSERT INTO depoimentos (id, nome, texto, detalhe, nota, foto_url, status, origem, autoriza, criado_em, atualizado_em) VALUES (?,?,?,?,?,?,'aprovado','painel',?,?,?)",
    [id, nome, texto, str(body.detalhe, 120), Math.min(5, Math.max(1, Math.round(Number(body.nota) || 5))), str(body.foto_url, 500), !!body.autoriza, now(), now()]);
  await auditar(user, "depoimento_criado", { id });
  return { ok: true, id };
}, { auth: "fundador", json: true });
route("PATCH", "/api/admin/depoimentos/:id", async ({ params, body, user }) => {
  if (body.status && !["pendente", "aprovado", "recusado"].includes(body.status)) fail(400, "Status inválido.");
  await db.run("UPDATE depoimentos SET status = COALESCE(?, status), nome = COALESCE(?, nome), texto = COALESCE(?, texto), detalhe = COALESCE(?, detalhe), foto_url = COALESCE(?, foto_url), atualizado_em = ? WHERE id = ?",
    [body.status || null, str(body.nome, 80), str(body.texto, 1000), str(body.detalhe, 120), str(body.foto_url, 500), now(), params.id]);
  await auditar(user, "depoimento_atualizado", { id: params.id, status: body.status });
  return { ok: true };
}, { auth: "fundador", json: true });
route("DELETE", "/api/admin/depoimentos/:id", async ({ params, user }) => {
  await db.run("DELETE FROM depoimentos WHERE id = ?", [params.id]);
  await auditar(user, "depoimento_excluido", { id: params.id });
  return { ok: true };
}, { auth: "fundador" });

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
    "Access-Control-Expose-Headers": "content-disposition, server-timing",
    "Access-Control-Max-Age": "86400",
    ...(lista.length ? { Vary: "Origin" } : {})
  };
}
// Na Edge Function o caminho chega como /api/... (ou /functions/v1/api/...): normaliza para /api/...
const normalizaCaminho = p => { const i = p.indexOf("/api/"); return i >= 0 ? p.slice(i) : (p.endsWith("/api") ? "/api/" : p); };
let iniciando = null;
const tempos = { conexao: 0, preparo: 0, partidas: 0 }; // medições para o cabeçalho Server-Timing
function init() {
  if (!iniciando) iniciando = (async () => {
    tempos.partidas++;
    let t0 = Date.now();
    db = await connect();
    tempos.conexao = Date.now() - t0; t0 = Date.now();
    if (db.precisaPreparar) { // só na primeira vez de cada versão (ver ESQUEMA_VERSAO em db.js)
      await seed();
      await storage.garantirBuckets();
      await db.marcarPreparado();
    }
    tempos.preparo = Date.now() - t0;
    return db;
  })().catch(e => { iniciando = null; throw e; });
  return iniciando;
}
async function handle(req) {
  const c = cors(req.headers.origin);
  if (req.method === "OPTIONS") return { status: 204, headers: c, body: null };
  const t0 = Date.now(), jaIniciado = !!iniciando;
  const r = await processa({ ...req, pathname: normalizaCaminho(req.pathname) });
  // Server-Timing: mostra no navegador/curl onde o tempo foi gasto (sem dados sensíveis)
  const timing = `total;dur=${Date.now() - t0}, conexao;dur=${jaIniciado ? 0 : tempos.conexao}, preparo;dur=${jaIniciado ? 0 : tempos.preparo}, partida;desc="${jaIniciado ? "reaproveitada" : "nova"}"${!jaIniciado && db && db.medicao ? `, importar-pg;dur=${db.medicao.importar}, abrir-conexao;dur=${db.medicao.conectar}, 1a-consulta;dur=${db.medicao.consulta}, banco;desc="${db.medicao.servidor}"` : ""}`;
  r.headers = { ...r.headers, ...c, "Server-Timing": timing, "Timing-Allow-Origin": "*" };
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
  await cartas.garantirAtualizadas();
  return true;
}
async function limparSessoes() { await init(); await db.run("DELETE FROM sessoes WHERE expira_em < ?", [now()]); }

export { handle, init, atualizarCartasSeAtivo, limparSessoes, storage };
